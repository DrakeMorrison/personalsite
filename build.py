#!/usr/bin/env python3
"""Static site generator for drakemorrison.net.

    python3 build.py            # render posts/, pages/, static/ -> docs/
    python3 build.py --serve    # then preview at http://localhost:8000/
    python3 build.py --check    # validate frontmatter, links, archives, images
    python3 build.py --proof    # also write docs/_proof/dropcaps.html
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import html
import json
import math
import re
import shutil
import subprocess
import sys
import xml.etree.ElementTree as ET
from dataclasses import dataclass, field
from pathlib import Path

import markdown
import yaml
from bs4 import BeautifulSoup, NavigableString, Tag
from PIL import Image

ROOT = Path(__file__).resolve().parent
SITE_URL = "https://drakemorrison.net"
SITE_NAME = "Drake Morrison"
AUTHOR = "Drake Morrison"
REPO = "DrakeMorrison/personalsite"
OUT = ROOT / "docs"
POSTS = ROOT / "posts"
PAGES = ROOT / "pages"
STATIC = ROOT / "static"
SRC_ASSETS = ROOT / "src-assets"
ARCHIVE_FILE = ROOT / "archive.json"
MAX_IMAGE_WIDTH = 1400
WPM = 250
EXTERNAL_NEW_TAB = False
LATIN_RANGE = ("U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,"
               "U+2000-206F,U+2074,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD")

written: set[Path] = set()
warnings: list[str] = []


def warn(msg: str) -> None:
    warnings.append(msg)
    print("warning:", msg, file=sys.stderr)


# ----------------------------------------------------------------------------- documents

@dataclass
class Doc:
    slug: str
    kind: str  # "post" | "page"
    title: str
    date: dt.date | None
    updated: dt.date | None
    description: str
    body_md: str
    meta: dict
    canonical: str = ""
    draft: bool = False
    tags: list[str] = field(default_factory=list)
    dropcap: bool = True
    template: str = "post"
    title_html: str = ""
    body_html: str = ""
    text: str = ""
    words: int = 0
    minutes: int = 0
    has_dropcap: bool = False
    images: list[str] = field(default_factory=list)
    math: list[tuple[str, bool]] = field(default_factory=list)  # (tex, display) in body order
    math_html: list[str] = field(default_factory=list)

    @property
    def has_math(self) -> bool:
        return bool(self.math)

    @property
    def url(self) -> str:
        if self.kind == "post":
            return f"/essays/{self.slug}/"
        return "/" if self.slug == "index" else f"/{self.slug}/"

    @property
    def out_path(self) -> Path:
        return OUT / self.url.strip("/") / "index.html"


def to_date(v) -> dt.date | None:
    if v is None or v == "":
        return None
    if isinstance(v, dt.datetime):
        return v.date()
    if isinstance(v, dt.date):
        return v
    return dt.date.fromisoformat(str(v)[:10])


def load_doc(path: Path, kind: str) -> Doc:
    raw = path.read_text(encoding="utf-8")
    m = re.match(r"^---\n(.*?)\n---\n?", raw, re.S)
    if not m:
        raise SystemExit(f"{path}: missing frontmatter")
    meta = yaml.safe_load(m.group(1)) or {}
    body = raw[m.end():]
    for key in ("title", "description"):
        if not meta.get(key):
            raise SystemExit(f"{path}: frontmatter needs '{key}'")
    if kind == "post" and not meta.get("date"):
        raise SystemExit(f"{path}: posts need a 'date'")
    return Doc(
        slug=path.stem,
        kind=kind,
        title=str(meta["title"]),
        date=to_date(meta.get("date")),
        updated=to_date(meta.get("updated")),
        description=str(meta["description"]),
        body_md=body,
        meta=meta,
        canonical=str(meta.get("canonical") or ""),
        draft=bool(meta.get("draft", False)),
        tags=list(meta.get("tags") or []),
        dropcap=bool(meta.get("dropcap", kind == "post")),
        template=str(meta.get("template") or ("post" if kind == "post" else "page")),
    )


def collect(include_drafts: bool) -> tuple[list[Doc], list[Doc]]:
    posts = [load_doc(p, "post") for p in sorted(POSTS.glob("*.md"))]
    posts = [p for p in posts if include_drafts or not p.draft]
    posts.sort(key=lambda d: (d.date, d.slug), reverse=True)
    pages = [load_doc(p, "page") for p in sorted(PAGES.glob("*.md"))]
    pages = [p for p in pages if include_drafts or not p.draft]
    return posts, pages


# ----------------------------------------------------------------------------- markdown

MD = markdown.Markdown(
    extensions=["footnotes", "toc", "smarty", "attr_list", "tables", "fenced_code", "md_in_html", "sane_lists"],
    extension_configs={
        "footnotes": {
            "BACKLINK_TEXT": "&#8617;",
            "BACKLINK_TITLE": "Back to reference {}",
            "UNIQUE_IDS": False,
            "USE_DEFINITION_ORDER": True,
        },
        "toc": {"baselevel": 2, "anchorlink": False, "permalink": False},
        "smarty": {"smart_quotes": True, "smart_dashes": True, "smart_ellipses": True},
    },
    output_format="html",
)


def render_markdown(text: str) -> str:
    MD.reset()
    return MD.convert(text)


def smarten(text: str) -> str:
    """Inline markdown (smart quotes, emphasis) for titles and descriptions."""
    out = render_markdown(text.strip())
    out = re.sub(r"^<p>|</p>$", "", out.strip())
    return out


def plain(text_html: str) -> str:
    return BeautifulSoup(text_html, "html.parser").get_text()


# ----------------------------------------------------------------------------- math

# TeX math is rendered to static HTML at build time with KaTeX (scripts/render_math.js), the way
# turntrout.com does it; no client-side script. `$$...$$` is display math, `$...$` inline, using
# Pandoc's rule so prices survive: the opening `$` must be followed by non-space, the closing `$`
# preceded by non-space and not followed by a digit. Code spans and fenced blocks are left alone.
MATH_TOKEN = re.compile(
    r"(?P<fence>^(?:```|~~~)[^\n]*\n.*?^(?:```|~~~)[ \t]*$)"
    r"|(?P<code>`+[^`\n]+`+)"
    r"|(?P<display>\$\$(?P<dtex>.+?)\$\$)"
    r"|(?P<inline>(?<![\\$\w])\$(?P<itex>(?=\S)(?:[^$\n])*?(?<=\S))\$(?![\d$]))",
    re.M | re.S,
)
MATH_PLACEHOLDER = "\u27e6math{}\u27e7"  # ⟦math0⟧: survives markdown untouched
MATH_PLACEHOLDER_RE = re.compile(r"\u27e6math(\d+)\u27e7")


def extract_math(md: str) -> tuple[str, list[tuple[str, bool]]]:
    found: list[tuple[str, bool]] = []

    def sub(m: re.Match) -> str:
        if m.group("display") is not None:
            found.append((m.group("dtex").strip(), True))
        elif m.group("inline") is not None:
            found.append((m.group("itex"), False))
        else:
            return m.group(0)
        return MATH_PLACEHOLDER.format(len(found) - 1)

    return MATH_TOKEN.sub(sub, md), found


def render_math(items: list[tuple[str, bool]]) -> list[dict]:
    if not items:
        return []
    payload = json.dumps([{"tex": t, "display": d} for t, d in items])
    r = subprocess.run(["node", str(ROOT / "scripts" / "render_math.js")], input=payload,
                       capture_output=True, text=True, check=True)
    return json.loads(r.stdout)


def render_all_math(docs: list[Doc]) -> None:
    """One node call for every equation on the site, then hand each doc its HTML."""
    todo = [(d, tex, disp) for d in docs for tex, disp in d.math]
    results = render_math([(tex, disp) for _, tex, disp in todo])
    for (d, tex, _), r in zip(todo, results):
        if "error" in r:
            warn(f"{d.slug}: math error in ${tex}$: {r['error']}")
            d.math_html.append(f'<code class="math-error">{esc(tex)}</code>')
        else:
            d.math_html.append(r["html"])


def insert_math(doc: Doc) -> None:
    doc.body_html = MATH_PLACEHOLDER_RE.sub(lambda m: doc.math_html[int(m.group(1))], doc.body_html)


_katex_css: str | None = None


def katex_css() -> str:
    global _katex_css
    if _katex_css is None:
        _katex_css = css_min((STATIC / "katex.css").read_text(encoding="utf-8"))
    return _katex_css


def math_head(doc: Doc) -> str:
    return f"<style>{katex_css()}</style>" if doc.has_math else ""


# ----------------------------------------------------------------------------- assets

MANIFEST_PATH = OUT / "assets" / "manifest.json"
_manifest: dict | None = None


def manifest() -> dict:
    global _manifest
    if _manifest is None:
        _manifest = json.loads(MANIFEST_PATH.read_text()) if MANIFEST_PATH.exists() else {}
    return _manifest


def encode_image(rel: str, max_width: int = MAX_IMAGE_WIDTH) -> dict | None:
    """rel is '<slug>/<name>.<ext>' under src-assets/. Returns {"webp","avif","w","h"} or None."""
    src = SRC_ASSETS / rel
    if not src.exists():
        warn(f"missing image src-assets/{rel}")
        return None
    out_dir = OUT / "assets" / Path(rel).parent
    out_dir.mkdir(parents=True, exist_ok=True)
    stem = Path(rel).stem
    ext = src.suffix.lower()
    if ext in (".svg", ".gif"):
        dest = out_dir / src.name
        shutil.copyfile(src, dest)
        written.add(dest)
        with Image.open(src) if ext == ".gif" else _svg_size(src) as im:
            w, h = im.size
        return {"src": f"/assets/{rel}", "w": w, "h": h}
    digest = hashlib.sha256(src.read_bytes()).hexdigest()
    key = f"{rel}|{max_width}"
    entry = manifest().get(key)
    webp = out_dir / f"{stem}.webp"
    avif = out_dir / f"{stem}.avif"
    if not (entry and entry.get("sha256") == digest and webp.exists() and avif.exists()):
        print(f"  encoding {rel}")
        common = [str(src), "-auto-orient", "-strip", "-resize", f"{max_width}x>"]
        subprocess.run(["magick", *common, "-quality", "80", "-define", "webp:method=6", str(webp)], check=True)
        avif_opts = ["-quality", "60", "-define", "heic:speed=6"]
        if ext == ".png":
            avif_opts += ["-define", "heic:chroma=444"]
        subprocess.run(["magick", *common, *avif_opts, str(avif)], check=True)
        with Image.open(webp) as im:
            w, h = im.size
        manifest()[key] = {"sha256": digest, "w": w, "h": h}
    else:
        w, h = entry["w"], entry["h"]
    written.update({webp, avif})
    parent = Path(rel).parent.as_posix()
    return {"webp": f"/assets/{parent}/{stem}.webp", "avif": f"/assets/{parent}/{stem}.avif", "w": w, "h": h}


class _svg_size:
    def __init__(self, path: Path):
        root = ET.parse(path).getroot()
        vb = (root.get("viewBox") or "0 0 0 0").split()
        self.size = (int(float(root.get("width") or vb[2])), int(float(root.get("height") or vb[3])))

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


# ----------------------------------------------------------------------------- post-processing

_archive: dict | None = None


def archive() -> dict:
    global _archive
    if _archive is None:
        _archive = json.loads(ARCHIVE_FILE.read_text()) if ARCHIVE_FILE.exists() else {}
    return _archive


_snapshot_title: dict[str, str] = {}


def snapshot_title(local: str) -> str:
    """The <title> of an archived copy under static/archive/, for the preview frame's label."""
    if local not in _snapshot_title:
        title = ""
        path = STATIC / "archive" / local.removeprefix("/archive/")
        if path.suffix == ".html" and path.exists():
            text = path.read_text(encoding="utf-8", errors="replace")
            if m := re.search(r"<title[^>]*>(.*?)</title>", text, re.I | re.S):
                title = html.unescape(re.sub(r"\s+", " ", m.group(1))).strip()
        _snapshot_title[local] = title
    return _snapshot_title[local]


