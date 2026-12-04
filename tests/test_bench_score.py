"""tools.bench_score: checks, run scores, the noise label and flips."""

import pytest

from tools.bench_cases import Case, Check
from tools.bench_score import classify, flips, label, normalize_output, score_run, spread


def _case(case_id, checks, tags=("t",)):
    return Case(case_id, tuple(tags), True, "synthetic", 0, "en", "", tuple(checks))


MUST_LOWER = Check("must", r"(?<![А-ЯҐЄІЇа-яґєії’])пудж", "lowercase")
MUST_NOT_UPPER = Check("must_not", r"Пудж", "not uppercase")
PUJA = _case("puja", [MUST_LOWER, MUST_NOT_UPPER], tags=("puja",))
G = _case("g", [Check("must", "Ґанеш", "ґ")], tags=("translit", "control"))


def test_must_and_must_not_checks():
    run = score_run([PUJA], ["це не якась пуджа мурті"])
    assert run.results["puja"].passed
    run = score_run([PUJA], ["це не якась Пуджа мурті"])
    res = run.results["puja"]
    assert not res.passed and [c.why for c in res.failures] == ["lowercase", "not uppercase"]


def test_output_is_normalized_before_scoring():
    case = _case("apos", [Check("must", "інкарнація’", "typographic apostrophe")])
    assert score_run([case], ["інкарнація' тут"]).results["apos"].passed
    assert normalize_output("сім'я") == "сім’я"


def test_invalid_run_has_no_pass_rate():
    run = score_run([PUJA], None)
    assert not run.valid and run.pass_rate is None and run.results == {}


def test_per_tag_rates():
    run = score_run([PUJA, G], ["Пуджа", "Ґанеша"])
    assert run.pass_rate == 0.5
    assert run.per_tag == {"puja": 0.0, "translit": 1.0, "control": 1.0}


def test_classify_new_vs_control():
    other = _case("other", [MUST_LOWER])
    assert classify([PUJA, G, other], {"other"}) == {"puja": "new", "g": "control", "other": "control"}


def test_label_single_run_is_unverified():
    assert label(spread([0.5]), spread([0.9, 0.95])) == "single run – unverified"


def test_label_overlap_is_within_noise():
    assert label(spread([0.5, 0.7]), spread([0.6, 0.8])) == "within noise"


@pytest.mark.parametrize(
    "base, cand, expected", [([0.5, 0.6], [0.7, 0.8], "better"), ([0.7, 0.8], [0.5, 0.6], "worse")]
)
def test_label_disjoint_ranges(base, cand, expected):
    assert label(spread(base), spread(cand)) == expected


def test_spread_mean_lo_hi():
    s = spread([0.5, 0.7, 0.9])
    assert (round(s.mean, 3), s.lo, s.hi, s.n) == (0.7, 0.5, 0.9, 3)


def test_flips_use_majority_over_valid_runs_only():
    base = [score_run([PUJA, G], ["Це Пуджа", "Ґанеша"]), score_run([PUJA, G], None)]
    cand = [
        score_run([PUJA, G], ["Це пуджа", "Ґанеша"]),
        score_run([PUJA, G], ["Це пуджа", "Ганеша"]),
        score_run([PUJA, G], ["Це Пуджа", "Ґанеша"]),
    ]
    out = flips([PUJA, G], base, cand)
    assert [f.case_id for f in out] == ["puja"]
    f = out[0]
    assert (f.base_pass, round(f.cand_pass, 3)) == (0.0, 0.667)
    assert f.base_output == "Це Пуджа" and f.cand_output == "Це пуджа"
    assert f.failing_whys == ("lowercase", "not uppercase")


LOWER_PUJA = Case("p", ("puja",), True, "s", 0, "x", "", (Check("must_not", "Пудж", "temple puja – lowercase"),))


@pytest.mark.parametrize(
    "text",
    ["Пуджа почалася, і це була пуджа.", "Він прийшов. Пуджа почалася.", "Він сказав: «Пуджа почалася»."],
)
def test_must_not_capital_ignores_a_sentence_initial_word(text):
    assert score_run([LOWER_PUJA], [text]).results["p"].passed


def test_must_not_capital_still_fails_mid_sentence():
    assert not score_run([LOWER_PUJA], ["Це була Пуджа статуї."]).results["p"].passed
