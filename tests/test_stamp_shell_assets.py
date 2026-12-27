import re
from pathlib import Path

import pytest

from tools.stamp_shell_assets import fingerprint, main, pin_script_src, stamped

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "site"
INDEX = SITE / "index.html"
DEPLOY = ROOT / ".github" / "workflows" / "deploy-pages.yml"
PAGES_URL = "https://sy-tools.github.io/sy-subtitles"

PAGE = """<link href="https://fonts.googleapis.com/css2?family=Inter" rel="stylesheet">
<link rel="stylesheet" href="css/tokens.css">
<link rel="stylesheet" href="css/components.css">
<script src="https://cdn.jsdelivr.net/npm/js-yaml@4/dist/js-yaml.min.js"></script>
<script src="js/vendor/js-yaml.min.js"></script>
<script src="js/i18n.js"></script>
<script defer src="js/yt_watch.js"></script>
<script>var inline = 'js/not_a_tag.js';</script>
"""
FILES = {
    "index.html": PAGE,
    "css/tokens.css": "@font-face { src: url('../fonts/Serif.ttf') format('truetype'); }",
    "css/components.css": "p { color: red }",
    "js/vendor/js-yaml.min.js": "var jsyaml;",
    "js/i18n.js": "var I18N;",
    "js/yt_watch.js": "var watch;",
    "sw.js": "var SHELL_ASSETS = ['fonts/Serif.ttf', 'js/i18n.js'];",
    "fonts/Serif.ttf": "glyphs",
}


def _published(changed=None):
    files = FILES | (changed or {})
    out = stamped(lambda path: files[path].encode())
    return {path: data.decode() for path, data in out.items()}


def _stamps(text):
    return dict(re.findall(r"""["'](?:\.\./)?([\w./-]+)\?shell=([0-9a-f]{12})["']""", text))


def test_every_own_stylesheet_and_script_is_named_by_its_own_bytes():
    out = _published()
    assert _stamps(out["index.html"]) == {
        "css/tokens.css": fingerprint(out["css/tokens.css"].encode()),
        "css/components.css": fingerprint(FILES["css/components.css"].encode()),
        "js/vendor/js-yaml.min.js": fingerprint(FILES["js/vendor/js-yaml.min.js"].encode()),
        "js/i18n.js": fingerprint(FILES["js/i18n.js"].encode()),
        "js/yt_watch.js": fingerprint(FILES["js/yt_watch.js"].encode()),
    }


def test_a_changed_file_leaves_the_others_their_names():
    before = _stamps(_published()["index.html"])
    after = _stamps(_published({"js/i18n.js": "var I18N = {};"})["index.html"])
    assert {path for path in before if before[path] != after[path]} == {"js/i18n.js"}


def test_a_font_is_named_by_its_own_bytes_wherever_it_is_named():
    out = _published()
    serif = {"fonts/Serif.ttf": fingerprint(b"glyphs")}
    assert _stamps(out["css/tokens.css"]) == serif
    assert _stamps(out["sw.js"]) == serif


def test_a_changed_font_gives_its_stylesheet_a_new_name():
    before, after = _published(), _published({"fonts/Serif.ttf": "other glyphs"})
    assert _stamps(before["index.html"])["css/tokens.css"] != _stamps(after["index.html"])["css/tokens.css"]


def test_what_is_not_the_page_s_own_shell_is_left_alone():
    out = _published()["index.html"]
    assert 'href="https://fonts.googleapis.com/css2?family=Inter"' in out
    assert 'src="https://cdn.jsdelivr.net/npm/js-yaml@4/dist/js-yaml.min.js"' in out
    assert "var inline = 'js/not_a_tag.js';" in out


@pytest.mark.parametrize(
    "page", ['<script src="js/i18n.js"></script>', '<link rel="stylesheet" href="css/tokens.css">'], ids=["css", "js"]
)
def test_a_page_with_no_own_stylesheet_or_script_is_refused(page):
    with pytest.raises(ValueError, match="the page's own css/ and js/"):
        _published({"index.html": page})


def test_a_page_stamped_already_is_refused():
    with pytest.raises(ValueError, match="already"):
        _published({"index.html": _published()["index.html"]})


@pytest.mark.parametrize(
    ("path", "bare"),
    [
        ("index.html", "<script src='js/i18n.js'></script>"),
        ("index.html", '<script src="./js/i18n.js"></script>'),
        ("index.html", '<script type="module" src="js/i18n.mjs"></script>'),
        ("index.html", '<link rel="preload" as="font" href="fonts/Serif.ttf">'),
        ("css/components.css", "@font-face { src: url('../fonts/sub/Mono.woff2'); }"),
    ],
    ids=["quotes", "a dot", "a module", "a preloaded font", "a folder of fonts"],
)
def test_a_file_named_in_another_way_is_refused(path, bare):
    # It would be published by a name that never changes, without a word.
    with pytest.raises(ValueError, match=f"{path} names"):
        _published({path: FILES[path] + bare})


