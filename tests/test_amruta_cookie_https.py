"""The amruta.org login cookie leaves this machine over https only.

An http:// link reaches the downloader from --url, from the listing page or from
a redirect, and the cookie is a whole WordPress login.
"""

import pytest
import requests

from tools import scrape_listing
from tools.download import AmrutaDownloader

PAGE = "www.amruta.org/2001/01/01/a-talk/"


class Wire(requests.adapters.BaseAdapter):
    """Answers every request from `pages` and keeps what was sent."""

    def __init__(self, pages=None, redirects=None):
        super().__init__()
        self.pages, self.redirects, self.sent = pages or {}, redirects or {}, []

    def send(self, request, **kwargs):
        self.sent.append(request)
        response = requests.Response()
        response.request, response.url = request, request.url
        response.raw = None
        target = self.redirects.get(request.url)
        response.status_code = 302 if target else 200
        if target:
            response.headers["Location"] = target
        response._content_consumed = True
        response._content = self.pages.get(request.url, "<p>page</p>").encode()
        return response

    def close(self):
        pass


def _downloader(wire):
    downloader = AmrutaDownloader(session_cookie="wordpress_logged_in_x=made-up")
    downloader.session.mount("https://", wire)
    downloader.session.mount("http://", wire)
    return downloader


@pytest.mark.parametrize("scheme", ["http", "HTTP", "https"])
def test_a_page_is_asked_for_over_https_with_the_login(scheme):
    wire = Wire()
    _downloader(wire).fetch_talk_page(f"{scheme}://{PAGE}")
    [sent] = wire.sent
    assert sent.url == f"https://{PAGE}"
    assert "made-up" in sent.headers["Cookie"]


def test_a_redirect_to_http_does_not_carry_the_login():
    wire = Wire(redirects={f"https://{PAGE}": f"http://{PAGE}"})
    _downloader(wire).fetch_talk_page(f"https://{PAGE}")
    assert [r.url for r in wire.sent] == [f"https://{PAGE}", f"http://{PAGE}"]
    assert "Cookie" not in wire.sent[1].headers


def test_a_file_is_asked_for_over_https(tmp_path):
    wire = Wire()
    _downloader(wire).download_file(f"http://{PAGE}", str(tmp_path / "f"))
    assert [r.url for r in wire.sent] == [f"https://{PAGE}"]


def _listing(next_href):
    return (
        '<div class="entry-content"><a href="http://www.amruta.org/uk/2001/01/01/a-talk/">Талк</a></div>'
        f'<a class="next" href="{next_href}">Далі</a>'
    )


def test_the_index_keeps_https_links():
    wire = Wire(pages={scrape_listing.LISTING_URL: _listing("")})
    [entry] = scrape_listing.scrape_all(_downloader(wire))
    assert entry["uk_url"] == "https://www.amruta.org/uk/2001/01/01/a-talk/"
    assert entry["en_url"] == "https://www.amruta.org/2001/01/01/a-talk/"


def test_the_next_page_may_be_a_relative_link():
    second = scrape_listing.LISTING_URL + "page/2/"
    wire = Wire(pages={scrape_listing.LISTING_URL: _listing("page/2/")})
    scrape_listing.scrape_all(_downloader(wire))
    assert [r.url for r in wire.sent] == [scrape_listing.LISTING_URL, second]


@pytest.mark.parametrize("href", ["https://example.org/page/2/", "//amruta.org.example.org/2/", "javascript:void(0)"])
def test_the_listing_never_leaves_amruta_org(href):
    wire = Wire(pages={scrape_listing.LISTING_URL: _listing(href)})
    scrape_listing.scrape_all(_downloader(wire))
    assert [r.url for r in wire.sent] == [scrape_listing.LISTING_URL]
