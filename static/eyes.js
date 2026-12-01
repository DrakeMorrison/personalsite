/* Home-page background dragon: its pupil follows the pointer, and so does its tint. The glyph
   is filled with a pale red-to-blue gradient whose blue end turns to face the pointer: the
   side coming toward you is blueshifted, the far side redshifted. */
(() => {
const eye = document.getElementById("dragon-eye");
const pupil = document.getElementById("dragon-pupil");
if (!eye || !pupil) return;
// rest position and reach, in the glyph's 64-unit viewBox
const cx = 23.4, cy = 13.6, rx = 1.25, ry = 0.7;
let tx = 0, ty = 0, x = 0, y = 0, raf = 0;
const grad = document.getElementById("dragon-shift");
const svg = eye.ownerSVGElement;
const REST = [-0.67, -0.74]; // blue toward the head when nobody is pointing
let gtx = REST[0], gty = REST[1], gx = gtx, gy = gty;
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
function draw() {
x += (tx - x) * 0.25;
y += (ty - y) * 0.25;
gx += (gtx - gx) * 0.12;
gy += (gty - gy) * 0.12;
if (still || (Math.abs(tx - x) < 0.001 && Math.abs(ty - y) < 0.001 && Math.abs(gtx - gx) < 0.002 && Math.abs(gty - gy) < 0.002)) { x = tx; y = ty; gx = gtx; gy = gty; raf = 0; }
else raf = requestAnimationFrame(draw);
pupil.setAttribute("cx", (cx + x * rx).toFixed(3));
pupil.setAttribute("cy", (cy + y * ry).toFixed(3));
if (grad) {
const n = Math.hypot(gx, gy) || 1, ux = gx / n * 30, uy = gy / n * 30;
grad.setAttribute("x1", (32 - ux).toFixed(2)); grad.setAttribute("y1", (32 - uy).toFixed(2));
grad.setAttribute("x2", (32 + ux).toFixed(2)); grad.setAttribute("y2", (32 + uy).toFixed(2));
}
}
function look(px, py) {
const r = eye.getBoundingClientRect();
const dx = px - (r.left + r.width / 2), dy = py - (r.top + r.height / 2);
const d = Math.hypot(dx, dy) || 1;
const k = Math.min(1, d / (r.width * 4));
tx = dx / d * k;
ty = dy / d * k;
const b = svg.getBoundingClientRect();
const bx = px - (b.left + b.width / 2), by = py - (b.top + b.height / 2), bd = Math.hypot(bx, by);
if (bd > 8) { gtx = bx / bd; gty = by / bd; }
if (!raf) raf = requestAnimationFrame(draw);
}
addEventListener("pointermove", e => look(e.clientX, e.clientY), { passive: true });
addEventListener("pointerdown", e => look(e.clientX, e.clientY), { passive: true });
document.documentElement.addEventListener("pointerleave", () => { tx = ty = 0; gtx = REST[0]; gty = REST[1]; if (!raf) raf = requestAnimationFrame(draw); });
})();
