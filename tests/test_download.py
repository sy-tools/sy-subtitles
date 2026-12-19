"""Tests for tools.download — extract_transcript method."""

import contextlib
import json
from pathlib import Path

import pytest
import yaml
from bs4 import BeautifulSoup

from tools import download
from tools.download import AmrutaDownloader, setup_talk
from tools.schemas import validate_meta_yaml
from tools.text_normalize import check_text
from tools.vimeo_codec import decode_video_ref, decode_video_source, encode_video_ref


def _make_soup(body_html):
    """Wrap HTML in a minimal page with entry-content div."""
    html = f'<html><body><div class="entry-content">{body_html}</div></body></html>'
    return BeautifulSoup(html, "html.parser")


def _extract(body_html):
    dl = AmrutaDownloader.__new__(AmrutaDownloader)
    soup = _make_soup(body_html)
    return dl.extract_transcript(soup)


# --- inline tags ---


def test_inline_em_preserved():
    """<em> inside <p> should NOT create a line break."""
    html = "<p>the electromagnetic force and also <em>pranava</em>: that is</p>"
    result = _extract(html)
    assert result == "the electromagnetic force and also pranava: that is"


def test_inline_strong_preserved():
    html = "<p>This is <strong>very</strong> important.</p>"
    result = _extract(html)
    assert result == "This is very important."


def test_inline_nested_tags():
    html = "<p>Word <em><strong>bold italic</strong></em> end.</p>"
    result = _extract(html)
    assert result == "Word bold italic end."


def test_inline_anchor_preserved():
    html = '<p>Visit <a href="http://example.com">this link</a> please.</p>'
    result = _extract(html)
    assert result == "Visit this link please."


def test_inline_span_preserved():
    html = '<p>Some <span class="highlight">highlighted</span> text.</p>'
    result = _extract(html)
    assert result == "Some highlighted text."


# --- <br> handling ---


def test_br_creates_newline():
    """<br> inside a block element should produce a line break."""
    html = "<h4>19 September 1993<br/>Ganesha Puja<br/>Cabella (Italy)</h4>"
    result = _extract(html)
    assert result == "19 September 1993\nGanesha Puja\nCabella (Italy)"


def test_br_mixed_with_inline():
    html = "<p>Line one with <em>emphasis</em><br/>Line two</p>"
    result = _extract(html)
    assert result == "Line one with emphasis\nLine two"


# --- multiple paragraphs ---


def test_multiple_paragraphs():
    html = "<p>First paragraph.</p><p>Second paragraph.</p>"
    result = _extract(html)
    assert result == "First paragraph.\nSecond paragraph."


def test_heading_separated_from_body():
    """Blank line between heading and first paragraph."""
    html = "<h4>Title</h4><p>Body text.</p>"
    result = _extract(html)
    assert result == "Title\n\nBody text."


def test_consecutive_headings_no_blank_line():
    """No blank line between consecutive headings."""
    html = "<h3>Main</h3><h4>Sub</h4><p>Body.</p>"
    result = _extract(html)
    assert result == "Main\nSub\n\nBody."


def test_amruta_header_format():
    """Full amruta.org header with <br> + paragraph body."""
    html = (
        '<h4 class="wp-block-heading post">'
        "19 September 1993<br/>Ganesha Puja<br/>Cabella (Italy)<br/>"
        "Talk Language: English | Transcript (English) – VERIFIED</h4>"
        '<p class="wp-block-paragraph">Today we have gathered here.</p>'
    )
    result = _extract(html)
    lines = result.split("\n")
    assert lines[0] == "19 September 1993"
    assert lines[3] == "Talk Language: English | Transcript (English) – VERIFIED"
    assert lines[4] == ""  # blank separator
    assert lines[5] == "Today we have gathered here."


# --- noise removal ---


def test_script_and_style_removed():
    html = "<script>alert(1)</script><style>.x{}</style><p>Clean text.</p>"
    result = _extract(html)
    assert result == "Clean text."


def test_embedded_video_removed():
    html = '<div class="embedded-video-wrapper"><iframe src="x"></iframe></div><p>Transcript starts here.</p>'
    result = _extract(html)
    assert result == "Transcript starts here."


def test_iframe_removed():
    html = '<p class="audios"><iframe src="soundcloud"></iframe></p><p>Text.</p>'
    result = _extract(html)
    assert result == "Text."


# --- edge cases ---


def test_empty_content_returns_none():
    html = '<div class="embedded-video-wrapper">video</div>'
    result = _extract(html)
    assert result is None


def test_whitespace_collapsed():
    html = "<p>Too   many    spaces   here.</p>"
    result = _extract(html)
    assert result == "Too many spaces here."


