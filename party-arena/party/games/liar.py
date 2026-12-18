# -*- coding: utf-8 -*-
"""🕵️ 라이어 게임 — 한 명만 제시어를 모른다. 설명 → 투표 → 라이어 검거!"""
import random

from .base import Game, now_ms
from ..words import LIAR_WORDS


class Liar(Game):
    id = "liar"
    name = "라이어 게임"
    emoji = "🕵️"
    desc = "모두 같은 제시어를 받지만 한 명만 몰라요! 한 명씩 설명하고, 투표로 라이어를 찾아내세요."
    tag = "3~10명 · 추리 · 술게임"
    counts = (4, 6, 8, 10)
    solo_counts = (3, 4, 5, 6, 7, 8, 9, 10)
    default = 4

    VOTE_MS = 45_000

    def start(self):
        self.category, self.word = random.choice(LIAR_WORDS)
        self.liar = random.choice([p["id"] for p in self.players])
        order = [p["id"] for p in self.players]
        random.shuffle(order)
        self.order = order
        self.name_of = {p["id"]: p["name"] for p in self.players}
        self.team_of = {p["id"]: p["team"] for p in self.players}
        self.sub = "clues"
        self.votes = {}
        self.deadline = None
        self.reveal = None
        self.timer = None
        self.touch()

    # ------------------------------------------------------------------
    def on_host(self, msg):
        if msg.get("a") == "to_vote" and self.phase == "playing" and self.sub == "clues":
            self.sub = "vote"
            self.votes = {}
            self.deadline = now_ms() + self.VOTE_MS
            self.cancel(self.timer)
            self.timer = self.after(self.VOTE_MS, self._tally)
            self.touch()

    def on_player(self, pid, msg):
        if msg.get("a") != "vote" or self.phase != "playing" or self.sub != "vote":
            return
        if pid not in self.name_of:
            return
        target = msg.get("target")
        if not isinstance(target, str) or target == pid or target not in self.name_of:
            return
        self.votes[pid] = target       # 결과 발표 전까지 변경 가능
        self._tally_if_all_voted()

    def on_player_left(self, pid):
        # 투표 중이던 참가자가 나가면 남은 온라인 참가자 전원이 투표했는지 다시 확인
        if self.phase == "playing" and self.sub == "vote":
            self._tally_if_all_voted()

    def _tally_if_all_voted(self):
        online = [p for p in self.players if self.room.is_online(p["id"])]
        if online and all(p["id"] in self.votes for p in online):
            self._tally()
        else:
            self.touch()

    def _tally(self):
        if self.phase != "playing" or self.sub != "vote":
            return
        self.cancel(self.timer)
        self.timer = None
        counts = {}
        for t in self.votes.values():
            counts[t] = counts.get(t, 0) + 1
        accused = None
        tie = False
        if counts:
            top = max(counts.values())
            cands = [pid for pid, c in counts.items() if c == top]
            tie = len(cands) > 1
            accused = random.choice(cands)
        caught = accused == self.liar
        self.sub = "reveal"
        self.deadline = None
        self.reveal = {
            "liar": {"id": self.liar, "name": self.name_of[self.liar]},
            "word": self.word,
            "category": self.category,
            "accused": {"id": accused, "name": self.name_of.get(accused, "?")} if accused else None,
            "tie": tie,
            "caught": caught,
            "votes": [{"from": self.name_of.get(f, "?"), "to": self.name_of.get(t, "?")}
                      for f, t in self.votes.items()],
        }
        citizens = [pid for pid in self.name_of if pid != self.liar]
        if caught:
            res = {"kind": "players", "winners": citizens, "losers": [self.liar],
                   "summary": f"🕵️ 라이어 {self.name_of[self.liar]} 검거! 시민 승리 🏆 · 라이어 🍺!"}
        else:
            res = {"kind": "players", "winners": [self.liar], "losers": citizens,
                   "summary": f"😈 라이어 {self.name_of[self.liar]} 탈출 성공! 🏆 · 시민들 🍺!"}
        self.finish(res)

    # ------------------------------------------------------------------
    def host_state(self):
        s = self.base_state()
        s.update({
            "sub": self.sub,
            "category": self.category,
            "order": list(self.order),
            "votedCount": len(self.votes),
            "deadline": self.deadline,
            "reveal": self.reveal,
            # 제시어는 결과 발표 때만 큰 화면에 공개
            "word": self.reveal["word"] if self.reveal else None,
        })
        return s

    def player_state(self, pid):
        s = self.ps_base(pid)
        is_p = pid in self.name_of
        s.update({
            "sub": self.sub,
            "category": self.category,
            "order": list(self.order),
            "deadline": self.deadline,
            "votedCount": len(self.votes),
            "isLiar": (pid == self.liar) if is_p else None,
            "word": ((None if pid == self.liar else self.word) if is_p else None),
            "myVote": self.votes.get(pid),
            "others": [{"id": p["id"], "name": p["name"], "team": p["team"]}
                       for p in self.players if p["id"] != pid],
            "reveal": self.reveal,
        })
        return s
