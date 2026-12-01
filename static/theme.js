/* The theme switch, on every page. The light theme is the redshift, the dark one the blueshift.
   The new sheet is revealed inside a 45-degree diamond (a light cone, seen in a spacetime
   diagram) that opens from the dragon: the head of the worldline on the home page and in an
   essay's margin, the header mark elsewhere. Under a second, and the page stays
   usable throughout. Needs the View Transitions API; without it, or for visitors who ask for
   reduced motion, the theme simply changes. The choice is remembered (THEME_INIT in build.py
   reads it before first paint). Pages can listen for themewillchange / themechange / themewave. */
(() => {
const root = document.documentElement, btn = document.getElementById("theme");
if (!btn) return;
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const current = () => root.dataset.theme === "dark" ? "dark" : "light";
const tell = (name, detail) => dispatchEvent(new CustomEvent(name, { detail }));
const ease = p => 1 - Math.pow(1 - p, 2.2);

function label() {
const dark = current() === "dark";
btn.querySelector(".lbl").textContent = dark ? "Redshift" : "Blueshift";
btn.setAttribute("aria-label", dark ? "Switch to the light (redshift) theme" : "Switch to the dark (blueshift) theme");
}
function apply(to) {
if (to === "dark") root.dataset.theme = "dark"; else delete root.dataset.theme;
try { localStorage.setItem("theme", to); } catch (e) {}
label();
tell("themechange", { theme: to });
}
function origin() {
const own = window.themeOrigin && window.themeOrigin();
if (own) return own;
const el = document.querySelector("[data-theme-origin]") || document.querySelector(".site-head .dragon") || btn;
const r = el.getBoundingClientRect(), at = (el.dataset.themeOrigin || "0.5,0.5").split(",").map(Number);
return [r.left + r.width * at[0], r.top + r.height * at[1]];
}

btn.addEventListener("click", () => {
const to = current() === "dark" ? "light" : "dark";
if (reduced || !document.startViewTransition) { apply(to); return; }
tell("themewillchange", { theme: to });
const [ox, oy] = origin(), R = Math.max(ox, innerWidth - ox) + Math.max(oy, innerHeight - oy) + 8, dur = 820;
root.classList.add("theming"); // scopes the view-transition styles to this switch (style.css)
const vt = document.startViewTransition(() => apply(to));
vt.finished.finally(() => root.classList.remove("theming"));
vt.ready.then(() => {
const frames = [];
for (let k = 0; k <= 16; k++) {
const r = R * ease(k / 16);
frames.push({ clipPath: `polygon(${ox}px ${oy - r}px, ${ox + r}px ${oy}px, ${ox}px ${oy + r}px, ${ox - r}px ${oy}px)` });
}
root.animate(frames, { duration: dur, easing: "linear", fill: "both", pseudoElement: "::view-transition-new(root)" });
tell("themewave", { ox, oy, R, dur });
}).catch(() => {});
});
label();
})();
