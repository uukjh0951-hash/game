# -*- coding: utf-8 -*-
"""파티 아레나 실제 서버 대상 E2E 스모크 테스트.

먼저 서버를 켠 뒤:
    python -X utf8 tools/e2e_test.py
(서버 주소는 기본 ws://localhost:8080/ws, 환경변수 PA_URL 로 바꿀 수 있음)

호스트 1명 + 참가자 4명을 실제 WebSocket 클라이언트로 붙여
방 만들기 → 입장 → 팀 설정 → 게임 진행(따라잡기/라이어/두더지/눈치) →
점수·기록 반영 → 재접속 없이 투표 중 이탈 시 자동 집계까지 확인한다.
"""
from __future__ import annotations

import asyncio
import json
import os
import sys
import time

import websockets
from websockets.asyncio.client import connect

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from party.room import Room  # noqa: E402
from party.games.wordchain import FIRST_WORDS  # noqa: E402

BASE = os.environ.get("PA_URL", "http://localhost:8080").rstrip("/")
WS_URL = BASE.replace("http://", "ws://").replace("https://", "wss://") + "/ws"


# ---------------------------------------------------------------------------
# 테스트 클라이언트
# ---------------------------------------------------------------------------
class Client:
    def __init__(self, label, ws):
        self.label = label
        self.ws = ws
        self.sync = None
        self.sync_count = 0
        self.msgs = []
        self.mole_msgs = []
        self._task = asyncio.create_task(self._reader())

    async def _reader(self):
        try:
            async for raw in self.ws:
                try:
                    m = json.loads(raw)
                except Exception:
                    continue
                t = m.get("t")
                if t == "sync":
                    self.sync = m
                    self.sync_count += 1
                elif t in ("mole", "mole_gone", "mole_hit"):
                    self.mole_msgs.append(m)
                    self.msgs.append(m)
                else:
                    self.msgs.append(m)
        except Exception:
            pass

    async def send(self, obj):
        await self.ws.send(json.dumps(obj, ensure_ascii=False))

    def game(self):
        return (self.sync or {}).get("game")

    def room(self):
        return (self.sync or {}).get("room")

    def find(self, t):
        return [m for m in self.msgs if m.get("t") == t]


async def connect_client(label):
    ws = await connect(WS_URL, max_size=1024 * 1024)
    return Client(label, ws)


async def wait_until(pred, timeout=6.0, what="condition"):
    t0 = time.monotonic()
    last = None
    while time.monotonic() - t0 < timeout:
        try:
            last = pred()
        except Exception as e:  # noqa: BLE001
            last = None
        if last:
            return last
        await asyncio.sleep(0.02)
    raise AssertionError(f"timeout waiting for: {what}")


def check(cond, msg):
    if not cond:
        raise AssertionError(msg)


# ---------------------------------------------------------------------------
# 1) Room.touch() 합치기 단위 테스트 (전송 중 touch 가 와도 유실되지 않아야 함)
# ---------------------------------------------------------------------------
async def test_flush_coalescing():
    loop = asyncio.get_running_loop()
    room = Room("0000", loop)
    calls = []
    started = asyncio.Event()
    release = asyncio.Event()

    async def flush(r):
        calls.append(1)
        if len(calls) == 1:
            started.set()
            await release.wait()

    room.flush_fn = flush
    room.touch()
    await asyncio.wait_for(started.wait(), 2)
    room.touch()          # 첫 전송이 끝나기 전에 여러 번 touch
    room.touch()
    release.set()
    await wait_until(lambda: len(calls) == 2, 2, "second coalesced flush")
    await asyncio.sleep(0.05)
    check(len(calls) == 2, f"expected 2 flushes, got {len(calls)}")
    room.touch()
    await wait_until(lambda: len(calls) == 3, 2, "third flush")
    print("  [ok] Room.touch coalescing")


