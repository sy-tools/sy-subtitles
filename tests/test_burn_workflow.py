"""Guards on burn-subtitles.yml — the SPA depends on its run-name and step names."""

import os
import re
import subprocess
import sys
from pathlib import Path

import pytest
import yaml

WORKFLOW = ".github/workflows/burn-subtitles.yml"
REPO_ROOT = Path(__file__).resolve().parent.parent


def _commands(run):
    """A run: block with its comment lines removed.

    These guards assert what the step EXECUTES. A comment that merely mentions
    a command must neither satisfy one nor trip another — the original
    test_installs_yt_dlp said as much, and then this file's own explanatory
    comment broke it.
    """
    return "\n".join(ln for ln in run.splitlines() if not ln.lstrip().startswith("#"))


# The progress model in the SPA maps these strings to progress stages.
CONTRACT_STEPS = [
    "Install dependencies",
    "Validate inputs",
    "Download video",
    "Start render",
    "Render 5%",
    "Render 10%",
    "Render 15%",
    "Render 20%",
    "Render 25%",
    "Render 30%",
    "Render 35%",
    "Render 40%",
    "Render 45%",
    "Render 50%",
    "Render 55%",
    "Render 60%",
    "Render 65%",
    "Render 70%",
    "Render 75%",
    "Render 80%",
    "Render 85%",
    "Render 90%",
    "Render 95%",
    "Finish render",
    "Upload result",
]


# The one expression that writes a field of its own, separator included: a
# below-layout render says so, an overlay render keeps the name it always had.
BELOW_FIELD = "inputs.layout == 'below' && format(' · below-{0}-{1}', inputs.frame, inputs.theme) || ''"

# run-name, split on its " · " separators. Read back by the SPA from the right.
RUN_NAME_SEGMENTS = [
    "${{ inputs.run_label || format('{0}/{1}', inputs.talk_id, inputs.video_slug) }}",
    "${{ inputs.talk_id }}/${{ inputs.video_slug }}",
    "${{ github.actor }}",
    "${{ inputs.subs_scale || '100' }}%",
    "${{ inputs.clip || 'full' }}${{ " + BELOW_FIELD + " }}",
    "${{ inputs.request_id }}",
]

RUN_NAME_VALUES = {
    "inputs.run_label || format('{0}/{1}', inputs.talk_id, inputs.video_slug)": "Puja · Part 2 — Talk",
    "inputs.talk_id": "1993-09-19_Ganesha-Puja-Cabella",
    "inputs.video_slug": "talk",
    "github.actor": "SlavaSubotskiy",
    "inputs.subs_scale || '100'": "120",
    "inputs.clip || 'full'": "60000-90000",
    "inputs.request_id": "req-abc-1",
}


def _rendered_run_name(below_field):
    values = dict(RUN_NAME_VALUES, **{BELOW_FIELD: below_field})
    return re.sub(r"\$\{\{ (.+?) \}\}", lambda m: values[m.group(1)], _doc()["run-name"])


# "1993" in Arabic-Indic digits. Python's \d matches these, a browser's does not
# — so this is the one string that tells the two apart, and the run-name patterns
# are compared against it precisely because neither side may accept it.
ARABIC_INDIC_1993 = "١٩٩٣"


def _raw():
    with open(WORKFLOW, encoding="utf-8") as f:
        return f.read()


def _doc():
    return yaml.safe_load(_raw())


def _steps():
    return [s for job in _doc()["jobs"].values() for s in job["steps"]]


def _step(name):
    return next(s for s in _steps() if s.get("name") == name)


def _runs():
    return [s["run"] for s in _steps() if s.get("run")]


