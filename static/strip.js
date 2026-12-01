/* Essay pages: the worldline in the left margin. The same dragon as the home page (the
   fourteen essays this one is listed with, as stars on Draco's line, tinted by age), drawn small
   and fixed beside the text, with this essay's star ringed. It shares a view-transition-name with
   the home page's #line, so opening an essay slides the dragon from the diagram to here. The other stars are links. build.py
   works out the positions and colours (window.STRIP); this only draws them. Hidden where there
   is no margin to put it in (see #strip in style.css). */
(() => {
const D = window.STRIP, cv = document.getElementById("strip"), nav = document.getElementById("stripnav"), tip = document.getElementById("striptip");
if (!D || !cv || !nav) return;
const c = cv.getContext("2d"), root = document.documentElement, TAU = Math.PI * 2, W = 132, CX = 62, TOP = 104;
const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const links = D.ess.map((e, i) => {
const a = document.createElement("a");
a.href = e.url;
a.setAttribute("aria-label", e.title + ", " + e.date);
if (i === D.cur) a.setAttribute("aria-current", "page");
const show = () => { if (!tip) return; tip.textContent = e.title; tip.style.top = a.style.top; tip.classList.add("on"); };
const hide = () => tip && tip.classList.remove("on");
a.addEventListener("pointerenter", show); a.addEventListener("pointerleave", hide);
a.addEventListener("focus", show); a.addEventListener("blur", hide);
nav.appendChild(a);
return a;
});
function spline(p, per) { // Catmull-Rom through p
const out = [], n = p.length;
for (let i = 0; i < n - 1; i++) {
const a = p[Math.max(0, i - 1)], b = p[i], d = p[i + 1], e = p[Math.min(n - 1, i + 2)];
for (let k = 0; k < per; k++) { const t = k / per, t2 = t * t, t3 = t2 * t; out.push([0, 1].map(j => .5 * (2 * b[j] + (d[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * d[j] - e[j]) * t2 + (3 * b[j] - a[j] - 3 * d[j] + e[j]) * t3))); }
}
out.push(p[n - 1]);
return out;
}
let head = null;
function draw() {
if (getComputedStyle(cv).display === "none") { head = null; return; }
const h = innerHeight, dpr = Math.min(2, devicePixelRatio || 1), dark = root.dataset.theme === "dark";
const st = getComputedStyle(root), ink = st.getPropertyValue("--ink").trim(), paper = st.getPropertyValue("--bg").trim();
cv.width = Math.round(W * dpr); cv.height = Math.round(h * dpr); cv.style.width = W + "px"; cv.style.height = h + "px";
c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, h);
const nodes = D.nodes, total = nodes[nodes.length - 1].T, sc = Math.min(44, (h - 64 - TOP) / total), key = dark ? "td" : "tl";
/* sideways: Draco's own offsets, but never steeper than the light cone */
let x = 0, pT = 0, pL = 0;
const pos = nodes.map(n => { const dT = (n.T - pT) * sc; x += clamp((n.lat - pL) * sc / 7, -.82 * dT, .82 * dT); pT = n.T; pL = n.lat; return [x, n.T * sc]; });
const m = Math.max(1, ...pos.map(p => Math.abs(p[0]) / 44));
pos.forEach(p => { p[0] = CX + p[0] / m; p[1] += TOP; });
const end = pos[pos.length - 1][1], lit = nodes.filter(n => n.ei >= 0);
head = [CX, TOP];
/* a breath of the cone, in this page's colours */
const g = c.createLinearGradient(0, TOP, 0, end + 70);
g.addColorStop(0, lit[0][key]); g.addColorStop(.8, lit[lit.length - 1][key]); g.addColorStop(1, "transparent");
c.save(); c.globalAlpha = dark ? .26 : .17;
c.beginPath(); c.moveTo(CX, TOP); c.lineTo(CX - (h - TOP), h); c.lineTo(CX + (h - TOP), h); c.closePath(); c.fillStyle = g; c.fill();
c.globalAlpha = 1; c.globalCompositeOperation = "destination-in";
const fade = c.createLinearGradient(0, 0, W, 0); fade.addColorStop(0, "transparent"); fade.addColorStop(.22, "#000"); fade.addColorStop(.6, "#000"); fade.addColorStop(1, "transparent");
c.fillStyle = fade; c.fillRect(0, 0, W, h); c.restore();
c.lineCap = "round"; c.strokeStyle = ink;
const edge = (sx, a) => { const eg = c.createLinearGradient(CX, 0, CX + sx * (W - CX), 0); eg.addColorStop(0, ink); eg.addColorStop(1, "transparent"); c.globalAlpha = a; c.strokeStyle = eg; c.lineWidth = .8; c.beginPath(); c.moveTo(CX, TOP); c.lineTo(CX + sx * 70, TOP + 70); c.stroke(); };
edge(1, .55); edge(-1, .55);
c.strokeStyle = ink; c.globalAlpha = .28; c.lineWidth = .6; c.beginPath(); c.moveTo(CX, TOP - 24); c.lineTo(CX, end + 30); c.stroke();
c.globalAlpha = .5; c.fillStyle = ink; c.beginPath(); c.moveTo(CX, TOP - 30); c.lineTo(CX - 2.4, TOP - 23); c.lineTo(CX + 2.4, TOP - 23); c.closePath(); c.fill();
/* the body: a pale ribbon with a fine outline, tapering to the tail, and a small head at "now" */
const s = spline([[CX, TOP], ...pos, [pos[pos.length - 1][0], Math.min(h - 8, end + 26)]], 10), A = [], Bq = [];
for (let i = 0; i < s.length; i++) {
const a = s[Math.max(0, i - 1)], b = s[Math.min(s.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], q = Math.hypot(dx, dy) || 1, w = lerp(3.4, .5, Math.pow(i / s.length, 1.3));
A.push([s[i][0] - dy / q * w, s[i][1] + dx / q * w]); Bq.push([s[i][0] + dy / q * w, s[i][1] - dx / q * w]);
}
c.beginPath(); A.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); for (let i = Bq.length - 1; i >= 0; i--) c.lineTo(Bq[i][0], Bq[i][1]); c.closePath();
c.fillStyle = paper; c.globalAlpha = .6; c.fill(); c.fillStyle = g; c.globalAlpha = dark ? .5 : .38; c.fill();
c.globalAlpha = .78; c.lineWidth = .9; c.strokeStyle = ink; c.stroke();
c.beginPath(); c.moveTo(CX, TOP - 2); c.quadraticCurveTo(CX + 8, TOP + 9, CX + 3, TOP + 19); c.lineTo(CX - 3, TOP + 19); c.quadraticCurveTo(CX - 8, TOP + 9, CX, TOP - 2); c.closePath();
c.fillStyle = paper; c.globalAlpha = .7; c.fill(); c.fillStyle = lit[0][key]; c.globalAlpha = dark ? .5 : .38; c.fill(); c.globalAlpha = .78; c.stroke();
c.globalAlpha = .5; c.lineWidth = .7; c.beginPath(); pos.forEach((p, k) => k ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.stroke();
c.globalAlpha = 1;
nodes.forEach((n, k) => {
if (n.ei < 0) return;
const [px, py] = pos[k], on = n.ei === D.cur, R = on ? 5 : 3.3;
if (on) { const hg = c.createRadialGradient(px, py, 1, px, py, 22); hg.addColorStop(0, n[key]); hg.addColorStop(1, "transparent"); c.globalAlpha = .5; c.fillStyle = hg; c.beginPath(); c.arc(px, py, 22, 0, TAU); c.fill(); c.globalAlpha = 1; }
c.beginPath(); c.arc(px, py, R + 1.3, 0, TAU); c.fillStyle = paper; c.fill();
c.beginPath(); c.arc(px, py, R, 0, TAU); c.fillStyle = n[key]; c.fill(); c.lineWidth = .7; c.strokeStyle = ink; c.globalAlpha = .8; c.stroke(); c.globalAlpha = 1;
if (on) {
c.beginPath(); c.arc(px, py, R + 4.6, 0, TAU); c.lineWidth = 1.2; c.strokeStyle = n[key]; c.stroke();
c.font = 'italic 13px "EB Garamond", Garamond, Georgia, serif'; c.textAlign = "left"; c.fillStyle = ink; c.globalAlpha = .72; c.fillText(D.ess[n.ei].day, px + 14, py + 4); c.globalAlpha = 1;
}
links[n.ei].style.left = (px - 9) + "px"; links[n.ei].style.top = (py - 9) + "px";
});
c.font = 'italic 13px "EB Garamond", Garamond, Georgia, serif'; c.textAlign = "left"; c.fillStyle = ink; c.globalAlpha = .6; c.fillText("now", CX + 8, TOP - 9); c.globalAlpha = 1;
}
/* the theme wash opens from the head of the line */
window.themeOrigin = () => { if (!head) return null; const r = cv.getBoundingClientRect(); return [r.left + head[0], r.top + head[1]]; };
addEventListener("themechange", draw);
let rz = 0;
addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(draw, 80); });
draw();
if (document.fonts && document.fonts.ready) document.fonts.ready.then(draw);
})();
