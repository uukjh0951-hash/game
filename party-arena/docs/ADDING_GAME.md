# 🧩 새 미니게임 추가하기

파티 아레나는 **서버가 게임 로직 · 타이머 · 점수를 모두 판정**하고, 호스트 화면과 휴대폰은
서버가 내려 주는 상태를 그리기만 하는 구조입니다. 그래서 새 게임 하나를 붙이려면 아래 5곳만 건드리면 됩니다.

| # | 할 일 | 파일 |
|---|---|---|
| 1 | 게임 로직 클래스 작성 (`Game` 상속) | `party/games/<id>.py` (새 파일) |
| 2 | 게임 등록 | `party/games/__init__.py` |
| 3 | 큰 화면 렌더러 `HostGames[<id>]` | `web/js/games-host.js` |
| 4 | 휴대폰 렌더러 `CtlGames[<id>]` | `web/js/games-join.js` |
| 5 | (선택) 스타일 | `web/css/host.css`, `web/css/join.css` |

호스트 화면의 게임 카드 · 인원 선택 모달 · 연습 모드 · 결과 배너 · 점수판 · 경기 기록 · 관전 화면은
**자동으로** 붙습니다.

---

## 0. 데이터 흐름 한눈에 보기

```
[휴대폰]                      [서버 game.py]                     [호스트 화면]
  버튼 탭  ── action ──▶  on_player(pid, msg) ─┐
  (또는 호스트 버튼) ───▶  on_host(msg)          │ 상태 변경 + self.touch()
                                                ▼
                     ┌──────────── room.touch() ────────────┐
                     │  호스트에게:  sync { game: host_state() } │
                     │  참가자마다:  sync { game: player_state(pid) } │
                     └──────────────────────────────────────┘
  render(g, body) ◀───────────────┘            render(g, room, body) ◀──┘
```

- `touch()` 는 같은 틱에 여러 번 불려도 전송을 한 번으로 합칩니다. **상태가 바뀌면 `self.touch()` 를 부르세요.**
- 호스트와 참가자는 서로 다른 상태를 받습니다. 비밀 정보(제시어, 정답, 남의 선택 등)는
  `player_state(pid)` 에만, 그것도 **필요한 사람에게만** 넣으세요.
- `player_state(pid)` 에서 `self.ps_base(pid)` 를 쓰면 이번 판에 안 뽑힌 사람은 자동으로
  `v: "spectator"` 가 됩니다. `v === "player"` 일 때만 컨트롤러를 그리고, 아니면 `spectatorView(g)` 를 쓰세요.

---

## 1. 서버: 게임 클래스

`party/games/` 에 새 파일을 만들고 `Game` 을 상속합니다.

### 메타데이터 (클래스 속성)

| 속성 | 설명 |
|---|---|
| `id` | 게임 ID (URL · JS의 `HostGames[id]` 키와 같아야 함). 영문 소문자 권장 |
| `name`, `emoji`, `desc`, `tag` | 카드에 표시되는 이름 · 이모지 · 설명 · 태그 |
| `counts` | 팀전 인원 목록 (짝수) — 예: `(2, 4, 6, 8, 10)` |
| `solo_counts` | 개인전 인원 목록 (`None` 이면 `counts` 사용) |
| `default` | 기본 선택 인원 |
| `total_rounds` | 전체 라운드 수 (여러 라운드 게임이면 지정, 기본 1) |

### 수명주기 · 오버라이드

| 메서드 | 언제 | 해야 할 일 |
|---|---|---|
| `start(self)` | 게임 시작 시 1회 | 상태 초기화, 첫 라운드 시작 |
| `cleanup(self)` | 종료 · 중단 시 | `super().cleanup()` 이 타이머를 모두 취소합니다. `asyncio.Task` 를 직접 만들었다면 여기서 취소하세요 |
| `on_host(self, msg)` | 호스트 액션 | 예: `msg['a'] == 'to_vote'` |
| `on_player(self, pid, msg)` | 참가자 액션 | 예: `msg['a'] == 'press'` |
| `on_player_left(self, pid)` | 참가자 이탈 · 연결 끊김 | 필요할 때만 (예: 라이어 투표 자동 집계) |
| `host_state(self)` | 동기화 때마다 | 큰 화면에 보낼 JSON dict |
| `player_state(self, pid)` | 동기화 때마다 | 그 참가자의 휴대폰에 보낼 JSON dict |

