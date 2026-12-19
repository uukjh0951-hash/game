/* ==========================================================================
   파티 아레나 · 호스트(큰 화면)용 게임 렌더러
   각 게임 모듈: { render(g, room, body, ctx), tick?(g) }
     - g    : 서버가 보내 준 게임 상태 (host_state)
     - room : 방 상태 (팀 이름, 점수판 등)
     - body : #gvBody 요소 (모듈이 직접 innerHTML 을 채운다)
     - ctx  : { mirror, send(msg) }
   새 게임 추가 시 이 파일에 HostGames[게임id] 를 추가하세요.
   ========================================================================== */
'use strict';

const HostGames = {};

const HG = {
  player(g, pid) { return findPlayer(g.players, pid); },
  name(g, pid) { const p = HG.player(g, pid); return p ? p.name : '?'; },
  teamOf(g, pid) { const p = HG.player(g, pid); return p ? p.team : null; },
  tone(p) { return toneClass(p ? p.team : null, p ? p.slot : 0); },
  chip(g, p, extra = '') {
    return `<span class="chip ${HG.tone(p)} ${extra}">${esc(p.name)}</span>`;
  },
  /** 결과 배너 (g.phase === 'result' 일 때만 그림) */
  resultBanner(g) {
    const r = g.result;
    if (!r) return '';
    const draw = !!r.draw;
    const sub = g.practice
      ? '연습 게임 — 점수판에 반영되지 않았어요'
      : (draw ? '무승부 — 점수 변화 없음' : '점수판에 반영되었어요!');
    return `<div class="result-banner ${draw ? 'draw' : ''}">
      <div class="rb-emoji">${draw ? '🤝' : '🏆'}</div>
      <div class="rb-text">${esc(r.summary || '')}</div>
      <div class="rb-sub">${sub}${r.detail ? ' · ' + esc(r.detail) : ''}</div>
    </div>`;
  },
};

/* ==========================================================================
   🙊 눈치게임
   ========================================================================== */
HostGames.nunchi = {
  render(g, room, body) {
    const ps = g.players;
    const pen = (pid) => g.pens[pid] || 0;
    const teamPen = [0, 0];
    if (g.teamMode) ps.forEach((p) => { teamPen[p.team] += pen(p.id); });
    const rev = g.sub === 'reveal';
    const pressedIds = (g.pressed || []).map((x) => x.pid);
    const bubbles = (g.pressed || []).map((p, i) =>
      `<div class="nbubble ${toneClass(p.team, i)}"><b>${i + 1}</b><span>${esc(p.name)}</span></div>`).join('');

    let stage;
    if (!rev) {
      const next = g.pressed.length + 1;
      const empties = Array.from({ length: g.n - g.pressed.length },
        () => '<div class="nbubble empty"><b>?</b><span>눈치</span></div>').join('');
      stage = `<div class="nunchi-stage">
        <div class="nunchi-next-label">다음 숫자</div>
        <div class="nunchi-next" data-k="${next}">${next}</div>
        <div class="nunchi-bubbles">${bubbles}${empties}</div>
        <div class="bar nunchi-bar"><div class="bar-fill amber" data-deadline="${g.deadline}" data-total="${g.silence}"></div></div>
        <p class="dim center">아직 <b>${g.n - g.pressed.length}명</b> 안 눌렀어요 · 0.4초 안에 겹치면 둘 다 벌칙!</p>
      </div>`;
    } else {
      const rv = g.reveal;
      const emoji = rv.type === 'collision' ? '😱' : rv.type === 'timeout' ? '😴' : '🎉';
      const tail = g.phase === 'result'
        ? HG.resultBanner(g)
        : `<div class="bar" style="max-width:560px"><div class="bar-fill blue" data-deadline="${g.deadline}" data-total="3000"></div></div>
           <p class="dim center">${g.round >= g.totalRounds ? '결과 정리 중…' : '곧 다음 라운드가 시작돼요…'}</p>`;
      stage = `<div class="nunchi-stage reveal ${rv.type}">
        <div class="big-emoji bounce-in">${emoji}</div>
        <div class="nunchi-reveal-text">${esc(rv.text)}</div>
        <div class="nunchi-bubbles">${bubbles}</div>
        ${tail}
      </div>`;
    }

    const mini = `<div class="mini-board">
      ${g.teamMode ? `<div class="mini-teams">
        <span class="mtag t0">${esc(room.teamNames[0])} 😵 ${teamPen[0]}</span>
        <span class="mtag t1">${esc(room.teamNames[1])} 😵 ${teamPen[1]}</span>
      </div>` : ''}
      <div class="chips center">
        ${ps.map((p) => `<span class="chip ${toneClass(p.team, p.slot)} ${pressedIds.includes(p.id) ? 'did' : ''}">${esc(p.name)} <b>😵 ${pen(p.id)}</b></span>`).join('')}
      </div>
    </div>`;

    body.innerHTML = `<div class="nunchi-wrap">${stage}${mini}</div>`;
  },
};

/* ==========================================================================
   ⭕❌ 상식 OX 퀴즈
   ========================================================================== */
