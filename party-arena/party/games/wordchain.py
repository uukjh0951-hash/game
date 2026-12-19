# -*- coding: utf-8 -*-
"""🔗 끝말잇기 — AI가 고른 첫 단어로 시작! 돌아가며 45초 안에 끝 글자로 시작하는 단어를
채팅(입력) 또는 음성으로 잇는다. 못 잇으면 탈락, 마지막까지 남은 사람(팀)이 승리!"""
import random
import re

from .base import Game, now_ms

# AI(서버)가 무작위로 골라 주는 첫 단어 은행 — 끝 글자로 이어가기 좋은 단어들
FIRST_WORDS = (
    "가방", "나무", "바다", "자동차", "학교", "우주", "고양이", "라면", "축구", "피자",
    "호랑이", "바나나", "딸기", "수박", "비행기", "자전거", "무지개", "도서관", "냉장고", "안경",
    "시계", "연필", "공책", "시장", "기차", "사자", "고구마", "감자", "옥수수", "해바라기",
    "텔레비전", "냉면", "김치", "떡볶이", "만두", "샌드위치", "우산", "별자리", "타임머신", "물병",
    "지우개", "가로등", "소화기", "비상구", "자판기", "고래", "사과", "포도", "복숭아", "구름빵",
)

_HANGUL_RE = re.compile(r"^[가-힣]+$")
_STRIP_RE = re.compile(r"[\s.,!?~'\"“”‘’`·…\-_/\\()\[\]{}<>:;]+")


def normalize_word(text):
    """입력한 단어를 정리한다. (공백·문장부호 제거, 한글 음절만 허용)
    반환: (단어, None) 또는 (None, 오류 메시지)"""
    if not isinstance(text, str):
        return None, "단어를 입력해 주세요!"
    s = _STRIP_RE.sub("", text)
    if not s:
        return None, "단어를 입력해 주세요!"
    if len(s) > WordChain.MAX_WORD_LEN:
        return None, f"단어는 {WordChain.MAX_WORD_LEN}글자 이하로 입력해 주세요!"
    if not _HANGUL_RE.match(s):
        return None, "한글 단어만 입력할 수 있어요!"
    return s, None


def _josa_ro(syllable):
    """받침 유무에 따라 '로' / '으로' 를 고른다."""
    code = ord(syllable) - 0xAC00
    return "으로" if (code % 28) else "로"


def _josa_eun(word):
    """받침 유무에 따라 '은' / '는' 을 고른다."""
    code = ord(word[-1]) - 0xAC00
    return "은" if (code % 28) else "는"


