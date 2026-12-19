# -*- coding: utf-8 -*-
"""🌺 무궁화꽃이 피었습니다 — 초록불엔 이동, 빨간불엔 정지! 빨간불에 움직이면 탈락."""
from .base import Game, now_ms


class Hibiscus(Game):
    id = "hibiscus"
    name = "무궁화꽃이 피었습니다"
    emoji = "🌺"
    desc = "무궁화꽃이 피었습니다! 초록불에는 버튼을 눌러 앞으로, 빨간불에는 꼭 멈추세요. 움직이면 탈락!"
    tag = "2~10명 · 순발력 · 반사신경"
    counts = (2, 4, 6, 8, 10)
    solo_counts = (2, 3, 4, 5, 6, 7, 8, 9, 10)
    default = 4
    total_rounds = 4          # 초록불/빨간불 사이클 횟수

    TRACK = 100
    STEP = 7                  # 버튼 한 번에 7% 이동
    MIN_STEP_MS = 80          # 초당 최대 약 12회
    GREEN_MS = 4200
    RED_MS = 2200
    POINTS = (5, 4, 3, 2, 1)  # 골인 순위 점수 (6등부터는 0)
    EARLY_END_MS = 1100       # 전원 골인/탈락 시 정리 시간

    def start(self):
        self.progress = {p["id"]: 0 for p in self.players}
        self.state = {p["id"]: "run" for p in self.players}   # run | finished | caught | left
        self.scores = {p["id"]: 0 for p in self.players}
        self.order = []           # 골인 순서 pid
        self.places = {}          # pid -> {place, points}
        self.last_step = {}
        self.timer = None
        self.round_no = 1
        self._to_green()

    # ------------------------------------------------------------------
    def _to_green(self):
        if self.phase != "playing":
            return
        self.sub = "green"
        self.deadline = now_ms() + self.GREEN_MS
        self.timer = self.after(self.GREEN_MS, self._to_red)
        self.touch()

    def _to_red(self):
        if self.phase != "playing":
            return
        self.sub = "red"
        self.deadline = now_ms() + self.RED_MS
        self.timer = self.after(self.RED_MS, self._end_red)
        self.touch()

    def _end_red(self):
        self.timer = None
        if self.phase != "playing":
            return
        if self._all_done() or self.round_no >= self.total_rounds:
            self._finalize()
            return
        self.round_no += 1
        self._to_green()

    def _all_done(self):
        return all(st != "run" for st in self.state.values())

    def _check_early_end(self):
        """모두 골인했거나 탈락했으면 잠시 뒤 결과로 넘어간다."""
        if self.phase == "playing" and self._all_done():
            self.cancel(self.timer)
            self.deadline = now_ms() + self.EARLY_END_MS
            self.timer = self.after(self.EARLY_END_MS, self._finalize)

    def _finalize(self):
        self.cancel(self.timer)
        self.timer = None
        if self.phase != "playing":
            return
        res = self.auto_result(self.scores, higher_better=True)
        if res.get("draw"):
            if not any(self.scores.values()):
                res["summary"] = "무승부! 아무도 골인하지 못했어요 😅"
        elif res["kind"] == "teams":
            t0 = sum(self.scores[p["id"]] for p in self.players if p["team"] == 0)
            t1 = sum(self.scores[p["id"]] for p in self.players if p["team"] == 1)
            res["summary"] = (f"🏆 {self.room.team_names[res['winners'][0]]} 승리! "
                              f"(득점 {t0} : {t1}) 🍺 {self.room.team_names[res['losers'][0]]} 벌칙!")
        else:
            podium = " · ".join(
                f"{i + 1}위 {self._name(pid)}" for i, pid in enumerate(self.order[:3])
            )
            if podium:
                res["detail"] = podium
        self.finish(res)

    def _name(self, pid):
        p = self.player_info(pid)
        return p["name"] if p else "?"

    # ------------------------------------------------------------------
    def on_player(self, pid, msg):
        if msg.get("a") != "step" or self.phase != "playing":
            return
        if pid not in self.state or self.state[pid] != "run":
            return
        now = now_ms()
        if self.sub == "red":
            # 빨간불에 움직였다 → 탈락!
            self.state[pid] = "caught"
            self._check_early_end()
            self.touch()
            return
        if self.sub != "green":
            return
        if now - self.last_step.get(pid, 0) < self.MIN_STEP_MS:
            return
        self.last_step[pid] = now
        self.progress[pid] = min(self.TRACK, self.progress[pid] + self.STEP)
        if self.progress[pid] >= self.TRACK:
            self.state[pid] = "finished"
            self.order.append(pid)
            place = len(self.order)
            pts = self.POINTS[place - 1] if place <= len(self.POINTS) else 0
            self.places[pid] = {"place": place, "points": pts}
            self.scores[pid] = pts
            self._check_early_end()
        self.touch()

    def on_player_left(self, pid):
        if self.phase == "playing" and self.state.get(pid) == "run":
            self.state[pid] = "left"
            self._check_early_end()
            self.touch()

    # ------------------------------------------------------------------
    def host_state(self):
        s = self.base_state()
        s.update({
            "sub": self.sub,
            "deadline": self.deadline,
            "greenMs": self.GREEN_MS,
            "redMs": self.RED_MS,
            "progress": dict(self.progress),
            "states": dict(self.state),
            "order": list(self.order),
            "places": {pid: dict(v) for pid, v in self.places.items()},
            "scores": dict(self.scores),
            "allDone": self._all_done(),
        })
        return s

    def player_state(self, pid):
        s = self.ps_base(pid)
        is_p = pid in self.state
        s.update({
            "sub": self.sub,
            "deadline": self.deadline,
            "greenMs": self.GREEN_MS,
            "redMs": self.RED_MS,
            "progress": self.progress.get(pid) if is_p else None,
            "state": self.state.get(pid) if is_p else None,
            "place": self.places.get(pid) if is_p else None,
            "score": self.scores.get(pid) if is_p else None,
            "finishedCount": len(self.order),
            "allDone": self._all_done(),
        })
        return s
