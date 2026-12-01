/* The home page's plate: a hand-inked spacetime diagram whose worldline is Draco.
   Time runs up the page; "now" is the apex of the past light cone; every essay is an event
   on the worldline and one of the constellation's stars, tinted by age (blue new, red old).
   The dragon is drawn over its stars as an atlas draws a constellation figure (a fine outline,
   a light wash, scale marks), with a small key showing Draco as it lies in the sky.
   The list itself is plain HTML written by build.py (which also computes the tints and star
   letters; worldline() there must stay in step with CHAIN, GAPS and RAMP here). This script
   only draws #plate behind it and ties rows to events. theme.js runs the theme switch. */
(() => {
'use strict';

const root = document.documentElement;
const $ = s => document.querySelector(s);
const home = $('#home'), col = $('#col'), plate = $('#plate'), ctx = plate && plate.getContext('2d');
const line = $('#line'), lctx = line && line.getContext('2d');
const listEl = $('#list'), eventsEl = $('#events'), tipEl = $('#tip');
if (!home || !plate || !line || !listEl) return;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const DPR = Math.min(2, window.devicePixelRatio || 1);
const TAU = Math.PI * 2;

const ALL = window.ESSAYS || [];   // newest first, in the same order as the rows of #list
const PER = 14;                    // one page of the list is one dragon: Draco's figure has fourteen stars
let ESS = [], N = 0;               // the essays on the page being shown

/* ---------- small maths ---------- */
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function h2(x, y, s) { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1442695041); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; }
function vn(x, y, s) { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy); const a = h2(xi, yi, s), b = h2(xi + 1, yi, s), c = h2(xi, yi + 1, s), d = h2(xi + 1, yi + 1, s); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }
function fbm(x, y, s, o) { let a = .5, f = 1, v = 0, n = 0; for (let i = 0; i < o; i++) { v += a * vn(x * f, y * f, s + i * 17); n += a; a *= .5; f *= 2; } return v / n; }
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = (t + Math.imul(t ^ t >>> 7, 61 | t)) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/* ---------- dates ---------- */
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const dayNo = d => { const [y, m, dd] = d.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, dd) / 864e5); };
const fShort = d => { const [, m, dd] = d.split('-').map(Number); return dd + ' ' + MON[m - 1]; };
const fMed = d => { const [y, m, dd] = d.split('-').map(Number); return dd + ' ' + MON[m - 1] + ' ' + y; };
const fLong = d => { const [y, m, dd] = d.split('-').map(Number); return dd + ' ' + MONL[m - 1] + ' ' + y; };
const now = new Date(), TODAY = Math.round(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 864e5);
const todayStr = now.getFullYear() + '-' + (now.getMonth() + 1) + '-' + now.getDate();

/* ---------- Draco ----------
   The fourteen stars of the usual figure, head first (J2000 RA in hours, Dec in degrees).
   The figure is unrolled along the time axis: each star keeps its true sideways offset from the
   chord that joins the head (gamma) to the tip of the tail (lambda), in a polar projection. */
const DRACO = [['γ', 17.943, 51.49], ['β', 17.507, 52.30], ['ν', 17.537, 55.18], ['ξ', 17.892, 56.87], ['δ', 19.209, 67.66], ['ε', 19.803, 70.27], ['χ', 18.351, 72.73],
  ['ζ', 17.146, 65.71], ['η', 16.400, 61.51], ['θ', 16.031, 58.57], ['ι', 15.416, 58.97], ['α', 14.073, 64.38], ['κ', 12.558, 69.79], ['λ', 11.523, 69.33]];
