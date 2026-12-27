"""Burning the below layout: the ASS document, the filter chain and the CLI."""

import subprocess

import pytest

from tools import burn_subtitles
from tools.burn_below import FramePlan, plan_frame
from tools.burn_geometry import BELOW_PAD_TOP_EM, LINE_ADVANCE, SIDE_INSET_RATIO, WRAP_SAFETY
from tools.burn_subtitles import (
    ass_colour,
    below_prefilters,
    build_below_ass_document,
    build_ffmpeg_command,
    cue_line_counter,
    main,
)

LIBASS_SUCCESS_STDERR = (
    "[Parsed_ass_0 @ 0x7f8e1c] fontselect: (SY Subtitle Serif, 400, 0) -> "
    "SYSubtitleSerif-Regular, 0, SYSubtitleSerif-Regular\n"
)

PLAN = FramePlan(
    width=1138, height=640, band_height=159, font_px=45.52, lines=2, pic_w=640, pic_h=480, pic_x=248, pic_y=0
)


def ten_per_char(text):
    return len(text) * 10


def half_em_measurer(_font_file, font_px):
    """Every character half an em wide: linear in the font, as real text is."""
    return lambda text: len(text) * font_px * 0.5


def as_wrapped(cues, _text_width, _font_px):
    return cues


def cue(start, end, text, idx=1):
    return {"idx": idx, "start_ms": start, "end_ms": end, "text": text}


def _style(doc):
    return next(ln for ln in doc.splitlines() if ln.startswith("Style: Default,")).split(",")


def _dialogues(doc):
    return [ln for ln in doc.splitlines() if ln.startswith("Dialogue:")]


class TestAssColour:
    def test_ass_writes_blue_first_and_opaque_as_zero(self):
        assert ass_colour("#F0E8D6") == "&H00D6E8F0"

    @pytest.mark.parametrize("value", ["F0E8D6", "#FFF", "#GGGGGG", "", "#F0E8D6FF"])
    def test_refuses_anything_but_six_hex_digits(self, value):
        with pytest.raises(ValueError, match="colour"):
            ass_colour(value)


class TestBelowDocument:
    def _doc(self, cues=None, plan=PLAN, measure=ten_per_char):
        cues = cues if cues is not None else [cue(0, 2000, "Перше речення.")]
        return build_below_ass_document(cues, plan, measure, "#F0E8D6")

    def test_the_script_is_as_large_as_the_frame_not_the_picture(self):
        doc = self._doc()
        assert "PlayResX: 1138" in doc and "PlayResY: 640" in doc

    def test_a_cues_breaks_are_moved_as_the_page_moves_them(self):
        measure = burn_subtitles.text_measurer(burn_subtitles.DEFAULT_FONT_FILE, PLAN.font_px)
        text = "ваш розум сам є творінням цих елементів, розумієте."
        assert burn_subtitles.wrap_text(text, measure, burn_subtitles.wrap_width_for(PLAN.width)) == [
            "ваш розум сам є творінням цих елементів,",
            "розумієте.",
        ]
        doc = self._doc([cue(0, 2000, text)], measure=measure)
        assert _dialogues(doc)[0].endswith(",,ваш розум сам є творінням\\Nцих елементів, розумієте.")

    def test_the_line_is_held_to_the_bands_own_width_and_font(self, monkeypatch):
        seen = {}

        def record(cues, text_width, font_px):
            seen.update(text_width=text_width, font_px=font_px)
            return cues

        monkeypatch.setattr(burn_subtitles, "balance_cues", record)
        self._doc()
        assert seen["text_width"] == pytest.approx(burn_subtitles.wrap_width_for(PLAN.width) * WRAP_SAFETY)
        assert seen["font_px"] == PLAN.font_px

    def test_the_text_is_flat_ink_with_no_outline_or_shadow(self):
        style = self._style_fields()
        assert style[3] == "&H00D6E8F0"
        assert (style[15], style[16], style[17]) == ("1", "0", "0")

    def _style_fields(self):
        return _style(self._doc())

    def test_the_font_is_the_bands_in_ass_units(self):
        assert float(self._style_fields()[2]) == pytest.approx(round(45.52 * LINE_ADVANCE, 2))

    def test_the_text_hangs_from_the_bands_top_pad_centred(self):
        style = self._style_fields()
        assert style[18] == "8"
        assert int(style[21]) == (640 - 159) + round(BELOW_PAD_TOP_EM * 45.52)

    def test_the_sides_are_inset_by_the_frames_share(self):
        style = self._style_fields()
        assert style[19] == style[20] == str(round(SIDE_INSET_RATIO * 1138))

    def test_libass_is_told_not_to_rewrap(self):
        assert "WrapStyle: 2" in self._doc()

    def test_one_event_per_cue_and_nothing_drawn_behind_it(self):
        doc = self._doc([cue(0, 2000, "Перше."), cue(2080, 4000, "Друге.")])
        events = _dialogues(doc)
        assert len(events) == 2
        assert "Style: Band" not in doc
        assert all(",Default,," in ev for ev in events)
        assert "\\p1" not in doc and "\\blur" not in doc and "shad" not in doc

    def test_each_event_keeps_its_cues_own_times(self):
        events = _dialogues(self._doc([cue(1500, 3250, "Перше.")]))
        assert events[0].startswith("Dialogue: 0,0:00:01.50,0:00:03.25,")

    def test_a_cue_with_nothing_to_draw_makes_no_event(self):
        assert len(_dialogues(self._doc([cue(0, 1000, "   "), cue(1000, 2000, "Є.")]))) == 1

    def test_lines_break_at_the_frames_wrap_limit(self):
        # 1138 * (1 - 2 * 0.07) * 0.98 = 959.1: ninety-five characters a line.
        limit = 1138 * (1 - 2 * SIDE_INSET_RATIO) * WRAP_SAFETY
        words = ["слово"] * 30
        text = _dialogues(self._doc([cue(0, 2000, " ".join(words))]))[0].split(",,", 2)[-1].split(",", 1)[-1]
        lines = text.split("\\N")
        assert len(lines) > 1
        assert all(ten_per_char(line) <= limit for line in lines)
        assert ten_per_char(lines[0] + " слово") > limit

    def test_braces_are_escaped_as_in_the_overlay_burn(self):
        assert "a \\{b\\}" in self._doc([cue(0, 1000, "a {b}")])


