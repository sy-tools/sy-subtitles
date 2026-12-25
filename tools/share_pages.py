"""Share pages: the static page a share link names, one per video with subtitles.

    python -m tools.share_pages --talks talks --site site --pages-base <url>

A share link opens the app at `#/s/<token>`, and a fragment never reaches a
server: Telegram's and WhatsApp's crawlers fetch the page a URL names and run
no JavaScript. So the link names `s/<token>/` instead, written here at deploy
with the video's Open Graph tags and frame; the page shows the app inside
itself with the choices the link carries (`site/js/share_link.js`).

`<token>` is `share_token()`, twin of `shareToken` in that module: a hash, so
neither the talk nor the video id is in the link or on the page. A video
whose subtitles exist only on a branch has no page here; `site/404.html`
shows its link all the same, without a preview card.

With each page goes a copy of what the app shows, one file per subtitle
language (`shared/<token>.uk.json`; not under `s/`, which robots.txt opens for
the messengers' previews). Without it the app finds the video in the
repository's tree, through GitHub's API, which answers an address 60 times an
hour without a sign-in: a phone carrier puts many viewers behind one address.
"""

import argparse
import concurrent.futures
import hashlib
import html
import json
import sys
import urllib.error
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from typing import NamedTuple

import yaml

from tools.vimeo_codec import decode_video_source

TOKEN_LEN = 10
SITE_NAME = "SY Subtitles"
# WhatsApp drops the image from a preview when it is much larger than this.
MAX_IMAGE_BYTES = 300_000
# YouTube's frames, largest first. maxresdefault is missing for some uploads;
# hqdefault always exists, letterboxed to 4:3.
YT_FRAMES = (("maxresdefault.jpg", 1280, 720), ("hqdefault.jpg", 480, 360))
# A frame is an extra, so a slow host costs the deploy little.
FETCH_TIMEOUT_S = 10
FETCH_WORKERS = 16
# A card without a frame shows the app's icon from a copy under s/: the
# origin's robots.txt (repo sy-tools.github.io) opens /sy-subtitles/s/ and
# closes the rest of this site, and WhatsApp obeys it for the image too.
CARD_ICON = "s/icon.png"


class Frame(NamedTuple):
    data: bytes
    width: int
    height: int


@dataclass
class SharePage:
    token: str
    talk_id: str
    slug: str
    title: str
    description: str
    video_ref: str
    frame: Frame | None = None
    name: str = ""
    srts: tuple[Path, ...] = ()


def share_token(talk_id: str, slug: str) -> str:
    return hashlib.sha256(f"{talk_id}/{slug}".encode()).hexdigest()[:TOKEN_LEN]


def _date(value) -> str:
    text = str(value or "")
    parts = text.split("-")
    return f"{parts[2]}.{parts[1]}.{parts[0]}" if len(parts) == 3 else text


def _description(meta: dict) -> str:
    parts = [_date(meta.get("date")), str(meta.get("location") or "").strip()]
    return " · ".join(p for p in parts if p)


def _pages_for(talk_dir: Path) -> list[SharePage]:
    meta = yaml.safe_load((talk_dir / "meta.yaml").read_text(encoding="utf-8")) or {}
    videos = meta.get("videos") or []
    title = str(meta.get("title") or talk_dir.name)
    # The occasion before amruta's "<occasion>: <subtitle>" colon is what the
    # talk is known by, and its date tells one Christmas Puja from another.
    # Never a video's own title: it is often an archive label ("... NITL-RAW")
    # or repeats the talk's (the owner's choice).
    name = " — ".join(p for p in (title.split(":", 1)[0].strip() or title, _date(meta.get("date"))) if p)
    pages = []
    for video in videos:
        slug = video.get("slug")
        srts = tuple(sorted((talk_dir / slug / "final").glob("*.srt"))) if slug else ()
        if not srts:
            continue
        part = f" — {video.get('title') or slug}" if len(videos) > 1 else ""
        pages.append(
            SharePage(
                share_token(talk_dir.name, slug),
                talk_dir.name,
                slug,
                title + part,
                _description(meta),
                video.get("video_ref") or "",
                name=name,
                srts=srts,
            )
        )
    return pages


def _fetch(url: str) -> bytes | None:
    try:
        with urllib.request.urlopen(url, timeout=FETCH_TIMEOUT_S) as r:
            return r.read() if r.status == 200 else None
    except (urllib.error.URLError, TimeoutError, OSError):
        return None


