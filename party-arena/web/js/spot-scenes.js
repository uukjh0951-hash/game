/* ==========================================================================
   파티 아레나 · 다른그림찾기 장면 (호스트 + 휴대폰 공용, 순수 SVG)
   - 각 장면: render(side) → side=0(왼쪽 그림 A) / side=1(오른쪽 그림 B)
   - viewBox 는 1000 x 700 고정. 서버(party/games/spotdiff.py)의 SCENES 좌표와 일치해야 한다.
   - 두 그림의 다른 곳 7군데(장면마다)가 side 에 따라 달라진다.
   ========================================================================== */
'use strict';

const SpotScenes = (() => {
  const wrap = (inner) =>
    `<svg viewBox="0 0 1000 700" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">${inner}</svg>`;

  const r1 = (n) => Math.round(n * 10) / 10;

  /** 고정 별밭 (난수 시드 → 양쪽 그림 동일) */
  function starField(seed, n, maxY = 700) {
    let s = seed >>> 0;
    const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    let out = '';
    for (let i = 0; i < n; i++) {
      const x = r1(rnd() * 1000), y = r1(rnd() * maxY);
      const rr = r1(0.8 + rnd() * 1.9), o = (0.3 + rnd() * 0.65).toFixed(2);
      out += `<circle cx="${x}" cy="${y}" r="${rr}" fill="#ffffff" opacity="${o}"/>`;
    }
    return out;
  }

  function cloud(cx, cy, k = 1) {
    const c = (dx, dy, r) => `<circle cx="${r1(cx + dx * k)}" cy="${r1(cy + dy * k)}" r="${r1(r * k)}"/>`;
    return `<g fill="#ffffff" opacity=".95">${c(-22, 4, 18)}${c(0, -8, 25)}${c(26, 2, 20)}${c(4, 8, 20)}<rect x="${r1(cx - 40 * k)}" y="${r1(cy + 2 * k)}" width="${r1(80 * k)}" height="${r1(20 * k)}" rx="${r1(10 * k)}"/></g>`;
  }

  function starPoly(cx, cy, R, r, n = 5) {
    const pts = [];
    for (let i = 0; i < n * 2; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / n;
      const rad = i % 2 === 0 ? R : r;
      pts.push(`${r1(cx + Math.cos(a) * rad)},${r1(cy + Math.sin(a) * rad)}`);
    }
    return pts.join(' ');
  }

  /* ========================================================================
     장면 1 · 해변가
     다른 곳: 해(색·햇살) / 작은 구름 / 갈매기 / 돛(색) / 파라솔(색) / 게(색) / 불가사리
     ======================================================================== */
  function beach(side) {
    const um = side ? '#4f8cff' : '#ff5d5e';
    const uid = 'beach-um-' + side;
    let sun;
    if (side) {
      sun = `<circle cx="130" cy="110" r="50" fill="#ff7b8a"/><circle cx="112" cy="96" r="10" fill="#ffb3bd" opacity=".7"/>`;
    } else {
      const rays = [];
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        rays.push(`<line x1="${r1(130 + Math.cos(a) * 54)}" y1="${r1(110 + Math.sin(a) * 54)}" x2="${r1(130 + Math.cos(a) * 67)}" y2="${r1(110 + Math.sin(a) * 67)}"/>`);
      }
      sun = `<g stroke="#ffd23f" stroke-width="8" stroke-linecap="round">${rays.join('')}</g><circle cx="130" cy="110" r="43" fill="#ffe066"/>`;
    }

    const smallCloud = side ? '' : cloud(522, 92, 0.7);
    const birds = side ? '' : `
      <g fill="none" stroke="#ffffff" stroke-width="4" stroke-linecap="round" opacity=".95">
        <path d="M584 184 q 10 -11 20 0 q 10 -11 20 0"/>
        <path d="M620 199 q 7 -8 14 0 q 7 -8 14 0"/>
      </g>`;

    const sail = side ? '#22c7d6' : '#ff5d5e';
    const crab = side ? '#b06bff' : '#ff5d5e';
    const crabDark = side ? '#7d3fd0' : '#d93a4e';
    const starfish = side ? `
      <g transform="rotate(8 858 646)">
        <polygon points="${starPoly(858, 646, 29, 13)}" fill="#ff9f43" stroke="#e07b1a" stroke-width="3" stroke-linejoin="round"/>
        <circle cx="858" cy="646" r="5" fill="#ffd08a"/>
      </g>` : '';

    const sandcastle = `
      <g fill="#e8bd73">
        <rect x="52" y="612" width="86" height="50" rx="4"/>
        <rect x="46" y="596" width="22" height="20" rx="3"/><rect x="84" y="590" width="22" height="26" rx="3"/><rect x="122" y="596" width="22" height="20" rx="3"/>
      </g>
      <path d="M78 662 v-24 a 10 10 0 0 1 20 0 v24 Z" fill="#b98a45"/>
      <g fill="#ffb020"><polygon points="95,590 110,595 95,600"/></g>
      <line x1="95" y1="590" x2="95" y2="576" stroke="#8b5a2b" stroke-width="3"/><polygon points="95,576 112,581 95,586" fill="#ff5d5e"/>`;

    const beachBall = `
      <g transform="translate(420 636)">
        <circle r="29" fill="#ffffff"/>
        <path d="M0 0 L0 -29 A29 29 0 0 1 25 -14 Z" fill="#ff5d5e"/>
        <path d="M0 0 L25 -14 A29 29 0 0 1 25 15 Z" fill="#ffb020"/>
        <path d="M0 0 L25 15 A29 29 0 0 1 -2 29 Z" fill="#4f8cff"/>
        <path d="M0 0 L-2 29 A29 29 0 0 1 -27 10 Z" fill="#35d07f"/>
        <path d="M0 0 L-27 10 A29 29 0 0 1 0 -29 Z" fill="#ffffff"/>
        <circle r="6" fill="#ffffff"/>
      </g>`;

    return wrap(`
      <rect width="1000" height="700" fill="#8fd3ff"/>
      <rect y="0" width="1000" height="70" fill="#7cc7ff" opacity=".6"/>
      ${sun}
      ${cloud(380, 102, 1.15)}
      ${smallCloud}
      ${cloud(700, 158, 0.62)}
      <rect y="318" width="1000" height="242" fill="#2f8fd8"/>
      <rect y="318" width="1000" height="12" fill="#66b8ee" opacity=".7"/>
      <g fill="none" stroke="#9ed8ff" stroke-width="5" stroke-linecap="round" opacity=".55">
        <path d="M60 368 q 22 -13 44 0 t 44 0"/><path d="M280 352 q 22 -13 44 0 t 44 0"/>
        <path d="M540 378 q 22 -13 44 0 t 44 0"/><path d="M840 360 q 22 -13 44 0 t 44 0"/>
        <path d="M170 432 q 26 -14 52 0 t 52 0"/><path d="M620 458 q 26 -14 52 0 t 52 0"/>
        <path d="M420 486 q 24 -13 48 0 t 48 0"/><path d="M880 496 q 22 -12 44 0 t 44 0"/>
      </g>
      ${birds}
      <!-- 돛배 -->
      <g>
        <path d="M688 462 L814 462 L792 494 L710 494 Z" fill="#8b4a2b"/>
        <rect x="696" y="468" width="110" height="7" rx="3" fill="#b56a3f"/>
        <line x1="752" y1="356" x2="752" y2="464" stroke="#6b3a1f" stroke-width="6" stroke-linecap="round"/>
        <polygon points="752,356 780,365 752,374" fill="#ffb020"/>
        <polygon points="746,364 746,450 682,450" fill="${sail}"/>
        <polygon points="760,378 760,450 802,450" fill="#ffffff" opacity=".92"/>
      </g>
      <path d="M0 552 Q 250 526 500 552 T 1000 552 L1000 700 L0 700 Z" fill="#ffe4ae"/>
      <path d="M0 566 Q 250 542 500 566 T 1000 566" fill="none" stroke="#f3cf8d" stroke-width="8" opacity=".8"/>
      <g fill="#eac27f">
        <circle cx="330" cy="668" r="4"/><circle cx="560" cy="680" r="3"/><circle cx="900" cy="600" r="4"/><circle cx="700" cy="678" r="3"/>
      </g>
      ${sandcastle}
      ${beachBall}
      <!-- 튜브 -->
      <g transform="translate(540 606)">
        <circle r="24" fill="none" stroke="#ff5d5e" stroke-width="13"/>
        <circle r="24" fill="none" stroke="#ffffff" stroke-width="13" stroke-dasharray="18 20"/>
      </g>
      <!-- 파라솔 -->
      <g>
        <rect x="232" y="524" width="7" height="106" rx="3" fill="#8b5a2b"/>
        <clipPath id="${uid}"><path d="M135 532 A100 100 0 0 1 335 532 Z"/></clipPath>
        <g clip-path="url(#${uid})">
          <rect x="125" y="424" width="220" height="118" fill="${um}"/>
          <polygon points="235,424 160,536 204,536" fill="#ffffff" opacity=".92"/>
          <polygon points="235,424 266,536 310,536" fill="#ffffff" opacity=".92"/>
        </g>
        <circle cx="235" cy="430" r="7" fill="#ffd23f"/>
      </g>
      <!-- 게 -->
      <g stroke-linecap="round" fill="none">
        <g stroke="${crab}" stroke-width="6">
          <path d="M612 618 L590 630"/><path d="M610 626 L588 644"/><path d="M668 618 L690 630"/><path d="M670 626 L692 644"/>
          <path d="M612 604 L594 590"/><path d="M668 604 L686 590"/>
        </g>
        <circle cx="586" cy="583" r="11" fill="${crab}" stroke="${crabDark}" stroke-width="3"/>
        <circle cx="694" cy="583" r="11" fill="${crab}" stroke="${crabDark}" stroke-width="3"/>
        <path d="M578 577 l 10 8 M590 573 l -4 12 M702 577 l -10 8 M690 573 l 4 12" stroke="${crabDark}" stroke-width="3"/>
      </g>
      <ellipse cx="640" cy="615" rx="34" ry="24" fill="${crab}"/>
      <ellipse cx="640" cy="624" rx="22" ry="10" fill="${crabDark}" opacity=".45"/>
      <line x1="629" y1="593" x2="628" y2="586" stroke="${crab}" stroke-width="5" stroke-linecap="round"/>
      <line x1="651" y1="593" x2="652" y2="586" stroke="${crab}" stroke-width="5" stroke-linecap="round"/>
      <circle cx="626" cy="582" r="7" fill="#ffffff"/><circle cx="654" cy="582" r="7" fill="#ffffff"/>
      <circle cx="626" cy="583" r="3.5" fill="#1b2440"/><circle cx="654" cy="583" r="3.5" fill="#1b2440"/>
      <path d="M630 619 q 10 9 20 0" fill="none" stroke="#1b2440" stroke-width="3" stroke-linecap="round"/>
      ${starfish}
      <!-- 조개 (양쪽 동일) -->
      <g transform="translate(742 660)">
        <path d="M-20 6 Q -18 -14 0 -16 Q 18 -14 20 6 Z" fill="#ffd6e0"/>
        <path d="M0 -16 V6 M-10 -12 L-6 6 M10 -12 L6 6" stroke="#e8a2b5" stroke-width="2.5"/>
      </g>
    `);
  }

  /* ========================================================================
     장면 2 · 우주 정거장
     다른 곳: 행성 고리 색 / 로켓 창문 색 / 로켓 불꽃 / UFO 돔 색 / 별똥별 / 우주인 깃발 / 위성 왼쪽 패널
     ======================================================================== */
  function space(side) {
    const ring = side ? '#ff5d73' : '#ffd166';
    const win = side ? '#ffb020' : '#22c7d6';
    const dome = side ? '#ff7ad9' : '#7cffb2';

    const rocketFlame = side ? `
      <path d="M478 434 Q 482 468 500 494 Q 518 468 522 434 Z" fill="#4fd6ff"/>
      <path d="M489 434 Q 493 456 500 470 Q 507 456 511 434 Z" fill="#d9f7ff"/>` : `
      <path d="M462 434 Q 468 500 500 540 Q 532 500 538 434 Z" fill="#ff8a1f"/>
      <path d="M480 434 Q 487 480 500 508 Q 513 480 520 434 Z" fill="#ffd23f"/>`;

    const shooting = side ? '' : `
      <g stroke-linecap="round">
        <line x1="902" y1="274" x2="882" y2="293" stroke="#ffe9a8" stroke-width="5" opacity=".85"/>
        <line x1="910" y1="286" x2="894" y2="300" stroke="#ffe9a8" stroke-width="3" opacity=".55"/>
        <polygon points="${starPoly(876, 298, 15, 5, 4)}" fill="#fff3b0"/>
      </g>`;

    const flag = side ? '' : `
      <g>
        <line x1="292" y1="444" x2="300" y2="540" stroke="#cfd8ea" stroke-width="5" stroke-linecap="round"/>
        <polygon points="296,448 344,461 296,480" fill="#b06bff"/>
        <circle cx="296" cy="448" r="5" fill="#ffd166"/>
      </g>`;

    const leftPanel = side ? '' : `
      <g>
        <line x1="720" y1="570" x2="652" y2="570" stroke="#9aa6bf" stroke-width="6"/>
        <rect x="648" y="543" width="72" height="54" rx="5" fill="#2d5fd0" stroke="#9cc0ff" stroke-width="3"/>
        <path d="M672 543 v54 M696 543 v54 M648 561 h72 M648 579 h72" stroke="#9cc0ff" stroke-width="2" opacity=".7"/>
      </g>`;

    const stars = starField(20261218, 70);
    return wrap(`
      <rect width="1000" height="700" fill="#0a0e28"/>
      <circle cx="800" cy="60" r="180" fill="#4a3cff" opacity=".12"/>
      <circle cx="230" cy="640" r="220" fill="#b06bff" opacity=".1"/>
      <circle cx="60" cy="360" r="130" fill="#22c7d6" opacity=".07"/>
      ${stars}
      <!-- 행성 -->
      <g transform="rotate(-16 150 150)">
        <ellipse cx="150" cy="150" rx="96" ry="25" fill="none" stroke="${ring}" stroke-width="12" opacity=".95"/>
      </g>
      <circle cx="150" cy="150" r="56" fill="#3ec6b8"/>
      <path d="M98 132 q 52 -22 104 0 M94 160 q 56 22 112 0 M112 186 q 38 14 76 0" fill="none" stroke="#2aa596" stroke-width="8" opacity=".55" stroke-linecap="round"/>
      <circle cx="132" cy="122" r="16" fill="#7fe3d8" opacity=".55"/>
      <g transform="rotate(-16 150 150)">
        <path d="M54 150 A96 25 0 0 0 246 150" fill="none" stroke="${ring}" stroke-width="12" stroke-linecap="round"/>
      </g>
      <!-- 작은 소행성 (양쪽 동일) -->
      <g fill="#58627c">
        <circle cx="352" cy="120" r="18"/><circle cx="342" cy="114" r="5" fill="#3a435c"/><circle cx="358" cy="126" r="4" fill="#3a435c"/>
        <circle cx="596" cy="606" r="12"/><circle cx="592" cy="602" r="3.5" fill="#3a435c"/>
      </g>
      <!-- 로켓 -->
      <g>
        <path d="M462 380 L424 448 L462 434 Z" fill="#ff5d73"/>
        <path d="M538 380 L576 448 L538 434 Z" fill="#ff5d73"/>
        ${rocketFlame}
        <path d="M500 246 C 540 288 548 356 540 432 L460 432 C 452 356 460 288 500 246 Z" fill="#f4f7ff"/>
        <path d="M500 246 C 520 268 528 288 533 308 L467 308 C 472 288 480 268 500 246 Z" fill="#ff5d73"/>
        <rect x="460" y="402" width="80" height="12" fill="#4f8cff"/>
        <circle cx="500" cy="345" r="19" fill="${win}" stroke="#8ea0c4" stroke-width="5"/>
        <path d="M491 338 q 5 -6 12 -6" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round" opacity=".7"/>
      </g>
      <!-- UFO -->
      <g>
        <path d="M760 160 A 40 40 0 0 1 840 160 Z" fill="${dome}"/>
        <path d="M776 142 q 6 -12 16 -16" fill="none" stroke="#ffffff" stroke-width="4" stroke-linecap="round" opacity=".5"/>
        <ellipse cx="800" cy="164" rx="96" ry="25" fill="#cfd8ea"/>
        <ellipse cx="800" cy="173" rx="68" ry="13" fill="#8b95ab"/>
        <circle cx="734" cy="170" r="7" fill="#ffb020"/><circle cx="800" cy="180" r="7" fill="#ff5d73"/><circle cx="866" cy="170" r="7" fill="#7cffb2"/>
      </g>
      ${shooting}
      <!-- 우주인 -->
      <g>
        <rect x="182" y="510" width="76" height="74" rx="16" fill="#8b95ab"/>
        <rect x="190" y="560" width="22" height="52" rx="10" fill="#e8eefc"/>
        <rect x="228" y="560" width="22" height="52" rx="10" fill="#e8eefc"/>
        <rect x="184" y="602" width="30" height="16" rx="8" fill="#4f8cff"/>
        <rect x="226" y="602" width="30" height="16" rx="8" fill="#4f8cff"/>
        <rect x="190" y="504" width="60" height="82" rx="22" fill="#f4f7ff"/>
        <rect x="204" y="532" width="32" height="20" rx="6" fill="#cfd8ea"/>
        <circle cx="210" cy="541" r="4" fill="#35d07f"/><circle cx="223" cy="541" r="4" fill="#ffb020"/>
        <path d="M194 520 L166 556" stroke="#f4f7ff" stroke-width="17" stroke-linecap="round"/>
        <circle cx="162" cy="560" r="12" fill="#e8eefc"/>
        <path d="M250 518 L288 500" stroke="#f4f7ff" stroke-width="17" stroke-linecap="round"/>
        <circle cx="292" cy="497" r="12" fill="#e8eefc"/>
        <circle cx="220" cy="486" r="36" fill="#f4f7ff"/>
        <circle cx="224" cy="486" r="24" fill="#1b2440"/>
        <path d="M208 478 q 8 -12 24 -10" fill="none" stroke="#7fb0ff" stroke-width="4" stroke-linecap="round" opacity=".7"/>
      </g>
      ${flag}
      <!-- 위성 -->
      <g>
        ${leftPanel}
        <line x1="788" y1="570" x2="808" y2="570" stroke="#9aa6bf" stroke-width="6"/>
        <rect x="800" y="543" width="72" height="54" rx="5" fill="#2d5fd0" stroke="#9cc0ff" stroke-width="3"/>
        <path d="M824 543 v54 M848 543 v54 M800 561 h72 M800 579 h72" stroke="#9cc0ff" stroke-width="2" opacity=".7"/>
        <rect x="735" y="538" width="50" height="64" rx="12" fill="#cfd8ea"/>
        <rect x="746" y="552" width="28" height="12" rx="4" fill="#22c7d6"/>
        <circle cx="760" cy="590" r="6" fill="#ffb020"/>
        <line x1="760" y1="538" x2="760" y2="518" stroke="#cfd8ea" stroke-width="5" stroke-linecap="round"/>
        <circle cx="760" cy="514" r="7" fill="#ff5d73"/>
      </g>
      <!-- 지구 (오른쪽 아래 구석, 양쪽 동일) -->
      <g opacity=".9">
        <circle cx="90" cy="660" r="70" fill="#2d7dd2"/><path d="M40 640 q 24 -16 44 4 q 16 14 36 0 q 14 -10 26 4" fill="none" stroke="#6ee7a8" stroke-width="12" stroke-linecap="round" opacity=".8"/>
        <path d="M72 694 q 20 -14 44 0" fill="none" stroke="#f4f7ff" stroke-width="8" stroke-linecap="round" opacity=".45"/>
      </g>
    `);
  }

  /* ========================================================================
     장면 3 · 숲속 캠핑
     다른 곳: 보름달/초승달 / 별자리 가운데 별 / 부엉이 / 텐트 색 / 모닥불 색 / 표지판 방향 / 버섯
     ======================================================================== */
  function camp(side) {
    const tent = side ? '#2bb7a8' : '#ff8a3d';
    const tentDark = side ? '#1b8d82' : '#d96a22';
    const uid = 'camp-moon-' + side;

    const moon = side ? `
      <mask id="${uid}">
        <rect x="760" y="40" width="140" height="150" fill="#ffffff"/>
        <circle cx="848" cy="102" r="42" fill="#000000"/>
      </mask>
      <circle cx="830" cy="115" r="46" fill="#ffe9a8" mask="url(#${uid})"/>` : `
      <circle cx="830" cy="115" r="46" fill="#ffe9a8"/>
      <circle cx="812" cy="100" r="9" fill="#f0d488" opacity=".8"/><circle cx="842" cy="128" r="12" fill="#f0d488" opacity=".8"/><circle cx="852" cy="98" r="6" fill="#f0d488" opacity=".8"/>`;

    const constellation = side ? `
      <g fill="#fff3b0">
        <circle cx="495" cy="100" r="4"/><circle cx="555" cy="100" r="4"/>
      </g>` : `
      <g stroke="#fff3b0" stroke-width="2" opacity=".55">
        <line x1="495" y1="100" x2="525" y2="82"/><line x1="525" y1="82" x2="555" y2="100"/>
      </g>
      <g fill="#fff3b0">
        <circle cx="495" cy="100" r="4"/><circle cx="555" cy="100" r="4"/>
      </g>
      <polygon points="${starPoly(525, 82, 13, 4, 4)}" fill="#fff8d6"/>`;

    const owl = side ? '' : `
      <g>
        <polygon points="404,222 410,202 420,218" fill="#6f5338"/><polygon points="436,222 430,202 420,218" fill="#6f5338"/>
        <ellipse cx="420" cy="252" rx="31" ry="37" fill="#8b6b4a"/>
        <ellipse cx="420" cy="263" rx="20" ry="22" fill="#d9c2a0"/>
        <path d="M408 262 q 4 8 8 0 M424 262 q 4 8 8 0" fill="none" stroke="#a58a67" stroke-width="3" stroke-linecap="round"/>
        <circle cx="408" cy="243" r="13" fill="#ffe066"/><circle cx="432" cy="243" r="13" fill="#ffe066"/>
        <circle cx="408" cy="243" r="6" fill="#1b2440"/><circle cx="432" cy="243" r="6" fill="#1b2440"/>
        <polygon points="420,250 413,260 427,260" fill="#ff9f43"/>
        <path d="M409 288 l -2 8 M431 288 l 2 8" stroke="#ffb020" stroke-width="4" stroke-linecap="round"/>
      </g>`;

    const fire = side ? `
      <g>
        <path d="M602 586 Q 596 556 624 532 Q 630 552 644 522 Q 654 548 664 560 Q 672 576 654 590 Z" fill="#2ad4ff"/>
        <path d="M620 588 Q 618 566 634 546 Q 640 562 646 548 Q 654 568 648 588 Z" fill="#d6f6ff"/>
      </g>` : `
      <g>
        <path d="M598 588 Q 588 550 622 518 Q 626 546 642 504 Q 652 540 672 550 Q 684 570 660 590 Z" fill="#ff7a1f"/>
        <path d="M616 588 Q 614 560 632 538 Q 636 558 648 528 Q 660 556 652 588 Z" fill="#ffd23f"/>
      </g>`;

    const sign = side ? `
      <g>
        <polygon points="912,522 844,522 816,543 844,564 912,564" fill="#e6b566" stroke="#a8752e" stroke-width="3" stroke-linejoin="round"/>
        <path d="M860 543 h 36 m -12 -9 l 12 9 l -12 9" fill="none" stroke="#7a5220" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
      </g>` : `
      <g>
        <polygon points="828,522 896,522 924,543 896,564 828,564" fill="#e6b566" stroke="#a8752e" stroke-width="3" stroke-linejoin="round"/>
        <path d="M880 543 h -36 m 12 -9 l -12 9 l 12 9" fill="none" stroke="#7a5220" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
      </g>`;

    const mushroom = side ? '' : `
      <g>
        <rect x="737" y="620" width="16" height="28" rx="7" fill="#f3e3c3"/>
        <path d="M714 624 Q 745 590 776 624 Z" fill="#ff5d5e"/>
        <circle cx="732" cy="617" r="4.5" fill="#ffffff"/><circle cx="750" cy="611" r="4" fill="#ffffff"/><circle cx="763" cy="621" r="3" fill="#ffffff"/>
      </g>`;

    return wrap(`
      <rect width="1000" height="700" fill="#14283b"/>
      <circle cx="300" cy="80" r="220" fill="#2d5f8a" opacity=".18"/>
      <circle cx="700" cy="60" r="160" fill="#4f3cff" opacity=".1"/>
      ${starField(777, 46, 470)}
      ${moon}
      ${constellation}
      <!-- 능선 -->
      <path d="M0 470 L 120 360 L 240 450 L 360 330 L 500 460 L 620 390 L 760 470 L 860 410 L 1000 480 L 1000 560 L 0 560 Z" fill="#1b3447"/>
      <path d="M0 500 L 160 420 L 300 500 L 430 430 L 560 505 L 720 430 L 880 510 L 1000 450 L 1000 580 L 0 580 Z" fill="#183347"/>
      <!-- 땅 -->
      <path d="M0 545 Q 250 512 500 545 T 1000 545 L 1000 700 L 0 700 Z" fill="#1f4436"/>
      <path d="M0 560 Q 250 528 500 560 T 1000 560" fill="none" stroke="#2b5a48" stroke-width="8" opacity=".8"/>
      <!-- 소나무 (왼쪽) -->
      <g>
        <rect x="82" y="410" width="18" height="150" rx="5" fill="#3a2a1f"/>
        <polygon points="91,270 28,410 154,410" fill="#1f5a44"/>
        <polygon points="91,330 14,468 168,468" fill="#22664d"/>
        <polygon points="91,384 6,510 176,510" fill="#276f55"/>
      </g>
      <!-- 부엉이 가지 -->
      <path d="M120 286 Q 300 270 510 300" fill="none" stroke="#4a3324" stroke-width="12" stroke-linecap="round"/>
      <path d="M470 296 q 30 -8 54 10" fill="none" stroke="#4a3324" stroke-width="7" stroke-linecap="round"/>
      ${owl}
      <!-- 소나무 (오른쪽) -->
      <g>
        <rect x="950" y="430" width="18" height="190" rx="5" fill="#3a2a1f"/>
        <polygon points="959,286 902,430 1018,430" fill="#1f5a44"/>
        <polygon points="959,348 892,492 1026,492" fill="#22664d"/>
        <polygon points="959,400 884,540 1030,540" fill="#276f55"/>
      </g>
      <!-- 텐트 -->
      <g>
        <line x1="270" y1="474" x2="164" y2="612" stroke="#ffffff" stroke-opacity=".28" stroke-width="3"/>
        <line x1="270" y1="474" x2="376" y2="612" stroke="#ffffff" stroke-opacity=".28" stroke-width="3"/>
        <polygon points="172,612 270,474 368,612" fill="${tent}"/>
        <polygon points="270,474 368,612 296,612" fill="${tentDark}" opacity=".72"/>
        <polygon points="244,612 270,540 296,612" fill="#141c2c"/>
        <polygon points="262,612 270,568 278,612" fill="#ffcf6b" opacity=".75"/>
        <line x1="270" y1="474" x2="270" y2="442" stroke="#cfd8ea" stroke-width="4" stroke-linecap="round"/>
        <polygon points="270,442 302,451 270,460" fill="#ffd23f"/>
      </g>
      <!-- 모닥불 -->
      <g>
        <ellipse cx="630" cy="604" rx="62" ry="15" fill="#173528"/>
        <g fill="#6b4226" stroke="#4a2c18" stroke-width="3">
          <rect x="584" y="592" width="92" height="16" rx="8" transform="rotate(14 630 600)"/>
          <rect x="584" y="592" width="92" height="16" rx="8" transform="rotate(-14 630 600)"/>
        </g>
        ${fire}
        <g fill="#6b7280">
          <circle cx="572" cy="606" r="9"/><circle cx="598" cy="615" r="8"/><circle cx="630" cy="619" r="8"/><circle cx="662" cy="615" r="8"/><circle cx="688" cy="606" r="9"/>
        </g>
      </g>
      <!-- 표지판 -->
      <g>
        <rect x="864" y="520" width="12" height="128" rx="4" fill="#6b4226"/>
        ${sign}
      </g>
      <!-- 버섯 -->
      ${mushroom}
      <!-- 풀숲 (양쪽 동일) -->
      <g fill="#2f6b53">
        <circle cx="520" cy="654" r="26"/><circle cx="552" cy="660" r="20"/><circle cx="490" cy="664" r="18"/>
        <circle cx="944" cy="666" r="28"/><circle cx="908" cy="672" r="18"/>
      </g>
      <g stroke="#3f8a6b" stroke-width="4" stroke-linecap="round" fill="none">
        <path d="M470 668 q 4 -16 12 -22 M486 670 q 2 -14 10 -20 M560 672 q 4 -14 12 -18 M430 640 q 3 -12 9 -16 M800 676 q 4 -14 10 -18 M120 660 q 4 -14 10 -18"/>
      </g>
      <!-- 캠핑 랜턴 (양쪽 동일) -->
      <g transform="translate(430 628)">
        <rect x="-12" y="-22" width="24" height="30" rx="6" fill="#ffcf6b" opacity=".9"/>
        <rect x="-15" y="-28" width="30" height="8" rx="4" fill="#8b95ab"/>
        <rect x="-15" y="8" width="30" height="8" rx="4" fill="#8b95ab"/>
        <path d="M-10 -28 q 10 -18 20 0" fill="none" stroke="#8b95ab" stroke-width="4"/>
      </g>
    `);
  }

  return {
    beach: { title: '해변가', render: beach },
    space: { title: '우주 정거장', render: space },
    camp: { title: '숲속 캠핑', render: camp },
  };
})();