### 자주 쓰는 도구 (`Game` 기반 클래스 제공)

| 도구 | 설명 |
|---|---|
| `self.after(ms, fn)` | `ms` 뒤에 `fn()` 실행. 게임이 끝나면 자동 취소됨. 반환값을 `self.timer` 에 저장해 두고 `self.cancel(self.timer)` 로 취소 |
| `self.finish(result)` | 결과 확정 → 점수판 · 기록 반영 + `phase = "result"` + 전송 |
| `self.auto_result(scores, higher_better=True, solo=False)` | 점수 dict로 표준 결과를 만들어 줌 (팀 합계 또는 개인 순위, 동점이면 무승부) |
| `self.players` | 이번 판 참가자 `[{id, name, team, slot}, ...]` (`team`: 팀전 0/1, 개인전 `None`) |
| `self.room.team_names`, `self.room.mode` | 팀 이름 · `'team'`/`'solo'` |
| `self.room.is_online(pid)`, `self.room.deliver(pid, obj)` | 온라인 여부 · 특정 휴대폰으로만 메시지 전송 (두더지가 사용) |
| `now_ms()` | 서버 현재 시각(ms). `deadline` 계산에 사용 |
| `self.practice`, `self.phase`, `self.round_no`, `self.sub` | 연습 여부 · `'playing'`/`'result'` · 현재 라운드 · 게임별 세부 단계 |

### 결과(result) 형식

```python
{
    "kind": "teams",                 # "teams" | "players"
    "winners": [0],                  # teams: 팀 번호(0/1), players: 참가자 pid
    "losers": [1],                   # 점수판에서 🍺 벌칙을 받을 쪽
    "draw": False,                   # True 면 점수 변화 없음
    "summary": "🏆 블루 승리! (14 : 12) 🍺 레드 벌칙!",   # 결과 배너 · 기록에 표시
    "detail": "선택",                 # 결과 배너 아래 작은 글씨
}
```

- `kind: "teams"` → `room.wins[winners] += 1`, `room.drinks[losers] += 1`
- `kind: "players"` → `p.pw += 1` (winners), `p.pd += 1` (losers)
- `self.practice` 가 `True` 면 점수판에는 아무것도 반영되지 않고 기록에 `[연습]` 이 붙습니다. (게임 코드에서 따로 처리할 필요 없음)
- 직접 dict 를 만들어 `self.finish(result)` 에 넘겨도 됩니다. (라이어 게임처럼)

### 프런트엔드가 자동으로 해 주는 것

- `g.phase === "result"` 이면 호스트 화면에 **결과 배너 · 한 판 더 · 로비로** 버튼이 자동으로 나타납니다.
- `g.round` / `g.totalRounds` 는 상단 배지 `2 / 5 라운드` 로 표시됩니다.
- `data-deadline="<서버 ms>"` + `data-total="<전체 ms>"` 를 가진 요소는 매 프레임 자동 갱신됩니다.
  - `.bar-fill` 이면 진행바 너비, 그 외에는 남은 초 숫자. (`Clock.left(deadline)` 사용)
- `data-act="내액션"` 버튼을 호스트 화면 `#gvBody` 안에 두면 클릭 시 `{t:'action', a:'내액션'}` 이 서버로 갑니다. (`ctx.send` 로 직접 보내도 됨)
- 컨트롤러에서 `Ctl.send({t:'action', ...})` 는 참가자 액션으로 서버에 전달됩니다.

---

## 2. 등록

`party/games/__init__.py`:

```python
from .reaction import Reaction
...
for _cls in (Nunchi, OXQuiz, Stopwatch, Mole, Liar, Reaction):
    register(_cls)
```

순서가 곧 호스트 화면의 게임 카드 순서입니다. `python -X utf8 -c "from party.games import catalog; print([g['id'] for g in catalog()])"` 로 확인하세요.

---

## 3. 호스트(큰 화면) 렌더러

`web/js/games-host.js` 끝에 추가합니다.

```js
HostGames.reaction = {
  render(g, room, body) {
    // g: host_state() 결과, room: 방 상태, body: #gvBody
    body.innerHTML = `...`;
  },
  // tick(g) { ... },   // 필요하면 매 프레임 호출됨 (data-deadline 은 자동이라 대부분 불필요)
};
```

