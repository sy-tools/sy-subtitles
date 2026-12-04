"""tools.bench_cases: the case file and the synthetic talk the agent translates."""

from pathlib import Path

import pytest

from tests.bench_fixtures import CASES_YAML, commit, init_repo
from tools.bench_cases import (
    compose_talk,
    load_case_ids_at,
    load_cases,
    load_cases_at,
    split_output,
)

ROOT = Path(__file__).resolve().parents[1]


def _write(tmp_path: Path, text: str) -> Path:
    path = tmp_path / "cases.yaml"
    path.write_text(text, encoding="utf-8")
    return path


def test_load_cases_reads_seed_file():
    cases = load_cases(ROOT / "bench" / "glossary" / "cases.yaml")
    assert cases and all(c.checks for c in cases)
    assert any("control" in c.tags for c in cases)


def test_load_cases_parses_checks(tmp_path):
    cases = load_cases(_write(tmp_path, CASES_YAML))
    puja = cases[0]
    assert puja.id == "puja-temple-01" and puja.core and puja.tags == ("puja",)
    assert [c.kind for c in puja.checks] == ["must", "must_not"]
    assert puja.checks[0].why == "a temple puja – lowercase"


def test_load_cases_rejects_duplicate_id(tmp_path):
    text = CASES_YAML + CASES_YAML.split("- id: ganesha-g-01")[0].replace("puja-temple-01", "ganesha-g-01")
    with pytest.raises(ValueError, match="ganesha-g-01"):
        load_cases(_write(tmp_path, text))


def test_load_cases_rejects_bad_regex(tmp_path):
    with pytest.raises(ValueError, match="ganesha-g-01"):
        load_cases(_write(tmp_path, CASES_YAML.replace('must: "Ґанеш"', 'must: "Ґанеш("')))


def test_load_cases_rejects_check_without_kind(tmp_path):
    with pytest.raises(ValueError, match="ganesha-g-01"):
        load_cases(_write(tmp_path, CASES_YAML.replace('must: "Ґанеш"', 'should: "Ґанеш"')))


def test_load_cases_rejects_newline_in_en(tmp_path):
    with pytest.raises(ValueError, match="ganesha-g-01"):
        load_cases(_write(tmp_path, CASES_YAML.replace("is the first deity.", "is the\\nfirst deity.")))


def test_compose_talk_has_header_blank_and_one_line_per_case(tmp_path):
    cases = load_cases(_write(tmp_path, CASES_YAML))
    lines = compose_talk(cases).split("\n")
    assert lines[3].startswith("Talk Language: English")
    assert lines[4] == ""
    assert lines[5:7] == [c.en for c in cases]
    assert lines[7:] == [""]


def test_split_output_skips_translated_header():
    text = "1 січня 2000\nГлосарій\nСтенд\nМова промови: англійська\n\nа\nб\nв\n"
    assert split_output(text, 3) == ["а", "б", "в"]


def test_split_output_tolerates_trailing_blank_lines():
    assert split_output("h\nh\nh\nh\n\nа  \nб\n\n\n", 2) == ["а", "б"]


def test_split_output_returns_none_on_count_mismatch():
    assert split_output("h\n\nа\nб\n", 3) is None


def test_case_ids_at_ref_without_file_is_empty(tmp_path):
    repo = init_repo(tmp_path / "r", {"README": "x"})
    assert load_case_ids_at(repo, "HEAD") == set()


def test_case_ids_at_ref(tmp_path):
    repo = init_repo(tmp_path / "r", {"bench/glossary/cases.yaml": CASES_YAML})
    assert load_case_ids_at(repo, "HEAD") == {"puja-temple-01", "ganesha-g-01"}


def test_cases_at_ref_fall_back_to_bench_file(tmp_path):
    repo = init_repo(tmp_path / "r", {"README": "x"})
    fallback = _write(tmp_path, CASES_YAML)
    cases, source = load_cases_at(repo, "HEAD", fallback)
    assert source == "bench" and len(cases) == 2
    commit(repo, {"bench/glossary/cases.yaml": CASES_YAML.split("- id: ganesha-g-01")[0]}, "cases")
    cases, source = load_cases_at(repo, "HEAD", fallback)
    assert source == "ref" and [c.id for c in cases] == ["puja-temple-01"]
