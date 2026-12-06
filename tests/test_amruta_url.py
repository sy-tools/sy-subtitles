"""One talk per amruta.org page: the key (twin of amrutaTalkKey in
site/js/add_talk_data.js, both held to tests/fixtures/amruta_url_keys.json),
the duplicate finder new-talk.yml runs, and the corpus itself.
"""

import json
import subprocess
from pathlib import Path

import pytest
import yaml

from tools import amruta_url
from tools.amruta_url import find_duplicates, talk_key

ROOT = Path(__file__).parent.parent
_FIXTURE = ROOT / "tests" / "fixtures" / "amruta_url_keys.json"
_CASES = json.loads(_FIXTURE.read_text(encoding="utf-8"))["cases"]

PAGE = "https://www.amruta.org/2001/07/29/shri-krishna-puja-new-york-2001/"


@pytest.mark.parametrize("case", _CASES, ids=[repr(c["input"]) for c in _CASES])
def test_talk_key_fixture(case):
    assert talk_key(case["input"]) == case["expected"]


def test_a_second_talk_from_one_page_is_a_duplicate_of_the_first():
    known = {"2001-07-29_Shri-Krishna-Puja-New-York": PAGE}
    added = {"2001-07-29_Shri-Krishna-Puja-Ananya-Bhakti": PAGE.replace("https://www.", "http://") + "?lang=uk"}
    assert find_duplicates(added, known) == [
        ("2001-07-29_Shri-Krishna-Puja-Ananya-Bhakti", "2001-07-29_Shri-Krishna-Puja-New-York", talk_key(PAGE)),
    ]


def test_the_added_talk_among_the_branch_talks_is_not_its_own_duplicate():
    talks = {"2001-07-29_Shri-Krishna-Puja-New-York": PAGE}
    assert find_duplicates(talks, talks) == []


def test_two_talks_added_together_from_one_page_are_duplicates():
    added = {"2001-07-29_A": PAGE, "2001-07-29_B": PAGE}
    found = find_duplicates(added, {})
    assert ("2001-07-29_A", "2001-07-29_B", talk_key(PAGE)) in found
    assert ("2001-07-29_B", "2001-07-29_A", talk_key(PAGE)) in found


def test_a_talk_without_an_amruta_page_has_no_duplicate():
    assert find_duplicates({"2001-07-29_A": ""}, {"2001-07-29_B": ""}) == []


def _git(repo, *args):
    subprocess.run(["git", "-C", str(repo), *args], check=True, capture_output=True)


def _meta(repo, talk_id, url):
    path = repo / "talks" / talk_id / "meta.yaml"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(yaml.safe_dump({"title": "T", "date": talk_id[:10], "amruta_url": url}))
    return path


@pytest.fixture
def repo(tmp_path, monkeypatch):
    _git(tmp_path, "init", "-q", "-b", "main")
    _git(tmp_path, "config", "user.email", "t@example.invalid")
    _git(tmp_path, "config", "user.name", "t")
    _git(tmp_path, "config", "commit.gpgsign", "false")
    monkeypatch.chdir(tmp_path)
    return tmp_path


def test_cli_fails_naming_the_talk_the_page_already_has(repo, capsys):
    _meta(repo, "2001-07-29_Shri-Krishna-Puja-New-York", PAGE)
    _git(repo, "add", ".")
    _git(repo, "commit", "-qm", "main")
    _git(repo, "branch", "base")
    new = _meta(repo, "2001-07-29_Shri-Krishna-Puja-Ananya-Bhakti", PAGE)

    assert amruta_url.main(["--against", "base", str(new.relative_to(repo))]) == 1
    err = capsys.readouterr().err
    assert "::error" in err
    assert "2001-07-29_Shri-Krishna-Puja-New-York" in err
    assert "2001-07-29_Shri-Krishna-Puja-Ananya-Bhakti" in err


def test_cli_sees_a_talk_main_gained_after_the_branch(repo, capsys):
    _git(repo, "commit", "-q", "--allow-empty", "-m", "root")
    _git(repo, "checkout", "-qb", "later-main")
    _meta(repo, "2001-07-29_Shri-Krishna-Puja-New-York", PAGE)
    _git(repo, "add", ".")
    _git(repo, "commit", "-qm", "talk lands on main")
    _git(repo, "checkout", "-q", "main")
    new = _meta(repo, "2001-07-29_Shri-Krishna-Puja-Ananya-Bhakti", PAGE)

    assert amruta_url.main(["--against", "later-main", str(new.relative_to(repo))]) == 1
    assert "2001-07-29_Shri-Krishna-Puja-New-York" in capsys.readouterr().err


def test_cli_passes_a_talk_from_a_new_page(repo):
    _meta(repo, "2001-07-29_Shri-Krishna-Puja-New-York", PAGE)
    _git(repo, "add", ".")
    _git(repo, "commit", "-qm", "main")
    new = _meta(repo, "1979-09-27_Jesus", "https://www.amruta.org/1979/09/27/shri-jesus-bombay-1979/")

    assert amruta_url.main(["--against", "main", str(new.relative_to(repo))]) == 0


def test_cli_fails_naming_a_ref_it_cannot_read(repo, capsys):
    _git(repo, "commit", "-q", "--allow-empty", "-m", "root")
    new = _meta(repo, "2001-07-29_A", PAGE)
    assert amruta_url.main(["--against", "origin/no-such-branch", str(new.relative_to(repo))]) == 1
    assert "::error::cannot read the talks at origin/no-such-branch" in capsys.readouterr().err


def test_cli_ignores_a_talk_the_branch_still_has_but_main_removed(repo):
    _meta(repo, "2001-07-29_Shri-Krishna-Puja-New-York", PAGE)
    _git(repo, "add", ".")
    _git(repo, "commit", "-qm", "branch cut while the talk was there")
    _git(repo, "checkout", "-qb", "later-main")
    _git(repo, "rm", "-rq", "talks")
    _git(repo, "commit", "-qm", "talk removed on main")
    _git(repo, "checkout", "-q", "main")
    new = _meta(repo, "2001-07-29_Shri-Krishna-Puja-Ananya-Bhakti", PAGE)

    assert amruta_url.main(["--against", "later-main", str(new.relative_to(repo))]) == 0


def test_cli_reads_talk_folders_with_spaces_in_their_files(repo):
    _meta(repo, "2001-07-29_Shri-Krishna-Puja-New-York", PAGE)
    (repo / "talks" / "2001-07-29_Shri-Krishna-Puja-New-York" / "Mumbai - english.doc").write_text("x")
    _git(repo, "add", ".")
    _git(repo, "commit", "-qm", "main")
    new = _meta(repo, "2001-07-29_B", PAGE)

    assert amruta_url.main(["--against", "main", str(new.relative_to(repo))]) == 1


def test_cli_needs_a_ref_to_compare_with(repo):
    new = _meta(repo, "2001-07-29_A", PAGE)
    with pytest.raises(SystemExit):
        amruta_url.main([str(new.relative_to(repo))])


def test_no_two_talks_in_the_corpus_share_an_amruta_page():
    talks = {
        meta.parent.name: (yaml.safe_load(meta.read_text(encoding="utf-8")) or {}).get("amruta_url", "")
        for meta in (ROOT / "talks").glob("*/meta.yaml")
    }
    assert find_duplicates(talks, talks) == []
