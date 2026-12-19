import re
from pathlib import Path

import pytest

from tools.stamp_shell_assets import main, pin_script_src, stamp

ROOT = Path(__file__).resolve().parent.parent
INDEX = ROOT / "site" / "index.html"
DEPLOY = ROOT / ".github" / "workflows" / "deploy-pages.yml"
PAGES_URL = "https://sy-tools.github.io/sy-subtitles"
VERSION = "0123456789ab"

PAGE = """<link href="https://fonts.googleapis.com/css2?family=Inter" rel="stylesheet">
<link rel="stylesheet" href="css/tokens.css">
<link rel="stylesheet" href="css/components.css">
<script src="https://cdn.jsdelivr.net/npm/js-yaml@4/dist/js-yaml.min.js"></script>
<script src="js/i18n.js"></script>
<script defer src="js/yt_watch.js"></script>
<script>var inline = 'js/not_a_tag.js';</script>
"""


def test_every_own_stylesheet_and_script_carries_the_version():
    out = stamp(PAGE, VERSION)
    assert 'href="css/tokens.css?shell=0123456789ab"' in out
    assert 'href="css/components.css?shell=0123456789ab"' in out
    assert 'src="js/i18n.js?shell=0123456789ab"' in out
    assert 'src="js/yt_watch.js?shell=0123456789ab"' in out


def test_what_is_not_the_page_s_own_shell_is_left_alone():
    out = stamp(PAGE, VERSION)
    assert 'href="https://fonts.googleapis.com/css2?family=Inter"' in out
    assert 'src="https://cdn.jsdelivr.net/npm/js-yaml@4/dist/js-yaml.min.js"' in out
    assert "var inline = 'js/not_a_tag.js';" in out


@pytest.mark.parametrize("version", ["", "0123456789ab\n", "abc&x=1", "../evil"])
def test_a_version_that_is_not_a_short_hex_fingerprint_is_refused(version):
    with pytest.raises(ValueError):
        stamp(PAGE, version)


def test_a_page_with_no_own_stylesheet_or_script_is_refused():
    with pytest.raises(ValueError):
        stamp('<script src="js/i18n.js"></script>', VERSION)
    with pytest.raises(ValueError):
        stamp('<link rel="stylesheet" href="css/tokens.css">', VERSION)


def test_a_page_stamped_already_is_refused():
    with pytest.raises(ValueError):
        stamp(stamp(PAGE, VERSION), VERSION)


def test_the_real_index_has_every_own_asset_stamped():
    html = INDEX.read_text(encoding="utf-8")
    own = re.findall(r'(?:href|src)="((?:css|js)/[\w.-]+\.(?:css|js))"', html)
    assert own, "index.html links no css/ or js/ file of its own"
    out = stamp(html, VERSION)
    assert not re.findall(r'(?:href|src)="(?:css|js)/[\w.-]+\.(?:css|js)"', out), "an own asset was left unstamped"
    assert len(re.findall(r"\?shell=" + VERSION, out)) == len(own)


def test_a_vendored_library_in_a_subfolder_keeps_its_plain_url():
    out = stamp(PAGE + '<script src="js/vendor/js-yaml.min.js"></script>\n', VERSION)
    assert 'src="js/vendor/js-yaml.min.js"' in out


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


def test_the_command_rewrites_the_file_in_place(tmp_path):
    page = tmp_path / "index.html"
    page.write_text(PAGE + POLICY_PAGE, encoding="utf-8")
    main([str(page), VERSION, "--pages-url", PAGES_URL])
    assert page.read_text(encoding="utf-8") == pin_script_src(stamp(PAGE + POLICY_PAGE, VERSION), PAGES_URL)


def test_the_deploy_pins_the_page_to_the_url_pages_serves_it_from():
    workflow = DEPLOY.read_text(encoding="utf-8")
    step = workflow[workflow.index("- name: Stamp build info") :]
    step = step[: step.index("- name:", 1)]
    assert "PAGES_BASE_URL: ${{ steps.pages.outputs.base_url }}" in step
    assert '--pages-url "$PAGES_BASE_URL"' in step
