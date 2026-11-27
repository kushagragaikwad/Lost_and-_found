import { api } from './api.js';
import { getCameraSvg, getCardArtSvg, getGlyphSvg, getStickerSvg } from './illustrations.js';

const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const FINE_POINTER = window.matchMedia('(pointer: fine)').matches;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const eOutCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const eInOutCubic = (t) => {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
const eBackOut = (t, s = 1.15) => {
  const x = clamp(t, 0, 1) - 1;
  return 1 + x * x * ((s + 1) * x + s);
};
// Approximate cubic-bezier(.25, .75, .2, 1)
const eGlide = (t) => {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 2.8);
};

// 12 Cards data
const CARDS_DATA = [
  { item: 'Phone', status: 'Lost', meta: 'Library · Today' },
  { item: 'Keys', status: 'Found', meta: 'Cafeteria · Yesterday' },
  { item: 'Student ID', status: 'Found', meta: 'Block A · Today' },
  { item: 'Wallet', status: 'Lost', meta: 'Bus Stop · 2 days ago' },
  { item: 'Laptop', status: 'Found', meta: 'Auditorium · Yesterday' },
  { item: 'Watch', status: 'Lost', meta: 'Sports Ground · 3 days ago' },
  { item: 'Certificate', status: 'Found', meta: 'Admin Office · Today' },
  { item: 'Earbuds', status: 'Lost', meta: 'Gym · Yesterday' },
  { item: 'Backpack', status: 'Found', meta: 'Block C · 2 days ago' },
  { item: 'Notebook', status: 'Lost', meta: 'Seminar Hall · Last week' },
  { item: 'Charger', status: 'Found', meta: 'Hostel Lobby · Today' },
  { item: 'Umbrella', status: 'Lost', meta: 'Main Gate · 2 days ago' },
];

// 9x9 Pixel icons
const PIXEL_GRIDS = [
  ['........k', '......kkb', '....kkwkb', '..kkwwkb.', 'kkwwwkbb.', '..kkkbb..', '....kb...', '....k....', '.........'],
  ['..kkk....', '.kpppk...', 'kpp.ppk..', 'kp...pk..', 'kpp.ppk..', '.kpppk...', '..kpk....', '..kpkkk..', '..kkk....'],
  ['.........', '..kkkkk..', '.kwwwwwk.', 'kkkkkkkkk', 'kbbbbbbbk', 'kbbbbbkkk', 'kbbbbbkpk', 'kbbbbbkkk', 'kkkkkkkkk'],
  ['.........', 'kkkkkkkkk', 'kbbbbbbbk', 'kwwwwwwwk', 'kwpppwkkk', 'kwpppwwwk', 'kwpppwkkk', 'kwwwwwwwk', 'kkkkkkkkk'],
  ['.kkkkkkk.', '.kbbbbbk.', '.kbwwbbk.', '.kbwbbbk.', '.kbbbbbk.', '.kbbbbwk.', '.kbbbbbk.', '.kkkpkkk.', '.kkkkkkk.'],
  ['...kkk...', '..k...k..', '.kkkkkkk.', 'kbbbbbbbk', 'kbbkkkbbk', 'kbbkpkbbk', 'kbbkkkbbk', 'kbbbbbbbk', '.kkkkkkk.'],
  ['..kkkk...', '.kwwbbk..', 'kwwbbbbk.', 'kwbbbbbk.', 'kbbbbbbk.', '.kbbbbk..', '..kkkkkk.', '......kpk', '.......kk'],
];
const PIXEL_PALETTE = { k: '#1F2430', b: '#7DA3BB', w: '#FFFFFF', p: '#DDAD95' };

function buildPixelIconSvg(grid) {
  let rects = '';
  for (let y = 0; y < 9; y++) {
    for (let x = 0; x < 9; x++) {
      const ch = grid[y][x];
      if (ch !== '.' && PIXEL_PALETTE[ch]) {
        rects += `<rect x="${x}" y="${y}" width="1.02" height="1.02" fill="${PIXEL_PALETTE[ch]}"/>`;
      }
    }
  }
  return `<svg viewBox="0 0 9 9" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg>`;
}

// Catmull-Rom spline for paper plane path
const PLANE_PTS = [
  [0.33, -3, 73],
  [0.45, 4, 71],
  [0.60, 13, 65],
  [0.70, 22, 55],
  [0.80, 31, 44],
  [0.87, 32.5, 47.5],
  [0.93, 26, 48],
  [1.00, 21.5, 45],
  [1.07, 22.5, 51.5],
  [1.15, 27, 52],
  [1.27, 50, 41],
];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function samplePlane(t, W, H, targetX, targetY) {
  const pts = PLANE_PTS.map((p, idx) =>
    idx === PLANE_PTS.length - 1 ? [p[0], (targetX / W) * 100, (targetY / H) * 100] : p,
  );
  let i = 0;
  while (i < pts.length - 2 && t > pts[i + 1][0]) i++;
  const p0 = pts[Math.max(0, i - 1)];
  const p1 = pts[i];
  const p2 = pts[Math.min(pts.length - 1, i + 1)];
  const p3 = pts[Math.min(pts.length - 1, i + 2)];
  const span = Math.max(0.001, p2[0] - p1[0]);
  const lt = clamp((t - p1[0]) / span, 0, 1);
  const x = (catmullRom(p0[1], p1[1], p2[1], p3[1], lt) / 100) * W;
  const y = (catmullRom(p0[2], p1[2], p2[2], p3[2], lt) / 100) * H;
  return { x, y };
}