class TestInputs:
    def test_declares_every_input_the_spa_sends(self):
        inputs = _doc()[True]["workflow_dispatch"]["inputs"]
        assert set(inputs) == {
            "talk_id",
            "video_slug",
            "font_ratio",
            "padtop_ratio",
            "padbot_ratio",
            "request_id",
            "source_ref",
            "run_label",
            "subs_scale",
            "clip",
            "layout",
            "frame",
            "theme",
        }

    def test_the_layout_inputs_are_optional_and_default_to_the_overlay_burn(self):
        # A dispatch that sends none of them — every SPA from before the below
        # layout, and every hand-started run — must render as it always did.
        inputs = _doc()[True]["workflow_dispatch"]["inputs"]
        assert inputs["layout"]["required"] is False
        assert inputs["layout"]["default"] == "over"
        for name in ("frame", "theme"):
            assert inputs[name]["required"] is False
            assert inputs[name]["default"] == ""

    def test_the_two_render_record_inputs_are_optional_with_neutral_defaults(self):
        # A dispatch that sends neither — a hand-started run, or an SPA from
        # before they existed — must render exactly as it always did.
        inputs = _doc()[True]["workflow_dispatch"]["inputs"]
        assert inputs["subs_scale"]["required"] is False
        assert inputs["subs_scale"]["default"] == "100"
        assert inputs["clip"]["required"] is False
        assert inputs["clip"]["default"] == ""

    def test_run_name_is_the_six_segments_in_the_contract_order(self):
        # The SPA parses display_title back into these fields, so the order and
        # the " · " separator are a contract, not formatting.
        assert _doc()["run-name"] == " · ".join(RUN_NAME_SEGMENTS)

    def test_an_overlay_render_keeps_the_five_fields_it_always_had(self):
        # A page still running an older shell lists videos by reading exactly
        # five fields; an overlay run named any other way would vanish from it.
        label, *fields = _rendered_run_name("").rsplit(" · ", 5)
        assert label == "Puja · Part 2 — Talk"
        assert fields == ["1993-09-19_Ganesha-Puja-Cabella/talk", "SlavaSubotskiy", "120%", "60000-90000", "req-abc-1"]

    def test_a_below_render_names_its_frame_and_theme_before_the_request_id(self):
        label, *fields = _rendered_run_name(" · below-16:9-dark").rsplit(" · ", 6)
        assert label == "Puja · Part 2 — Talk"
        assert fields[-2:] == ["below-16:9-dark", "req-abc-1"]
        assert fields[-3] == "60000-90000"

    def test_run_name_leads_with_the_human_label_and_ends_with_request_id(self):
        # The label first: a run is found by eye in the Actions list, the way a
        # PR is found by its title, and the talk_id/video_slug fallback keeps a
        # hand-started run from being nameless. request_id last: workflow_dispatch
        # returns no run id, and matching this token is how the SPA finds its run.
        segments = _doc()["run-name"].split(" · ")
        assert "inputs.run_label" in segments[0]
        assert segments[-1] == "${{ inputs.request_id }}"

    def test_the_content_ref_defaults_to_the_published_subtitles(self):
        # A hand-started run that names no ref renders what is on main, which is
        # the same thing the SPA does for a talk with no edits.
        assert _doc()[True]["workflow_dispatch"]["inputs"]["source_ref"]["default"] == "main"


class TestTwoRefs:
    """The renderer comes from the dispatched ref; the subtitles from an input.

    Edit-sync cuts its branch from main once and never fast-forwards it
    (site/js/edit_sync.js), so a reviewer's branch carries whatever workflow and
    tools main had on the day they first edited. Checking that branch out as the
    WORKFLOW would render with a months-old renderer — which is exactly how this
    was found: a render dispatched against a sync branch ran main's probe stub
    and returned a 12-byte placeholder .mp4.
    """

    def _content_checkout(self):
        for s in _steps():
            with_ = s.get("with") or {}
            if str(s.get("uses", "")).startswith("actions/checkout") and with_.get("ref"):
                return s
        raise AssertionError("no checkout of the content ref")

    def test_checks_the_subtitles_out_from_the_input_ref(self):
        with_ = self._content_checkout()["with"]
        assert "inputs.source_ref" in with_["ref"]
        assert with_["path"] == "content"

    def test_the_code_checkout_pins_no_ref(self):
        # Bare = the ref the dispatch names, i.e. the version the SPA asked for.
        first = next(s for s in _steps() if str(s.get("uses", "")).startswith("actions/checkout"))
        assert not (first.get("with") or {}).get("ref")

    def test_the_ref_is_validated_before_it_is_checked_out(self):
        steps = _steps()
        guard = next(i for i, s in enumerate(steps) if "--source-ref" in (s.get("run") or ""))
        checkout = steps.index(self._content_checkout())
        assert guard < checkout, "a ref must be rejected before anything fetches it"

    def test_both_checkouts_stay_unnamed(self):
        # Naming either would wedge a step into the list the SPA credits.
        for s in _steps():
            if str(s.get("uses", "")).startswith("actions/checkout"):
                assert "name" not in s

    def test_every_talk_file_is_read_from_the_content_checkout(self):
        # The regression guard: one unprefixed `talks/` is a render of the wrong
        # subtitles, and it looks like a success.
        for run in _runs():
            stray = re.search(r"(?<!content/)\btalks/", _commands(run))
            assert not stray, f"reads talks/ outside the content checkout:\n{run}"

    def test_only_needs_read_access(self):
        assert _doc()["permissions"] == {"contents": "read"}


