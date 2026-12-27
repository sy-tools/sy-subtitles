import json
import re
from pathlib import Path

import pytest

from tools import share_pages
from tools.vimeo_codec import encode_video_ref

VECTORS = json.loads((Path(__file__).parent / "fixtures" / "share_token_vectors.json").read_text(encoding="utf-8"))
BASE = "https://sy-tools.github.io/sy-subtitles/"
YT_ID = "AbCdEfGhIjK"
JPEG = b"\xff\xd8\xff" + b"0" * 5000


def _talk(root, talk_id, meta, srts):
    d = root / "talks" / talk_id
    d.mkdir(parents=True)
    (d / "meta.yaml").write_text(meta, encoding="utf-8")
    for rel in srts:
        p = d / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text("1\n00:00:01,000 --> 00:00:02,000\nx\n", encoding="utf-8")


def _meta(title, videos, date="2001-01-01", location="Mumbai, India"):
    lines = [f"title: '{title}'", f"date: '{date}'", f"location: {location}", "videos:"]
    for slug, vtitle, ref in videos:
        lines += [f"- slug: {slug}", f"  title: {vtitle}"]
        if ref:
            lines.append(f"  video_ref: {ref}")
    return "\n".join(lines) + "\n"


YT_REF = encode_video_ref(f"https://www.youtube.com/watch?v={YT_ID}")
VIMEO_REF = encode_video_ref("https://vimeo.com/123456789/abcdef0123")


def _fetch_ok(url):
    return JPEG if "maxresdefault" in url else None


def _fetch_none(url):
    return None


@pytest.mark.parametrize("v", VECTORS, ids=lambda v: v["token"])
def test_token_is_the_one_the_app_computes(v):
    assert share_pages.share_token(v["talk_id"], v["video_slug"]) == v["token"]


def test_a_page_is_written_for_each_video_with_subtitles(tmp_path):
    _talk(
        tmp_path,
        "2001-01-01_Test-Talk",
        _meta("Test Talk", [("A", "Part A", YT_REF), ("B", "Part B", YT_REF), ("C", "No subs", YT_REF)]),
        ["A/final/uk.srt", "B/final/en.srt", "C/source/en.srt"],
    )
    out = tmp_path / "site"
    pages = share_pages.build(tmp_path / "talks", out, BASE, fetch=_fetch_ok)
    tokens = {share_pages.share_token("2001-01-01_Test-Talk", s) for s in ("A", "B")}
    assert {p.token for p in pages} == tokens
    for token in tokens:
        assert (out / "s" / token / "index.html").is_file()


def test_the_page_carries_the_talk_and_its_frame(tmp_path):
    _talk(tmp_path, "2001-01-01_T", _meta("Shri Ganesha Puja", [("main", "Talk", YT_REF)]), ["main/final/uk.srt"])
    out = tmp_path / "site"
    [page] = share_pages.build(tmp_path / "talks", out, BASE, fetch=_fetch_ok)
    html = (out / "s" / page.token / "index.html").read_text(encoding="utf-8")
    url = f"{BASE}s/{page.token}/"
    assert '<meta property="og:title" content="Shri Ganesha Puja">' in html
    assert '<meta property="og:description" content="01.01.2001 · Mumbai, India">' in html
    assert f'<meta property="og:url" content="{url}">' in html
    assert f'<meta property="og:image" content="{url}frame.jpg">' in html
    assert '<meta name="twitter:card" content="summary_large_image">' in html
    assert (out / "s" / page.token / "frame.jpg").read_bytes() == JPEG


def test_a_talk_of_several_videos_names_the_video_too(tmp_path):
    _talk(
        tmp_path,
        "2001-01-01_T",
        _meta("Seminar", [("d1", "Day 1", YT_REF), ("d2", "Day 2", YT_REF)]),
        ["d1/final/uk.srt", "d2/final/uk.srt"],
    )
    pages = share_pages.build(tmp_path / "talks", tmp_path / "site", BASE, fetch=_fetch_ok)
    html = (tmp_path / "site" / "s" / share_pages.share_token("2001-01-01_T", "d2") / "index.html").read_text()
    assert len(pages) == 2
    assert '<meta property="og:title" content="Seminar — Day 2">' in html


