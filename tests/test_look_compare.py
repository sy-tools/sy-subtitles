"""Without a browser. The pictures themselves: tests/test_look_compare_e2e.py."""

import base64
import contextlib
import functools
import io
import itertools
import json
import re
import socket
import struct
import subprocess
import time
from collections.abc import Iterator
from pathlib import Path
from unittest.mock import MagicMock, Mock, call
from urllib.parse import urlsplit

import pytest
from PIL import Image
from playwright.sync_api import Error as BrowserError

from tools import look_compare, look_screens
from tools.look_compare import Change, Look, Restless, Unreachable, apart, difference, write_report
from tools.vimeo_codec import decode_video_source

ROOT = Path(__file__).resolve().parents[1]


def picture(*dots, size=(400, 300), shade=250):
    image = Image.new("RGB", size, "white")
    for dot in dots:
        image.putpixel(dot, (shade, shade, shade))
    out = io.BytesIO()
    image.save(out, "PNG")
    return out.getvalue()


def test_the_same_picture_twice_is_no_difference():
    assert difference(picture(), picture()) is None


def test_a_difference_says_where_it_is_and_how_much_of_it():
    assert difference(picture(), picture((30, 40), (100, 80))) == (2, (30, 40, 101, 81))


def test_a_picture_that_grew_differs_by_what_it_gained():
    assert difference(picture(), picture(size=(400, 310))) == (400 * 10, (0, 300, 400, 310))


def test_a_few_pixels_two_shades_apart_are_the_browser_s_own():
    corner = [(x, 5) for x in range(43)]
    assert difference(picture(), picture(*corner, shade=253)) is None
    assert difference(picture(), picture(*corner, shade=252)) == (43, (0, 5, 43, 6))


CARD = [(x, y) for x in range(40) for y in range(20)]


def test_one_shade_over_a_whole_card_is_a_difference():
    assert difference(picture(), picture(*CARD, shade=254)) == (800, (0, 0, 40, 20))


def shots(*pictures):
    """A screen that comes out as each of these in turn, and from then on as the last."""
    rest = list(pictures)
    return lambda: rest.pop(0) if len(rest) > 1 else rest[0]


RIGHT, OTHER, THIRD = picture(), picture((1, 1)), picture((2, 2))


@pytest.mark.parametrize(
    "early", [(OTHER,), (OTHER, THIRD), (OTHER, RIGHT, OTHER)], ids=["at first", "step by step", "now and then"]
)
def test_a_picture_is_the_screen_s_own_once_it_comes_out_the_same_twice_running(early):
    assert apart(shots(*early, RIGHT), shots(RIGHT)) is None
    assert apart(shots(RIGHT), shots(*early, RIGHT)) is None


def test_two_that_come_out_alike_are_not_shot_again():
    assert apart(shots(RIGHT, OTHER), shots(RIGHT)) is None


def test_two_that_stay_apart_differ():
    assert apart(shots(RIGHT), shots(OTHER)) == (RIGHT, OTHER)
    assert apart(shots(OTHER, RIGHT), shots(RIGHT, OTHER)) == (RIGHT, OTHER)


def restless():
    return functools.partial(next, itertools.cycle([RIGHT, OTHER]))


def test_a_screen_that_never_comes_out_the_same_twice_is_no_difference():
    for sides in ((restless(), shots(THIRD)), (shots(THIRD), restless())):
        with pytest.raises(Restless):
            apart(*sides)


def test_two_that_differ_are_shot_again_only_when_both_are_ready():
    ready = []
    still_apart = apart(lambda: RIGHT if ready else OTHER, shots(RIGHT), lambda: ready.append(True))
    assert still_apart is None


def test_a_picture_only_one_side_has_is_a_difference():
    assert apart(shots(RIGHT), None) == (RIGHT, None)
    assert apart(None, shots(RIGHT)) == (None, RIGHT)


@pytest.fixture
def compared(monkeypatch):
    """What is said of a screen each side of which comes out as told, or fails to. An
    iterator tells it for each time the side is opened."""

    def run(before, after):
        @contextlib.contextmanager
        def opened(_browser, _github, base, **_where):
            side = {"before": before, "after": after}[base]
            if isinstance(side, Iterator):
                side = next(side)
            if isinstance(side, BrowserError):
                raise type(side)(side.message)
            yield {"list": side, "list, part 2": shots(RIGHT)}

        monkeypatch.setattr(look_compare, "opened", opened)
        screen = look_screens.Screen("list", "#/", lambda page: None)
        look = look_compare.compare_screen(MagicMock(), None, "before", "after", screen, "phone", "dark")
        return look.pictures, [(change.screen, change.only_one) for change in look.changes], look.failures

    return run