class TestSteps:
    def test_named_steps_match_the_contract_exactly(self):
        # Task 8 keys progress off these names, in this order, with nothing
        # named wedged in between.
        names = [s["name"] for s in _steps() if s.get("name")]
        assert names == CONTRACT_STEPS

    def test_validates_inputs_before_doing_work(self):
        names = [s.get("name") for s in _steps()]
        assert names.index("Validate inputs") < names.index("Download video")

    def test_installs_ffmpeg(self):
        assert any("install -y ffmpeg" in run for run in _runs())

    def test_sets_node_up_for_the_module_that_breaks_the_lines(self):
        # tools.burn_subtitles moves each cue's breaks with the page's own
        # site/js/balance_lines.js, run under node, and stops without it. The
        # runner image happens to carry a node; the render must not hang on
        # that. Unnamed, as every step outside the SPA's progress contract is.
        node = [s for s in _steps() if str(s.get("uses", "")).startswith("actions/setup-node@")]
        assert len(node) == 1
        assert "name" not in node[0]
        assert node[0]["with"]["node-version"]
        names = [s.get("name") for s in _steps()]
        assert _steps().index(node[0]) < names.index("Start render")

    def test_installs_yt_dlp_from_requirements(self):
        """yt-dlp comes from requirements.txt, which pins the impersonation extra.

        A bare `pip install yt-dlp` alongside it would resolve the same package
        WITHOUT the extra and silently drop curl_cffi, which is the one thing
        newer Vimeo videos need (see test_yt_dlp_can_impersonate_a_browser).
        """
        run = _step("Install dependencies")["run"]
        assert "pip install -r requirements.txt" in _commands(run)
        assert "pip install yt-dlp" not in _commands(run)

    def test_installs_only_the_devanagari_fallback_font(self):
        # PT Serif is vendored under site/fonts/ and handed to libass via
        # fontsdir; it must stay the PRIMARY face, and the probe proves it did.
        # Noto is here for the twelve videos whose subtitles carry Sanskrit
        # mantras in Devanagari — glyphs PT Serif does not have. Without a
        # fallback libass logs "failed to find any fallback" and the probe
        # rightly refuses to put tofu boxes in a final video.
        joined = "\n".join(_commands(run) for run in _runs())
        assert "fonts-noto-core" in joined
        stripped = joined.replace("fonts-noto-core", "")
        assert "fonts-" not in stripped, "no OTHER font package may be installed"

    def test_checks_the_video_can_be_fetched_before_the_run_invests_in_it(self):
        # A talk whose video has no link — or a YouTube video with no Drive
        # mirror, which a runner cannot fetch — must fail here, not at
        # Download video. The resolver schema-validates meta.yaml, which
        # decodes every ref against its strict per-provider shape before any
        # decoded value can reach ::add-mask::.
        validate = _commands(_step("Validate inputs")["run"])
        assert "tools.video_media check" in validate
        assert "--ci" in validate
        assert "--purpose burn" in validate
        assert "--root content" in validate

    def test_every_run_block_is_strict(self):
        for run in _runs():
            assert "set -euo pipefail" in run, run

    def test_no_run_block_splices_an_expression(self):
        # Inputs reach the shell only through env:. A ${{ }} inside run: is
        # substituted into the script text before bash parses it, so a crafted
        # label or clip would become code rather than a value.
        for run in _runs():
            assert "${{" not in run, run

    def test_no_step_masks_a_non_zero_exit(self):
        # A font that libass cannot resolve must fail the run loudly.
        joined = "\n".join(_runs())
        for masker in ("|| true", "|| :", "set +e"):
            assert masker not in joined, masker
        assert "continue-on-error" not in _raw()


class TestValidation:
    def test_guard_cli_checks_talk_and_video(self):
        run = _step("Validate inputs")["run"]
        assert "tools.workflow_validation_cli" in run
        assert "--talk-id" in run
        assert "--video-slug" in run

    def test_requires_the_ukrainian_srt_to_exist(self):
        assert "final/uk.srt" in _step("Validate inputs")["run"]

    def test_guard_cli_checks_the_scale_and_the_clip_in_the_equals_form(self):
        # --flag="$VALUE", never --flag "$VALUE": argparse on the runner's Python
        # reads a clip such as "-5-3000" as an option and dies with a usage
        # error instead of the guard's legible ::error::.
        step = _step("Validate inputs")
        assert step["env"]["SUBS_SCALE"] == "${{ inputs.subs_scale }}"
        assert step["env"]["CLIP"] == "${{ inputs.clip }}"
        run = _commands(step["run"])
        assert '--subs-scale="$SUBS_SCALE"' in run
        assert '--clip="$CLIP"' in run

    def test_guard_cli_checks_the_layout_with_its_frame_and_theme(self):
        step = _step("Validate inputs")
        for env, name in (("LAYOUT", "layout"), ("FRAME", "frame"), ("THEME", "theme")):
            assert step["env"][env] == "${{ inputs." + name + " }}"
        run = _commands(step["run"])
        for flag in ('--layout="$LAYOUT"', '--frame="$FRAME"', '--theme="$THEME"'):
            assert flag in run, flag

    @pytest.mark.integration
    @pytest.mark.parametrize(
        ("ratios", "exit_code"),
        [
            (("0.0711", "0.0741", "0.0333"), 0),  # the SPA defaults
            (("0.02", "0.0", "0.0"), 0),  # lower bounds are inclusive
            (("0.12", "0.5", "0.5"), 0),  # upper bounds are inclusive
            (("abc", "0.0741", "0.0333"), 1),
            (("", "0.0741", "0.0333"), 1),
            (("nan", "0.0741", "0.0333"), 1),
            (("inf", "0.0741", "0.0333"), 1),
            (("-0.05", "0.0741", "0.0333"), 1),
            (("0.5", "0.0741", "0.0333"), 1),  # font_ratio clamp is 0.12
            (("0.0711", "0.9", "0.0333"), 1),
            (("0.0711", "0.0741", "-0.1"), 1),
        ],
    )
    def test_ratio_guard_accepts_sane_values_and_rejects_the_rest(self, ratios, exit_code):
        # Execute the real guard, not a grep over it: bounds written backwards
        # would sail past a string check.
        run = _step("Validate inputs")["run"]
        script = "set -euo pipefail\n" + run[run.index("python3 - <<") :]
        env = dict(
            os.environ,
            FONT_RATIO=ratios[0],
            PADTOP_RATIO=ratios[1],
            PADBOT_RATIO=ratios[2],
            LAYOUT="over",
        )
        done = subprocess.run(["bash", "-c", script], env=env, capture_output=True, text=True)
        assert done.returncode == exit_code, f"{ratios} -> {done.returncode}: {done.stdout}"

    @pytest.mark.integration
    @pytest.mark.parametrize(
        ("font_ratio", "exit_code"),
        [
            ("0.0711", 0),
            ("0.2", 0),  # past the overlay band: the frame's own cap limits a below render
            ("0.3", 0),
            ("0.005", 0),
            ("0.31", 1),
            ("0.004", 1),
            ("0", 1),
            ("nan", 1),
        ],
    )
    def test_a_below_render_has_its_own_font_band(self, font_ratio, exit_code):
        run = _step("Validate inputs")["run"]
        script = "set -euo pipefail\n" + run[run.index("python3 - <<") :]
        env = dict(os.environ, FONT_RATIO=font_ratio, PADTOP_RATIO="0.0741", PADBOT_RATIO="0.0333", LAYOUT="below")
        done = subprocess.run(["bash", "-c", script], env=env, capture_output=True, text=True)
        assert done.returncode == exit_code, f"{font_ratio} -> {done.returncode}: {done.stdout}"

    def test_the_below_font_band_comes_from_the_frame_module(self):
        run = _step("Validate inputs")["run"]
        assert "from tools.burn_below import BELOW_FONT_RATIO_MAX, BELOW_FONT_RATIO_MIN" in run

    def test_the_font_ratio_band_comes_from_the_geometry_file(self):
        """The guard, the burner and the browser clamp share one font band.

        When they disagree the SPA dispatches a ratio this step refuses, and the
        failure lands in Actions minutes after the click with a generic message.
        The burner and the browser read site/js/burn_geometry.js (see
        test_burn_geometry.py and test_burn_video.js); so must the guard.
        """
        run = _step("Validate inputs")["run"]
        assert "from tools.burn_geometry import FONT_RATIO_MAX, FONT_RATIO_MIN" in run
        assert '"FONT_RATIO": (FONT_RATIO_MIN, FONT_RATIO_MAX)' in run