# ---------------------------------------------------------------------------
# 2) 실제 서버 E2E
# ---------------------------------------------------------------------------
async def run():
    print(f"server: {BASE}")
    host = await connect_client("host")
    await host.send({"t": "host"})
    welcome = await wait_until(lambda: host.find("welcome") and host.find("welcome")[0], 5, "host welcome")
    code = welcome["room"]
    check(welcome["games"] and len(welcome["games"]) >= 5, "catalog missing")
    check(welcome["joinBase"].startswith("http"), "joinBase missing")
    print(f"  [ok] host welcome room={code} games={[g['id'] for g in welcome['games']]}")

    names = ["민수", "영희", "철수", "지민"]
    players = []
    for i, nm in enumerate(names):
        c = await connect_client(nm)
        await c.send({"t": "join", "code": code, "name": nm})
        joined = await wait_until(lambda c=c: c.find("joined") and c.find("joined")[0], 5, f"joined {nm}")
        c.pid = joined["pid"]
        players.append(c)
    await wait_until(lambda: host.room() and sum(p["online"] for p in host.room()["players"]) == 4, 5, "4 online")
    check(sorted(p["team"] for p in host.room()["players"]) == [0, 0, 1, 1], "auto team balance")
    print("  [ok] 4 players joined, teams auto-balanced")

    # 팀 이름 변경 + 팀 변경
    await host.send({"t": "rename_teams", "names": ["불꽃", "얼음"]})
    await wait_until(lambda: host.room()["teamNames"] == ["불꽃", "얼음"], 3, "rename teams")
    await wait_until(lambda: all(p.room()["teamNames"] == ["불꽃", "얼음"] for p in players), 3, "rename synced to phones")
    p0_old = next(p["team"] for p in host.room()["players"] if p["id"] == players[0].pid)
    await players[0].send({"t": "set_team", "team": 1 - p0_old})
    await wait_until(lambda: next(p["team"] for p in host.room()["players"] if p["id"] == players[0].pid) == 1 - p0_old, 3, "set_team")
    await players[0].send({"t": "set_team", "team": p0_old})
    await wait_until(lambda: next(p["team"] for p in host.room()["players"] if p["id"] == players[0].pid) == p0_old, 3, "set_team back")
    print("  [ok] rename_teams / set_team")

    # ---------------- 눈치게임 (연습: 점수 반영 안 됨) ----------------
    await host.send({"t": "start_game", "game": "nunchi", "n": 4, "practice": True})
    await wait_until(lambda: host.game() and host.game()["g"] == "nunchi" and host.game()["sub"] == "play", 3, "nunchi start")
    check(host.game()["uid"] not in (None, ""), "uid")
    await wait_until(lambda: all(p.game() and p.game()["uid"] == host.game()["uid"] for p in players), 3, "nunchi on phones")
    check(players[0].game()["v"] == "player" and players[0].game()["pressed"] is False, "nunchi player state")
    await players[0].send({"t": "action", "a": "press"})
    await wait_until(lambda: host.game()["pressed"] and len(host.game()["pressed"]) == 1, 3, "nunchi pressed 1")
    await players[1].send({"t": "action", "a": "press"})     # 0.42초 창 안 → 겹침
    await wait_until(lambda: host.game()["sub"] == "reveal" and host.game()["reveal"]["type"] == "collision", 3, "nunchi collision")
    rv = host.game()["reveal"]
    check(set(rv["penalized"]) == {players[0].pid, players[1].pid}, "collision penalized")
    await wait_until(lambda: all(p.game()["sub"] == "reveal" for p in players), 3, "nunchi reveal synced")
    await host.send({"t": "close_game"})
    await wait_until(lambda: host.game() is None, 3, "nunchi closed")
    check(host.room()["log"] == [] and host.room()["wins"] == [0, 0], "practice must not be scored")
    await wait_until(lambda: all(p.game() is None for p in players), 3, "phones back to wait")
    print("  [ok] nunchi: press/collision/penalty/practice not scored")

    # ---------------- 딱 10초 (본게임: 3라운드 완주 → 팀 점수 반영) ----------------
    t0_team = next(p["team"] for p in host.room()["players"] if p["id"] == players[0].pid)
    team0 = [p for p in players if next(x["team"] for x in host.room()["players"] if x["id"] == p.pid) == t0_team]
    team1 = [p for p in players if p not in team0]
    await host.send({"t": "start_game", "game": "stopwatch", "n": 4, "practice": False})
    for rnd in (1, 2, 3):
        await wait_until(lambda r=rnd: host.game() and host.game()["g"] == "stopwatch"
                         and host.game()["sub"] == "run" and host.game()["round"] == r, 12, f"stopwatch run r{rnd}")
        for p in team0:
            await p.send({"t": "action", "a": "stop"})
        await asyncio.sleep(0.8)
        for p in team1:
            await p.send({"t": "action", "a": "stop"})
        await wait_until(lambda r=rnd: host.game()["sub"] == "reveal" and host.game()["round"] == r, 3, f"stopwatch reveal r{rnd}")
        check(len(host.game()["rows"]) == 4 and host.game()["rows"][0]["err"] <= host.game()["rows"][-1]["err"], "rows sorted")
        await wait_until(lambda: all(p.game()["sub"] == "reveal" and p.game()["my"] for p in players), 3, "stopwatch player rows")
        if rnd == 1:
            print(f"    round1 rows: " + ", ".join(f"{r['name']} {r['ms']}ms err {r['err']}" for r in host.game()["rows"]))
    res = await wait_until(lambda: host.game()["phase"] == "result" and host.game()["result"], 8, "stopwatch result")
    print(f"    result: {res['summary']}")
    check(res["kind"] == "teams" and len(res["winners"]) == 1, "team result")
    w, l = res["winners"][0], res["losers"][0]
    await wait_until(lambda: host.room()["wins"][w] == 1 and host.room()["drinks"][l] == 1, 3, "team score applied")
    check(host.room()["log"] and "승리" in host.room()["log"][0]["text"], "log written")
    await host.send({"t": "close_game"})
    await wait_until(lambda: host.game() is None, 3, "stopwatch closed")
    print("  [ok] stopwatch: 3 rounds → result → room.wins / drinks / log")

    # ---------------- 두더지 잡기 (실시간 타겟 메시지 + 점수) ----------------
    await host.send({"t": "start_game", "game": "mole", "n": 4, "practice": True})
    await wait_until(lambda: host.game() and host.game()["g"] == "mole" and host.game()["phase"] == "playing", 3, "mole start")
    # 아무 참가자나 두더지가 나오면 바로 잡는다
    async def hit_one(p):
        msg = await wait_until(lambda: next((m for m in p.mole_msgs if m["t"] == "mole" and m.get("id") not in p.hit_ids), None), 4, f"mole spawn {p.label}")
        p.hit_ids.add(msg["id"])
        await p.send({"t": "action", "a": "hit", "id": msg["id"]})
        return await wait_until(lambda: next((m for m in p.mole_msgs if m["t"] == "mole_hit" and m.get("id") == msg["id"]), None), 2, f"mole_hit {p.label}")
    p_hit = players[0]
    p_hit.hit_ids = set()
    hit = await hit_one(p_hit)
    check(hit["ok"] is True and hit["pts"] in (1, 3), f"mole hit result: {hit}")
    await wait_until(lambda: host.game()["scores"][p_hit.pid] == hit["pts"], 3, "mole score on host")
    kinds = set(m["t"] for m in p_hit.mole_msgs)
    check("mole" in kinds, "mole msgs")
    # 틀린 id 로 치면 ok False
    await p_hit.send({"t": "action", "a": "hit", "id": 999999})
    bad = await wait_until(lambda: next((m for m in p_hit.mole_msgs if m["t"] == "mole_hit" and m.get("id") == 999999), None), 2, "mole_hit bad")
    check(bad["ok"] is False, "fake hit rejected")
    await host.send({"t": "close_game"})
    await wait_until(lambda: host.game() is None, 3, "mole closed")
    await asyncio.sleep(0.2)
    print(f"  [ok] mole: spawn/hit(+{hit['pts']})/targeted messages/reject fake/cleanup")

    # ---------------- 라이어 게임 1: 정상 투표 → 검거 ----------------
    before = {p["id"]: (p["pw"], p["pd"]) for p in host.room()["players"]}
    wins_before = list(host.room()["wins"]); drinks_before = list(host.room()["drinks"])
    await host.send({"t": "start_game", "game": "liar", "n": 4, "practice": False})
    await wait_until(lambda: host.game() and host.game()["g"] == "liar" and host.game()["sub"] == "clues", 3, "liar start")
    await wait_until(lambda: all(p.game() and p.game()["g"] == "liar" and p.game()["sub"] == "clues" for p in players), 3, "liar on phones")
    hg = host.game()
    check(hg["word"] is None and hg["category"], "host must not know the word during clues")
    liar_idx = [i for i, p in enumerate(players) if p.game()["isLiar"]]
    check(len(liar_idx) == 1, "exactly one liar")
    liar = players[liar_idx[0]]
    secret = next(p.game()["word"] for p in players if p is not liar)
    check(all(p.game()["word"] == secret for p in players if p is not liar), "citizens share the word")
    check(liar.game()["word"] is None, "liar has no word")
    check(secret not in json.dumps(host.sync, ensure_ascii=False), "secret word leaked to host!")
    order = host.game()["order"]
    check(sorted(order) == sorted(p.pid for p in players), "order lists all players")
    # 호스트가 투표 시작
    await host.send({"t": "action", "a": "to_vote"})
    await wait_until(lambda: all(p.game()["sub"] == "vote" for p in players), 3, "liar vote phase")
    check(secret not in json.dumps(host.sync, ensure_ascii=False), "secret word leaked during vote!")
    others = {p.pid: [q.pid for q in players if q is not p] for p in players}
    for p in players:
        target = liar.pid if p is not liar else others[p.pid][0]
        await p.send({"t": "action", "a": "vote", "target": target})
        await asyncio.sleep(0.05)
    await wait_until(lambda: host.game()["phase"] == "result" and host.game()["reveal"], 3, "liar result")
    res = host.game()
    rv = res["reveal"]
    check(rv["caught"] is True and rv["accused"]["id"] == liar.pid and rv["word"] == secret, "liar caught + word revealed")
    check(res["result"]["kind"] == "players" and res["result"]["losers"] == [liar.pid] and len(res["result"]["winners"]) == 3, "citizens win")
    await wait_until(lambda: all(p.game()["reveal"] for p in players), 3, "liar reveal on phones")
    room = host.room()
    for p in players:
        pid = p.pid
        pw, pd = next((x["pw"], x["pd"]) for x in room["players"] if x["id"] == pid)
        old_pw, old_pd = before[pid]
        if p is liar:
            check(pd == old_pd + 1 and pw == old_pw, "liar gets +1 drink")
        else:
            check(pw == old_pw + 1 and pd == old_pd, "citizens get +1 win")
    check(room["wins"] == wins_before and room["drinks"] == drinks_before, "liar must not change team scores")
    print(f"  [ok] liar: word secrecy, vote, caught={rv['caught']}, '{(res['result']['summary'])}' → personal scores")

    # ---------------- 라이어 게임 2: 투표 중 이탈 → 남은 전원 투표 시 자동 집계 ----------------
    await host.send({"t": "start_game", "game": "liar", "n": 4, "practice": True})
    await wait_until(lambda: host.game()["g"] == "liar" and host.game()["sub"] == "clues" and host.game()["phase"] == "playing", 3, "liar2 start")
    await wait_until(lambda: all(p.game() and p.game()["uid"] == host.game()["uid"] for p in players), 3, "liar2 phones")
    liar2 = next(p for p in players if p.game()["isLiar"])
    # 라이어가 아닌 참가자 한 명을 '투표 안 하고 나갈 사람'으로 선택
    quitter = next(p for p in players if p is not liar2)
    voters = [p for p in players if p is not quitter]
    await host.send({"t": "action", "a": "to_vote"})
    await wait_until(lambda: all(p.game()["sub"] == "vote" for p in players), 3, "liar2 vote phase")
    for p in voters:
        target = liar2.pid if p is not liar2 else quitter.pid
        await p.send({"t": "action", "a": "vote", "target": target})
    await wait_until(lambda: host.game()["votedCount"] == 3, 3, "3 votes counted")
    check(host.game()["phase"] == "playing", "not tallied while quitter is still online")
    await quitter.ws.close()   # 연결 종료 → 서버 detach → on_player_left → 자동 집계
    res2 = await wait_until(lambda: host.game()["phase"] == "result" and host.game()["reveal"], 3, "auto tally after disconnect")
    check(res2["caught"] is True and res2["accused"]["id"] == liar2.pid, "accused liar after quitter left")
    # 탈퇴한 참가자 오프라인 처리 확인
    await wait_until(lambda: any(x["id"] == quitter.pid and not x["online"] for x in host.room()["players"]), 3, "quitter offline")
    await host.send({"t": "close_game"})
    await wait_until(lambda: host.game() is None, 3, "liar2 closed")
    print("  [ok] liar: auto-tally when a non-voting participant disconnects")

    # ---------------- OX 퀴즈: 시작 상태 + 정답 비공개 확인 후 종료 ----------------
    # (앞 단계에서 한 명이 접속을 끊었으므로 온라인 3명으로 시작)
    toasts_before = len(host.find("toast"))
    await host.send({"t": "start_game", "game": "ox", "n": 4, "practice": True})
    rej = await wait_until(lambda: len(host.find("toast")) > toasts_before and host.find("toast")[-1], 2, "too few players rejected")
    check("인원" in rej["msg"], f"unexpected toast: {rej}")
    check(host.game() is None, "must not start with too few online players")
    # 팀전 OX 는 짝수 인원만 가능 → 개인전으로 바꿔서 3명으로 시작
    await host.send({"t": "set_mode", "mode": "solo"})
    await wait_until(lambda: host.room()["mode"] == "solo", 2, "mode solo")
    await host.send({"t": "start_game", "game": "ox", "n": 3, "practice": True})
    await wait_until(lambda: host.game() and host.game()["g"] == "ox" and host.game()["sub"] == "answer", 3, "ox start")
    await wait_until(lambda: all(p.game() and p.game()["sub"] == "answer" for p in voters), 3, "ox phones")
    q = host.game()["q"]
    check(q["text"] and q["a"] is None and q["why"] is None, "ox answer hidden before reveal")
    p = voters[0]
    await p.send({"t": "action", "a": "answer", "v": True})
    await wait_until(lambda: p.game()["my"] is True, 3, "ox answer accepted")
    await p.send({"t": "action", "a": "answer", "v": False})   # 0초 전 변경 가능
    await wait_until(lambda: p.game()["my"] is False and p.pid in host.game()["answered"], 3, "ox answer changed")
    check(host.game()["q"]["a"] is None, "ox answer still hidden while answering")
    await host.send({"t": "close_game"})
    await wait_until(lambda: host.game() is None, 3, "ox closed")
    print("  [ok] ox: answer hidden, changeable, synced")

    # ---------------- 끝말잇기: AI 첫 단어 → 오답 거부 → 정답 릴레이 → 이탈 시 탈락/우승 ----------------
    await host.send({"t": "start_game", "game": "wordchain", "n": 3, "practice": True})
    await wait_until(lambda: host.game() and host.game()["g"] == "wordchain"
                     and host.game()["phase"] == "playing" and host.game()["sub"] == "play", 3, "wordchain start")
    await wait_until(lambda: all(p.game() and p.game()["g"] == "wordchain"
                                 and p.game()["uid"] == host.game()["uid"] and p.game()["v"] == "player"
                                 for p in voters), 3, "wordchain on phones")
    hg = host.game()
    check(hg["startWord"] in FIRST_WORDS, "first word must come from the AI word bank")
    check(len(hg["chain"]) >= 1 and hg["chain"][0]["ai"] is True and hg["chain"][0]["word"] == hg["startWord"], "AI start chain")
    check(hg["required"] == hg["startWord"][-1] and hg["turnMs"] == 45000, "required syllable + 45s turn")
    check(hg["deadline"] and hg["deadline"] - int(time.time() * 1000) > 38000, "45s deadline set")
    check(len(hg["alive"]) == 3 and sorted(hg["order"]) == sorted(p.pid for p in voters), "order/alive covers all")
    order = hg["order"]
    cur = next(p for p in voters if p.pid == hg["turn"])
    nxt = next(p for p in voters if p.pid == order[(order.index(cur.pid) + 1) % len(order)])
    check(cur.game()["isTurn"] is True and nxt.game()["isTurn"] is False, "only current player has the turn")
    req = hg["required"]
    print(f"    AI start word: {hg['startWord']} (required '{req}')")
    # 1) 끝 글자가 안 맞는 단어 → 거부 + 본인에게만 안내
    bad = ("가" if req != "가" else "나") + "나다"
    await cur.send({"t": "action", "a": "word", "text": bad})
    fb = await wait_until(lambda: cur.game().get("fb"), 3, "wordchain wrong-start feedback")
    check("시작" in fb["msg"], f"unexpected feedback: {fb}")
    check(len(host.game()["chain"]) == 1 and host.game()["turn"] == cur.pid, "bad word must not advance")
    # 2) 내 차례가 아닌 사람의 입력은 무시
    await nxt.send({"t": "action", "a": "word", "text": req + "가나"})
    await asyncio.sleep(0.2)
    check(len(host.game()["chain"]) == 1 and host.game()["turn"] == cur.pid, "out-of-turn submit ignored")
    check(nxt.game().get("fb") is None, "out-of-turn submit must not leave feedback")
    # 3) 한글이 아닌 입력 → 거부
    await cur.send({"t": "action", "a": "word", "text": req + "abc"})
    fb = await wait_until(lambda: cur.game().get("fb") and "한글" in cur.game()["fb"]["msg"] and cur.game()["fb"], 3, "non-hangul feedback")
    check(len(host.game()["chain"]) == 1, "non-hangul must not be accepted")
    # 4) 끝 글자와 첫 글자가 같은 단어 → 통과 + 다음 사람 차례로
    mid = "가"
    while (req + mid + req) in (req, host.game()["startWord"]):
        mid += "가"
    w1 = req + mid + req          # 첫 글자 == 끝 글자 == req → 다음 사람은 중복 테스트도 가능
    await cur.send({"t": "action", "a": "word", "text": "  " + w1 + "! "})
    hg = await wait_until(lambda: len(host.game()["chain"]) == 2 and host.game()["chain"][-1]["word"] == w1 and host.game(), 3, "word accepted")
    check(hg["turn"] == nxt.pid and hg["required"] == w1[-1], "turn passes to next player")
    check(hg["chain"][-1]["pid"] == cur.pid and hg["chain"][-1]["name"] == cur.label, "chain entry records the author")
    check(nxt.game()["isTurn"] is True and cur.game()["isTurn"] is False, "turn flags synced to phones")
    # 5) 이미 나온 단어 → 거부
    await nxt.send({"t": "action", "a": "word", "text": w1})
    fb = await wait_until(lambda: nxt.game().get("fb"), 3, "duplicate feedback")
    check("이미" in fb["msg"] and len(host.game()["chain"]) == 2 and host.game()["turn"] == nxt.pid, "duplicate rejected")
    # 6) 차례인 사람이 연결 종료 → 탈락, 다음 사람으로 차례 넘어감
    await nxt.ws.close()
    hg = await wait_until(lambda: host.game()["turn"] != nxt.pid and len(host.game()["eliminated"]) == 1 and host.game(), 3, "disconnect elim")
    third_pid = hg["turn"]
    check(third_pid not in (cur.pid, nxt.pid) and hg["phase"] == "playing", "turn moves to remaining player")
    check(hg["eliminated"][0]["pid"] == nxt.pid and hg["eliminated"][0]["reason"] == "left", "eliminated records reason")
    check(len(hg["alive"]) == 2, "two players alive")
    # 7) 마지막 상대도 연결 종료 → 최후 생존자 우승 + 결과 상태
    await next(p for p in voters if p.pid == third_pid).ws.close()
    hg = await wait_until(lambda: host.game()["phase"] == "result" and host.game()["winner"] and host.game(), 3, "wordchain result")
    res = hg["result"]
    check(res["kind"] == "players" and res["winners"] == [cur.pid] and res["losers"] == [nxt.pid], f"wordchain result: {res}")
    check(hg["ranking"] == [cur.pid, third_pid, nxt.pid], f"ranking: {hg['ranking']}")
    check(cur.label in res["summary"] and "우승" in res["summary"], "summary names winner")
    await wait_until(lambda: cur.game()["phase"] == "result" and cur.game()["result"]["winners"] == [cur.pid], 3, "result on winner phone")
    check(host.room()["wins"] == wins_before and host.room()["drinks"] == drinks_before, "practice wordchain must not change team scores")
    # 결과 후 늦은 입력은 무시
    await cur.send({"t": "action", "a": "word", "text": req + "가"})
    await asyncio.sleep(0.15)
    check(len(host.game()["chain"]) == 2, "late submit after result ignored")
    await host.send({"t": "close_game"})
    await wait_until(lambda: host.game() is None, 3, "wordchain closed")
    print(f"  [ok] wordchain: AI start '{hg['startWord']}' → reject wrong/out-of-turn/dup → accept '{w1}' → leave=elim → winner {cur.label}")

    await host.ws.close()
    for p in voters:
        await p.ws.close()
    print("ALL LIVE TESTS PASSED")


async def main():
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
    await test_flush_coalescing()
    await asyncio.wait_for(run(), 90)


if __name__ == "__main__":
    asyncio.run(main())