# --- hard-wrapped source (literal newlines inside a paragraph) ---


def test_literal_newlines_in_paragraph_collapsed():
    """Older amruta posts hard-wrap the source: a paragraph's text carries
    literal '\\n' line breaks (NOT <br>). Those are soft wraps, not paragraph
    breaks, and must collapse to single spaces — one line per paragraph.

    Regression: the 1983 Shri Saraswati Puja transcript downloaded with every
    paragraph split across ~75-char lines."""
    html = (
        "<p>It is even in the deeper sense, if you see; people who\n"
        "have created all the scientific things are also out of love to the masses, not\n"
        "for themselves.</p>"
    )
    result = _extract(html)
    assert result == (
        "It is even in the deeper sense, if you see; people who have created "
        "all the scientific things are also out of love to the masses, not for "
        "themselves."
    )


def test_nbsp_in_paragraph_collapsed():
    """A non-breaking space (U+00A0) inside paragraph text becomes a normal
    space — it must not survive into the transcript as a non-printing char."""
    html = "<p>ends up in love.\u00a0Whichever does not end up in love.</p>"
    result = _extract(html)
    assert result == "ends up in love. Whichever does not end up in love."
    assert "\u00a0" not in result


def test_prose_br_survives_newline_collapse():
    """An intentional <br> inside a paragraph still produces a line break even
    though literal source newlines around it are collapsed."""
    html = "<p>Line one\nwith soft wrap<br/>Line two\nalso wrapped</p>"
    result = _extract(html)
    assert result == "Line one with soft wrap\nLine two also wrapped"


def test_heading_literal_newlines_preserved():
    """A heading's line structure is kept regardless of how it was marked up,
    so the date/title/location/language header survives even when the source
    used literal newlines instead of <br>."""
    html = "<h4>14 January 1983\nSaraswati Puja\nDhule (India)\nTalk Language: English</h4><p>Body.</p>"
    result = _extract(html)
    lines = result.split("\n")
    assert lines[0] == "14 January 1983"
    assert lines[2] == "Dhule (India)"
    assert lines[3] == "Talk Language: English"


def test_list_items():
    html = "<ul><li>First item</li><li>Second item</li></ul>"
    result = _extract(html)
    assert result == "First item\nSecond item"


# --- deduplication ---


def test_deduplicate_removes_block_of_duplicates():
    """10 consecutive duplicate paragraphs should be removed."""
    html = "".join(f"<p>Paragraph {i}.</p>" for i in range(1, 11))
    # Append same 10 paragraphs again (duplicate block)
    html += "".join(f"<p>Paragraph {i}.</p>" for i in range(1, 11))
    html += "<p>Final paragraph.</p>"
    result = _extract(html)
    lines = result.split("\n")
    assert len(lines) == 11  # 10 unique + 1 final
    assert lines[-1] == "Final paragraph."


def test_deduplicate_keeps_short_repeats():
    """1-2 repeated paragraphs should NOT be removed (could be legitimate)."""
    html = "<p>Repeated line.</p><p>Other text.</p><p>Repeated line.</p>"
    result = _extract(html)
    lines = result.split("\n")
    assert lines.count("Repeated line.") == 2


def test_deduplicate_no_duplicates():
    """All unique paragraphs — nothing removed."""
    html = "<p>One.</p><p>Two.</p><p>Three.</p>"
    result = _extract(html)
    assert result == "One.\nTwo.\nThree."


def test_deduplicate_block_in_middle():
    """Duplicate block in the middle of content."""
    before = "".join(f"<p>Before {i}.</p>" for i in range(5))
    block = "".join(f"<p>Block {i}.</p>" for i in range(4))
    after = "".join(f"<p>After {i}.</p>" for i in range(3))
    html = before + block + after + block  # duplicate block at end
    result = _extract(html)
    lines = result.split("\n")
    # 5 + 4 + 3 = 12 unique, duplicate block of 4 removed
    assert len(lines) == 12


# --- slug uniqueness ---


def _find_videos(body_html):
    dl = AmrutaDownloader.__new__(AmrutaDownloader)
    soup = _make_soup(body_html)
    return dl.extract_video_labels(soup)


def _make_video_wrapper(vimeo_id, title):
    """Create HTML for a video with video-meta-info label."""
    return (
        '<div class="embedded-video-wrapper">'
        f'<iframe src="https://player.vimeo.com/video/{vimeo_id}?h=abc"></iframe>'
        f'<div class="video-meta-info">2001-01-01 {title}, Location, Source, 60′</div>'
        "</div>"
    )