HostGames.ox = {
  render(g, room, body) {
    const rev = g.sub === 'reveal';
    const q = g.q;
    const answered = new Set(g.answered || []);
    const scoreRows = g.players
      .map((p) => ({ p, sc: g.scores[p.id] || 0 }))
      .sort((a, b) => b.sc - a.sc || a.p.slot - b.p.slot);
    const maxSc = Math.max(1, ...scoreRows.map((r) => r.sc));

    let main;
    if (!rev) {
      main = `<div class="ox-stage">
        <div class="ox-round">Q${g.round}. <span class="dim">${g.round} / ${g.totalRounds}</span></div>
        <div class="ox-question">${esc(q.text)}</div>
        <div class="ox-pending">
          ${g.players.map((p) => `<span class="dot ${toneClass(p.team, p.slot)} ${answered.has(p.id) ? 'on' : 'wait'}" title="${esc(p.name)}">${answered.has(p.id) ? '✓' : '…'}</span>`).join('')}
        </div>
        <p class="dim"><b style="color:var(--amber)">${answered.size}</b> / ${g.n}명 응답 · 0초 전까지 바꿀 수 있어요</p>
      </div>`;
    } else {
      main = `<div class="ox-stage reveal">
        <div class="ox-round">Q${g.round}. <span class="dim">${g.round} / ${g.totalRounds}</span></div>
        <div class="ox-question">${esc(q.text)}</div>
        <div class="ox-answer ${q.a ? 'o' : 'x'} bounce-in">${q.a ? '⭕ 맞아요!' : '❌ 틀려요!'}</div>
        <div class="ox-why">${esc(q.why || '')}</div>
        <div class="ox-picks">
          ${g.players.map((p) => {
            const a = g.answers ? g.answers[p.id] : undefined;
            const ok = g.deltas && g.deltas[p.id] === 1;
            const label = a === true ? '⭕' : a === false ? '❌' : '⏰ 무응답';
            return `<span class="pick ${ok ? 'ok' : 'no'}">${esc(p.name)} <b>${label}</b> ${ok ? '+1' : '+0'}</span>`;
          }).join('')}
        </div>
      </div>`;
    }

    body.innerHTML = `
      <div class="ox-timer">
        <div class="bar big"><div class="bar-fill ${rev ? 'blue' : 'amber'}" data-deadline="${g.deadline}" data-total="${rev ? 4500 : 10000}"></div></div>
        <span class="timer-num" data-deadline="${g.deadline}" data-dec="1"></span>
      </div>
      <div class="ox-layout">
        <div class="ox-main card">${main}</div>
        <aside class="ox-side card">
          <div class="side-title">🏅 점수</div>
          ${scoreRows.map((r) => `
            <div class="srow">
              <span class="dot ${toneClass(r.p.team, r.p.slot)}">${r.p.slot + 1}</span>
              <span class="sname">${esc(r.p.name)}</span>
              <div class="sbar"><i style="width:${Math.round(r.sc / maxSc * 100)}%"></i></div>
              <b class="sval">${r.sc}</b>
            </div>`).join('')}
        </aside>
      </div>
      ${g.phase === 'result' ? HG.resultBanner(g) : ''}`;
  },
};

/* ==========================================================================
   ⏱ 딱 10초
   ========================================================================== */
HostGames.stopwatch = {
  render(g, room, body) {
    const rev = g.sub === 'reveal';
    const stopped = new Set((g.stopped || []).map((s) => s.pid));
    let main;

    if (!rev) {
      main = `<div class="sw-stage">
        <div class="sw-clock" id="swClock">0.00</div>
        <div class="sw-hint">스톱워치가 사라졌어요! 마음속으로 10초를 세세요 🙈</div>
        <div class="chips center">
          ${g.players.map((p) => `<span class="chip ${toneClass(p.team, p.slot)} ${stopped.has(p.id) ? 'did' : ''}">${esc(p.name)} ${stopped.has(p.id) ? '✅' : '⏳'}</span>`).join('')}
        </div>
        <p class="dim center"><b style="color:var(--amber)">${stopped.size}</b> / ${g.n}명 멈춤 · 모두 멈추면 결과 공개!</p>
      </div>`;
    } else {
      main = `<div class="sw-stage reveal">
        <table class="sw-table">
          <thead><tr><th>순위</th><th>이름</th><th style="text-align:right">기록</th><th style="text-align:right">오차</th></tr></thead>
          <tbody>
            ${(g.rows || []).map((r, i) => `<tr class="${i === 0 ? 'first' : ''}">
              <td>${['🥇', '🥈', '🥉'][i] || (i + 1)}</td>
              <td><span class="chip ${toneClass(r.team, i)}">${esc(r.name)}</span></td>
              <td class="num">${r.timeout ? '⏰ 시간 초과' : (r.ms / 1000).toFixed(2) + '초'}</td>
              <td class="num ${r.err <= 0.3 ? 'good' : r.err >= 1.5 ? 'bad' : ''}">${r.err.toFixed(2)}초</td>
            </tr>`).join('')}
          </tbody>
        </table>
        <div class="bar" style="max-width:520px"><div class="bar-fill blue" data-deadline="${g.deadline}" data-total="5000"></div></div>
      </div>`;
    }

    const totalRows = g.players
      .map((p) => ({ p, t: g.totals[p.id] ?? 0 }))
      .sort((a, b) => a.t - b.t);

    body.innerHTML = `
      <div class="sw-wrap">
        <div class="sw-main card">${main}</div>
        <aside class="sw-side card">
          <div class="side-title">📊 누적 오차 <span class="dim" style="font-weight:700">(${g.round} / ${g.totalRounds}라운드)</span></div>
          ${totalRows.map((r, i) => `
            <div class="srow">
              <span class="dot ${toneClass(r.p.team, r.p.slot)}">${i + 1}</span>
              <span class="sname">${esc(r.p.name)}</span>
              <b class="sval">${r.t.toFixed(2)}초</b>
            </div>`).join('')}
          <p class="dim small" style="margin-top:4px">오차가 적을수록 1등! 팀전은 팀원 오차 합계로 겨뤄요.</p>
        </aside>
      </div>
      ${g.phase === 'result' ? HG.resultBanner(g) : ''}`;
  },
  tick(g) {
    if (g.sub !== 'run') return;
    const el = document.getElementById('swClock');
    if (!el) return;
    const elapsed = Clock.now() - g.startAt;
    if (elapsed < g.showMs) {
      el.textContent = (Math.max(0, elapsed) / 1000).toFixed(2);
      el.classList.remove('hidden-num');
    } else {
      el.textContent = '? ? . ? ?';
      el.classList.add('hidden-num');
    }
  },
};

