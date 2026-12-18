# -*- coding: utf-8 -*-
"""방(Room)과 참가자(Player) 상태 관리. 서버(server.py)가 만들고 사용한다."""
from __future__ import annotations

import time
import traceback


class Player:
    def __init__(self, pid: str, name: str, team=None):
        self.id = pid
        self.name = name
        self.team = team          # 0 | 1 | None
        self.conn = None          # 접속 중이면 Conn, 아니면 None
        self.pw = 0               # 개인 우승 횟수 (개인 결과 기록용)
        self.pd = 0               # 개인 벌칙(🍺) 횟수
        self.joined_at = time.time()

    @property
    def online(self) -> bool:
        return self.conn is not None

    def pub(self):
        return {
            "id": self.id, "name": self.name, "team": self.team,
            "online": self.online, "pw": self.pw, "pd": self.pd,
        }


class Room:
    def __init__(self, code: str, loop):
        self.code = code
        self.loop = loop
        self.created_at = time.time()
        self.last_active = time.time()

        self.mode = "team"                    # 'team' | 'solo'
        self.team_names = ["블루", "레드"]
        self.wins = [0, 0]                    # 팀 승리 수
        self.drinks = [0, 0]                  # 팀 벌칙(🍺) 수
        self.log = []                         # 경기 기록 (최신순)

        self.players = {}                     # pid -> Player (삽입 순서 = 입장 순서)
        self.hosts = set()                    # 호스트/관전 화면 Conn 들
        self.game = None                      # 진행 중이거나 결과 화면인 Game

        # server.py 가 연결해 주는 콜백
        self.flush_fn = None                  # async (room) -> None : 전체 상태 브로드캐스트
        self.send_fn = None                   # async (conn, obj) -> None : 특정 접속으로 전송

        self._dirty = False
        self._flush_task = None

    # ------------------------------------------------------------------
    # 상태 브로드캐스트
    #   - 같은 틱에 여러 번 touch() 해도 task 하나로 합쳐서 전송
    #   - 전송 중에 또 touch() 가 오면(_dirty) 전송이 끝난 뒤 한 번 더 보낸다
    # ------------------------------------------------------------------
    def touch(self):
        self.last_active = time.time()
        self._dirty = True
        if self._flush_task is None or self._flush_task.done():
            self._flush_task = self.loop.create_task(self._flush())

    async def _flush(self):
        try:
            while self._dirty:
                self._dirty = False
                if self.flush_fn is not None:
                    await self.flush_fn(self)
        except Exception:
            traceback.print_exc()

    # ------------------------------------------------------------------
    # 참가자 도우미
    # ------------------------------------------------------------------
    def online_players(self):
        return [p for p in self.players.values() if p.online]

    def is_online(self, pid) -> bool:
        p = self.players.get(pid)
        return bool(p and p.online)

    def auto_team(self) -> int:
        """지금 접속 중인 인원이 적은 팀을 고른다."""
        c0 = sum(1 for p in self.players.values() if p.online and p.team == 0)
        c1 = sum(1 for p in self.players.values() if p.online and p.team == 1)
        return 0 if c0 <= c1 else 1

    def pick_participants(self, n: int):
        """이번 판에 참가할 n명을 고른다. 부족하면 None.
        팀전: 각 팀 반씩, 한쪽 팀이 모자라면 다른 팀의 남는 인원으로 채움.
        개인전: 먼저 접속한 순서대로."""
        connected = self.online_players()
        if len(connected) < n:
            return None
        if self.mode == "solo":
            chosen = connected[:n]
            return [{"id": p.id, "name": p.name, "team": None, "slot": i}
                    for i, p in enumerate(chosen)]
        half = n // 2
        t0 = [p for p in connected if p.team == 0]
        t1 = [p for p in connected if p.team != 0]
        a = t0[:half]
        b = t1[:half]
        if len(a) < half:
            a += t1[half:half + (half - len(a))]
        if len(b) < half:
            b += t0[half:half + (half - len(b))]
        chosen = [(p, 0) for p in a] + [(p, 1) for p in b]
        return [{"id": p.id, "name": p.name, "team": team, "slot": i}
                for i, (p, team) in enumerate(chosen)]

    # ------------------------------------------------------------------
    # 결과 반영
    # ------------------------------------------------------------------
    def apply_result(self, game, result: dict, practice: bool):
        kind = result.get("kind")
        summary = result.get("summary") or ""
        if not practice:
            if kind == "teams":
                for t in result.get("winners", []):
                    if t in (0, 1):
                        self.wins[t] += 1
                for t in result.get("losers", []):
                    if t in (0, 1):
                        self.drinks[t] += 1
            elif kind == "players":
                for pid in result.get("winners", []):
                    p = self.players.get(pid)
                    if p:
                        p.pw += 1
                for pid in result.get("losers", []):
                    p = self.players.get(pid)
                    if p:
                        p.pd += 1
        if summary:
            prefix = "[연습] " if practice else ""
            self.log.insert(0, {
                "g": game.id, "name": game.name, "emoji": game.emoji,
                "text": prefix + summary, "at": time.strftime("%H:%M"),
            })
            del self.log[60:]

    # ------------------------------------------------------------------
    # 직렬화 / 전송
    # ------------------------------------------------------------------
    def snapshot(self):
        return {
            "code": self.code,
            "mode": self.mode,
            "teamNames": list(self.team_names),
            "wins": list(self.wins),
            "drinks": list(self.drinks),
            "log": self.log[:30],
            "players": [p.pub() for p in self.players.values()],
            "hosts": len(self.hosts),
        }

    def deliver(self, pid, obj):
        """특정 참가자의 휴대폰으로만 메시지 전송 (실패해도 무시)."""
        p = self.players.get(pid)
        if p is None or p.conn is None or self.send_fn is None:
            return
        self.loop.create_task(self._safe_send(p.conn, obj))

    async def _safe_send(self, conn, obj):
        try:
            await self.send_fn(conn, obj)
        except Exception:
            pass
