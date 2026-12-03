"""tools.bench_report: the markdown report a bench run leaves behind."""

from tools.bench_cases import Case, Check
from tools.bench_report import ReportContext, VariantResult, render_report
from tools.bench_run import Finding, RunMeta
from tools.bench_score import score_run
from tools.bench_variant import FileSize

LOWER = Check("must", r"(?<![А-ЯҐЄІЇа-яґєії’])пудж", "temple puja – lowercase")
NEW = Case("puja-temple", ("puja",), True, "synthetic", 0, "Some temple puja.", "", (LOWER,))
CTRL = Case("g", ("control", "translit"), True, "synthetic", 0, "Shri Ganesha.", "", (Check("must", "Ґанеш", "ґ"),))
CASES = [NEW, CTRL]
META = RunMeta(
    True,
    0.25,
    {"input_tokens": 1, "cache_creation_input_tokens": 9, "cache_read_input_tokens": 90},
    5,
    60000,
    ("glossary/AGENTS.md",),
    {"Read": 1},
    (),
    (),
)


def _variant(ref, outputs, files_read=("glossary/AGENTS.md",), prompt_from="ref", findings=()):
    meta = RunMeta(**{**META.__dict__, "files_read": files_read})
    runs = [score_run(CASES, o) for o in outputs]
    sizes = {"AGENTS.md": FileSize(100, 80, 5, None), "terms_context.yaml": FileSize(50, 40, 3, 1)}
    return VariantResult(ref, prompt_from, runs, [meta] * len(runs), sizes, list(findings), None)


def _ctx(base, cand, mode="cheap"):
    return ReportContext(
        "main", "glossary/x", mode, "login", True, "ref", CASES, {"puja-temple": "new", "g": "control"}, base, cand
    )


def test_verdict_line_cheap_says_single_run_unverified():
    text = render_report(_ctx(_variant("main", [["Пуджа", "Ґанеша"]]), _variant("glossary/x", [["пуджа", "Ґанеша"]])))
    verdict = text.split("\n\n")[1]
    assert "single run – unverified" in verdict


def test_report_splits_new_rule_and_control():
    text = render_report(_ctx(_variant("main", [["Пуджа", "Ґанеша"]]), _variant("glossary/x", [["пуджа", "Ґанеша"]])))
    assert "| new rule | 0% | 100% |" in text
    assert "| control | 100% | 100% |" in text


def test_report_lists_flips_with_sentences_and_whys():
    text = render_report(_ctx(_variant("main", [["Пуджа", "Ґанеша"]]), _variant("glossary/x", [["пуджа", "Ґанеша"]])))
    flips = text.split("## Flips")[1]
    assert "Some temple puja." in flips and "Пуджа" in flips and "пуджа" in flips
    assert "temple puja – lowercase" in flips


def test_report_warns_when_terms_context_never_read():
    text = render_report(_ctx(_variant("main", [["Пуджа", "Ґанеша"]]), _variant("glossary/x", [["пуджа", "Ґанеша"]])))
    assert "never read: terms_context.yaml" in text


def test_report_notes_prompt_fallback():
    base = _variant("main", [["Пуджа", "Ґанеша"]], prompt_from="bench")
    text = render_report(_ctx(base, _variant("glossary/x", [["пуджа", "Ґанеша"]])))
    assert "prompt: bench checkout" in text


def test_report_full_mode_labels_noise_and_lists_judge():
    base = _variant("main", [["Пуджа", "Ґанеша"], ["пуджа", "Ґанеша"]])
    finding = Finding("puja-temple", "пуджа", "Пуджа", "пуджа", "major")
    cand = _variant("glossary/x", [["пуджа", "Ґанеша"], ["пуджа", "Ганеша"]], findings=[finding])
    text = render_report(_ctx(base, cand, mode="full"))
    assert "within noise" in text.split("\n\n")[1]
    assert "## Judge" in text and "Пуджа → пуджа" in text


def test_report_shows_size_delta_and_cost():
    text = render_report(_ctx(_variant("main", [["Пуджа", "Ґанеша"]]), _variant("glossary/x", [["пуджа", "Ґанеша"]])))
    assert "| total | 150 | 150 | +0 |" in text
    assert "$0.50" in text  # one run per variant at $0.25