def test_extract_videos_basic():
    """Strategy 1: two different videos with meta-info labels."""
    html = _make_video_wrapper(111, "Krishna Puja") + _make_video_wrapper(222, "Krishna Puja Talk")
    videos = _find_videos(html)
    assert len(videos) == 2
    assert videos[0]["slug"] == "Krishna-Puja"
    assert videos[0]["title"] == "Krishna Puja"
    assert "111" in videos[0]["video_url"]
    assert videos[1]["slug"] == "Krishna-Puja-Talk"
    assert videos[1]["title"] == "Krishna Puja Talk"


def test_extract_videos_fallback_strategy():
    """Strategy 2: plain iframes without wrappers, gets Video-N slugs."""
    html = (
        '<h3>First video</h3><iframe src="https://player.vimeo.com/video/111?h=abc"></iframe>'
        '<h3>Second video</h3><iframe src="https://player.vimeo.com/video/222?h=def"></iframe>'
    )
    videos = _find_videos(html)
    assert len(videos) == 2
    # Strategy 2 uses preceding label or Video-N
    assert all("video_url" in v for v in videos)


def test_extract_videos_single():
    """Single video returns list of one."""
    html = _make_video_wrapper(111, "Birthday Puja")
    videos = _find_videos(html)
    assert len(videos) == 1
    assert videos[0]["slug"] == "Birthday-Puja"


def test_unique_slugs_no_duplicates():
    """Different video names produce different slugs."""
    html = _make_video_wrapper(111, "Krishna Puja") + _make_video_wrapper(222, "Krishna Puja Talk")
    videos = _find_videos(html)
    slugs = [v["slug"] for v in videos]
    assert len(slugs) == len(set(slugs))


def test_duplicate_slugs_get_suffix():
    """Same video name twice should get unique slugs with suffix."""
    html = _make_video_wrapper(111, "Birthday Puja") + _make_video_wrapper(222, "Birthday Puja")
    videos = _find_videos(html)
    slugs = [v["slug"] for v in videos]
    assert len(slugs) == 2
    assert len(set(slugs)) == 2
    assert slugs[0] == "Birthday-Puja"
    assert slugs[1] == "Birthday-Puja-2"


def test_three_duplicate_slugs():
    """Three same names should get -2 and -3 suffixes."""
    html = "".join(_make_video_wrapper(i, "Talk") for i in range(3))
    videos = _find_videos(html)
    slugs = [v["slug"] for v in videos]
    assert slugs == ["Talk", "Talk-2", "Talk-3"]


# --- setup_talk: meta.yaml is written with obfuscated video_ref ---


def test_setup_talk_writes_obfuscated_video_ref(tmp_path):
    """meta.yaml must store an opaque video_ref, never a plaintext vimeo_url."""
    talk_dir = tmp_path / "1990-01-01_test-talk"
    talk_dir.mkdir()
    url = "https://vimeo.com/111111111/aaaaaaaaaa"
    setup_talk(
        talk_dir=str(talk_dir),
        url="https://www.amruta.org/1990/01/01/test/",
        date="1990-01-01",
        slug="test-talk",
        title="Test Talk",
        location="Somewhere",
        videos=[{"slug": "v1", "title": "V1", "video_url": url}],
    )
    meta = yaml.safe_load((talk_dir / "meta.yaml").read_text(encoding="utf-8"))
    video = meta["videos"][0]
    assert "vimeo_url" not in video
    assert "vimeo" not in video["video_ref"].lower()
    assert decode_video_ref(video["video_ref"]) == url
    # And the raw file text must not leak the link.
    assert "vimeo.com" not in (talk_dir / "meta.yaml").read_text(encoding="utf-8")


# --- YouTube-era pages: YouTube id + Bunny / Google Drive mirrors ---
#
# amruta.org moved its talks from Vimeo to YouTube. The fixture is synthetic
# (every id invented) but keeps the structure recorded on 2026-11-23: video 1
# plays through a Bunny iframe and names its YouTube id only in the details
# block; video 2 plays through a .youtube-player element and has no Bunny copy;
# video 3 has neither a Bunny copy nor an MP4 link, only the two MPG ones.

_FIXTURES = Path(__file__).parent / "fixtures"
_YT_FIXTURE = _FIXTURES / "amruta_youtube_videos.html"


def _drive_url(n):
    return f"https://drive.google.com/file/d/1Syntheticdriveid{n:02d}abcdefghijklmn/view"


_BN_LIB = "123456"
_BN_GUID = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d"
_BN_PLAY = f"https://player.mediadelivery.net/play/{_BN_LIB}/{_BN_GUID}"


def _fixture_videos():
    dl = AmrutaDownloader.__new__(AmrutaDownloader)
    return dl.extract_video_labels(BeautifulSoup(_YT_FIXTURE.read_text(encoding="utf-8"), "html.parser"))


