/* ==========================================================================
   파티 아레나 · 휴대폰 컨트롤러용 게임 렌더러
   각 게임 모듈: { render(g, body), tick?(g), reset?(), onMsg?(msg) }
     - g    : 서버가 보내 준 내 상태 (player_state / spectator)
     - body : #ctlBody 요소
   새 게임 추가 시 이 파일에 CtlGames[게임id] 를 추가하세요.
   ========================================================================== */
'use strict';

const CtlGames = {};

function spectatorView(g) {
  return `<div class="spectator">
    <div class="big-emoji">👀</div>
    <h2>이번 판은 관전!</h2>
    <p class="dim">다음 판에 참가할 수 있어요.<br>큰 화면에서 <b>${esc(g.emoji || '')} ${esc(g.name || '')}</b> 게임을 같이 구경해요!</p>
  </div>`;
}

const JG = {
  player(g, pid) { return findPlayer(g.players, pid); },
  teamCombined(a, b) { return (a || 0) + (b || 0); },
  roundDots(g) {
    return `<div class="round-dots">${Array.from({ length: g.totalRounds }, (_, i) =>
      `<i class="${i < g.round - 1 ? 'done' : i === g.round - 1 ? 'cur' : ''}"></i>`).join('')}</div>`;
  },
};

/* ==========================================================================
   🙊 눈치게임
   ========================================================================== */
CtlGames.nunchi = {
  reset() { this._k = null; },
  render(g, body) {
    if (g.v !== 'player') { body.innerHTML = spectatorView(g); return; }
    const rev = g.sub === 'reveal';
    if (!rev) {
      const pressed = g.pressed;
      body.innerHTML = `<div class="ctl-nunchi">
        ${JG.roundDots(g)}
        <div class="ctl-info">지금 <b>${g.count}</b>까지 나왔어요 · 내 벌칙 <b>😵 ${g.pen}</b></div>
        <button id="nunchiBtn" class="mega-btn ${pressed ? 'done' : ''}" type="button" ${pressed ? 'disabled' : ''}>
          ${pressed ? '✅ 눌렀어요!' : '누르기!'}
          <small>${pressed ? '다음 사람을 기다리는 중…' : '눈치 보지 말고 과감하게!'}</small>
        </button>
        <div class="liar-wait">0.4초 안에 다른 사람과 겹치면 둘 다 벌칙!</div>
      </div>`;
      const btn = $('#nunchiBtn', body);
      if (btn && !pressed) {
        btn.addEventListener('click', () => {
          if (btn.disabled) return;
          btn.disabled = true;
          btn.classList.add('done');
          btn.innerHTML = '✅ 눌렀어요!<small>다음 사람을 기다리는 중…</small>';
          Ctl.send({ t: 'action', a: 'press' });
          Sfx.play('pop');
          try { navigator.vibrate?.(25); } catch (e) { /* ignore */ }
        });
      }
      return;
    }
    const rv = g.reveal;
    const mine = (rv.penalized || []).includes(g.you);
    const k = g.uid + ':' + g.round + ':reveal';
    if (this._k !== k) { this._k = k; Sfx.play(mine ? 'bad' : 'ok'); }
    const emoji = rv.type === 'collision' ? '😱' : rv.type === 'timeout' ? '😴' : '🎉';
    body.innerHTML = `<div class="ctl-reveal ${mine ? 'bad' : 'good'}">
      <div class="big-emoji bounce-in">${emoji}</div>
      <h2>${esc(rv.text)}</h2>
      <div class="verdict">${mine ? `😵 이번 판 벌칙! (누적 😵 ${g.pen})` : '😌 이번 판은 무사 통과!'}</div>
      <p class="dim">${g.phase === 'result' ? '결과가 큰 화면에 나와요!' : '곧 다음 라운드가 시작돼요…'}</p>
    </div>`;
  },
};

/* ==========================================================================
   ⭕❌ 상식 OX 퀴즈
   ========================================================================== */
CtlGames.ox = {
  reset() { this._k = null; },
  render(g, body) {
    if (g.v !== 'player') { body.innerHTML = spectatorView(g); return; }
    const my = g.my;          // true | false | null
    if (g.sub !== 'reveal') {
      body.innerHTML = `<div class="ctl-ox">
        <div class="ctl-ox-q">${esc(g.q.text)}</div>
        <div class="bar"><div class="bar-fill amber" data-deadline="${g.deadline}" data-total="10000"></div></div>
        <div class="ox-btns">
          <button class="ox-btn o ${my === true ? 'on' : ''}" type="button" data-v="1">⭕<small>맞다</small></button>
          <button class="ox-btn x ${my === false ? 'on' : ''}" type="button" data-v="0">❌<small>틀리다</small></button>
        </div>
        <p class="dim center small">${my === null ? '10초 안에 골라 주세요! 0초 전까지 바꿀 수 있어요' : '골랐어요! 0초 전까지 바꿀 수 있어요'}</p>
        <div class="ctl-score">내 점수 <b>${g.score ?? 0}</b></div>
      </div>`;
      body.querySelectorAll('.ox-btn').forEach((b) => b.addEventListener('click', () => {
        const v = b.dataset.v === '1';
        Ctl.send({ t: 'action', a: 'answer', v });
        body.querySelectorAll('.ox-btn').forEach((x) => x.classList.toggle('on', x === b));
        Sfx.play('pop');
        try { navigator.vibrate?.(15); } catch (e) { /* ignore */ }
      }));
      return;
    }
    const ok = g.delta === 1;
    const k = g.uid + ':' + g.round + ':reveal';
    if (this._k !== k) { this._k = k; Sfx.play(ok ? 'ok' : 'bad'); }
    const myLabel = my === true ? '⭕' : my === false ? '❌' : '무응답';
    body.innerHTML = `<div class="ctl-reveal ${ok ? 'good' : 'bad'}">
      <div class="big-emoji bounce-in">${ok ? '🎉' : (my === null ? '⏰' : '😅')}</div>
      <h2>${ok ? '정답! +1점' : (my === null ? '시간 초과!' : '아쉬워요!')}</h2>
      <div class="ctl-ox-result">정답 <b>${g.q.a ? '⭕' : '❌'}</b> · 내 선택 <b>${myLabel}</b></div>
      <p class="ox-why small">${esc(g.q.why || '')}</p>
      <div class="ctl-score">내 점수 <b>${g.score ?? 0}</b></div>
      <p class="dim small">${g.phase === 'result' ? '결과가 큰 화면에 나와요!' : '곧 다음 문제로 넘어가요…'}</p>
    </div>`;
  },
};

/* ==========================================================================
   ⏱ 딱 10초
   ========================================================================== */
CtlGames.stopwatch = {
  reset() { this._k = null; },
  render(g, body) {
    if (g.v !== 'player') { body.innerHTML = spectatorView(g); return; }
    if (g.sub === 'run') {
      body.innerHTML = `<div class="ctl-sw">
        ${JG.roundDots(g)}
        <div class="ctl-sw-clock" id="swMini">0.00</div>
        <button id="swStop" class="mega-btn red ${g.stopped ? 'done' : ''}" type="button" ${g.stopped ? 'disabled' : ''}>
          ${g.stopped ? '⏳ 기록 완료!' : '멈춰!'}
          <small>${g.stopped ? '다른 사람을 기다리는 중…' : '딱 10초라고 생각될 때 누르세요'}</small>
        </button>
        <p class="dim center small">스톱워치는 앞 3초만 보여요 · 누적 오차 <b style="color:var(--amber)">${(g.total ?? 0).toFixed(2)}초</b></p>
      </div>`;
      const btn = $('#swStop', body);
      if (btn && !g.stopped) {
        btn.addEventListener('click', () => {
          if (btn.disabled) return;
          btn.disabled = true;
          btn.classList.add('done');
          btn.innerHTML = '⏳ 기록 완료!<small>다른 사람을 기다리는 중…</small>';
          Ctl.send({ t: 'action', a: 'stop' });
          Sfx.play('pop');
          try { navigator.vibrate?.(25); } catch (e) { /* ignore */ }
        });
      }
      return;
    }
    const m = g.my;
    const k = g.uid + ':' + g.round + ':reveal';
    if (this._k !== k) { this._k = k; if (m) Sfx.play(m.err <= 0.5 ? 'ok' : 'bad'); }
    const emoji = !m ? '⏱' : m.timeout ? '⏰' : m.err <= 0.15 ? '🎯' : m.err <= 0.5 ? '👏' : '😅';
    const head = !m ? '기록 없음' : m.timeout ? '시간 초과!' : `${(m.ms / 1000).toFixed(2)}초에 멈췄어요!`;
    body.innerHTML = `<div class="ctl-reveal">
      <div class="big-emoji bounce-in">${emoji}</div>
      <h2>${head}</h2>
      <div class="verdict">오차 <b>${m ? m.err.toFixed(2) : '-'}초</b> · 누적 오차 <b>${(g.total ?? 0).toFixed(2)}초</b></div>
      <p class="dim">${g.phase === 'result' ? '결과가 큰 화면에 나와요!' : '곧 다음 라운드가 시작돼요…'}</p>
    </div>`;
  },
  tick(g) {
    if (!g || g.sub !== 'run' || g.v !== 'player') return;
    const el = document.getElementById('swMini');
    if (!el) return;
    const elapsed = Clock.now() - g.startAt;
    if (elapsed < g.showMs) {
      el.textContent = (Math.max(0, elapsed) / 1000).toFixed(2);
      el.classList.remove('mini-hidden');
    } else {
      el.textContent = '🙈 ??.??';
      el.classList.add('mini-hidden');
    }
  },
};