docs_by_url: dict[str, "Doc"] = {}
generated_titles: dict[str, str] = {}  # pages built without a Doc, by url


def preview_attrs(href: str) -> dict[str, str]:
    """data-* attributes popup.js reads: our own pages preview themselves, external links
    preview their local archive copy. Empty when there is nothing to show."""
    path = href.split("#")[0]
    if target := docs_by_url.get(path):
        return {"data-preview": path, "data-title": target.title}
    if title := generated_titles.get(path):
        return {"data-preview": path, "data-title": title}
    entry = archive().get(href)
    if is_external(href) and entry and entry.get("status") == "ok" and entry.get("local", "").endswith(".html"):
        attrs = {"data-preview": entry["local"]}
        if title := snapshot_title(entry["local"]):
            attrs["data-title"] = title
        return attrs
    return {}


def preview_html(href: str) -> str:
    """The same attributes as a string for hand-built links in templates."""
    return "".join(f' {k}="{esc(v)}"' for k, v in preview_attrs(href).items())


def is_external(href: str) -> bool:
    return href.startswith(("http://", "https://")) and not href.startswith(SITE_URL)


DRAGON_USE = '<svg class="dragon" aria-hidden="true"><use href="#dragon"/></svg>'


def tidy_paragraphs(soup: BeautifulSoup) -> None:
    for p in soup.find_all("p"):
        while p.contents and isinstance(p.contents[-1], NavigableString) and not p.contents[-1].strip():
            p.contents[-1].extract()
        if not p.get_text(strip=True) and not p.find(True):
            p.decompose()
            continue
        if p.parent is soup:
            t = p.get_text().strip()
            if t.startswith("(") and t.endswith(")"):
                p["class"] = p.get("class", []) + ["note"]