class WordChain(Game):
    id = "wordchain"
    name = "끝말잇기"
    emoji = "🔗"
    desc = "AI가 정해 준 첫 단어로 시작! 순서대로 돌아가며 45초 안에 끝 글자로 시작하는 단어를 채팅이나 음성으로 잇세요. 못 잇으면 탈락, 마지막까지 남으면 우승!"
    tag = "2~10명 · 어휘력 · 순발력"
    counts = (2, 4, 6, 8, 10)
    solo_counts = (2, 3, 4, 5, 6, 7, 8, 9, 10)
    default = 4
    total_rounds = 1

    TURN_MS = 45_000          # 한 사람당 제한 시간 (45초)
    MAX_WORD_LEN = 15         # 최대 글자 수

    # ------------------------------------------------------------------
    def start(self):
        order = [p["id"] for p in self.players]
        random.shuffle(order)
        self.order = order
        self.n = len(order)
        self.alive = {pid: True for pid in order}
        self.elim_order = []           # 탈락한 순서
        self.elim_reason = {}          # pid -> timeout | left | offline
        self.fb = {}                   # pid -> {seq, msg} (본인에게만 보이는 오답 안내)
        self.fb_seq = 0

        self.start_word = random.choice(FIRST_WORDS)
        self.chain = [{"word": self.start_word, "pid": None, "name": "AI", "team": None,
                       "slot": -1, "ai": True}]
        self.used = {self.start_word}

        self.sub = "play"
        self.turn = None
        self.turn_idx = -1
        self.turn_seq = 0
        self.turn_started = None
        self.deadline = None
        self.timer = None
        self.winner = None
        self.ranking = []
        self._pass_turn()              # 첫 차례(오프라인 참가자는 건너뛰며 탈락 처리)

    # ------------------------------------------------------------------
    # 진행
    # ------------------------------------------------------------------
    def _name(self, pid):
        p = self.player_info(pid)
        return p["name"] if p else "?"

    def _live(self):
        return [pid for pid in self.order if self.alive.get(pid)]

    def _required(self):
        return self.chain[-1]["word"][-1]

    def _elim_public(self):
        out = []
        for pid in self.elim_order:
            p = self.player_info(pid)
            out.append({"pid": pid, "name": p["name"] if p else "?", "team": p["team"] if p else None,
                        "slot": p["slot"] if p else 0, "reason": self.elim_reason.get(pid, "timeout")})
        return out

    def _reject(self, pid, msg):
        self.fb_seq += 1
        self.fb[pid] = {"seq": self.fb_seq, "msg": msg}
        self.touch()

    def _eliminate(self, pid, reason):
        if not self.alive.get(pid):
            return
        self.alive[pid] = False
        self.elim_order.append(pid)
        self.elim_reason[pid] = reason

    def _pass_turn(self):
        """다음 차례를 시작한다. 탈락자·오프라인 참가자는 건너뛴다. 남은 사람이 1명 이하면 종료."""
        if self.phase != "playing":
            return
        for _ in range(self.n * 2 + 2):
            if len(self._live()) <= 1:
                self._finish_game()
                return
            self.turn_idx = (self.turn_idx + 1) % self.n
            pid = self.order[self.turn_idx]
            if not self.alive.get(pid):
                continue
            if not self.room.is_online(pid):
                self._eliminate(pid, "offline")
                continue
            self.turn = pid
            self.turn_seq += 1
            now = now_ms()
            self.turn_started = now
            self.deadline = now + self.TURN_MS
            self.cancel(self.timer)
            self.timer = self.after(self.TURN_MS, self._on_timeout)
            self.touch()
            return
        self._finish_game()

    def _on_timeout(self):
        if self.phase != "playing" or self.sub != "play" or not self.turn:
            return
        if now_ms() + 10 < (self.deadline or 0):
            return                      # 예전 타이머가 늦게 깨어난 경우
        pid = self.turn
        self.cancel(self.timer)
        self.timer = None
        self._eliminate(pid, "timeout")
        self._pass_turn()

    def _finish_game(self):
        if self.phase != "playing":
            return
        self.cancel(self.timer)
        self.timer = None
        self.sub = "end"
        self.deadline = None
        self.turn = None
        live = self._live()
        if not live:
            kind = "teams" if self.room.mode == "team" else "players"
            res = {"kind": kind, "winners": [], "losers": [], "draw": True,
                   "summary": "무승부! 끝까지 남은 사람이 없어요 😅"}
            self.winner = None
            self.ranking = []
            self.finish(res)
            return

        winner = live[0]
        self.winner = winner
        self.ranking = [winner] + list(reversed(self.elim_order))
        wname = self._name(winner)
        detail = " · ".join(f"{i + 1}위 {self._name(pid)}" for i, pid in enumerate(self.ranking[:5]))
        if self.room.mode == "team" and self.player_info(winner)["team"] in (0, 1):
            wt = self.player_info(winner)["team"]
            wn, ln = self.room.team_names[wt], self.room.team_names[1 - wt]
            res = {"kind": "teams", "winners": [wt], "losers": [1 - wt], "draw": False,
                   "summary": f"🏆 {wn} 승리! 최후의 생존자 {wname} 🏆 · 🍺 {ln} 벌칙!",
                   "detail": detail}
        else:
            worst = self.elim_order[0] if self.elim_order else None
            if worst:
                res = {"kind": "players", "winners": [winner], "losers": [worst], "draw": False,
                       "summary": f"🏆 {wname} 우승! 🍺 {self._name(worst)} 벌칙!", "detail": detail}
            else:
                res = {"kind": "players", "winners": [winner], "losers": [], "draw": False,
                       "summary": f"🏆 {wname} 우승!", "detail": detail}
        self.finish(res)

    # ------------------------------------------------------------------
    # 참가자 입력
    # ------------------------------------------------------------------
    def on_player(self, pid, msg):
        if msg.get("a") != "word":
            return
        if self.phase != "playing" or self.sub != "play":
            return
        if pid != self.turn or not self.alive.get(pid):
            return                      # 내 차례가 아니면 조용히 무시
        if self.deadline is not None and now_ms() >= self.deadline:
            self._on_timeout()
            return

        word, err = normalize_word(msg.get("text"))
        if err:
            self._reject(pid, err)
            return
        required = self._required()
        if word[0] != required:
            self._reject(pid, f"'{required}'{_josa_ro(required)} 시작하는 단어를 입력하세요!")
            return
        if word in self.used:
            self._reject(pid, f"'{word}'{_josa_eun(word)} 이미 나온 단어예요!")
            return

        p = self.player_info(pid)
        self.used.add(word)
        self.chain.append({"word": word, "pid": pid, "name": p["name"], "team": p["team"],
                           "slot": p["slot"], "ai": False})
        self.cancel(self.timer)
        self.timer = None
        self._pass_turn()

    def on_player_left(self, pid):
        if self.phase != "playing" or not self.alive.get(pid):
            return
        if pid != self.turn:
            return                      # 차례가 아닐 때는 재접속을 기다린다 (차례가 오면 오프라인 탈락)
        self.cancel(self.timer)
        self.timer = None
        self._eliminate(pid, "left")
        self._pass_turn()

    # ------------------------------------------------------------------
    # 상태 직렬화
    # ------------------------------------------------------------------
    def _public(self):
        return {
            "sub": self.sub,
            "turn": self.turn,
            "turnSeq": self.turn_seq,
            "deadline": self.deadline,
            "turnMs": self.TURN_MS,
            "required": self._required(),
            "startWord": self.start_word,
            "chain": [dict(x) for x in self.chain],
            "order": list(self.order),
            "alive": self._live(),
            "eliminated": self._elim_public(),
            "winner": self.winner,
            "ranking": list(self.ranking),
            "minLen": 1,
            "maxLen": self.MAX_WORD_LEN,
        }

    def host_state(self):
        s = self.base_state()
        s.update(self._public())
        s["usedCount"] = len(self.used)
        return s

    def player_state(self, pid):
        s = self.ps_base(pid)
        s.update(self._public())
        is_p = pid in self.alive
        s.update({
            "isTurn": bool(is_p and self.phase == "playing" and self.turn == pid and self.alive.get(pid)),
            "yourAlive": bool(is_p and self.alive.get(pid)),
            "aliveCount": len(self._live()),
            "fb": self.fb.get(pid),
        })
        return s