- 사용 가능한 공용 헬퍼: `esc()`, `HG.chip(g, p)`, `HG.resultBanner(g)`, `toneClass(team, slot)` 등 (`games-host.js` 상단 참고)
- 결과 화면(`g.phase === 'result'`)일 때는 `HG.resultBanner(g)` 를 넣어 주세요.
- 미러 화면(`ctx.mirror === true`)에서는 조작 버튼을 숨기거나 비활성화하세요. (`ctx.send` 를 써도 미러에선 서버가 무시하지만, 보이는 게 깔끔합니다)

## 4. 휴대폰 컨트롤러 렌더러

`web/js/games-join.js` 끝에 추가합니다.

```js
CtlGames.reaction = {
  render(g, body) {
    if (g.v !== 'player') { body.innerHTML = spectatorView(g); return; }
    // g: player_state(pid) 결과, body: #ctlBody
    body.innerHTML = `...`;
    // 버튼 이벤트 연결 ...
  },
  // tick(g) { ... },     // 필요할 때만
  // reset() { ... },     // 새 판이 시작될 때 모듈 내부 상태 초기화
  // onMsg(m) { ... },    // 서버가 보낸 타겟 메시지 처리 (join.js 의 onMessage 스위치에 case 추가 필요)
};
```

- `body.innerHTML` 을 통째로 다시 그리는 방식이라, 상태가 바뀔 때마다 `render` 가 다시 불립니다.
  입력 중인 `<input>` 이나 깜빡임이 문제되는 UI 가 있다면 모듈 내부에 이전 상태를 저장해 두고 최소한만 바꾸세요.
- `spectatorView(g)` 는 "이번 판은 관전!" 화면을 만들어 줍니다.
- 두더지처럼 상태 동기화 외에 **타겟 메시지**(`room.deliver(pid, {...})`)를 받고 싶다면 `web/js/join.js` 의 `onMessage` 에
  `case '내메시지': CtlGames.<id>.onMsg?.(m); break;` 를 추가하세요.

---

## 5. 완성 예제: ⚡ 반응속도 대결

"아직 참을성…" 인 동안 버튼을 누르면 실격, **⚡ 지금!** 이 뜨면 가장 먼저 누른 사람이 3점(2등 2점, 3등 1점).
3라운드 합계로 승부하는 게임을 처음부터 끝까지 만들어 봅니다.

### 5-1. `party/games/reaction.py`