/* ==========================================================================
   🔨 두더지 잡기 — 서버가 보내는 mole / mole_gone / mole_hit 실시간 메시지 처리
   ========================================================================== */
CtlGames.mole = {
  _uid: null, _grid: null, _cells: [], _active: {}, _pending: {}, _timers: new Set(),

  reset() {
    for (const t of this._timers) clearTimeout(t);
    this._timers.clear();
    this._active = {};
    this._pending = {};
    this._uid = null;
    this._grid = null;
    this._cells = [];
  },

  _later(fn, ms) {
    const t = setTimeout(() => { this._timers.delete(t); fn(); }, ms);
    this._timers.add(t);
    return t;
  },

  render(g, body) {
    if (g.v !== 'player') {
      if (this._uid !== null) this.reset();
      body.innerHTML = spectatorView(g);
      return;
    }
    if (this._uid !== g.uid) {
      // 새 게임 인스턴스: 그리드 생성
      this.reset();
      this._uid = g.uid;
      body.innerHTML = `<div class="ctl-mole">
        <div class="mole-hud">
          <span>🔨 두더지를 잡아라!</span>
          <span class="sc">점수 <b id="moleScore">${g.score || 0}</b></span>
        </div>
        <div class="bar"><div class="bar-fill amber" data-deadline="${g.endAt}" data-total="${g.duration}"></div></div>
        <div class="mole-grid" id="moleGrid">
          ${Array.from({ length: 9 }, (_, i) => `<button class="mole-cell" type="button" data-cell="${i}"></button>`).join('')}
        </div>
        <div class="mole-howto" id="moleHowto">🐹 두더지 1점 · 🌟 황금 두더지 3점 · 30초!</div>
      </div>`;
      const grid = $('#moleGrid', body);
      this._grid = grid;
      this._cells = Array.from(grid.children);
      // pointerdown 로 즉시 반응 (모바일 300ms 지연 제거)
      grid.addEventListener('pointerdown', (e) => {
        const cell = e.target.closest('.mole-cell');
        if (!cell) return;
        e.preventDefault();
        this._tap(cell);
      });
      return;
    }
    const sc = $('#moleScore', body);
    if (sc && typeof g.score === 'number') sc.textContent = g.score;
    const howto = $('#moleHowto', body);
    if (howto) {
      if (g.phase === 'result') howto.textContent = '게임 종료! 결과는 큰 화면에서 확인하세요 🎉';
    }
  },

  _tap(cell) {
    const g = Ctl.game;
    if (!g || g.g !== 'mole' || g.phase !== 'playing' || !this._grid) return;
    const idx = Number(cell.dataset.cell);
    let found = null;
    for (const id of Object.keys(this._active)) {
      if (this._active[id].cell === idx) { found = Number(id); break; }
    }
    if (found === null) return;
    delete this._active[found];
    this._pending[found] = idx;
    cell.innerHTML = '';
    cell.classList.remove('gold', 'hit', 'miss');
    Ctl.send({ t: 'action', a: 'hit', id: found });
    Sfx.play('pop');
    try { navigator.vibrate?.(12); } catch (e) { /* ignore */ }
  },

  onMsg(m) {
    const g = Ctl.game;
    if (!this._grid || !g || g.g !== 'mole') return;

    if (m.t === 'mole') {
      if (g.phase !== 'playing') return;
      const cell = this._cells[m.cell];
      if (!cell) return;
      cell.classList.remove('hit', 'miss');
      cell.classList.toggle('gold', m.kind === 'gold');
      cell.innerHTML = `<span class="mole-emoji">${m.kind === 'gold' ? '🌟' : '🐹'}</span>`;
      this._active[m.id] = { cell: m.cell, kind: m.kind };
      // 안전장치: mole_gone 이 오지 않아도 시간이 지나면 숨김
      this._later(() => {
        if (!this._active[m.id]) return;
        delete this._active[m.id];
        const c = this._cells[m.cell];
        if (c) { c.innerHTML = ''; c.classList.remove('gold', 'hit', 'miss'); }
      }, m.life + 400);
      return;
    }

    if (m.t === 'mole_gone') {
      const a = this._active[m.id];
      if (!a) return;
      delete this._active[m.id];
      const cell = this._cells[a.cell];
      if (cell) { cell.innerHTML = ''; cell.classList.remove('gold', 'hit', 'miss'); }
      return;
    }

    if (m.t === 'mole_hit') {
      const sc = document.getElementById('moleScore');
      if (sc && typeof m.score === 'number') sc.textContent = m.score;
      const idx = this._pending[m.id];
      delete this._pending[m.id];
      const cell = idx !== undefined ? this._cells[idx] : null;
      if (m.ok) {
        if (cell) {
          const f = document.createElement('span');
          f.className = 'float-pts';
          f.textContent = '+' + m.pts;
          cell.appendChild(f);
          this._later(() => f.remove(), 600);
        }
        Sfx.play(m.pts >= 3 ? 'gold' : 'ok');
        try { navigator.vibrate?.(m.pts >= 3 ? [20, 30, 40] : 22); } catch (e) { /* ignore */ }
      } else {
        if (cell) {
          cell.classList.add('miss');
          this._later(() => cell.classList.remove('miss'), 200);
        }
        Sfx.play('miss');
      }
    }
  },
};

/* ==========================================================================
   🕵️ 라이어 게임
   ========================================================================== */
