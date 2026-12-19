# -*- coding: utf-8 -*-
"""⚪ 알까기 — 돌아가며 내 알을 드래그해 튕긴다. 상대 알을 판 밖으로 밀어내면 탈락! 마지막 알이 우승."""
import math
import random

from .base import Game, now_ms


class Akki(Game):
    id = "akki"
    name = "알까기"
    emoji = "⚪"
    desc = "내 알을 드래그해서 튕겨라! 상대 알을 판 밖으로 밀어내면 탈락. 마지막까지 남는 알이 우승!"
    tag = "2~10명 · 전략 · 물리"
    counts = (2, 4, 6, 8, 10)
    solo_counts = (2, 3, 4, 5, 6, 7, 8, 9, 10)
    default = 4

    W = 1000.0
    H = 1000.0
    R = 46.0
    FRICTION = 900.0
    MAX_V = 1900.0
    REST = 0.96
    MIN_SPEED = 10.0
    STEP_DT = 1.0 / 120.0
    SIM_MAX = 4.0
    TURN_MS = 10_000
    MOVE_MS = 1100
    ABORT_FINAL_MS = 600

    def start(self):
        order = [p["id"] for p in self.players]
        random.shuffle(order)
        self.order = order
        n = len(order)
        ring = 230.0 if n <= 2 else (255.0 if n <= 6 else 295.0)
        self.alive = {pid: True for pid in order}
        self.pos = {}
        for i, pid in enumerate(order):
            ang = -math.pi / 2 + 2 * math.pi * i / n
            self.pos[pid] = [self.W / 2 + math.cos(ang) * ring,
                             self.H / 2 + math.sin(ang) * ring]
        self.eliminated = []          # 탈락 순서
        self.flicks_used = 0
        self.max_flicks = max(6, n + 3)
        self.timer = None
        self.last = None
        self.sub = "aim"
        self.turn = order[0]
        self.deadline = now_ms() + self.TURN_MS
        self.timer = self.after(self.TURN_MS, lambda pid=self.turn: self._auto_flick(pid))
        self.touch()

    # ------------------------------------------------------------------
    def _alive_ids(self):
        return [pid for pid in self.order if self.alive[pid]]

    def _name(self, pid):
        p = self.player_info(pid)
        return p["name"] if p else "?"

    def _next_turn(self):
        if self.phase != "playing":
            return
        alive = self._alive_ids()
        if not alive:
            self._finalize()
            return
        try:
            idx = self.order.index(self.turn)
        except ValueError:
            idx = -1
        for step in range(1, len(self.order) + 1):
            cand = self.order[(idx + step) % len(self.order)]
            if self.alive.get(cand):
                self.turn = cand
                break
        self.sub = "aim"
        self.deadline = now_ms() + self.TURN_MS
        self.timer = self.after(self.TURN_MS, lambda pid=self.turn: self._auto_flick(pid))
        self.touch()

    def _auto_flick(self, pid):
        self.timer = None
        if self.phase != "playing" or self.sub != "aim" or pid != self.turn or not self.alive.get(pid):
            return
        others = [p for p in self._alive_ids() if p != pid]
        if not others:
            self._finalize()
            return
        x, y = self.pos[pid]
        target = min(others, key=lambda p: (self.pos[p][0] - x) ** 2 + (self.pos[p][1] - y) ** 2)
        dx, dy = self.pos[target][0] - x, self.pos[target][1] - y
        ln = math.hypot(dx, dy) or 1.0
        ang = math.atan2(dy, dx) + random.uniform(-0.09, 0.09)
        power = random.uniform(0.62, 0.84)
        self._flick(pid, math.cos(ang), math.sin(ang), power)

    # ------------------------------------------------------------------
    def on_player(self, pid, msg):
        if msg.get("a") != "flick" or self.phase != "playing" or self.sub != "aim":
            return
        if pid != self.turn or not self.alive.get(pid):
            return
        dx, dy, power = msg.get("dx"), msg.get("dy"), msg.get("power")
        for v in (dx, dy, power):
            if isinstance(v, bool) or not isinstance(v, (int, float)):
                return
        dx, dy, power = float(dx), float(dy), float(power)
        ln = math.hypot(dx, dy)
        if ln < 1e-6 or not math.isfinite(dx) or not math.isfinite(dy) or not math.isfinite(power):
            return
        power = max(0.05, min(1.0, power))
        self._flick(pid, dx / ln, dy / ln, power)

    def on_player_left(self, pid):
        # 접속이 끊겨도 알은 그대로 둔다. (다시 접속하면 계속 조작 가능)
        # 지금이 그 사람 차례라면 1.5초 뒤 자동으로 한 번 튕겨 게임이 멈추지 않게 한다.
        if self.phase == "playing" and self.sub == "aim" and pid == self.turn:
            self.cancel(self.timer)
            self.deadline = now_ms() + 1500
            self.timer = self.after(1500, lambda: self._auto_flick(pid))
            self.touch()

    def _flick(self, pid, dx, dy, power):
        if self.phase != "playing" or self.sub != "aim":
            return
        self.cancel(self.timer)
        self.timer = None
        self.flicks_used += 1
        out_ids, hits, out_pos = self._simulate(pid, dx, dy, power)
        just = [p for p in out_ids if self.alive.get(p)]
        for p in just:
            self.alive[p] = False
            self.eliminated.append(p)
        self.last = {
            "no": self.flicks_used,
            "by": pid, "byName": self._name(pid),
            "out": [{"pid": p, "name": self._name(p),
                     "x": round(out_pos.get(p, (self.W / 2, self.H / 2))[0], 1),
                     "y": round(out_pos.get(p, (self.W / 2, self.H / 2))[1], 1)}
                    for p in just],
            "hits": hits,
        }
        self.sub = "moving"
        self.deadline = now_ms() + self.MOVE_MS
        self.timer = self.after(self.MOVE_MS, self._after_move)
        self.touch()

    def _after_move(self):
        self.timer = None
        if self.phase != "playing":
            return
        if len(self._alive_ids()) <= 1 or self.flicks_used >= self.max_flicks:
            self._finalize()
            return
        self._next_turn()

    # ------------------------------------------------------------------
    def _simulate(self, pid, dx, dy, power):
        """등속 충돌 + 마찰 물리 시뮬레이션. (dx,dy: 단위 벡터, power: 0~1)"""
        alive_ids = self._alive_ids()
        pos = {p: [self.pos[p][0], self.pos[p][1]] for p in alive_ids}
        vel = {p: [0.0, 0.0] for p in alive_ids}
        vel[pid] = [dx * self.MAX_V * power, dy * self.MAX_V * power]
        out_ids = []
        out_pos = {}
        hits = 0
        R2 = self.R * 2.0
        dt = self.STEP_DT
        for _ in range(int(self.SIM_MAX / dt)):
            moving = False
            for p in list(pos):
                vx, vy = vel[p]
                sp = math.hypot(vx, vy)
                if sp > 0:
                    ns = sp - self.FRICTION * dt
                    if ns <= self.MIN_SPEED:
                        vx = vy = 0.0
                    else:
                        vx *= ns / sp
                        vy *= ns / sp
                        moving = True
                    vel[p] = [vx, vy]
                pos[p][0] += vx * dt
                pos[p][1] += vy * dt
            ids = list(pos.keys())
            for i in range(len(ids)):
                for j in range(i + 1, len(ids)):
                    a, b = ids[i], ids[j]
                    ax, ay = pos[a]
                    bx, by = pos[b]
                    ddx, ddy = bx - ax, by - ay
                    d2 = ddx * ddx + ddy * ddy
                    if d2 >= R2 * R2 or d2 < 1e-9:
                        continue
                    d = math.sqrt(d2)
                    nx, ny = ddx / d, ddy / d
                    overlap = (R2 - d) / 2.0 + 0.01
                    pos[a][0] -= nx * overlap
                    pos[a][1] -= ny * overlap
                    pos[b][0] += nx * overlap
                    pos[b][1] += ny * overlap
                    va, vb = vel[a], vel[b]
                    van = va[0] * nx + va[1] * ny
                    vbn = vb[0] * nx + vb[1] * ny
                    rel = van - vbn
                    if rel > 0:
                        e = self.REST
                        van2 = ((1 - e) / 2) * van + ((1 + e) / 2) * vbn
                        vbn2 = ((1 + e) / 2) * van + ((1 - e) / 2) * vbn
                        # 접선 성분 유지
                        vat_x, vat_y = va[0] - van * nx, va[1] - van * ny
                        vbt_x, vbt_y = vb[0] - vbn * nx, vb[1] - vbn * ny
                        vel[a] = [vat_x + van2 * nx, vat_y + van2 * ny]
                        vel[b] = [vbt_x + vbn2 * nx, vbt_y + vbn2 * ny]
                        hits += 1
            for p in list(pos):
                x, y = pos[p]
                if x < 0 or x > self.W or y < 0 or y > self.H:
                    out_ids.append(p)
                    out_pos[p] = (max(0.0, min(self.W, x)), max(0.0, min(self.H, y)))
                    del pos[p]
                    del vel[p]
            if not pos:
                break
            if not moving and all(v[0] == 0.0 and v[1] == 0.0 for v in vel.values()):
                break
        for p in alive_ids:
            if p in pos:
                self.pos[p] = [pos[p][0], pos[p][1]]
        return out_ids, hits, out_pos

    # ------------------------------------------------------------------
    def _finalize(self):
        self.cancel(self.timer)
        self.timer = None
        if self.phase != "playing":
            return
        alive = sorted(
            self._alive_ids(),
            key=lambda p: (self.pos[p][0] - self.W / 2) ** 2 + (self.pos[p][1] - self.H / 2) ** 2,
        )
        ranking = alive + list(reversed(self.eliminated))
        n = len(self.players)
        scores = {pid: max(0, n - i) for i, pid in enumerate(ranking)}
        res = self.auto_result(scores, higher_better=True)
        if not res.get("draw"):
            if res["kind"] == "teams":
                t0 = sum(scores[p["id"]] for p in self.players if p["team"] == 0)
                t1 = sum(scores[p["id"]] for p in self.players if p["team"] == 1)
                res["summary"] = (f"🏆 {self.room.team_names[res['winners'][0]]} 승리! "
                                  f"(점수 {t0} : {t1}) 🍺 {self.room.team_names[res['losers'][0]]} 벌칙!")
            else:
                if self.flicks_used >= self.max_flicks and len(alive) > 1:
                    res["detail"] = f"턴 제한 종료 · 중앙에 가장 가까운 알 우승 ({self._name(ranking[0])})"
                else:
                    res["detail"] = " · ".join(
                        f"{i + 1}위 {self._name(pid)}" for i, pid in enumerate(ranking[:3])
                    )
        elif self.flicks_used >= self.max_flicks:
            res["summary"] = "무승부! 턴이 끝날 때까지 우열을 가리지 못했어요 😅"
        self.finish(res)

    # ------------------------------------------------------------------
    def _positions_public(self):
        return {
            pid: {"x": round(self.pos[pid][0], 1), "y": round(self.pos[pid][1], 1)}
            for pid in self._alive_ids()
        }

    def host_state(self):
        s = self.base_state()
        s.update({
            "W": self.W, "H": self.H, "r": self.R,
            "sub": self.sub,
            "turn": self.turn,
            "deadline": self.deadline,
            "turnMs": self.TURN_MS,
            "moveMs": self.MOVE_MS,
            "positions": self._positions_public(),
            "alive": self._alive_ids(),
            "eliminated": [{"pid": p, "name": self._name(p)} for p in self.eliminated],
            "last": self.last,
            "flicksUsed": self.flicks_used,
            "maxFlicks": self.max_flicks,
        })
        return s

    def player_state(self, pid):
        s = self.ps_base(pid)
        is_p = pid in self.alive
        s.update({
            "W": self.W, "H": self.H, "r": self.R,
            "sub": self.sub,
            "turn": self.turn,
            "deadline": self.deadline,
            "turnMs": self.TURN_MS,
            "moveMs": self.MOVE_MS,
            "positions": self._positions_public(),
            "alive": self._alive_ids(),
            "eliminated": [{"pid": p, "name": self._name(p)} for p in self.eliminated],
            "last": self.last,
            "isTurn": bool(is_p and pid == self.turn and self.alive.get(pid)),
            "yourAlive": bool(is_p and self.alive.get(pid)),
            "flicksUsed": self.flicks_used,
            "maxFlicks": self.max_flicks,
        })
        return s
