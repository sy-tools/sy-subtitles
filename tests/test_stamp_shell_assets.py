import re
from pathlib import Path

import pytest

from tools.stamp_shell_assets import main, stamp

INDEX = Path(__file__).resolve().parent.parent / "site" / "index.html"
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


def test_the_command_rewrites_the_file_in_place(tmp_path):
    page = tmp_path / "index.html"
    page.write_text(PAGE, encoding="utf-8")
    main([str(page), VERSION])
    assert page.read_text(encoding="utf-8") == stamp(PAGE, VERSION)