def test_without_a_frame_the_page_shows_the_app_icon_from_under_s(tmp_path):
    _talk(tmp_path, "2001-01-01_T", _meta("T", [("main", "Talk", VIMEO_REF)]), ["main/final/uk.srt"])
    site = tmp_path / "site"
    site.mkdir()
    (site / "icon.png").write_bytes(b"\x89PNG icon")
    [page] = share_pages.build(tmp_path / "talks", site, BASE, fetch=_fetch_none)
    d = site / "s" / page.token
    html = (d / "index.html").read_text()
    assert f'<meta property="og:image" content="{BASE}s/icon.png">' in html
    assert (site / "s" / "icon.png").read_bytes() == b"\x89PNG icon"
    assert '<meta name="twitter:card" content="summary">' in html
    assert not (d / "frame.jpg").exists()


def test_the_smaller_youtube_frame_is_taken_when_the_large_one_is_missing(tmp_path):
    _talk(tmp_path, "2001-01-01_T", _meta("T", [("main", "Talk", YT_REF)]), ["main/final/uk.srt"])
    asked = []

    def fetch(url):
        asked.append(url)
        return JPEG if "hqdefault" in url else None

    [page] = share_pages.build(tmp_path / "talks", tmp_path / "site", BASE, fetch=fetch)
    html = (tmp_path / "site" / "s" / page.token / "index.html").read_text()
    assert [u.rsplit("/", 1)[1] for u in asked] == ["maxresdefault.jpg", "hqdefault.jpg"]
    assert '<meta property="og:image:width" content="480">' in html


def test_no_video_id_reaches_the_page(tmp_path):
    _talk(tmp_path, "2001-01-01_T", _meta("T", [("main", "Talk", YT_REF)]), ["main/final/uk.srt"])
    [page] = share_pages.build(tmp_path / "talks", tmp_path / "site", BASE, fetch=_fetch_ok)
    html = (tmp_path / "site" / "s" / page.token / "index.html").read_text()
    assert YT_ID not in html
    assert "2001-01-01_T" not in html
    [copy] = (tmp_path / "site" / "shared").iterdir()
    assert YT_ID not in copy.read_text(encoding="utf-8")


def test_each_language_of_a_video_has_a_copy_of_what_the_app_reads(tmp_path):
    other_ref = encode_video_ref("https://www.youtube.com/watch?v=KjIhGfEdCbA")
    _talk(
        tmp_path,
        "2001-01-01_T",
        _meta("Seminar", [("d1", "Day 1", YT_REF), ("d2", "Day 2", other_ref)]),
        ["d1/final/uk.srt", "d1/final/en.srt", "d2/final/uk.srt"],
    )
    # A byte order mark is no part of the text.
    (tmp_path / "talks/2001-01-01_T/d1/final/en.srt").write_bytes(
        b"\xef\xbb\xbf1\n00:00:01,000 --> 00:00:02,000\n\xc3\xa9\n"
    )
    share_pages.build(tmp_path / "talks", tmp_path / "site", BASE, fetch=_fetch_ok)

    d1, d2 = (share_pages.share_token("2001-01-01_T", slug) for slug in ("d1", "d2"))
    talk, srt = "2001-01-01_T", "1\n00:00:01,000 --> 00:00:02,000\n"
    day1 = {"talk": talk, "video": "d1", "title": "Seminar — Day 1", "ref": YT_REF}
    day2 = {"talk": talk, "video": "d2", "title": "Seminar — Day 2", "ref": other_ref}
    # Not under s/, which robots.txt opens for the messengers' previews.
    copies = (tmp_path / "site" / "shared").iterdir()
    assert {p.name: json.loads(p.read_text(encoding="utf-8")) for p in copies} == {
        f"{d1}.uk.json": {**day1, "srt": srt + "x\n"},
        f"{d1}.en.json": {**day1, "srt": srt + "é\n"},
        f"{d2}.uk.json": {**day2, "srt": srt + "x\n"},
    }