CtlGames.liar = {
  reset() { this._k = null; },
  render(g, body) {
    if (g.v !== 'player') { body.innerHTML = spectatorView(g); return; }

    // ---- 1) 설명 단계: 내 역할/제시어 확인 + 설명 순서 ----
    if (g.sub === 'clues') {
      const iAmLiar = !!g.isLiar;
      const turn = `<div class="liar-turn">${(g.order || []).map((pid, i) => {
        const p = JG.player(g, pid);
        return `<span class="chip ${toneClass(p ? p.team : null, p ? p.slot : 0)}${pid === g.you ? ' me' : ''}">${i + 1}. ${esc(p ? p.name : '?')}</span>`;
      }).join('')}</div>`;
      body.innerHTML = `<div class="ctl-liar">
        <div class="liar-me">
          <div class="liar-role ${iAmLiar ? 'liar' : 'citizen'}">${iAmLiar ? '🕵️ 당신이 라이어!' : '🙋 당신은 시민!'}</div>
          <div class="liar-catline">주제 <b>${esc(g.category)}</b></div>
        </div>
        ${iAmLiar
          ? `<div class="word-card liar showing">
               <div class="hint">제시어가 없어요!</div>
               <div class="word">라이어 🕵️</div>
               <div class="hint">다른 사람 설명을 듣고 제시어를 눈치채세요!</div>
             </div>`
          : `<div class="word-card" id="wordCard">
               <div class="hint">👀 꾹 누르고 있으면 제시어가 보여요</div>
               <div class="hint small">손을 떼면 바로 숨겨져요</div>
             </div>`}
        ${turn}
        <div class="liar-wait">${iAmLiar ? '제시어를 아는 척 자연스럽게 설명하세요!' : '설명이 끝나면 호스트가 투표를 시작해요'}</div>
      </div>`;
      if (!iAmLiar) {
        const card = $('#wordCard', body);
        const paint = (on) => {
          card.classList.toggle('showing', on);
          card.innerHTML = on
            ? `<div class="hint">내 제시어</div><div class="word">${esc(g.word)}</div><div class="hint">손을 떼면 숨겨져요</div>`
            : '<div class="hint">👀 꾹 누르고 있으면 제시어가 보여요</div><div class="hint small">손을 떼면 바로 숨겨져요</div>';
        };
        card.addEventListener('pointerdown', (e) => { e.preventDefault(); paint(true); try { navigator.vibrate?.(10); } catch (err) { /* ignore */ } });
        ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => card.addEventListener(ev, () => paint(false)));
        card.addEventListener('contextmenu', (e) => e.preventDefault());
      }
      return;
    }

    // ---- 2) 투표 단계 ----
    if (g.sub === 'vote') {
      const others = g.others || [];
      body.innerHTML = `<div class="ctl-liar">
        <div class="vote-status">라이어라고 생각하는 사람을 지목! <b>${g.votedCount}/${g.n}</b>명 완료</div>
        <div class="bar"><div class="bar-fill amber" data-deadline="${g.deadline}" data-total="45000"></div></div>
        <div class="vote-list-ctl">
          ${others.map((p) => `<button class="vote-btn ${g.myVote === p.id ? 'sel' : ''}" type="button" data-vote="${esc(p.id)}">
            <span class="dot ${toneClass(p.team, 0)}">${esc(String(p.name).slice(0, 1))}</span>
            <span>${esc(p.name)}</span>
            <span class="mark">${g.myVote === p.id ? '지목함 ✓' : ''}</span>
          </button>`).join('')}
        </div>
        <div class="liar-wait">${g.myVote ? '바꿀 수도 있어요 · 결과 발표 전까지!' : '모두 투표하면 바로 결과가 나와요'}</div>
      </div>`;
      body.querySelectorAll('.vote-btn').forEach((b) => b.addEventListener('click', () => {
        if (b.classList.contains('sel')) return;
        Ctl.send({ t: 'action', a: 'vote', target: b.dataset.vote });
        Sfx.play('pop');
        try { navigator.vibrate?.(15); } catch (e) { /* ignore */ }
        body.querySelectorAll('.vote-btn').forEach((x) => {
          const on = x === b;
          x.classList.toggle('sel', on);
          const mk = x.querySelector('.mark');
          if (mk) mk.textContent = on ? '지목함 ✓' : '';
        });
      }));
      return;
    }

    // ---- 3) 결과 발표 ----
    const rv = g.reveal;
    if (!rv) { body.innerHTML = ''; return; }
    const iAmLiar = g.you === rv.liar.id;
    const won = (rv.caught && !iAmLiar) || (!rv.caught && iAmLiar);
    const k = g.uid + ':reveal';
    if (this._k !== k) { this._k = k; Sfx.play(won ? 'great' : 'bad'); }
    body.innerHTML = `<div class="ctl-reveal ${won ? 'good' : 'bad'}">
      <div class="ctl-ox-result">🕵️ 라이어는 <b>${esc(rv.liar.name)}</b> · 제시어는 <b>${esc(rv.word)}</b></div>
      <div class="verdict">${iAmLiar ? '😈 나는 라이어였다!' : '🙋 나는 시민이었다'} → ${won ? '🏆 승리! (우승 +1)' : '🍺 벌칙! (벌칙 +1)'}</div>
      <p class="dim">지목된 사람: ${rv.accused ? esc(rv.accused.name) : '없음'} · ${rv.caught ? '라이어 검거 성공!' : '라이어 탈출 성공!'}</p>
      <p class="dim small">결과가 큰 화면에도 나와요. 다음 판은 호스트가 시작해요!</p>
    </div>`;
  },
};

/* ==========================================================================
   🔤 초성퀴즈 — 4지선다
   ========================================================================== */
CtlGames.chosung = {
  reset() { this._k = null; },
  render(g, body) {
    if (g.v !== 'player') { body.innerHTML = spectatorView(g); return; }
    const my = g.my;
    if (g.sub !== 'reveal') {
      body.innerHTML = `<div class="ctl-cho">
        <div class="cho-top">
          <span class="cho-cat">${esc(g.q.cat)}</span>
          <span class="cho-qno">Q${g.qIndex} / ${g.totalRounds}</span>
        </div>
        <div class="cho-cho ctl">${Array.from(g.q.cho || '').map((c) => `<span>${esc(c)}</span>`).join('')}</div>
        <div class="cho-hint">💡 ${esc(g.q.hint)}</div>
        <div class="bar"><div class="bar-fill amber" data-deadline="${g.deadline}" data-total="10000"></div></div>
        <div class="cho-btns">
          ${g.q.options.map((o, i) => `<button class="cho-btn${my === i ? ' on' : ''}" type="button" data-v="${i}"><span class="n">${i + 1}</span><span>${esc(o)}</span></button>`).join('')}
        </div>
        <p class="dim center small">${my === null || my === undefined ? '10초 안에 정답을 골라 주세요!' : '골랐어요! 0초 전까지 바꿀 수 있어요'}</p>
        <div class="ctl-score">내 점수 <b>${g.score ?? 0}</b></div>
      </div>`;
      body.querySelectorAll('.cho-btn').forEach((b) => b.addEventListener('click', () => {
        const v = Number(b.dataset.v);
        Ctl.send({ t: 'action', a: 'answer', v });
        body.querySelectorAll('.cho-btn').forEach((x) => x.classList.toggle('on', x === b));
        Sfx.play('pop');
        try { navigator.vibrate?.(15); } catch (e) { /* ignore */ }
      }));
      return;
    }
    const ok = g.delta === 1;
    const noAns = my === null || my === undefined;
    const k = g.uid + ':' + g.qIndex + ':reveal';
    if (this._k !== k) { this._k = k; Sfx.play(ok ? 'ok' : 'bad'); }
    const myLabel = noAns ? '무응답' : `${my + 1}. ${g.q.options[my]}`;
    body.innerHTML = `<div class="ctl-reveal ${ok ? 'good' : 'bad'}">
      <div class="big-emoji bounce-in">${ok ? '🎉' : (noAns ? '⏰' : '😅')}</div>
      <h2>${ok ? '정답! +1점' : (noAns ? '시간 초과!' : '아쉬워요!')}</h2>
      <div class="ctl-ox-result">정답 <b>${esc(g.q.word)}</b> · 내 선택 <b>${esc(myLabel)}</b></div>
      <p class="ox-why small">${esc(g.q.why || '')}</p>
      <div class="ctl-score">내 점수 <b>${g.score ?? 0}</b></div>
      <p class="dim small">${g.phase === 'result' ? '결과가 큰 화면에 나와요!' : '곧 다음 문제로 넘어가요…'}</p>
    </div>`;
  },
};

/* ==========================================================================
   🏎️ 범퍼카 — 가상 조이스틱 + 부스트
   ========================================================================== */