const MAG = [2.2, 2.8, 4.9, 3.7, 3.1, 3.8, 3.6, 3.2, 2.7, 4.0, 3.3, 3.7, 3.9, 3.8];   // their brightness (smaller is brighter), for the key
const LAT = (() => {
  const p = DRACO.map(([, ra, dec]) => { const r = 90 - dec, a = ra * 15 * Math.PI / 180; return [r * Math.cos(a), r * Math.sin(a)]; });
  const a = p[0], b = p[p.length - 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
  return p.map(q => (q[0] - a[0]) * uy - (q[1] - a[1]) * ux);
})();
const latAt = u => { const i = clamp(Math.floor(u), 0, 12), f = clamp(u - i, 0, 1); return lerp(LAT[i], LAT[i + 1], f); };
/* which stars carry an essay: with fewer than fourteen essays the least essential body stars stay
   unlit; with more, the extra essays sit on the line between stars. */
const DROP = [9, 12, 6, 10, 5, 8, 7, 11, 4, 3, 2, 1, 13];
let CHAIN = [];
function buildChain() {
  const nodes = [];
  if (N <= 14) {
    const dropped = new Set(DROP.slice(0, 14 - N)); const kept = [];
    for (let k = 0; k < 14; k++) if (!dropped.has(k)) kept.push(k);
    kept.forEach((k, i) => nodes.push({ u: k, ei: i, letter: DRACO[k][0] }));
    const last = kept[kept.length - 1];
    dropped.forEach(k => { if (k < last) nodes.push({ u: k, ei: -1, letter: DRACO[k][0] }); });
  } else {
    for (let i = 0; i < N; i++) nodes.push({ u: i < 4 ? i : 4 + (i - 4) * 9 / (N - 5), ei: i, letter: '' });
    for (let k = 0; k < 14; k++) { let best = null; for (const n of nodes) if (!n.letter && (!best || Math.abs(n.u - k) < Math.abs(best.u - k))) best = n; if (best) best.letter = DRACO[k][0]; }
  }
  return nodes.sort((a, b) => a.u - b.u);
}

/* ---------- colour: age as redshift ---------- */
const RAMP = { light: [[27, 63, 214], [112, 48, 160], [196, 18, 47]], dark: [[122, 162, 255], [182, 146, 246], [255, 104, 124]] };
function tintRGB(f, theme) { const r = RAMP[theme]; f = clamp(f, 0, 1); const a = f < .5 ? r[0] : r[1], b = f < .5 ? r[1] : r[2], t = f < .5 ? f * 2 : f * 2 - 2 + 1; return [0, 1, 2].map(k => Math.round(lerp(a[k], b[k], t))); }
const rgb = (c, a) => a == null ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const PAL = {
  light: { paper: [247, 247, 249], ink: [15, 17, 21], wash: [[40, 84, 214], [118, 58, 170], [200, 30, 62]], base: .17, pool: .11, rim: .2, grain: .1, wave: [200, 30, 62] },
  dark: { paper: [11, 14, 23], ink: [228, 231, 238], wash: [[60, 120, 240], [130, 92, 214], [224, 70, 92]], base: .24, pool: .14, rim: .22, grain: .16, wave: [90, 150, 255] }
};
let theme = root.dataset.theme === 'dark' ? 'dark' : 'light';

/* ---------- the unit gaps of the broken time axis ---------- */
const BREAK = 2.3;                       // display length of an elided stretch, in day-units
let GAPS = [], UNITS = 0, FS = [];
function buildGaps() {                   // gap above each essay (index 0: from now)
  const g = [];
  for (let i = 0; i < N; i++) {
    const d = i === 0 ? TODAY - dayNo(ESS[0].date) : dayNo(ESS[i - 1].date) - dayNo(ESS[i].date);
    if (i === 0) g.push(d > 3 ? { u: BREAK, days: d, brk: true } : { u: clamp(d, .9, 1.5), days: d });
    else g.push(d > 3 ? { u: BREAK, days: d, brk: true } : { u: d <= 0 ? .5 : d, days: d });
  }
  /* only the few longest silences get a full break across the plate; shorter ones a nick in the scale */
  const big = g.filter((x, i) => i && x.brk && x.days >= 21).sort((a, b) => b.days - a.days).slice(0, 4);
  g.forEach((x, i) => { if (x.brk && (i ? !big.includes(x) : x.days < 21)) { x.minor = true; x.u = 1.5; } });
  return g;
}

/* sideways positions for a chain whose T (time below now) is already set: true Draco offsets,
   but no step may be steeper than the light cone allows (the worldline stays timelike). */
function chainX(nodes, s, maxHalf) {
  let x = 0, pT = 0, pL = 0;
  for (const n of nodes) { const dT = n.T - pT, want = (latAt(n.u) - pL) * s; x += clamp(want, -.82 * dT, .82 * dT); n.x = x; pT = n.T; pL = latAt(n.u); }
  if (maxHalf) { const m = Math.max(...nodes.map(n => Math.abs(n.x))); if (m > maxHalf) nodes.forEach(n => n.x *= maxHalf / m); }
}
function fillHollow(nodes) {             // unlit stars sit between their lit neighbours
  nodes.forEach((n, k) => {
    if (n.ei >= 0) return;
    let a = k - 1, b = k + 1; while (a >= 0 && nodes[a].ei < 0) a--; while (b < nodes.length && nodes[b].ei < 0) b++;
    const A = nodes[a], B = nodes[b]; n.T = lerp(A.T, B.T, (n.u - A.u) / (B.u - A.u));
  });
}

/* ---------- the list is already in the page: page through it, and give each row its event ---------- */
const allRows = [...listEl.querySelectorAll('a')];
const pager = $('.pager'), PAGES = Math.max(1, Math.ceil(ALL.length / PER));
let rowsEl = [], evEl = [], page = 1;
allRows.forEach(a => {
  const on = () => setHot(rowsEl.indexOf(a), 'row'), off = () => setHot(-1);
  a.addEventListener('pointerenter', on); a.addEventListener('pointerleave', off);
  a.addEventListener('focus', on); a.addEventListener('blur', off);
});
function setPage(n) {
  page = clamp(n | 0 || 1, 1, PAGES);
  const from = (page - 1) * PER;
  allRows.forEach((a, i) => { a.parentNode.hidden = i < from || i >= from + PER; });
  ESS = ALL.slice(from, from + PER); N = ESS.length; rowsEl = allRows.slice(from, from + PER);
  CHAIN = buildChain(); GAPS = buildGaps(); UNITS = GAPS.reduce((s, g) => s + g.u, 0);
  FS = ESS.map(e => e.f);              // age among all the essays, 0 (newest) to 1 (oldest), from build.py
  eventsEl.textContent = ''; hot = -1; allRows.forEach(a => a.classList.remove('hot'));
  evEl = ESS.map((e, i) => {
    const ev = document.createElement('a'); ev.href = e.url; ev.tabIndex = -1; eventsEl.appendChild(ev);
    ev.addEventListener('pointerenter', () => setHot(i, 'event')); ev.addEventListener('pointerleave', () => setHot(-1));
    return ev;
  });
  if (pager && PAGES > 1) {
    pager.hidden = false;
    pager.querySelector('.prev').disabled = page === 1; pager.querySelector('.next').disabled = page === PAGES;
    pager.querySelector('.where').textContent = 'Page ' + page + ' of ' + PAGES;
  }
}
const pageFromUrl = () => new URLSearchParams(location.search).get('page');
function go(n) {                         // the page number lives in the URL (/?page=2), so Back and shared links work
  setPage(n); measure(); draw();
  const u = new URL(location.href); if (page === 1) u.searchParams.delete('page'); else u.searchParams.set('page', page);
  history.pushState(null, '', u); window.scrollTo(0, 0);
}
if (pager) {
  pager.querySelector('.prev').addEventListener('click', () => go(page - 1));
  pager.querySelector('.next').addEventListener('click', () => go(page + 1));
  addEventListener('popstate', () => { setPage(pageFromUrl()); measure(); draw(); });
}

/* ---------- layout ---------- */
let L = null, bgCache = {}, hot = -1, hotSrc = '', beta = 0, betaTarget = 0, wave = null;

function measure() {
  const W = root.clientWidth, mode = W < 760 ? 'narrow' : 'wide';
  home.dataset.mode = mode; home.style.minHeight = '';
  /* the wide page is one screen: if the column is taller than the window, scale it down to fit
     (to a point; a very short window scrolls). The narrow page scrolls like any list. */
  col.style.zoom = '';
  if (mode === 'wide') { const nat = col.getBoundingClientRect().height; if (nat > window.innerHeight) col.style.zoom = Math.max(.68, Math.floor((window.innerHeight - 1) / nat * 1000) / 1000); }
  const hr = home.getBoundingClientRect(), cr = col.getBoundingClientRect();
  const listRight = cr.right - hr.left;
  const rows = rowsEl.map(a => { const r = a.getBoundingClientRect(); return { y: (r.top + r.bottom) / 2 - hr.top, top: r.top - hr.top, bottom: r.bottom - hr.top }; });
  let H = Math.max(window.innerHeight, cr.bottom - hr.top);
  const nodes = CHAIN.map(n => ({ ...n }));
  const bands = [];
  let ax, ay, unit, rx = 0;
  if (mode === 'wide') {
    ay = 134; rx = W - 86;
    unit = Math.min(60, (H - ay - 74) / UNITS);
    if (unit < 15) { unit = 15; H = Math.ceil(ay + 74 + UNITS * unit); }
    ax = Math.round(listRight + 40 + (rx - 30 - listRight - 40) / 2);
    let T = 0; const Te = [];
    GAPS.forEach((g, i) => { if (g.brk) bands.push({ T: T + g.u * unit / 2, days: g.days, minor: g.minor }); T += g.u * unit; Te[i] = T; });
    nodes.forEach(n => { if (n.ei >= 0) n.T = Te[n.ei]; });
    fillHollow(nodes); chainX(nodes, unit / 7.2, Math.min(170, (rx - ax) - 60));
  } else {
    ax = W - 52; ay = (rows[0] ? rows[0].y : 200) - 46; unit = 44;
    nodes.forEach(n => { if (n.ei >= 0) n.T = rows[n.ei].y - ay; });
    GAPS.forEach((g, i) => { if (g.brk && !g.minor && i > 0) bands.push({ T: (rows[i - 1].bottom + rows[i].top) / 2 - ay, days: g.days }); });
    fillHollow(nodes); chainX(nodes, 3.4, 30);
  }
  home.style.minHeight = H + 'px';
  const ess = nodes.filter(n => n.ei >= 0), T0 = ess.length ? ess[0].T : 0, Tmax = ess.length ? ess[ess.length - 1].T : 1;
  nodes.forEach(n => { n.f = n.ei >= 0 ? FS[n.ei] : Tmax > T0 ? clamp((n.T - T0) / (Tmax - T0), 0, 1) : 0; });
  L = { W, H, mode, listRight, rows, nodes, ess, bands, ax, ay, unit, rx, T0, Tmax };
  plate.width = Math.round(W * DPR); plate.height = Math.round(H * DPR); plate.style.width = W + 'px'; plate.style.height = H + 'px';
  /* the constellation has a canvas of its own, cut to the proportions of the strip in an essay's
     margin (strip.js: 132 wide, head at 62,104, a window tall), so the browser can slide one into
     the other when an essay is opened (view-transition-name in style.css) */
  const stripT = GAPS.reduce((a, g, i) => a + (i ? g.u : 0), 1), k = unit / Math.min(44, (window.innerHeight - 168) / stripT);
  const reach = Math.max(...nodes.map(n => Math.abs(n.x))) + 34;
  const bx = Math.floor(ax - Math.max(62 * k, reach)), bw = Math.ceil(ax + Math.max(70 * k, reach)) - bx, by = Math.floor(ay - 104 * k);
  const bh = Math.ceil(Math.max(window.innerHeight * k, Tmax + 104 * k + unit * 1.5 + 24));
  L.box = { x: bx, y: by, w: bw, h: bh };
  line.width = Math.round(bw * DPR); line.height = Math.round(bh * DPR);
  line.style.left = bx + 'px'; line.style.top = by + 'px'; line.style.width = bw + 'px'; line.style.height = bh + 'px';
  bgCache = {};
}
const fOfT = T => L.Tmax > L.T0 ? clamp((T - L.T0) / (L.Tmax - L.T0), 0, 1) : 0;
/* how much of the diagram shows at page-x (it feathers away under the text column) */
function fadeX(x) { return L.mode === 'wide' ? sstep(L.listRight - 10, L.listRight + 130, x) : .38 + .62 * sstep(L.W - 190, L.W - 100, x); }

/* ---------- the static sheet: paper, wash, ruled lines, lettering ---------- */
let grainTiles = {};
function grainTile(th) {
  if (grainTiles[th]) return grainTiles[th];
  const s = 220, c = document.createElement('canvas'); c.width = c.height = s; const g = c.getContext('2d'), im = g.createImageData(s, s), d = im.data, R = rng(th === 'dark' ? 7 : 3);
  for (let i = 0; i < s * s; i++) { const v = R(), dark = v < .5; const a = Math.pow(Math.abs(v - .5) * 2, 2.6) * 150; const k = th === 'dark' ? (dark ? 0 : 200) : (dark ? 40 : 255); d[i * 4] = k; d[i * 4 + 1] = k; d[i * 4 + 2] = th === 'dark' ? k + 30 : k; d[i * 4 + 3] = a; }
  g.putImageData(im, 0, 0); return grainTiles[th] = c;
}
function washCanvas(th) {
  const P = PAL[th], sc = .5, w = Math.ceil(L.W * sc), h = Math.ceil(L.H * sc);
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), im = g.createImageData(w, h), d = im.data;
  const { ax, ay, T0, Tmax } = L, span = Math.max(1, Tmax - T0), narrow = L.mode === 'narrow';
  const fx = new Float32Array(w); for (let x = 0; x < w; x++) fx[x] = fadeX(x / sc);
  for (let y = 0; y < h; y++) {
    const T = y / sc - ay; if (T < -8) continue;
    const f = clamp((T - T0 * .3) / (span + T0 * .7), 0, 1);
    const W3 = P.wash, ca = f < .5 ? W3[0] : W3[1], cb = f < .5 ? W3[1] : W3[2], ct = f < .5 ? f * 2 : f * 2 - 1;
    const cr = lerp(ca[0], cb[0], ct), cg = lerp(ca[1], cb[1], ct), cbb = lerp(ca[2], cb[2], ct);
    const tail = 1 - .25 * sstep(Tmax, Tmax + 140, T);
    for (let x = 0; x < w; x++) {
      const X = x / sc - ax, n1 = fbm(x * .013, y * .013, 11, 3);
      const dd = (T - Math.abs(X)) * .7071 + (n1 - .5) * 16 - 3;
      if (dd <= -2 || fx[x] <= .002) continue;
      const n2 = fbm(x * .05 + 40, y * .05, 5, 2), n3 = vn(x * .9, y * .9, 2);
      const bloom = sstep(.52, .56, fbm(x * .008 + 9, y * .011 + 3, 23, 3)) * .05 + sstep(.55, .58, fbm(x * .02, y * .017, 31, 2)) * .035;
      let a = P.base + P.pool * (n1 - .5) * 2.2 + (n2 - .5) * .07 + bloom + P.rim * Math.exp(-Math.max(0, dd) / 5);
      a *= sstep(-2, 1.4, dd) * (.9 + .2 * n3) * tail * fx[x] * (narrow ? .8 : 1);
      const i = (y * w + x) * 4; d[i] = cr; d[i + 1] = cg; d[i + 2] = cbb; d[i + 3] = clamp(a, 0, 1) * 255;
    }
  }
  g.putImageData(im, 0, 0); return c;
}
/* a ruled pen line: steady, but the ink is never perfectly even */
function rule(c, x1, y1, x2, y2, w, col, a, seed) {
  const len = Math.hypot(x2 - x1, y2 - y1), n = Math.max(1, Math.round(len / 46)), R = rng(seed || 1);
  c.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n + .004;
    c.beginPath(); c.moveTo(lerp(x1, x2, t0), lerp(y1, y2, t0)); c.lineTo(lerp(x1, x2, t1), lerp(y1, y2, t1));
    c.lineWidth = w * (.78 + .5 * R()); c.strokeStyle = typeof col === 'function' ? col(lerp(x1, x2, (t0 + t1) / 2), a * (.8 + .3 * R())) : rgb(col, a * (.8 + .3 * R())); c.stroke();
  }
}
function arrow(c, x, y, ang, s, col, a) { c.save(); c.translate(x, y); c.rotate(ang); c.beginPath(); c.moveTo(0, 0); c.lineTo(-s, -s * .36); c.lineTo(-s * .72, 0); c.lineTo(-s, s * .36); c.closePath(); c.fillStyle = rgb(col, a); c.fill(); c.restore(); }
const F = (px, it) => `${it ? 'italic ' : ''}${px}px "EB Garamond", Garamond, Georgia, serif`;

