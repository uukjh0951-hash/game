# -*- coding: utf-8 -*-
"""게임 레지스트리.

새 게임 추가:
  1) party/games/ 아래에 새 파일을 만들고 Game을 상속한 클래스를 작성
  2) 아래에 import 후 register() 호출 (순서 = 화면에 보이는 순서)
"""
from .base import Game
from .nunchi import Nunchi
from .oxquiz import OXQuiz
from .stopwatch import Stopwatch
from .mole import Mole
from .liar import Liar
from .chosung import Chosung
from .bumper import Bumper
from .hibiscus import Hibiscus
from .akki import Akki
from .spotdiff import SpotDiff
from .wordchain import WordChain

GAMES = {}


def register(cls):
    GAMES[cls.id] = cls
    return cls


for _cls in (Nunchi, OXQuiz, Stopwatch, Mole, Liar, Chosung, Bumper, Hibiscus, Akki, SpotDiff, WordChain):
    register(_cls)


def catalog():
    """호스트 화면에 내려 줄 게임 목록."""
    out = []
    for cls in GAMES.values():
        out.append({
            "id": cls.id,
            "name": cls.name,
            "emoji": cls.emoji,
            "desc": cls.desc,
            "tag": cls.tag,
            "counts": list(cls.counts),
            "soloCounts": list(cls.solo_counts) if cls.solo_counts else list(cls.counts),
            "default": cls.default,
        })
    return out