def test_what_differs_on_a_screen_is_told_and_what_does_not_is_only_counted(compared):
    once = iter([shots(RIGHT)]), iter([shots(OTHER)])
    assert compared(*once) == (2, [("list", "")], [])


def test_a_picture_that_is_never_the_same_twice_is_named_and_the_others_are_compared(compared):
    assert compared(restless(), shots(THIRD)) == (2, [], ["list, phone, dark, before the change: never the same twice"])
    assert compared(shots(THIRD), restless()) == (2, [], ["list, phone, dark, after the change: never the same twice"])


def test_a_screen_with_no_way_to_it_before_is_the_change_s_own(compared):
    assert compared(Unreachable("no such button"), shots(RIGHT)) == (
        2,
        [("list", "only after"), ("list, part 2", "only after")],
        [],
    )


def late(message="Timeout 1ms exceeded.\nCall log"):
    raise BrowserError(message)


def test_but_not_one_that_was_reached_before_and_never_came_to_rest(compared):
    named = ["list, phone, dark, before the change: Timeout 1ms exceeded."]
    assert compared(BrowserError("Timeout 1ms exceeded.\nCall log"), shots(RIGHT)) == (0, [], named)
    assert compared(late, shots(RIGHT)) == (1, [], named)


def test_a_screen_the_change_leaves_no_way_to_is_named(compared):
    named = ["list, phone, dark, after the change: no such button"]
    assert compared(shots(RIGHT), Unreachable("no such button")) == (0, [], named)


@pytest.mark.parametrize("failure", [BrowserError("Timeout 1ms exceeded."), Unreachable("no such button")])
def test_what_fails_on_either_side_is_tried_once_more(compared, failure):
    """Now and then a loaded machine does not answer in time."""
    assert compared(iter([failure, shots(RIGHT)]), shots(RIGHT)) == (2, [], [])
    assert compared(shots(RIGHT), iter([failure, shots(RIGHT)])) == (2, [], [])


def test_and_so_is_a_picture_that_is_never_the_same_twice(compared):
    assert compared(iter([restless(), shots(RIGHT)]), iter([shots(THIRD), shots(RIGHT)])) == (2, [], [])


def test_a_second_try_is_told_of_or_a_machine_that_needs_many_would_look_well(compared, capsys):
    compared(shots(RIGHT), iter([Unreachable("no such button"), shots(RIGHT)]))
    assert capsys.readouterr().err == "Once more: list, phone, dark, after the change: no such button\n"
    compared(shots(RIGHT), shots(RIGHT))
    assert capsys.readouterr().err == ""


def git(root, *args):
    settings = ("-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false")
    subprocess.run(["git", "-C", str(root), *settings, *args], check=True)


def commit(root):
    git(root, "add", "-A")
    git(root, "commit", "-q", "-m", "a commit")


@pytest.fixture
def repository(tmp_path):
    root = tmp_path / "repository"
    talk = root / "talks" / "2001-01-01_Test-Talk"
    talk.mkdir(parents=True)
    (talk / "meta.yaml").write_text("title: Тест\n", encoding="utf-8")
    git(root, "init", "-q")
    commit(root)
    return root


def test_github_s_answers_come_from_the_checkout(repository):
    github = look_compare.GitHub(repository)
    talks = "repos/owner/name/git/trees/main"
    meta = "talks/2001-01-01_Test-Talk/meta.yaml"

    status, _, body = github.answer(f"https://api.github.com/{talks}?recursive=1")
    tree = json.loads(body)
    assert status == 200 and tree["sha"] == github.commit
    assert [(entry["path"], entry["type"]) for entry in tree["tree"]] == [(meta, "blob")]

    status, _, body = github.answer(f"https://raw.githubusercontent.com/owner/name/main/{meta}")
    assert (status, body.decode()) == (200, "title: Тест\n")
    status, _, _ = github.answer("https://raw.githubusercontent.com/owner/name/main/talks/none/meta.yaml")
    assert status == 404

    asked = {"variables": {"owner": "owner", "name": "name", "m0": f"main:{meta}"}}
    _, _, body = github.answer("https://api.github.com/graphql", asked)
    assert json.loads(body)["data"]["repository"]["m0"]["text"] == "title: Тест\n"