def test_extract_videos_youtube_page():
    assert _fixture_videos() == [
        {
            "title": "Bhoomi Devi Puja Talk",
            "slug": "Bhoomi-Devi-Puja-Talk",
            "video_url": "https://www.youtube.com/watch?v=AbCdEfGhIjK",
            "media_urls": [_BN_PLAY, _drive_url(0), _drive_url(1)],
        },
        {
            "title": "Bhoomi Devi Puja",
            "slug": "Bhoomi-Devi-Puja",
            "video_url": "https://www.youtube.com/watch?v=ZyXwVuTsRqP",
            "media_urls": [_drive_url(4), _drive_url(5)],
        },
        {
            "title": "Bhoomi Devi Puja Aarti",
            "slug": "Bhoomi-Devi-Puja-Aarti",
            "video_url": "https://www.youtube.com/watch?v=QwErTyUiOpA",
            "media_urls": [_drive_url(8), _drive_url(9)],
        },
    ]


@pytest.mark.parametrize(
    "bunny",
    [
        f'<iframe src="https://player.mediadelivery.net/embed/{_BN_LIB}/{_BN_GUID}?autoplay=false"></iframe>',
        f'<iframe src="https://iframe.mediadelivery.net/embed/{_BN_LIB}/{_BN_GUID}"></iframe>',
        f'<a href="https://player.mediadelivery.net/play/{_BN_LIB}/{_BN_GUID}?t=0" title="Watch on Bunny">Bunny</a>',
        f'<a href="https://player.mediadelivery.net/play/{_BN_LIB}/{_BN_GUID.upper()}" title="Watch on Bunny">B</a>',
    ],
    ids=["player-iframe", "legacy-iframe-host", "watch-link", "upper-case-guid"],
)
def test_extract_videos_bunny_mirror_comes_first(bunny):
    inner = (
        '<a href="https://youtu.be/AbCdEfGhIjK" title="Watch on YouTube">Watch</a>'
        f'<a href="{_drive_url(0)}" title="Download MP4 (streaming quality)">MP4</a>'
        f"{bunny}"
    )
    assert _find_videos(_yt_wrapper(inner))[0]["media_urls"] == [_BN_PLAY, _drive_url(0)]


def test_extract_videos_bunny_iframe_wins_over_the_watch_link():
    other = "ffffffff-4e5f-4a6b-8c7d-9e0f1a2b3c4d"
    inner = (
        '<div class="youtube-player" data-id="AbCdEfGhIjK"></div>'
        f'<a href="https://player.mediadelivery.net/play/{_BN_LIB}/{other}" title="Watch on Bunny">Bunny</a>'
        f'<iframe src="https://player.mediadelivery.net/embed/{_BN_LIB}/{_BN_GUID}"></iframe>'
    )
    assert _find_videos(_yt_wrapper(inner))[0]["media_urls"] == [_BN_PLAY]


@pytest.mark.parametrize(
    "bunny",
    [
        f'<iframe src="https://player.mediadelivery.net/embed/{_BN_LIB}"></iframe>',
        f'<a href="https://player.mediadelivery.net/play/{_BN_LIB}/{_BN_GUID}0" title="Watch on Bunny">B</a>',
        f'<a href="https://evil.example/?u=https://player.mediadelivery.net/play/{_BN_LIB}/{_BN_GUID}"'
        ' title="Watch on Bunny">B</a>',
    ],
    ids=["no-guid", "guid-too-long", "foreign-host"],
)
def test_extract_videos_bunny_link_the_codec_rejects_is_left_out(bunny):
    inner = '<div class="youtube-player" data-id="AbCdEfGhIjK"></div>' + bunny
    assert _find_videos(_yt_wrapper(inner))[0]["media_urls"] == []


def test_extract_videos_bunny_alone_is_not_a_video_link():
    """Bunny is a download mirror of a YouTube video, never the video itself:
    with no YouTube id the wrapper is a linkless video, mirrors and all."""
    inner = f'<iframe src="https://player.mediadelivery.net/embed/{_BN_LIB}/{_BN_GUID}"></iframe>'
    assert _find_videos(_yt_wrapper(inner))[0] == {
        "title": "Some Puja",
        "slug": "Some-Puja",
        "video_url": "",
        "media_urls": [],
    }


def test_extract_videos_vimeo_has_no_media_urls():
    videos = _find_videos(_make_video_wrapper(111, "Krishna Puja"))
    assert videos == [
        {
            "title": "Krishna Puja",
            "slug": "Krishna-Puja",
            "video_url": "https://vimeo.com/111/abc",
            "media_urls": [],
        }
    ]