function buildBg(th) {
  const P = PAL[th], { W, H, ax, ay, unit, mode, rx, Tmax } = L, wide = mode === 'wide';
  const cv = document.createElement('canvas'); cv.width = plate.width; cv.height = plate.height; const c = cv.getContext('2d'); c.scale(DPR, DPR);
  c.fillStyle = rgb(P.paper); c.fillRect(0, 0, W, H);
  c.imageSmoothingQuality = 'high'; c.drawImage(washCanvas(th), 0, 0, W, H);
  c.save(); c.globalAlpha = P.grain; c.fillStyle = c.createPattern(grainTile(th), 'repeat'); c.fillRect(0, 0, W, H); c.restore();
  const ink = P.ink, fadeInk = (x, a) => rgb(ink, a * fadeX(x));
  /* a thin field of stars inside the cone: this is a piece of sky */
  { const R = rng(29), n = Math.round((H - ay) * (wide ? .12 : .05));
    for (let i = 0; i < n; i++) { const T = 12 + R() * (H - ay - 20), x = ax + (R() * 2 - 1) * T * .96, r = .45 + Math.pow(R(), 3) * 1.1, a = (.18 + R() * .3) * fadeX(x);
      if (a < .02) continue; c.beginPath(); c.arc(x, ay + T, r, 0, TAU); c.fillStyle = rgb(ink, a); c.fill(); } }
  const left = wide ? L.listRight + 10 : ax - 46, right = wide ? rx - 26 : W;
  /* a few faint ruled verticals */
  if (wide) for (let k = -8; k <= 8; k++) { if (!k) continue; const x = ax + k * unit * 2; if (x < left + 30 || x > rx - 16) continue; rule(c, x, ay, x, H - 34, .5, fadeInk, .1, 50 + k); }
  /* axes */
  const top = wide ? 40 : Math.max(8, ay - 34);
  rule(c, ax, H - (wide ? 26 : 10), ax, top + 4, .8, ink, .5, 3); arrow(c, ax, top, -Math.PI / 2, 9, ink, .75);
  rule(c, left, ay, right - (wide ? 4 : 0), ay, .8, wide ? fadeInk : (x, a) => rgb(ink, a * sstep(ax - 60, ax - 20, x)), .5, 4);
  if (wide) arrow(c, right, ay, 0, 9, ink, .75);
  /* light cone: past edges ruled solid, future edges dashed */
  const reach = Math.max(H - ay, W);
  rule(c, ax, ay, ax - reach, ay + reach, 1.15, fadeInk, .86, 5);
  rule(c, ax, ay, ax + reach, ay + reach, 1.15, ink, .86, 6);
  c.save(); c.setLineDash([5, 5]); c.lineWidth = .7; c.strokeStyle = rgb(ink, .4);
  const up = ay - top + 4; c.beginPath(); c.moveTo(ax, ay); c.lineTo(ax - up, ay - up); c.moveTo(ax, ay); c.lineTo(ax + up, ay - up); c.stroke(); c.restore();
  /* lettering */
  c.fillStyle = rgb(ink, .78); c.textBaseline = 'alphabetic';
  if (wide) {
    c.font = F(17, 1); c.textAlign = 'left'; c.fillText('ct', ax + 10, top + 12);
    c.fillText('x', right - 12, ay - 10);
    c.font = F(15, 1); c.fillStyle = rgb(ink, .7); c.fillText('now', ax + 12, ay - 9);
    c.save(); c.translate(ax + 150, ay + 150); c.rotate(Math.PI / 4); c.font = F(13.5, 1); c.fillStyle = rgb(ink, .55); c.textAlign = 'center'; c.fillText('past light cone', 0, -8); c.restore();
    /* the date scale, broken where the months between essays are left out */
    rule(c, rx, ay, rx, ay + Tmax + unit * .55, .7, ink, .5, 8);
    c.font = F(12.5, 1); c.textAlign = 'left';
    let lastY = -99, lastYear = '';
    const tick = (T, label, year, strong) => {
      const y = ay + T; c.beginPath(); c.moveTo(rx - 5, y); c.lineTo(rx, y); c.lineWidth = .8; c.strokeStyle = rgb(ink, .6); c.stroke();
      if (y - lastY < 13) return; lastY = y;
      c.fillStyle = rgb(ink, strong ? .8 : .62); c.fillText(label, rx + 7, y + 4);
      if (year && year !== lastYear) { lastYear = year; c.save(); c.font = F(10.5); c.fillStyle = rgb(ink, .5); c.fillText(year, rx + 7, y - 9); c.restore(); }
    };
    tick(0, fShort(todayStr), String(now.getFullYear()), true);
    L.ess.forEach((n, i) => tick(n.T, fShort(ESS[i].date), ESS[i].date.slice(0, 4), false));
    c.font = F(13.5, 1); c.fillStyle = rgb(ink, .58); c.textAlign = 'right'; c.fillText('Fig. 1.  A worldline, drawn as the constellation Draco', rx - 16, H - 22);
    /* the key: the same stars as they lie in the sky, so the figure reads as a constellation */
    const sky = DRACO.map(([, ra, dec]) => { const r = 90 - dec, a = ra * 15 * Math.PI / 180; return [r * Math.cos(a), -r * Math.sin(a)]; });
    const rot = -.42 - Math.atan2(sky[13][1] - sky[0][1], sky[13][0] - sky[0][0]), cs = Math.cos(rot), sn = Math.sin(rot);
    const q = sky.map(p => [p[0] * cs - p[1] * sn, p[0] * sn + p[1] * cs]);
    const x0 = Math.min(...q.map(p => p[0])), x1 = Math.max(...q.map(p => p[0])), y0 = Math.min(...q.map(p => p[1])), y1 = Math.max(...q.map(p => p[1]));
    const kw = 168, kh = 104, ks = Math.min(kw / (x1 - x0), kh / (y1 - y0)), kx = rx - 40 - (x1 - x0) * ks, ky = H - 64 - (y1 - y0) * ks;
    if (ky > ay + 230 && kx > ax + 150) {
      const at = p => [kx + (p[0] - x0) * ks, ky + (p[1] - y0) * ks], pt = q.map(at);
      c.beginPath(); pt.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.moveTo(pt[3][0], pt[3][1]); c.lineTo(pt[0][0], pt[0][1]);   // the head is a lozenge of four
      c.lineWidth = .7; c.strokeStyle = rgb(ink, .5); c.stroke();
      pt.forEach((p, i) => {
        const n = L.nodes.find(m => m.ei >= 0 && Math.abs(m.u - i) < .01), r = lerp(3.1, 1.6, clamp((MAG[i] - 2.2) / 2.7, 0, 1));
        c.beginPath(); c.arc(p[0], p[1], r + 1, 0, TAU); c.fillStyle = rgb(P.paper); c.fill();
        c.beginPath(); c.arc(p[0], p[1], r, 0, TAU); c.fillStyle = n ? rgb(tintRGB(n.f, th)) : rgb(P.paper); c.fill(); c.lineWidth = .7; c.strokeStyle = rgb(ink, .8); c.stroke();
      });
      c.textAlign = 'left'; c.fillStyle = rgb(ink, .72); c.font = F(11.5);
      'DRACO'.split('').forEach((ch, i) => c.fillText(ch, kx - 2 + i * 13, ky - 30));
      c.font = F(13, 1); c.fillStyle = rgb(ink, .58); c.fillText('the Dragon, as it lies in the sky', kx - 2, ky - 14);
    }
  } else {
    c.font = F(13, 1); c.textAlign = 'right'; c.fillStyle = rgb(ink, .7); c.fillText('now', ax - 9, ay - 6);
    c.textAlign = 'left'; c.fillText('ct', ax + 7, top + 10);
  }
  return cv;
}
const getBg = th => bgCache[th] || (bgCache[th] = buildBg(th));