class TestSpaContract:
    """What the preview SPA shares with this workflow beyond the step names.

    Each number lives in two languages, so it is read out of the JS source here:
    a change made on one side alone fails in CI, not in a render the reviewer
    waited minutes for — or, for the list of created videos, in a list that
    quietly shows nothing.
    """

    @staticmethod
    def _js(name):
        with open("site/js/burn_video.js", encoding="utf-8") as f:
            match = re.search(rf"^var {name} = (.+);$", f.read(), re.M)
        assert match, f"{name} is no longer declared in site/js/burn_video.js"
        return match.group(1)

    def test_the_shortest_clip_is_the_same_number_in_the_spa(self):
        # The panel refuses what the guard would refuse, so a fragment the
        # reviewer was allowed to ask for is never rejected in Validate inputs.
        from tools import burn_clip

        assert int(self._js("BURN_CLIP_MIN_MS")) == burn_clip.CLIP_MIN_MS

    def test_the_longest_clip_number_is_the_same_in_the_spa(self):
        # Nine digits of milliseconds on both sides: a longer span would pass
        # the panel, then be refused in Validate inputs after the wait — or be
        # rendered and never read back by the list's run-title parser.
        from tools import burn_clip

        longest = int(self._js("BURN_CLIP_MAX_MS"))
        assert burn_clip.parse_clip(f"0-{longest}") == (0, longest)
        with pytest.raises(burn_clip.ClipError):
            burn_clip.parse_clip(f"0-{longest + 1}")

    def test_the_spa_lists_no_further_back_than_an_artifact_lives(self):
        # Listed past the retention, a row would offer a download whose artifact
        # is already gone.
        import math

        days = _step("Upload result")["with"]["retention-days"]
        factors = [int(part) for part in self._js("BURN_RETENTION_MS").split("*")]
        assert math.prod(factors) == days * 24 * 60 * 60 * 1000

    def test_the_spa_splits_titles_on_the_separator_the_run_name_writes(self):
        # tests/test_burn_video.js renders this run-name and parses it back; this
        # half pins the separator itself, so neither side can drift alone.
        import ast

        separator = ast.literal_eval(self._js("BURN_TITLE_SEP"))
        assert _doc()["run-name"] == separator.join(RUN_NAME_SEGMENTS)
        assert f"format('{separator}below-" in BELOW_FIELD

    @staticmethod
    def _js_regex(name):
        """One of the SPA's run-name field patterns, as a Python regex.

        The two sides spell the same grammar in two syntaxes, so they are
        compared by the strings they ACCEPT rather than character for character:
        a reformatting is not a drift, and a widened character class is.

        re.ASCII because the pattern has to be read the way the BROWSER reads it,
        not the way Python would: JavaScript's \\d is ASCII, Python's matches
        every Unicode digit. Without the flag this helper modelled a wider
        pattern than the one that ships, and would have called a browser-only
        rejection an agreement.
        """
        literal = TestSpaContract._js(name)
        assert literal.startswith("/^") and literal.endswith("$/"), literal
        return re.compile(literal[1:-1], re.ASCII)

    def test_the_spa_reads_back_every_request_id_the_workflow_lets_through(self):
        # The token is the run name's last field, and the list of created videos
        # finds a run by it. A request_id the workflow accepts but the SPA cannot
        # parse is a video that renders and is then never listed — so every value
        # that gets past Validate inputs has to come back out of the run name.
        from tools.workflow_validation import REQUEST_ID_RE

        spa = self._js_regex("BURN_RUN_REQUEST_RE")
        # The corners of the workflow's own grammar: the shortest, the widest
        # stamp a safe integer spells, and the widest 16-bit noise.
        for value in ["req-0-0", "req-" + "z" * 11 + "-1ekf", "req-mf3k9d2-1a"]:
            assert REQUEST_ID_RE.fullmatch(value), f"{value} is the workflow's own shape"
            assert spa.fullmatch(value), f"the SPA cannot read back {value}"
        # And the shapes neither side may take: an id carrying separators or
        # uppercase would let a run name claim another talk, author or size.
        for value in ["req-abc", "req--1", "req-ABC-1", "req-abc-1-x", "xreq-abc-1", "req-abc-1 "]:
            assert not REQUEST_ID_RE.fullmatch(value), value
            assert not spa.fullmatch(value), value

    def test_the_spa_reads_back_every_frame_and_theme_the_workflow_lets_through(self):
        # The field sits just before the request id. One the guard accepts and
        # the SPA cannot read would be taken for the clip, and the video would
        # never be listed; the reverse cannot happen to a run that succeeded.
        from tools.workflow_validation import BURN_THEMES, InvalidWorkflowInput, validate_burn_layout

        field = self._js_regex("BURN_RUN_BELOW_RE")
        frames = ["16:9", "9:16", "4:3", "20:9", "16:10", "1568:757", "2:5", "3:1", "99999:40000"]
        frames += [
            "16x9",
            "016:9",
            "16:09",
            "1:9",
            "9:1",
            "100000:9",
            "16:9 ",
            " 16:9",
            "16:9:1",
            "",
            ARABIC_INDIC_1993 + ":1000",
        ]
        themes = [*BURN_THEMES, "sepia", "Dark", "", "dark "]
        accepted = 0
        for frame in frames:
            for theme in themes:
                try:
                    validate_burn_layout("below", frame, theme)
                except InvalidWorkflowInput:
                    continue
                accepted += 1
                assert field.fullmatch(f"below-{frame}-{theme}"), (frame, theme)
        assert accepted == 9 * len(BURN_THEMES)

    @staticmethod
    def _below_js(name):
        with open("site/js/burn_below.js", encoding="utf-8") as f:
            match = re.search(rf"^  var {name} = (.+);$", f.read(), re.M)
        assert match, f"{name} is no longer declared in site/js/burn_below.js"
        return match.group(1)

    def test_the_frames_the_spa_offers_are_frames_the_workflow_accepts(self):
        import ast

        from tools.workflow_validation import BURN_THEMES, validate_burn_layout

        presets = ast.literal_eval(self._below_js("BURN_FRAME_PRESETS"))
        assert presets, "the SPA offers no frame at all"
        for frame in presets:
            for theme in BURN_THEMES:
                validate_burn_layout("below", frame, theme)

    def test_the_spa_holds_a_screen_to_the_frames_the_workflow_accepts(self):
        # The SPA clamps this screen's box before dispatching; with other
        # bounds than the guard's, an ultrawide monitor or an upright phone
        # would order a render the run refuses minutes later.
        from tools.burn_below import FRAME_ASPECT_MAX, FRAME_ASPECT_MIN

        assert float(self._below_js("BURN_FRAME_ASPECT_MIN")) == FRAME_ASPECT_MIN
        assert float(self._below_js("BURN_FRAME_ASPECT_MAX")) == FRAME_ASPECT_MAX

    def test_the_spa_names_the_themes_the_workflow_accepts(self):
        import ast

        from tools.workflow_validation import BURN_THEMES

        assert tuple(ast.literal_eval(self._js("BURN_THEMES"))) == BURN_THEMES

    def test_every_size_the_spa_can_order_is_inside_the_below_font_band(self):
        # font_ratio = font_base(frame) / frame height * the handle's scale
        # (js/burn_below.js), and the guard refuses one outside its band after
        # the wait. font_base grows with the aspect, so the bounds are the ends.
        from tools.burn_below import (
            BELOW_FONT_RATIO_MAX,
            BELOW_FONT_RATIO_MIN,
            FRAME_ASPECT_MAX,
            FRAME_ASPECT_MIN,
            font_base,
        )
        from tools.burn_geometry import BELOW_SCALE_MAX, BELOW_SCALE_MIN

        smallest = font_base(FRAME_ASPECT_MIN, 1) * BELOW_SCALE_MIN
        largest = font_base(FRAME_ASPECT_MAX, 1) * BELOW_SCALE_MAX
        assert smallest > BELOW_FONT_RATIO_MIN
        assert largest < BELOW_FONT_RATIO_MAX

    def test_the_subtitle_size_band_is_the_same_number_in_the_spa(self):
        # The SPA clamps the measured size into this band before dispatching and
        # refuses to list a run outside it. A band only one side knows either
        # fails the run in Validate inputs, or drops a rendered video from the
        # list for a size the SPA itself asked for.
        from tools import workflow_validation as wv

        assert int(self._js("BURN_SCALE_PCT_MIN")) == wv.SUBS_SCALE_MIN
        assert int(self._js("BURN_SCALE_PCT_MAX")) == wv.SUBS_SCALE_MAX

    def test_the_spa_reads_back_exactly_the_talks_and_slugs_the_workflow_accepts(self):
        # The run name's second field is talk_id/video_slug, and it is what scopes
        # a listed video to the one on screen. The SPA's pattern for it is the two
        # workflow guards written as one, so a talk the workflow renders and the
        # SPA cannot place would simply be missing from the list.
        from tools.talk_slug import SLUG_MAX_LEN
        from tools.workflow_validation import TALK_ID_RE, VIDEO_SLUG_RE

        place = self._js_regex("BURN_RUN_PLACE_RE")
        for talk, slug in [
            ("1993-09-19_Ganesha-Puja", "Talk"),
            ("2000-07-23_Guru-Puja-Shraddha", "Talk_2.part-1"),
            ("1979-09-27_" + "x" * SLUG_MAX_LEN, "_" + "y" * (SLUG_MAX_LEN - 1)),
        ]:
            assert TALK_ID_RE.fullmatch(talk) and VIDEO_SLUG_RE.fullmatch(slug)
            found = place.fullmatch(f"{talk}/{slug}")
            assert found, f"the SPA cannot place {talk}/{slug}"
            assert found.group(1) == talk and found.group(2) == slug
        for talk, slug in [
            ("1993-9-19_Ganesha", "Talk"),  # an unpadded date
            ("1993-09-19_" + "x" * (SLUG_MAX_LEN + 1), "Talk"),  # one character past the talk id
            ("1993-09-19_Ganesha", "-rf"),  # an option-shaped slug
            ("1993-09-19_Ganesha", "."),  # a dot-only slug
            ("1993-09-19_Ganesha", "y" * (SLUG_MAX_LEN + 1)),  # one character past the slug
            # Digits only a Unicode-aware \d calls digits. The browser's \d is
            # ASCII, so the SPA cannot place these; the workflow must not let one
            # render either, or the video renders and is never listed. Without a
            # sample here the whole dimension went untried, and the test read
            # these patterns under Python's rule rather than the browser's.
            (ARABIC_INDIC_1993 + "-09-19_Ganesha", "Talk"),
            ("1993-" + ARABIC_INDIC_1993[:2] + "-19_Ganesha", "Talk"),
        ]:
            assert not (TALK_ID_RE.fullmatch(talk) and VIDEO_SLUG_RE.fullmatch(slug))
            assert not place.fullmatch(f"{talk}/{slug}"), f"{talk}/{slug} must not place"


