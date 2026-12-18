# -*- coding: utf-8 -*-
"""⏱ 딱 10초 — 스톱워치는 처음 3초만 보인다. 10초라고 생각될 때 버튼을 눌러라!"""
from .base import Game, now_ms


class Stopwatch(Game):
    id = "stopwatch"
    name = "딱 10초"
    emoji = "⏱"
    desc = "스톱워치는 처음 3초만 보여요! 마음속으로 세다가 딱 10초라고 생각될 때 버튼을 누르세요."
    tag = "2~10명 · 감각 · 시간 감각"
    counts = (2, 4, 6, 8, 10)
    solo_counts = (2, 3, 4, 5, 6, 7, 8, 9, 10)
    default = 4
    total_rounds = 3

    TARGET_MS = 10_000
    SHOW_MS = 3_000
    MAX_MS = 20_000
    REVEAL_MS = 5_000

    def start(self):
        self.totals = {p["id"]: 0.0 for p in self.players}   # 누적 오차(초)
        self.timer = None
        self.rows = None
        self.round_no = 1
        self._begin_round()

    def _begin_round(self):
        self.sub = "run"
        self.start_at = now_ms()
        self.stops = {}      # pid -> 멈춘 시각(경과 ms)
        self.rows = None
        self.deadline = self.start_at + self.MAX_MS
        self.timer = self.after(self.MAX_MS, self._end_round)
        self.touch()

    def _end_round(self):
        self.cancel(self.timer)
        self.timer = None
        if self.phase != "playing" or self.sub != "run":
            return
        end = now_ms()
        rows = []
        for p in self.players:
            pid = p["id"]
            timeout = pid not in self.stops
            el = self.MAX_MS if timeout else self.stops[pid]
            el = max(0, min(self.MAX_MS, el))
            err = abs(el - self.TARGET_MS) / 1000.0
            self.totals[pid] += err
            rows.append({
                "pid": pid, "name": p["name"], "team": p["team"],
                "ms": int(el), "err": round(err, 2), "timeout": timeout,
            })
        rows.sort(key=lambda r: r["err"])
        self.rows = rows
        self.sub = "reveal"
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
        res = self.auto_result(self.totals, higher_better=False)
        if not res.get("draw"):
            if res["kind"] == "teams":
                t0 = sum(self.totals[p["id"]] for p in self.players if p["team"] == 0)
                t1 = sum(self.totals[p["id"]] for p in self.players if p["team"] == 1)
                res["summary"] = (f"🏆 {self.room.team_names[res['winners'][0]]} 승리! "
                                  f"(오차 {t0:.2f} : {t1:.2f}초) 🍺 {self.room.team_names[res['losers'][0]]} 벌칙!")
        self.finish(res)

    # ------------------------------------------------------------------
    def on_player(self, pid, msg):
        if msg.get("a") != "stop" or self.phase != "playing" or self.sub != "run":
            return
        if pid not in self.totals or pid in self.stops:
            return
        self.stops[pid] = max(0, now_ms() - self.start_at)
        if len(self.stops) >= self.n:
            self._end_round()
        else:
            self.touch()

    # ------------------------------------------------------------------
    def host_state(self):
        s = self.base_state()
        s.update({
            "sub": self.sub,
            "startAt": self.start_at,
            "deadline": self.deadline,
            "showMs": self.SHOW_MS,
            "targetMs": self.TARGET_MS,
            "stopped": [{"pid": pid, "name": self.player_info(pid)["name"]} for pid in self.stops],
            "rows": self.rows,
            "totals": {pid: round(v, 2) for pid, v in self.totals.items()},
        })
        return s

    def player_state(self, pid):
        s = self.ps_base(pid)
        is_p = pid in self.totals
        my = None
        if self.rows:
            for r in self.rows:
                if r["pid"] == pid:
                    my = r
                    break
        s.update({
            "sub": self.sub,
            "startAt": self.start_at,
            "deadline": self.deadline,
            "showMs": self.SHOW_MS,
            "stopped": pid in self.stops,
            "my": my,
            "total": round(self.totals.get(pid, 0.0), 2) if is_p else None,
        })
        return s
