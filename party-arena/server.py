# -*- coding: utf-8 -*-
"""파티 아레나 서버 — HTTP(정적 파일 + QR)와 WebSocket(실시간 게임)을 한 포트로 제공.

실행:
    python server.py                 # http://localhost:8080
    set PORT=9000 && python server.py

환경 변수:
    HOST        바인딩 주소 (기본 0.0.0.0 → 같은 와이파이의 휴대폰에서 접속 가능)
    PORT        포트 (기본 8080)
    PUBLIC_URL  외부 공개용 주소 (예: https://party.example.com). 비우면 LAN IP 자동 사용
"""
from __future__ import annotations

import asyncio
import io
import json
import logging
import mimetypes
import os
import secrets
import socket
import sys
import time
import traceback
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit

import segno
from websockets.asyncio.server import serve
from websockets.datastructures import Headers
from websockets.exceptions import ConnectionClosed
from websockets.http11 import Response

from party.room import Room, Player
from party.games import GAMES, catalog

BASE_DIR = Path(__file__).resolve().parent
WEB_DIR = BASE_DIR / "web"

HOST = os.environ.get("HOST", "0.0.0.0")
PORT = int(os.environ.get("PORT", "8080"))
PUBLIC_URL = os.environ.get("PUBLIC_URL", "").strip().rstrip("/")

MAX_PLAYERS = 40
NAME_MAX = 10


# ===========================================================================
# HTTP (정적 파일 · QR · 헬스체크)
# ===========================================================================
def http_response(status: int, body: bytes, ctype: str) -> Response:
    headers = Headers()
    headers["Content-Type"] = ctype
    headers["Content-Length"] = str(len(body))
    headers["Cache-Control"] = "no-store"
    headers["X-Content-Type-Options"] = "nosniff"
    return Response(status, "OK" if status == 200 else "Error", headers, body)


def serve_static(path: str):
    rel = path.lstrip("/")
    if rel in ("", "/"):
        rel = "index.html"
    elif rel in ("join", "join/"):
        rel = "join.html"
    file = (WEB_DIR / rel).resolve()
    try:
        file.relative_to(WEB_DIR)
    except ValueError:
        return None
    if not file.is_file():
        return None
    ctype = mimetypes.guess_type(file.name)[0] or "application/octet-stream"
    if file.suffix == ".html":
        ctype = "text/html; charset=utf-8"
    elif file.suffix == ".js":
        ctype = "text/javascript; charset=utf-8"
    elif file.suffix == ".css":
        ctype = "text/css; charset=utf-8"
    elif file.suffix == ".svg":
        ctype = "image/svg+xml"
    elif file.suffix == ".json" or file.suffix == ".webmanifest":
        ctype = "application/json; charset=utf-8"
    return http_response(200, file.read_bytes(), ctype)


def make_qr_svg(data: str) -> bytes:
    buf = io.BytesIO()
    qr = segno.make(data, error="m")
    qr.save(buf, kind="svg", scale=8, border=2, dark="#0d1017", light="#ffffff", xmldecl=False)
    return buf.getvalue()


def process_request(connection, request):
    if request.headers.get("Upgrade", "").lower() == "websocket":
        return None
    parts = urlsplit(request.path)
    path = unquote(parts.path)
    if path == "/api/qr":
        qs = parse_qs(parts.query)
        data = (qs.get("data") or [""])[0][:600]
        if not data:
            return http_response(404, b"missing data", "text/plain; charset=utf-8")
        try:
            return http_response(200, make_qr_svg(data), "image/svg+xml")
        except Exception:
            traceback.print_exc()
            return http_response(500, b"qr error", "text/plain; charset=utf-8")
    if path == "/api/health":
        body = json.dumps({"ok": True, "rooms": len(ROOMS), "time": int(time.time())}).encode()
        return http_response(200, body, "application/json; charset=utf-8")
    if path == "/favicon.ico":
        fav = WEB_DIR / "favicon.svg"
        if fav.is_file():
            return http_response(200, fav.read_bytes(), "image/svg+xml")
        return http_response(404, b"", "image/x-icon")
    resp = serve_static(path)
    if resp is None:
        return http_response(404, "<h1>404 Not Found</h1>".encode(), "text/html; charset=utf-8")
    return resp