class TestDownload:
    def test_downloads_through_the_resolver_as_ci(self):
        # Masking, the Vimeo player form and referer, the mp4 container and the
        # Drive mirrors of a YouTube video all live in tools/video_media.py
        # (tests/test_video_media.py); --ci keeps YouTube itself out of reach.
        run = _commands(_step("Download video")["run"])
        assert "tools.video_media download" in run
        assert "--ci" in run
        assert "--purpose burn" in run
        assert "--root content" in run
        assert "--out /tmp/burn/source.mp4" in run

    def test_never_calls_yt_dlp_or_decodes_a_ref_itself(self):
        run = _commands(_step("Download video")["run"])
        assert "yt-dlp" not in run
        assert "vimeo_codec" not in run

    def test_the_whole_video_is_downloaded_even_for_a_clip(self):
        # The fragment is cut by the render's input-side seek, not by the download.
        step = _step("Download video")
        assert "CLIP" not in (step.get("env") or {})
        assert "clip" not in _commands(step["run"]).lower()

    def test_download_failure_is_loud(self):
        # A silent empty file would produce a video with no audio track.
        run = _step("Download video")["run"]
        assert "set -euo pipefail" in run
        assert "test -s" in run
        assert "::error::" in run


class TestBurn:
    def test_passes_the_browser_measured_ratios(self):
        run = _step("Start render")["run"]
        assert "tools.burn_subtitles" in run
        for flag in ("--font-ratio", "--padtop-ratio", "--padbot-ratio"):
            assert flag in run, flag

    def test_passes_the_layout_with_its_frame_and_theme(self):
        step = _step("Start render")
        for env, name in (("LAYOUT", "layout"), ("FRAME", "frame"), ("THEME", "theme")):
            assert step["env"][env] == "${{ inputs." + name + " }}"
        run = _commands(step["run"])
        # The equals form for the two that may be empty: argparse reads a bare
        # empty word after a flag as a missing value on some Pythons.
        for flag in ('--layout "$LAYOUT"', '--frame="$FRAME"', '--theme="$THEME"'):
            assert flag in run, flag

    def test_burns_the_validated_ukrainian_srt(self):
        assert "final/uk.srt" in _step("Start render")["run"]

    def test_the_render_writes_a_progress_file_for_the_gates(self):
        # Without this the gate steps have nothing to poll and every one of them
        # would stall out — the whole progress mechanism hangs off this flag.
        assert "--progress-file" in _step("Start render")["run"]

    def test_the_comment_counts_the_burn_log_lines_correctly(self):
        """The comment tells whoever is debugging a font failure what to look for.

        It used to promise two "[burn] ffmpeg ..." lines — a pre-flight and the
        encode — but the pre-flight runs under capture_output and echoes
        nothing, so only one is ever written. Pinning both halves keeps a reader
        from hunting for a line that does not exist.
        """
        with open("tools/burn_subtitles.py", encoding="utf-8") as f:
            source = f.read()
        assert source.count('print("[burn] ') == 1, "only the encode may echo its command"
        comment = _step("Start render")["run"]
        assert 'Exactly ONE "[burn] ffmpeg ..." line' in comment

    def test_the_render_receives_the_clip_in_the_equals_form(self):
        step = _step("Start render")
        assert step["env"]["CLIP"] == "${{ inputs.clip }}"
        assert '--clip="$CLIP"' in _commands(step["run"])

    def test_probes_the_source_duration_before_launching(self):
        # out_time_us only becomes a percentage against a known duration.
        run = _step("Start render")["run"]
        assert "ffprobe" in run
        assert "format=duration" in run

    def test_the_launcher_always_records_an_exit_code(self):
        # The gates' unambiguous "the render is over" signal. If the wrapper
        # could skip it (a `set -e` inside, say), a failed render would leave
        # every remaining gate waiting for a stall timeout instead of failing.
        run = _step("Start render")["run"]
        assert "> /tmp/burn/exit_code" in run

    def test_every_gate_polls_the_same_four_files(self):
        for name in [f"Render {p}%" for p in range(10, 100, 10)] + ["Finish render"]:
            run = _step(name)["run"]
            assert "tools.render_gate" in run, name
            for flag in ("--progress-file", "--duration-file", "--exit-file", "--log-file"):
                assert flag in run, f"{name} {flag}"

    def test_the_gates_ask_for_ascending_thresholds(self):
        percents = []
        for name in [f"Render {p}%" for p in range(10, 100, 10)]:
            run = _step(name)["run"]
            percents.append(int(re.search(r"--percent (\d+)", run).group(1)))
        assert percents == sorted(percents) == list(range(10, 100, 10))

    def test_the_gate_threshold_matches_its_step_name(self):
        # A gate named 90% that waits for 20% would light the SPA's bar up in
        # the wrong order — and nothing else in the system would notice.
        for percent in range(10, 100, 10):
            run = _step(f"Render {percent}%")["run"]
            assert f"--percent {percent} " in run + " ", percent

    def test_the_final_step_waits_for_the_process_not_the_encoder(self):
        # progress=end arrives before +faststart has rewritten the moov atom.
        assert "--await-exit" in _step("Finish render")["run"]

    def test_the_final_step_surfaces_the_detached_log(self):
        # The render's output went to a file, so nothing reaches the job log
        # unless this step prints it.
        assert "cat /tmp/burn/render.log" in _step("Finish render")["run"]


