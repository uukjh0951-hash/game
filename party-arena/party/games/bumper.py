# -*- coding: utf-8 -*-
"""🏎️ 범퍼카 — 30초 실시간 아레나. 상대를 세게 들이받으면 점수! (정면 충돌은 둘 다 피해)"""
import asyncio
import math

from .base import Game, now_ms


class Bumper(Game):
    id = "bumper"
    name = "범퍼카"
    emoji = "🏎️"
    desc = "30초 동안 아레나를 질주! 상대를 세게 들이받으면 +1점, 3번 맞으면 격추(+2점) 후 부활! 가장 많은 점수를 쌓아라!"
    tag = "2~10명 · 액션 · 순발력"
    counts = (2, 4, 6, 8, 10)
    solo_counts = (2, 3, 4, 5, 6, 7, 8, 9, 10)
    default = 4

    W, H = 1000.0, 620.0
    R = 46.0
    SPEED = 300.0
    BOOST_SPEED = 470.0
    BOOST_MS = 650
    BOOST_CD = 4500
    DURATION_MS = 30_000
    TICK_MS = 50
    MAX_HP = 3
    INVULN_MS = 1000
    RESPAWN_INVULN_MS = 1300
    RESPAWN_MS = 1200
    MIN_IMPACT = 70.0       # 이보다 약한 접촉은 그냥 튕겨나기만 함
    HEADON_GAP = 60.0       # 정면 충돌 판정 (양쪽 돌진 속도 차이가 이보다 작으면)
    KNOCK = 430.0
    KB_DECAY = 5.2

    # ------------------------------------------------------------------
    def start(self):
        now = now_ms()
        self.end_at = now + self.DURATION_MS
        self.last_tick = now
        self.cars = {}
        n = len(self.players)
        for i, p in enumerate(self.players):
            ang = (2 * math.pi * i / n) if n > 1 else -math.pi / 2
            sx = self.W / 2 + math.cos(ang) * self.W * 0.31
            sy = self.H / 2 + math.sin(ang) * self.H * 0.33
            self.cars[p["id"]] = {
                "x": sx, "y": sy, "sx": sx, "sy": sy,
                "vx": 0.0, "vy": 0.0, "kx": 0.0, "ky": 0.0,
                "ix": 0.0, "iy": 0.0,
                "ang": math.atan2(self.H / 2 - sy, self.W / 2 - sx),
                "hp": self.MAX_HP, "score": 0, "kos": 0,
                "boost_until": 0, "boost_next": 0,
                "invuln": now + 600, "respawn_at": 0,
                "hit_at": 0, "gone": False,
            }
        self.end_timer = self.after(self.DURATION_MS, self._end)
        self._tick_task = self.loop.create_task(self._tick_loop())
        self.touch()

    def cleanup(self):
        super().cleanup()
        t = getattr(self, "_tick_task", None)
        if t is not None:
            t.cancel()

    # ------------------------------------------------------------------
    async def _tick_loop(self):
        try:
            while not self._dead and self.phase == "playing":
                await asyncio.sleep(self.TICK_MS / 1000.0)
                if self._dead or self.phase != "playing":
                    break
                self._step()
                self.touch()
        except asyncio.CancelledError:
            pass

    def _step(self):
        now = now_ms()
        dt = max(0.001, min(0.1, (now - self.last_tick) / 1000.0))
        self.last_tick = now
        if now >= self.end_at:
            self._end()
            return

        # 1) 부활 대기 중인 차량 되살리기
        for pid, c in self.cars.items():
            if c["gone"]:
                continue
            if c["hp"] <= 0 and c["respawn_at"] and now >= c["respawn_at"]:
                c.update({
                    "x": c["sx"], "y": c["sy"], "vx": 0.0, "vy": 0.0, "kx": 0.0, "ky": 0.0,
                    "ix": 0.0, "iy": 0.0, "hp": self.MAX_HP, "respawn_at": 0,
                    "invuln": now + self.RESPAWN_INVULN_MS,
                    "ang": math.atan2(self.H / 2 - c["sy"], self.W / 2 - c["sx"]),
                })

        active = [pid for pid, c in self.cars.items()
                  if not c["gone"] and c["hp"] > 0 and not c["respawn_at"]]

        # 2) 이동
        decay = math.exp(-self.KB_DECAY * dt)
        for pid in active:
            c = self.cars[pid]
            boosting = now < c["boost_until"]
            sp = self.BOOST_SPEED if boosting else self.SPEED
            tx, ty = c["ix"] * sp, c["iy"] * sp
            k = min(1.0, dt * 14.0)
            c["vx"] += (tx - c["vx"]) * k
            c["vy"] += (ty - c["vy"]) * k
            c["kx"] *= decay
            c["ky"] *= decay
            c["x"] += (c["vx"] + c["kx"]) * dt
            c["y"] += (c["vy"] + c["ky"]) * dt
            if abs(c["ix"]) + abs(c["iy"]) > 0.08:
                c["ang"] = math.atan2(c["iy"], c["ix"])
            r = self.R
            if c["x"] < r:
                c["x"] = r
                if c["vx"] < 0:
                    c["vx"] *= -0.35
                if c["kx"] < 0:
                    c["kx"] *= -0.35
            elif c["x"] > self.W - r:
                c["x"] = self.W - r
                if c["vx"] > 0:
                    c["vx"] *= -0.35
                if c["kx"] > 0:
                    c["kx"] *= -0.35
            if c["y"] < r:
                c["y"] = r
                if c["vy"] < 0:
                    c["vy"] *= -0.35
                if c["ky"] < 0:
                    c["ky"] *= -0.35
            elif c["y"] > self.H - r:
                c["y"] = self.H - r
                if c["vy"] > 0:
                    c["vy"] *= -0.35
                if c["ky"] > 0:
                    c["ky"] *= -0.35

        # 3) 충돌 판정
        min_d = self.R * 2
        for i in range(len(active)):
            for j in range(i + 1, len(active)):
                a = self.cars[active[i]]
                b = self.cars[active[j]]
                if a["hp"] <= 0 or b["hp"] <= 0 or a["respawn_at"] or b["respawn_at"]:
                    continue
                dx, dy = b["x"] - a["x"], b["y"] - a["y"]
                d = math.hypot(dx, dy)
                if d >= min_d or d < 1e-6:
                    continue
                nx, ny = dx / d, dy / d
                # 겹침 분리
                push = (min_d - d) / 2.0 + 0.5
                a["x"] -= nx * push
                a["y"] -= ny * push
                b["x"] += nx * push
                b["y"] += ny * push
                # n 방향으로 각 차가 상대를 향해 돌진하는 속도
                a_into = (a["vx"] + a["kx"]) * nx + (a["vy"] + a["ky"]) * ny
                b_into = -(b["vx"] + b["kx"]) * nx - (b["vy"] + b["ky"]) * ny
                rel = a_into + b_into
                if rel <= self.MIN_IMPACT:
                    # 약한 접촉: 살짝 밀어내기만
                    a["kx"] -= nx * 60.0
                    a["ky"] -= ny * 60.0
                    b["kx"] += nx * 60.0
                    b["ky"] += ny * 60.0
                    continue

                a_ok = now >= a["invuln"]
                b_ok = now >= b["invuln"]
                head_on = a_into > 0 and b_into > 0 and abs(a_into - b_into) <= self.HEADON_GAP

                if head_on:
                    # 정면 충돌: 점수 없이 둘 다 1 피해 (무적 시간이 아닌 차만)
                    for c, ok in ((a, a_ok), (b, b_ok)):
                        if not ok:
                            continue
                        c["hp"] = max(0, c["hp"] - 1)
                        c["invuln"] = now + self.INVULN_MS
                        c["hit_at"] = now
                        if c["hp"] <= 0:
                            self._ko(c)
                    a["vx"] *= 0.3
                    a["vy"] *= 0.3
                    b["vx"] *= 0.3
                    b["vy"] *= 0.3
                    a["kx"] -= nx * self.KNOCK * 0.9
                    a["ky"] -= ny * self.KNOCK * 0.9
                    b["kx"] += nx * self.KNOCK * 0.9
                    b["ky"] += ny * self.KNOCK * 0.9
                else:
                    # 더 세게 들이받은 쪽이 공격자
                    if a_into >= b_into:
                        atk, vic, sign = a, b, 1.0
                    else:
                        atk, vic, sign = b, a, -1.0
                    atk_into = max(a_into, b_into)
                    if vic["invuln"] <= now and atk_into >= self.MIN_IMPACT * 0.8:
                        vic["hp"] = max(0, vic["hp"] - 1)
                        vic["invuln"] = now + self.INVULN_MS
                        vic["hit_at"] = now
                        atk["hit_at"] = now
                        atk["score"] += 1
                        if vic["hp"] <= 0:
                            atk["score"] += 2
                            atk["kos"] += 1
                            self._ko(vic)
                    # 튕겨나가기
                    atk["vx"] *= 0.55
                    atk["vy"] *= 0.55
                    vic["vx"] *= 0.2
                    vic["vy"] *= 0.2
                    atk["kx"] -= nx * sign * self.KNOCK * 0.65
                    atk["ky"] -= ny * sign * self.KNOCK * 0.65
                    vic["kx"] += nx * sign * self.KNOCK * 1.1
                    vic["ky"] += ny * sign * self.KNOCK * 1.1

        # 4) 종료 시간 체크 (틱 도중 end_at 도달)
        if now >= self.end_at:
            self._end()

    def _ko(self, c):
        now = now_ms()
        c["hp"] = 0
        c["invuln"] = now + self.RESPAWN_INVULN_MS
        c["respawn_at"] = now + self.RESPAWN_MS
        c["vx"] = c["vy"] = c["kx"] = c["ky"] = 0.0
        c["ix"] = c["iy"] = 0.0
        # 부활 위치로 미리 이동 (부활 전까지는 화면에서 숨김)
        c["x"], c["y"] = c["sx"], c["sy"]

    # ------------------------------------------------------------------
    def on_player(self, pid, msg):
        c = self.cars.get(pid)
        if c is None or c["gone"] or self.phase != "playing":
            return
        a = msg.get("a")
        if a == "move":
            x, y = msg.get("x"), msg.get("y")
            if isinstance(x, bool) or isinstance(y, bool):
                return
            if not isinstance(x, (int, float)) or not isinstance(y, (int, float)):
                return
            x = max(-1.0, min(1.0, float(x)))
            y = max(-1.0, min(1.0, float(y)))
            ln = math.hypot(x, y)
            if ln > 1.0:
                x /= ln
                y /= ln
            c["ix"], c["iy"] = x, y
        elif a == "boost":
            now = now_ms()
            if c["hp"] > 0 and now >= c["boost_next"]:
                c["boost_until"] = now + self.BOOST_MS
                c["boost_next"] = now + self.BOOST_CD

    def on_player_left(self, pid):
        c = self.cars.get(pid)
        if c is not None and not c["gone"]:
            c["gone"] = True
            c["ix"] = c["iy"] = 0.0
            if all(x["gone"] for x in self.cars.values()):
                self._end()
            else:
                self.touch()

    def _name(self, pid):
        p = self.player_info(pid)
        return p["name"] if p else "?"

    def _finalize_result(self):
        if self.phase != "playing":
            return
        scores = {pid: c["score"] for pid, c in self.cars.items()}
        res = self.auto_result(scores, higher_better=True)
        if not res.get("draw"):
            if res["kind"] == "teams":
                t0 = sum(scores[p["id"]] for p in self.players if p["team"] == 0)
                t1 = sum(scores[p["id"]] for p in self.players if p["team"] == 1)
                res["summary"] = (f"🏆 {self.room.team_names[res['winners'][0]]} 승리! "
                                  f"(점수 {t0} : {t1}) 🍺 {self.room.team_names[res['losers'][0]]} 벌칙!")
            else:
                best_kos = max(c["kos"] for c in self.cars.values())
                if best_kos > 0:
                    k = next(pid for pid, c in self.cars.items() if c["kos"] == best_kos)
                    res["detail"] = f"최다 격추 {self._name(k)} ({best_kos}회)"
        self.finish(res)

    def _end(self):
        if self.phase != "playing":
            return
        self.cancel(self.end_timer)
        self.end_timer = None
        t = getattr(self, "_tick_task", None)
        if t is not None and not t.done():
            t.cancel()
        self._finalize_result()

    # ------------------------------------------------------------------
    def _car_public(self, c):
        return {
            "x": round(c["x"], 1), "y": round(c["y"], 1),
            "ang": round(c["ang"], 3),
            "hp": c["hp"], "maxHp": self.MAX_HP,
            "score": c["score"], "kos": c["kos"],
            "boost": bool(c["boost_until"] and c["boost_until"] > now_ms()),
            "boostUntil": c["boost_until"], "boostNext": c["boost_next"],
            "invuln": c["invuln"] > now_ms(),
            "respawning": bool(c["respawn_at"]),
            "respawnAt": c["respawn_at"],
            "hitAt": c["hit_at"],
            "gone": c["gone"],
        }

    def host_state(self):
        s = self.base_state()
        s.update({
            "sub": "play" if self.phase == "playing" else "over",
            "W": self.W, "H": self.H, "r": self.R,
            "endAt": self.end_at, "duration": self.DURATION_MS,
            "boostMs": self.BOOST_MS, "boostCd": self.BOOST_CD,
            "cars": {pid: self._car_public(c) for pid, c in self.cars.items()},
        })
        return s

    def player_state(self, pid):
        s = self.ps_base(pid)
        c = self.cars.get(pid)
        my = None
        if c is not None:
            my = self._car_public(c)
            my.update({
                "x": c["x"], "y": c["y"],
                "ix": c["ix"], "iy": c["iy"],
            })
        s.update({
            "sub": "play" if self.phase == "playing" else "over",
            "W": self.W, "H": self.H,
            "endAt": self.end_at, "duration": self.DURATION_MS,
            "boostMs": self.BOOST_MS, "boostCd": self.BOOST_CD,
            "my": my,
            "spectator": c is None,
        })
        return s