// Compute scaling variables
const metrics = { W: 1440, H: 900, mobile: false, u: 1, n: 1, hfs: 106, ic: 66, pfs: 48, sfs: 60, mfs: 72, camw: 274, cw: 218, navh: 72 };

function updateMetrics() {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const mobile = W < 820 && W < H * 1.1;
  const u = Math.min(W / 1440, H / 800);
  const n = mobile ? Math.min(1, W / 560) : clamp(W / 1440, 0.62, 1.25);
  const hfs = mobile ? Math.min(W * 0.12, H * 0.09) : Math.min(W * 0.074, H * 0.135);
  const ic = hfs * 0.62;
  const pfs = mobile ? Math.min(W * 0.085, 40) : Math.min(W * 0.0335, H * 0.062);
  const sfs = mobile ? Math.min(W * 0.09, 44) : Math.min(W * 0.042, H * 0.078);
  const mfs = mobile ? Math.min(W * 0.11, H * 0.075) : Math.min(W * 0.05, H * 0.1);
  const camw = mobile ? Math.min(W * 0.62, H * 0.34) : Math.min(W * 0.19, H * 0.36);
  const cw = mobile ? Math.min(W * 0.3, H * 0.2) : Math.min(W / 1440, H / 780) * 218;
  const navh = mobile ? 62 : 72 * n;

  Object.assign(metrics, { W, H, mobile, u, n, hfs, ic, pfs, sfs, mfs, camw, cw, navh });

  const r = document.documentElement.style;
  r.setProperty('--u', `${u}px`);
  r.setProperty('--n', `${n}px`);
  r.setProperty('--hfs', `${hfs}px`);
  r.setProperty('--ic', `${ic}px`);
  r.setProperty('--pfs', `${pfs}px`);
  r.setProperty('--sfs', `${sfs}px`);
  r.setProperty('--mfs', `${mfs}px`);
  r.setProperty('--camw', `${camw}px`);
  r.setProperty('--navh', `${navh}px`);

  const cardsEl = document.getElementById('fw-cards');
  if (cardsEl) cardsEl.style.setProperty('--cw', String(cw));
}

// DOM population
const elStory = document.getElementById('story');
const elHero = document.getElementById('fw-hero');
const elHeroHolder = document.getElementById('fw-hero-holder');
const elHeroGroup = document.getElementById('fw-hero-group');
const elHeroWords = document.getElementById('fw-hero-words');
const elHeroIcons = document.getElementById('fw-hero-icons');
const elHeroSub = document.getElementById('fw-hero-sub');
const elPlane = document.getElementById('fw-plane');
const elLogo = document.getElementById('fw-logo');
const elNavLinks = [...document.querySelectorAll('.fw-nav-link')];
const elNavCta = document.getElementById('fw-nav-cta');
const elNavCtaText = document.getElementById('fw-nav-cta-text');
const elCardsWrap = document.getElementById('fw-cards');
const elProcess = document.getElementById('fw-process');
const elProcessWords = [...document.querySelectorAll('#fw-process .fw-pw, #fw-process .fw-chip')];
const elProcessSub = document.getElementById('fw-process-sub');
const elProcessCta = document.getElementById('fw-process-cta');
const elLegend = document.getElementById('fw-legend');
const elSky = document.getElementById('fw-sky');
const elSkyBackdrop = document.getElementById('fw-sky-backdrop');
const elSkyVideo = document.getElementById('fw-sky-video');
const elSkyWords = [...document.querySelectorAll('.fw-sw')];
const elCamWrap = document.getElementById('fw-cam-wrap');
const elCamInner = document.getElementById('fw-cam-inner');
const elChips = [document.getElementById('fw-chip-1'), document.getElementById('fw-chip-2'), document.getElementById('fw-chip-3')];
const elBlackout = document.getElementById('fw-blackout');
const elManifesto = document.getElementById('manifesto');
const elManTrack = document.getElementById('fw-man-track');
const elJoin = document.getElementById('join');

// Populate static SVGs
elPlane.innerHTML = getStickerSvg('plane');
elCamInner.innerHTML = getCameraSvg();
document.getElementById('fw-process-chip').innerHTML = getGlyphSvg('keys');

document.querySelectorAll('[data-sticker]').forEach((node) => {
  node.innerHTML = getStickerSvg(node.getAttribute('data-sticker'));
});