```python
# -*- coding: utf-8 -*-
"""⚡ 반응속도 대결 — 신호가 켜지면 가장 먼저 누른 사람이 이긴다!"""
import random

from .base import Game, now_ms


class Reaction(Game):
    id = "reaction"
    name = "반응속도 대결"
    emoji = "⚡"
    desc = "불이 켜지는 순간 가장 먼저 버튼을 누르세요! 너무 일찍 누르면 그 라운드는 실격!"
    tag = "2~10명 · 순발력 · 순위"
    counts = (2, 4, 6, 8, 10)
    solo_counts = (2, 3, 4, 5, 6, 7, 8, 9, 10)
    default = 4
    total_rounds = 3

    WAIT_MIN, WAIT_MAX = 2000, 5000   # 신호까지 기다리는 시간 (무작위)
    ROUND_MS = 8000                   # 신호 후 이 시간이 지나면 라운드 종료
    REVEAL_MS = 3500
    AWARDS = (3, 2, 1)                # 1·2·3등 점수

    def start(self):
        self.scores = {p["id"]: 0 for p in self.players}
        self.round_no = 1
        self._begin_round()

    # ---- 라운드 진행 ------------------------------------------------
    def _begin_round(self):
        self.sub = "wait"              # wait → go → reveal
        self.signal_at = None
        self.deadline = None
        self.times = {}                # pid -> 반응 시간(ms)
        self.foul = set()              # 성급하게 눌러 실격된 사람
        self.reveal = None
        self.timer = self.after(random.randint(self.WAIT_MIN, self.WAIT_MAX), self._go)
        self.touch()

    def _go(self):
        if self.phase != "playing" or self.sub != "wait":
            return
        self.sub = "go"
        self.signal_at = now_ms()
        self.deadline = self.signal_at + self.ROUND_MS
        self.timer = self.after(self.ROUND_MS, self._end_round)
        self.touch()

    def on_player(self, pid, msg):
        if msg.get("a") != "press" or self.phase != "playing" or pid not in self.scores:
            return
        if self.sub == "wait":
            if pid in self.foul:
                return
            self.foul.add(pid)         # 신호 전 클릭 = 실격
            self._maybe_end()
        elif self.sub == "go":
            if pid in self.times or pid in self.foul:
                return
            self.times[pid] = now_ms() - self.signal_at
            self._maybe_end()

    def _maybe_end(self):
        if len(self.times) + len(self.foul) >= len(self.players):
            self._end_round()
        else:
            self.touch()

    def _end_round(self):
        if self.phase != "playing" or self.sub == "reveal":
            return
        self.cancel(self.timer)
        valid = sorted((ms, pid) for pid, ms in self.times.items())
        awards = {}
        for i, (_, pid) in enumerate(valid[:len(self.AWARDS)]):
            awards[pid] = self.AWARDS[i]
            self.scores[pid] += awards[pid]
        self.sub = "reveal"
        self.deadline = now_ms() + self.REVEAL_MS
        self.reveal = {
            "awards": awards,
            "rows": [{"pid": p["id"], "ms": self.times.get(p["id"]), "foul": p["id"] in self.foul}
                     for p in self.players],
        }
        if self.round_no >= self.total_rounds:
            self.timer = self.after(self.REVEAL_MS, self._finalize)
        else:
            self.timer = self.after(self.REVEAL_MS, self._next_round)
        self.touch()

    def _next_round(self):
        self.round_no += 1
        self._begin_round()

    def _finalize(self):
        res = self.auto_result(self.scores, higher_better=True)
        res["detail"] = " · ".join(
            f"{p['name']} {self.scores[p['id']]}점"
            for p in sorted(self.players, key=lambda x: -self.scores[x["id"]])
        )
        self.finish(res)

    # ---- 상태 직렬화 ------------------------------------------------
    def host_state(self):
        s = self.base_state()
        s.update({
            "sub": self.sub,
            "deadline": self.deadline,
            "scores": dict(self.scores),
            "times": dict(self.times),
            "foul": sorted(self.foul),
            "reveal": self.reveal,
        })
        return s

    def player_state(self, pid):
        s = self.ps_base(pid)
        s.update({
            "sub": self.sub,
            "deadline": self.deadline,
            "score": self.scores.get(pid, 0),
            "pressed": pid in self.times,
            "foul": pid in self.foul,
            "reveal": self.reveal,
        })
        return s
```

> 참가자가 연결이 끊겨도 라운드는 `ROUND_MS` 타이머로 끝나므로 별도 처리가 필요 없습니다.
> 재접속하면 `player_state(pid)` 를 다시 받아 현재 단계부터 이어서 합니다.

### 5-2. 등록

`party/games/__init__.py` 에 `from .reaction import Reaction` 을 추가하고 `register` 목록에 `Reaction` 을 넣습니다.

### 5-3. 호스트 렌더러 (`web/js/games-host.js`)

```js
/* ⚡ 반응속도 대결 */
HostGames.reaction = {
  render(g, room, body) {
    const foul = g.foul || [];
    const awards = (g.reveal && g.reveal.awards) || {};
    let stage;
    if (g.sub === 'wait') {
      stage = `<div class="rx-stage wait"><div class="big-emoji">🤫</div><h2>아직 참을성…</h2>
        <p class="dim">신호가 켜지면 휴대폰을 누르세요! 미리 누르면 그 라운드는 실격!</p></div>`;
    } else if (g.sub === 'go') {
      stage = `<div class="rx-stage go"><div class="big-emoji">⚡</div><h2>지금 누르세요!</h2>
        <p class="dim">가장 먼저 누른 사람이 3점!</p></div>`;
    } else {
      stage = `<div class="rx-rows">${g.players.map((p) => {
        const ms = g.times[p.id];
        const label = ms != null ? `${ms}ms` : foul.includes(p.id) ? '실격 😵' : '미응답';
        return `<div class="rx-row">${HG.chip(g, p)}<b>${label}</b><span class="dim">+${awards[p.id] || 0}점</span></div>`;
      }).join('')}</div>`;
    }
    body.innerHTML = `<div class="rx-wrap">
      <div class="rx-head">⚡ 반응속도 대결 <span class="dim">${g.round} / ${g.totalRounds} 라운드</span></div>
      ${stage}
      ${g.sub === 'reveal' && g.phase !== 'result'
        ? `<div class="bar"><div class="bar-fill blue" data-deadline="${g.deadline}" data-total="3500"></div></div>`
        : ''}
      ${g.phase === 'result' ? HG.resultBanner(g) : ''}
      <div class="rx-scores">${g.players.map((p) =>
        `<span class="rx-score">${HG.chip(g, p)} <b>${g.scores[p.id] || 0}</b></span>`).join('')}</div>
    </div>`;
  },
};
```