/* ==========================================================================
   🔨 두더지 잡기
   ========================================================================== */
HostGames.mole = {
  render(g, room, body) {
    const rows = g.players
      .map((p) => ({ p, sc: g.scores[p.id] || 0 }))
      .sort((a, b) => b.sc - a.sc || a.p.slot - b.p.slot);
    const max = Math.max(1, ...rows.map((r) => r.sc));
    const teamSc = [0, 0];
    rows.forEach((r) => { if (r.p.team === 0 || r.p.team === 1) teamSc[r.p.team] += r.sc; });
    const leftSec = Math.ceil(Math.max(0, g.endAt - Clock.now()) / 1000);

    body.innerHTML = `
      <div class="mole-wrap">
        <div class="mole-top">
          <div class="mole-time ${g.phase === 'playing' && leftSec <= 5 ? 'urgent' : ''}" id="moleTimeBox">
            <span class="dim">남은 시간</span><b id="moleTime">${leftSec}</b><span class="dim">초</span>
          </div>
          ${g.teamMode ? `<div class="mini-teams">
            <span class="mtag t0">${esc(room.teamNames[0])} 🔨 ${teamSc[0]}</span>
            <span class="mtag t1">${esc(room.teamNames[1])} 🔨 ${teamSc[1]}</span>
          </div>` : ''}
        </div>
        <div class="bar big"><div class="bar-fill amber" data-deadline="${g.endAt}" data-total="${g.duration}"></div></div>
        <div class="mole-board">
          ${rows.map((r, i) => `
            <div class="mole-row ${i === 0 && r.sc > 0 ? 'lead' : ''}">
              <span class="m-rank">${i === 0 && r.sc > 0 && g.phase === 'result' ? '🏆' : (i + 1)}</span>
              <span class="chip ${toneClass(r.p.team, r.p.slot)}">${esc(r.p.name)}</span>
              <div class="m-bar"><i style="width:${Math.round(r.sc / max * 100)}%"></i></div>
              <b class="m-val">${r.sc}</b>
            </div>`).join('')}
        </div>
        ${g.phase === 'result' ? HG.resultBanner(g) : '<p class="dim center small">두더지 🐹 1점 · 황금 두더지 🌟 3점 · 30초 동안 최대한 많이!</p>'}
      </div>`;
  },
  tick(g) {
    if (g.phase !== 'playing') return;
    const el = document.getElementById('moleTime');
    if (!el) return;
    const left = Math.max(0, g.endAt - Clock.now());
    const s = Math.ceil(left / 1000);
    if (el.textContent !== String(s)) {
      el.textContent = s;
      const box = document.getElementById('moleTimeBox');
      if (box) box.classList.toggle('urgent', s <= 5);
      if (s <= 5 && s > 0) Sfx.play('tick');
    }
  },
};

/* ==========================================================================
   🕵️ 라이어 게임 (호스트 화면에는 제시어·라이어를 결과 전까지 절대 표시하지 않음)
   ========================================================================== */
HostGames.liar = {
  render(g, room, body, ctx) {
    const order = g.order || [];

    if (g.sub === 'clues') {
      body.innerHTML = `
        <div class="liar-wrap clues">
          <div class="liar-card card">
            <div class="dim" style="font-weight:800">이번 판 주제</div>
            <div class="liar-cat">${esc(g.category)}</div>
            <p class="dim" style="line-height:1.6">제시어는 각자 휴대폰에서 몰래 확인!<br>제시어를 직접 말하지 말고 한 문장으로 설명하세요.</p>
          </div>
          <div class="liar-order card">
            <div class="side-title">🗣️ 설명 순서</div>
            <div class="order-list">
              ${order.map((pid, i) => `<div class="order-item">
                <span class="order-num">${i + 1}</span>
                <span class="chip ${toneClass(HG.teamOf(g, pid), HG.player(g, pid)?.slot || 0)}">${esc(HG.name(g, pid))}</span>
              </div>`).join('')}
            </div>
          </div>
          <div class="liar-cta">
            ${ctx.mirror
              ? '<p class="dim">호스트 화면에서 투표를 시작할 수 있어요</p>'
              : '<button class="btn big primary" data-act="to_vote">✅ 설명 끝! 투표 시작</button>'}
          </div>
        </div>`;
      return;
    }

    if (g.sub === 'vote') {
      const onlineIds = new Set((room.players || []).filter((p) => p.online).map((p) => p.id));
      const onlineCnt = g.players.filter((p) => onlineIds.has(p.id)).length || g.n;
      body.innerHTML = `
        <div class="liar-wrap vote">
          <div class="big-emoji pulse">🕵️</div>
          <h2>누가 라이어일까요?</h2>
          <p class="dim" style="font-size:18px">휴대폰에서 라이어라고 생각하는 사람을 지목하세요!</p>
          <div class="vote-progress"><b>${g.votedCount}</b> / ${onlineCnt}명 투표 완료</div>
          <div class="bar big"><div class="bar-fill amber" data-deadline="${g.deadline}" data-total="45000"></div></div>
          <div class="chips center" style="max-width:720px">
            ${g.players.map((p) => `<span class="chip ${toneClass(p.team, p.slot)}">${esc(p.name)}</span>`).join('')}
          </div>
        </div>`;
      return;
    }

    const rv = g.reveal;
    if (!rv) { body.innerHTML = ''; return; }
    body.innerHTML = `
      <div class="liar-wrap reveal">
        <div class="liar-reveal-grid">
          <div class="liar-rcard card ${rv.caught ? 'caught' : 'escaped'}">
            <div class="dim" style="font-weight:800">라이어는 바로…</div>
            <div class="liar-name bounce-in">🕵️ ${esc(rv.liar.name)}</div>
            <div class="liar-word">제시어: <b>${esc(rv.word)}</b> <span class="dim">(${esc(rv.category)})</span></div>
          </div>
          <div class="liar-rcard card">
            <div class="dim" style="font-weight:800">시민들의 지목</div>
            <div class="liar-accused">${rv.accused ? `👉 ${esc(rv.accused.name)}${rv.tie ? ' <small class="dim">(동점 → 무작위)</small>' : ''}` : '아무도 지목하지 않았어요'}</div>
            <div class="vote-list">
              ${rv.votes && rv.votes.length
                ? rv.votes.map((v) => `<span class="vpair">${esc(v.from)} → ${esc(v.to)}</span>`).join('')
                : '<span class="dim">투표가 없었어요</span>'}
            </div>
          </div>
        </div>
        ${HG.resultBanner(g)}
      </div>`;
  },
};