# ===========================================================================
# 접속(Connection) · 공통 전송
# ===========================================================================
class Conn:
    __slots__ = ("ws", "room", "role", "pid", "mirror")

    def __init__(self, ws):
        self.ws = ws
        self.room = None       # Room | None
        self.role = None       # 'host' | 'player' | None
        self.pid = None        # 참가자일 때 Player.id
        self.mirror = False    # 관전 전용 호스트 화면 여부


async def send_json(conn: Conn, obj: dict):
    try:
        await conn.ws.send(json.dumps(obj, ensure_ascii=False, separators=(",", ":")))
    except Exception:
        pass


def now_ms() -> int:
    return int(time.time() * 1000)


def clean_name(value, max_len=NAME_MAX) -> str:
    if not isinstance(value, str):
        return ""
    s = "".join(ch for ch in value if ch.isprintable() and ch not in "<>").strip()
    s = " ".join(s.split())
    return s[:max_len]


def lan_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1))
        ip = s.getsockname()[0]
        return ip if ip and not ip.startswith("127.") else None
    except Exception:
        return None
    finally:
        try:
            s.close()
        except Exception:
            pass


def join_base() -> str:
    """휴대폰이 접속할 기본 주소 (QR 에 들어가는 주소)."""
    if PUBLIC_URL:
        return PUBLIC_URL
    ip = lan_ip() or "127.0.0.1"
    port = "" if PORT == 80 else f":{PORT}"
    return f"http://{ip}{port}"


# ===========================================================================
# 방 관리
# ===========================================================================
ROOMS: dict[str, Room] = {}


def new_code() -> str:
    for _ in range(500):
        c = str(secrets.randbelow(9000) + 1000)
        if c not in ROOMS:
            return c
    return str(secrets.randbelow(90000) + 10000)


def create_room(loop) -> Room:
    code = new_code()
    room = Room(code, loop)
    room.flush_fn = broadcast_room
    room.send_fn = send_json
    ROOMS[code] = room
    return room


async def broadcast_room(room: Room):
    snap = room.snapshot()
    g = room.game
    now = now_ms()
    jobs = []
    if g is not None:
        try:
            host_game = g.host_state()
        except Exception:
            traceback.print_exc()
            host_game = None
        host_msg = {"t": "sync", "now": now, "room": snap, "game": host_game}
        for c in list(room.hosts):
            jobs.append(send_json(c, host_msg))
        for p in list(room.players.values()):
            if p.conn is None:
                continue
            try:
                pg = g.player_state(p.id)
            except Exception:
                traceback.print_exc()
                pg = None
            jobs.append(send_json(p.conn, {"t": "sync", "now": now, "room": snap, "game": pg}))
    else:
        host_msg = {"t": "sync", "now": now, "room": snap, "game": None}
        for c in list(room.hosts):
            jobs.append(send_json(c, host_msg))
        for p in list(room.players.values()):
            if p.conn is not None:
                jobs.append(send_json(p.conn, {"t": "sync", "now": now, "room": snap, "game": None}))
    if jobs:
        await asyncio.gather(*jobs, return_exceptions=True)


def start_game(room: Room, gid, n, practice: bool):
    """게임 시작. 문제가 있으면 오류 메시지(str)를, 성공하면 None을 돌려준다."""
    cls = GAMES.get(gid) if isinstance(gid, str) else None
    if cls is None:
        return "없는 게임이에요"
    solo = room.mode == "solo"
    counts = list(cls.solo_counts or cls.counts) if solo else list(cls.counts)
    try:
        n = int(n if n is not None else cls.default)
    except (TypeError, ValueError):
        return "인원 수가 올바르지 않아요"
    if n not in counts:
        return "이 인원으로는 할 수 없는 게임이에요"
    if room.game is not None and room.game.phase != "result":
        return "이미 게임이 진행 중이에요"
    parts = room.pick_participants(n)
    if parts is None:
        cnt = len(room.online_players())
        return f"접속한 인원이 부족해요 ({cnt} / {n}명)"
    if room.game is not None:
        room.game.cleanup()
        room.game = None
    game = cls(room, parts, practice=bool(practice))
    room.game = game
    game.start()
    room.touch()
    return None