def apply_dropcap(soup: BeautifulSoup, doc: Doc) -> None:
    if not doc.dropcap:
        return
    for p in soup.find_all("p", recursive=False):
        if "note" in p.get("class", []):
            continue
        node = p.contents[0] if p.contents else None
        if not isinstance(node, NavigableString):
            return
        m = re.match(r'^(["\'“‘]?)([A-Z])', str(node))
        if not m:
            return
        quote, letter = m.group(1), m.group(2)
        rest = str(node)[m.end():]
        span = soup.new_tag("span", attrs={"class": "dropcap", "data-l": letter})
        span.string = letter
        node.replace_with(NavigableString(quote) if quote else NavigableString(""))
        p.contents[0].insert_after(span)
        span.insert_after(NavigableString(rest))
        if not quote:
            p.contents[0].extract()
        doc.has_dropcap = True
        return


def rewrite_images(soup: BeautifulSoup, doc: Doc) -> None:
    first = True
    for img in soup.find_all("img"):
        src = img.get("src", "")
        if not src.startswith("/assets/"):
            warn(f"{doc.slug}: image not self-hosted: {src}")
            continue
        rel = src[len("/assets/"):]
        info = encode_image(rel)
        if info is None:
            continue
        doc.images.append(src)
        fig = soup.new_tag("figure")
        new_img = soup.new_tag("img", attrs={
            "src": info.get("webp") or info["src"],
            "width": str(info["w"]),
            "height": str(info["h"]),
            "alt": img.get("alt", ""),
            "decoding": "async",
        })
        if first:
            new_img["loading"] = "eager"
            new_img["fetchpriority"] = "high"
            first = False
        else:
            new_img["loading"] = "lazy"
        if "avif" in info:
            pic = soup.new_tag("picture")
            source = soup.new_tag("source", attrs={"type": "image/avif", "srcset": info["avif"]})
            pic.append(source)
            pic.append(new_img)
            fig.append(pic)
        else:
            fig.append(new_img)
        if img.get("title"):
            cap = soup.new_tag("figcaption")
            cap.string = img["title"]
            fig.append(cap)
        parent = img.parent
        if parent.name == "p" and not parent.get_text(strip=True) and len(parent.find_all(True)) == 1:
            parent.replace_with(fig)
        else:
            img.replace_with(fig)


def decorate_links(soup: BeautifulSoup, marks: bool = True) -> None:
    """rel=noopener on external links; with marks=True also add the archive mark."""
    for a in soup.find_all("a", href=True):
        href = a["href"]
        if not is_external(href):
            continue
        rel = set((a.get("rel") or []))
        rel.add("noopener")
        a["rel"] = sorted(rel)
        if EXTERNAL_NEW_TAB:
            a["target"] = "_blank"
        if "web.archive.org" in href or "footnote-backref" in a.get("class", []):
            continue
        for k, v in preview_attrs(href).items():
            a[k] = v
        if not marks:
            continue
        entry = archive().get(href)
        if entry and entry.get("status") == "ok":
            # prefer our own copy (served from /archive/), fall back to the Wayback Machine
            if entry.get("local"):
                target, when = entry["local"], dt.date.fromisoformat(entry["fetched"]).strftime("%-d %B %Y")
            else:
                ts = entry.get("timestamp", "")
                target = entry["archived"]
                when = dt.datetime.strptime(ts[:8], "%Y%m%d").strftime("%-d %B %Y") if ts else ""
            arc = soup.new_tag("a", attrs={"class": "arc", "href": target, "rel": "nofollow",
                                            "title": f"Archived copy, {when}" if when else "Archived copy"})
            arc.string = "a"
            a.insert_after(arc)


