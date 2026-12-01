/* Pages through the home page's essay list. The whole list is in the HTML; this shows one
   page of it at a time and keeps the page number in the URL (/?page=2), so the back button
   and shared links work. With fewer essays than one page holds, it does nothing. */
(() => {
const list = document.querySelector("ol.essays");
const nav = document.querySelector(".pager");
if (!list || !nav) return;
const items = [...list.children];
const per = +list.dataset.perPage || 15;
const pages = Math.ceil(items.length / per);
if (pages < 2) return;
const prev = nav.querySelector(".prev"), next = nav.querySelector(".next"), where = nav.querySelector(".where");
const clamp = n => Math.min(pages, Math.max(1, n | 0 || 1));
const fromUrl = () => clamp(new URLSearchParams(location.search).get("page"));
let page = 0;

function show(n) {
page = clamp(n);
items.forEach((li, i) => { li.hidden = Math.floor(i / per) !== page - 1; });
prev.disabled = page === 1;
next.disabled = page === pages;
where.textContent = "Page " + page + " of " + pages;
}

function go(n) {
show(n);
const u = new URL(location.href);
if (page === 1) u.searchParams.delete("page"); else u.searchParams.set("page", page);
u.hash = "essays";
history.pushState(null, "", u);
document.getElementById("essays").scrollIntoView({ block: "start" });
}

prev.addEventListener("click", () => go(page - 1));
next.addEventListener("click", () => go(page + 1));
addEventListener("popstate", () => show(fromUrl()));
nav.hidden = false;
show(fromUrl());
})();