CtlGames.bumper = {
  _uid: null, _els: null, _vec: { x: 0, y: 0 }, _padR: 1, _pointerId: null, _lastMove: 0,

  reset() {
    this._uid = null;
    this._els = null;
    this._vec = { x: 0, y: 0 };
    this._pointerId = null;
    this._padR = 1;
    this._lastMove = 0;
  },

  render(g, body) {
    if (g.v !== 'player' || g.spectator) {
      if (this._uid !== null) this.reset();
      body.innerHTML = spectatorView(g);
      return;
    }
    if (this._uid !== g.uid) {
      this.reset();
      this._uid = g.uid;
      body.innerHTML = `<div class="ctl-bump">
        <div class="bump-hud">
          <div class="bh-item"><span class="dim">남은 시간</span><b id="cbTime">30</b><span class="dim">초</span></div>
          <div class="bh-item"><span class="dim">내 점수</span><b id="cbScore">0</b></div>
          <div class="bh-item"><span class="dim">체력</span><b id="cbHp">❤️❤️❤️</b></div>
        </div>
        <div class="bar"><div class="bar-fill amber" data-deadline="${g.endAt}" data-total="${g.duration}"></div></div>
        <div class="bump-pad" id="cbPad">
          <div class="bump-pad-ring"></div>
          <div class="bump-knob" id="cbKnob">🕹️</div>
          <div class="bump-pad-hint">이 안을 드래그해서 운전!</div>
          <div class="bump-ghost" id="cbState"></div>
        </div>
        <button class="bump-boost" id="cbBoost" type="button">⚡ 부스트<small id="cbBoostTxt">준비 완료!</small></button>
      </div>`;
      const pad = $('#cbPad', body);
      const knob = $('#cbKnob', body);
      const els = this._els = {
        pad, knob,
        score: $('#cbScore', body),
        hp: $('#cbHp', body),
        time: $('#cbTime', body),
        boost: $('#cbBoost', body),
        boostTxt: $('#cbBoostTxt', body),
        state: $('#cbState', body),
      };

      const setKnob = (x, y) => {
        knob.style.transform = `translate(calc(-50% + ${(x * this._padR).toFixed(1)}px), calc(-50% + ${(y * this._padR).toFixed(1)}px))`;
      };
      const sendVec = () => {
        Ctl.send({ t: 'action', a: 'move', x: Math.round(this._vec.x * 100) / 100, y: Math.round(this._vec.y * 100) / 100 });
      };
      const moveFromEvent = (e) => {
        const r = pad.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const ring = pad.querySelector('.bump-pad-ring');
        const rr = ring ? ring.getBoundingClientRect() : null;
        const knobR = knob.getBoundingClientRect().width / 2;
        const maxR = Math.max(30, (rr && rr.width > 0 ? rr.width / 2 : Math.min(r.width, r.height) * 0.34) - knobR * 0.9);
        this._padR = maxR;
        let dx = e.clientX - cx;
        let dy = e.clientY - cy;
        const len = Math.hypot(dx, dy);
        if (len > maxR) { dx = dx / len * maxR; dy = dy / len * maxR; }
        this._vec.x = dx / maxR;
        this._vec.y = dy / maxR;
        if (Math.hypot(this._vec.x, this._vec.y) < 0.14) { this._vec.x = 0; this._vec.y = 0; }
        setKnob(this._vec.x, this._vec.y);
        const now = performance.now();
        if (now - this._lastMove >= 55) { this._lastMove = now; sendVec(); }
      };
      pad.addEventListener('pointerdown', (e) => {
        if (this._pointerId !== null) return;
        e.preventDefault();
        this._pointerId = e.pointerId;
        try { pad.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        pad.classList.add('active');
        moveFromEvent(e);
        sendVec();
        this._lastMove = performance.now();
      });
      pad.addEventListener('pointermove', (e) => {
        if (this._pointerId !== e.pointerId) return;
        e.preventDefault();
        moveFromEvent(e);
      });
      const endDrag = (e) => {
        if (this._pointerId !== e.pointerId) return;
        this._pointerId = null;
        pad.classList.remove('active');
        this._vec.x = 0; this._vec.y = 0;
        setKnob(0, 0);
        sendVec();
        this._lastMove = performance.now();
      };
      pad.addEventListener('pointerup', endDrag);
      pad.addEventListener('pointercancel', endDrag);
      pad.addEventListener('lostpointercapture', endDrag);

      els.boost.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        const gg = Ctl.game;
        if (!gg || gg.g !== 'bumper' || gg.phase !== 'playing' || !gg.my) return;
        const c = gg.my;
        if (c.hp <= 0 || c.respawning) return;
        if (Clock.now() < (c.boostNext || 0)) { Sfx.play('miss'); return; }
        Ctl.send({ t: 'action', a: 'boost' });
        Sfx.play('pop');
        try { navigator.vibrate?.(25); } catch (err) { /* ignore */ }
      });
    }
    this._paint(g);
  },

  _paint(g) {
    const els = this._els;
    if (!els) return;
    const c = g.my;
    const now = Clock.now();
    if (c) {
      if (els.score) els.score.textContent = c.score ?? 0;
      if (els.hp) els.hp.textContent = c.hp > 0 ? '❤️'.repeat(c.hp) : '💥';
    }
    if (els.time) els.time.textContent = Math.ceil(Math.max(0, g.endAt - now) / 1000);
    if (els.pad) els.pad.classList.toggle('parked', g.phase !== 'playing' || !c || c.hp <= 0 || c.respawning);
    if (els.state) {
      const txt = g.phase === 'result' ? '🏁 게임 종료!' : (!c || c.respawning ? '💥 격추! 곧 부활…' : '');
      els.state.textContent = txt;
      els.state.classList.toggle('show', !!txt);
    }
  },

  tick(g) {
    if (!this._els || !g || g.g !== 'bumper') return;
    const c = g.my;
    if (!c) return;
    const now = Clock.now();
    const els = this._els;
    if (els.time) {
      const s = String(Math.ceil(Math.max(0, g.endAt - now) / 1000));
      if (els.time.textContent !== s) els.time.textContent = s;
    }
    const cd = Math.max(0, (c.boostNext || 0) - now);
    const dead = c.hp <= 0 || c.respawning || g.phase !== 'playing';
    const ready = !dead && cd <= 0;
    if (els.boost) {
      els.boost.classList.toggle('ready', ready);
      els.boost.classList.toggle('cool', !dead && cd > 0);
      els.boost.classList.toggle('off', dead);
    }
    if (els.boostTxt) {
      let t;
      if (g.phase !== 'playing') t = '게임 종료!';
      else if (c.hp <= 0 || c.respawning) t = '격추됨… 곧 부활!';
      else if (cd > 0) t = `${(cd / 1000).toFixed(1)}초 후`;
      else if (now < (c.boostUntil || 0)) t = '질주 중!! 🔥';
      else t = '준비 완료!';
      if (els.boostTxt.textContent !== t) els.boostTxt.textContent = t;
    }
    if (els.state) {
      let txt = '';
      if (g.phase === 'result') txt = '🏁 게임 종료!';
      else if (c.respawning) txt = '💥 격추! 곧 부활…';
      else if (now < (c.boostUntil || 0)) txt = '⚡ 부스트!!';
      else if ((c.hitAt || 0) && now - c.hitAt < 500) txt = '💥 피격!';
      if (els.state.textContent !== txt) els.state.textContent = txt;
      els.state.classList.toggle('show', !!txt);
    }
    if (els.pad) els.pad.classList.toggle('parked', g.phase !== 'playing' || c.hp <= 0 || c.respawning);
  },
};

/* ==========================================================================
   🌺 무궁화꽃이 피었습니다 — 초록불에 연타, 빨간불엔 정지
   ========================================================================== */