/* ---------- drawing the moving parts ---------- */
function boost(x, T) { const g = 1 / Math.sqrt(1 - beta * beta); return [L.ax + g * (x + beta * T), L.ay + g * (T + beta * x)]; }
function spline(p, per) {               // Catmull-Rom through p
  const out = [], n = p.length;
  for (let i = 0; i < n - 1; i++) {
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(n - 1, i + 2)];
    for (let k = 0; k < per; k++) { const t = k / per, t2 = t * t, t3 = t2 * t; out.push([.5 * (2 * b[0] + (c[0] - a[0]) * t + (2 * a[0] - 5 * b[0] + 4 * c[0] - d[0]) * t2 + (3 * b[0] - a[0] - 3 * c[0] + d[0]) * t3), .5 * (2 * b[1] + (c[1] - a[1]) * t + (2 * a[1] - 5 * b[1] + 4 * c[1] - d[1]) * t2 + (3 * b[1] - a[1] - 3 * c[1] + d[1]) * t3)]); }
  }
  out.push(p[n - 1]); return out;
}
function pen(c, p, close) { const s = spline(p, 8); c.beginPath(); s.forEach((q, i) => i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])); if (close) c.closePath(); c.stroke(); }
/* the dragon's body, drawn the way an atlas draws a constellation figure: a fine pen outline
   with a light wash of the age colour inside and a row of scale marks, tapering to the tail.
   The stars and the line that joins them sit on top. */