class TestRenderDuration:
    """What the gates measure against: the source, or the span a clip renders.

    Executed, not grepped, with ffprobe stubbed: the arithmetic that decides
    whether Finish render calls a clip truncated deserves more than a string check.
    """

    def _script(self, root):
        run = _step("Start render")["run"]
        return "set -euo pipefail\n" + run[run.index("ffprobe -v error") : run.index("nohup bash -c")].replace(
            "/tmp/burn", root
        )

    def _run(self, tmp_path, clip, probed="10.000000"):
        root = tmp_path / "burn"
        root.mkdir()
        bindir = tmp_path / "bin"
        bindir.mkdir()
        ffprobe = bindir / "ffprobe"
        ffprobe.write_text(f"#!/bin/sh\necho {probed}\n", encoding="utf-8")
        ffprobe.chmod(0o755)
        python = bindir / "python"
        python.write_text(f'#!/bin/sh\nexec "{sys.executable}" "$@"\n', encoding="utf-8")
        python.chmod(0o755)
        env = dict(os.environ, PATH=f"{bindir}{os.pathsep}{os.environ['PATH']}", CLIP=clip)
        done = subprocess.run(
            ["bash", "-c", self._script(str(root))], env=env, cwd=REPO_ROOT, capture_output=True, text=True
        )
        return done, root / "duration_s.txt"

    @pytest.mark.integration
    def test_without_a_clip_the_gates_measure_the_source_exactly_as_before(self, tmp_path):
        done, duration = self._run(tmp_path, clip="")
        assert done.returncode == 0, done.stderr
        assert duration.read_text(encoding="utf-8") == "10.000000\n"

    @pytest.mark.integration
    def test_a_clip_is_measured_by_the_span_it_renders(self, tmp_path):
        # END past the end of the file: the gates must expect the 8 s that
        # ffmpeg will actually encode before EOF, not 18 s and not 10 s.
        done, duration = self._run(tmp_path, clip="2000-20000")
        assert done.returncode == 0, done.stderr
        assert float(duration.read_text(encoding="utf-8")) == 8.0

    @pytest.mark.integration
    def test_an_unrenderable_clip_fails_the_step_before_the_render_starts(self, tmp_path):
        run = _step("Start render")["run"]
        assert run.index("tools.burn_clip") < run.index("nohup bash -c")
        done, _ = self._run(tmp_path, clip="12000-15000")
        assert done.returncode != 0
        assert "::error::" in done.stderr