CtlGames.hibiscus = {
  _lastSend: 0, _lightKey: null, _stateKey: null,
  reset() { this._lastSend = 0; this._lightKey = null; this._stateKey = null; },
  render(g, body) {
    if (g.v !== 'player') { body.innerHTML = spectatorView(g); return; }
    const green = g.sub === 'green';
    const lk = g.uid + ':' + g.round + ':' + g.sub;
    if (this._lightKey !== lk) {
      if (this._lightKey && this._lightKey.startsWith(g.uid + ':') && g.phase === 'playing') {
        Sfx.play(green ? 'pop' : 'warn');
        try { navigator.vibrate?.(green ? 15 : 60); } catch (e) { /* ignore */ }
      }
      this._lightKey = lk;
    }
    const sk = g.uid + ':' + g.state;
    if (this._stateKey !== sk) {
      if (this._stateKey && this._stateKey.startsWith(g.uid + ':') && g.phase === 'playing') {
        if (g.state === 'finished') Sfx.play('ok');
        else if (g.state === 'caught') Sfx.play('bad');
      }
      this._stateKey = sk;
    }

    const st = g.state;
    const prog = g.progress ?? 0;
    const total = g.allDone ? 1100 : (green ? g.greenMs : g.redMs);
    const waiting = g.phase === 'result'
      ? '결과가 큰 화면에 나와요!'
      : (g.allDone ? '곧 결과가 나와요…' : '다음 불빛을 기다리는 중…');

    let block;
    if (st === 'run') {
      block = `<button id="hibBtn" class="hib-btn ${green ? 'green' : 'red'}" type="button">
          <span class="hb-main">${green ? '달려!! 🏃' : '멈춰!! ✋'}</span>
          <small>${green ? '빠르게 연타해서 꽃까지 달려요!' : '지금 누르면 바로 탈락! 참아요…'}</small>
        </button>`;
    } else if (st === 'finished') {
      const place = g.place || { place: 0, points: 0 };
      block = `<div class="hib-ctl-result good">
          <div class="big-emoji bounce-in">🏁</div>
          <h2>골인! ${place.place}위 ${place.place === 1 ? '🥇' : ''}</h2>
          <div class="verdict">+${place.points}점 획득!</div>
          <p class="dim">${waiting}</p>
          ${g.phase === 'result' ? `<p class="dim small">${esc((g.result && g.result.summary) || '')}</p>` : ''}
        </div>`;
    } else if (st === 'caught') {
      block = `<div class="hib-ctl-result bad">
          <div class="big-emoji bounce-in">😱</div>
          <h2>빨간불에 움직였어요!</h2>
          <div class="verdict">이번 판은 탈락 😵</div>
          <p class="dim">${waiting}</p>
          ${g.phase === 'result' ? `<p class="dim small">${esc((g.result && g.result.summary) || '')}</p>` : ''}
        </div>`;
    } else {
      block = `<div class="hib-ctl-result">
          <div class="big-emoji">👀</div>
          <h2>${g.phase === 'result' ? '게임 종료!' : '구경 중이에요'}</h2>
          <p class="dim">${g.phase === 'result' ? esc((g.result && g.result.summary) || '결과가 큰 화면에 나와요!') : waiting}</p>
        </div>`;
    }

    body.innerHTML = `<div class="ctl-hib ${green ? 'green' : 'red'}${g.allDone ? ' done' : ''}">
      <div class="hib-ctl-lamp">
        <span class="hcl-ico">${g.allDone ? '🏁' : (green ? '🟢' : '🔴')}</span>
        <b>${g.allDone ? '잠깐만요!' : (green ? '초록불 — 달려!' : '빨간불 — 멈춰!')}</b>
        <small>사이클 ${Math.min(g.round, g.totalRounds)} / ${g.totalRounds}</small>
      </div>
      <div class="bar"><div class="bar-fill ${g.allDone ? 'blue' : (green ? 'green' : 'red')}" data-deadline="${g.deadline}" data-total="${total}"></div></div>
      <div class="hib-ctl-track">
        <div class="hct-fill ${toneClass(g.team, g.slot || 0)}" style="width:${prog}%"></div>
        <span class="hct-runner" style="left:${prog}%">${st === 'finished' ? '🏁' : (st === 'caught' ? '😱' : '🏃')}</span>
        <span class="hct-goal">🌺</span>
      </div>
      <div class="hib-ctl-prog">${prog}% 달림</div>
      ${block}
    </div>`;

    const btn = $('#hibBtn', body);
    if (btn) {
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        const now = performance.now();
        if (now - this._lastSend < 90) return;
        this._lastSend = now;
        Ctl.send({ t: 'action', a: 'step' });
        try { navigator.vibrate?.(8); } catch (err) { /* ignore */ }
        btn.classList.remove('tap');
        void btn.offsetWidth;
        btn.classList.add('tap');
      });
      btn.addEventListener('contextmenu', (e) => e.preventDefault());
    }
  },
};

/* ==========================================================================
   ⚪ 알까기 — 드래그로 방향·세기를 정해 내 알을 튕긴다
   ========================================================================== */
CtlGames.akki = {
  _uid: null, _els: null, _outNo: 0, _turnKey: null, _drag: null,
  reset() { this._uid = null; this._els = null; this._outNo = 0; this._turnKey = null; this._drag = null; },

  render(g, body) {
    if (g.v !== 'player') {
      this.reset();
      body.innerHTML = spectatorView(g);
      return;
    }
    if (g.phase === 'result') {
      this.reset();
      const r = g.result || {};
      const draw = !!r.draw;
      body.innerHTML = `<div class="ctl-reveal ${draw ? '' : 'good'}">
        <div class="big-emoji bounce-in">${draw ? '🤝' : '🏆'}</div>
        <h2>${esc(r.summary || '게임 종료!')}</h2>
        ${r.detail ? `<p class="dim">${esc(r.detail)}</p>` : ''}
        <p class="dim small">결과가 큰 화면에도 나와요!</p>
      </div>`;
      return;
    }
    if (this._uid !== g.uid) this._build(g, body);
    this._update(g);
  },

  _build(g, body) {
    this._uid = g.uid;
    this._outNo = 0;
    this._turnKey = null;
    this._drag = null;
    body.innerHTML = `<div class="ctl-akki">
      <div class="akki-ctl-hud">
        <div class="akki-ctl-status" id="akStatus">…</div>
        <div class="bar"><div class="bar-fill amber" id="akBar" data-deadline="${g.deadline || 0}" data-total="${g.sub === 'aim' ? (g.turnMs || 10000) : (g.moveMs || 1100)}"></div></div>
      </div>
      <div class="akki-ctl-board" id="akBoard">
        <div class="akki-deco"><i></i><i></i><i></i><b></b></div>
        <div class="akki-marbles" id="akMarbles"></div>
        <svg class="akki-aim" id="akAim" viewBox="0 0 1000 1000" aria-hidden="true">
          <line id="akLine" x1="0" y1="0" x2="0" y2="0"></line>
          <circle id="akDot" cx="0" cy="0" r="34"></circle>
        </svg>
      </div>
      <div class="akki-ctl-info" id="akInfo"></div>
    </div>`;
    const board = $('#akBoard', body);
    const aim = $('#akAim', body);
    const line = $('#akLine', body);
    const dot = $('#akDot', body);
    this._els = {
      board, aim, line, dot,
      marbles: $('#akMarbles', body),
      status: $('#akStatus', body),
      bar: $('#akBar', body),
      info: $('#akInfo', body),
      map: new Map(),
    };
    this._els.aim.style.opacity = '0';

    board.addEventListener('pointerdown', (e) => {
      const gg = Ctl.game;
      if (!gg || gg.g !== 'akki' || gg.phase !== 'playing' || gg.sub !== 'aim' || !gg.isTurn) return;
      e.preventDefault();
      try { board.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      this._drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, dx: 0, dy: 0, power: 0 };
      board.classList.add('aiming');
    });
    board.addEventListener('pointermove', (e) => {
      const d = this._drag;
      if (!d || d.id !== e.pointerId) return;
      e.preventDefault();
      const r = board.getBoundingClientRect();
      const maxLen = Math.max(40, Math.min(r.width, r.height) * 0.32);
      d.dx = e.clientX - d.sx;
      d.dy = e.clientY - d.sy;
      d.power = Math.min(1, Math.hypot(d.dx, d.dy) / maxLen);
      const gg = Ctl.game;
      if (gg) this._drawAim(gg);
    });
    const endDrag = (e) => {
      const d = this._drag;
      if (!d || d.id !== e.pointerId) return;
      this._drag = null;
      board.classList.remove('aiming');
      this._hideAim();
      const len = Math.hypot(d.dx, d.dy);
      if (len < 12) return;
      const gg = Ctl.game;
      if (!gg || gg.g !== 'akki' || gg.phase !== 'playing' || gg.sub !== 'aim' || !gg.isTurn) return;
      Ctl.send({ t: 'action', a: 'flick', dx: d.dx / len, dy: d.dy / len, power: Math.max(0.08, Math.min(1, d.power)) });
      Sfx.play('pop');
      try { navigator.vibrate?.(20); } catch (err) { /* ignore */ }
    };
    board.addEventListener('pointerup', endDrag);
    board.addEventListener('pointercancel', endDrag);
    board.addEventListener('contextmenu', (e) => e.preventDefault());
  },

  _hideAim() {
    if (this._els && this._els.aim) this._els.aim.style.opacity = '0';
  },

  _drawAim(g) {
    const d = this._drag;
    const els = this._els;
    if (!d || !els) return;
    const pos = g.positions && g.positions[g.you];
    if (!pos || !g.isTurn) { this._hideAim(); return; }
    const len = Math.hypot(d.dx, d.dy);
    if (len < 6) { this._hideAim(); return; }
    const ux = d.dx / len;
    const uy = d.dy / len;
    const dist = 160 + d.power * 430;
    const x2 = clamp(pos.x + ux * dist, 0, g.W);
    const y2 = clamp(pos.y + uy * dist, 0, g.H);
    els.line.setAttribute('x1', pos.x.toFixed(1));
    els.line.setAttribute('y1', pos.y.toFixed(1));
    els.line.setAttribute('x2', x2.toFixed(1));
    els.line.setAttribute('y2', y2.toFixed(1));
    els.dot.setAttribute('cx', x2.toFixed(1));
    els.dot.setAttribute('cy', y2.toFixed(1));
    els.aim.style.opacity = '1';
    if (els.info) els.info.textContent = `세기 ${Math.round(d.power * 100)}% — 손을 떼면 이 방향으로!`;
  },

  _update(g) {
    const els = this._els;
    if (!els) return;
    const last = g.last;
    const seen = new Set();
    Object.keys(g.positions || {}).forEach((pid) => {
      const pos = g.positions[pid];
      const p = JG.player(g, pid);
      if (!p) return;
      seen.add(pid);
      let el = els.map.get(pid);
      if (!el) {
        el = document.createElement('div');
        el.className = `akki-marble ${toneClass(p.team, p.slot)}${pid === g.you ? ' mine' : ''}`;
        el.innerHTML = `<span class="am-body">${esc(String(p.name).slice(0, 1))}</span>${pid === g.you ? '<span class="am-name">나</span>' : ''}`;
        els.map.set(pid, el);
        els.marbles.appendChild(el);
      }
      el.style.left = (pos.x / g.W * 100).toFixed(2) + '%';
      el.style.top = (pos.y / g.H * 100).toFixed(2) + '%';
      el.classList.toggle('turn', g.sub === 'aim' && g.phase === 'playing' && pid === g.turn);
    });
    Array.from(els.map.entries()).forEach(([pid, el]) => {
      if (!seen.has(pid)) { el.remove(); els.map.delete(pid); }
    });
    if (last && last.no !== this._outNo) {
      this._outNo = last.no;
      $$('.akki-marble.out', els.marbles).forEach((x) => x.remove());
      (last.out || []).forEach((o) => {
        const d = document.createElement('div');
        d.className = 'akki-marble out';
        d.style.left = (o.x / g.W * 100).toFixed(2) + '%';
        d.style.top = (o.y / g.H * 100).toFixed(2) + '%';
        d.innerHTML = '<span class="am-body"></span>';
        els.marbles.appendChild(d);
      });
    }

    const tk = g.uid + ':' + g.turn + ':' + g.flicksUsed;
    if (g.isTurn && g.sub === 'aim' && this._turnKey !== tk) {
      if (this._turnKey && this._turnKey.startsWith(g.uid + ':')) Sfx.play('pop');
      this._turnKey = tk;
    }

    const tp = JG.player(g, g.turn);
    const tname = tp ? tp.name : '?';
    let txt;
    if (g.isTurn && g.sub === 'aim') txt = '🎯 내 차례! 보드를 드래그해서 알을 튕기세요';
    else if (g.sub === 'moving') txt = last && last.by === g.you ? '💥 내 알이 굴러가는 중…' : `⏳ ${last ? last.byName : tname}의 알이 굴러가는 중…`;
    else txt = `⏳ ${tname} 차례 — 기다리는 중…`;
    if (els.status) {
      if (els.status.textContent !== txt) els.status.textContent = txt;
      els.status.classList.toggle('my-turn', g.isTurn && g.sub === 'aim');
    }

    const aim = g.sub === 'aim';
    els.bar.dataset.deadline = String(g.deadline || 0);
    els.bar.dataset.total = String(aim ? (g.turnMs || 10000) : (g.moveMs || 1100));
    els.bar.classList.toggle('amber', aim);
    els.bar.classList.toggle('blue', !aim);

    if (els.info && !this._drag) {
      let info;
      if (!g.yourAlive) info = '💥 내 알은 탈락! 남은 알들을 구경해요';
      else if (last && last.out && last.out.length) info = `💨 ${last.out.map((o) => o.name).join(', ')} 아웃!`;
      else if (last && last.hits > 0) info = `🎯 ${last.byName} 명중!`;
      else info = `⚪ 생존 ${(g.alive || []).length}개 · 튕김 ${g.flicksUsed}/${g.maxFlicks} · 끌수록 세게!`;
      if (els.info.textContent !== info) els.info.textContent = info;
    }
    if (els.board) els.board.classList.toggle('myturn', g.isTurn || false);
  },
};

