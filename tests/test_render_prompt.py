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


def test_render_fills_extra_values():
    assert render("{{talk_id}}/{{video_slug}} {{slice}}", "T", video_slug="V", slice="true") == "T/V true"


def test_render_rejects_a_value_the_template_does_not_use():
    with pytest.raises(ValueError, match="video_slg"):
        render("{{talk_id}}/{{video_slug}}", "T", video_slg="V")


@pytest.mark.parametrize("value", ["", "a b", "a/b"])
def test_render_rejects_bad_extra_value(value):
    with pytest.raises(ValueError, match="video_slug"):
        render("{{talk_id}}/{{video_slug}}", "T", video_slug=value)


def test_cli_passes_vars(tmp_path, capsys):
    template = tmp_path / "t.md"
    template.write_text("{{talk_id}}/{{video_slug}} {{timing_source}}\n", encoding="utf-8")
    main([str(template), "--talk-id", "T", "--var", "video_slug=V", "--var", "timing_source=en-srt"])
    assert capsys.readouterr().out == "T/V en-srt\n"


def test_cli_rejects_var_without_equals(tmp_path):
    template = tmp_path / "t.md"
    template.write_text("{{talk_id}}\n", encoding="utf-8")
    with pytest.raises(SystemExit):
        main([str(template), "--talk-id", "T", "--var", "video_slug"])