### 5-4. 컨트롤러 렌더러 (`web/js/games-join.js`)

```js
/* ⚡ 반응속도 대결 */
CtlGames.reaction = {
  render(g, body) {
    if (g.v !== 'player') { body.innerHTML = spectatorView(g); return; }
    if (g.sub === 'reveal') {
      const mine = g.reveal.rows.find((r) => r.pid === g.you) || {};
      const pts = g.reveal.awards[g.you] || 0;
      const text = mine.ms != null ? `${mine.ms}ms · +${pts}점`
        : mine.foul ? '너무 일찍 눌렀어요! 실격 😵' : '신호를 놓쳤어요 😴';
      body.innerHTML = `<div class="ctl-reveal ${pts ? 'good' : 'bad'}">
        <div class="big-emoji">${pts ? '⚡' : mine.foul ? '😵' : '😴'}</div>
        <h2>${text}</h2>
        <div class="verdict">내 점수 ${g.score}점${g.round >= g.totalRounds ? ' · 결과는 큰 화면에서!' : ' · 곧 다음 라운드!'}</div>
      </div>`;
      return;
    }
    const waiting = g.sub === 'wait';
    const done = g.pressed || g.foul;
    body.innerHTML = `<div class="ctl-rx ${g.sub}">
      ${JG.roundDots(g)}
      <div class="ctl-info">내 점수 <b>${g.score}</b>점</div>
      <button id="rxBtn" class="mega-btn ${done ? 'done' : ''}" type="button" ${done ? 'disabled' : ''}>
        ${g.pressed ? '✅ 눌렀어요!' : g.foul ? '😵 실격!' : waiting ? '기다려…' : '지금!'}
        <small>${waiting ? '신호가 오기 전에 누르면 실격!' : (g.pressed ? '다른 사람을 기다리는 중…' : '어서 눌러요!')}</small>
      </button>
    </div>`;
    const btn = $('#rxBtn', body);
    if (btn && !done) btn.addEventListener('click', () => Ctl.send({ t: 'action', a: 'press' }));
  },
};
```

### 5-5. 스타일 (선택)

`web/css/host.css`:

```css
.rx-wrap { display: flex; flex-direction: column; align-items: center; gap: 18px; }
.rx-head { font-size: 22px; font-weight: 900; }
.rx-stage { width: 100%; text-align: center; padding: 26px; border-radius: 24px; background: var(--card); }
.rx-stage .big-emoji { font-size: 92px; line-height: 1.1; }
.rx-stage.go { background: linear-gradient(135deg, #ffb020, #ff5d3a); color: #1a1205; }
.rx-stage.go .dim { color: rgba(26, 18, 5, 0.7); }
.rx-rows { width: 100%; display: flex; flex-direction: column; gap: 8px; }
.rx-row { display: flex; align-items: center; gap: 12px; background: var(--card); padding: 12px 16px; border-radius: 14px; font-size: 18px; }
.rx-row .dim { margin-left: auto; }
.rx-scores { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; }
```

`web/css/join.css`:

```css
.ctl-rx { display: flex; flex-direction: column; gap: 16px; align-items: center; }
.ctl-rx .mega-btn { width: 100%; }
```

이제 서버를 재시작(`Ctrl+C` → `python server.py`)하고 호스트 화면을 새로고침하면
게임 카드에 **⚡ 반응속도 대결** 이 자동으로 나타납니다.

---

## 6. 테스트 체크리스트