/* ==========================================================================
   🔍 다른그림찾기 — 휴대폰에 보이는 그림을 탭해서 다른 곳을 지목
   ========================================================================== */
CtlGames.spot = {
  _fbSeq: 0, _lastTap: 0,
  reset() { this._fbSeq = 0; this._lastTap = 0; },

  render(g, body) {
    if (g.v !== 'player') { body.innerHTML = spectatorView(g); return; }
    if (g.phase === 'result') {
      const r = g.result || {};
      body.innerHTML = `<div class="ctl-reveal">
        <div class="big-emoji bounce-in">${r.draw ? '🤝' : '🏆'}</div>
        <h2>${esc(r.summary || '게임 종료!')}</h2>
        <div class="ctl-ox-result">내가 찾은 곳 <b>${g.myScore ?? 0}곳</b></div>
        ${r.detail ? `<p class="dim">${esc(r.detail)}</p>` : ''}
        <p class="dim small">결과가 큰 화면에도 나와요!</p>
      </div>`;
      return;
    }
    const sc = (typeof SpotScenes !== 'undefined' && SpotScenes[g.scene]) || null;
    const playable = g.sub === 'play';
    const found = g.found || [];
    const fb = g.fb;
    const isNewFb = !!fb && fb.seq !== this._fbSeq;
    if (isNewFb) {
      this._fbSeq = fb.seq;
      if (fb.ok) {
        Sfx.play('ok');
        try { navigator.vibrate?.([15, 25, 20]); } catch (e) { /* ignore */ }
      } else {
        Sfx.play('miss');
        try { navigator.vibrate?.(45); } catch (e) { /* ignore */ }
      }
    }
    const total = g.allFound ? 1800 : 75000;
    const marks = found.map((f, k) => {
      const p = JG.player(g, f.by);
      const tone = p ? toneClass(p.team, p.slot) : 'solo';
      return `<span class="spot-pmark ${tone}${k === found.length - 1 ? ' fresh' : ''}" style="left:${(f.x / g.W * 100).toFixed(2)}%;top:${(f.y / g.H * 100).toFixed(2)}%">✓</span>`;
    }).join('');
    const rev = (g.reveal || []).filter((s) => !s.found).map((s) =>
      `<span class="spot-pmark missing" style="left:${(s.x / g.W * 100).toFixed(2)}%;top:${(s.y / g.H * 100).toFixed(2)}%">?</span>`).join('');
    const fbHtml = fb
      ? `<span class="spot-fb ${fb.ok ? 'ok' : 'miss'}${isNewFb ? ' fresh' : ''}" style="left:${(fb.x / g.W * 100).toFixed(2)}%;top:${(fb.y / g.H * 100).toFixed(2)}%">${fb.ok ? '✓' : '✕'}</span>`
      : '';
    const msg = playable
      ? '그림을 탭해서 다른 곳을 찾아보세요!'
      : (g.allFound ? '🎉 모두 찾았어요! 곧 결과가 나와요' : '잠시만요…');

    body.innerHTML = `<div class="ctl-spot">
      <div class="spot-ctl-top">
        <div class="spot-ctl-title">🖼️ ${esc(g.title)}</div>
        <div class="spot-ctl-count"><b>${g.foundCount}</b> / ${g.total} 발견</div>
      </div>
      <div class="bar"><div class="bar-fill ${g.allFound ? 'green' : 'amber'}" data-deadline="${g.deadline}" data-total="${total}"></div></div>
      <div class="spot-ctl-pic${playable ? '' : ' locked'}" id="spotPic">
        ${sc ? sc.render(0) : ''}
        <div class="spot-ctl-marks">${marks}${rev}${fbHtml}</div>
      </div>
      <div class="spot-ctl-info">
        <span class="spot-ctl-msg" id="spotMsg">${msg}</span>
        <span class="spot-ctl-score">내가 찾은 곳 <b>${g.myScore ?? 0}</b></span>
      </div>
      <div class="spot-ctl-tip">👀 큰 화면의 두 그림을 비교하고, 여기 보이는 그림에서 다른 곳을 탭하세요!<br>찾으면 +1점 · 빗나가면 1초 잠금!</div>
    </div>`;

    const pic = $('#spotPic', body);
    pic.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const gg = Ctl.game;
      if (!gg || gg.g !== 'spot' || gg.phase !== 'playing' || gg.sub !== 'play') return;
      const now = performance.now();
      if (now - this._lastTap < 160) return;
      if (Clock.now() < (gg.lockedUntil || 0)) return;
      this._lastTap = now;
      const r = pic.getBoundingClientRect();
      const x = clamp((e.clientX - r.left) / Math.max(1, r.width), 0, 1) * gg.W;
      const y = clamp((e.clientY - r.top) / Math.max(1, r.height), 0, 1) * gg.H;
      Ctl.send({ t: 'action', a: 'find', x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 });
    });
  },

  tick(g) {
    if (!g || g.g !== 'spot' || g.v !== 'player' || g.phase !== 'playing') return;
    const msg = document.getElementById('spotMsg');
    if (!msg) return;
    const left = (g.lockedUntil || 0) - Clock.now();
    if (g.sub === 'play' && left > 0) {
      const t = `잠깐! ${(Math.max(0, left) / 1000).toFixed(1)}초 뒤에 다시 누르세요`;
      if (msg.textContent !== t) msg.textContent = t;
      msg.classList.add('warn');
    } else if (msg.classList.contains('warn')) {
      msg.classList.remove('warn');
      if (g.sub === 'play') msg.textContent = '그림을 탭해서 다른 곳을 찾아보세요!';
    }
  },
};

