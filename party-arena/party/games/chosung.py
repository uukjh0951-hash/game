# -*- coding: utf-8 -*-
"""🔤 초성퀴즈 — 초성만 보고 4지선다 정답 맞히기. 5문제, 문제마다 10초."""
import random

from .base import Game, now_ms
from ..words import CHOSUNG_QUIZ

CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ"


def chosung_of(word: str) -> str:
    """한글 단어에서 초성만 뽑는다. (띄어쓰기·기호는 건너뜀)"""
    out = []
    for ch in word:
        code = ord(ch)
        if 0xAC00 <= code <= 0xD7A3:
            out.append(CHO[(code - 0xAC00) // 588])
        elif ch.isalnum():
            out.append(ch)
    return "".join(out)


class Chosung(Game):
    id = "chosung"
    name = "초성퀴즈"
    emoji = "🔤"
    desc = "초성만 보고 정답을 맞혀라! 힌트를 듣고 10초 안에 4개 중 하나를 고르세요. 5문제!"
    tag = "2~10명 · 어휘력 · 순발력"
    counts = (2, 4, 6, 8, 10)
    solo_counts = (2, 3, 4, 5, 6, 7, 8, 9, 10)
    default = 4
    total_rounds = 5

    ANSWER_MS = 10_000
    REVEAL_MS = 4500

    def start(self):
        picked = random.sample(CHOSUNG_QUIZ, self.total_rounds)
        self.questions = []
        for cat, ans, hint, wrongs in picked:
            opts = [ans] + list(wrongs)
            random.shuffle(opts)
            self.questions.append({
                "cat": cat, "ans": ans, "hint": hint,
                "cho": chosung_of(ans), "options": opts,
                "ai": opts.index(ans),
            })
        self.scores = {p["id"]: 0 for p in self.players}
        self.timer = None
        self.round_no = 1
        self.answers = {}
        self.deltas = {}
        self.q = self.questions[0]
        self._begin_question()

    # ------------------------------------------------------------------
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
        if self.phase != "playing" or self.sub != "answer":
            return
        self.sub = "reveal"
        ai = self.q["ai"]
        for p in self.players:
            pid = p["id"]
            ok = self.answers.get(pid) == ai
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

    def _name(self, pid):
        p = self.player_info(pid)
        return p["name"] if p else "?"

    def _finalize(self):
        res = self.auto_result(self.scores, higher_better=True)
        if not res.get("draw"):
            if res["kind"] == "teams":
                t0 = sum(self.scores[p["id"]] for p in self.players if p["team"] == 0)
                t1 = sum(self.scores[p["id"]] for p in self.players if p["team"] == 1)
                res["summary"] = (f"🏆 {self.room.team_names[res['winners'][0]]} 승리! "
                                  f"(정답 {t0} : {t1}) 🍺 {self.room.team_names[res['losers'][0]]} 벌칙!")
            else:
                res["summary"] = (f"🏆 {' · '.join(self._name(i) for i in res['winners'])} 우승! "
                                  f"🍺 {' · '.join(self._name(i) for i in res['losers'])} 벌칙!")
        self.finish(res)

    # ------------------------------------------------------------------
    def on_player(self, pid, msg):
        if msg.get("a") != "answer" or self.phase != "playing" or self.sub != "answer":
            return
        if pid not in self.scores:
            return
        v = msg.get("v")
        if isinstance(v, bool) or not isinstance(v, int):
            return
        if not (0 <= v < len(self.q["options"])):
            return
        self.answers[pid] = v       # 0초 전까지 변경 가능
        self.touch()

    # ------------------------------------------------------------------
    def _q_public(self):
        rev = self.sub == "reveal"
        q = self.q
        out = {"cat": q["cat"], "cho": q["cho"], "hint": q["hint"], "options": list(q["options"])}
        if rev:
            out["ans"] = q["ai"]
            out["word"] = q["ans"]
            out["why"] = f"'{q['ans']}'의 초성은 {q['cho']}!"
        return out

    def host_state(self):
        s = self.base_state()
        rev = self.sub == "reveal"
        s.update({
            "sub": self.sub,
            "deadline": self.deadline,
            "qIndex": self.round_no,
            "q": self._q_public(),
            "answered": list(self.answers.keys()),
            "answers": dict(self.answers) if rev else None,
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
