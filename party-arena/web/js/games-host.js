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