def _yt_wrapper(inner, title="Some Puja"):
    return (
        '<div class="embedded-video-wrapper">'
        f"{inner}"
        f'<div class="video-meta-info">2001-01-01 {title}, Location, Source, 60′</div>'
        "</div>"
    )


@pytest.mark.parametrize(
    "inner",
    [
        '<div class="youtube-player" data-id="AbCdEfGhIjK"></div>',
        '<a href="https://youtu.be/AbCdEfGhIjK" title="Watch on YouTube">Watch on YouTube</a>',
        '<a href="https://www.youtube.com/watch?v=AbCdEfGhIjK" title="Watch on YouTube">Watch</a>',
        '<div class="custom-collapsible" id="collapse-AbCdEfGhIjK"></div>',
    ],
    ids=["youtube-player", "watch-link-short", "watch-link-long", "collapse-id"],
)
def test_extract_videos_youtube_id_sources(inner):
    videos = _find_videos(_yt_wrapper(inner))
    assert [v["video_url"] for v in videos] == ["https://www.youtube.com/watch?v=AbCdEfGhIjK"]


def test_extract_videos_youtube_id_source_order():
    """.youtube-player wins over the watch link, which wins over collapse-<id>."""
    player = '<div class="youtube-player" data-id="AAAAAAAAAAA"></div>'
    link = '<a href="https://youtu.be/BBBBBBBBBBB" title="Watch on YouTube">Watch</a>'
    collapse = '<div id="collapse-CCCCCCCCCCC"></div>'
    assert _find_videos(_yt_wrapper(collapse + link + player))[0]["video_url"].endswith("v=AAAAAAAAAAA")
    assert _find_videos(_yt_wrapper(collapse + link))[0]["video_url"].endswith("v=BBBBBBBBBBB")


@pytest.mark.parametrize(
    "href",
    [
        "https://youtu.be/AbCdEfGhIjK/extra",
        "https://www.youtube.com/shorts/AbCdEfGhIjK",
        "https://www.youtube.com/live/AbCdEfGhIjK",
        "https://youtu.be/AbCdEfGhIjKL",
        "https://player.mediadelivery.net/play/000000/AbCdEfGhIjK",
    ],
)
def test_extract_videos_rejects_a_watch_link_the_codec_rejects(href):
    """The scraper reads a link with tools.vimeo_codec, not a parser of its
    own: a link the codec cannot encode is not taken as a YouTube id, since
    setup_talk could not store it."""
    with pytest.raises(ValueError):
        encode_video_ref(href)
    videos = _find_videos(_yt_wrapper(f'<a href="{href}" title="Watch on YouTube">Watch</a>'))
    assert [v["video_url"] for v in videos] == [""]


@pytest.mark.parametrize("bare", ["AbCdEfGhIjK?x=1", "AbCdEfGhIjK/", "AbCdEfGhIj", "AbCdEfGhIjKL"])
def test_extract_videos_bare_id_must_be_exactly_an_id(bare):
    """data-id and collapse-<id> carry a bare id, not a link: nothing but the id."""
    for inner in (f'<div class="youtube-player" data-id="{bare}"></div>', f'<div id="collapse-{bare}"></div>'):
        assert [v["video_url"] for v in _find_videos(_yt_wrapper(inner))] == [""]


def test_extract_videos_drive_links_are_read_by_the_codec():
    """Same for the mirrors: only a link the codec encodes as a Drive file is kept."""
    bad = "https://drive.google.com/file/d/1Syntheticdriveid00abcdefghijklmn!/view"
    with pytest.raises(ValueError):
        encode_video_ref(bad)
    inner = (
        '<div class="youtube-player" data-id="AbCdEfGhIjK"></div>'
        f'<a href="{bad}" title="Download MP4 (streaming quality)">MP4</a>'
        f'<a href="{_drive_url(1)}?usp=sharing" title="Download MP4 (streaming quality) Server 2">MP4 2</a>'
    )
    assert _find_videos(_yt_wrapper(inner))[0]["media_urls"] == [_drive_url(1)]


def test_extract_videos_vimeo_iframe_keeps_the_vimeo_path():
    """A wrapper with a Vimeo iframe is a Vimeo video whatever else it holds."""
    inner = (
        '<iframe src="https://player.vimeo.com/video/111?h=abc"></iframe>'
        '<a href="https://youtu.be/AbCdEfGhIjK" title="Watch on YouTube">Watch</a>'
        f'<a href="{_drive_url(0)}" title="Download MP4 (streaming quality)">MP4</a>'
    )
    videos = _find_videos(_yt_wrapper(inner))
    assert videos[0]["video_url"] == "https://vimeo.com/111/abc"
    assert videos[0]["media_urls"] == []