def detach(conn: Conn):
    room = conn.room
    if room is None:
        return
    if conn.role == "host":
        room.hosts.discard(conn)
    elif conn.role == "player":
        p = room.players.get(conn.pid)
        if p is not None and p.conn is conn:
            p.conn = None
            if room.game is not None:
                try:
                    room.game.on_player_left(p.id)
                except Exception:
                    traceback.print_exc()
    conn.room = None
    conn.role = None
    conn.pid = None
    room.touch()


# ===========================================================================
# 메시지 처리
# ===========================================================================
async def on_host_hello(conn: Conn, msg: dict):
    code = str(msg.get("room") or "").strip()
    mirror = bool(msg.get("mirror"))
    if conn.room is not None:
        detach(conn)
    room = ROOMS.get(code) if code else None
    if room is None and code:
        await send_json(conn, {"t": "host_err", "code": "no_room",
                               "msg": "방을 찾을 수 없어요. 서버가 새로 시작되었을 수 있어요."})
        return
    if room is None:
        room = create_room(asyncio.get_running_loop())
    conn.room = room
    conn.role = "host"
    conn.mirror = mirror
    room.hosts.add(conn)
    await send_json(conn, {
        "t": "welcome", "room": room.code, "mirror": mirror,
        "games": catalog(), "joinBase": join_base(),
    })
    room.touch()


async def on_join(conn: Conn, msg: dict):
    code = str(msg.get("code") or "").strip()
    room = ROOMS.get(code)
    if room is None:
        await send_json(conn, {"t": "join_err", "code": "no_room",
                               "msg": "방을 찾을 수 없어요. 코드를 확인해 주세요."})
        return
    pid = msg.get("pid")
    p = room.players.get(pid) if isinstance(pid, str) else None
    if p is not None:
        # 새로고침·재접속: 기존 자리와 기록 유지
        if conn.room is not None:
            detach(conn)
        p.conn = conn
        conn.room = room
        conn.role = "player"
        conn.pid = p.id
        await send_json(conn, {"t": "joined", "pid": p.id, "code": room.code, "name": p.name})
        room.touch()
        return

    name = clean_name(msg.get("name"))
    if not name:
        await send_json(conn, {"t": "join_err", "code": "bad_name",
                               "msg": "이름을 1~10글자로 입력해 주세요."})
        return
    if any(x.online and x.name.lower() == name.lower() for x in room.players.values()):
        await send_json(conn, {"t": "join_err", "code": "dup_name",
                               "msg": "이미 사용 중인 이름이에요. 다른 이름으로 해주세요."})
        return
    if len(room.players) >= MAX_PLAYERS:
        await send_json(conn, {"t": "join_err", "code": "full", "msg": "방 인원이 가득 찼어요."})
        return
    if conn.room is not None:
        detach(conn)
    team = room.auto_team() if room.mode == "team" else None
    p = Player("p" + secrets.token_hex(4), name, team)
    room.players[p.id] = p
    p.conn = conn
    conn.room = room
    conn.role = "player"
    conn.pid = p.id
    await send_json(conn, {"t": "joined", "pid": p.id, "code": room.code, "name": p.name})
    room.touch()


