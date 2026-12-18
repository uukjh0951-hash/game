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