def test_the_page_shows_the_app_in_place_never_forwarding(tmp_path):
    _talk(tmp_path, "2001-01-01_T", _meta("T", [("main", "Talk", YT_REF)]), ["main/final/uk.srt"])
    [page] = share_pages.build(tmp_path / "talks", tmp_path / "site", BASE, fetch=_fetch_ok)
    html = (tmp_path / "site" / "s" / page.token / "index.html").read_text()
    assert not re.search(r"<meta[^>]*http-equiv", html, re.IGNORECASE)
    assert "location.replace" not in html
    assert "iframe" in html
    # Same-origin frames may go fullscreen by default in Chromium, not in
    # every browser; the app's corner button needs it.
    assert re.search(r"\.allow\s*=\s*'autoplay; fullscreen'", html)
    assert re.search(r"\.allowFullscreen\s*=\s*true", html)
    assert f"'#/s/{page.token}'" in html or f'"#/s/{page.token}"' in html


# A phone's browser hides its bars only as the page scrolls; a page as tall as
# the screen with the bars away (lvh) scrolls by just their height. Emulation
# has no bars, so the e2e lanes cannot tell lvh from the window.
NOT_FOUND = Path(__file__).parent.parent / "site" / "404.html"


@pytest.mark.parametrize(
    "page_css",
    [share_pages._STYLE, NOT_FOUND.read_text(encoding="utf-8")],
    ids=["share-page", "not-found"],
)
def test_the_page_is_as_tall_as_the_screen_without_the_browser_s_bars(page_css):
    assert "100lvh" in page_css
    assert not re.search(r"overflow\W*hidden", page_css)


def test_markup_in_a_title_is_escaped(tmp_path):
    _talk(tmp_path, "2001-01-01_T", _meta('A "B" <i>C</i>', [("main", "Talk", YT_REF)]), ["main/final/uk.srt"])
    [page] = share_pages.build(tmp_path / "talks", tmp_path / "site", BASE, fetch=_fetch_ok)
    html = (tmp_path / "site" / "s" / page.token / "index.html").read_text()
    assert "<i>C</i>" not in html
    assert 'content="A &quot;B&quot; &lt;i&gt;C&lt;/i&gt;"' in html


def test_two_videos_sharing_a_token_fail_the_build(tmp_path, monkeypatch):
    _talk(
        tmp_path,
        "2001-01-01_T",
        _meta("T", [("a", "A", YT_REF), ("b", "B", YT_REF)]),
        ["a/final/uk.srt", "b/final/uk.srt"],
    )
    monkeypatch.setattr(share_pages, "share_token", lambda talk_id, slug: "0000000000")
    with pytest.raises(RuntimeError, match="share token"):
        share_pages.build(tmp_path / "talks", tmp_path / "site", BASE, fetch=_fetch_ok)


def test_a_video_missing_from_meta_is_skipped(tmp_path):
    _talk(tmp_path, "2001-01-01_T", _meta("T", [("main", "Talk", YT_REF)]), ["main/final/uk.srt", "gone/final/uk.srt"])
    pages = share_pages.build(tmp_path / "talks", tmp_path / "site", BASE, fetch=_fetch_ok)
    assert [p.slug for p in pages] == ["main"]


def test_the_not_found_page_shows_a_share_link_in_place():
    html = (Path(__file__).parent.parent / "site" / "404.html").read_text(encoding="utf-8")
    assert not re.search(r"<meta[^>]*http-equiv", html, re.IGNORECASE)
    assert "location.replace" not in html
    assert "#/s/" in html and "iframe" in html