function ribbon(c, pts, wmax, P, wash, from) {
  const s = spline(pts, 12), n = s.length, acc = [0]; let len = 0;
  for (let i = 1; i < n; i++) { len += Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]); acc.push(len); }
  if (len < 40) return;
  const A = [], B = [], ws = []; let i0 = 0;
  for (let i = 0; i < n; i++) {
    if (acc[i] < from) { i0 = i + 1; continue; }
    const t = (acc[i] - from) / Math.max(1, len - from), a = s[Math.max(0, i - 1)], b = s[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], m = Math.hypot(dx, dy) || 1;
    const w = Math.max(.5, wmax * (.6 + .4 * sstep(0, .16, t)) * (1 - .9 * Math.pow(sstep(.2, 1, t), .85)));
    ws.push(w); A.push([s[i][0] - dy / m * w / 2, s[i][1] + dx / m * w / 2]); B.push([s[i][0] + dy / m * w / 2, s[i][1] - dx / m * w / 2]);
  }
  if (A.length < 3) return;
  const edge = q => q.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]));
  c.beginPath(); edge(A); for (let i = B.length - 1; i >= 0; i--) c.lineTo(B[i][0], B[i][1]); c.closePath();
  c.fillStyle = rgb(P.paper, .55); c.fill(); c.fillStyle = wash; c.fill();
  c.lineCap = 'round'; c.lineJoin = 'round';
  /* scale marks: shallow arcs across the back, only where there is room for them */
  c.lineWidth = .6; c.strokeStyle = rgb(P.ink, .3); let next = 8;
  for (let i = 1; i < A.length - 1; i++) {
    const d = acc[i + i0] - from; if (d < next) continue; next = d + Math.max(5, ws[i] * .62);
    if (ws[i] < 5.5) continue;
    const a = A[i], b = B[i], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, p = s[Math.min(n - 1, i + i0 + 2)], q = s[i + i0], dx = p[0] - q[0], dy = p[1] - q[1], m = Math.hypot(dx, dy) || 1;
    c.beginPath(); c.moveTo(a[0], a[1]); c.quadraticCurveTo(mx + dx / m * ws[i] * .55, my + dy / m * ws[i] * .55, b[0], b[1]); c.stroke();
  }
  c.lineWidth = 1; c.strokeStyle = rgb(P.ink, .78);
  c.beginPath(); edge(A); c.stroke(); c.beginPath(); edge(B); c.stroke();
}
/* the head, seen from above: snout at "now", skull at the newest star; outlined and washed to match */
const HEAD = {
  side: [[1, 0], [.96, .058], [.87, .1], [.76, .094], [.62, .12], [.48, .2], [.34, .285], [.2, .31], [.08, .25], [0, .15], [-.08, .1]],
  hornA: [[.24, .3], [.05, .4], [-.25, .475], [-.64, .45]], hornB: [[.12, .27], [-.03, .345], [-.27, .42], [-.64, .45]],
  eye: [[.43, .115], [.35, .185], [.25, .2], [.33, .135]], nostril: [.85, .06]
};
function head(c, P, tip, base, fill, line) {
  const ux = tip[0] - base[0], uy = tip[1] - base[1], vx = -uy, vy = ux, Lh = Math.hypot(ux, uy);
  const M = (p, sg) => [base[0] + ux * p[0] + vx * p[1] * sg, base[1] + uy * p[0] + vy * p[1] * sg];
  const path = pts => { const q = spline(pts, 7); q.forEach((r, i) => i ? c.lineTo(r[0], r[1]) : c.moveTo(r[0], r[1])); };
  const wob = (p, k) => [p[0], p[1] * (1 + (vn(k * 1.7, p[0] * 3, 41) - .5) * .12)];
  const ink = () => { c.fillStyle = rgb(P.paper, .55); c.fill(); c.fillStyle = fill; c.fill(); c.lineWidth = 1; c.lineJoin = 'round'; c.strokeStyle = line; c.stroke(); };
  for (const sg of [1, -1]) { c.beginPath(); path([...HEAD.hornA.map(p => M(p, sg)), ...HEAD.hornB.slice().reverse().map(p => M(p, sg))]); c.closePath(); ink(); }
  c.beginPath(); path([...HEAD.side.map((p, k) => M(wob(p, k), 1)), ...HEAD.side.slice().reverse().map((p, k) => M(wob(p, k + 20), -1))]); c.closePath(); ink();
  c.fillStyle = line;
  for (const sg of [1, -1]) { c.beginPath(); path(HEAD.eye.map(p => M(p, sg))); c.closePath(); c.fill(); const n = M(HEAD.nostril, sg); c.beginPath(); c.arc(n[0], n[1], Math.max(.7, Lh * .018), 0, TAU); c.fill(); }
}
function wavy(c, x0, x1, y) { c.beginPath(); for (let x = x0; x <= x1; x += 3) { const yy = y + Math.sin(x / 7.5) * 1.9; x === x0 ? c.moveTo(x, yy) : c.lineTo(x, yy); } }