/* ==========================================================================
   🔤 초성퀴즈
   ========================================================================== */
HostGames.chosung = {
  _k: null,
  render(g, room, body) {
    const rev = g.sub === 'reveal';
    const q = g.q;
    const answered = new Set(g.answered || []);
    const scoreRows = g.players
      .map((p) => ({ p, sc: g.scores[p.id] || 0 }))
      .sort((a, b) => b.sc - a.sc || a.p.slot - b.p.slot);
    const maxSc = Math.max(1, ...scoreRows.map((r) => r.sc));
    const k = g.uid + ':' + g.qIndex + ':' + g.sub;
    if (this._k !== k) {
      if (this._k && this._k.startsWith(g.uid + ':') && rev) Sfx.play('ok');
      this._k = k;
    }
    const choHtml = Array.from(q.cho || '').map((c) => `<span>${esc(c)}</span>`).join('');

    let main;
    if (!rev) {
      main = `<div class="cho-stage">
        <div class="cho-meta"><span class="cho-cat">${esc(q.cat)}</span><span class="cho-qno">Q${g.qIndex} / ${g.totalRounds}</span></div>
        <div class="cho-cho">${choHtml}</div>
        <div class="cho-hint">💡 ${esc(q.hint)}</div>
        <div class="cho-opts">
          ${q.options.map((o, i) => `<div class="cho-opt"><span class="n">${i + 1}</span><span>${esc(o)}</span></div>`).join('')}
        </div>
        <div class="ox-pending">
          ${g.players.map((p) => `<span class="dot ${toneClass(p.team, p.slot)} ${answered.has(p.id) ? 'on' : 'wait'}" title="${esc(p.name)}">${answered.has(p.id) ? '✓' : '…'}</span>`).join('')}
        </div>
        <p class="dim"><b style="color:var(--amber)">${answered.size}</b> / ${g.n}명 응답 · 0초 전까지 바꿀 수 있어요</p>
      </div>`;
    } else {
      const ans = q.ans;
      const picks = g.players.map((p) => {
        const a = g.answers ? g.answers[p.id] : undefined;
        const ok = g.deltas && g.deltas[p.id] === 1;
        const no = a === undefined || a === null;
        const label = no ? '⏰ 무응답' : `${a + 1}. ${q.options[a]}`;
        return `<span class="pick ${ok ? 'ok' : 'no'}">${esc(p.name)} <b>${esc(label)}</b> ${ok ? '+1' : '+0'}</span>`;
      }).join('');
      main = `<div class="cho-stage reveal">
        <div class="cho-meta"><span class="cho-cat">${esc(q.cat)}</span><span class="cho-qno">Q${g.qIndex} / ${g.totalRounds}</span></div>
        <div class="cho-cho small">${choHtml}</div>
        <div class="cho-answer bounce-in">${esc(q.word)}</div>
        <div class="cho-hint">💡 ${esc(q.hint)}</div>
        <div class="cho-opts">
          ${q.options.map((o, i) => `<div class="cho-opt ${i === ans ? 'ok' : 'dim-opt'}"><span class="n">${i + 1}</span><span>${esc(o)}</span></div>`).join('')}
        </div>
        <div class="ox-picks">${picks}</div>
      </div>`;
    }

    body.innerHTML = `
      <div class="ox-timer">
        <div class="bar big"><div class="bar-fill ${rev ? 'blue' : 'amber'}" data-deadline="${g.deadline}" data-total="${rev ? 4500 : 10000}"></div></div>
        <span class="timer-num" data-deadline="${g.deadline}" data-dec="1"></span>
      </div>
      <div class="ox-layout">
        <div class="ox-main card cho-main">${main}</div>
        <aside class="ox-side card">
          <div class="side-title">🏅 점수</div>
          ${scoreRows.map((r) => `
            <div class="srow">
              <span class="dot ${toneClass(r.p.team, r.p.slot)}">${r.p.slot + 1}</span>
              <span class="sname">${esc(r.p.name)}</span>
              <div class="sbar"><i style="width:${Math.round(r.sc / maxSc * 100)}%"></i></div>
              <b class="sval">${r.sc}</b>
            </div>`).join('')}
        </aside>
      </div>
      ${g.phase === 'result' ? HG.resultBanner(g) : ''}`;
  },
};