class TestCueLineCounter:
    def test_is_the_most_lines_any_cue_takes(self, monkeypatch):
        monkeypatch.setattr(burn_subtitles, "text_measurer", half_em_measurer)
        count = cue_line_counter([cue(0, 1, "аб вг"), cue(1, 2, " ".join(["слово"] * 12))], "font.ttf")
        # 71 characters at 10 px each inside 300 * 0.98: three lines.
        assert count(20, 300) == 3

    def test_fewer_lines_at_a_smaller_font(self, monkeypatch):
        monkeypatch.setattr(burn_subtitles, "text_measurer", half_em_measurer)
        count = cue_line_counter([cue(0, 1, " ".join(["слово"] * 12))], "font.ttf")
        assert count(10, 300) < count(20, 300)

    def test_has_nothing_to_measure_without_a_drawn_cue(self, monkeypatch):
        monkeypatch.setattr(burn_subtitles, "text_measurer", half_em_measurer)
        assert cue_line_counter([cue(0, 1, "  ")], "font.ttf")(20, 300) is None

    def test_counts_a_cue_the_burn_would_refuse_instead_of_raising(self, monkeypatch):
        """A fragment judges only its own cues; the band is still the talk's."""
        monkeypatch.setattr(burn_subtitles, "text_measurer", half_em_measurer)
        count = cue_line_counter([cue(0, 1, "a\\Nb " + " ".join(["слово"] * 12))], "font.ttf")
        assert count(20, 300) == 3


class TestBelowPrefilters:
    def test_pads_the_picture_out_to_the_frame_in_the_surface_colour(self):
        assert below_prefilters(PLAN, (640, 480), "#F0E9D7") == ["pad=1138:640:248:0:color=0xF0E9D7"]

    def test_scales_first_when_the_frame_was_scaled_down(self):
        plan = plan_frame(1920, 1080, (16, 9), 1, lambda _f, _w: 2)
        assert below_prefilters(plan, (1920, 1080), "#000000") == [
            "scale=1440:810",
            "pad=1920:1080:240:0:color=0x000000",
        ]


class TestFfmpegCommand:
    def test_prefilters_run_before_the_subtitles_are_drawn(self):
        cmd = build_ffmpeg_command("in.mp4", "subs.ass", "out.mp4", "fonts", prefilters=["scale=2:2", "pad=4:4:0:0"])
        assert cmd[cmd.index("-vf") + 1] == "scale=2:2,pad=4:4:0:0,ass=subs.ass:fontsdir=fonts"

    def test_without_them_the_argv_is_the_overlay_burns(self):
        assert build_ffmpeg_command("in.mp4", "subs.ass", "out.mp4", "fonts", prefilters=None) == build_ffmpeg_command(
            "in.mp4", "subs.ass", "out.mp4", "fonts"
        )