// Build headline chars & pixel icons
const HEADLINE_TEXT = 'Lost to Found';
const charSpans = [];
const nonSpaceIndices = [];
for (let i = 0; i < HEADLINE_TEXT.length; i++) {
  const ch = HEADLINE_TEXT[i];
  const sp = document.createElement('span');
  sp.className = ch === ' ' ? 'fw-hero-char is-space' : 'fw-hero-char';
  sp.textContent = ch === ' ' ? '\u00A0' : ch;
  elHeroWords.appendChild(sp);
  charSpans.push(sp);
  if (ch !== ' ') nonSpaceIndices.push(i);
}

const iconEls = PIXEL_GRIDS.map((g) => {
  const d = document.createElement('div');
  d.className = 'fw-px-icon';
  d.innerHTML = buildPixelIconSvg(g);
  elHeroIcons.appendChild(d);
  return d;
});

// Build 12 cards
const cardEls = CARDS_DATA.map((c, idx) => {
  const a = document.createElement('a');
  a.className = 'fw-card';
  a.href = `/app#/search?q=${encodeURIComponent(c.item)}`;
  a.setAttribute('aria-label', `${c.item} — ${c.status}, ${c.meta}`);

  const art = document.createElement('div');
  art.className = 'fw-card-art';
  art.innerHTML = getCardArtSvg(idx);

  const cap = document.createElement('div');
  cap.className = 'fw-card-cap';

  const pill = document.createElement('span');
  pill.className = `fw-card-pill ${c.status.toLowerCase()}`;
  pill.textContent = c.status;

  const name = document.createElement('span');
  name.className = 'fw-card-name';
  name.textContent = c.item;

  const meta = document.createElement('span');
  meta.className = 'fw-card-meta';
  meta.textContent = c.meta;

  cap.append(pill, name, meta);
  a.append(art, cap);
  elCardsWrap.appendChild(a);
  return a;
});

// Split manifesto & footer words into revealable character spans
function prepareRevealItems(container) {
  const items = [];
  container.querySelectorAll('.fw-man-w').forEach((wEl) => {
    const text = wEl.textContent || '';
    wEl.textContent = '';
    const chars = [];
    for (const ch of text) {
      const s = document.createElement('span');
      s.className = 'fw-man-ch';
      s.textContent = ch === ' ' ? '\u00A0' : ch;
      wEl.appendChild(s);
      chars.push(s);
    }
    items.push({ kind: 'word', el: wEl, chars, revealedAt: null, done: false });
  });
  container.querySelectorAll('.fw-man-pop').forEach((pEl) => {
    const rot = Number(pEl.getAttribute('data-rot') || 0);
    items.push({ kind: 'pop', el: pEl, rot, revealedAt: null, done: false });
  });
  return items;
}

const manRevealItems = prepareRevealItems(elManTrack);
const joinRevealItems = prepareRevealItems(elJoin);

// Card poses state
const cardPoses = CARDS_DATA.map(() => ({ x: 0, y: 0, r: 0, s: 1, o: 0 }));

function stepAngle(R, cw) {
  const ratio = clamp((1.05 * cw) / (2 * R), -0.99, 0.99);
  return 2 * Math.asin(ratio); // radians
}