/* ==========================================================================
   🏎️ 범퍼카
   ========================================================================== */
HostGames.bumper = {
  _uid: null, _els: null,
  reset() { this._uid = null; this._els = null; },

  _build(g, room, body) {
    this._uid = g.uid;
    const teamHtml = g.teamMode
      ? `<div class="mini-teams">
          <span class="mtag t0">${esc(room.teamNames[0])} 🏎️ <b id="bumpT0">0</b></span>
          <span class="mtag t1">${esc(room.teamNames[1])} 🏎️ <b id="bumpT1">0</b></span>
        </div>`
      : '<div class="bump-legend dim small">💥 세게 들이받으면 <b>+1점</b> · 3번 맞으면 격추 <b>+2점</b> · ⚡ 부스트로 돌진!</div>';
    body.innerHTML = `<div class="bump-wrap">
      <div class="bump-top">
        <div class="mole-time" id="bumpTimeBox">
          <span class="dim">남은 시간</span><b id="bumpTime">30</b><span class="dim">초</span>
        </div>
        ${teamHtml}
      </div>
      <div class="bar big"><div class="bar-fill amber" data-deadline="${g.endAt}" data-total="${g.duration}"></div></div>
      <div class="bump-arena" id="bumpArena">
        <div class="bump-field">
          <div class="bump-circle c1"></div><div class="bump-circle c2"></div><div class="bump-circle mid"></div>
          <div class="bump-corner tl"></div><div class="bump-corner tr"></div><div class="bump-corner bl"></div><div class="bump-corner br"></div>
          <div id="bumpCars"></div>
          <div class="bump-over-tag">🏁 경기 종료!</div>
        </div>
      </div>
      <div class="bump-board" id="bumpBoard"></div>
      <div id="bumpBanner"></div>
    </div>`;
    this._els = {
      arena: $('#bumpArena', body),
      cars: $('#bumpCars', body),
      board: $('#bumpBoard', body),
      banner: $('#bumpBanner', body),
      t0: $('#bumpT0', body),
      t1: $('#bumpT1', body),
      map: new Map(),
    };
  },

  render(g, room, body) {
    if (this._uid !== g.uid || !this._els || !document.body.contains(this._els.cars)) this._build(g, room, body);
    const els = this._els;
    const now = Clock.now();
    const over = g.phase === 'result';
    els.arena.classList.toggle('over', over);

    // 자동차: DOM 유지 + 위치/클래스만 갱신 (CSS transition 으로 부드럽게 이동)
    const seen = new Set();
    g.players.forEach((p) => {
      const c = g.cars[p.id];
      if (!c || c.gone) return;
      seen.add(p.id);
      let el = els.map.get(p.id);
      if (!el) {
        el = document.createElement('div');
        el.innerHTML = '<div class="bc-hp"></div><div class="bc-disc"><span>🏎️</span></div><div class="bc-name"></div>';
        els.map.set(p.id, el);
        els.cars.appendChild(el);
      }
      const resp = !!c.respawning;
      const inv = !resp && c.invuln;
      const hit = !resp && c.hitAt && now - c.hitAt < 320;
      const boosting = !resp && c.boost;
      const cls = `bump-car ${toneClass(p.team, p.slot)}${resp ? ' resp' : ''}${inv ? ' inv' : ''}${hit ? ' hit' : ''}${boosting ? ' boost' : ''}`;
      if (el.className !== cls) el.className = cls;
      el.style.left = (c.x / g.W * 100).toFixed(2) + '%';
      el.style.top = (c.y / g.H * 100).toFixed(2) + '%';
      const hpEl = el.children[0];
      const hearts = c.hp > 0 ? '❤️'.repeat(c.hp) + '🖤'.repeat(Math.max(0, c.maxHp - c.hp)) : '💥';
      if (hpEl.textContent !== hearts) hpEl.textContent = hearts;
      el.children[1].firstChild.style.transform = `rotate(${(c.ang * 180 / Math.PI + 180).toFixed(0)}deg)`;
      const nm = `${p.name} · ${c.score}점`;
      if (el.children[2].textContent !== nm) el.children[2].textContent = nm;
    });
    Array.from(els.map.entries()).forEach(([pid, el]) => {
      if (!seen.has(pid)) { el.remove(); els.map.delete(pid); }
    });

    const teamSc = [0, 0];
    g.players.forEach((p) => {
      const c = g.cars[p.id];
      if (c && (p.team === 0 || p.team === 1)) teamSc[p.team] += c.score;
    });
    if (els.t0) els.t0.textContent = teamSc[0];
    if (els.t1) els.t1.textContent = teamSc[1];

    const rows = g.players
      .map((p) => ({ p, c: g.cars[p.id] || null }))
      .sort((a, b) => ((b.c ? b.c.score : 0) - (a.c ? a.c.score : 0)) || a.p.slot - b.p.slot);
    els.board.innerHTML = rows.map((r, i) => {
      const c = r.c || { score: 0, kos: 0 };
      return `<span class="bump-pill${i === 0 && c.score > 0 ? ' lead' : ''}"><span class="chip ${toneClass(r.p.team, r.p.slot)}">${esc(r.p.name)}</span><b>${c.score}점</b>${c.kos ? `<small>💥${c.kos}</small>` : ''}</span>`;
    }).join('');
    els.banner.innerHTML = over ? HG.resultBanner(g) : '';

    if (!over) {
      const leftSec = Math.ceil(Math.max(0, g.endAt - now) / 1000);
      const t = document.getElementById('bumpTime');
      if (t) t.textContent = leftSec;
      const box = document.getElementById('bumpTimeBox');
      if (box) box.classList.toggle('urgent', leftSec <= 5);
    }
  },
  tick(g) {
    if (g.phase !== 'playing') return;
    const el = document.getElementById('bumpTime');
    if (!el) return;
    const left = Math.max(0, g.endAt - Clock.now());
    const s = Math.ceil(left / 1000);
    if (el.textContent !== String(s)) {
      el.textContent = s;
      const box = document.getElementById('bumpTimeBox');
      if (box) box.classList.toggle('urgent', s <= 5);
      if (s <= 5 && s > 0) Sfx.play('tick');
    }
  },
};

