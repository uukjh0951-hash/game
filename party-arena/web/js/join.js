/* ==========================================================================
   파티 아레나 · 휴대폰 컨트롤러 메인 로직
   - 입장(코드+이름) → 대기(팀 선택) → 게임 컨트롤러
   - sessionStorage 에 pid 를 저장해 새로고침·재접속 시 같은 자리로 돌아온다
   ========================================================================== */
'use strict';

const Ctl = {
  code: null,         // 방 코드
  pid: null,          // 내 참가자 id
  name: '',           // 내 이름
  joined: false,      // joined 메시지를 받았는지
  connState: 'connecting',
  room: null,         // 최신 방 스냅샷
  game: null,         // 최신 게임 상태 (없으면 대기 화면)
  send: () => false,
  pendingJoin: null,  // {code, name, pid} — 연결되면 다시 보낼 입장 요청
  view: 'entry',
  activeUid: null,
  activeGid: null,
  tickFn: null,
  _joinTimer: null,
};

const sock = openSocket(
  (send) => {
    Ctl.send = send;
    // 재접속: 저장된 자리(pid)로 다시 입장
    if (Ctl.pendingJoin) {
      send({
        t: 'join', code: Ctl.pendingJoin.code,
        name: Ctl.pendingJoin.name, pid: Ctl.pendingJoin.pid,
      });
    }
  },
  onMessage,
  onConn,
);

/* --------------------------------------------------------------------------
   부팅: URL 코드 / 이전 이름 / 저장된 자리 불러오기
   -------------------------------------------------------------------------- */
(function boot() {
  const params = new URLSearchParams(location.search);
  const urlCode = (params.get('code') || params.get('room') || '').replace(/\D/g, '').slice(0, 4);
  const lastName = localStorage.getItem('pa-last-name') || '';
  if (lastName) $('#inName').value = lastName;

  if (urlCode) {
    $('#inCode').value = urlCode;
    const pid = sessionStorage.getItem('pa-pid-' + urlCode);
    if (pid && lastName) {
      // 새로고침으로 보임: 저장된 자리로 자동 재입장
      Ctl.pendingJoin = { code: urlCode, name: lastName, pid };
      attemptJoin();
    } else if (!lastName) {
      setTimeout(() => { try { $('#inName').focus(); } catch (e) { /* ignore */ } }, 200);
    }
  }

  bindEvents();
  requestAnimationFrame(frame);
})();

/* --------------------------------------------------------------------------
   연결 상태
   -------------------------------------------------------------------------- */
function onConn(state) {
  Ctl.connState = state;
  const banner = $('#connBanner');
  if (state === 'online') banner.classList.add('hidden');
  else if (Ctl.joined) banner.classList.remove('hidden');
}

/* --------------------------------------------------------------------------
   입장
   -------------------------------------------------------------------------- */
function setJoinBusy(busy, label) {
  const btn = $('#btnJoin');
  btn.disabled = busy;
  btn.textContent = busy ? (label || '들어가는 중…') : '참가하기 🚀';
  if (!busy) { clearTimeout(Ctl._joinTimer); Ctl._joinTimer = null; }
}

function attemptJoin() {
  const pj = Ctl.pendingJoin;
  if (!pj) return;
  const err = $('#entryErr');
  err.textContent = '';
  setJoinBusy(true, Ctl.connState === 'online' ? '들어가는 중…' : '연결 중…');
  const ok = Ctl.send({ t: 'join', code: pj.code, name: pj.name, pid: pj.pid });
  if (!ok) {
    // 아직 소켓이 안 열렸다 → 열리면 onOpen 에서 다시 보낸다. 너무 오래 걸리면 안내.
    clearTimeout(Ctl._joinTimer);
    Ctl._joinTimer = setTimeout(() => {
      if (Ctl.joined || Ctl.pendingJoin !== pj) return;
      if (Ctl.connState !== 'online' && Ctl.view === 'entry') {
        setJoinBusy(false);
        err.textContent = '서버에 연결할 수 없어요. 와이파이/인터넷 연결을 확인해 주세요.';
      }
    }, 7000);
  }
}

function submitJoin() {
  if ($('#btnJoin').disabled) return;
  const code = $('#inCode').value.replace(/\D/g, '');
  const name = $('#inName').value.trim().replace(/\s+/g, ' ').slice(0, 10);
  const err = $('#entryErr');
  if (code.length !== 4) {
    err.textContent = '큰 화면에 있는 4자리 방 코드를 입력해 주세요.';
    Sfx.play('bad');
    try { $('#inCode').focus(); } catch (e) { /* ignore */ }
    return;
  }
  if (!name) {
    err.textContent = '내 이름(닉네임)을 입력해 주세요.';
    Sfx.play('bad');
    try { $('#inName').focus(); } catch (e) { /* ignore */ }
    return;
  }
  err.textContent = '';
  let savedPid;
  try { savedPid = sessionStorage.getItem('pa-pid-' + code) || undefined; } catch (e) { savedPid = undefined; }
  Ctl.pendingJoin = { code, name, pid: savedPid };
  Sfx.play('click');
  attemptJoin();
}