class TestRenderLauncherInjection:
    """The detached body is single-quoted; the shell must splice nothing into it."""

    def _launcher(self, run, root):
        start = run.index("nohup bash -c")
        marker = "< /dev/null &"
        end = run.index(marker) + len(marker)
        return run[start:end].replace("/tmp/burn", root)

    @pytest.mark.integration
    def test_a_crafted_talk_id_cannot_execute_a_command(self, tmp_path):
        root = tmp_path / "burn"
        (root / "out").mkdir(parents=True)
        pwned = tmp_path / "pwned"
        # A stub `python` keeps the check about quoting, not about ffmpeg, and
        # its exit code proves the wrapper records one.
        bindir = tmp_path / "bin"
        bindir.mkdir()
        stub = bindir / "python"
        stub.write_text("#!/bin/sh\nexit 7\n", encoding="utf-8")
        stub.chmod(0o755)

        script = "set -euo pipefail\n" + self._launcher(_step("Start render")["run"], str(root)) + "\nwait\n"
        env = dict(
            os.environ,
            PATH=f"{bindir}{os.pathsep}{os.environ['PATH']}",
            TALK_ID=f'x"; touch {pwned}; #',
            VIDEO_SLUG=f"v'; touch {pwned}; #",
            CLIP=f'1"; touch {pwned}; #',
            LAYOUT=f'below"; touch {pwned}; #',
            FRAME=f"16:9'; touch {pwned}; #",
            THEME=f'dark"; touch {pwned}; #',
            FONT_RATIO="0.0711",
            PADTOP_RATIO="0.0741",
            PADBOT_RATIO="0.0333",
        )
        done = subprocess.run(["bash", "-c", script], env=env, capture_output=True, text=True)
        assert done.returncode == 0, done.stderr
        assert not pwned.exists(), "a crafted talk_id executed a command inside the detached body"
        assert (root / "exit_code").read_text().strip() == "7"


