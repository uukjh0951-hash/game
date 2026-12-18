# -*- coding: utf-8 -*-
"""⭕❌ 상식 OX 퀴즈 — 6문제, 문제마다 10초 안에 O/X 선택. 많이 맞힌 사람/팀 승리."""
import random

from .base import Game, now_ms
from ..words import OX_QUESTIONS


class OXQuiz(Game):
    id = "ox"
    name = "상식 OX 퀴즈"
    emoji = "⭕"
    desc = "문장이 맞으면 ⭕, 틀리면 ❌! 10초 안에 고르고, 많이 맞힌 사람이 승리!"
    tag = "2~10명 · 상식 · 순발력"
    counts = (2, 4, 6, 8, 10)
    solo_counts = (2, 3, 4, 5, 6, 7, 8, 9, 10)
    default = 4
    total_rounds = 6

    ANSWER_MS = 10_000
    REVEAL_MS = 4500

    def start(self):
        picked = random.sample(OX_QUESTIONS, self.total_rounds)
        self.questions = [{"q": q, "a": a, "why": why} for q, a, why in picked]
        self.scores = {p["id"]: 0 for p in self.players}
        self.timer = None
        self.round_no = 1
        self._begin_question()

    def _begin_question(self):
        self.sub = "answer"
        self.answers = {}
        self.deltas = {}
        self.q = self.questions[self.round_no - 1]
        self.deadline = now_ms() + self.ANSWER_MS
        self.timer = self.after(self.ANSWER_MS, self._reveal)
        self.touch()

    def _reveal(self):
        self.cancel(self.timer)
        self.timer = None
        if self.phase != "playing":
            return
        self.sub = "reveal"
        ans = bool(self.q["a"])
        for p in self.players:
            pid = p["id"]
            ok = self.answers.get(pid) == ans
            self.deltas[pid] = 1 if ok else 0
            if ok:
                self.scores[pid] += 1
        self.deadline = now_ms() + self.REVEAL_MS
        if self.round_no >= self.total_rounds:
            self.timer = self.after(self.REVEAL_MS, self._finalize)
        else:
            self.timer = self.after(self.REVEAL_MS, self._next_question)
        self.touch()

    def _next_question(self):
        self.round_no += 1
        self._begin_question()

    def _finalize(self):
        res = self.auto_result(self.scores, higher_better=True)
        if not res.get("draw"):
            name_of = {p["id"]: p["name"] for p in self.players}
            if res["kind"] == "teams":
                t0 = sum(self.scores[p["id"]] for p in self.players if p["team"] == 0)
                t1 = sum(self.scores[p["id"]] for p in self.players if p["team"] == 1)
                res["summary"] = (f"🏆 {self.room.team_names[res['winners'][0]]} 승리! "
                                  f"(정답 {t0} : {t1}) 🍺 {self.room.team_names[res['losers'][0]]} 벌칙!")
            else:
                res["summary"] = (f"🏆 {' · '.join(name_of[i] for i in res['winners'])} 우승! "
                                  f"🍺 {' · '.join(name_of[i] for i in res['losers'])} 벌칙!")
        self.finish(res)

    # ------------------------------------------------------------------
    def on_player(self, pid, msg):
        if msg.get("a") != "answer" or self.phase != "playing" or self.sub != "answer":
            return
        if pid not in self.scores:
            return
        v = msg.get("v")
        if not isinstance(v, bool):
            return
        self.answers[pid] = v       # 0초 전까지 변경 가능
        self.touch()

    # ------------------------------------------------------------------
    def _q_public(self):
        rev = self.sub == "reveal"
        return {
            "text": self.q["q"],
            "a": self.q["a"] if rev else None,
            "why": self.q["why"] if rev else None,
        }

    def host_state(self):
        s = self.base_state()
        rev = self.sub == "reveal"
        s.update({
            "sub": self.sub,
            "deadline": self.deadline,
            "qIndex": self.round_no,
            "q": self._q_public(),
            "answered": list(self.answers.keys()),
            "answers": {k: bool(v) for k, v in self.answers.items()} if rev else None,
            "deltas": dict(self.deltas) if rev else None,
            "scores": dict(self.scores),
        })
        return s

    def player_state(self, pid):
        s = self.ps_base(pid)
        rev = self.sub == "reveal"
        is_p = pid in self.scores
        s.update({
            "sub": self.sub,
            "deadline": self.deadline,
            "qIndex": self.round_no,
            "q": self._q_public(),
            "my": (self.answers.get(pid) if (is_p and pid in self.answers) else None),
            "score": self.scores.get(pid),
            "delta": self.deltas.get(pid) if (rev and is_p) else None,
        })
        return s