function getTargetPose(i, p, loadT) {
  const { W, H, mobile, cw } = metrics;
  const deg = (rad) => (rad * 180) / Math.PI;

  // Fan
  const fanR = mobile ? W * 1.35 : (1250 * W) / 1440;
  const fanStep = stepAngle(fanR, cw);
  const fanCx = mobile ? W * 0.5 : W * 0.55;
  const fanCy = H * 0.86 + fanR;
  let fan = { x: W * 0.5, y: H * 1.4, r: 0, s: 1, o: 0 };
  if (i < 6) {
    const theta = (i - 2.5) * fanStep;
    fan = {
      x: fanCx + fanR * Math.sin(theta) - (mobile ? 0 : W * 0.02),
      y: fanCy - fanR * Math.cos(theta) + (mobile ? cw * 0.2 : 0),
      r: deg(theta),
      s: 1,
      o: 1,
    };
  }

  // Intro rise for hero cards
  const introStarts = [0.63, 0.70, 0.60, 0.80, 0.86, 0.53];
  if (!REDUCED && i < 6 && p < 0.004) {
    const st = introStarts[i];
    if (loadT < st) {
      fan.y = H + cw * 1.2;
      fan.r += 8;
      fan.o = 0;
    } else if (loadT < st + 0.7) {
      const k = eBackOut((loadT - st) / 0.7, 1.15);
      fan.y = lerp(H + cw * 1.2, fan.y, k);
      fan.r = lerp(fan.r + 8, fan.r, k);
      fan.o = clamp((loadT - st) / 0.18, 0, 1);
    }
  }

  // Scatter
  const scDesktop = [
    [0.08, 0.46, -20],
    [0.20, 0.86, -12],
    [0.80, 0.84, 14],
    [0.38, 1.04, -8],
    [0.92, 0.42, 16],
    [0.62, 1.04, 9],
  ];
  const scMobile = [
    [0.06, 0.60, -20],
    [0.45, 0.66, 12],
    [0.94, 0.60, 16],
    [0.22, 0.93, -14],
    [0.72, 0.96, 9],
    [0.5, 1.3, 0],
  ];
  let scatter = { x: W * 0.5, y: H * 1.4, r: 0, s: 1, o: 0 };
  if (i < 6) {
    const pt = (mobile ? scMobile : scDesktop)[i];
    let syFrac = pt[1];
    if (H < 500 && syFrac < 0.1) syFrac += 0.08;
    scatter = { x: W * pt[0], y: H * syFrac, r: pt[2], s: 1, o: 1 };
  }

  // Pile
  const altSign = i % 2 === 0 ? 1 : -1;
  const pile = {
    x: W * 0.5 + ((i % 3) - 1) * cw * 0.08,
    y: H * 0.62 + (((i * 7) % 5) - 2) * cw * 0.04,
    r: altSign * (4 + i * 1.3),
    s: 1,
    o: 1,
  };

  // Wheel
  const wheelProg = p <= 0.41 ? 0 : p >= 0.57 ? 1 : eInOutCubic((p - 0.41) / 0.16);
  const rot = -3 * wheelProg;
  const slot = (((i + rot) % 12) + 12) % 12 - 5.5;
  const wheelR = mobile ? W * 1.2 : (900 * W) / 1440;
  const wStep = stepAngle(wheelR, cw);
  const thetaW = slot * wStep;
  const degW = deg(thetaW);
  const wCx = W * 0.5;
  const wCy = (mobile ? H * 0.76 : H * 0.82) + wheelR;
  const wheel = {
    x: wCx + wheelR * Math.sin(thetaW),
    y: wCy - wheelR * Math.cos(thetaW),
    r: degW,
    s: 1,
    o: Math.abs(degW) < 62 ? 1 : 0,
  };

  if (p < 0.004) return fan;
  if (p < 0.085) {
    const t = eInOutCubic((p - 0.004) / 0.081);
    return {
      x: lerp(fan.x, scatter.x, t),
      y: lerp(fan.y, scatter.y, t),
      r: lerp(fan.r, scatter.r, t),
      s: 1,
      o: lerp(fan.o, scatter.o, t),
    };
  }
  if (p < 0.21) return scatter;
  if (p < 0.31) {
    const t = eInOutCubic((p - 0.21) / 0.1);
    const baseOp = i >= 8 ? t : i >= 6 ? clamp(t * 2, 0, 1) : 1;
    return {
      x: lerp(scatter.x, pile.x, t),
      y: lerp(scatter.y, pile.y, t),
      r: lerp(scatter.r, pile.r, t),
      s: 1,
      o: i < 6 ? 1 : baseOp,
    };
  }
  if (p < 0.41) {
    const t = eGlide((p - 0.31) / 0.1);
    return {
      x: lerp(pile.x, wheel.x, t),
      y: lerp(pile.y, wheel.y, t),
      r: lerp(pile.r, wheel.r, t),
      s: 1,
      o: lerp(pile.o, wheel.o, t),
    };
  }
  return wheel;
}

// Smooth scrolling (desktop fine pointer)
let targetY = window.scrollY;
let smoothY = window.scrollY;
let lastWheelTs = 0;

if (FINE_POINTER && !REDUCED) {
  window.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const mult = e.deltaMode === 1 ? 32 : 1;
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      targetY = clamp(targetY + e.deltaY * mult * 0.75, 0, maxScroll);
      window.scrollTo(0, targetY);
      lastWheelTs = performance.now();
    },
    { passive: false },
  );
}

// Navigation jumps
function jumpToStoryFraction(frac) {
  const top = elStory.offsetTop;
  const span = Math.max(0, elStory.offsetHeight - window.innerHeight);
  const dest = top + span * frac;
  targetY = dest;
  window.scrollTo({ top: dest, behavior: REDUCED ? 'auto' : 'smooth' });
}

document.querySelectorAll('[data-jump]').forEach((el) => {
  const handler = (e) => {
    const kind = el.getAttribute('data-jump');
    if (kind === 'top') {
      e.preventDefault();
      targetY = 0;
      window.scrollTo({ top: 0, behavior: REDUCED ? 'auto' : 'smooth' });
    } else if (kind === 'sky') {
      e.preventDefault();
      jumpToStoryFraction(0.74);
    } else if (kind === 'join') {
      e.preventDefault();
      elJoin.scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth' });
    }
  };
  el.addEventListener('click', handler);
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') handler(e);
  });
});

// Footer search form & category chips
let selectedCategory = '';
document.querySelectorAll('.fw-cat-chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    const cat = chip.getAttribute('data-cat') || '';
    if (selectedCategory === cat) {
      selectedCategory = '';
      chip.classList.remove('is-selected');
      chip.setAttribute('aria-pressed', 'false');
    } else {
      selectedCategory = cat;
      document.querySelectorAll('.fw-cat-chip').forEach((c) => {
        c.classList.remove('is-selected');
        c.setAttribute('aria-pressed', 'false');
      });
      chip.classList.add('is-selected');
      chip.setAttribute('aria-pressed', 'true');
    }
    document.getElementById('fw-search-cat').value = selectedCategory;
  });
});