def test_no_file_outside_the_checkout_is_served(repository):
    (repository.parent / "secret").write_text("x", encoding="utf-8")
    github = look_compare.GitHub(repository)
    for path in ("../secret", "talks/../../secret", "/etc/hosts"):
        status, _, _ = github.answer(f"https://raw.githubusercontent.com/owner/name/main/{path}")
        assert status == 404, path


@pytest.mark.parametrize("url", ["https://www.youtube.com/embed/AAAAAAAAAAA", "https://i.ytimg.com/a.jpg"])
def test_what_is_not_made_here_is_refused(repository, url):
    route = Mock()
    route.request.url = url
    look_compare._outside(look_compare.GitHub(repository), route)
    assert route.method_calls == [call.abort()]


def a_look(**over):
    changes = [
        Change("preview", "phone", "dark", picture(), picture((30, 40), (100, 80))),
        Change("styleguide: palette", "desktop", "light", None, picture()),
    ]
    return Look(**{"engine": "firefox", "pictures": 104, "changes": changes, "failures": [], **over})


def test_a_connection_the_browser_drops_is_not_reported(tmp_path, capfd):
    with look_compare.served(tmp_path) as base:
        address = urlsplit(base)
        for _ in range(3):
            dropped = socket.create_connection((address.hostname, address.port))
            dropped.sendall(b"GET / HTTP/1.1\r\n")
            # Closed with a reset, as a browser does with what it no longer needs.
            dropped.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, struct.pack("ii", 1, 0))
            dropped.close()
        deadline = time.monotonic() + 1
        while time.monotonic() < deadline and not (said := capfd.readouterr().err):
            time.sleep(0.05)
    assert said == ""


def test_the_page_holds_its_pictures_and_asks_for_nothing(tmp_path):
    page = tmp_path / "look.html"
    write_report(a_look(), page, before="abc1234", after="this <branch>")
    html = page.read_text(encoding="utf-8")

    assert "2 of 104 pictures" in html
    assert "abc1234" in html and "this &lt;branch&gt;" in html
    assert re.search(r"phone, dark\D+2 pixels", html)
    assert html.count('src="data:image/') == 3 + 1
    assert not re.search(r"""(?:src|href)=["'](?!data:|#)""", html)


def shown(page):
    """The pictures on the page, in order."""
    data = re.findall(r"base64,([^\"]+)", page.read_text(encoding="utf-8"))
    return [Image.open(io.BytesIO(base64.b64decode(one))) for one in data]


def test_the_third_picture_marks_what_the_eye_would_miss(tmp_path):
    page = tmp_path / "look.html"
    write_report(
        a_look(changes=[Change("list", "phone", "dark", picture(), picture(*CARD, shade=254))]), page, "a", "b"
    )
    before, _, where = shown(page)
    assert before.getpixel((20, 10))[1] > 250
    assert where.getpixel((20, 10))[1] < 20 and where.getpixel((80, 60))[1] > 250


def test_a_picture_higher_than_anyone_reads_is_cut_and_the_page_says_so(tmp_path):
    # A section of the style catalog on a phone is higher than WebP can be.
    size = (8, 20_000)
    page = tmp_path / "look.html"
    tall = Change("styleguide: cards", "phone", "dark", picture(size=size), picture((1, 1), (1, 19_990), size=size))
    write_report(a_look(changes=[tall]), page, before="a", after="b")
    assert [image.height for image in shown(page)] == [look_compare.TALLEST] * 3
    html = page.read_text(encoding="utf-8")
    assert "2 pixels" in html and "before, its first" in html


def test_of_a_change_to_everything_the_page_shows_some_of_each_screen_and_names_the_rest(tmp_path, monkeypatch):
    monkeypatch.setattr(look_compare, "MOST_SHOWN", 3)
    places = [("list", "desktop"), ("list", "phone"), ("list", "tablet"), ("review", "desktop"), ("review", "phone")]
    page = tmp_path / "look.html"
    changes = [Change(screen, size, "dark", picture(), picture((1, 1))) for screen, size in places]
    write_report(a_look(changes=changes), page, before="a", after="b")
    html = page.read_text(encoding="utf-8")
    assert re.findall(r"<h2>[^<]+|<summary>[^<]+|<p>\w+, dark", html) == [
        "<h2>list",
        "<summary>desktop, dark: 1 pixels",
        "<summary>phone, dark: 1 pixels",
        "<p>tablet, dark",
        "<h2>review",
        "<summary>desktop, dark: 1 pixels",
        "<p>phone, dark",
    ]
    assert html.count('src="data:image/') == 3 * 3