1. **서버 로직 단위 확인** — 서버를 띄우지 않고 `Room` 객체에 가짜 연결을 붙여 빠르게 확인할 수 있습니다.

   ```python
   import asyncio
   from party.room import Room, Player
   from party.games.reaction import Reaction

   async def main():
       room = Room("0000", asyncio.get_running_loop())
       room.flush_fn = lambda r: asyncio.sleep(0)      # 실제 서버에선 broadcast_room
       ps = []
       for i, name in enumerate(["민수", "영희"]):
           p = Player(f"p{i}", name, team=i)
           p.conn = object()                           # 온라인으로 표시
           room.players[p.id] = p
           ps.append(p)
       parts = room.pick_participants(2)
       g = Reaction(room, parts, practice=True)
       room.game = g
       g.start()
       print(g.host_state()["sub"])                    # wait
       await asyncio.sleep((g.WAIT_MIN + 500) / 1000)  # 신호가 켜질 때까지
       g.on_player("p0", {"t": "action", "a": "press"})
       g.on_player("p1", {"t": "action", "a": "press"})
       print(g.host_state()["sub"], g.host_state()["reveal"])   # reveal ...
       g.cleanup()

   asyncio.run(main())
   ```

   (실제 서버에서는 `room.flush_fn = broadcast_room`, `p.conn = Conn(...)` 로 동작합니다. `tools/e2e_test.py` 참고)

2. **브라우저 확인**
   - 호스트 화면 새로고침 → 카드 · 인원 선택 모달에 새 게임이 보이는지
   - 팀전 / 개인전 각각, 연습 모드에서 결과 배너에 "연습 게임" 문구가 뜨고 점수판이 안 변하는지
   - 참가 인원보다 많이 접속했을 때 나머지가 "관전" 화면을 보는지
   - 결과 화면의 **한 판 더** · **로비로** 가 정상 동작하는지
   - 미러 화면(`?room=코드&mirror=1`)에서도 큰 화면이 똑같이 보이는지
   - 게임 도중 휴대폰 새로고침 → 같은 상태로 복귀하는지
   - 브라우저 콘솔에 오류가 없는지

3. **비밀 정보 점검** — 숨겨야 할 값이 `host_state()` · 다른 참가자의 `player_state()` · `host_state` 의 `game` JSON 어디에도 없는지 확인하세요.
   (라이어 게임의 `word` 가 좋은 예: 공개 전에는 시민의 `player_state` 에만 들어갑니다)

4. **적대적 입력 점검** — 게임 중이 아닐 때 · 이미 누른 뒤 · 관전자가 보낸 액션 · 잘못된 `target`/`id` 값은 서버에서 조용히 무시해야 합니다.
   모든 핸들러 첫 줄에서 `self.phase`, `self.sub`, 참가자 여부를 확인하는 습관을 들이세요.

5. **통합 테스트 추가** — `tools/e2e_test.py` 에 새 게임 시나리오를 한 블록 추가하면 회귀를 막을 수 있습니다.

---

## 7. 주의사항

- **타이머는 꼭 `self.after()` / `self.timer` 로 관리하세요.** `asyncio.sleep` 을 직접 쓰는 루프(두더지 등)는 `cleanup()` 에서 취소해야 합니다.
  게임이 중단(`close_game`)되거나 새 게임이 시작되면 `cleanup()` 이 호출됩니다. 끝난 게임의 타이머가 살아 있으면 유령 상태 변경이 일어납니다.
- **`room.game` 은 하나뿐입니다.** 게임 시작 시 이전 결과 화면의 게임은 자동 정리되고 새 게임이 붙습니다.
- **라운드 수**는 `total_rounds` 와 `self.round_no` 를 맞춰 주세요. 호스트 배지와 컨트롤러의 라운드 점 표시(`JG.roundDots`)가 이 값을 씁니다.
- **연습 모드**는 서버가 알아서 점수 반영을 건너뜁니다. 결과 문구만 `HG.resultBanner` 에 맡기면 됩니다.
- **개인 결과를 팀전에서도 기록하고 싶다면** (라이어 게임처럼) `auto_result(..., solo=True)` 를 쓰거나 `kind: "players"` 결과를 직접 만드세요.
- **`on_player_left`** 는 참가자가 "나가기"를 누르거나 연결이 끊겼을 때 불립니다. 차례를 기다리는 게임이라면 이때 다음 사람으로 넘기는 처리를 고려하세요.
- **새 게임의 CSS 클래스는 게임별 접두사**(`rx-`, `nunchi-` 등)를 붙여 기존 스타일과 충돌하지 않게 하세요.
- **정적 파일은 캐시되지 않습니다**(`Cache-Control: no-store`). 서버 재시작 없이 JS/CSS 수정 후 새로고침만 하면 반영됩니다. 단, 서버 파이썬 코드는 재시작이 필요합니다.
