"""That a browser lane of CI is given the site a deploy publishes, not the source."""

import os
from urllib.request import urlopen

import pytest

from tests.spa_sources import SITE
from tests.test_preview_spa import server, spa_path  # noqa: F401 — fixtures

pytestmark = [
    pytest.mark.e2e,
    pytest.mark.skipif(not os.environ.get("REQUIRE_SHRUNK_SITE"), reason="only CI has to serve the shrunk site"),
]


# In every lane: a phone's runs the `mobile` tests alone, a desktop one may leave them out.
@pytest.mark.parametrize("lane", ["desktop", pytest.param("phone", marks=pytest.mark.mobile)])
def test_the_browsers_are_given_the_shrunk_code(server, lane):  # noqa: F811
    with urlopen(f"{server}/js/app.js") as answer:
        assert len(answer.read()) < (SITE / "js/app.js").stat().st_size
