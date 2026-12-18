# -*- coding: utf-8 -*-
"""🙊 눈치게임 — 1부터 차례로 버튼을 누른다. 0.4초 안에 겹치면 둘 다 벌칙!"""
from .base import Game, now_ms


class Nunchi(Game):
    id = "nunchi"
    name = "눈치게임"
    emoji = "🙊"
    desc = "1부터 차례로 숫자를 외치듯 버튼을 누르세요. 0.4초 안에 겹치거나 끝까지 못 누르면 벌칙!"
    tag = "3~10명 · 순발력 · 술게임"
    counts = (2, 4, 6, 8, 10)
    solo_counts = (3, 4, 5, 6, 7, 8, 9, 10)
    default = 6
    total_rounds = 5

    WINDOW_MS = 420      # 이 시간 안에 두 명이 누르면 '겹침'
    SILENCE_MS = 4500    # 이 시간 동안 아무도 안 누르면 '시간 초과'
    REVEAL_MS = 3000

    def start(self):
        self.pens = {p["id"]: 0 for p in self.players}
        self.pressed = []          # 이번 라운드에서 누른 사람 pid (누른 순서)
        self.last_at = None
        self.reveal = None
        self.timer = None
        self.round_no = 1
        self._begin_round()

    # ------------------------------------------------------------------
    def _begin_round(self):
        self.sub = "play"
        self.pressed = []
        self.last_at = None
        self.reveal = None
        self.deadline = now_ms() + self.SILENCE_MS
        self.timer = self.after(self.SILENCE_MS, self._on_timeout)
        self.touch()

    def _name(self, pid):
        p = self.player_info(pid)
        return p["name"] if p else "?"

    def _end_round(self, kind, text, penalized):
        self.cancel(self.timer)
        self.timer = None
        for pid in penalized:
            self.pens[pid] = self.pens.get(pid, 0) + 1
        self.sub = "reveal"
        self.reveal = {"type": kind, "text": text, "penalized": list(penalized)}
        self.deadline = now_ms() + self.REVEAL_MS
        if self.round_no >= self.total_rounds:
            self.timer = self.after(self.REVEAL_MS, self._finalize)
        else:
            self.timer = self.after(self.REVEAL_MS, self._next_round)
        self.touch()

    def _next_round(self):
        self.round_no += 1
        self._begin_round()

    def _finalize(self):
        res = self.auto_result(self.pens, higher_better=False)
        if self.room.mode == "team":
            t0 = sum(self.pens[p["id"]] for p in self.players if p["team"] == 0)
            t1 = sum(self.pens[p["id"]] for p in self.players if p["team"] == 1)
            if not res.get("draw"):
                res["summary"] = (f"🏆 {self.room.team_names[res['winners'][0]]} 승리! "
                                  f"(벌칙 {t0} : {t1}) 🍺 {self.room.team_names[res['losers'][0]]} 벌칙!")
        else:
            if not res.get("draw"):
                detail = " · ".join(f"{self._name(pid)} 😵{self.pens[pid]}" for pid in
                                    sorted(self.pens, key=lambda x: self.pens[x]))
                res["detail"] = detail
        self.finish(res)

    def _on_timeout(self):
        if self.phase != "playing" or self.sub != "play":
            return
        rest = [p["id"] for p in self.players if p["id"] not in self.pressed]
        names = " · ".join(self._name(pid) for pid in rest)
        self._end_round("timeout", f"😴 눈치만 보다 시간 초과! {names} 벌칙", rest)

    # ------------------------------------------------------------------
    def on_player(self, pid, msg):
        if msg.get("a") != "press" or self.phase != "playing" or self.sub != "play":
            return
        if pid not in self.pens or pid in self.pressed:
            return
        now = now_ms()
        if self.pressed and (now - self.last_at) < self.WINDOW_MS:
            prev = self.pressed[-1]
            self._end_round("collision", f"😱 앙! {self._name(prev)} · {self._name(pid)} 겹쳤다!", [prev, pid])
            return
        self.pressed.append(pid)
        self.last_at = now
        self.cancel(self.timer)
        if len(self.pressed) >= self.n:
            self._end_round("success", "🎉 성공! 아무도 안 걸렸어요", [])
            return
        self.deadline = now + self.SILENCE_MS
        self.timer = self.after(self.SILENCE_MS, self._on_timeout)
        self.touch()

    # ------------------------------------------------------------------
    def host_state(self):
        s = self.base_state()
        s.update({
            "sub": self.sub,
            "deadline": self.deadline,
            "window": self.WINDOW_MS,
            "silence": self.SILENCE_MS,
            "pressed": [{"pid": pid, "name": self._name(pid), "team": self.player_info(pid)["team"]}
                        for pid in self.pressed],
            "count": len(self.pressed),
            "pens": dict(self.pens),
            "reveal": self.reveal,
        })
        return s

    def player_state(self, pid):
        s = self.ps_base(pid)
        s.update({
            "sub": self.sub,
            "deadline": self.deadline,
            "count": len(self.pressed),
            "pressed": pid in self.pressed,
            "pen": self.pens.get(pid),
            "reveal": self.reveal,
            "window": self.WINDOW_MS,
        })
        return s