/* ==========================================================================
   🔗 끝말잇기 — 채팅 입력 + 음성 입력(Web Speech API, 지원 브라우저만)
   - 같은 차례 동안에는 DOM 을 다시 그리지 않아 입력 중인 글자가 유지된다.
   ========================================================================== */
CtlGames.wordchain = {
  _turnKey: null, _fbSeq: 0, _sending: false, _sendTimer: null,
  _rec: null, _recActive: false, _recGen: 0, _els: null,

  reset() {
    this._abortRec();
    this._clearSendTimer();
    this._turnKey = null;
    this._fbSeq = 0;
    this._sending = false;
    this._els = null;
  },

  _clearSendTimer() {
    if (this._sendTimer) { clearTimeout(this._sendTimer); this._sendTimer = null; }
  },

  _abortRec() {
    this._recGen++;
    const rec = this._rec;
    this._rec = null;
    this._recActive = false;
    if (rec) {
      try { rec.onstart = rec.onresult = rec.onerror = rec.onend = null; } catch (e) { /* ignore */ }
      try { rec.abort ? rec.abort() : rec.stop(); } catch (e) { /* ignore */ }
    }
  },

  _speechCtor() {
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
  },

  _feed(g, limit) {
    const chain = (g.chain || []).slice(-limit);
    return chain.map((c, i) => {
      const mine = !c.ai && c.pid === g.you;
      const who = c.ai ? '🤖 AI' : (mine ? '나' : c.name);
      return `<div class="wc-fitem${c.ai ? ' ai' : ''}${mine ? ' mine' : ''}${i === chain.length - 1 ? ' latest' : ''}">
        <span class="wc-fwho">${esc(who)}</span><span class="wc-farrow">›</span><b class="wc-fword">${esc(c.word)}</b>
      </div>`;
    }).join('');
  },

  render(g, body) {
    if (g.v !== 'player') {
      const sk = 'spec:' + g.uid;
      if (this._turnKey !== sk) {
        this.reset();
        body.innerHTML = spectatorView(g);
        this._turnKey = sk;
      }
      return;
    }
    if (g.phase === 'result') { this._renderResult(g, body); return; }

    const key = `${g.uid}:${g.turnSeq}:${g.isTurn ? 'my' : 'wait'}:${g.yourAlive ? 1 : 0}`;
    if (this._turnKey === key && this._els && document.body.contains(this._els.root)) {
      this._paint(g);
      return;
    }
    this._build(g, body, key);
  },

  _renderResult(g, body) {
    const key = 'result:' + g.uid;
    if (this._turnKey === key) return;
    this.reset();
    this._turnKey = key;
    const r = g.result || {};
    const draw = !!r.draw;
    const winners = r.winners || [];
    const won = !draw && (g.teamMode ? winners.includes(g.team) : winners.includes(g.you));
    const placed = (g.ranking || []).indexOf(g.you);
    const verdict = won ? (g.teamMode ? '🏆 우리 팀 승리!' : '🏆 최후의 생존자! 우승!')
      : draw ? '🤝 무승부!'
      : (g.yourAlive ? '끝까지 생존했어요!' : '아쉽게 탈락 😅');
    const rankTxt = placed >= 0 ? ` · ${placed + 1}위` : '';
    body.innerHTML = `<div class="ctl-reveal ${won ? 'good' : (draw ? '' : 'bad')}">
      <div class="big-emoji bounce-in">${won ? '🏆' : (draw ? '🤝' : '🔗')}</div>
      <h2>${esc(r.summary || '게임 종료!')}</h2>
      <div class="verdict">${verdict}${rankTxt}</div>
      <p class="dim">연결한 단어 <b>${Math.max(0, (g.chain || []).length - 1)}</b>개${g.practice ? ' · 연습 게임' : ''}</p>
      <p class="dim small">결과가 큰 화면에도 나와요!</p>
    </div>`;
    Sfx.play(won ? 'great' : (draw ? 'ok' : 'bad'));
    try { navigator.vibrate?.(won ? [30, 40, 30] : 25); } catch (e) { /* ignore */ }
  },

  _build(g, body, key) {
    const prev = this._turnKey;
    const wasMine = !!(prev && prev.indexOf(g.uid + ':') === 0 && prev.indexOf(':my:') !== -1);
    this._abortRec();
    this._clearSendTimer();
    this._sending = false;
    this._turnKey = key;
    this._els = null;
    this._fbSeq = g.fb ? g.fb.seq : 0;

    // ---- 내 차례: 채팅 입력 + 음성 입력 ----
    if (g.yourAlive && g.isTurn) {
      const req = g.required || '';
      const SR = this._speechCtor();
      body.innerHTML = `<div class="ctl-wc mine">
        <div class="wc-ctl-top">
          <span class="wc-ctl-badge">✏️ 내 차례!</span>
          <span class="wc-ctl-sub">45초 안에 잇지 못하면 탈락!</span>
        </div>
        <div class="bar wc-ctl-bar"><div class="bar-fill amber" data-deadline="${g.deadline}" data-total="${g.turnMs}"></div></div>
        <div class="wc-reqbox">
          <div class="wc-req-label">이 글자로 시작하는 단어</div>
          <div class="wc-req-char">${esc(req)}</div>
        </div>
        <div class="wc-feed" id="wcFeed">${this._feed(g, 3)}</div>
        <div class="wc-fb" id="wcFb">단어를 입력하거나 🎤 음성으로 말하세요!</div>
        <form class="wc-form" id="wcForm" autocomplete="off">
          <input class="wc-input" id="wcInput" type="text" placeholder="'${esc(req)}'로 시작하는 단어" maxlength="${(g.maxLen || 15) + 4}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="send" aria-label="단어 입력">
          <button class="wc-send" id="wcSend" type="submit">보내기</button>
        </form>
        <button class="wc-mic${SR ? '' : ' off'}" id="wcMic" type="button" ${SR ? '' : 'disabled'}>🎤 음성으로 말하기</button>
        <div class="wc-voicehint" id="wcVoiceHint">${SR ? '마이크를 누르고 단어를 말하면 자동으로 인식해요.' : '이 브라우저는 음성 입력을 지원하지 않아요. 채팅으로 입력해 주세요.'}</div>
      </div>`;
      const els = this._els = {
        root: $('.ctl-wc', body),
        form: $('#wcForm', body),
        input: $('#wcInput', body),
        send: $('#wcSend', body),
        mic: $('#wcMic', body),
        fb: $('#wcFb', body),
        hint: $('#wcVoiceHint', body),
      };
      els.form.addEventListener('submit', (e) => {
        e.preventDefault();
        this._send(els.input.value);
      });
      els.input.addEventListener('input', () => {
        if (els.fb.classList.contains('bad')) {
          els.fb.classList.remove('bad');
          els.fb.textContent = '45초 안에 입력하세요!';
        }
      });
      els.mic.addEventListener('click', () => this._toggleVoice());
      if (!wasMine) {
        Sfx.play('pop');
        try { navigator.vibrate?.(25); } catch (e) { /* ignore */ }
      }
      return;
    }

    // ---- 다른 사람 차례: 기다리기 ----
    if (g.yourAlive) {
      const tp = JG.player(g, g.turn);
      const tone = tp ? toneClass(tp.team, tp.slot) : 'solo';
      body.innerHTML = `<div class="ctl-wc waiting">
        <div class="bar wc-ctl-bar"><div class="bar-fill blue" data-deadline="${g.deadline}" data-total="${g.turnMs}"></div></div>
        <div class="wc-wait-turn"><span class="chip ${tone}">${esc(tp ? tp.name : '?')}</span> 님 차례
          <span class="wc-wait-sec"><span data-deadline="${g.deadline}" data-dec="1"></span>초</span></div>
        <div class="wc-reqbox small">
          <div class="wc-req-label">이어야 할 글자</div>
          <div class="wc-req-char">${esc(g.required || '')}</div>
        </div>
        <div class="wc-feed grow" id="wcFeed">${this._feed(g, 6)}</div>
        <div class="liar-wait">내 차례가 오면 45초 안에 채팅이나 🎤 음성으로 잇세요!</div>
      </div>`;
      return;
    }

    // ---- 탈락: 구경하기 ----
    const myElim = (g.eliminated || []).find((e) => e.pid === g.you);
    const why = myElim && myElim.reason === 'timeout' ? '⏰ 45초 시간 초과!' : '📴 탈락!';
    body.innerHTML = `<div class="ctl-wc out">
      <div class="wc-out-top">
        <div class="wc-out-emoji">😵</div>
        <h2>${why}</h2>
        <p class="dim">남은 ${g.aliveCount ?? 0}명이 이어가는 중…</p>
      </div>
      <div class="wc-reqbox small">
        <div class="wc-req-label">지금 이어야 할 글자</div>
        <div class="wc-req-char">${esc(g.required || '')}</div>
      </div>
      <div class="wc-feed grow" id="wcFeed">${this._feed(g, 8)}</div>
      <div class="liar-wait">큰 화면에서 남은 경기를 구경해요! 👀</div>
    </div>`;
  },

  _paint(g) {
    const els = this._els;
    if (!els || !els.fb) return;
    const fb = g.fb;
    if (!fb || fb.seq === this._fbSeq) return;
    this._fbSeq = fb.seq;
    this._clearSendTimer();
    this._sending = false;
    els.send.disabled = false;
    els.send.textContent = '보내기';
    els.fb.textContent = fb.msg || '다시 입력해 주세요!';
    els.fb.classList.remove('bad');
    void els.fb.offsetWidth;
    els.fb.classList.add('bad');
    els.input.classList.remove('shake');
    void els.input.offsetWidth;
    els.input.classList.add('shake');
    Sfx.play('bad');
    try { navigator.vibrate?.(50); } catch (e) { /* ignore */ }
  },

  _send(text) {
    const g = Ctl.game;
    if (!g || g.g !== 'wordchain' || g.phase !== 'playing' || !g.isTurn || g.v !== 'player') return;
    const els = this._els;
    if (!els || !els.input || this._sending) return;
    const val = String(text == null ? els.input.value : text).trim();
    if (!val) {
      els.fb.textContent = '단어를 입력해 주세요!';
      els.fb.classList.add('bad');
      els.input.classList.remove('shake');
      void els.input.offsetWidth;
      els.input.classList.add('shake');
      Sfx.play('bad');
      try { els.input.focus(); } catch (e) { /* ignore */ }
      return;
    }
    els.input.value = val;
    if (!Ctl.send({ t: 'action', a: 'word', text: val })) {
      els.fb.textContent = '연결이 끊겨 있어요. 잠시 후 다시 시도해 주세요.';
      els.fb.classList.add('bad');
      return;
    }
    this._sending = true;
    els.send.disabled = true;
    els.send.textContent = '확인 중…';
    els.fb.classList.remove('bad');
    els.fb.textContent = '심사 중…';
    this._clearSendTimer();
    this._sendTimer = setTimeout(() => {
      this._sendTimer = null;
      if (!this._sending) return;
      this._sending = false;
      if (this._els && this._els.send) {
        this._els.send.disabled = false;
        this._els.send.textContent = '보내기';
      }
    }, 1800);
  },

  _voiceHint(msg, bad) {
    const el = this._els && this._els.hint;
    if (!el) return;
    el.textContent = msg;
    el.classList.toggle('bad', !!bad);
  },

  _paintMic(on) {
    const btn = this._els && this._els.mic;
    if (!btn) return;
    btn.classList.toggle('listening', !!on);
    btn.textContent = on ? '⏹ 듣는 중… (눌러서 전송)' : '🎤 음성으로 말하기';
    if (on) {
      Sfx.play('pop');
      try { navigator.vibrate?.(20); } catch (e) { /* ignore */ }
    }
  },

  _toggleVoice() {
    const g = Ctl.game;
    if (!g || g.g !== 'wordchain' || g.phase !== 'playing' || !g.isTurn || !this._els) return;
    const SR = this._speechCtor();
    if (!SR) {
      this._voiceHint('이 브라우저는 음성 입력을 지원하지 않아요. 채팅으로 입력해 주세요.', true);
      return;
    }
    if (this._recActive) {
      this._voiceHint('인식을 마무리하는 중…', false);
      try { this._rec.stop(); } catch (e) { /* ignore */ }
      return;
    }
    if (this._sending) return;
    this._abortRec();
    const gen = ++this._recGen;
    let rec;
    try { rec = new SR(); } catch (e) {
      this._voiceHint('음성 인식을 시작할 수 없어요. 채팅으로 입력해 주세요.', true);
      return;
    }
    let heard = '';
    rec.lang = 'ko-KR';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    const mine = () => {
      const gg = Ctl.game;
      return gen === this._recGen && !!gg && gg.g === 'wordchain' && gg.phase === 'playing'
        && gg.isTurn && gg.v === 'player';
    };
    rec.onstart = () => {
      if (gen !== this._recGen) return;
      this._recActive = true;
      this._paintMic(true);
      this._voiceHint('🎤 듣고 있어요… 단어를 또박또박 말하세요! (다시 누르면 전송)', false);
    };
    rec.onresult = (ev) => {
      if (gen !== this._recGen || !this._els) return;
      let txt = '';
      for (let i = 0; i < ev.results.length; i++) {
        const r = ev.results[i];
        if (r && r[0] && r[0].transcript) txt += r[0].transcript;
      }
      txt = txt.trim();
      if (txt) {
        heard = txt;
        this._els.input.value = txt;
      }
    };
    rec.onerror = (ev) => {
      if (gen !== this._recGen) return;
      const err = ev && ev.error;
      if (err === 'aborted') return;
      const msg = (err === 'not-allowed' || err === 'service-not-allowed')
        ? '마이크 권한이 필요해요! 브라우저 설정에서 허용하거나 채팅으로 입력해 주세요.'
        : err === 'no-speech' ? '아무것도 못 들었어요. 다시 말해 보거나 채팅으로 입력해 주세요.'
        : err === 'network' ? '음성 인식 서버에 연결할 수 없어요. 채팅으로 입력해 주세요.'
        : '음성 인식에 실패했어요. 다시 시도하거나 채팅으로 입력해 주세요.';
      this._voiceHint(msg, true);
    };
    rec.onend = () => {
      if (gen !== this._recGen) return;
      this._recActive = false;
      this._rec = null;
      this._paintMic(false);
      const txt = heard.trim();
      if (txt && mine()) {
        this._voiceHint('들은 단어를 전송했어요!', false);
        this._send(txt);
      } else if (!txt && this._els && this._els.hint && !this._els.hint.classList.contains('bad')) {
        this._voiceHint('아무것도 못 들었어요. 마이크를 다시 눌러 말해 보세요!', false);
      }
    };
    this._rec = rec;
    try { rec.start(); } catch (e) {
      if (gen === this._recGen) {
        this._rec = null;
        this._recActive = false;
        this._paintMic(false);
        this._voiceHint('음성 인식을 시작하지 못했어요. 채팅으로 입력해 주세요.', true);
      }
    }
  },
};