@pytest.mark.parametrize(
    ("path", "other"),
    [
        ("index.html", '<link rel="stylesheet" href="../sy-help/css/site.css">'),
        ("index.html", '<script src="https://cdn.example.com/js/lib.js"></script>'),
        ("css/components.css", "p { background: url('../img/js/x.png') }"),
        ("sw.js", "var url = 'js/x.js';"),
    ],
    ids=["another site", "another host", "a picture", "the worker's own code"],
)
def test_what_is_not_a_file_of_the_site_is_not_refused(path, other):
    assert other in _published({path: FILES[path] + other})[path]


@pytest.mark.parametrize("path", ["css/tokens.css", "sw.js"])
def test_a_font_nobody_names_any_more_is_refused(path):
    with pytest.raises(ValueError, match="no font named"):
        _published({path: "/* no font here */"})


def test_the_real_site_has_every_own_asset_stamped():
    html = INDEX.read_text(encoding="utf-8")
    own = re.findall(r'(?:href|src)="((?:css|js)/[\w./-]+\.(?:css|js))"', html)
    assert own, "index.html links no css/ or js/ file of its own"
    out = stamped(lambda path: (SITE / path).read_bytes())["index.html"].decode()
    assert not re.findall(r'(?:href|src)="(?:css|js)/[\w./-]+\.(?:css|js)"', out), "an own asset was left unstamped"
    assert len(re.findall(r"\?shell=[0-9a-f]{12}\"", out)) == len(own)


POLICY_PAGE = """<meta http-equiv="Content-Security-Policy" content="default-src 'self';
  script-src 'self' 'unsafe-inline' https://www.youtube.com;
  style-src 'self' 'unsafe-inline';
  worker-src 'self'">
<script src="js/i18n.js"></script>
"""


def _directive(html, name):
    policy = re.search(r'http-equiv="Content-Security-Policy" content="([^"]*)"', html).group(1)
    return next(part.split()[1:] for part in policy.split(";") if part.split() and part.split()[0] == name)


def test_scripts_are_pinned_to_the_site_s_own_path():
    # Every Pages site of the owner shares the origin, so 'self' would admit
    # a script from any of them.
    out = pin_script_src(POLICY_PAGE, PAGES_URL)
    assert _directive(out, "script-src") == [PAGES_URL + "/", "'unsafe-inline'", "https://www.youtube.com"]


def test_only_script_src_is_pinned():
    out = pin_script_src(POLICY_PAGE, PAGES_URL)
    for name in ("default-src", "style-src", "worker-src"):
        assert _directive(out, name) == _directive(POLICY_PAGE, name)
    assert out.endswith('<script src="js/i18n.js"></script>\n')


def test_the_pinned_path_ends_in_a_slash_however_the_url_is_given():
    # Without the slash a source matches that one path exactly, and no script under it.
    out = pin_script_src(POLICY_PAGE, PAGES_URL + "/")
    assert _directive(out, "script-src")[0] == PAGES_URL + "/"


@pytest.mark.parametrize(
    "url", ["", "http://sy-tools.github.io/sy-subtitles", "sy-tools.github.io/sy-subtitles", "https://"]
)
def test_a_pages_url_that_is_not_an_https_site_is_refused(url):
    with pytest.raises(ValueError):
        pin_script_src(POLICY_PAGE, url)


def test_a_page_whose_scripts_are_not_from_self_is_refused():
    # The deploy would otherwise ship unpinned without a word.
    with pytest.raises(ValueError):
        pin_script_src('<script src="js/i18n.js"></script>', PAGES_URL)
    with pytest.raises(ValueError):
        pin_script_src(POLICY_PAGE.replace("script-src 'self'", "script-src"), PAGES_URL)


def test_the_real_index_is_pinned():
    out = pin_script_src(INDEX.read_text(encoding="utf-8"), PAGES_URL)
    assert "'self'" not in _directive(out, "script-src")
    assert PAGES_URL + "/" in _directive(out, "script-src")


def test_the_command_rewrites_the_site_in_place(tmp_path):
    files = FILES | {"index.html": PAGE + POLICY_PAGE}
    for path, text in files.items():
        (tmp_path / path).parent.mkdir(parents=True, exist_ok=True)
        (tmp_path / path).write_text(text, encoding="utf-8")
    main([str(tmp_path), "--pages-url", PAGES_URL])
    out = _published(files)
    out["index.html"] = pin_script_src(out["index.html"], PAGES_URL)
    assert {path: (tmp_path / path).read_text(encoding="utf-8") for path in files} == files | out


def test_the_deploy_pins_the_page_to_the_url_pages_serves_it_from():
    workflow = DEPLOY.read_text(encoding="utf-8")
    step = workflow[: workflow.index("- name: Upload artifact")]
    step = step[step.rindex("- name:") :]
    assert "PAGES_BASE_URL: ${{ steps.pages.outputs.base_url }}" in step
    assert '--pages-url "$PAGES_BASE_URL"' in step
