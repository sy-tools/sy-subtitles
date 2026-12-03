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
    assert "| all files | | 150 | 150 | +0 |" in text
    assert "$0.50" in text  # one run per variant at $0.25


def test_size_table_totals_what_the_prompt_loads_apart_from_all_files():
    base = _variant("main", [["Пуджа", "Ґанеша"]])
    cand = _variant("glossary/x", [["пуджа", "Ґанеша"]])
    for v, ctx_bytes in ((base, 50), (cand, 70)):
        v.sizes["terms_context.yaml"] = FileSize(ctx_bytes, ctx_bytes, 3, 1)
        v.sizes["README.md"] = FileSize(1000, 1000, 40, None)
    base = VariantResult(**{**base.__dict__, "loaded": frozenset({"AGENTS.md", "terms_context.yaml"})})
    cand = VariantResult(**{**cand.__dict__, "loaded": frozenset({"AGENTS.md", "terms_context.yaml"})})
    table = render_report(_ctx(base, cand)).split("## Context size")[1].split("##")[0]
    assert "| README.md | no | 1000 | 1000 | +0 |" in table
    assert "| terms_context.yaml | yes | 50 | 70 | +20 |" in table
    assert "| loaded by the prompt | | 150 | 170 | +20 |" in table
    assert "| all files | | 1150 | 1170 | +20 |" in table


def test_verdict_counts_the_glossary_the_prompt_loads():
    base = _variant("main", [["Пуджа", "Ґанеша"]])
    cand = _variant("glossary/x", [["пуджа", "Ґанеша"]])
    cand.sizes["README.md"] = FileSize(5000, 5000, 1, None)
    cand.sizes["AGENTS.md"] = FileSize(130, 130, 5, None)
    loaded = frozenset({"AGENTS.md", "terms_context.yaml"})
    base = VariantResult(**{**base.__dict__, "loaded": loaded})
    cand = VariantResult(**{**cand.__dict__, "loaded": loaded})
    verdict = render_report(_ctx(base, cand)).split("\n\n")[1]
    assert "Loaded glossary +30 bytes" in verdict


def test_tokens_per_run_count_only_runs_that_reported_usage():
    failed = RunMeta(False, error="timed out")
    base = _variant("main", [["Пуджа", "Ґанеша"]])
    base = VariantResult(**{**base.__dict__, "runs": base.runs * 2, "metas": [META, failed]})
    text = render_report(_ctx(base, _variant("glossary/x", [["пуджа", "Ґанеша"]])))
    assert "| tokens per run (mean) | 100 | 100 |" in text