function draw() {
  if (!L) return;
  const c = ctx, P = PAL[theme], { W, H, ax, ay, mode, nodes, rows } = L, wide = mode === 'wide';
  c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(getBg(theme), 0, 0); c.setTransform(DPR, 0, 0, DPR, 0, 0);
  const pos = nodes.map(n => boost(n.x, n.T));
  const lx = wide ? L.listRight + 12 : L.listRight + 3;
  /* hairline leaders from each list row to its event */
  nodes.forEach((n, k) => {
    if (n.ei < 0) return; const r = rows[n.ei], p = pos[k], isHot = n.ei === hot, t = tintRGB(n.f, theme);
    c.beginPath(); c.moveTo(lx, r.y); c.lineTo(p[0], p[1]); c.lineWidth = isHot ? 1.2 : .6; c.strokeStyle = isHot ? rgb(t, .95) : rgb(t, theme === 'dark' ? .38 : .34); c.stroke();
    c.beginPath(); c.arc(lx, r.y, isHot ? 2.2 : 1.3, 0, TAU); c.fillStyle = rgb(t, isHot ? 1 : .7); c.fill();
  });
  /* under a boost, each event slides along its hyperbola */
  const ab = Math.abs(beta);
  if (ab > .004) {
    c.setLineDash([1.5, 3.5]); c.lineWidth = .7; const b0 = beta;
    nodes.forEach(n => { if (n.ei < 0) return; c.beginPath(); for (let k = -10; k <= 10; k++) { beta = k * .013; const q = boost(n.x, n.T); k === -10 ? c.moveTo(q[0], q[1]) : c.lineTo(q[0], q[1]); } c.strokeStyle = rgb(tintRGB(n.f, theme), Math.min(.5, ab * 6)); c.stroke(); });
    beta = b0; c.setLineDash([]);
    if (wide) { c.font = F(14, 1); c.fillStyle = rgb(P.ink, Math.min(.62, ab * 9)); c.textAlign = 'right'; c.fillText('β = ' + (beta < 0 ? '−' : '+') + ab.toFixed(3), ax - 14, ay - 9); }
  }
  /* the dragon and its stars, on their own canvas (#line), so that opening an essay can slide
     them into the margin */
  const g = lctx, B = L.box;
  g.setTransform(DPR, 0, 0, DPR, -B.x * DPR, -B.y * DPR); g.clearRect(B.x, B.y, B.w, B.h);
  const lastN = nodes[nodes.length - 1], prevN = nodes[nodes.length - 2] || { x: 0, T: 0 };
  const ext = wide ? Math.min(L.unit * 1.1, H - 30 - ay - lastN.T) : Math.min(46, H - 12 - ay - lastN.T);
  const pts = [boost(0, 0), ...pos]; if (ext > 8) { pts.push(boost(lastN.x + clamp((lastN.x - prevN.x) * .5, -ext * .5, ext * .5), lastN.T + ext * .55), boost(lastN.x + clamp((lastN.x - prevN.x) * .5, -ext * .5, ext * .5) * .7, lastN.T + ext)); }
  /* the skull reaches just past the newest star, unless that star is a long way down (a page of old essays) */
  const d0 = pos.length ? Math.hypot(pos[0][0] - pts[0][0], pos[0][1] - pts[0][1]) : 0;
  const hk = d0 ? Math.min(1.22, (wide ? 72 : 56) / d0) : 0, headLen = d0 * hk;
  const wash = g.createLinearGradient(0, ay, 0, ay + L.Tmax + Math.max(0, ext));
  for (let k = 0; k <= 4; k++) wash.addColorStop(k / 4, rgb(tintRGB(fOfT(lerp(0, L.Tmax + Math.max(0, ext), k / 4)), theme), theme === 'dark' ? .42 : .3));
  const pen = rgb(P.ink, .78);
  ribbon(g, pts, wide ? 17 : 10, P, wash, headLen * .82);
  if (pos.length) head(g, P, pts[0], [pts[0][0] + (pos[0][0] - pts[0][0]) * hk, pts[0][1] + (pos[0][1] - pts[0][1]) * hk], wash, pen);
  /* the line that joins the stars, as on a star chart */
  g.beginPath(); pos.forEach((p, k) => k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]));
  g.lineWidth = .8; g.strokeStyle = rgb(P.ink, .55); g.stroke();
  g.textBaseline = 'alphabetic';
  nodes.forEach((n, k) => {
    const p = pos[k], t = tintRGB(n.f, theme), isHot = n.ei >= 0 && n.ei === hot;
    if (n.ei < 0) { g.beginPath(); g.arc(p[0], p[1], 3.6, 0, TAU); g.fillStyle = rgb(P.paper); g.fill(); g.lineWidth = .9; g.strokeStyle = rgb(P.ink, .7); g.stroke(); }
    else {
      const R = (wide ? 4.7 : 4.2) + (isHot ? 1.2 : 0);
      const hg = g.createRadialGradient(p[0], p[1], 1, p[0], p[1], R * (theme === 'dark' ? 4.6 : 3.8)); hg.addColorStop(0, rgb(t, theme === 'dark' ? .5 : .42)); hg.addColorStop(.45, rgb(t, .16)); hg.addColorStop(1, rgb(t, 0));
      g.fillStyle = hg; g.beginPath(); g.arc(p[0], p[1], R * 4.6, 0, TAU); g.fill();
      g.beginPath(); g.arc(p[0], p[1], R + 1.8, 0, TAU); g.fillStyle = rgb(P.paper); g.fill();
      g.beginPath(); g.arc(p[0], p[1], R, 0, TAU); g.fillStyle = rgb(t); g.fill(); g.lineWidth = .9; g.strokeStyle = rgb(P.ink, theme === 'dark' ? .9 : .85); g.stroke();
      if (isHot) { g.beginPath(); g.arc(p[0], p[1], R + 5.5, 0, TAU); g.lineWidth = 1.2; g.strokeStyle = rgb(t); g.stroke(); }
    }
    if (n.letter) {
      const prev = pos[k - 1] || pts[0], nxt = pos[k + 1] || p, side = (prev[0] + nxt[0]) / 2 > p[0] + 1 ? -1 : 1;
      g.font = F(wide ? 16 : 14, 1); g.textAlign = side > 0 ? 'left' : 'right'; g.fillStyle = rgb(P.ink, n.ei < 0 ? .5 : .82);
      if (k === 0) { g.textAlign = 'left'; g.fillText(n.letter, p[0] + headLen * .5 + (wide ? 9 : 2), p[1] + (wide ? 16 : 20)); }
      else g.fillText(n.letter, p[0] + side * (wide ? 15 : 11), p[1] + 5);
    }
  });
  /* the breaks in the time axis: a nick in the date scale with the length of the gap beside it.
     They stay on the scale, so nothing cuts across the dragon */
  if (wide) L.bands.forEach(b => {
    const y = ay + b.T, x0 = L.rx - 11, x1 = L.rx + (b.minor ? 11 : 16);
    c.save(); wavy(c, x0, x1, y - 4.5); for (let x = x1; x >= x0; x -= 3) c.lineTo(x, y + 4.5 + Math.sin(x / 7.5) * 1.9); c.closePath(); c.fillStyle = rgb(P.paper); c.fill();
    c.lineWidth = .8; c.strokeStyle = rgb(P.ink, .62); wavy(c, x0, x1, y - 4.5); c.stroke(); wavy(c, x0, x1, y + 4.5); c.stroke(); c.restore();
    if (!b.minor) { c.font = F(13, 1); c.textAlign = 'right'; c.fillStyle = rgb(P.ink, .72); c.fillText(b.days + ' days', L.rx - 18, y + 4); }
  });
  /* the wet edge of the theme wash */
  if (wave) {
    const r = wave.r, ox = wave.ox, oy = wave.oy, dia = rr => { c.beginPath(); c.moveTo(ox, oy - rr); c.lineTo(ox + rr, oy); c.lineTo(ox, oy + rr); c.lineTo(ox - rr, oy); c.closePath(); };
    c.save(); c.lineJoin = 'round'; const k = 1 - wave.p;
    if (r > 60) { dia(r - 34); c.lineWidth = 62; c.strokeStyle = rgb(P.wave, .13 * k + .03); c.stroke(); }
    if (r > 20) { dia(r - 9); c.lineWidth = 17; c.strokeStyle = rgb(P.wave, .26 * k + .05); c.stroke(); }
    c.restore();
  }
  /* DOM: event targets and the label of the hovered event */
  nodes.forEach((n, k) => { if (n.ei >= 0) evEl[n.ei].style.transform = `translate(${pos[k][0] - 15}px,${pos[k][1] - 15}px)`; });
  if (hot >= 0 && hotSrc === 'event') {
    const k = nodes.findIndex(n => n.ei === hot), p = pos[k], e = ESS[hot];
    tipEl.innerHTML = ''; tipEl.append(e.title); const sm = document.createElement('small'); sm.textContent = fMed(e.date); tipEl.append(sm);
    tipEl.style.setProperty('--tl', rgb(tintRGB(nodes[k].f, 'light'))); tipEl.style.setProperty('--td', rgb(tintRGB(nodes[k].f, 'dark')));
    const tw = tipEl.offsetWidth, leftSide = p[0] + 22 + tw > W - 8;
    tipEl.style.transform = `translate(${leftSide ? p[0] - 22 - tw : p[0] + 22}px,${p[1] - 18}px)`; tipEl.classList.add('on');
  } else tipEl.classList.remove('on');
}