def _pages_html(tmp_path, title, videos=(("main", "Talk", YT_REF),)):
    _talk(tmp_path, "2001-01-01_T", _meta(title, videos), [f"{s}/final/uk.srt" for s, _, _ in videos])
    pages = share_pages.build(tmp_path / "talks", tmp_path / "site", BASE, fetch=_fetch_ok)
    return {p.slug: (tmp_path / "site" / "s" / p.token / "index.html").read_text(encoding="utf-8") for p in pages}


def test_the_page_opens_from_the_home_screen_as_an_app(tmp_path):
    html = _pages_html(tmp_path, "T")["main"]
    assert '<meta name="apple-mobile-web-app-capable" content="yes">' in html
    assert '<meta name="mobile-web-app-capable" content="yes">' in html
    assert '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">' in html
    assert '<link rel="apple-touch-icon" href="../../icon.png">' in html


def test_the_home_screen_icon_keeps_the_link_s_own_address(tmp_path):
    # With a manifest, Safari saves its start_url for the icon instead of the
    # address on screen, and one static file per video cannot hold the query.
    html = _pages_html(tmp_path, "T")["main"]
    assert not re.search(r"""rel=["']?manifest""", html)


@pytest.mark.parametrize(
    "title, name",
    [
        ("Easter Puja: You Cannot Resurrect Yourself Without Controlling Agnya", "Easter Puja — 01.01.2001"),
        ("Shri Ganesha Puja: the sanctity of marriage", "Shri Ganesha Puja — 01.01.2001"),
        ("Raksha Bandhan and Maryadas", "Raksha Bandhan and Maryadas — 01.01.2001"),
    ],
)
def test_the_home_screen_name_is_the_talk_s_name_and_its_date(tmp_path, title, name):
    html = _pages_html(tmp_path, title)["main"]
    assert f'<meta name="apple-mobile-web-app-title" content="{name}">' in html


def test_a_video_of_several_is_named_by_its_talk_not_by_its_own_title(tmp_path):
    # A video's own title is often an archive label ("... NITL-RAW") or repeats
    # the talk's; the owner chose the talk's name and date for every video.
    videos = (("d1", "Seminar Day 1 NITL-RAW", YT_REF), ("d2", "Seminar Day 2 NITL-RAW", YT_REF))
    html = _pages_html(tmp_path, "Seminar: Attention and Joy", videos)
    for slug in ("d1", "d2"):
        assert '<meta name="apple-mobile-web-app-title" content="Seminar — 01.01.2001">' in html[slug]


def test_a_talk_without_a_date_is_named_by_its_name_alone(tmp_path):
    _talk(tmp_path, "T", _meta("Easter Puja: Agnya", [("main", "Main", YT_REF)], date=""), ["main/final/uk.srt"])
    [page] = share_pages.build(tmp_path / "talks", tmp_path / "site", BASE, fetch=_fetch_ok)
    html = (tmp_path / "site" / "s" / page.token / "index.html").read_text(encoding="utf-8")
    assert '<meta name="apple-mobile-web-app-title" content="Easter Puja">' in html


def test_the_not_found_page_opens_from_the_home_screen_as_an_app_too():
    html = (Path(__file__).parent.parent / "site" / "404.html").read_text(encoding="utf-8")
    assert '<meta name="apple-mobile-web-app-capable" content="yes">' in html
    assert '<meta name="mobile-web-app-capable" content="yes">' in html
    assert '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">' in html
    assert not re.search(r"""rel=["']?manifest""", html)


def _viewport(html):
    m = re.search(r'<meta name="viewport" content="([^"]*)">', html)
    assert m, "no viewport meta"
    return m.group(1)


def test_the_page_lays_itself_out_under_the_notch_too(tmp_path):
    # Without cover, a Home Screen app launched in portrait and turned is laid
    # out between the safe areas, and iOS paints the sides around it black.
    assert "viewport-fit=cover" in _viewport(_pages_html(tmp_path, "T")["main"])


def test_the_not_found_page_lays_itself_out_under_the_notch_too():
    assert "viewport-fit=cover" in _viewport(NOT_FOUND.read_text(encoding="utf-8"))
