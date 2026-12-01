# drakemorrison.net

Personal site and essays. Markdown in, static HTML out, served by GitHub Pages from `docs/`.
No external requests: fonts, images, and styles are all self-hosted. The only script
is a small inline one for link previews.

## Layout

| Path | What |
| --- | --- |
| `posts/<slug>.md` | Essays. The filename is the URL: `/essays/<slug>/`. |
| `pages/<slug>.md` | Standalone pages: `/<slug>/`. `pages/index.md` is the home page: bio, links, and the list of every essay beside the diagram. `/essays/` redirects there. |
| `src-assets/<slug>/` | Image originals. Referenced from markdown as `/assets/<slug>/name.png`. |
| `static/` | Copied into `docs/` as-is (fonts, favicon, CNAME). `style.css`, `popup.js`, and `dragon.svg` are inlined. |
| `static/archive/<host>/<sha1>.html` | Local copies of every external link, served at `/archive/…`. Committed. |
| `archive.json` | Index of those copies (plus a Wayback Machine snapshot of each as a backup). |
| `docs/` | Generated output. Committed, served. Do not edit by hand. |

## Writing a post

```markdown
---
title: "Plans are Not Promises"
date: 2026-04-14
updated: 2026-04-15            # optional
description: "One or two sentences for the index, feed, and link previews."
canonical: https://www.lesswrong.com/posts/...   # optional; shown as "on LessWrong"
draft: false                   # true hides it unless you build with --drafts
dropcap: true                  # optional; default true for posts
---

Body in markdown. Footnotes[^1], images, tables, and fenced code all work.
A `---` line becomes a dragon divider. A paragraph wrapped in (parentheses) is
rendered as an italic aside. Math is TeX between `$...$` (inline) or `$$...$$`
(display), rendered to static HTML at build time.

[^1]: Like this.
```

The first paragraph's first letter (A–Z) becomes an ornate initial. Images go in
`src-assets/<slug>/` and are encoded to AVIF and WebP at build time, with dimensions
baked in.

## Math

Like turntrout.com, TeX is rendered at build time with KaTeX (`scripts/render_math.js`,
using the vendored `scripts/vendor/katex/katex.min.js`), so pages ship static HTML plus
MathML and no script. Delimiters follow Pandoc's rule so prices are safe: an opening `$`
must be followed by a non-space, and a closing `$` must follow a non-space and not
precede a digit. Code spans and fenced blocks are never treated as math. KaTeX's CSS
(`static/katex.css`, woff2 sources only) is inlined only into pages that contain math,
and its fonts live in `static/fonts/katex/`. A TeX error becomes a build warning and the
raw source is shown in red. Upgrade with `scripts/vendor_katex.sh <version>`.

## Build

```sh
python3 build.py            # render into docs/
python3 build.py --serve    # and preview at http://localhost:8000/
python3 build.py --check    # warn on unarchived links, broken internal links, missing images
python3 scripts/archive_links.py   # snapshot new external links into static/archive/
```

Then commit `docs/` along with the sources and push `main`. GitHub Pages serves `docs/`.

Needs Python 3 with `markdown`, `pyyaml`, `beautifulsoup4`, and `pillow`, plus
ImageMagick (`magick`) for image encoding and node for math. The archiver also needs pnpm
(it runs `pnpm dlx single-file-cli`) and a Chromium or Chrome binary (override with `ARCHIVE_BROWSER`).

## Link archiving

Like gwern.net, the site serves its own copy of everything it cites, so a link keeps
working after the target moves or dies. `scripts/archive_links.py` finds every external
URL in `posts/` and `pages/`, snapshots each one with SingleFile (a single HTML file with
scripts stripped and images and styles inlined; PDFs are stored verbatim), and files it
under `static/archive/<host>/<sha1 of the url>.html`. Each snapshot gets a banner naming
the original URL and a `noindex` robots tag, and `robots.txt` excludes `/archive/`, so
the copies stay out of search engines. The Wayback Machine is asked to save each URL as
well. Run the archiver after adding links; `build.py --check` warns about any link that
has no local copy. Re-run with `--force` to refresh every snapshot.

Hovering a link previews its target, gwern.net style: a popup shows the page itself in a
sandboxed frame (the archive banner is hidden there). External links preview the local
archive copy; links between essays preview the essay. `static/popup.js` is inlined into
every page and does nothing on touch devices.

## One-off tools

- `scripts/import_lw.py --list` / `scripts/import_lw.py <lw-slug> ...`: pull posts from
  LessWrong into `posts/` (see `--rename` for shorter slugs).
- `scripts/build_fonts.sh`: rebuild the subset WOFF2 fonts in `static/fonts/`.

## Design notes

The palette is a Doppler shift. The light theme is the redshift: cold white page, near-black
ink, crimson links (`--fire`). The dark theme is the blueshift: night-sky page, blue links.
In both, a link shifts to the other side's colour (`--shift`) as the pointer reaches it.

The home page is a plain column (photo, name, links, every essay) over a hand-inked spacetime
diagram drawn by `static/home.js`: time runs up the page, "now" is the apex of the past light
cone, and each essay is an event on a worldline laid out as the constellation Draco, with the
dragon outlined over its stars and a small key showing Draco as it lies in the sky. An essay's
age is its colour, blue when new and red when old, on its list row, its star, and its own page
(`worldline()` in `build.py` computes the tints and star letters; it must stay in step with
`home.js`). Long silences are cut out of the time axis and marked as breaks on the date scale. The list is plain
HTML and works without scripts. Draco's figure has fourteen stars, so the list shows fourteen
essays at a time (`ESSAYS_PER_PAGE`); older pages are reached with the pager under the list,
and each page is its own dragon (`/?page=2`).

Essay pages carry the same worldline, small, in the left margin (`static/strip.js`), with that
essay's star ringed and the others as links; it is hidden on screens too narrow to have a
margin. Each essay ends with links to the newer and older essays beside it. Opening an essay
slides the constellation from the diagram into that margin (a cross-document view transition
of about a third of a second; `#line` and `#strip` share a `view-transition-name`). While a page scrolls, its text is Doppler-shifted
(`static/doppler.js`): blue where words are arriving, red where they are leaving, plain ink at
rest. The theme switch (`static/theme.js`, the button at top right) reveals the other theme in
a 45-degree diamond opening from the dragon, in under a second. Body text is EB Garamond; initials are EB Garamond Initials
(letter in ink, embellishment in fire). The dragon mark is the Noto Emoji dragon.
Every external link carries a small superscript `a` pointing at its archived copy under `/archive/`.