def preview_internal_links(soup: BeautifulSoup) -> None:
    """Links to our own pages preview the page."""
    for a in soup.find_all("a", href=True):
        if is_external(a["href"]) or "footnote-backref" in a.get("class", []):
            continue
        for k, v in preview_attrs(a["href"]).items():
            a[k] = v


def replace_hr(soup: BeautifulSoup) -> None:
    for hr in soup.find_all("hr"):
        if hr.find_parent("div", class_="footnote"):
            continue
        div = soup.new_tag("div", attrs={"class": "divider", "role": "separator"})
        div.append(BeautifulSoup(DRAGON_USE, "html.parser"))
        hr.replace_with(div)


def fix_footnotes(soup: BeautifulSoup) -> None:
    fn = soup.find("div", class_="footnote")
    if not fn:
        return
    fn.name = "section"
    fn["class"] = ["footnotes"]
    fn["role"] = "doc-endnotes"
    fn["aria-label"] = "Footnotes"
    for hr in fn.find_all("hr"):
        hr.decompose()
    for a in fn.find_all("a", class_="footnote-backref"):
        a["role"] = "doc-backlink"
    for a in soup.find_all("a", class_="footnote-ref"):
        a["role"] = "doc-noteref"


def strip_embeds(soup: BeautifulSoup, doc: Doc) -> None:
    for tag in soup.find_all(["iframe", "script", "embed", "object"]):
        src = tag.get("src") or tag.get("data") or ""
        warn(f"{doc.slug}: replaced <{tag.name}> with a link ({src})")
        if src:
            a = soup.new_tag("a", href=src)
            a.string = src
            p = soup.new_tag("p")
            p.append(a)
            tag.replace_with(p)
        else:
            tag.decompose()


def wrap_tables(soup: BeautifulSoup) -> None:
    for t in soup.find_all("table"):
        wrap = soup.new_tag("div", attrs={"class": "table-wrap"})
        t.wrap(wrap)


def postprocess(doc: Doc) -> None:
    soup = BeautifulSoup(doc.body_html, "html.parser")
    tidy_paragraphs(soup)
    apply_dropcap(soup, doc)
    rewrite_images(soup, doc)
    # archive marks are for citations in essays; pages (home, gifts, ...) are navigational
    decorate_links(soup, marks=bool(doc.meta.get("archive_marks", doc.kind == "post")))
    preview_internal_links(soup)
    replace_hr(soup)
    fix_footnotes(soup)
    strip_embeds(soup, doc)
    wrap_tables(soup)
    doc.body_html = soup.decode(formatter="minimal")
    doc.text = soup.get_text(" ")
    doc.words = len(doc.text.split())
    doc.minutes = max(1, round(doc.words / WPM))


# ----------------------------------------------------------------------------- templates

def css_min(css: str) -> str:
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    css = re.sub(r"\s+", " ", css)
    css = re.sub(r"\s*([{};:,>])\s*", r"\1", css)
    return css.replace(";}", "}").strip()


_css: str | None = None


def site_css() -> str:
    global _css
    if _css is None:
        _css = css_min((STATIC / "style.css").read_text(encoding="utf-8"))
    return _css


_js: str | None = None


def site_js() -> str:
    global _js
    if _js is None:
        js = (STATIC / "popup.js").read_text(encoding="utf-8")
        js = re.sub(r"/\*.*?\*/", "", js, flags=re.S)
        _js = "\n".join(line.strip() for line in js.splitlines() if line.strip())
    return _js


_dragon: str | None = None


def dragon_symbol() -> str:
    global _dragon
    if _dragon is None:
        svg = (STATIC / "dragon.svg").read_text(encoding="utf-8")
        root = ET.fromstring(svg)
        vb = root.get("viewBox", "0 0 64 64")
        inner = "".join(ET.tostring(c, encoding="unicode") for c in root)
        inner = re.sub(r' xmlns(:\w+)?="[^"]*"', "", inner)
        inner = re.sub(r"<(/?)(?:ns\d+|svg):", r"<\1", inner)
        _dragon = (f'<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">'
                   f'<symbol id="dragon" viewBox="{vb}">{inner}</symbol></svg>')
    return _dragon


def min_js(path: Path) -> str:
    js = re.sub(r"/\*.*?\*/", "", path.read_text(encoding="utf-8"), flags=re.S)
    return "\n".join(line.strip() for line in js.splitlines() if line.strip())


# runs before first paint so a dark-theme visitor never sees a light flash
THEME_INIT = '<script>try{if(localStorage.getItem("theme")==="dark")document.documentElement.dataset.theme="dark"}catch(e){}</script>'

# ----------------------------------------------------------------------------- the worldline

# On the home page every essay is an event on a worldline drawn as the constellation Draco, and
# carries its age as a colour: blue for the newest (arriving), red for the oldest (receding).
# static/home.js lays the diagram out; the tints are worked out here as well so
# the list and the essay pages have them without scripts. Keep this in step with CHAIN, GAPS and
# RAMP in home.js.
DRACO_DROP = [9, 12, 6, 10, 5, 8, 7, 11, 4, 3, 2, 1, 13]  # which stay unlit with fewer essays
ESSAYS_PER_PAGE = 14  # one star each; home.js (PER) pages through the rest
AXIS_BREAK = 2.3  # display length of an elided stretch of the time axis, in day-units
RAMP = {"light": [(27, 63, 214), (112, 48, 160), (196, 18, 47)],
        "dark": [(122, 162, 255), (182, 146, 246), (255, 104, 124)]}
world: dict[str, dict] = {}  # slug -> {"f", "light", "dark"}; f is age, 0 newest to 1 oldest