/* ==========================================================================
   🌺 무궁화꽃이 피었습니다
   ========================================================================== */
HostGames.hibiscus = {
  _uid: null, _sub: null,
  render(g, room, body) {
    const green = g.sub === 'green';
    if (this._uid === g.uid && this._sub && this._sub !== g.sub && g.phase === 'playing') {
      Sfx.play(g.sub === 'red' ? 'warn' : 'pop');
    }
    this._uid = g.uid;
    this._sub = g.sub;

    const finished = g.allDone || g.phase === 'result';
    const total = g.allDone ? 1100 : (green ? g.greenMs : g.redMs);
    const lamp = finished
      ? `<div class="hib-lamp done"><span class="lamp-ico">🏁</span><div><b>${g.phase === 'result' ? '게임 종료!' : '잠깐만요!'}</b><small>${g.phase === 'result' ? '결과를 확인하세요' : '라운드 정리 중…'}</small></div></div>`
      : green
        ? '<div class="hib-lamp green"><span class="lamp-ico">🟢</span><div><b>초록불 — 달려!!</b><small>버튼을 연타해서 앞으로!</small></div></div>'
        : '<div class="hib-lamp red"><span class="lamp-ico">🔴</span><div><b>빨간불 — 멈춰!!</b><small>움직이면 바로 탈락!</small></div></div>';

    const lanes = g.players.map((p) => {
      const st = g.states[p.id] || 'run';
      const prog = g.progress[p.id] || 0;
      const place = g.places[p.id];
      let emoji = '🏃', res = `${prog}%`;
      if (st === 'finished' && place) {
        emoji = '🏁';
        res = `${['🥇', '🥈', '🥉'][place.place - 1] || (place.place + '위')} +${place.points}`;
      } else if (st === 'caught') {
        emoji = '😱'; res = '탈락';
      } else if (st === 'left') {
        emoji = '💤'; res = '나감';
      }
      return `<div class="hib-lane ${st}">
        <span class="hib-who"><span class="chip ${toneClass(p.team, p.slot)}">${esc(p.name)}</span></span>
        <div class="hib-track">
          <div class="hib-fill ${toneClass(p.team, p.slot)}" style="width:${prog}%"></div>
          <span class="hib-runner" style="left:${prog}%">${emoji}</span>
          <span class="hib-goal">🌺</span>
        </div>
        <span class="hib-res">${res}</span>
      </div>`;
    }).join('');

    body.innerHTML = `<div class="hib-wrap">
      <div class="hib-top">
        <div class="hib-cycle">사이클 <b>${Math.min(g.round, g.totalRounds)}</b> / ${g.totalRounds}</div>
        ${lamp}
      </div>
      <div class="bar big"><div class="bar-fill ${g.allDone ? 'blue' : (green ? 'green' : 'red')}" data-deadline="${g.deadline}" data-total="${total}"></div></div>
      <div class="hib-lanes">${lanes}</div>
      ${g.phase === 'result' ? HG.resultBanner(g) : '<p class="dim center small">초록불에는 휴대폰을 연타해 앞으로! 빨간불에 누르면 그 자리에서 탈락 😱 골인 순위대로 5·4·3·2·1점!</p>'}
    </div>`;
  },
};

/* ==========================================================================
   ⚪ 알까기 (보드 DOM 을 유지하면서 알 위치만 갱신 → 굴러가는 애니메이션)
   ========================================================================== */
