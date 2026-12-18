# -*- coding: utf-8 -*-
"""미니게임 공통 기반 클래스.

새 게임을 추가하는 방법은 docs/ADDING_GAME.md 를 참고하세요.
요약: 이 파일의 Game 을 상속해 host_state()/player_state()/on_player()/on_host() 를
구현하고, party/games/__init__.py 의 register() 로 등록하면 끝.
"""
from __future__ import annotations

import secrets
import time
import traceback


def now_ms() -> int:
    return int(time.time() * 1000)


class Game:
    # ---- 메타데이터 (서브클래스에서 채움) ----
    id = ""
    name = ""
    emoji = ""
    desc = ""
    tag = ""
    counts: tuple = (2, 4, 6, 8, 10)   # 팀전 인원 (짝수)
    solo_counts = None                  # 개인전 인원 (None이면 counts 사용)
    default = 4
    total_rounds = 1

    def __init__(self, room, players, practice=False, options=None):
        self.room = room
        self.loop = room.loop
        # players: [{'id','name','team','slot'}, ...]  (team: 팀전이면 0/1, 개인전이면 None)
        self.players = players
        self.n = len(players)
        self.practice = bool(practice)
        self.options = options or {}
        self.uid = secrets.token_hex(4)
        self.phase = "playing"          # 'playing' | 'result'
        self.result = None
        self.round_no = 1
        self.total_rounds = type(self).total_rounds
        self.sub = ""                   # 게임별 세부 단계 (예: 'play' / 'reveal')
        self._dead = False
        self._handles = set()

    # ------------------------------------------------------------------
    # 수명주기
    # ------------------------------------------------------------------
    def start(self):
        """게임 시작 시 1회 호출."""

    def cleanup(self):
        """게임이 끝나거나 중단될 때 타이머 정리."""
        self._dead = True
        for h in list(self._handles):
            h.cancel()
        self._handles.clear()

    def on_host(self, msg):
        """호스트(큰 화면)의 액션 처리. 예: {'t':'action','a':'to_vote'}"""

    def on_player(self, pid, msg):
        """참가자 휴대폰의 액션 처리. 예: {'t':'action','a':'press'}"""

    def on_player_left(self, pid):
        """참가자가 방을 나가거나 연결이 끊겼을 때 호출 (필요한 게임만 구현)."""

    # ------------------------------------------------------------------
    # 타이머 (loop.call_later 래퍼)
    # ------------------------------------------------------------------
    def after(self, ms, fn):
        def run():
            self._handles.discard(h)
            if self._dead:
                return
            try:
                fn()
            except Exception:
                traceback.print_exc()

        h = self.loop.call_later(max(0, ms) / 1000.0, run)
        self._handles.add(h)
        return h

    def cancel(self, h):
        if h is not None:
            h.cancel()
            self._handles.discard(h)

    # ------------------------------------------------------------------
    # 공통 헬퍼
    # ------------------------------------------------------------------
    def touch(self):
        if not self._dead:
            self.room.touch()

    def finish(self, result):
        """게임 종료 → 점수판 반영 + 결과 화면용 상태로 전환."""
        if self._dead or self.phase == "result":
            return
        self.phase = "result"
        self.result = result
        self.room.apply_result(self, result, self.practice)
        self.touch()

    def slot_of(self, pid):
        for p in self.players:
            if p["id"] == pid:
                return p["slot"]
        return None

    def player_info(self, pid):
        for p in self.players:
            if p["id"] == pid:
                return p
        return None

    def base_state(self):
        return {
            "uid": self.uid,
            "g": self.id,
            "name": self.name,
            "emoji": self.emoji,
            "n": self.n,
            "teamMode": self.room.mode == "team",
            "practice": self.practice,
            "phase": self.phase,
            "round": self.round_no,
            "totalRounds": self.total_rounds,
            "players": [dict(p) for p in self.players],
            "result": self.result,
        }

    def ps_base(self, pid):
        b = self.base_state()
        for p in self.players:
            if p["id"] == pid:
                b.update({"v": "player", "slot": p["slot"], "team": p["team"], "you": pid})
                return b
        b.update({"v": "spectator", "you": pid})
        return b

    # ------------------------------------------------------------------
    # 결과 계산
    # ------------------------------------------------------------------
    def _solo_result(self, scores, higher_better):
        ids = [p["id"] for p in self.players]
        name_of = {p["id"]: p["name"] for p in self.players}
        vals = [scores.get(i, 0) for i in ids]
        best, worst = (max(vals), min(vals)) if higher_better else (min(vals), max(vals))
        if best == worst:
            return {"kind": "players", "winners": [], "losers": [], "draw": True,
                    "summary": "무승부! 이번 판은 모두 똑같아요 😅"}
        winners = [i for i in ids if scores.get(i, 0) == best]
        losers = [i for i in ids if scores.get(i, 0) == worst]
        w = " · ".join(name_of[i] for i in winners)
        l = " · ".join(name_of[i] for i in losers)
        return {"kind": "players", "winners": winners, "losers": losers,
                "summary": f"🏆 {w} 우승! 🍺 {l} 벌칙!"}

    def _team_result(self, team_scores, higher_better):
        tn = self.room.team_names
        a, b = team_scores.get(0, 0), team_scores.get(1, 0)
        if a == b:
            return {"kind": "teams", "winners": [], "losers": [], "draw": True,
                    "summary": "무승부! 이번 판은 두 팀이 똑같아요 😅"}
        w, l = (0, 1) if ((a > b) == higher_better) else (1, 0)
        return {"kind": "teams", "winners": [w], "losers": [l],
                "summary": f"🏆 {tn[w]} 승리! 🍺 {tn[l]} 벌칙!"}

    def auto_result(self, scores, higher_better=True, solo=False):
        """scores: {pid: 값}. 팀전이면 팀 합계로, 개인전이면 개인끼리 순위를 매긴다.
        solo=True 면 팀전 방에서도 개인 결과(kind='players')로 기록한다."""
        if self.room.mode == "team" and not solo:
            ts = {0: 0, 1: 0}
            for p in self.players:
                ts[p["team"]] += scores.get(p["id"], 0)
            return self._team_result(ts, higher_better)
        return self._solo_result(scores, higher_better)