def tint(f: float, theme: str) -> str:
    ramp = RAMP[theme]
    f = min(1.0, max(0.0, f))
    a, b, t = (ramp[0], ramp[1], f * 2) if f < 0.5 else (ramp[1], ramp[2], f * 2 - 1)
    return "rgb(" + ",".join(str(round(a[k] + (b[k] - a[k]) * t)) for k in range(3)) + ")"


def worldline(posts: list[Doc]) -> None:
    """Fill `world` for posts (newest first)."""
    n = len(posts)
    # the broken time axis: days within a burst count as days, longer silences are elided
    gaps = [(posts[i - 1].date - posts[i].date).days for i in range(1, n)]
    big = sorted((g for g in gaps if g >= 21), reverse=True)[:4]
    quota = {g: big.count(g) for g in big}
    units = []
    for g in gaps:
        if g <= 3:
            units.append(0.5 if g <= 0 else g)
        elif quota.get(g, 0) > 0:
            quota[g] -= 1
            units.append(AXIS_BREAK)
        else:
            units.append(1.5)
    total = sum(units) or 1
    at = 0.0
    for i, p in enumerate(posts):
        if i:
            at += units[i - 1]
        f = at / total
        world[p.slug] = {"f": round(f, 4), "light": tint(f, "light"), "dark": tint(f, "dark")}


# J2000 positions of DRACO's stars (RA hours, Dec degrees), for the sideways bend of the line
DRACO_POS = [(17.943, 51.49), (17.507, 52.30), (17.537, 55.18), (17.892, 56.87), (19.209, 67.66), (19.803, 70.27),
             (18.351, 72.73), (17.146, 65.71), (16.400, 61.51), (16.031, 58.57), (15.416, 58.97), (14.073, 64.38),
             (12.558, 69.79), (11.523, 69.33)]
strips: dict[str, dict] = {}  # slug -> what static/strip.js draws in that essay's margin


def draco_offsets() -> list[float]:
    """Each star's distance from the chord joining head to tail tip, in a polar projection."""
    pts = [((90 - dec) * math.cos(math.radians(ra * 15)), (90 - dec) * math.sin(math.radians(ra * 15)))
           for ra, dec in DRACO_POS]
    (ax, ay), (bx, by) = pts[0], pts[-1]
    length = math.hypot(bx - ax, by - ay)
    ux, uy = (bx - ax) / length, (by - ay) / length
    return [round((x - ax) * uy - (y - ay) * ux, 3) for x, y in pts]


def build_strips(posts: list[Doc]) -> None:
    """The margin worldline of each essay page: the page of the list it is on (ESSAYS_PER_PAGE
    essays, one dragon), as stars at T (time below "now", in day-units of the broken axis, as in
    home.js) and lat (sideways offset), with their tints."""
    lat = draco_offsets()
    for start in range(0, len(posts), ESSAYS_PER_PAGE):
        chunk = posts[start:start + ESSAYS_PER_PAGE]
        dropped = set(DRACO_DROP[:14 - len(chunk)])
        kept = [k for k in range(14) if k not in dropped]
        gaps = [(chunk[i - 1].date - chunk[i].date).days for i in range(1, len(chunk))]
        big = sorted((g for g in gaps if g >= 21), reverse=True)[:4]
        at, times = 1.0, [1.0]
        for g in gaps:
            if g <= 3:
                at += 0.5 if g <= 0 else g
            elif g in big:
                big.remove(g)
                at += AXIS_BREAK
            else:
                at += 1.5
            times.append(at)
        nodes = []
        for k in range(kept[-1] + 1):
            if k in kept:
                i = kept.index(k)
                w = world[chunk[i].slug]
                nodes.append({"T": round(times[i], 3), "lat": lat[k], "ei": i, "tl": w["light"], "td": w["dark"]})
            else:  # an unlit star still bends the line
                lo = max(j for j in kept if j < k)
                hi = min(j for j in kept if j > k)
                t = times[kept.index(lo)] + (times[kept.index(hi)] - times[kept.index(lo)]) * (k - lo) / (hi - lo)
                nodes.append({"T": round(t, 3), "lat": lat[k], "ei": -1})
        ess = [{"url": p.url, "title": plain(p.title_html), "date": p.date.strftime("%-d %b %Y"),
                "day": p.date.strftime("%-d %b")} for p in chunk]
        for i, p in enumerate(chunk):
            strips[p.slug] = {"cur": i, "ess": ess, "nodes": nodes}


def tint_style(doc: Doc) -> str:
    w = world.get(doc.slug)
    return f' style="--tl:{w["light"]};--td:{w["dark"]}"' if w else ""


def esc(s: str) -> str:
    return html.escape(s, quote=True)


def fmt_date(d: dt.date, short: bool = False) -> str:
    return d.strftime("%b %-d, %Y") if short else d.strftime("%B %-d, %Y")


def font_preloads(*names: str) -> str:
    return "".join(
        f'<link rel="preload" href="/fonts/EBGaramond-{n}.woff2" as="font" type="font/woff2" crossorigin>'
        for n in names
    )


THEME_BUTTON = ('<button id="theme" class="theme-btn" type="button"><span class="sw" aria-hidden="true"></span>'
                '<span class="lbl">Blueshift</span></button>')


