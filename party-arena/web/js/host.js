/* ==========================================================================
   파티 아레나 · 호스트(큰 화면) 메인 로직
   - 방 만들기 / QR·코드 표시 / 점수판 / 게임 선택 / 게임 화면 전환
   ========================================================================== */
'use strict';

const Host = {
  code: null,        // 현재 방 코드 (URL ?room= 또는 서버가 발급)
  mirror: false,     // 관전 전용 화면 여부 (?mirror=1)
  joinBase: '',      // 서버가 알려 준 LAN 접속 주소
  games: [],         // 게임 카탈로그 (서버 제공)
  room: null,        // 최신 방 스냅샷
  game: null,        // 최신 게임 상태 (없으면 로비)
  send: null,
  pendingGame: null,
  practicePick: false,
  tickFn: null,
  activeUid: null,
  activePhase: null,
  _joinUrl: '',
};

const TEAM_COLORS = ['#4f8cff', '#ff5d73'];

/* --------------------------------------------------------------------------
   부팅 / 연결
   -------------------------------------------------------------------------- */
function showBootError(msg, withBtn = true) {
  $('#boot').classList.remove('hidden');
  $('#app').classList.add('hidden');
  $('#bootEmoji').textContent = '📡';
  $('#bootMsg').textContent = msg;
  $('#bootBtn').classList.toggle('hidden', !withBtn);
}

function hideBoot() {
  $('#boot').classList.add('hidden');
  $('#app').classList.remove('hidden');
}

function setStatus(st) {
  const el = $('#statusDot');
  const txt = $('#statusTxt');
  if (!el) return;
  el.classList.toggle('on', st === 'online');
  el.classList.toggle('off', st === 'offline');
  txt.textContent = st === 'online' ? '연결됨' : st === 'offline' ? '연결 끊김 · 재연결 중' : '연결 중…';
}

(function init() {
  const params = new URLSearchParams(location.search);
  const room = (params.get('room') || '').trim();
  if (room) Host.code = room;
  Host.mirror = params.get('mirror') === '1' && !!room;
  document.body.classList.toggle('mirror', Host.mirror);

  $('#btnSound').textContent = Sfx.on ? '🔊 소리' : '🔇 소리';
  bindEvents();
  requestAnimationFrame(frame);
})();

const sock = openSocket(
  (send) => {
    Host.send = send;
    send({ t: 'host', room: Host.code || undefined, mirror: Host.mirror });
  },
  onMessage,
  setStatus,
);

function onMessage(m) {
  switch (m.t) {
    case 'welcome': {
      Host.code = m.room;
      Host.joinBase = m.joinBase || '';
      Host.games = m.games || [];
      Host.mirror = !!m.mirror;
      Host.activeUid = null;
      Host.activePhase = null;
      document.body.classList.toggle('mirror', Host.mirror);
      hideBoot();
      $('#mirrorBadge').classList.toggle('hidden', !Host.mirror);
      if (!Host.mirror) {
        try { history.replaceState(null, '', '/?room=' + encodeURIComponent(Host.code)); } catch (e) { /* ignore */ }
      }
      renderCatalog();
      updateJoinInfo();
      break;
    }
    case 'sync': {
      Clock.sync(m.now);
      Host.room = m.room;
      Host.game = m.game;
      onSync();
      break;
    }
    case 'host_err': {
      if (Host.mirror) {
        showBootError('방을 찾을 수 없어요. 호스트 화면이 켜져 있는지, 주소가 맞는지 확인해 주세요.');
      } else {
        // 서버가 재시작되어 기존 방이 사라진 경우 → 새 방을 만든다
        Host.code = null;
        sock.send({ t: 'host' });
      }
      break;
    }
    case 'toast': {
      toast(m.msg || '', true);
      Sfx.play('bad');
      break;
    }
  }
}

function onSync() {
  const g = Host.game;
  if (!Host.room) return;
  updateJoinInfo();
  if (g) {
    if (g.uid !== Host.activeUid) {
      Host.activeUid = g.uid;
      Host.activePhase = g.phase;
      Sfx.play('reveal');
      $('#gvBody').scrollTop = 0;
    } else if (g.phase !== Host.activePhase) {
      Host.activePhase = g.phase;
      Sfx.play(g.result && g.result.draw ? 'ok' : 'great');
    }
    showGame();
    renderGame(g, Host.room);
  } else {
    Host.activeUid = null;
    Host.activePhase = null;
    Host.tickFn = null;
    showLobby();
    renderLobby(Host.room);
  }
}