document.getElementById('fw-footer-search').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = document.getElementById('fw-search-q').value.trim();
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (selectedCategory) params.set('category', selectedCategory);
  const qs = params.toString();
  window.location.href = `/app#/search${qs ? `?${qs}` : ''}`;
});

// Role-aware CTA via /api/auth/me (non-blocking)
api.getMe().then((user) => {
  if (user) {
    elNavCtaText.textContent = 'My Dashboard';
    elNavCta.href = user.role === 'admin' ? '/app#/admin' : '/app#/dashboard';
  }
});

// Video scrubbing state
let videoReady = false;
let videoFailed = false;
let lastVideoTime = -1;
let isSeeking = false;

if (!REDUCED) {
  elSkyVideo.addEventListener('loadedmetadata', () => {
    videoReady = true;
  });
  elSkyVideo.addEventListener('seeked', () => {
    isSeeking = false;
  });
  elSkyVideo.addEventListener('error', () => {
    videoFailed = true;
    elSkyVideo.style.display = 'none';
    elSkyBackdrop.src = '/media/poster-end.jpg';
  });
} else {
  elSkyVideo.style.display = 'none';
  elSkyBackdrop.src = '/media/poster-end.jpg';
}

// Animation state
const startWall = performance.now();
let lastFrame = startWall;
let processRevealedAt = null;
let skyRevealedAt = null;
let skyDisplayProg = 0;
let subShown = false;

if (REDUCED) {
  elLogo.style.opacity = '1';
  elNavLinks.forEach((l) => {
    l.style.opacity = '1';
    l.style.transform = 'none';
  });
  elNavCta.style.clipPath = 'inset(0 0 0 0 round 10px)';
  charSpans.forEach((s) => {
    s.style.opacity = '1';
    s.style.clipPath = 'inset(0 0 0 0)';
  });
  elHeroIcons.classList.add('is-empty');
  elHeroSub.classList.add('is-visible');
}

function updateLoadSequence(tSec) {
  if (REDUCED) return;

  // Logo
  elLogo.style.opacity = String(eOutCubic((tSec - 0.15) / 0.2));

  // Nav links
  elNavLinks.forEach((l, i) => {
    const k = eOutCubic((tSec - (0.2 + i * 0.03)) / 0.22);
    l.style.opacity = String(k);
    l.style.transform = `translateY(${lerp(6, 0, k)}px)`;
  });

  // Nav CTA wipe
  const ctaK = eOutCubic((tSec - 0.23) / 0.19);
  const insetLeft = (1 - ctaK) * 100;
  elNavCta.style.clipPath = `inset(0 0 0 ${insetLeft}% round calc(var(--n) * 10))`;

  // Paper plane flight (0.33 - 1.27)
  if (tSec >= 0.33 && tSec < 1.33) {
    const slotRect = elHeroIcons.getBoundingClientRect();
    const tx = slotRect.left + metrics.ic * 0.5;
    const ty = metrics.H * 0.41;
    if (tSec <= 1.27) {
      const p1 = samplePlane(tSec, metrics.W, metrics.H, tx, ty);
      const p2 = samplePlane(Math.min(1.27, tSec + 0.015), metrics.W, metrics.H, tx, ty);
      const ang = (Math.atan2(p2.y - p1.y, p2.x - p1.x) * 180) / Math.PI + 18;
      elPlane.style.opacity = '1';
      elPlane.style.transform = `translate(${p1.x - metrics.u * 31}px, ${p1.y - metrics.u * 31}px) rotate(${ang}deg)`;
    } else {
      const k = (tSec - 1.27) / 0.06;
      const sc = lerp(1, 0.6, k);
      elPlane.style.opacity = String(1 - k);
      elPlane.style.transform = `translate(${tx - metrics.u * 31}px, ${ty - metrics.u * 31}px) scale(${sc})`;
    }
  } else {
    elPlane.style.opacity = '0';
  }

  // Pixel icons 1..7 appear
  if (tSec >= 1.27) {
    iconEls.forEach((ic, j) => {
      if (j === 0) {
        ic.dataset.born = '1';
      } else {
        const start = 1.27 + 0.03 + (j - 1) * 0.07;
        if (tSec >= start) {
          const kScale = eBackOut((tSec - start) / 0.32, 1.15);
          const kFade = clamp((tSec - start) / 0.12, 0, 1);
          if (!ic.dataset.morphing) {
            ic.style.opacity = String(kFade);
            ic.style.transform = `scale(${lerp(0.5, 1, kScale)})`;
          }
        }
      }
    });
    if (!iconEls[0].dataset.morphing) {
      iconEls[0].style.opacity = '1';
      iconEls[0].style.transform = 'scale(1)';
    }
  }

  // Icon-to-letter morph (1.9s -> ~4.8s, 0.22s per char)
  const stepDur = 0.22;
  const shownChars = tSec < 1.9 ? 0 : Math.min(HEADLINE_TEXT.length, Math.floor((tSec - 1.9) / stepDur) + 1);

  let lettersLeft = nonSpaceIndices.length;
  for (let i = 0; i < shownChars; i++) {
    const ch = HEADLINE_TEXT[i];
    const stepT = clamp((tSec - (1.9 + i * stepDur)) / stepDur, 0, 1);
    if (ch !== ' ') {
      lettersLeft--;
      const wipe = clamp((stepT - 0.32) / 0.58, 0, 1);
      charSpans[i].style.opacity = wipe > 0 ? '1' : '0';
      charSpans[i].style.clipPath = `inset(0 ${(1 - wipe) * 100}% 0 0)`;
    } else {
      charSpans[i].style.opacity = '1';
      charSpans[i].style.clipPath = 'inset(0 0 0 0)';
    }
  }

  const iconsRemaining = tSec < 1.9 ? 7 : Math.ceil((7 * lettersLeft) / nonSpaceIndices.length);
  const consumedCount = 7 - iconsRemaining;

  iconEls.forEach((ic, idx) => {
    if (idx < consumedCount) {
      ic.dataset.morphing = '1';
      // Determine approximate step when this icon was consumed
      const consumeCharIdx = Math.min(
        HEADLINE_TEXT.length - 1,
        Math.floor(((idx + 1) * HEADLINE_TEXT.length) / 7) - 1,
      );
      const localT = clamp((tSec - (1.9 + consumeCharIdx * stepDur)) / (stepDur * 1.4), 0, 1);
      if (localT < 0.45) {
        const k = localT / 0.45;
        ic.style.transform = `scaleX(${lerp(1, 1.25, k)}) scaleY(${lerp(1, 0.16, k)}) rotate(${lerp(0, -28, k)}deg)`;
        ic.style.filter = `brightness(${lerp(1, 0, k)})`;
        ic.style.opacity = '1';
      } else {
        const k = (localT - 0.45) / 0.55;
        ic.style.transform = `scaleX(1.25) scaleY(0.16) rotate(${lerp(-28, -90, k)}deg)`;
        ic.style.filter = 'brightness(0)';
        ic.style.opacity = String(1 - k);
        if (k >= 1) ic.style.display = 'none';
      }
    }
  });

  if (iconsRemaining === 0 && !subShown) {
    subShown = true;
    elHeroIcons.classList.add('is-empty');
    elHeroSub.classList.add('is-visible');
  }
}