def page_shell(*, title: str, description: str, body: str, url: str, kind: str = "page",
               extra_head: str = "", fonts: tuple[str, ...] = ("Regular",), scripts: str = "") -> str:
    full_title = title if url == "/" else f"{title} · {SITE_NAME}"
    abs_url = SITE_URL + url
    home = url == "/"
    # the home page has no header: its column starts with the name, and the switch sits top right
    head = THEME_BUTTON if home else f"""<header class="site-head">
<a class="mark" href="/" aria-label="Home">{DRAGON_USE}</a>
{THEME_BUTTON}
</header>"""
    # the home page is one screen with nothing below the diagram; its links cover the footer's
    foot = "" if home else f"""<footer class="site-foot">
<span>{esc(AUTHOR)}</span>
<a href="/feed.xml">feed</a>
<a href="https://github.com/{REPO}">source</a>
</footer>"""
    # text shifts colour while it scrolls (doppler.js) on the pages meant for reading
    behaviour = min_js(STATIC / "theme.js") + ("" if home else "\n" + min_js(STATIC / "doppler.js"))
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(full_title)}</title>
<meta name="description" content="{esc(description)}">
<meta name="author" content="{esc(AUTHOR)}">
<link rel="canonical" href="{abs_url}">
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="alternate" type="application/atom+xml" title="{esc(SITE_NAME)}" href="/feed.xml">
<meta property="og:site_name" content="{esc(SITE_NAME)}">
<meta property="og:type" content="{'article' if kind == 'post' else 'website'}">
<meta property="og:title" content="{esc(title)}">
<meta property="og:description" content="{esc(description)}">
<meta property="og:url" content="{abs_url}">
<meta name="twitter:card" content="summary">
{THEME_INIT}
{extra_head}{font_preloads(*fonts)}
<style>{site_css()}</style>
</head>
<body{' class="home-page"' if home else ''}>
{dragon_symbol()}
{head}
<main{' id="home"' if home else ''}>
{body}
</main>

{foot}
<script>{site_js()}</script>
<script>{behaviour}</script>
{scripts}</body>
</html>
"""


STRIP_MARKUP = ('<canvas id="strip" aria-hidden="true"></canvas>'
                '<nav id="stripnav" aria-label="Essays along the worldline"></nav>'
                '<div id="striptip" aria-hidden="true"></div>\n')


neighbours: dict[str, tuple[Doc | None, Doc | None]] = {}  # slug -> (newer, older)


def neighbour_links(doc: Doc) -> str:
    """Foot of an essay: the essays on either side of it in the list, each in its own age tint."""
    newer, older = neighbours.get(doc.slug, (None, None))
    if not (newer or older):
        return ""

    def link(d: Doc | None, cls: str, label: str) -> str:
        if d is None:
            return ""
        return (f'<a class="{cls}" href="{d.url}"{tint_style(d)}{preview_html(d.url)}>'
                f'<small>{label}</small>{d.title_html}</a>')

    return (f'<nav class="pn" aria-label="Neighbouring essays">'
            f'{link(newer, "newer", "&larr; Newer")}{link(older, "older", "Older &rarr;")}</nav>')


def render_post(doc: Doc) -> str:
    sep = '<span class="sep">·</span>'
    # one date: the latest revision if there is one (the history link has the rest)
    if doc.updated and doc.updated > doc.date:
        meta = [f'Updated <time datetime="{doc.updated.isoformat()}">{fmt_date(doc.updated)}</time>']
    else:
        meta = [f'Published <time datetime="{doc.date.isoformat()}">{fmt_date(doc.date)}</time>']
    meta.append(f"{doc.minutes} min read")
    meta.append(f'<a href="https://github.com/{REPO}/commits/main/posts/{doc.slug}.md">history</a>')
    if doc.canonical:
        label = "on LessWrong" if "lesswrong.com" in doc.canonical else "original"
        meta.append(f'<a href="{esc(doc.canonical)}"{preview_html(doc.canonical)}>{label}</a>')
    body = f"""{STRIP_MARKUP if doc.slug in strips else ""}<article{tint_style(doc)}>
<header class="post-head">
<h1>{doc.title_html}</h1>
<p class="post-meta">{sep.join(f'<span class="mi">{m}</span>' for m in meta)}</p>
</header>
{doc.body_html}
{neighbour_links(doc)}
</article>"""
    extra = (f'<meta property="article:published_time" content="{doc.date.isoformat()}">'
             + (f'<meta property="article:modified_time" content="{doc.updated.isoformat()}">' if doc.updated else "")
             + math_head(doc))
    fonts = ("Regular", "SemiBold", "Italic") + (("InitialsF1", "InitialsF2") if doc.has_dropcap else ())
    scripts = ""
    if doc.slug in strips:
        data = json.dumps(strips[doc.slug], ensure_ascii=False).replace("</", "<\\/")
        scripts = f'<script>window.STRIP={data};</script>\n<script>{min_js(STATIC / "strip.js")}</script>\n'
    return page_shell(title=plain(doc.title_html), description=plain(smarten(doc.description)), body=body,
                      url=doc.url, kind="post", extra_head=extra, fonts=fonts, scripts=scripts)


def render_page(doc: Doc) -> str:
    body = f"""<article>
<header class="post-head"><h1>{doc.title_html}</h1></header>
{doc.body_html}
</article>"""
    fonts = ("Regular", "SemiBold") + (("InitialsF1", "InitialsF2") if doc.has_dropcap else ())
    return page_shell(title=plain(doc.title_html), description=plain(smarten(doc.description)), body=body,
                      url=doc.url, extra_head=math_head(doc), fonts=fonts)


def render_home(doc: Doc, posts: list[Doc]) -> str:
    photo = ""
    if doc.meta.get("photo"):
        rel = str(doc.meta["photo"]).removeprefix("/assets/")
        rel = re.sub(r"\.(webp|avif)$", "", rel)
        src = next((p for p in (SRC_ASSETS / Path(rel).parent).glob(Path(rel).stem + ".*")), None)
        if src:
            info = encode_image(src.relative_to(SRC_ASSETS).as_posix(), max_width=320)
            if info:
                photo = (f'<picture><source type="image/avif" srcset="{info["avif"]}">'
                         f'<img src="{info["webp"]}" width="72" height="72" '
                         f'alt="{esc(str(doc.meta.get("photo_alt", AUTHOR)))}" fetchpriority="high"></picture>')
        else:
            warn(f"home photo not found under src-assets: {rel}")
    links = "".join(f'<a href="{esc(str(l["href"]))}"{preview_html(str(l["href"]))}>{esc(str(l["text"]))}</a>'
                    for l in doc.meta.get("links", []))
    intro = smarten(str(doc.meta.get("intro", "")))
    about = f'<div class="about">{doc.body_html}</div>' if doc.body_html.strip() else ""
    # the list is complete, plain HTML; home.js draws the diagram behind it, ties rows to events,
    # and shows one page (one dragon's worth) at a time
    rows = "".join(
        f'<li><a href="{p.url}"{tint_style(p)}><span class="mk" aria-hidden="true"></span>'
        f'<span class="t">{p.title_html}</span>'
        f'<time datetime="{p.date.isoformat()}">{p.date.strftime("%-d %b %Y")}</time></a></li>'
        for p in posts
    )
    body = f"""<canvas id="plate" aria-hidden="true"></canvas>