function showGame() {
  $('#lobbyView').classList.add('hidden');
  $('#gameView').classList.remove('hidden');
}
function showLobby() {
  $('#gameView').classList.add('hidden');
  $('#lobbyView').classList.remove('hidden');
}

/* --------------------------------------------------------------------------
   주소 도우미
   -------------------------------------------------------------------------- */
function joinBaseUrl() {
  const local = ['localhost', '127.0.0.1', '[::1]', ''].includes(location.hostname);
  if (local && Host.joinBase) return Host.joinBase;
  return location.origin;
}
function joinUrlFor(code) { return `${joinBaseUrl()}/join?code=${encodeURIComponent(code)}`; }
function mirrorUrlFor(code) { return `${location.origin}/?room=${encodeURIComponent(code)}&mirror=1`; }
function onlineCount() {
  return Host.room ? Host.room.players.filter((p) => p.online).length : 0;
}

function updateJoinInfo() {
  const r = Host.room;
  if (!r) return;
  const joinUrl = joinUrlFor(r.code);
  if (Host._joinUrl !== joinUrl) {
    Host._joinUrl = joinUrl;
    const src = '/api/qr?data=' + encodeURIComponent(joinUrl);
    $('#qrImg').src = src;
    $('#qrBigImg').src = src;
    $('#joinUrlTxt').textContent = joinUrl.replace(/^https?:\/\//, '');
  }
  $('#codeBig').textContent = r.code;
  $('#qrModalCode').textContent = r.code;
  $('#qrModalUrl').textContent = joinUrl;
  $('#mirrorUrl').value = mirrorUrlFor(r.code);
  $('#mirrorCnt').textContent = r.hosts > 1 ? `· ${r.hosts - 1}대 연결됨` : '';
}

/* --------------------------------------------------------------------------
   로비 렌더링
   -------------------------------------------------------------------------- */
function renderCatalog() {
  const grid = $('#gameGrid');
  grid.innerHTML = Host.games.map((g) => `
    <button class="game-card" data-gid="${esc(g.id)}">
      <div class="game-emoji">${esc(g.emoji)}</div>
      <b>${esc(g.name)}</b>
      <span class="game-desc">${esc(g.desc)}</span>
      <div class="game-tag">${esc(g.tag)}</div>
    </button>`).join('') || '<p class="dim">등록된 게임이 없어요.</p>';
}

function renderLobby(r) {
  updateJoinInfo();

  // 팀전 / 개인전 토글
  $$('#modeBtns button').forEach((b) => b.classList.toggle('on', b.dataset.mode === r.mode));
  $('#teamModeNote').textContent = r.mode === 'team'
    ? `${r.teamNames[0]} vs ${r.teamNames[1]} · 승리가 팀 점수로 쌓여요`
    : '팀을 정하면 팀 대항전으로 바꿀 수 있어요';

  // 접속자 칩
  const ps = r.players.slice().sort((a, b) => (b.online - a.online) || 0);
  $('#playerChips').innerHTML = ps.length
    ? ps.map((p, i) => `<span class="chip ${r.mode === 'team' ? toneClass(p.team, i) : toneClass(null, i)} ${p.online ? '' : 'off'}" title="${p.online ? '' : '오프라인'}">${esc(p.name)}${p.online ? '' : ' 💤'}</span>`).join('')
    : '<span class="dim small center" style="width:100%">아직 아무도 없어요 — QR을 찍어 주세요!</span>';

  // 점수판
  $('#scoreboard').innerHTML = r.mode === 'team' ? teamBoard(r) : soloBoard(r);

  // 경기 기록
  $('#logCount').textContent = r.log.length ? `(${r.log.length}판)` : '';
  $('#logList').innerHTML = r.log.length
    ? r.log.map((x) => `<li>${esc(x.text)}<small>${esc(x.at)}</small></li>`).join('')
    : '<li class="dim" style="list-style:none;margin-left:-20px">아직 경기 기록이 없어요. 첫 게임을 시작해 보세요!</li>';

  // 게임 고르기 안내
  const online = onlineCount();
  $('#onlineNote').textContent = online ? `지금 ${online}명 접속 중 · 게임을 고르면 인원을 정할 수 있어요` : '휴대폰으로 참가한 뒤 게임을 고를 수 있어요';
}

function teamBoard(r) {
  const online = r.players.filter((p) => p.online);
  const card = (t) => {
    const members = online.filter((p) => p.team === t);
    return `<div class="team-card t${t}">
      <div class="team-name" ${Host.mirror ? '' : `data-team-edit="${t}" title="눌러서 팀 이름 바꾸기"`}>${esc(r.teamNames[t])}${Host.mirror ? '' : ' <span class="pen">✎</span>'}</div>
      <div class="team-wins">${r.wins[t]}<small>승</small></div>
      <div class="team-drinks">${r.drinks[t] ? `🍺 벌칙 ${r.drinks[t]}` : '벌칙 없음'}</div>
      <div class="team-members">${members.length
        ? members.map((p) => `<span class="chip t${t}">${esc(p.name)}</span>`).join('')
        : '<span class="dim small">아직 없음</span>'}</div>
    </div>`;
  };
  return `<div class="board">${card(0)}<div class="vs">VS</div>${card(1)}</div>`;
}

function soloBoard(r) {
  const ps = r.players.slice().sort((a, b) => b.pw - a.pw || a.pd - b.pd || (b.online - a.online));
  if (!ps.length) {
    return `<div class="solo-board">
      <div class="solo-head">🙋 개인전 순위 <span class="dim">참가자가 들어오면 여기에 쌓여요</span></div>
    </div>`;
  }
  const medals = ['🥇', '🥈', '🥉'];
  return `<div class="solo-board">
    <div class="solo-head">🙋 개인전 순위 <span class="dim">🏆 우승 · 🍺 벌칙 이 많은 순</span></div>
    <div class="solo-grid">
      ${ps.map((p, i) => {
        const cls = toneClass(null, i);
        return `<div class="solo-row ${p.online ? '' : 'off'}" style="${p.online ? '' : 'opacity:.45'}">
          <span class="rk">${medals[i] || (i + 1)}</span>
          <span class="chip ${cls}">${esc(p.name)}</span>
          <span class="st" style="margin-left:auto">🏆 ${p.pw} · 🍺 ${p.pd}</span>
        </div>`;
      }).join('')}
    </div>
    <p class="dim small" style="margin-top:10px">개인전에서는 게임마다 1등에게 🏆, 꼴찌에게 🍺 벌칙이 쌓여요. (라이어 게임은 팀전에서도 개인 기록!)</p>
  </div>`;
}

/* --------------------------------------------------------------------------
   게임 화면
   -------------------------------------------------------------------------- */
function renderGame(g, r) {
  const mod = HostGames[g.g];
  $('#gvEmoji').textContent = g.emoji || '';
  $('#gvName').textContent = g.name || '';

  const badges = [];
  badges.push(g.teamMode ? '<span class="badge blue">👔 팀전</span>' : '<span class="badge">🙋 개인전</span>');
  if (g.practice) badges.push('<span class="badge amber">🏋️ 연습</span>');
  if (g.totalRounds > 1) badges.push(`<span class="badge">${Math.min(g.round, g.totalRounds)} / ${g.totalRounds} 라운드</span>`);
  $('#gvBadges').innerHTML = badges.join('');
  $('#gvMeta').textContent = g.phase === 'result' ? `${g.n}명 · 결과` : `${g.n}명 참가`;
  $('#gvReplay').classList.toggle('hidden', Host.mirror || g.phase !== 'result');
  $('#gvClose').textContent = g.phase === 'result' ? '✕ 로비로' : '⏹ 그만하기';

  if (!mod) {
    Host.tickFn = null;
    $('#gvBody').innerHTML = '<div class="gv-missing">이 게임의 화면이 아직 없어요 😢</div>';
    return;
  }
  Host.tickFn = mod.tick || null;
  mod.render(g, r, $('#gvBody'), { mirror: Host.mirror, send: (m) => Host.send && Host.send(m) });
}

/* 매 프레임: 게임별 tick + [data-deadline] 진행바/숫자 갱신 */
function frame() {
  const g = Host.game;
  if (g) {
    if (Host.tickFn) { try { Host.tickFn(g); } catch (e) { /* ignore */ } }
    $$('#gvBody [data-deadline]').forEach((el) => {
      const left = Clock.left(Number(el.dataset.deadline));
      const total = Number(el.dataset.total) || 0;
      if (el.classList.contains('bar-fill')) {
        el.style.width = (total ? clamp(left / total * 100, 0, 100) : 0) + '%';
      } else {
        el.textContent = (left / 1000).toFixed(el.dataset.dec === '1' ? 1 : 0);
      }
    });
  }
  requestAnimationFrame(frame);
}

/* --------------------------------------------------------------------------
   모달: 게임 인원 선택
   -------------------------------------------------------------------------- */
function closeModals() {
  $$('.modal').forEach((m) => m.classList.remove('on'));
}

function paintPractice() {
  $$('#mPractice button').forEach((b) => b.classList.toggle('on', (b.dataset.p === '1') === Host.practicePick));
}

function openCountModal(gid) {
  if (Host.mirror || !Host.room) return;
  const g = Host.games.find((x) => x.id === gid);
  if (!g) return;
  Host.pendingGame = g;
  Host.practicePick = false;
  paintPractice();

  const mode = Host.room.mode;
  const counts = (mode === 'solo' ? g.soloCounts : g.counts) || g.counts;
  const online = onlineCount();
  const def = counts.includes(online) ? online : (counts.includes(g.default) ? g.default : counts[0]);

  $('#mTitle').textContent = `${g.emoji} ${g.name}`;
  $('#mModeNote').textContent = mode === 'team'
    ? `👔 팀전 — 두 팀에서 고르게 뽑아 겨뤄요 (${Host.room.teamNames[0]} vs ${Host.room.teamNames[1]})`
    : '🙋 개인전 — 1등은 🏆, 꼴찌는 🍺 벌칙이 쌓여요';
  $('#mOnline').textContent = `· 지금 접속 ${online}명`;

  const box = $('#mCounts');
  box.innerHTML = '';
  for (const n of counts) {
    const b = document.createElement('button');
    const disabled = n > online;
    b.disabled = disabled;
    if (!disabled && n === def) b.className = 'def';
    const sub = n === online ? '지금 접속 인원' : disabled ? '인원 부족' : '';
    b.innerHTML = `${n}명<small>${sub}</small>`;
    b.addEventListener('click', () => {
      if (b.disabled) return;
      closeModals();
      Sfx.play('click');
      Host.send({ t: 'start_game', game: g.id, n, practice: Host.practicePick });
    });
    box.appendChild(b);
  }

  let note = g.desc;
  if (online === 0) note = '먼저 휴대폰으로 참가해 주세요! 왼쪽 QR을 찍으면 바로 들어와요.';
  else if (!counts.includes(online)) note += ' · 접속 인원보다 적게 고르면 팀별로 먼저 접속한 순서로 참가해요.';
  $('#mNote').textContent = note;
  $('#countModal').classList.add('on');
}

/* --------------------------------------------------------------------------
   모달: 팀 이름 / 점수 초기화 / QR 크게 보기
   -------------------------------------------------------------------------- */
function openTeamModal() {
  const r = Host.room;
  if (Host.mirror || !r) return;
  $('#tn0').value = r.teamNames[0];
  $('#tn1').value = r.teamNames[1];
  $('#teamModal').classList.add('on');
  setTimeout(() => { try { $('#tn0').focus(); $('#tn0').select(); } catch (e) { /* ignore */ } }, 60);
}

function openResetModal() {
  const r = Host.room;
  if (Host.mirror || !r) return;
  $('#resetNow').textContent = r.mode === 'team'
    ? `지금: ${r.teamNames[0]} ${r.wins[0]}승 · ${r.teamNames[1]} ${r.wins[1]}승 · 🍺 벌칙 ${r.drinks[0] + r.drinks[1]}개 · 경기 ${r.log.length}판`
    : `지금: 참가자 ${r.players.length}명 · 경기 ${r.log.length}판`;
  $('#resetModal').classList.add('on');
}

function openQrModal() {
  if (!Host.room) return;
  $('#qrBigImg').src = $('#qrImg').src;
  $('#qrModalCode').textContent = Host.room.code;
  $('#qrModalUrl').textContent = joinUrlFor(Host.room.code);
  $('#qrModal').classList.add('on');
}

/* --------------------------------------------------------------------------
   이벤트 연결
   -------------------------------------------------------------------------- */
function flashBtn(btn, text) {
  const orig = btn.dataset.o || (btn.dataset.o = btn.textContent);
  btn.textContent = text;
  clearTimeout(btn._t);
  btn._t = setTimeout(() => { btn.textContent = orig; }, 1500);
}

function bindEvents() {
  // 모달 공통 닫기 (바깥 클릭 / [data-close] / ESC)
  $$('.modal').forEach((m) => {
    m.addEventListener('click', (e) => {
      if (e.target === m || e.target.closest('[data-close]')) closeModals();
    });
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModals(); });

  // 게임 카드 클릭
  $('#gameGrid').addEventListener('click', (e) => {
    const card = e.target.closest('.game-card');
    if (!card || Host.mirror) return;
    if (onlineCount() === 0) {
      toast('먼저 휴대폰으로 참가해 주세요!', true);
      Sfx.play('bad');
      return;
    }
    Sfx.play('click');
    openCountModal(card.dataset.gid);
  });

  // 인원 선택 모달 내부
  $$('#mPractice button').forEach((b) => b.addEventListener('click', () => {
    Host.practicePick = b.dataset.p === '1';
    paintPractice();
    Sfx.play('click');
  }));
  $('#mCancel').addEventListener('click', closeModals);

  // 팀 이름
  $('#btnTeamNames').addEventListener('click', () => { Sfx.play('click'); openTeamModal(); });
  $('#scoreboard').addEventListener('click', (e) => {
    if (e.target.closest('[data-team-edit]')) { Sfx.play('click'); openTeamModal(); }
  });
  const saveTeam = () => {
    const a = $('#tn0').value.trim();
    const b = $('#tn1').value.trim();
    if (!a || !b) { Sfx.play('bad'); toast('팀 이름을 모두 입력해 주세요', true); return; }
    Host.send({ t: 'rename_teams', names: [a, b] });
    closeModals();
    Sfx.play('ok');
  };
  $('#teamSave').addEventListener('click', saveTeam);
  ['tn0', 'tn1'].forEach((id) => $('#' + id).addEventListener('keydown', (e) => { if (e.key === 'Enter') saveTeam(); }));

  // 점수 초기화
  $('#btnReset').addEventListener('click', () => { Sfx.play('click'); openResetModal(); });
  $('#resetGo').addEventListener('click', () => {
    Host.send({ t: 'reset_scores', drinks: $('#rsDrinks').checked, log: $('#rsLog').checked });
    closeModals();
    Sfx.play('ok');
  });

  // 모드 전환
  $$('#modeBtns button').forEach((b) => b.addEventListener('click', () => {
    if (Host.room && b.dataset.mode === Host.room.mode) return;
    Sfx.play('click');
    Host.send({ t: 'set_mode', mode: b.dataset.mode });
  }));

  // QR 크게 보기
  $('#qrBtn').addEventListener('click', () => { Sfx.play('click'); openQrModal(); });

  // 같이 보기 주소
  $('#mirrorUrl').addEventListener('click', (e) => { try { e.target.select(); } catch (err) { /* ignore */ } });
  $('#btnMirrorCopy').addEventListener('click', async () => {
    const ok = await copyText($('#mirrorUrl').value);
    flashBtn($('#btnMirrorCopy'), ok ? '✅ 복사됨!' : '길게 눌러 복사하세요');
    Sfx.play(ok ? 'ok' : 'bad');
  });
  $('#btnMirrorShare').addEventListener('click', async () => {
    const r = await shareLink($('#mirrorUrl').value, '파티 아레나 같이 보기');
    if (r === 'copied') flashBtn($('#btnMirrorShare'), '✅ 복사됨!');
    else if (r === 'fail') flashBtn($('#btnMirrorShare'), '주소를 길게 눌러 복사하세요');
  });

  // 전체화면 / 소리
  $('#btnFull').addEventListener('click', () => { Sfx.play('click'); toggleFullscreen(); });
  $('#btnSound').addEventListener('click', () => {
    const on = Sfx.toggle();
    $('#btnSound').textContent = on ? '🔊 소리' : '🔇 소리';
  });

  // 게임 화면 상단 버튼
  $('#gvReplay').addEventListener('click', () => {
    const g = Host.game;
    if (!g || Host.mirror) return;
    Sfx.play('click');
    Host.send({ t: 'start_game', game: g.g, n: g.n, practice: g.practice });
  });
  $('#gvClose').addEventListener('click', () => {
    if (Host.mirror) return;
    Sfx.play('click');
    Host.send({ t: 'close_game' });
  });

  // 게임별 호스트 액션 버튼 (예: 라이어 '투표 시작')
  $('#gvBody').addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el || Host.mirror || el.disabled || !Host.game) return;
    Sfx.play('click');
    Host.send({ t: 'action', a: el.dataset.act, ...(el.dataset.v ? { v: el.dataset.v } : {}) });
  });

  // 모바일에서 화면 꺼짐 방지 시도 (지원 브라우저만)
  try {
    if ('wakeLock' in navigator) {
      const lock = () => navigator.wakeLock.request('screen').catch(() => {});
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') lock(); });
      lock();
    }
  } catch (e) { /* ignore */ }
}