HostGames.akki = {
  _uid: null, _els: null, _outNo: 0,
  reset() { this._uid = null; this._els = null; },
  render(g, room, body) {
    if (this._uid !== g.uid) {
      this._uid = g.uid;
      body.innerHTML = `<div class="akki-wrap">
        <div class="akki-stage">
          <div class="akki-board" style="--move:${g.moveMs}ms">
            <div class="akki-deco"><i></i><i></i><i></i><b></b></div>
            <div class="akki-marbles" id="akkiMarbles"></div>
          </div>
        </div>
        <aside class="akki-side">
          <div class="akki-turn card" id="akkiTurn"></div>
          <div class="akki-alive card" id="akkiAlive"></div>
          <div class="akki-tip card">
            <div class="side-title">🎯 하는 법</div>
            <p class="dim small">자기 차례에 휴대폰을 드래그해 알을 튕겨요. 상대 알을 판 밖으로 밀어내면 탈락! 마지막까지 남는 알이 우승 🏆</p>
          </div>
        </aside>
      </div>
      <div id="akkiBanner"></div>`;
      this._els = {
        marbles: $('#akkiMarbles', body),
        turn: $('#akkiTurn', body),
        alive: $('#akkiAlive', body),
        banner: $('#akkiBanner', body),
        map: new Map(),
      };
    }
    const els = this._els;
    const seen = new Set();
    Object.keys(g.positions || {}).forEach((pid) => {
      const pos = g.positions[pid];
      const p = HG.player(g, pid);
      if (!p) return;
      seen.add(pid);
      let el = els.map.get(pid);
      if (!el) {
        el = document.createElement('div');
        el.className = `akki-marble ${toneClass(p.team, p.slot)}`;
        el.innerHTML = `<span class="am-body"></span><span class="am-name">${esc(p.name)}</span>`;
        els.map.set(pid, el);
        els.marbles.appendChild(el);
      }
      el.style.left = (pos.x / g.W * 100).toFixed(2) + '%';
      el.style.top = (pos.y / g.H * 100).toFixed(2) + '%';
      el.classList.toggle('turn', g.sub === 'aim' && g.phase === 'playing' && pid === g.turn);
    });
    const last = g.last;
    // 탈락한 알: 마지막으로 밀려난 위치(판 밖)로 굴러가며 사라지는 연출
    Array.from(els.map.entries()).forEach(([pid, el]) => {
      if (seen.has(pid)) return;
      els.map.delete(pid);
      const o = last && last.out ? last.out.find((x) => x.pid === pid) : null;
      if (o && g.uid === this._uid) {
        el.classList.remove('turn', 'mine');
        el.classList.add('out');
        el.style.left = (o.x / g.W * 100).toFixed(2) + '%';
        el.style.top = (o.y / g.H * 100).toFixed(2) + '%';
        setTimeout(() => el.remove(), 1700);
      } else {
        el.remove();
      }
    });

    const tp = HG.player(g, g.turn);
    const aim = g.sub === 'aim';
    const aliveN = (g.alive || []).length;
    let turnHtml;
    if (g.phase === 'result') {
      turnHtml = `<div class="side-title">🏁 게임 종료</div>
        <div class="akki-turn-sub">결과를 확인하세요!</div>`;
    } else {
      turnHtml = `<div class="side-title">🎯 알 차례</div>
        <div class="akki-turn-name"><span class="chip ${tp ? HG.tone(tp) : 'solo'}">${esc(tp ? tp.name : '?')}</span></div>
        <div class="akki-turn-sub">${aim ? '휴대폰을 드래그해서 알을 튕기세요!' : '💥 알이 굴러가는 중…'}</div>
        <div class="bar"><div class="bar-fill ${aim ? 'amber' : 'blue'}" data-deadline="${g.deadline}" data-total="${aim ? g.turnMs : g.moveMs}"></div></div>`;
    }
    const lastHtml = last
      ? `<div class="akki-last">${(last.out && last.out.length)
          ? `💨 <b>${last.out.map((o) => esc(o.name)).join(', ')}</b> 아웃!`
          : (last.hits > 0 ? `🎯 <b>${esc(last.byName)}</b> 명중!` : `🌀 <b>${esc(last.byName)}</b> 빗나감…`)}</div>`
      : '';
    els.turn.innerHTML = turnHtml + lastHtml +
      `<div class="dim small">튕긴 횟수 ${g.flicksUsed} / ${g.maxFlicks}</div>`;
    els.alive.innerHTML = `<div class="side-title">⚪ 생존 알 <span class="dim">${aliveN} / ${g.n}</span></div>
      <div class="chips">${g.players.map((p) => {
        const ok = (g.alive || []).includes(p.id);
        return `<span class="chip ${toneClass(p.team, p.slot)}${ok ? '' : ' off'}">${esc(p.name)}${ok ? '' : ' 💥'}</span>`;
      }).join('')}</div>`;
    els.banner.innerHTML = g.phase === 'result' ? HG.resultBanner(g) : '';
  },
};

/* ==========================================================================
   🔍 다른그림찾기 (그림: web/js/spot-scenes.js)
   ========================================================================== */
HostGames.spot = {
  render(g, room, body) {
    const sc = (typeof SpotScenes !== 'undefined' && SpotScenes[g.scene]) || null;
    const A = sc ? sc.render(0) : '';
    const B = sc ? sc.render(1) : '';
    const found = g.found || [];
    const scoreRows = g.players
      .map((p) => ({ p, sc: g.scores[p.id] || 0 }))
      .sort((a, b) => b.sc - a.sc || a.p.slot - b.p.slot);

    const marks = found.map((f, k) => {
      const p = HG.player(g, f.by);
      const tone = p ? toneClass(p.team, p.slot) : 'solo';
      const fresh = k === found.length - 1 && g.sub === 'play';
      return `<div class="spot-mark ${tone}${fresh ? ' fresh' : ''}" style="left:${(f.x / g.W * 100).toFixed(2)}%;top:${(f.y / g.H * 100).toFixed(2)}%"><i>✓</i><span>${esc(f.name)}</span></div>`;
    }).join('');
    const missing = g.phase === 'result'
      ? (g.reveal || []).filter((s) => !s.found).map((s) =>
          `<div class="spot-mark missing" style="left:${(s.x / g.W * 100).toFixed(2)}%;top:${(s.y / g.H * 100).toFixed(2)}%"><i>?</i><span>여기!</span></div>`).join('')
      : '';
    const total = g.allFound ? 1800 : 75000;

    body.innerHTML = `<div class="spot-wrap">
      <div class="spot-head">
        <div class="spot-title">🖼️ ${esc(g.title)}</div>
        <div class="spot-progress"><b>${g.foundCount}</b> / ${g.total} 곳 발견</div>
        <div class="bar spot-bar"><div class="bar-fill ${g.allFound ? 'green' : 'amber'}" data-deadline="${g.deadline}" data-total="${total}"></div></div>
      </div>
      <div class="spot-pair">
        <div class="spot-pic">${A}<div class="spot-marks">${marks}</div></div>
        <div class="spot-pic">${B}<div class="spot-marks">${marks}${missing}</div></div>
      </div>
      <div class="spot-foot">
        ${g.allFound && g.phase === 'playing' ? '<div class="spot-done-note">🎉 모두 찾았어요!</div>' : ''}
        <div class="chips center">${scoreRows.map((r) => `<span class="chip ${toneClass(r.p.team, r.p.slot)}${r.sc ? '' : ' off'}">${esc(r.p.name)} <b>${r.sc}곳</b></span>`).join('')}</div>
      </div>
      ${g.phase === 'result' ? HG.resultBanner(g) : ''}
    </div>`;
  },
};