<canvas id="line" aria-hidden="true"></canvas>
<div id="col">
<header id="who">
{photo}
<div>
<h1>{doc.title_html}</h1>
<p class="bio">{intro}</p>
</div>
</header>
{about}
<nav id="links" aria-label="Links">{links}</nav>
<section id="essays" aria-labelledby="essays-h">
<h2 id="essays-h">Essays</h2>
<ol id="list" reversed>{rows}</ol>
<nav class="pager" aria-label="Essay pages" hidden>
<button type="button" class="prev">&larr; Newer</button>
<span class="where" aria-live="polite"></span>
<button type="button" class="next">Older &rarr;</button>
</nav>
</section>
</div>
<div id="events" aria-hidden="true"></div>
<div id="tip" aria-hidden="true"></div>"""
    data = json.dumps([{"slug": p.slug, "title": plain(p.title_html), "date": p.date.isoformat(), "url": p.url,
                        "f": world[p.slug]["f"]}
                       for p in posts], ensure_ascii=False).replace("</", "<\\/")
    scripts = (f"<script>window.ESSAYS={data};</script>\n"
               f'<script>{min_js(STATIC / "home.js")}</script>\n')
    return page_shell(title=plain(doc.title_html), description=plain(smarten(doc.description)), body=body, url="/",
                      fonts=("Regular", "Italic", "SemiBold"), scripts=scripts)


def render_essays_redirect() -> str:
    """/essays/ used to be its own page; the list now lives on the home page."""
    target = SITE_URL + "/#essays"
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Essays · {esc(SITE_NAME)}</title>
<link rel="canonical" href="{SITE_URL}/">
<meta name="robots" content="noindex">
<meta http-equiv="refresh" content="0; url=/#essays">
<script>location.replace("/#essays")</script>
</head>
<body><p>The essays are now on the <a href="{target}">home page</a>.</p></body>
</html>
"""


def render_404() -> str:
    body = f"""<section class="notfound">
{DRAGON_USE}
<h1>Not found</h1>
<p>There is nothing here. Try the <a href="/">home page</a>, where the <a href="/#essays">essays</a> are listed.</p>
</section>"""
    return page_shell(title="Not found", description="Page not found.", body=body, url="/404.html")


def render_proof() -> str:
    paras = "".join(
        f'<p><span class="dropcap" data-l="{c}">{c}</span>{c.lower()}ere is a paragraph that begins with the letter '
        f'{c}, long enough to wrap around the ornate initial and show how the baseline of the second and third '
        f'lines sits against it, with a little more text to be safe.</p>'
        for c in "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
    )
    body = f'<article><header class="post-head"><h1>Dropcap proof</h1></header>{paras}</article>'
    return page_shell(title="Dropcap proof", description="All 26 initials.", body=body, url="/_proof/dropcaps/",
                      fonts=("Regular", "InitialsF1", "InitialsF2"))


def absolutize(html_text: str) -> str:
    """Feed-ready HTML: absolute URLs, and no preview data attributes (they only feed popup.js)."""
    html_text = re.sub(r'(href|src|srcset)="/(?!/)', rf'\1="{SITE_URL}/', html_text)
    html_text = re.sub(r""" data-(?:preview|title)=(?:"[^"]*"|'[^']*')""", "", html_text)
    if "katex-html" in html_text:  # keep only the MathML layer: feed readers have no KaTeX CSS
        soup = BeautifulSoup(html_text, "html.parser")
        for el in soup.select(".katex-html"):
            el.decompose()
        html_text = soup.decode(formatter="minimal")
    return html_text


def render_feed(posts: list[Doc]) -> bytes:
    ET.register_namespace("", "http://www.w3.org/2005/Atom")
    ns = "{http://www.w3.org/2005/Atom}"
    feed = ET.Element(ns + "feed")
    ET.SubElement(feed, ns + "title").text = SITE_NAME
    ET.SubElement(feed, ns + "subtitle").text = f"Essays by {AUTHOR}"
    ET.SubElement(feed, ns + "id").text = SITE_URL + "/"
    ET.SubElement(feed, ns + "link", href=SITE_URL + "/")
    ET.SubElement(feed, ns + "link", href=SITE_URL + "/feed.xml", rel="self")
    author = ET.SubElement(feed, ns + "author")
    ET.SubElement(author, ns + "name").text = AUTHOR
    latest = max((p.updated or p.date for p in posts), default=dt.date.today())
    ET.SubElement(feed, ns + "updated").text = f"{latest.isoformat()}T00:00:00Z"
    for p in posts:
        e = ET.SubElement(feed, ns + "entry")
        ET.SubElement(e, ns + "title").text = plain(p.title_html)
        ET.SubElement(e, ns + "id").text = SITE_URL + p.url
        ET.SubElement(e, ns + "link", href=SITE_URL + p.url)
        ET.SubElement(e, ns + "published").text = f"{p.date.isoformat()}T00:00:00Z"
        ET.SubElement(e, ns + "updated").text = f"{(p.updated or p.date).isoformat()}T00:00:00Z"
        ET.SubElement(e, ns + "summary").text = plain(smarten(p.description))
        c = ET.SubElement(e, ns + "content", type="html")
        c.text = absolutize(p.body_html)
    return ET.tostring(feed, encoding="utf-8", xml_declaration=True)