async def handle_host_msg(conn: Conn, msg: dict):
    room = conn.room
    t = msg.get("t")
    if t == "set_mode":
        if room.game is not None and room.game.phase != "result":
            return
        mode = msg.get("mode")
        if mode not in ("team", "solo"):
            return
        room.mode = mode
        if mode == "team":
            for p in room.players.values():
                if p.team is None:
                    p.team = room.auto_team()
        room.touch()
    elif t == "rename_teams":
        names = msg.get("names")
        if isinstance(names, list) and len(names) == 2:
            a = clean_name(names[0], 12)
            b = clean_name(names[1], 12)
            if a and b:
                room.team_names = [a, b]
                room.touch()
    elif t == "reset_scores":
        reset_drinks = bool(msg.get("drinks", True))
        room.wins = [0, 0]
        if reset_drinks:
            room.drinks = [0, 0]
        for p in room.players.values():
            p.pw = 0
            if reset_drinks:
                p.pd = 0
        if msg.get("log", True):
            room.log = []
        room.touch()
    elif t == "start_game":
        if room.game is not None and room.game.phase != "result":
            await send_json(conn, {"t": "toast", "msg": "이미 게임이 진행 중이에요"})
            return
        if msg.get("n") is not None and not isinstance(msg.get("n"), (int, str)):
            return
        err = start_game(room, msg.get("game") or msg.get("g"), msg.get("n"), bool(msg.get("practice")))
        if err:
            await send_json(conn, {"t": "toast", "msg": err})
    elif t == "close_game":
        if room.game is not None:
            room.game.cleanup()
            room.game = None
            room.touch()
    elif t == "action":
        if room.game is not None:
            room.game.on_host(msg)


async def handle_player_msg(conn: Conn, msg: dict):
    room = conn.room
    p = room.players.get(conn.pid)
    if p is None:
        return
    t = msg.get("t")
    if t == "set_team":
        if room.mode != "team":
            return
        if room.game is not None and room.game.phase != "result":
            return
        team = msg.get("team")
        if team in (0, 1):
            p.team = team
            room.touch()
    elif t == "action":
        if room.game is not None:
            room.game.on_player(p.id, msg)
    elif t == "leave":
        room.players.pop(p.id, None)
        p.conn = None
        if room.game is not None:
            try:
                room.game.on_player_left(p.id)
            except Exception:
                traceback.print_exc()
        conn.room = None
        conn.role = None
        conn.pid = None
        await send_json(conn, {"t": "left"})
        room.touch()


async def handle_message(conn: Conn, msg: dict):
    t = msg.get("t")
    if t == "host":
        await on_host_hello(conn, msg)
        return
    if conn.room is None:
        if t == "join":
            await on_join(conn, msg)
        return
    if conn.role == "host":
        await handle_host_msg(conn, msg)
    elif conn.role == "player":
        await handle_player_msg(conn, msg)


async def ws_handler(ws):
    conn = Conn(ws)
    try:
        async for raw in ws:
            if isinstance(raw, bytes):
                continue
            try:
                msg = json.loads(raw)
            except (ValueError, TypeError):
                continue
            if not isinstance(msg, dict):
                continue
            try:
                await handle_message(conn, msg)
            except Exception:
                traceback.print_exc()
    except ConnectionClosed:
        pass
    finally:
        try:
            room = conn.room
            if room is not None:
                detach(conn)
        except Exception:
            traceback.print_exc()


# ===========================================================================
# 오래된 방 정리
# ===========================================================================
async def gc_rooms():
    while True:
        await asyncio.sleep(60)
        now = time.time()
        for code, room in list(ROOMS.items()):
            online = any(p.online for p in room.players.values())
            if not room.hosts and not online and (now - room.last_active) > 1800:
                if room.game is not None:
                    room.game.cleanup()
                ROOMS.pop(code, None)


# ===========================================================================
# 시작
# ===========================================================================
async def main():
    logging.getLogger("websockets").setLevel(logging.WARNING)
    async with serve(ws_handler, HOST, PORT, process_request=process_request,
                     max_size=64 * 1024, ping_interval=20, ping_timeout=20):
        gc = asyncio.create_task(gc_rooms())
        base = join_base()
        print("=" * 56)
        print("  PARTY ARENA server is running")
        print(f"  Host screen (this PC) : http://localhost:{PORT}")
        print(f"  Phones (same Wi-Fi)   : {base}/join")
        print(f"  Public URL            : {PUBLIC_URL or '(not set - LAN only)'}")
        print("  Stop: Ctrl+C")
        print("=" * 56)
        try:
            await asyncio.Future()
        finally:
            gc.cancel()


if __name__ == "__main__":
    try:
        sys.stdout.reconfigure(errors="replace")
        sys.stderr.reconfigure(errors="replace")
    except Exception:
        pass
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print("\nServer stopped.")
