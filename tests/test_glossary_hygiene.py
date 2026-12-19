"""The glossary files the agents read must not contradict the glossary.

The translator and the reviewer read these files in full on every talk, and a
model copies what it sees: a quote that spells «Агії» teaches the г the rules
forbid, and a count ("374 terms") is a claim nobody updates when entries are
added. The files are found from the prompts that name them, so a merged or
renamed file is checked without touching this test.
"""

import re
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[1]
PROMPTS = (
    ROOT / "templates" / "translate_prompt.md",
    ROOT / "templates" / "review_prompt.md",
    ROOT / ".github" / "workflows" / "subtitle-pipeline.yml",
)
_NAMED = re.compile(r"glossary/([\w.-]+\.(?:md|ya?ml))")
# real Ukrainian words that share a prefix with a ґ term written with г
UKRAINIAN_WORDS = {"його", "Його", "гра", "гри", "грі", "гру", "грою"}


def _agent_read() -> list[Path]:
    names = set()
    for prompt in PROMPTS:
        names |= set(_NAMED.findall(prompt.read_text(encoding="utf-8")))
    return sorted(ROOT / "glossary" / n for n in names)


def _strings(node):
    if isinstance(node, str):
        yield node
    elif isinstance(node, dict):
        for v in node.values():
            yield from _strings(v)
    elif isinstance(node, list):
        for v in node:
            yield from _strings(v)


def _text(path: Path) -> str:
    raw = path.read_text(encoding="utf-8")
    return "\n".join(_strings(yaml.safe_load(raw))) if path.suffix in (".yaml", ".yml") else raw


def _g_misspelled_prefixes() -> set[str]:
    lookup = yaml.safe_load((ROOT / "glossary" / "terms_lookup.yaml").read_text(encoding="utf-8"))
    twins = set()
    for entry in lookup:
        for word in re.findall(r"[\w’]+", str(entry["uk"])):
            i = word.lower().find("ґ")
            if i >= 0:
                twins.add(word[: max(i + 1, 3)].replace("ґ", "г").replace("Ґ", "Г"))
    return twins


def test_the_prompts_name_the_glossary_files():
    assert {p.name for p in _agent_read()} >= {"AGENTS.md", "terms_lookup.yaml"}


@pytest.mark.parametrize("path", _agent_read(), ids=lambda p: p.name)
def test_glossary_spells_its_own_terms_with_ґ(path):
    text = _text(path)
    wrong = sorted(
        {
            m.group(0)
            for twin in _g_misspelled_prefixes()
            for m in re.finditer(r"(?<![\w’])" + re.escape(twin) + r"[\w’]*", text)
            if m.group(0) not in UKRAINIAN_WORDS
        }
    )
    assert wrong == []


@pytest.mark.parametrize("path", _agent_read(), ids=lambda p: p.name)
def test_glossary_dashes_are_en_dashes(path):
    assert " -- " not in _text(path)


@pytest.mark.parametrize("path", [*_agent_read(), *PROMPTS], ids=lambda p: p.name)
def test_agent_context_carries_no_counts(path):
    counts = re.findall(r"~?\b\d+\s+(?:terms|entries|talks)\b", path.read_text(encoding="utf-8"))
    assert counts == []


def test_lookup_section_titles_are_unique():
    titles = re.findall(
        r"^# --- (.+?) ---$", (ROOT / "glossary" / "terms_lookup.yaml").read_text(encoding="utf-8"), re.M
    )
    topics = [re.sub(r"\s*\(.*?\)\s*$", "", t) for t in titles]
    assert sorted(t for t in set(topics) if topics.count(t) > 1) == []


def _term_lists() -> list[str]:
    return [
        p.name
        for p in sorted((ROOT / "glossary").glob("*.yaml"))
        if isinstance(data := yaml.safe_load(p.read_text(encoding="utf-8")), list)
        and all(isinstance(e, dict) and {"en", "uk"} <= e.keys() for e in data)
    ]


def test_the_lookup_is_the_one_term_dictionary():
    # a second list of the same en/uk pairs is a second place for one rule to drift
    assert _term_lists() == ["terms_lookup.yaml"]


def test_lookup_entries_carry_en_uk_and_at_most_a_context():
    entries = yaml.safe_load((ROOT / "glossary" / "terms_lookup.yaml").read_text(encoding="utf-8"))
    assert [e["en"] for e in entries if not e.keys() <= {"en", "uk", "context"}] == []
    assert [e["en"] for e in entries if "context" in e and not str(e["context"] or "").strip()] == []


def test_every_glossary_file_the_prompts_name_exists():
    assert [p.name for p in _agent_read() if not p.exists()] == []


def _pairs(node):
    if isinstance(node, dict):
        if {"en", "uk"} <= node.keys():
            yield node["en"]
        for v in node.values():
            yield from _pairs(v)
    elif isinstance(node, list):
        for v in node:
            yield from _pairs(v)


@pytest.mark.parametrize("path", [p for p in _agent_read() if p.suffix in (".yaml", ".yml")], ids=lambda p: p.name)
def test_agents_read_en_uk_pairs_from_the_lookup_only(path):
    # a pair nested in a map is a second dictionary: it already disagreed with the lookup
    # (Бхаїраві, Муладхар) without any test noticing
    if path.name != "terms_lookup.yaml":
        assert list(_pairs(yaml.safe_load(path.read_text(encoding="utf-8")))) == []
