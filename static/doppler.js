/* Doppler-shifted text. Scroll, and the words coming toward you (entering the viewport) shift
   blue while the ones leaving shift red, more strongly the faster you go. Stop, and they are
   plain ink again. One fixed overlay with a blend mode (see .doppler in style.css); no text
   is touched. Off for visitors who ask for reduced motion. */
(() => {
if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
const el = document.createElement("div");
el.className = "doppler";
el.setAttribute("aria-hidden", "true");
document.body.appendChild(el);
const FULL = 2.2; // px per ms of scrolling that gives the full shift
let lastY = scrollY, lastT = performance.now(), level = 0, target = 0, raf = 0;
function tick(now) {
if (now - lastT > 90) target = 0; // scrolling has stopped
level += (target - level) * (target > level ? 0.35 : 0.09);
if (level < 0.01 && target === 0) { level = 0; el.classList.remove("on"); raf = 0; return; }
el.style.opacity = (level * 0.9).toFixed(3);
el.classList.add("on");
raf = requestAnimationFrame(tick);
}
addEventListener("scroll", () => {
const now = performance.now(), dy = scrollY - lastY, dt = Math.max(8, now - lastT);
lastY = scrollY; lastT = now;
if (!dy) return;
target = Math.min(1, Math.abs(dy) / dt / FULL);
el.classList.toggle("up", dy < 0);
if (!raf) raf = requestAnimationFrame(tick);
}, { passive: true });
})();
