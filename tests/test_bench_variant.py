"""tools.bench_variant: a glossary variant in a throwaway worktree, and its size."""

import pytest

from tests.bench_fixtures import commit, git, init_repo
from tools.bench_variant import glossary_size, materialize, prompt_files, size_delta

BASE_FILES = {
    "glossary/AGENTS.md": "# rules\nПуджа – uppercase\n",
    "glossary/terms_lookup.yaml": "- en: Puja\n  uk: Пуджа\n",
    "glossary/terms_context.yaml": "- en: Puja\n  uk: Пуджа\n  context: x\n",
    "templates/translate_prompt.md": "bench prompt {{talk_id}}\n",
    "CLAUDE.md": "bench claude\n",
}


@pytest.fixture
def repo(tmp_path):
    repo = init_repo(tmp_path / "repo", BASE_FILES)
    git(repo, "branch", "base")
    git(repo, "checkout", "-q", "-b", "cand")
    commit(
        repo,
        {
            "glossary/terms_lookup.yaml": "- en: Puja\n  uk: Пуджа / пуджа\n  context: merged\n",
            "glossary/terms_context.yaml": None,
            "templates/translate_prompt.md": "candidate prompt {{talk_id}}\n",
            "CLAUDE.md": "candidate claude\n",
        },
        "candidate",
    )
    git(repo, "checkout", "-q", "base")
    return repo


def test_variant_takes_glossary_from_ref(repo):
    with materialize(repo, "cand") as v:
        assert "пуджа" in (v.path / "glossary/terms_lookup.yaml").read_text(encoding="utf-8")
        assert v.prompt_from == "ref"
        assert (v.path / "templates/translate_prompt.md").read_text(encoding="utf-8").startswith("candidate")


def test_variant_drops_glossary_files_the_ref_deleted(repo):
    with materialize(repo, "cand") as v:
        assert not (v.path / "glossary/terms_context.yaml").exists()


def test_variant_keeps_rest_of_bench_checkout(repo):
    with materialize(repo, "cand") as v:
        assert (v.path / "CLAUDE.md").read_text(encoding="utf-8") == "bench claude\n"


def test_ref_without_template_falls_back_to_bench(repo):
    git(repo, "checkout", "-q", "-b", "old", "base")
    commit(repo, {"templates/translate_prompt.md": None}, "no template yet")
    git(repo, "checkout", "-q", "base")
    with materialize(repo, "old") as v:
        assert v.prompt_from == "bench"
        assert (v.path / "templates/translate_prompt.md").read_text(encoding="utf-8").startswith("bench")


def test_worktree_removed_even_when_body_raises(repo):
    with pytest.raises(RuntimeError), materialize(repo, "cand") as v:
        path = v.path
        raise RuntimeError("boom")
    assert not path.exists()
    assert str(path) not in git(repo, "worktree", "list")


def test_glossary_size_counts_yaml_entries(repo):
    sizes = glossary_size(repo / "glossary")
    assert sizes["terms_lookup.yaml"].entries == 1
    assert sizes["AGENTS.md"].entries is None
    text = BASE_FILES["glossary/AGENTS.md"]
    assert (sizes["AGENTS.md"].bytes, sizes["AGENTS.md"].chars, sizes["AGENTS.md"].lines) == (
        len(text.encode()),
        len(text),
        2,
    )


def test_size_delta_has_total(repo):
    with materialize(repo, "cand") as v:
        cand = glossary_size(v.path / "glossary")
    base = glossary_size(repo / "glossary")
    delta = size_delta(base, cand)
    assert delta["terms_context.yaml"].bytes == -len(BASE_FILES["glossary/terms_context.yaml"].encode())
    assert delta["total"].bytes == sum(f.bytes for f in cand.values()) - sum(f.bytes for f in base.values())


def test_prompt_files_are_the_glossary_files_the_prompt_names():
    prompt = (
        "1. glossary/AGENTS.md – rules\n"
        "2. glossary/terms_lookup.yaml – EN→UK (374 terms)\n"
        "Follow glossary/AGENTS.md. Write talks/x/transcript_uk.txt."
    )
    assert prompt_files(prompt) == {"AGENTS.md", "terms_lookup.yaml"}


def test_variant_hides_expected_answers_and_reference_translations(repo):
    commit(repo, {"bench/glossary/cases.yaml": "- id: x\n", "talks/t/transcript_uk.txt": "еталон\n"}, "answers")
    with materialize(repo, "cand") as v:
        assert not (v.path / "bench").exists()
        assert not (v.path / "talks").exists()