def test_the_page_says_so_when_nothing_differs_or_a_screen_was_not_compared(tmp_path):
    page = tmp_path / "look.html"
    write_report(a_look(changes=[]), page, before="a", after="b")
    assert "<h1>0 of 104 pictures differ</h1>" in page.read_text(encoding="utf-8")

    write_report(a_look(changes=[], failures=["preview, phone, dark: no such button"]), page, "a", "b")
    html = page.read_text(encoding="utf-8")
    assert "no such button" in html and "<h1>1 not compared, 0 of 104 pictures differ</h1>" in html


def test_the_summary_is_one_line_a_screen():
    text = look_compare.summary(a_look())
    assert text.startswith("firefox: 2 of 104 pictures differ\n")
    assert "| preview | phone, dark |" in text
    assert "| styleguide: palette | desktop, light (only after) |" in text


@pytest.fixture
def sides(repository, tmp_path, monkeypatch, capsys):
    """Runs the command where every commit, and the working tree, has a page of its own."""
    index = repository / "site" / "index.html"
    index.parent.mkdir()
    index.write_text("an older main")
    commit(repository)
    git(repository, "checkout", "-q", "-b", "elsewhere")
    index.write_text("another branch")
    commit(repository)
    git(repository, "checkout", "-q", "-")
    index.write_text("main")
    commit(repository)
    git(repository, "update-ref", "refs/remotes/origin/main", "HEAD")
    index.write_text("the commit")
    commit(repository)
    index.write_text("not committed")
    monkeypatch.setattr(look_compare, "ROOT", repository)

    def run(*args, failures=()):
        compared = []

        def compare(before, after, _content, engine, screens, _workers):
            compared.extend([*(side.joinpath("index.html").read_text("utf-8") for side in (before, after)), screens])
            return a_look(engine=engine, changes=[], failures=list(failures))

        monkeypatch.setattr(look_compare, "compare", compare)
        code = look_compare.main(["--page", str(tmp_path / "look.html"), *args])
        return code, capsys.readouterr().out, *compared

    return run


def test_the_working_tree_is_compared_with_where_its_branch_began(sides):
    code, said, before, after, screens = sides()
    assert (code, before, after) == (0, "main", "not committed")
    assert screens == [screen.name for screen in look_screens.SCREENS]
    assert said.startswith("chromium: 0 of 104 pictures differ\n")


def test_another_branch_is_compared_with_where_that_one_began(sides):
    _, _, before, after, _ = sides("--after", "elsewhere")
    assert (before, after) == ("an older main", "another branch")


def test_or_any_two_commits_and_only_the_screens_asked_for(sides):
    _, _, before, after, screens = sides("--before", "HEAD", "--after", "origin/main", "--screen", "fullscreen")
    assert (before, after) == ("the commit", "main")
    assert screens == ["fullscreen", "fullscreen, subtitles below"]


def test_only_a_screen_that_was_not_compared_is_an_error(sides):
    assert sides(failures=["preview, phone, dark: no such button"])[0] == 1


def test_a_name_no_screen_has_is_refused_with_the_names_there_are(sides, capsys):
    with pytest.raises(SystemExit):
        sides("--screen", "nothing")
    assert "subtitles below" in capsys.readouterr().err


def test_every_view_of_the_app_is_among_the_screens():
    views = set(re.findall(r'<div id="view-(\w+)" class="view"', (ROOT / "site" / "index.html").read_text("utf-8")))
    assert views == {screen.view for screen in look_screens.SCREENS if screen.view}


def test_the_talk_it_opens_has_what_the_screens_show():
    talk = ROOT / "talks" / look_screens.TALK
    for name in ("transcript_en.txt", "transcript_uk.txt", f"{look_screens.VIDEO}/final/uk.srt"):
        assert (talk / name).is_file(), name
    meta = (talk / "meta.yaml").read_text(encoding="utf-8")
    slug = meta[meta.index(f"slug: {look_screens.VIDEO}") :]
    assert decode_video_source(re.search(r"video_ref: (\S+)", slug).group(1)).provider == "yt"