def _frame(ref: str, fetch) -> Frame | None:
    try:
        source = decode_video_source(ref)
    except ValueError:
        return None
    if source.provider != "yt":
        return None
    for name, width, height in YT_FRAMES:
        data = fetch(f"https://i.ytimg.com/vi/{source.id}/{name}")
        # YouTube answers a missing size with a tiny grey placeholder.
        if data and 2000 < len(data) < MAX_IMAGE_BYTES:
            return Frame(data, width, height)
    return None


# The app opens inside this page rather than in place of it: the address in
# the browser stays this one, so passing it on from the browser (its address
# bar, a phone's share sheet) passes on the card too. Forwarding to the app's
# own address handed on `#/s/...`, which a crawler never sees past `#`.
# Never a <meta http-equiv="refresh">: Telegram's crawler follows it to the
# app, which has no Open Graph tags, and then shows no preview at all. A local
# stand's `repo` goes on in the app's own query.
_FRAME = """var p = new URLSearchParams(location.search), repo = p.get('repo');
p.delete('repo');
if (p.get('c') === 'd' || p.get('c') === 'l') document.documentElement.dataset.theme = p.get('c') === 'd' ? 'dark' : 'light';
var q = p.toString();
var f = document.createElement('iframe');
f.src = '../../' + (repo ? '?repo=' + encodeURIComponent(repo) : '') + %s + (q ? '?' + q : '');
f.allow = 'autoplay; fullscreen';
f.allowFullscreen = true;
f.title = document.title;
document.body.appendChild(f);
f.focus();"""

# The app fills the page, and the page the whole screen: it is laid out under
# the notch too (viewport-fit=cover in page_html), or an iPhone paints the
# bands it leaves beside the page black (a Home Screen app launched upright and
# then turned). The frame passes the safe areas on to the app, whose own
# padding keeps the picture clear of the notch. The page's background is the
# player surface (--bg3) in the link's theme, the colour the app pads those
# bands with. color-scheme keeps the moment before the tokens load from
# flashing white on a dark screen.
# A phone's browser hides its bars only as the page scrolls, and an iPhone's
# has no other way to give a video the screen: so the page is as tall as the
# screen with the bars away (lvh) and scrolls by just their height. The frame
# is fixed, so it covers what is visible whether the bars are out or not, and
# the strip the page scrolls by never shows. A swipe on the frame scrolls this
# page because the app's own page cannot scroll inside it.
_STYLE = (
    ":root{color-scheme:light dark}html{background:var(--bg3);height:100vh;height:100lvh}body{margin:0}"
    "iframe{position:fixed;inset:0;width:100%;height:100%;border:0}"
)


# Safari on an iPhone has no Fullscreen API, but a page added to its Home
# Screen opens with no browser bars. Safari saves the address on screen for
# the icon, query and all, unless the page names a manifest: then it saves the
# manifest's start_url, which one static file per video cannot make carry the
# link's choices. So the page declares itself an app with Apple's own tags and
# no manifest. black-translucent is the one status bar style that leaves the
# whole screen to the page, the status bar's strip included, as the notch's
# bands are left to it (_STYLE).
_HOME_SCREEN_TAGS = (
    ("apple-mobile-web-app-capable", "yes"),
    ("mobile-web-app-capable", "yes"),
    ("apple-mobile-web-app-status-bar-style", "black-translucent"),
)

# The icon reopens the link with its moment every time. The first time, that
# moment is the sender's; after that the viewer has watched in the app and
# the app resumes where they left off (preview_state.js loadPreviewPos), which
# a `t` would override at every launch. A Home Screen app keeps its own
# storage, apart from the browser's, so a link opened in the browser first
# still starts at its moment.
_HOME_SCREEN_MOMENT = """(function () {
  if (navigator.standalone !== true && !matchMedia('(display-mode: standalone)').matches) return;
  var key = 'sy.share_app_opened.' + %s;
  try {
    if (!localStorage.getItem(key)) { localStorage.setItem(key, '1'); return; }
  } catch (e) { return; }
  var p = new URLSearchParams(location.search);
  if (!p.has('t')) return;
  p.delete('t');
  var q = p.toString();
  history.replaceState(history.state, '', location.pathname + (q ? '?' + q : '') + location.hash);
})();"""


