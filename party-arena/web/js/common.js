/* ==========================================================================
   파티 아레나 · 공용 유틸 (호스트 화면 + 휴대폰 컨트롤러가 함께 사용)
   ========================================================================== */
'use strict';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/** HTML 이스케이프 (이름 등 사용자 입력을 innerHTML 에 넣을 때 필수) */
function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** 팀(0/1) 또는 개인전(None)에 맞는 CSS 클래스 */
function toneClass(team, slot = 0) {
  if (team === 0) return 't0';
  if (team === 1) return 't1';
  return 'solo' + (slot % 6 === 0 ? '' : ' c' + (slot % 6));
}

/* --------------------------------------------------------------------------
   서버 시계 오프셋 — 카운트다운을 휴대폰/호스트 모두 서버 기준으로 맞춘다
   -------------------------------------------------------------------------- */
const Clock = {
  offset: 0,
  synced: false,
  sync(serverNow) {
    const o = serverNow - Date.now();
    this.offset = this.synced ? this.offset * 0.6 + o * 0.4 : o;
    this.synced = true;
  },
  now() { return Date.now() + this.offset; },
  left(deadline) { return Math.max(0, (deadline || 0) - this.now()); },
};

/* --------------------------------------------------------------------------
   효과음 — WebAudio 로 합성 (외부 음원 파일 없음)
   -------------------------------------------------------------------------- */
const Sfx = {
  on: localStorage.getItem('pa-sound') !== 'off',
  ctx: null,
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) { try { this.ctx = new AC(); } catch (e) { this.ctx = null; } }
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  },
  tone(freq, dur = 0.08, type = 'sine', gain = 0.05, delay = 0) {
    if (!this.on) return;
    const ctx = this.ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  },
  play(name) {
    if (!this.on) return;
    switch (name) {
      case 'join': this.tone(660, 0.08); this.tone(990, 0.1, 'sine', 0.05, 0.08); break;
      case 'click': this.tone(520, 0.05, 'triangle', 0.045); break;
      case 'ok': this.tone(660, 0.09); this.tone(880, 0.12, 'sine', 0.05, 0.09); break;
      case 'great': [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.14, 'triangle', 0.055, i * 0.1)); break;
      case 'bad': this.tone(220, 0.16, 'sawtooth', 0.045); this.tone(160, 0.22, 'sawtooth', 0.045, 0.12); break;
      case 'pop': this.tone(700, 0.05, 'triangle', 0.055); this.tone(1000, 0.05, 'triangle', 0.045, 0.04); break;
      case 'gold': this.tone(880, 0.06, 'triangle', 0.06); this.tone(1320, 0.09, 'triangle', 0.06, 0.06); this.tone(1760, 0.12, 'triangle', 0.055, 0.14); break;
      case 'miss': this.tone(180, 0.09, 'square', 0.035); break;
      case 'reveal': this.tone(392, 0.12, 'triangle', 0.055); this.tone(523, 0.18, 'triangle', 0.055, 0.1); break;
      case 'tick': this.tone(880, 0.03, 'square', 0.02); break;
      case 'warn': this.tone(440, 0.08, 'square', 0.035); break;
    }
  },
  toggle() {
    this.on = !this.on;
    try { localStorage.setItem('pa-sound', this.on ? 'on' : 'off'); } catch (e) { /* ignore */ }
    if (this.on) { this.ensure(); this.play('ok'); }
    return this.on;
  },
};
// 브라우저 자동재생 정책: 첫 터치에서 오디오를 깨워 둔다
window.addEventListener('pointerdown', () => { Sfx.ensure(); }, { passive: true });

/* --------------------------------------------------------------------------
   토스트 알림
   -------------------------------------------------------------------------- */
function toast(msg, bad = false, ms = 2600) {
  const host = document.getElementById('toasts');
  if (!host) return;
  const el = document.createElement('div');
  el.className = 'toast' + (bad ? ' bad' : '');
  el.textContent = msg;
  host.appendChild(el);
  while (host.children.length > 3) host.firstChild.remove();
  setTimeout(() => { el.style.transition = 'opacity .25s'; el.style.opacity = '0'; setTimeout(() => el.remove(), 260); }, ms);
}

/* --------------------------------------------------------------------------
   자동 재연결 WebSocket
   onOpen(send) 은 연결될 때마다 호출 → 여기서 인사(hello) 메시지를 보낸다.
   -------------------------------------------------------------------------- */
function openSocket(onOpen, onMessage, statusCb) {
  let ws = null;
  let tries = 0;
  let timer = null;
  let closedByUser = false;

  function send(obj) {
    if (ws && ws.readyState === 1) {
      try { ws.send(JSON.stringify(obj)); return true; } catch (e) { return false; }
    }
    return false;
  }

  function connect() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    if (statusCb) statusCb('connecting');
    try { ws = new WebSocket(`${proto}://${location.host}/ws`); } catch (e) { schedule(); return; }
    ws.onopen = () => {
      tries = 0;
      if (statusCb) statusCb('online');
      onOpen(send);
    };
    ws.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      onMessage(msg);
    };
    ws.onclose = () => {
      if (closedByUser) return;
      if (statusCb) statusCb('offline');
      schedule();
    };
    ws.onerror = () => { try { ws.close(); } catch (e) { /* ignore */ } };
  }

  function schedule() {
    tries += 1;
    clearTimeout(timer);
    timer = setTimeout(connect, Math.min(2500, 400 + tries * 300));
  }

  connect();
  return {
    send,
    close() { closedByUser = true; clearTimeout(timer); try { ws && ws.close(); } catch (e) { /* ignore */ } },
  };
}

/** 전체 화면 토글 (지원 안 되면 무시) */
function toggleFullscreen() {
  const d = document;
  if (d.fullscreenElement || d.webkitFullscreenElement) {
    (d.exitFullscreen || d.webkitExitFullscreen || (() => {})).call(d);
  } else {
    const el = d.documentElement;
    (el.requestFullscreen || el.webkitRequestFullscreen || (() => {})).call(el);
  }
}

/** 링크 공유 (Web Share API → 실패 시 클립보드 복사) */
async function shareLink(url, title) {
  try {
    if (navigator.share) { await navigator.share({ title, url }); return 'shared'; }
  } catch (e) {
    if (e && e.name === 'AbortError') return 'cancel';
  }
  try {
    await navigator.clipboard.writeText(url);
    return 'copied';
  } catch (e) { return 'fail'; }
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* fallthrough */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch (e) { return false; }
}

/** 서버가 준 게임 상태 공통: 참가자 이름 찾기 */
function findPlayer(list, pid) {
  return (list || []).find((p) => p.id === pid) || null;
}
