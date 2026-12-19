# -*- coding: utf-8 -*-
"""🔍 다른그림찾기 — 두 그림의 다른 곳을 휴대폰으로 톡톡! 가장 많이 찾은 사람/팀 승리."""
import math
import random

from .base import Game, now_ms

# 좌표는 web/js/spot-scenes.js 의 SVG viewBox(1000 x 700)와 정확히 맞춰야 한다.
# (x, y, r) — spots 개수가 곧 문제의 정답 개수
SCENES = {
    "beach": {
        "title": "해변가",
        "spots": [(130, 110, 66), (520, 92, 52), (610, 186, 46), (756, 418, 62),
                  (235, 498, 82), (640, 615, 55), (858, 646, 50)],
    },
    "space": {
        "title": "우주 정거장",
        "spots": [(150, 150, 88), (500, 345, 38), (500, 488, 52), (800, 142, 52),
                  (872, 298, 52), (305, 485, 48), (690, 570, 48)],
    },
    "camp": {
        "title": "숲속 캠핑",
        "spots": [(830, 115, 58), (525, 88, 48), (420, 245, 56), (270, 548, 88),
                  (630, 550, 55), (870, 540, 64), (745, 632, 46)],
    },
}


class SpotDiff(Game):
    id = "spot"
    name = "다른그림찾기"
    emoji = "🔍"
    desc = "두 그림에서 다른 곳을 찾아 휴대폰으로 톡톡! 먼저 찾는 사람이 그 곳의 점수를 가져가요."
    tag = "2~10명 · 관찰력 · 순발력"
    counts = (2, 4, 6, 8, 10)
    solo_counts = (2, 3, 4, 5, 6, 7, 8, 9, 10)
    default = 4

    W, H = 1000, 700
    DURATION_MS = 75_000
    ALL_DONE_MS = 1800
    MISS_LOCK_MS = 1000
    ALREADY_LOCK_MS = 500
    DEBOUNCE_MS = 180

    def start(self):
        self.scene = random.choice(list(SCENES.keys()))
        self.spot_defs = SCENES[self.scene]["spots"]
        self.found = []                     # [{"i", "x", "y", "by", "name", "team", "slot", "at"}]
        self.found_idx = set()
        self.scores = {p["id"]: 0 for p in self.players}
        self.lock_until = {}
        self.last_tap = {}
        self.fb = {}                        # pid -> {seq, ok, x, y, reason}
        self.fb_seq = 0
        self.sub = "play"
        self.all_found = False
        self.timer = None
        self.deadline = now_ms() + self.DURATION_MS
        self.timer = self.after(self.DURATION_MS, self._timeout)
        self.touch()

    # ------------------------------------------------------------------
    def _spot_entry(self, idx):
        for f in self.found:
            if f["i"] == idx:
                return f
        return None

    def _feedback(self, pid, ok, x, y, reason=None):
        self.fb_seq += 1
        self.fb[pid] = {"seq": self.fb_seq, "ok": ok, "x": round(x, 1), "y": round(y, 1), "reason": reason}

    def on_player(self, pid, msg):
        if msg.get("a") != "find" or self.phase != "playing" or self.sub != "play":
            return
        if pid not in self.scores:
            return
        x, y = msg.get("x"), msg.get("y")
        for v in (x, y):
            if isinstance(v, bool) or not isinstance(v, (int, float)):
                return
        x, y = float(x), float(y)
        if not (0 <= x <= self.W and 0 <= y <= self.H) or not math.isfinite(x + y):
            return
        now = now_ms()
        if now < self.lock_until.get(pid, 0):
            return
        if now - self.last_tap.get(pid, 0) < self.DEBOUNCE_MS:
            return
        self.last_tap[pid] = now

        # 1) 아직 못 찾은 다른 곳인지 확인
        for idx, (sx, sy, r) in enumerate(self.spot_defs):
            if idx in self.found_idx:
                continue
            if (x - sx) ** 2 + (y - sy) ** 2 <= r * r:
                self.found_idx.add(idx)
                p = self.player_info(pid)
                entry = {
                    "i": idx, "x": sx, "y": sy,
                    "by": pid, "name": p["name"] if p else "?",
                    "team": p["team"] if p else None, "slot": p["slot"] if p else 0,
                    "at": now,
                }
                self.found.append(entry)
                self.scores[pid] += 1
                self._feedback(pid, True, x, y)
                if len(self.found_idx) >= len(self.spot_defs):
                    self.all_found = True
                    self.sub = "done"
                    self.cancel(self.timer)
                    self.deadline = now + self.ALL_DONE_MS
                    self.timer = self.after(self.ALL_DONE_MS, self._finalize)
                self.touch()
                return

        # 2) 이미 찾은 곳을 다시 눌렀는지
        for idx, (sx, sy, r) in enumerate(self.spot_defs):
            if idx in self.found_idx and (x - sx) ** 2 + (y - sy) ** 2 <= r * r:
                self.lock_until[pid] = now + self.ALREADY_LOCK_MS
                self._feedback(pid, False, x, y, "already")
                self.touch()
                return

        # 3) 빗나감 → 1초 동안 잠금
        self.lock_until[pid] = now + self.MISS_LOCK_MS
        self._feedback(pid, False, x, y, "miss")
        self.touch()

    def on_player_left(self, pid):
        # 찾은 기록은 그대로 인정된다. 타이머만 계속 진행.
        pass

    def _timeout(self):
        self.timer = None
        if self.phase != "playing":
            return
        self.sub = "over"
        self.deadline = None
        self._finalize()

    def _finalize(self):
        self.cancel(self.timer)
        self.timer = None
        if self.phase != "playing":
            return
        res = self.auto_result(self.scores, higher_better=True)
        if res.get("draw"):
            if not any(self.scores.values()):
                res["summary"] = "무승부! 아무도 차이를 찾지 못했어요 😅"
            elif res["kind"] == "teams":
                res["summary"] = "무승부! 두 팀이 똑같이 찾았어요 😅"
            else:
                res["summary"] = "무승부! 모두 똑같이 찾았어요 😅"
        elif res["kind"] == "teams":
            t0 = sum(self.scores[p["id"]] for p in self.players if p["team"] == 0)
            t1 = sum(self.scores[p["id"]] for p in self.players if p["team"] == 1)
            res["summary"] = (f"🏆 {self.room.team_names[res['winners'][0]]} 승리! "
                              f"(발견 {t0} : {t1}) 🍺 {self.room.team_names[res['losers'][0]]} 벌칙!")
        else:
            rows = sorted(self.players, key=lambda p: -self.scores[p["id"]])
            res["detail"] = " · ".join(f"{p['name']} {self.scores[p['id']]}곳" for p in rows[:5])
        self.finish(res)

    # ------------------------------------------------------------------
    def _found_public(self):
        return [
            {"i": f["i"], "x": f["x"], "y": f["y"], "by": f["by"],
             "name": f["name"], "team": f["team"], "slot": f["slot"]}
            for f in self.found
        ]

    def _reveal_public(self):
        if self.phase != "result":
            return None
        return [{"x": sx, "y": sy, "found": idx in self.found_idx}
                for idx, (sx, sy, _r) in enumerate(self.spot_defs)]

    def host_state(self):
        s = self.base_state()
        s.update({
            "scene": self.scene,
            "title": SCENES[self.scene]["title"],
            "W": self.W, "H": self.H,
            "sub": self.sub,
            "deadline": self.deadline,
            "total": len(self.spot_defs),
            "found": self._found_public(),
            "foundCount": len(self.found_idx),
            "allFound": self.all_found,
            "scores": dict(self.scores),
            "reveal": self._reveal_public(),
        })
        return s

    def player_state(self, pid):
        s = self.ps_base(pid)
        is_p = pid in self.scores
        s.update({
            "scene": self.scene,
            "title": SCENES[self.scene]["title"],
            "W": self.W, "H": self.H,
            "sub": self.sub,
            "deadline": self.deadline,
            "total": len(self.spot_defs),
            "found": self._found_public(),
            "foundCount": len(self.found_idx),
            "allFound": self.all_found,
            "myScore": self.scores.get(pid) if is_p else None,
            "lockedUntil": self.lock_until.get(pid, 0),
            "fb": self.fb.get(pid),
            "reveal": self._reveal_public(),
        })
        return s