class TestArtifact:
    def _upload(self):
        return _step("Upload result")

    def test_retains_for_seven_days(self):
        assert self._upload()["with"]["retention-days"] == 7

    def test_stores_uncompressed_for_client_side_extraction(self):
        # compression-level 0 lets the SPA slice the MP4 straight out of the ZIP.
        assert self._upload()["with"]["compression-level"] == 0

    def test_artifact_name_uses_double_underscore_delimiter(self):
        # talk_id contains hyphens, so '-' cannot delimit.
        assert "__" in self._upload()["with"]["name"]

    def test_output_and_artifact_names_do_not_vary_with_the_clip(self):
        # The SPA names the file it saves; the workflow's names stay fixed.
        assert self._upload()["with"]["name"] == "burned__${{ inputs.talk_id }}__${{ inputs.video_slug }}"
        assert '--output "/tmp/burn/out/${TALK_ID}__${VIDEO_SLUG}__uk.mp4"' in _step("Start render")["run"]

    def test_an_empty_artifact_fails_the_job(self):
        # The MP4 IS the deliverable: the default 'warn' would report success
        # and hand the SPA a zero-entry ZIP.
        assert self._upload()["with"]["if-no-files-found"] == "error"


class TestPinnedActions:
    def test_uses_the_versions_the_rest_of_the_repo_pins(self):
        raw = _raw()
        for action in (
            "actions/checkout@v7",
            "actions/setup-python@v7",
            "actions/cache@v6",
            "actions/upload-artifact@v7",
        ):
            assert action in raw, action


class TestVimeoImpersonation:
    """Newer Vimeo videos block yt-dlp on its TLS fingerprint.

    Measured 2026-07-31 on two real talks: the 2014-era video downloads
    with a plain yt-dlp, while the 2025-era one answers 401 — and a real
    browser plays the very same URL and hash, which is what rules out a stale
    hash or a privacy setting. yt-dlp names the cause itself: "This request
    has been blocked due to its TLS fingerprint. Install a required
    impersonation dependency."

    That dependency is the `curl-cffi` extra, and it has to be on the
    requirement, not merely installed alongside: `pip install yt-dlp` resolves
    the already-satisfied bare package and installs no extra.
    """

    def test_requirements_pin_the_impersonation_extra(self):
        text = (REPO_ROOT / "requirements.txt").read_text(encoding="utf-8")
        line = next(ln for ln in text.splitlines() if ln.startswith("yt-dlp"))
        assert "curl-cffi" in line, "yt-dlp must carry the curl-cffi extra or newer Vimeo videos 401: " + line

    def test_every_workflow_installing_yt_dlp_gets_the_extra(self):
        """A second install site without the extra would undo the first."""
        offenders = []
        for path in sorted((REPO_ROOT / ".github" / "workflows").glob("*.yml")):
            for n, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
                if line.lstrip().startswith("#"):
                    continue  # prose about the install is not an install
                if "pip install" not in line or "yt-dlp" not in line:
                    continue
                if "curl-cffi" not in line:
                    offenders.append(f"{path.name}:{n}: {line.strip()}")
        assert not offenders, "install yt-dlp with its extra:\n" + "\n".join(offenders)