/* ==========================================================================
   🔗 끝말잇기 — AI 첫 단어 → 돌아가며 45초 안에 끝 글자로 잇기
   ========================================================================== */
HostGames.wordchain = {
  render(g, room, body) {
    const chain = g.chain || [];
    const alive = new Set(g.alive || []);
    const elim = {};
    (g.eliminated || []).forEach((e) => { elim[e.pid] = e; });
    const req = g.required || '';
    const playing = g.phase === 'playing';
    const tp = playing ? HG.player(g, g.turn) : null;

    const chainHtml = chain.map((c, i) => {
      const word = String(c.word || '');
      const head = word.slice(0, -1);
      const tail = word.slice(-1);
      const fresh = i === chain.length - 1;
      if (c.ai) {
        return `<div class="wc-line ai">
          <span class="wc-who ai">🤖 AI 출제</span>
          <span class="wc-word">${esc(head)}<i>${esc(tail)}</i></span>
        </div>`;
      }
      return `<div class="wc-line${fresh ? ' fresh' : ''}">
        <span class="wc-who chip ${toneClass(c.team, c.slot || 0)}">${esc(c.name)}</span>
        <span class="wc-word">${esc(head)}<i>${esc(tail)}</i></span>
        ${fresh ? '<span class="wc-fresh">방금!</span>' : ''}
      </div>`;
    }).join('');

    const rows = (g.order || g.players.map((p) => p.id)).map((pid, i) => {
      const p = HG.player(g, pid);
      if (!p) return '';
      const isTurn = playing && pid === g.turn;
      const out = elim[pid];
      const isWin = g.phase === 'result' && g.winner === pid;
      let st = '생존';
      let cls = '';
      if (isWin) { st = '🏆 우승!'; cls = ' win'; }
      else if (out) {
        st = out.reason === 'timeout' ? '⏰ 시간 초과' : out.reason === 'left' ? '🚪 나감' : '📴 연결 끊김';
        cls = ' out';
      } else if (isTurn) { st = '✏️ 입력 중!'; cls = ' turn'; }
      return `<div class="wc-prow${cls}">
        <span class="dot ${toneClass(p.team, p.slot)}">${i + 1}</span>
        <span class="chip ${toneClass(p.team, p.slot)}">${esc(p.name)}</span>
        <span class="wc-pst">${st}</span>
      </div>`;
    }).join('');

    let top;
    if (playing) {
      const tone = tp ? toneClass(tp.team, tp.slot) : 'solo';
      top = `<div class="wc-top">
          <div class="wc-count">🔗 연결한 단어 <b>${Math.max(0, chain.length - 1)}</b>개
            <span class="dim">· 생존 ${alive.size} / ${g.n}명</span></div>
          <div class="wc-timer"><span class="dim">남은 시간</span>
            <span class="timer-num" data-deadline="${g.deadline}" data-dec="1"></span><span class="dim">초</span></div>
        </div>
        <div class="bar big wc-bar"><div class="bar-fill amber" data-deadline="${g.deadline}" data-total="${g.turnMs}"></div></div>
        <div class="wc-turnbox">
          <div class="wc-turn-who">
            <div class="wc-turn-label">지금 차례</div>
            <span class="chip ${tone} wc-turn-chip">${esc(tp ? tp.name : '?')}</span>
            <span class="wc-turn-hint">45초 안에 채팅 또는 🎤 음성으로!</span>
          </div>
          <div class="wc-req">
            <div class="wc-req-label">이 글자로 시작하는 단어</div>
            <div class="wc-req-char">${esc(req)}</div>
          </div>
        </div>`;
    } else {
      top = `<div class="wc-top">
          <div class="wc-count">🔗 연결한 단어 <b>${Math.max(0, chain.length - 1)}</b>개
            <span class="dim">· 생존 ${alive.size} / ${g.n}명</span></div>
        </div>
        ${HG.resultBanner(g)}`;
    }

    body.innerHTML = `<div class="wc-wrap">
      ${top}
      <div class="wc-layout">
        <div class="wc-main card">
          <div class="wc-feed-head">
            <span class="side-title">💬 단어 릴레이</span>
            ${playing ? `<span class="wc-feed-req">다음 글자 <b>${esc(req)}</b></span>` : ''}
          </div>
          <div class="wc-chain" id="wcChain">${chainHtml}</div>
        </div>
        <aside class="wc-side card">
          <div class="side-title">🙋 참가자 <span class="dim">(${alive.size}명 생존)</span></div>
          <div class="wc-players">${rows}</div>
          <div class="wc-rules">
            <div class="side-title">📖 규칙</div>
            <p class="dim small">순서대로 돌아가며 <b>45초</b> 안에 앞 단어의 <b>끝 글자</b>로 시작하는 한글 단어를 채팅이나 음성으로 입력!<br>이미 나온 단어·틀린 글자는 다시 입력할 수 있고, 시간 안에 못 잇으면 탈락 😵<br>마지막까지 남은 한 명이 우승 🏆 (팀전은 우승자가 속한 팀 승리!)</p>
          </div>
        </aside>
      </div>
    </div>`;

    const chainEl = document.getElementById('wcChain');
    if (chainEl) chainEl.scrollTop = chainEl.scrollHeight;
  },
};