/* --------------------------------------------------------------------------
   세션 정리 / 화면 전환
   -------------------------------------------------------------------------- */
function resetActiveModule() {
  if (Ctl.activeGid) {
    const mod = CtlGames[Ctl.activeGid];
    if (mod && mod.reset) { try { mod.reset(); } catch (e) { /* ignore */ } }
  }
  Ctl.activeUid = null;
  Ctl.activeGid = null;
  Ctl.tickFn = null;
}

function resetSession() {
  const code = Ctl.code || (Ctl.pendingJoin && Ctl.pendingJoin.code);
  if (code) { try { sessionStorage.removeItem('pa-pid-' + code); } catch (e) { /* ignore */ } }
  resetActiveModule();
  Ctl.joined = false;
  Ctl.pid = null;
  Ctl.code = null;
  Ctl.room = null;
  Ctl.game = null;
  Ctl.pendingJoin = null;
  $('#connBanner').classList.add('hidden');
}

function setView(v) {
  if (Ctl.view !== v) {
    Ctl.view = v;
    $('#viewEntry').classList.toggle('hidden', v !== 'entry');
    $('#viewWait').classList.toggle('hidden', v !== 'wait');
    $('#viewGame').classList.toggle('hidden', v !== 'game');
    try { window.scrollTo(0, 0); } catch (e) { /* ignore */ }
  }
}

function showEntry() {
  setView('entry');
  setJoinBusy(false);
}

function showWait() {
  setView('wait');
  if (Ctl.room) paintWait(Ctl.room);
}

/* --------------------------------------------------------------------------
   서버 메시지
   -------------------------------------------------------------------------- */
function onMessage(m) {
  switch (m.t) {
    case 'joined': {
      const wasJoined = Ctl.joined;
      Ctl.pid = m.pid;
      Ctl.code = m.code;
      Ctl.name = m.name || (Ctl.pendingJoin && Ctl.pendingJoin.name) || '';
      Ctl.joined = true;
      Ctl.pendingJoin = { code: Ctl.code, name: Ctl.name, pid: Ctl.pid };
      try {
        sessionStorage.setItem('pa-pid-' + Ctl.code, Ctl.pid);
        localStorage.setItem('pa-last-code', Ctl.code);
        localStorage.setItem('pa-last-name', Ctl.name);
      } catch (e) { /* ignore */ }
      setJoinBusy(false);
      $('#entryErr').textContent = '';
      try { history.replaceState(null, '', '/join?code=' + encodeURIComponent(Ctl.code)); } catch (e) { /* ignore */ }
      Sfx.play('join');
      if (!(wasJoined && Ctl.view === 'game' && Ctl.game)) showWait();
      break;
    }
    case 'join_err': {
      const msg = m.msg || '입장할 수 없어요.';
      const wasJoined = Ctl.joined;
      Ctl.pendingJoin = null;
      setJoinBusy(false);
      if (wasJoined) {
        // 재접속 중 방이 사라진 경우 등
        resetSession();
        showEntry();
        toast(msg, true);
        if (m.code === 'no_room') $('#entryErr').textContent = msg;
      } else {
        $('#entryErr').textContent = msg;
        Sfx.play('bad');
        const code = ($('#inCode').value || '').replace(/\D/g, '');
        if (m.code === 'no_room' && code) {
          try { sessionStorage.removeItem('pa-pid-' + code); } catch (e) { /* ignore */ }
        }
      }
      break;
    }
    case 'sync': {
      Clock.sync(m.now);
      Ctl.room = m.room;
      Ctl.game = m.game;
      if (!Ctl.joined) return;
      onSync();
      break;
    }
    case 'toast': {
      toast(m.msg || '', true);
      Sfx.play('bad');
      break;
    }
    case 'left': {
      resetSession();
      showEntry();
      toast('방에서 나왔어요');
      break;
    }
    case 'mole':
    case 'mole_gone':
    case 'mole_hit': {
      const mod = CtlGames.mole;
      if (mod && mod.onMsg) mod.onMsg(m);
      break;
    }
  }
}