function updateRevealList(items, now, checkFn) {
  items.forEach((item) => {
    if (!item.revealedAt && checkFn(item)) {
      item.revealedAt = now;
    }
    if (item.revealedAt && !item.done) {
      const elapsed = (now - item.revealedAt) / 1000;
      if (item.kind === 'word') {
        let allDone = true;
        item.chars.forEach((ch, idx) => {
          const ct = clamp((elapsed - idx * 0.035) / 0.5, 0, 1);
          const k = eOutCubic(ct);
          ch.style.opacity = String(k);
          ch.style.transform = `translateY(${lerp(0.55, 0, k)}em) rotate(${lerp(14, 0, k)}deg)`;
          if (ct < 1) allDone = false;
        });
        if (allDone) item.done = true;
      } else {
        const pt = clamp((elapsed - 0.12) / 0.5, 0, 1);
        const k = eBackOut(pt, 1.15);
        item.el.style.opacity = String(clamp(pt * 2.5, 0, 1));
        item.el.style.transform = `scale(${lerp(0, 1, k)}) rotate(${lerp(-14, item.rot, k)}deg)`;
        if (pt >= 1) item.done = true;
      }
    }
  });
}

function frame(now) {
  const dt = Math.min(50, now - lastFrame);
  lastFrame = now;
  const loadT = (now - startWall) / 1000;

  if (FINE_POINTER && !REDUCED) {
    if (now - lastWheelTs > 250) {
      targetY = window.scrollY;
    }
    const syStep = 1 - Math.pow(1 - 0.06, dt / 16.67);
    smoothY += (targetY - smoothY) * syStep;
  } else {
    smoothY = window.scrollY;
  }

  updateLoadSequence(loadT);

  const storyTop = elStory.offsetTop;
  const storySpan = Math.max(1, elStory.offsetHeight - metrics.H);
  const p = clamp((smoothY - storyTop) / storySpan, 0, 1);

  // Hero fade before reaching nav
  if (!REDUCED) {
    const heroTopPx = metrics.H * 0.41 - (smoothY - storyTop);
    const fadeStart = metrics.navh + 1.9 * metrics.hfs;
    const fadeEnd = metrics.navh + 0.55 * metrics.hfs;
    const heroOp = clamp((heroTopPx - fadeEnd) / Math.max(1, fadeStart - fadeEnd), 0, 1);
    elHeroHolder.style.opacity = String(heroOp);
  }

  // Cards poses + per-card staggered inertia
  let maxCardDiff = 0;
  const onWheelPhase = p >= 0.41 && p <= 0.63;
  cardEls.forEach((cEl, i) => {
    const tgt = getTargetPose(i, p, loadT);
    const cur = cardPoses[i];
    if (REDUCED || p < 0.002) {
      Object.assign(cur, tgt);
    } else {
      const w = 0.055 + (i % 4) * 0.008;
      const k = 1 - Math.pow(1 - w, dt / 16.67);
      cur.x = lerp(cur.x, tgt.x, k);
      cur.y = lerp(cur.y, tgt.y, k);
      cur.r = lerp(cur.r, tgt.r, k);
      cur.s = lerp(cur.s, tgt.s, k);
      cur.o = lerp(cur.o, tgt.o, k);
      maxCardDiff = Math.max(maxCardDiff, Math.abs(cur.x - tgt.x), Math.abs(cur.y - tgt.y), Math.abs(cur.r - tgt.r));
    }

    cEl.classList.toggle('is-wheel-hover', onWheelPhase && !metrics.mobile);
    const hoverLift = onWheelPhase && !metrics.mobile && cEl.matches(':hover') ? -8 : 0;
    cEl.style.opacity = String(cur.o);
    cEl.style.pointerEvents = cur.o > 0.2 ? 'auto' : 'none';
    cEl.style.transform = `translate3d(${cur.x}px, ${cur.y + hoverLift}px, 0) rotate(${cur.r}deg) scale(${cur.s})`;
  });

  // Process block
  if (!REDUCED) {
    if (p < 0.05) {
      elProcess.style.opacity = '0';
      elProcess.classList.remove('is-interactive');
      processRevealedAt = null;
      elProcessWords.forEach((w) => {
        w.style.opacity = '0';
        w.style.transform = 'translateY(0.35em)';
        w.style.filter = 'blur(6px)';
      });
      elProcessSub.style.opacity = '0';
      elProcessCta.style.opacity = '0';
      elLegend.style.opacity = '0';
    } else {
      const procFade = p < 0.075 ? (p - 0.05) / 0.025 : p > 0.60 ? clamp(1 - (p - 0.60) / 0.04, 0, 1) : 1;
      elProcess.style.opacity = String(procFade);
      elProcess.classList.toggle('is-interactive', procFade > 0.4);
      if (p > 0.078 && !processRevealedAt) processRevealedAt = now;
      if (processRevealedAt) {
        const pt = (now - processRevealedAt) / 1000;
        elProcessWords.forEach((w, idx) => {
          const wk = eOutCubic((pt - idx * 0.11) / 0.55);
          w.style.opacity = String(wk);
          w.style.transform = `translateY(${lerp(0.35, 0, wk)}em)`;
          w.style.filter = `blur(${lerp(6, 0, wk)}px)`;
        });
        const subK = eOutCubic((pt - 0.7) / 0.5);
        elProcessSub.style.opacity = String(subK);
        elProcessSub.style.transform = `translateY(${lerp(8, 0, subK)}px)`;
        const btnK = eOutCubic((pt - 0.85) / 0.5);
        elProcessCta.style.opacity = String(btnK);
        elProcessCta.style.transform = `translateY(${lerp(8, 0, btnK)}px)`;
        elLegend.style.opacity = String(btnK);
      }
    }
  } else {
    elProcess.style.opacity = '1';
    elProcess.classList.add('is-interactive');
  }

  // Sky Panel (Gated until wheel finishes & cards settle)
  const cardsSettled = maxCardDiff < 3;
  const rawSkyProg = p <= 0.62 ? 0 : p >= 0.74 ? 1 : (p - 0.62) / 0.12;
  const skyAllowed = p >= 0.62 && (cardsSettled || skyDisplayProg > 0.05);
  const skyTarget = skyAllowed ? rawSkyProg : 0;

  if (REDUCED) {
    skyDisplayProg = 1;
  } else {
    const skStep = 1 - Math.pow(1 - 0.09, dt / 16.67);
    skyDisplayProg += (skyTarget - skyDisplayProg) * skStep;
    if (p < 0.60) skyDisplayProg = 0;
  }

  if (!REDUCED) {
    if (skyDisplayProg < 0.004) {
      elSky.style.visibility = 'hidden';
      skyRevealedAt = null;
      elSkyWords.forEach((w) => {
        w.style.opacity = '0';
      });
      elChips.forEach((c) => {
        c.style.opacity = '0';
      });
    } else {
      elSky.style.visibility = 'visible';
      const easeSky = eInOutCubic(skyDisplayProg);

      // Window clip-path from small rounded box to full bleed
      const wStart = metrics.mobile ? 42 : 17;
      const hStart = metrics.mobile ? 16 : 20;
      const yShift = metrics.mobile ? 6 : 12;
      const halfW = lerp(wStart / 2, 50, easeSky);
      const halfH = lerp(hStart / 2, 50, easeSky);
      const centerY = lerp(50 - yShift, 50, easeSky);
      const topPct = Math.max(0, centerY - halfH);
      const botPct = Math.max(0, 100 - (centerY + halfH));
      const sidePct = Math.max(0, 50 - halfW);
      const radPx = lerp(14, 0, easeSky);
      elSky.style.clipPath = `inset(${topPct}% ${sidePct}% ${botPct}% ${sidePct}% round ${radPx}px)`;

      // Scale plate & video 1.18 -> 1
      const bgScale = lerp(1.18, 1, easeSky);
      elSkyBackdrop.style.transform = `scale(${bgScale})`;
      elSkyVideo.style.transform = `scale(${bgScale})`;

      // Scrub video by sky growth progress (0.62->0.74), hold last frame after
      if (videoReady && !videoFailed && elSkyVideo.duration > 0) {
        const targetTime = clamp(easeSky, 0, 0.995) * elSkyVideo.duration;
        if (!isSeeking && Math.abs(targetTime - lastVideoTime) > 1 / 48) {
          isSeeking = true;
          lastVideoTime = targetTime;
          elSkyVideo.currentTime = targetTime;
        }
      }

      // Sky words + E1 notification chips when panel is full
      if (skyDisplayProg >= 0.96 && !skyRevealedAt) skyRevealedAt = now;
      if (skyRevealedAt) {
        const st = (now - skyRevealedAt) / 1000;
        const wordTimes = [0, 0.12, 0.24, 0.45, 0.57, 0.69, 0.81];
        elSkyWords.forEach((w, idx) => {
          const wk = eOutCubic((st - wordTimes[idx]) / 0.6);
          w.style.opacity = String(wk);
          w.style.transform = `translateY(${lerp(0.3, 0, wk)}em)`;
          w.style.filter = `blur(${lerp(6, 0, wk)}px)`;
        });
      }

      // Camera yaw (0.74 -> 0.88), bob, and zoom into lens (0.88 -> 0.97)
      const camBaseScale = lerp(0.5, 1, easeSky);
      const yaw = p <= 0.74 ? -10 : p >= 0.88 ? 10 : lerp(-10, 10, (p - 0.74) / 0.14);
      const bob = Math.sin(loadT * 1.6) * 6 * metrics.n;
      const zoomGate = clamp((skyDisplayProg - 0.9) / 0.1, 0, 1);
      const qRaw = p <= 0.88 ? 0 : clamp((p - 0.88) / 0.09, 0, 1);
      const q = Math.pow(qRaw, 1.6) * zoomGate;
      const zoomScale = 1 + q * q * 28;

      elCamWrap.style.transform = `translate(-50%, calc(-50% + ${bob}px)) scale(${camBaseScale * zoomScale})`;
      elCamInner.style.transform = `rotateY(${yaw}deg)`;

      // Chips pop & float, fade out as zoom starts
      const chipFadeOut = clamp(1 - 4 * q, 0, 1);
      if (skyRevealedAt) {
        const st = (now - skyRevealedAt) / 1000;
        const chipDelays = [1.0, 1.25, 1.5];
        elChips.forEach((chip, idx) => {
          const ct = clamp((st - chipDelays[idx]) / 0.5, 0, 1);
          const sc = lerp(0.6, 1, eBackOut(ct, 1.15));
          const flt = Math.sin(loadT * 1.4 + idx * 2.1) * 4;
          chip.style.opacity = String(clamp(ct * 2, 0, 1) * chipFadeOut);
          chip.style.transform = `translateY(${flt}px) scale(${sc})`;
        });
      }

      // Blackout
      const blackOp = q <= 0.45 ? 0 : q >= 0.85 ? 1 : (q - 0.45) / 0.4;
      elBlackout.style.opacity = String(blackOp);
    }
  }

  // Active nav link indicator
  const manRect = elManifesto.getBoundingClientRect();
  const joinRect = elJoin.getBoundingClientRect();
  const activeJump = joinRect.top < metrics.H * 0.45 ? 'join' : p >= 0.62 || manRect.top < metrics.H * 0.5 ? 'sky' : 'top';
  elNavLinks.forEach((l) => {
    const jump = l.getAttribute('data-jump');
    if (jump) l.classList.toggle('is-current', jump === activeJump);
  });

  // Manifesto horizontal track
  if (!REDUCED) {
    const manTop = elManifesto.offsetTop;
    const manSpan = Math.max(1, elManifesto.offsetHeight - metrics.H);
    const mp = clamp((smoothY - manTop) / manSpan, 0, 1);
    const startX = metrics.mobile ? metrics.W * 0.08 : metrics.W * 0.06;
    const endX = -(elManTrack.scrollWidth - metrics.W * 0.9);
    const trackX = lerp(startX, endX, mp);
    elManTrack.style.transform = `translate(${trackX}px, -50%)`;

    const manNear = manRect.top < metrics.H * 1.2;
    const revealEdge = metrics.W * (metrics.mobile ? 0.92 : 0.86);
    if (manNear) {
      updateRevealList(manRevealItems, now, (item) => item.el.getBoundingClientRect().left < revealEdge);
    }
  }

  // Footer reveal
  if (!REDUCED && joinRect.top < metrics.H * 1.2) {
    updateRevealList(joinRevealItems, now, () => true);
  }

  if (!document.hidden) {
    requestAnimationFrame(frame);
  }
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    lastFrame = performance.now();
    requestAnimationFrame(frame);
  }
});

window.addEventListener('resize', updateMetrics);
updateMetrics();
requestAnimationFrame(frame);