def _esc(value) -> str:
    return html.escape(str(value), quote=True)


def page_html(page: SharePage, pages_base: str) -> str:
    url = f"{pages_base}s/{page.token}/"
    if page.frame:
        image, width, height, card = url + "frame.jpg", page.frame.width, page.frame.height, "summary_large_image"
    else:
        image, width, height, card = pages_base + CARD_ICON, 180, 180, "summary"
    tags = [
        ("property", "og:type", "video.other"),
        ("property", "og:site_name", SITE_NAME),
        ("property", "og:title", page.title),
        ("property", "og:description", page.description),
        ("property", "og:url", url),
        ("property", "og:image", image),
        ("property", "og:image:width", width),
        ("property", "og:image:height", height),
        ("name", "twitter:card", card),
        ("name", "robots", "noindex"),
        *(("name", key, value) for key, value in _HOME_SCREEN_TAGS),
        ("name", "apple-mobile-web-app-title", page.name or page.title),
    ]
    metas = "\n".join(f'<meta {kind}="{key}" content="{_esc(value)}">' for kind, key, value in tags)
    route = f"#/s/{page.token}"
    # The app's icon, not the video's frame: a frame is not square, and the
    # first one YouTube has may be a title card or a black screen.
    return f"""<!DOCTYPE html>
<html lang="uk">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{_esc(page.title)}</title>
{metas}
<link rel="apple-touch-icon" href="../../icon.png">
<script>{_HOME_SCREEN_MOMENT % json.dumps(page.token).replace('"', "'")}</script>
<link rel="stylesheet" href="../../css/tokens.css">
<style>{_STYLE}</style>
</head>
<body>
<noscript><p><a href="../../{_esc(route)}">{_esc(page.title)}</a></p></noscript>
<script>{_FRAME % json.dumps(route).replace('"', "'")}</script>
</body>
</html>
"""


def _write_copies(page: SharePage, site: Path) -> None:
    """What `loadShareCopy` in site/js/app.js reads."""
    folder = site / "shared"
    folder.mkdir(exist_ok=True)
    for srt in page.srts:
        copy = {
            "talk": page.talk_id,
            "video": page.slug,
            "title": page.title,
            "ref": page.video_ref,
            "srt": srt.read_text(encoding="utf-8-sig"),
        }
        (folder / f"{page.token}.{srt.stem}.json").write_text(json.dumps(copy, ensure_ascii=False), encoding="utf-8")


def build(talks: Path, site: Path, pages_base: str, fetch=_fetch) -> list[SharePage]:
    pages = []
    for meta in sorted(Path(talks).glob("*/meta.yaml")):
        pages.extend(_pages_for(meta.parent))
    seen = {}
    for page in pages:
        other = seen.setdefault(page.token, page)
        if other is not page:
            raise RuntimeError(
                f"share token {page.token} names both {other.talk_id}/{other.slug} and {page.talk_id}/{page.slug}"
            )
    with concurrent.futures.ThreadPoolExecutor(FETCH_WORKERS) as pool:
        frames = pool.map(lambda p: _frame(p.video_ref, fetch), pages)
        for page, frame in zip(pages, frames, strict=True):
            page.frame = frame
    base = pages_base.rstrip("/") + "/"
    for page in pages:
        out = Path(site) / "s" / page.token
        out.mkdir(parents=True, exist_ok=True)
        if page.frame:
            (out / "frame.jpg").write_bytes(page.frame.data)
        (out / "index.html").write_text(page_html(page, base), encoding="utf-8")
        _write_copies(page, Path(site))
    if not all(page.frame for page in pages):
        (Path(site) / CARD_ICON).write_bytes((Path(site) / "icon.png").read_bytes())
    return pages


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--talks", default="talks", help="the talks directory")
    parser.add_argument(
        "--site", default="site", help="the site being deployed; pages go to its s/, copies to its shared/"
    )
    parser.add_argument("--pages-base", required=True, help="the site's own Pages URL")
    args = parser.parse_args(argv)
    try:
        pages = build(Path(args.talks), Path(args.site), args.pages_base)
    except RuntimeError as e:
        print(f"::error::{e}")
        sys.exit(1)
    # Counts only: a frame URL would print the video's id into a public log.
    framed = sum(1 for p in pages if p.frame)
    print(f"share pages: {len(pages)}, with a frame: {framed}")


if __name__ == "__main__":
    main()
