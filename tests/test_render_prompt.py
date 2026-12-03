"""tools.render_prompt fills a prompt template for an LLM workflow step."""

import pytest

from tools.render_prompt import main, render


def test_render_replaces_every_placeholder():
    assert render("a {{talk_id}} b {{talk_id}}", "X") == "a X b X"


def test_render_rejects_template_without_placeholder():
    with pytest.raises(ValueError, match="placeholder"):
        render("no placeholder here", "X")


def test_render_rejects_leftover_expression():
    with pytest.raises(ValueError, match="unrendered"):
        render("talks/{{talk_id}} and ${{ matrix.x }}", "X")


@pytest.mark.parametrize("talk_id", ["", "a b", "a/b"])
def test_render_rejects_bad_talk_id(talk_id):
    with pytest.raises(ValueError, match="talk id"):
        render("talks/{{talk_id}}", talk_id)


def _read_output_block(path, name):
    lines = path.read_text(encoding="utf-8").split("\n")
    head = lines[0]
    assert head.startswith(f"{name}<<")
    delim = head[len(name) + 2 :]
    end = lines.index(delim, 1)
    return "\n".join(lines[1:end])


def test_github_output_block_round_trips(tmp_path, monkeypatch):
    template = tmp_path / "t.md"
    template.write_text("line one {{talk_id}}\nEOF\nline three\n", encoding="utf-8")
    out = tmp_path / "gh_output"
    out.write_text("", encoding="utf-8")
    monkeypatch.setenv("GITHUB_OUTPUT", str(out))
    main([str(template), "--talk-id", "T1", "--github-output", "prompt"])
    assert _read_output_block(out, "prompt") == "line one T1\nEOF\nline three\n".rstrip("\n")