def test_extract_videos_mp4_links_leave_the_mpg_ones_out_in_page_order():
    """An MP4 copy, when there is one, is all the Drive mirrors a video
    needs: the MPGs beside it are the same cut, several times the size."""
    inner = (
        '<div class="youtube-player" data-id="AbCdEfGhIjK"></div>'
        f'<a href="{_drive_url(2)}" title="Download MPG (full quality)">MPG</a>'
        f'<a href="{_drive_url(1)}" title="Download MP4 (streaming quality) Server 2">MP4 2</a>'
        f'<a href="{_drive_url(0)}" title="Download MP4 (streaming quality)">MP4</a>'
        '<a href="https://drive.google.com/drive/folders/1Syntheticdriveid09abcdefghijklmn"'
        ' title="Download MP4 folder">folder</a>'
    )
    assert _find_videos(_yt_wrapper(inner))[0]["media_urls"] == [_drive_url(1), _drive_url(0)]


def test_extract_videos_mpg_links_are_the_last_resort_main_server_first():
    """No MP4 link at all: the MPG ones are the only Drive copy there is, so
    they are kept — the main server first, then Server 2, whatever the page
    order."""
    inner = (
        '<div class="youtube-player" data-id="AbCdEfGhIjK"></div>'
        f'<a href="{_drive_url(3)}" title="Download MPG (full quality) Server 2">MPG 2</a>'
        f'<a href="{_drive_url(2)}" title="Download MPG (full quality)">MPG</a>'
    )
    assert _find_videos(_yt_wrapper(inner))[0]["media_urls"] == [_drive_url(2), _drive_url(3)]


def test_extract_videos_mpg_fallback_still_comes_after_bunny():
    inner = (
        '<a href="https://youtu.be/AbCdEfGhIjK" title="Watch on YouTube">Watch</a>'
        f'<iframe src="https://player.mediadelivery.net/embed/{_BN_LIB}/{_BN_GUID}"></iframe>'
        f'<a href="{_drive_url(2)}" title="Download MPG (full quality)">MPG</a>'
    )
    assert _find_videos(_yt_wrapper(inner))[0]["media_urls"] == [_BN_PLAY, _drive_url(2)]


def test_extract_videos_mp4_link_the_codec_rejects_does_not_count_as_an_mp4():
    """The fallback is decided by the links that can be stored, not by titles:
    an MP4 link the codec cannot encode leaves the video with no MP4 mirror,
    so its MPGs are kept."""
    bad = "https://drive.google.com/file/d/1Syntheticdriveid00abcdefghijklmn!/view"
    inner = (
        '<div class="youtube-player" data-id="AbCdEfGhIjK"></div>'
        f'<a href="{bad}" title="Download MP4 (streaming quality)">MP4</a>'
        f'<a href="{_drive_url(2)}" title="Download MPG (full quality)">MPG</a>'
    )
    assert _find_videos(_yt_wrapper(inner))[0]["media_urls"] == [_drive_url(2)]


def test_extract_videos_wrapper_without_any_id_is_a_linkless_video():
    """No Vimeo iframe and no YouTube id anywhere: the video is still listed,
    with no link, rather than dropped or crashing the scrape."""
    inner = (
        '<iframe src="https://iframe.mediadelivery.net/embed/000000/00000000-0000"></iframe>'
        '<div id="collapse-tooshort"></div>'
        f'<a href="{_drive_url(0)}" title="Download MP4 (streaming quality)">MP4</a>'
    )
    videos = _find_videos(_yt_wrapper(inner, "Mystery Puja") + _make_video_wrapper(222, "Krishna Puja"))
    assert videos == [
        {"title": "Mystery Puja", "slug": "Mystery-Puja", "video_url": "", "media_urls": []},
        {
            "title": "Krishna Puja",
            "slug": "Krishna-Puja",
            "video_url": "https://vimeo.com/222/abc",
            "media_urls": [],
        },
    ]


def _setup(tmp_path, videos):
    talk_dir = tmp_path / "1982-07-12_test-talk"
    talk_dir.mkdir()
    setup_talk(
        talk_dir=str(talk_dir),
        url="https://www.amruta.org/1982/07/12/test/",
        date="1982-07-12",
        slug="test-talk",
        title="Test Talk",
        location="Somewhere",
        videos=videos,
    )
    return (talk_dir / "meta.yaml").read_text(encoding="utf-8")


