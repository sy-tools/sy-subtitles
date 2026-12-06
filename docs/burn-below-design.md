# Burned video with the subtitles below the picture

Status: approved approach (owner, 2026-12-01); built in three PRs, #2057, #2058 and the frame preview.

## Intent

Fullscreen has two layouts: subtitles over the picture (F, the one the burn
reproduces) and subtitles in a band **below** the picture (Shift+F, #2047). The
second exists so the text never covers Shri Mataji's face and so a wide screen
is used. Until now it could only be watched in the SPA. This adds a render of
it: a downloadable video whose frame looks like that fullscreen — picture on
top, a band of text under it across the whole frame.

## Goals

- A checkbox in the download menu, under the "create video" item and above the
  list of created videos, switches a render (full video or fragment) to the
  below layout.
- By default the frame has **this screen's** aspect ratio, and the result looks
  as fullscreen-below looks here: same picture share, same text size, same line
  breaks, same band height.
- Another aspect ratio can be chosen from a short list of common screens. The
  choice is made in a small **frame preview**: the real player with the real
  band, boxed to the chosen ratio over the dimmed page. Everything stays
  interactive — seeking, playing, dragging the subtitle size — and what is set
  there is what the render uses.
- The render keeps the interface theme of the moment it was ordered: light or
  dark.

## Non-goals

- The overlay burn (subtitles over the picture) does not change, in look or in
  wire format.
- No free-form aspect ratio (owner: a short list for common screens).
- No new look for the below layout itself. One measurable exception is listed
  under "What changes on screen".
- Portrait frames are not redesigned: the render repeats the screen, where the
  video is centred in its area and the band sits at the bottom.

## Anti-goals

- A second copy of the layout. The frame preview must not be a separate
  mini-player with its own band code, and the burner must not carry numbers the
  page also carries. One algorithm, one set of numbers, twins pinned by a
  shared fixture.
- A second copy of the palette. Colours come from `tokens.css`.
- Stretching the picture. The source picture is never upscaled.

## Approaches

**Frame preview**

- A. *The same fullscreen, in a frame* (picked). Fullscreen is already a CSS
  class (`fs-mode` on `#view-preview`) with a CSS-only fallback, and the below
  layout is laid out from the player container, not the screen (`100cqw` /
  `100cqh`, `layoutBelowBand` reads the container). The preview is that same
  mode with the container boxed to the chosen ratio. Cannot show anything the
  real fullscreen would not, because it is it. Cost: the few places that read
  the window instead of the container, and Escape / idle-cursor behaviour.
- B. A separate mini-player in a floating panel: a second iframe, a second
  subtitle sync, a second band. Rejected — two layouts drift.
- C. A static mock without video. Rejected — the owner asked for seeking.

**Render**

- A. *Extend the frame with ffmpeg `pad`, draw the band with the existing ASS
  machinery* (picked). The picture keeps its resolution; the pad colour is the
  band colour; wrapping, font pinning and the font probe are reused.
- B. Scale everything to a fixed frame (1920×1080). Sharper text on 480p
  sources, but upscales the picture, grows files and encode time against the
  90-minute job limit. Rejected.

The owner picked A/A.

## The layout, as one algorithm

Everything is a fraction of the **frame** (on screen: the player container;
in a render: the output frame). With frame width `W`, height `H`, geometry `g`
(`site/js/burn_geometry.js`) and a scale `s`:

```
base     = min(long, short * g.belowFontAspectMax) * g.fontWidthRatio   # long/short = max/min(W, H); 16/9
font(L)  = base * clamp(s, g.belowScaleMin, scaleMax(L))
scaleMax(L) = clamp(g.belowScaleMin,
                    H * g.belowMaxShare / bandPerFontPx(L) / base,
                    g.belowScaleMax)
bandPerFontPx(L) = L * g.lineAdvance + g.belowPadTopEm + g.belowPadBottomEm
textWidth = W * (1 - 2 * g.sideInsetRatio)          # wrap limit: * g.wrapSafety

1. font  = font(g.belowDefaultLines)
2. L     = most lines any cue of the talk takes at `font` within textWidth
3. if font(L) < font: font = font(L); recount L     # smaller never wraps more
band height = L * g.lineAdvance * font + font * (padTopEm + padBottomEm)
```

This is what `layoutBelowBand` in `site/index.html` does today. It moves into
`site/js/fs_below_layout.js` as one pure function taking a "count lines at
this font" callback, and gets a Python twin. The constants now local to
`fs_below_layout.js` (`BELOW_MAX_SHARE`, `BELOW_SCALE_MIN/MAX`,
`BELOW_DEFAULT_LINES`, the two pads) move into the `BURN_GEOMETRY` object, the
one copy both languages read.

**The font's base (owner, after trying the preview).** Up to 16:9 the base
is 4% of the width, so a line holds the same ~42 characters on 4:3 as on
16:9. Past 16:9 it is the base of a 16:9 frame as tall: the letters keep
their height and the extra width holds a longer line (~52 characters on
20:9, ~55 on 21:9) — the band is there to use a wide screen. Following the
height everywhere was rejected: 9:16 would hold ~13 characters a line. 100%
on 16:9 is exactly what it was.

**An upright frame (owner, 2026-12-06).** An upright frame is read turned on
its side: the long side is the width, the short side the height. A phone held
upright then gets the font it has on its side (390×844: 27.7 px, not 15.6 px),
so the viewer no longer drags the size up for every talk; a 9:16 render holds
~24 characters a line. This is not the "follow the height" rule above (~13
characters on 9:16). One stored scale serves both orientations.

`L` is counted over the **whole talk** even for a fragment, as on screen (my
call: a fragment then looks like the same moment of the full video, and the
frame preview needs no notion of the fragment).

## PR 1 — the renderer and the workflow

`tools/burn_subtitles.py` gains a second layout. New CLI arguments
`--layout over|below` (default `over`), `--frame W:H`, `--theme light|dark`;
`--help` stays the reference.

In `below`:

- `--font-ratio` is the requested font size as a fraction of the frame
  **height**, before the band-share cap (`base / H * s`). The
  burner runs the algorithm above with its own line counter (`wrap_text` and
  the PT Serif measurer) and so applies the same cap the screen does.
  `--padtop-ratio` / `--padbot-ratio` are accepted and ignored.
- Frame size. The layout is resolution-free, so it is solved in fractions
  first (band share `b = band height / H`). The picture is then placed 1:1:
  if the video is wider than the area above the band (`aspect / (1 - b)`),
  `W = video width`; otherwise the area height equals the video height. `W`,
  `H` are rounded up to even numbers; the picture is centred in the area
  above the band, as the player centres it.
- A frame whose long side would exceed 1920 px is scaled down to fit, picture
  included (my call: a 1080p source in a 16:9 frame would otherwise become
  2558×1438, and a 4K one would not finish inside the job limit; downscaling
  is not the stretching the anti-goal forbids).
- ffmpeg filter chain: `[scale=…,]pad=W:H:x:y:color=<bg>,ass=…`. The ASS
  document has `PlayRes = W×H`, one top-centred text event per cue at the
  band's top pad, in the theme's text colour, with **no** outline, shadow or
  gradient — the band is a flat surface.
- Colours come from `site/css/tokens.css` (a small stdlib reader, as
  `tools/burn_geometry.py` reads the geometry): light = `--bg3` surface and
  `--fg` text from `:root`; dark = `--player-letterbox` and `--fg` from
  `[data-theme="dark"]`. The margins beside the picture take the band's
  colour, so frame and band read as one plane.
- The clip path, the backslash refusal, the font probe and the progress file
  work unchanged.

`burn-subtitles.yml`: three new optional inputs, `layout` (default `over`),
`frame`, `theme`. The comment about the ten-input limit goes: GitHub raised it
to 25 on 2025-12-04. "Validate inputs" checks them through
`tools.workflow_validation` (layout and theme are enums; frame is `W:H` of
1–5 digit integers with `0.4 <= W/H <= 3`; `below` requires frame and theme)
and applies the font-ratio bounds of the chosen layout (`below`: 0.005–0.3,
the cap does the real limiting). Step names do not change — the SPA's progress
model keys off them.

Run name: a below render appends one field before the request id,

```
{label} · {talk}/{video} · {actor} · {scale}% · {clip|full} · below-{frame}-{theme} · {request_id}
```

An overlay render keeps today's five fields, so every name already in the
runs list still parses, and the request id stays last.

Verification for this PR: unit tests for the layout twin, frame sizing, the
ASS document and the ffmpeg command; and a local end-to-end render of a
synthetic clip (ffmpeg `testsrc`) for 16:9, 4:3-in-16:9 and 9:16, both themes,
with frames extracted and looked at.

## PR 2 — the checkbox

- Download menu: a row under the "create video" item, above the history list:
  a checkbox "Subtitles below the video" and, beside it, the frame's ratio
  ("this screen · 16:10"). The state is per device (`localStorage`).
- "This screen" is the box fullscreen really fills, which `screen.width ×
  screen.height` is not everywhere: a notched laptop reports the panel, and
  fullscreen uses the area under the notch (about 3% less height); a phone
  without the Fullscreen API fills the viewport. So the box is **recorded**:
  each time fullscreen-below settles, the player container's size is stored
  per device, and "this screen" is that record. Before the first record it
  falls back to `screen.width × screen.height` (my call, after the builder
  check). A ratio within 1% of a listed one is shown by its name, otherwise
  as `N.NN:1`.
- With the box ticked, "create the full video" and "create a fragment"
  dispatch `layout=below`, `frame`, `theme` (the resolved interface theme) and
  a `font_ratio` computed from the device's below scale
  (`sy.fs_below_scale`). Unticked, the dispatch is byte-for-byte today's — the
  new inputs are not sent, so an older workflow ref still accepts it.
- `parseBurnRunTitle` reads the optional sixth field; a history row for a
  below render says so and names the ratio.
- The new row is a new component: it lands in `site/styleguide.html` in the
  same change.

**What changes on screen.** The band's text column narrows by
`1 - wrapSafety` (2% of the column, ~0.9% of the frame per side): the band
adopts the burner's wrap limit, exactly as the overlay layout already does
(`--fs-side-pad-ratio`). Without it the screen would wrap at 86% of the width
and the render at 84.3%, and a cue could break differently in the two.

## PR 3 — the frame preview

- The ratio beside the checkbox becomes a button. It opens the frame preview:
  `#view-preview` in `fs-mode`, below layout, with a new attribute that boxes
  it to the chosen ratio, centred, as large as fits, over a scrim
  (`--overlay-bg`). No native fullscreen is requested.
- A toolbar outside the frame: the ratio chips — this screen (default), 16:9,
  16:10, 4:3, 20:9, 9:16 — plus Done and Cancel. Escape cancels.
- Inside the frame the player and the size line work as in fullscreen. The
  size dragged here is the **render's** setting: it starts from the device's
  below scale but is stored separately and never written back to it.
- Done stores the choice per device; the menu row shows it and the next
  render uses it. Cancel leaves the previous choice. What is stored (my
  calls, after the builder check):
  - the frame as a **name**, not a number: `screen` keeps following the
    recorded box (another monitor, a rotated phone), a listed ratio stays
    itself;
  - the size only if it was changed in the preview. Until then a render
    follows the device's below scale; once changed, the render has its own.
    Resetting the size line in the preview (its existing double-click) sets
    100%, as it does in fullscreen (owner, after trying it: a reset back to
    the device's own size read as 100% and was not). The toolbar shows the
    size in percent as drawn, live while the line is dragged; the menu row
    shows it beside the ratio, so a render that no longer follows fullscreen
    is never a surprise.
- The preview is a **modal that borrows the layout**, not fullscreen (my
  call, after the builder check). Everything that keys off `fs-mode` to mean
  "the viewer is watching" stays off in it: F, Shift+F and a double-click do
  not toggle it, the mark key records nothing, the cursor is never hidden,
  the touch exit button is not shown, and a foreign `fullscreenchange` (the
  player's own fullscreen button) does not close it. Done, Cancel and Escape
  leave it; so does leaving the page, which keeps nothing.
- Everything that reads the window where it means the frame is moved to the
  container (`layoutBelowBandIfStale` keys on `window.innerWidth/innerHeight`
  today).
- The chips and the framed mode are new components: styleguide entries in the
  same change.

Verification for PRs 2–3: `node --test`, the fast pytest lane, `pytest -m
smoke`, a browser E2E for the menu row and the frame preview, and the local
stand opened in both themes at more than one window size, with screenshots,
before the PR is offered for review.

## Constraints

- Test-first, as the repo requires; SPA logic in `site/js/*.js` modules that
  `node --test` loads.
- Tokens only, both themes, styleguide in the same change.
- Workflow hygiene of the existing file: inputs reach shell through `env:`,
  validation before anything is fetched, no new named steps.
- PRs are opened green and are not merged without the owner's word.

## Left to the builder

- Function and file names, the exact shape of the shared fixture, the precise
  CSS of the row, the chips and the frame.
- Whether the theme reader parses `tokens.css` by block or by a small table of
  token names; it must fail loudly when a token moves.
- Wording of the Ukrainian and English strings.