/* ---------- one animation loop, running only while something moves ---------- */
let raf = 0;
function kick() { if (!raf && !document.hidden) raf = requestAnimationFrame(frame); }
function frame(t) {
  raf = 0; let again = false;
  if (hot < 0 || hotSrc !== 'event') { const d = betaTarget - beta; if (Math.abs(d) > 2e-4) { beta += d * .13; again = true; } else beta = betaTarget; }
  if (wave) { const p = clamp((t - wave.t0) / wave.dur, 0, 1); wave.p = p; wave.r = wave.R * ease(p); if (p >= 1) wave = null; again = true; }
  draw(); if (again) kick();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) kick(); });
const ease = p => 1 - Math.pow(1 - p, 2.2);

function setHot(i, src) {
  if (i === hot) return; if (hot >= 0 && rowsEl[hot]) rowsEl[hot].classList.remove('hot');
  hot = i; hotSrc = src || ''; if (hot >= 0 && src === 'event') rowsEl[hot].classList.add('hot'); kick();
}
/* the pointer's horizontal position is a small Lorentz boost (mouse only; frozen over a target) */
if (!reduced) {
  window.addEventListener('pointermove', ev => {
    if (ev.pointerType !== 'mouse' || !L || L.mode !== 'wide') return;
    const x = ev.pageX, y = ev.pageY;
    betaTarget = x > L.listRight + 30 && y > 70 ? .1 * clamp((x - L.ax) / ((L.W - L.listRight) / 2), -1, 1) : 0; kick();
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { betaTarget = 0; kick(); });
  window.addEventListener('blur', () => { betaTarget = 0; kick(); });
}

/* ---------- theme (theme.js runs the switch; the wash opens from the dragon's head) ---------- */
window.themeOrigin = () => { if (!L) return null; const r = home.getBoundingClientRect(); return [L.ax + r.left, L.ay + r.top]; };
addEventListener('themewillchange', ev => { if (L) getBg(ev.detail.theme); });   // paint the other sheet before the wave starts
addEventListener('themechange', ev => { theme = ev.detail.theme; draw(); });
addEventListener('themewave', ev => { const d = ev.detail, hr = home.getBoundingClientRect(); wave = { t0: performance.now(), dur: d.dur, R: d.R, ox: d.ox - hr.left, oy: d.oy - hr.top, r: 0, p: 0 }; kick(); });

let rz = 0;
addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { measure(); draw(); }, 80); });

/* ---------- start ---------- */
function start() { setPage(pageFromUrl()); measure(); draw(); setTimeout(() => { if (L) getBg(theme === 'dark' ? 'light' : 'dark'); }, 400); }
const fonts = document.fonts && document.fonts.load ? Promise.all([document.fonts.load('16px "EB Garamond"'), document.fonts.load('italic 16px "EB Garamond"')]) : Promise.resolve();
Promise.race([fonts, new Promise(r => setTimeout(r, 1200))]).then(start, start);
})();