def test_setup_talk_writes_youtube_ref_and_media_refs(tmp_path):
    text = _setup(tmp_path, _fixture_videos())
    videos = yaml.safe_load(text)["videos"]
    assert [list(v) for v in videos] == [["slug", "title", "video_ref", "media_refs"]] * 3
    first = decode_video_source(videos[0]["video_ref"])
    assert (first.provider, first.id) == ("yt", "AbCdEfGhIjK")
    assert [decode_video_source(r).provider for r in videos[0]["media_refs"]] == ["bn", "gd", "gd"]
    assert [decode_video_ref(r) for r in videos[0]["media_refs"]] == [_BN_PLAY, _drive_url(0), _drive_url(1)]
    assert [decode_video_ref(r) for r in videos[1]["media_refs"]] == [_drive_url(4), _drive_url(5)]
    assert [decode_video_ref(r) for r in videos[2]["media_refs"]] == [_drive_url(8), _drive_url(9)]
    # Nothing plaintext reaches the file, and what is written passes the schema.
    for needle in ("youtu", "drive.google", "AbCdEfGhIjK", "Syntheticdriveid", "mediadelivery", _BN_GUID):
        assert needle not in text
    validate_meta_yaml(str(tmp_path / "1982-07-12_test-talk" / "meta.yaml"))


def test_setup_talk_matches_the_add_form(tmp_path):
    """Same videos, same refs as site/js/add_talk_data.js buildMetaYaml — both
    sides read the one fixture (tests/test_add_talk_data.js is the other)."""
    parity = json.loads((_FIXTURES / "add_talk_meta_parity.json").read_text(encoding="utf-8"))
    text = _setup(tmp_path, parity["videos"])
    assert yaml.safe_load(text)["videos"] == parity["expected"]
    # The block-list layout is the form's too: media_refs right under video_ref.
    assert "  video_ref: r2PhlkCSAJPEkiCCBSFQo\n  media_refs:\n  - r2" in text


def test_setup_talk_never_writes_media_refs_without_a_youtube_video(tmp_path):
    """tools/schemas.py allows media_refs only next to a YouTube video_ref."""
    text = _setup(
        tmp_path,
        [
            {"slug": "a", "title": "A", "video_url": "https://vimeo.com/1/2", "media_urls": [_drive_url(0)]},
            {"slug": "b", "title": "B", "video_url": "", "media_urls": [_drive_url(0)]},
        ],
    )
    assert "media_refs" not in text


# --- download_talk_all: only Vimeo is fetched from here ---


def test_download_talk_all_fetches_only_vimeo_videos(monkeypatch, tmp_path):
    """SRTs and video files are pulled with yt-dlp from Vimeo alone. A YouTube
    video, or one with no link, is listed but nothing is fetched for it."""
    dl = AmrutaDownloader.__new__(AmrutaDownloader)
    fetched = []
    monkeypatch.setattr(dl, "download_vimeo_subs", lambda url, out: fetched.append(("srt", url)) or [])
    monkeypatch.setattr(dl, "download_video", lambda url, out: fetched.append(("video", url)))
    html = (
        _YT_FIXTURE.read_text(encoding="utf-8")
        + _make_video_wrapper(333, "Old Vimeo Cut")
        + _yt_wrapper("", "Linkless")
    )
    result = dl.download_talk_all(
        "https://www.amruta.org/1982/07/12/test/",
        str(tmp_path / "talk"),
        what="all",
        soup=BeautifulSoup(html, "html.parser"),
    )
    assert len(result["videos"]) == 5
    assert fetched == [("srt", "https://vimeo.com/333/abc"), ("video", "https://vimeo.com/333/abc")]


# --- yt-dlp is handed the embed URL form ---


def _capture_ytdlp_cmd(monkeypatch):
    """Record the argv of the next subprocess.run call instead of running it."""
    captured = []

    def fake_run(cmd, **kwargs):
        captured.append(cmd)
        return None

    monkeypatch.setattr(download.subprocess, "run", fake_run)
    return captured


def test_download_video_uses_player_url(monkeypatch, tmp_path):
    """Vimeo 401s on the API yt-dlp uses for vimeo.com/<id>/<hash> links."""
    captured = _capture_ytdlp_cmd(monkeypatch)
    dl = AmrutaDownloader.__new__(AmrutaDownloader)
    dl.download_video("https://vimeo.com/111111111/aaaaaaaaaa", str(tmp_path / "video.mp4"))
    assert captured[0][-1] == "https://player.vimeo.com/video/111111111?h=aaaaaaaaaa"


def test_download_vimeo_subs_uses_player_url(monkeypatch, tmp_path):
    captured = _capture_ytdlp_cmd(monkeypatch)
    monkeypatch.setattr(download.shutil, "which", lambda name: "/usr/bin/yt-dlp")
    monkeypatch.setattr(download.globmod, "glob", lambda pattern: [])
    dl = AmrutaDownloader.__new__(AmrutaDownloader)
    dl.download_vimeo_subs("https://vimeo.com/111111111/aaaaaaaaaa", str(tmp_path))
    assert captured[0][-1] == "https://player.vimeo.com/video/111111111?h=aaaaaaaaaa"


