# -*- coding: utf-8 -*-
"""🔨 두더지 잡기 — 30초 동안 각자 휴대폰 3×3 판에 튀어나오는 두더지를 탭! (황금 두더지 3점)"""
import asyncio
import random

from .base import Game, now_ms


class Mole(Game):
    id = "mole"
    name = "두더지 잡기"
    emoji = "🔨"
    desc = "30초 동안 내 휴대폰 화면에 튀어나오는 두더지를 최대한 많이 잡아라! 황금 두더지는 3점."
    tag = "2~10명 · 순발력 · 순위"
    counts = (2, 4, 6, 8, 10)
    solo_counts = (2, 3, 4, 5, 6, 7, 8, 9, 10)
    default = 4

    DURATION_MS = 30_000
    GRACE_MS = 200        # 네트워크 지연 여유 (이 시간까지는 늦게 눌러도 인정)

    def start(self):
        self.scores = {p["id"]: 0 for p in self.players}
        self.end_at = now_ms() + self.DURATION_MS
        self.moles = {}           # id -> {cell, pid, kind, pts, expires, dead}
        self._next_id = 1
        self.timer = self.after(self.DURATION_MS, self._end)
        self._spawners = []
        for p in self.players:
            self._spawners.append(self.loop.create_task(self._spawn_loop(p["id"])))

    def cleanup(self):
        super().cleanup()
        for t in getattr(self, "_spawners", []):
            t.cancel()

    # ------------------------------------------------------------------
    async def _spawn_loop(self, pid):
        rng = random.Random()
        try:
            await asyncio.sleep(rng.uniform(0.25, 0.7))
            while not self._dead and now_ms() < self.end_at - 400:
                now = now_ms()
                busy = {m["cell"] for m in self.moles.values()
                        if m["pid"] == pid and not m["dead"] and m["expires"] + self.GRACE_MS > now}
                free = [c for c in range(9) if c not in busy]
                if free:
                    cell = rng.choice(free)
                    gold = rng.random() < 0.14
                    life = rng.randint(680, 840) if gold else rng.randint(1000, 1350)
                    pts = 3 if gold else 1
                    mid = self._next_id
                    self._next_id += 1
                    now = now_ms()
                    self.moles[mid] = {
                        "cell": cell, "pid": pid, "kind": "gold" if gold else "normal",
                        "pts": pts, "expires": now + life, "dead": False,
                    }
                    self.room.deliver(pid, {
                        "t": "mole", "id": mid, "cell": cell,
                        "kind": "gold" if gold else "normal", "pts": pts, "life": life,
                    })
                    self.after(life + self.GRACE_MS, lambda mid=mid: self._expire(mid))
                await asyncio.sleep(rng.uniform(0.45, 0.8))
        except asyncio.CancelledError:
            pass

    def _expire(self, mid):
        m = self.moles.get(mid)
        if not m or m["dead"]:
            return
        m["dead"] = True
        self.room.deliver(m["pid"], {"t": "mole_gone", "id": mid})

    def _end(self):
        if self.phase != "playing":
            return
        for t in self._spawners:
            t.cancel()
        res = self.auto_result(self.scores, higher_better=True)
        if not res.get("draw"):
            if res["kind"] == "teams":
                t0 = sum(self.scores[p["id"]] for p in self.players if p["team"] == 0)
                t1 = sum(self.scores[p["id"]] for p in self.players if p["team"] == 1)
                res["summary"] = (f"🏆 {self.room.team_names[res['winners'][0]]} 승리! "
                                  f"({t0} : {t1}) 🍺 {self.room.team_names[res['losers'][0]]} 벌칙!")
            else:
                best = max(self.scores.values())
                worst = min(self.scores.values())
                res["detail"] = f"1등 {best}점 · 꼴찌 {worst}점"
        self.finish(res)

    # ------------------------------------------------------------------
    def on_player(self, pid, msg):
        if msg.get("a") != "hit" or self.phase != "playing":
            return
        if pid not in self.scores:
            return
        mid = msg.get("id")
        m = self.moles.get(mid) if isinstance(mid, int) else None
        now = now_ms()
        if m and m["pid"] == pid and not m["dead"] and now <= m["expires"] + self.GRACE_MS:
            m["dead"] = True
            self.scores[pid] += m["pts"]
            self.room.deliver(pid, {"t": "mole_hit", "id": mid, "ok": True,
                                    "pts": m["pts"], "score": self.scores[pid]})
            self.touch()
        else:
            self.room.deliver(pid, {"t": "mole_hit", "id": mid, "ok": False, "score": self.scores[pid]})

    # ------------------------------------------------------------------
    def host_state(self):
        s = self.base_state()
        s.update({
            "endAt": self.end_at,
            "duration": self.DURATION_MS,
            "scores": dict(self.scores),
        })
        return s

    def player_state(self, pid):
        s = self.ps_base(pid)
        is_p = pid in self.scores
        s.update({
            "endAt": self.end_at,
            "duration": self.DURATION_MS,
            "score": self.scores.get(pid) if is_p else None,
        })
        return s