LONG = " ".join(["слово"] * 60)
SRT = f"1\n00:00:00,000 --> 00:00:02,000\nПерше речення.\n\n2\n00:01:00,000 --> 00:01:02,000\n{LONG}\n\n"


class TestMain:
    def _run(self, tmp_path, monkeypatch, extra, video=(640, 480), srt=SRT):
        srt_path = tmp_path / "uk.srt"
        srt_path.write_text(srt, encoding="utf-8")
        ass_out, output = tmp_path / "subs.ass", tmp_path / "out.mp4"
        commands = []

        def fake_run(cmd, **_kwargs):
            commands.append(cmd)
            if "-frames:v" in cmd:
                return subprocess.CompletedProcess(cmd, 0, "", LIBASS_SUCCESS_STDERR)
            output.write_bytes(b"encoded")
            return subprocess.CompletedProcess(cmd, 0, "", "")

        monkeypatch.setattr(burn_subtitles, "text_measurer", half_em_measurer)
        monkeypatch.setattr(burn_subtitles, "balance_cues", as_wrapped)
        monkeypatch.setattr(burn_subtitles, "probe_dimensions", lambda _video: video)
        monkeypatch.setattr(burn_subtitles.subprocess, "run", fake_run)
        base = ["--srt", str(srt_path), "--video", "in.mp4", "--output", str(output), "--ass-out", str(ass_out)]
        main([*base, "--padtop-ratio", "0.0741", "--padbot-ratio", "0.0333", *extra])
        encode = next(cmd for cmd in commands if "-frames:v" not in cmd)
        return encode, ass_out.read_text(encoding="utf-8")

    def _below(self, tmp_path, monkeypatch, *extra, font_ratio="0.0711", **kwargs):
        args = ["--font-ratio", font_ratio, "--layout", "below", "--frame=16:9", "--theme", "dark", *extra]
        return self._run(tmp_path, monkeypatch, args, **kwargs)

    def test_the_frame_is_padded_in_the_themes_surface_and_the_text_is_its_ink(self, tmp_path, monkeypatch):
        encode, doc = self._below(tmp_path, monkeypatch)
        vf = encode[encode.index("-vf") + 1]
        assert vf.startswith("pad=") and ":color=0x000000,ass=" in vf
        assert _style(doc)[3] == "&H00D6E8F0"

    def test_light_paints_the_fullscreen_surface(self, tmp_path, monkeypatch):
        args = ["--font-ratio", "0.0711", "--layout", "below", "--frame=16:9", "--theme", "light"]
        encode, doc = self._run(tmp_path, monkeypatch, args)
        assert ":color=0xF0E9D7," in encode[encode.index("-vf") + 1]
        assert _style(doc)[3] == "&H00181E22"

    def test_a_small_picture_gets_the_frame_of_its_480_row_enlargement(self, tmp_path, monkeypatch):
        # One scale, straight from the source's size to the picture's place in
        # the frame; the frame, the band and the text are those of 640x480.
        small, small_doc = self._below(tmp_path, monkeypatch, video=(320, 240))
        full, full_doc = self._below(tmp_path, monkeypatch, video=(640, 480))
        small_vf, full_vf = (cmd[cmd.index("-vf") + 1] for cmd in (small, full))
        assert small_vf == "scale=640:480," + full_vf
        assert small_doc == full_doc

    def test_the_script_and_the_pad_agree_on_the_frame(self, tmp_path, monkeypatch):
        encode, doc = self._below(tmp_path, monkeypatch)
        pad = encode[encode.index("-vf") + 1].split(",")[0]
        width, height = pad[len("pad=") :].split(":")[:2]
        assert f"PlayResX: {width}" in doc and f"PlayResY: {height}" in doc
        assert int(width) / int(height) == pytest.approx(16 / 9, rel=0.01)

    def test_the_font_ratio_is_of_the_frames_height(self, tmp_path, monkeypatch):
        # 16:9 at the handle's 1x: 0.04 of the width is 0.0711 of the height.
        _, doc = self._below(tmp_path, monkeypatch, srt="1\n00:00:00,000 --> 00:00:02,000\nКоротке.\n\n")
        width = int(doc.split("PlayResX: ")[1].split("\n")[0])
        assert float(_style(doc)[2]) == pytest.approx(width * 0.04 * LINE_ADVANCE, rel=0.002)

    def test_no_cue_is_drawn_taller_than_the_band_was_planned_for(self, tmp_path, monkeypatch):
        # The band is sized from a line count taken at the plan's font; a text
        # wrapped at any other size would take more lines and run off the frame.
        _, doc = self._below(tmp_path, monkeypatch, font_ratio="0.12")
        style = _style(doc)
        font_size, margin_top = float(style[2]), int(style[21])
        height = int(doc.split("PlayResY: ")[1].split("\n")[0])
        tallest = max(ev.count("\\N") + 1 for ev in _dialogues(doc))
        assert tallest > 1, "the long cue must wrap, or this proves nothing"
        assert margin_top + tallest * font_size <= height

    def test_the_text_is_wrapped_at_the_size_it_is_drawn_at(self, tmp_path, monkeypatch):
        sizes = []

        def recording_measurer(font_file, font_px):
            sizes.append(font_px)
            return half_em_measurer(font_file, font_px)

        srt_path = tmp_path / "uk.srt"
        srt_path.write_text(SRT, encoding="utf-8")
        ass_out, output = tmp_path / "subs.ass", tmp_path / "out.mp4"

        def fake_run(cmd, **_kwargs):
            if "-frames:v" in cmd:
                return subprocess.CompletedProcess(cmd, 0, "", LIBASS_SUCCESS_STDERR)
            output.write_bytes(b"encoded")
            return subprocess.CompletedProcess(cmd, 0, "", "")

        monkeypatch.setattr(burn_subtitles, "text_measurer", recording_measurer)
        monkeypatch.setattr(burn_subtitles, "balance_cues", as_wrapped)
        monkeypatch.setattr(burn_subtitles, "probe_dimensions", lambda _video: (640, 480))
        monkeypatch.setattr(burn_subtitles.subprocess, "run", fake_run)
        main(
            ["--srt", str(srt_path), "--video", "in.mp4", "--output", str(output), "--ass-out", str(ass_out)]
            + ["--font-ratio", "0.0711", "--padtop-ratio", "0.0741", "--padbot-ratio", "0.0333"]
            + ["--layout", "below", "--frame=16:9", "--theme", "dark"]
        )
        drawn = float(_style(ass_out.read_text(encoding="utf-8"))[2]) / LINE_ADVANCE
        assert sizes[-1] == pytest.approx(drawn, abs=0.01), "the document's measurer is not at the plan's font"

    def test_a_fragments_band_is_as_tall_as_the_whole_talks(self, tmp_path, monkeypatch):
        _, whole = self._below(tmp_path, monkeypatch)
        _, clip = self._below(tmp_path, monkeypatch, "--clip=0-3000")
        assert _style(clip)[21] == _style(whole)[21]
        assert "PlayResY: " + whole.split("PlayResY: ")[1].split("\n")[0] in clip
        assert len(_dialogues(clip)) == 1 and len(_dialogues(whole)) == 2

    def test_a_backslash_outside_the_fragment_does_not_stop_it(self, tmp_path, monkeypatch):
        srt = SRT + "3\n00:02:00,000 --> 00:02:02,000\nбек\\слеш\n\n"
        _, doc = self._below(tmp_path, monkeypatch, "--clip=0-3000", srt=srt)
        assert len(_dialogues(doc)) == 1

    @pytest.mark.parametrize(
        ("extra", "word"),
        [
            (["--layout", "below", "--theme", "dark"], "frame"),
            (["--layout", "below", "--frame=16:9"], "theme"),
            (["--layout", "below", "--frame=16x9", "--theme", "dark"], "frame"),
            (["--layout", "below", "--frame=16:9", "--theme", "sepia"], "theme"),
        ],
    )
    def test_below_needs_a_frame_and_a_theme(self, tmp_path, monkeypatch, extra, word):
        with pytest.raises(SystemExit, match=word):
            self._run(tmp_path, monkeypatch, ["--font-ratio", "0.0711", *extra])

    def test_over_ignores_an_empty_frame_and_theme(self, tmp_path, monkeypatch):
        plain = self._run(tmp_path, monkeypatch, ["--font-ratio", "0.0711"])
        explicit = self._run(
            tmp_path, monkeypatch, ["--font-ratio", "0.0711", "--layout", "over", "--frame=", "--theme="]
        )
        assert plain == explicit
        assert "pad=" not in plain[0][plain[0].index("-vf") + 1]
        assert "Style: Band" in plain[1]