def test_download_vimeo_subs_strips_stray_bom(monkeypatch, tmp_path):
    def fake_run(cmd, **kwargs):
        (Path(cmd[cmd.index("-o") + 1]).parent / "111111111.en.srt").write_text(
            "1\r\n00:00:01,000 --> 00:00:02,000\r\n\ufeffToday is the eighth day\r\n",
            encoding="utf-8",
        )

    monkeypatch.setattr(download.subprocess, "run", fake_run)
    monkeypatch.setattr(download.shutil, "which", lambda name: "/usr/bin/yt-dlp")
    dl = AmrutaDownloader.__new__(AmrutaDownloader)
    [path] = dl.download_vimeo_subs("https://vimeo.com/111111111/aaaaaaaaaa", str(tmp_path))

    text = (tmp_path / "en.srt").read_text(encoding="utf-8")
    assert path == str(tmp_path / "en.srt")
    assert check_text(text, uk=False) == []
    assert "00:00:01,000 --> 00:00:02,000\nToday is the eighth day" in text


def test_download_vimeo_subs_converts_vtt_without_ffmpeg(monkeypatch, tmp_path):
    """yt-dlp's --convert-subs needs ffmpeg, and installing ffmpeg is what held
    new-talk.yml for minutes. Vimeo serves WebVTT; the converter amruta's own
    captions already go through turns it into the SRT the repo keeps."""
    captured = []

    def fake_run(cmd, **kwargs):
        captured.append(cmd)
        (Path(cmd[cmd.index("-o") + 1]).parent / "111111111.en.vtt").write_text(
            "WEBVTT\n\n1\n00:00:01.000 --> 00:00:02.500\nToday is the eighth day\n",
            encoding="utf-8",
        )

    monkeypatch.setattr(download.subprocess, "run", fake_run)
    monkeypatch.setattr(download.shutil, "which", lambda name: "/usr/bin/yt-dlp")
    dl = AmrutaDownloader.__new__(AmrutaDownloader)
    [path] = dl.download_vimeo_subs("https://vimeo.com/111111111/aaaaaaaaaa", str(tmp_path))

    assert "--convert-subs" not in captured[0]
    assert path == str(tmp_path / "en.srt")
    assert sorted(p.name for p in tmp_path.iterdir()) == ["en.srt"]
    assert (tmp_path / "en.srt").read_text(encoding="utf-8") == (
        "1\n00:00:01,000 --> 00:00:02,500\nToday is the eighth day\n\n"
    )


@pytest.mark.parametrize(
    "name,body",
    [
        ("111111111.en.vtt", "not a caption track"),  # the converter refuses it
        ("111111111.en.ttml", "<tt/>"),  # a format nobody converts
    ],
)
def test_download_vimeo_subs_leaves_no_track_named_by_the_video_id(monkeypatch, tmp_path, name, body):
    """The setup job commits the whole talk directory, and a file named by the
    Vimeo id is a real video id pushed in plaintext."""

    def fake_run(cmd, **kwargs):
        (Path(cmd[cmd.index("-o") + 1]).parent / name).write_text(body, encoding="utf-8")

    monkeypatch.setattr(download.subprocess, "run", fake_run)
    monkeypatch.setattr(download.shutil, "which", lambda name: "/usr/bin/yt-dlp")
    dl = AmrutaDownloader.__new__(AmrutaDownloader)
    with contextlib.suppress(ValueError):
        dl.download_vimeo_subs("https://vimeo.com/111111111/aaaaaaaaaa", str(tmp_path))
    assert [p.name for p in tmp_path.iterdir() if "111111111" in p.name] == []


def test_download_vimeo_subs_writes_nothing_for_an_empty_track(monkeypatch, tmp_path):
    """A 0-byte en.srt would read as "has EN subtitles" to every later step."""

    def fake_run(cmd, **kwargs):
        (Path(cmd[cmd.index("-o") + 1]).parent / "111111111.en.vtt").write_text("WEBVTT\n\n", encoding="utf-8")

    monkeypatch.setattr(download.subprocess, "run", fake_run)
    monkeypatch.setattr(download.shutil, "which", lambda name: "/usr/bin/yt-dlp")
    dl = AmrutaDownloader.__new__(AmrutaDownloader)
    assert dl.download_vimeo_subs("https://vimeo.com/111111111/aaaaaaaaaa", str(tmp_path)) == []
    assert list(tmp_path.iterdir()) == []