function onSync() {
  const g = Ctl.game;
  const body = $('#ctlBody');

  if (!g) {
    resetActiveModule();
    showWait();
    return;
  }

  const mod = CtlGames[g.g];
  const isNew = g.uid !== Ctl.activeUid || g.g !== Ctl.activeGid;
  if (isNew) {
    resetActiveModule();
    Ctl.activeUid = g.uid;
    Ctl.activeGid = g.g;
    Ctl.tickFn = mod && mod.tick ? mod.tick : null;
    setView('game');
    body.scrollTop = 0;
    Sfx.play('reveal');
  } else if (Ctl.view !== 'game') {
    setView('game');
  } else {
    Ctl.tickFn = mod && mod.tick ? mod.tick : null;
  }

  $('#ctlEmoji').textContent = g.emoji || '🎮';
  $('#ctlName').textContent = g.name || '';
  paintBadges(g);

  if (!mod) {
    body.innerHTML = '<div class="spectator"><div class="big-emoji">😢</div><h2>준비 중인 게임이에요</h2><p class="dim">큰 화면을 봐 주세요!</p></div>';
    return;
  }
  try {
    mod.render(g, body);
  } catch (e) {
    console.error(e);
  }
}

/* --------------------------------------------------------------------------
   그리기
   -------------------------------------------------------------------------- */
function paintBadges(g) {
  const b = [];
  b.push(g.teamMode ? '<span class="badge blue">👔 팀전</span>' : '<span class="badge">🙋 개인전</span>');
  if (g.practice) b.push('<span class="badge amber">🏋️ 연습</span>');
  if (g.totalRounds > 1) b.push(`<span class="badge">${Math.min(g.round, g.totalRounds)}/${g.totalRounds} 라운드</span>`);
  if (g.v === 'spectator') b.push('<span class="badge">👀 관전</span>');
  $('#ctlBadges').innerHTML = b.join('');
}

function paintWait(r) {
  const ps = r.players || [];
  const me = ps.find((p) => p.id === Ctl.pid) || null;
  $('#waitName').textContent = (me ? me.name : Ctl.name) || '플레이어';
  $('#waitCode').textContent = r.code;

  const teamMode = r.mode === 'team';
  $('#teamPick').classList.toggle('hidden', !teamMode);
  $('#soloNote').classList.toggle('hidden', teamMode);
  if (teamMode) {
    $('#tn0').textContent = r.teamNames[0];
    $('#tn1').textContent = r.teamNames[1];
    $$('#teamSeg button').forEach((b) => {
      const t = Number(b.dataset.team);
      b.classList.toggle('on', !!me && me.team === t);
    });
  }
  const online = ps.filter((p) => p.online).length;
  const teamNote = teamMode && me && me.team !== null && me.team !== undefined ? ` · 내 팀: ${r.teamNames[me.team] || ''}` : '';
  $('#waitCount').textContent = `지금 ${online}명 접속 중${teamNote}`;
}

/* --------------------------------------------------------------------------
   매 프레임: 게임 tick + [data-deadline] 진행바 갱신
   -------------------------------------------------------------------------- */
function frame() {
  const g = Ctl.game;
  if (g && Ctl.joined) {
    if (Ctl.tickFn) { try { Ctl.tickFn(g); } catch (e) { /* ignore */ } }
    $$('#ctlBody [data-deadline]').forEach((el) => {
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
   이벤트
   -------------------------------------------------------------------------- */
function bindEvents() {
  const codeInp = $('#inCode');
  const nameInp = $('#inName');

  codeInp.addEventListener('input', () => {
    const v = codeInp.value.replace(/\D/g, '').slice(0, 4);
    if (codeInp.value !== v) codeInp.value = v;
    $('#entryErr').textContent = '';
    if (v.length === 4 && !nameInp.value.trim()) {
      try { nameInp.focus(); } catch (e) { /* ignore */ }
    }
  });
  nameInp.addEventListener('input', () => { $('#entryErr').textContent = ''; });
  [codeInp, nameInp].forEach((el) => el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); submitJoin(); }
  }));
  $('#btnJoin').addEventListener('click', submitJoin);

  // 팀 선택
  $$('#teamSeg button').forEach((b) => b.addEventListener('click', () => {
    const r = Ctl.room;
    if (!r || r.mode !== 'team' || !Ctl.joined) return;
    const me = (r.players || []).find((p) => p.id === Ctl.pid);
    if (!me) return;
    const t = Number(b.dataset.team);
    if (me.team === t) { Sfx.play('click'); return; }
    Ctl.send({ t: 'set_team', team: t });
    Sfx.play('pop');
    try { navigator.vibrate?.(15); } catch (e) { /* ignore */ }
    me.team = t;
    paintWait(r);
  }));

  // 나가기
  $('#btnLeave').addEventListener('click', () => {
    if (!confirm('방에서 나갈까요? 이번 판 기록이 사라질 수 있어요.')) return;
    if (!Ctl.send({ t: 'leave' })) {
      toast('연결이 끊겨 있어요. 잠시 후 다시 시도해 주세요.', true);
    }
  });

  // 탭으로 돌아오면 화면 갱신 (백그라운드에서 rAF 가 멈췄다가 재개돼도 안전)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Ctl.joined && Ctl.game) onSync();
  });
}