def render_sitemap(docs: list[Doc]) -> str:
    urls = "".join(
        f"<url><loc>{SITE_URL}{d.url}</loc>"
        + (f"<lastmod>{(d.updated or d.date).isoformat()}</lastmod>" if (d.updated or d.date) else "")
        + "</url>"
        for d in docs
    )
    return f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{urls}</urlset>\n'


# ----------------------------------------------------------------------------- pipeline

def write(path: Path, content: str | bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    if isinstance(content, str):
        content = content.encode("utf-8")
    if not path.exists() or path.read_bytes() != content:
        path.write_bytes(content)
    written.add(path)


def copy_static() -> None:
    for src in STATIC.rglob("*"):
        if src.is_dir() or src.name in ("style.css", "katex.css", "popup.js", "theme.js", "home.js", "strip.js", "doppler.js", "dragon.svg", "README.md"):
            continue
        dest = OUT / src.relative_to(STATIC)
        dest.parent.mkdir(parents=True, exist_ok=True)
        if not dest.exists() or dest.read_bytes() != src.read_bytes():
            shutil.copyfile(src, dest)
        written.add(dest)


def prune() -> None:
    for p in sorted(OUT.rglob("*"), reverse=True):
        if p.is_file() and p not in written:
            p.unlink()
            print(f"  pruned {p.relative_to(OUT)}")
        elif p.is_dir() and not any(p.iterdir()):
            p.rmdir()


def check(posts: list[Doc], pages: list[Doc]) -> None:
    emitted = {d.url for d in posts + pages} | {"/essays/", "/feed.xml", "/sitemap.xml", "/404.html"}
    for d in posts + pages:
        soup = BeautifulSoup(d.body_html, "html.parser")
        for a in soup.find_all("a", href=True):
            href = a["href"]
            if href.startswith("#") or href.startswith("mailto:"):
                continue
            if is_external(href):
                if "arc" in a.get("class", []) or "web.archive.org" in href:
                    continue
                e = archive().get(href)
                if not e or e.get("status") != "ok":
                    warn(f"{d.slug}: external link not archived: {href}")
                elif not e.get("local") or not (STATIC / "archive" / e["local"].removeprefix("/archive/")).exists():
                    warn(f"{d.slug}: no local archive copy (only Wayback): {href}")
            elif href.startswith("/"):
                path = href.split("#")[0]
                if path not in emitted and not (OUT / path.lstrip("/")).exists():
                    warn(f"{d.slug}: internal link does not resolve: {href}")
        if "{:" in d.text:
            warn(f"{d.slug}: literal '{{:' in output text (attr_list leak?)")
        if d.kind == "post" and d.dropcap and not d.has_dropcap:
            warn(f"{d.slug}: no dropcap emitted (first paragraph does not start with A-Z)")
        if "TODO" in d.description:
            warn(f"{d.slug}: description still marked TODO")


def build(include_drafts: bool, proof: bool, do_check: bool) -> None:
    OUT.mkdir(exist_ok=True)
    posts, pages = collect(include_drafts)
    docs_by_url.update({d.url: d for d in posts + pages})
    worldline(posts)
    for i, p in enumerate(posts):  # newest first
        neighbours[p.slug] = (posts[i - 1] if i else None, posts[i + 1] if i + 1 < len(posts) else None)
    for d in posts + pages:
        d.title_html = smarten(d.title)
        md, d.math = extract_math(d.body_md)
        d.body_html = render_markdown(md)
        postprocess(d)
    build_strips(posts)  # needs the titles rendered above
    render_all_math(posts + pages)
    for d in posts + pages:
        insert_math(d)
    for p in posts:
        write(p.out_path, render_post(p))
    for pg in pages:
        if pg.template == "home":
            write(pg.out_path, render_home(pg, posts))
        else:
            write(pg.out_path, render_page(pg))
    write(OUT / "essays" / "index.html", render_essays_redirect())
    write(OUT / "404.html", render_404())
    write(OUT / "feed.xml", render_feed(posts))
    write(OUT / "sitemap.xml", render_sitemap(posts + [pg for pg in pages]))
    if proof:
        write(OUT / "_proof" / "dropcaps" / "index.html", render_proof())
    copy_static()
    MANIFEST_PATH.parent.mkdir(parents=True, exist_ok=True)
    write(MANIFEST_PATH, json.dumps(dict(sorted(manifest().items())), indent=2) + "\n")
    prune()
    if do_check:
        check(posts, pages)
    print(f"built {len(posts)} posts, {len(pages)} pages -> {OUT.relative_to(ROOT)}/"
          + (f" ({len(warnings)} warnings)" if warnings else ""))


def serve(port: int) -> None:
    import http.server
    import functools

    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(OUT))
    handler.extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                              ".woff2": "font/woff2", ".avif": "image/avif", ".webp": "image/webp",
                              ".xml": "application/xml"}
    print(f"serving {OUT} at http://localhost:{port}/")
    http.server.ThreadingHTTPServer(("", port), handler).serve_forever()


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--drafts", action="store_true", help="include draft posts")
    ap.add_argument("--serve", nargs="?", const=8000, type=int, metavar="PORT", help="build, then serve docs/")
    ap.add_argument("--check", action="store_true", help="validate links, archives, and frontmatter")
    ap.add_argument("--proof", action="store_true", help="also write docs/_proof/dropcaps/")
    a = ap.parse_args()
    build(a.drafts, a.proof, a.check)
    if a.serve:
        serve(a.serve)
    elif a.check and warnings:
        sys.exit(1)


if __name__ == "__main__":
    main()
