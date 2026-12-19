// Fullscreen "subtitles below": the band under the video, sized from the
// screen. A render can burn the same band (tools/burn_below.py), so every
// number here is read from js/burn_geometry.js, the copy the burner reads too.
(function (root) {
  'use strict';

  var GEOMETRY = (typeof module !== 'undefined' && module.exports)
    ? require('./burn_geometry') : root.BURN_GEOMETRY;
  var BELOW_MAX_SHARE = GEOMETRY.belowMaxShare;
  var BELOW_SCALE_MIN = GEOMETRY.belowScaleMin;
  var BELOW_SCALE_MAX = GEOMETRY.belowScaleMax;
  var BELOW_DEFAULT_LINES = GEOMETRY.belowDefaultLines;
  var BELOW_PAD_TOP_EM = GEOMETRY.belowPadTopEm;
  var BELOW_PAD_BOTTOM_EM = GEOMETRY.belowPadBottomEm;

  function clamp(min, value, max) {
    return Math.max(min, Math.min(max, value));
  }

  // Read as if the frame were turned on its side: an upright phone's width is
  // its short side, and 4% of that is too small to read. tools/burn_below.py
  // font_base is the twin.
  function belowFontPx(containerW, containerH, scale, g) {
    var long = Math.max(containerW, containerH), short = Math.min(containerW, containerH);
    return Math.min(long, short * g.belowFontAspectMax) * g.fontWidthRatio * scale;
  }

  // The side pad is the burner's wrap limit — its insets, then its wrapSafety
  // headroom inside them — so a render of this band breaks each line where
  // the screen does. The overlay layout pads the same way (--fs-side-pad-ratio).
  function belowPads(fontPx, containerW, g) {
    return {
      top: fontPx * BELOW_PAD_TOP_EM,
      bottom: fontPx * BELOW_PAD_BOTTOM_EM,
      side: containerW * (1 - g.wrapSafety * (1 - 2 * g.sideInsetRatio)) / 2,
    };
  }

  function belowBandHeight(lines, fontPx, g) {
    return lines * g.lineAdvance * fontPx + fontPx * (BELOW_PAD_TOP_EM + BELOW_PAD_BOTTOM_EM);
  }

  // `heights` are the cues' text boxes laid out at `fontPx`, pads excluded.
  function belowLinesFromHeights(heights, fontPx, g) {
    if (!heights || !heights.length) return BELOW_DEFAULT_LINES;
    var line = fontPx * g.lineAdvance;
    var max = 1;
    for (var i = 0; i < heights.length; i++) {
      var n = Math.round(heights[i] / line);
      if (isFinite(n) && n > max) max = n;
    }
    return max;
  }

  // How far the browser's own line can stray from the sum of its measured
  // words: a word's width against its neighbouring space shifts with kerning,
  // and sizes round. Wider than anything seen, since too wide only lays out a
  // few more cues, while too narrow would miss the longest one.
  var WIDTH_SLACK = 0.02;
  var SPACE_SLACK_EM = 0.06;

  // CSS's greedy wrap over measured words: a word that does not fit starts the
  // next line, and one wider than the line still takes one of its own.
  function belowGreedyLines(widths, space, limit) {
    if (!widths.length) return 1;
    var lines = 1, used = widths[0];
    for (var i = 1; i < widths.length; i++) {
      if (used + space + widths[i] <= limit) used += space + widths[i];
      else { lines++; used = widths[i]; }
    }
    return lines;
  }

  // metrics: per cue {words: [width…], space}, measured once at `refPx`. Each
  // cue is wrapped twice, its words a little narrower and a little wider than
  // measured; the true count lies between, as greedy wrapping never needs
  // more lines for narrower words. `floor` is the most lines the talk surely
  // takes, `candidates` the cues that could take more — the only ones the
  // browser then has to lay out.
  function belowLineCandidates(metrics, fontPx, textW, refPx) {
    var k = fontPx / refPx, slackSpace = SPACE_SLACK_EM * refPx;
    var wrapped = function (cue, grow) {
      return belowGreedyLines(
        cue.words.map(function (w) { return w * k * (1 + grow * WIDTH_SLACK); }),
        Math.max(0, cue.space + grow * slackSpace) * k, textW);
    };
    var floor = 1, most = [];
    for (var i = 0; i < metrics.length; i++) {
      var cue = metrics[i];
      if (!cue.words.length) { most.push(Infinity); continue; }
      floor = Math.max(floor, wrapped(cue, -1));
      most.push(wrapped(cue, 1));
    }
    var candidates = [];
    for (var j = 0; j < most.length; j++) if (most[j] > floor) candidates.push(j);
    return { floor: floor, candidates: candidates };
  }

  function belowScaleBand(containerW, containerH, lines, g, scaleMin, scaleMax) {
    var perPxOfFont = belowBandHeight(lines, 1, g);
    var maxFont = (containerH * BELOW_MAX_SHARE) / perPxOfFont;
    var max = clamp(scaleMin, maxFont / belowFontPx(containerW, containerH, 1, g), scaleMax);
    return { min: scaleMin, max: max };
  }

  // The band for a frame: {font, lines}. `countLines(fontPx, textW)` is the
  // most lines any cue takes at that size, or null with no cue to measure.
  // tools/burn_below.py is this function's twin; tests/fixtures/
  // below_layout_cases.json holds both to the same answers.
  function belowLayout(containerW, containerH, scale, countLines, g) {
    var textW = containerW - 2 * belowPads(1, containerW, g).side;
    var fontFor = function (lines) {
      var band = belowScaleBand(containerW, containerH, lines, g, BELOW_SCALE_MIN, BELOW_SCALE_MAX);
      return belowFontPx(containerW, containerH, clamp(band.min, scale, band.max), g);
    };
    var font = fontFor(BELOW_DEFAULT_LINES);
    var counted = countLines(font, textW);
    var measurable = counted >= 1;
    var lines = measurable ? counted : BELOW_DEFAULT_LINES;
    // More lines than first assumed can push the band past its share: shrink
    // to fit, and count again — a smaller font never wraps into more lines.
    var capped = fontFor(lines);
    if (capped < font) {
      font = capped;
      if (measurable) lines = countLines(font, textW);
    }
    return { font: font, lines: lines };
  }

  // What layoutBelowBand writes on #view-preview for components.css.
  function belowBandProps(lines, fontPx, containerW, g) {
    var pads = belowPads(fontPx, containerW, g);
    return {
      '--fs-below-font': fontPx + 'px',
      '--fs-below-pad-top': pads.top + 'px',
      '--fs-below-pad-bottom': pads.bottom + 'px',
      '--fs-below-side': pads.side + 'px',
      '--fs-below-h': belowBandHeight(lines, fontPx, g) + 'px',
    };
  }

  // drag: {startScale, dyUp, lines, containerW, containerH, geometry, scaleMin, scaleMax}
  // `lines` is held from the drag's start, as in js/fs_subs_scale.js: a rewrap
  // mid-drag would otherwise change the slope under the hand.
  function belowScaleForDrag(drag) {
    var g = drag.geometry;
    var lines = drag.lines >= 1 ? drag.lines : 1;
    var band = belowScaleBand(drag.containerW, drag.containerH, lines, g, drag.scaleMin, drag.scaleMax);
    var start = clamp(band.min, isFinite(drag.startScale) ? drag.startScale : 1, band.max);
    var dyUp = isFinite(drag.dyUp) ? drag.dyUp : 0;
    var fontDelta = dyUp / belowBandHeight(lines, 1, g);
    return clamp(band.min, start + fontDelta / belowFontPx(drag.containerW, drag.containerH, 1, g), band.max);
  }

  var api = {
    BELOW_MAX_SHARE: BELOW_MAX_SHARE,
    BELOW_SCALE_MIN: BELOW_SCALE_MIN,
    BELOW_SCALE_MAX: BELOW_SCALE_MAX,
    BELOW_DEFAULT_LINES: BELOW_DEFAULT_LINES,
    BELOW_PAD_TOP_EM: BELOW_PAD_TOP_EM,
    BELOW_PAD_BOTTOM_EM: BELOW_PAD_BOTTOM_EM,
    belowFontPx: belowFontPx,
    belowPads: belowPads,
    belowBandHeight: belowBandHeight,
    belowLinesFromHeights: belowLinesFromHeights,
    belowGreedyLines: belowGreedyLines,
    belowLineCandidates: belowLineCandidates,
    belowScaleBand: belowScaleBand,
    belowLayout: belowLayout,
    belowBandProps: belowBandProps,
    belowScaleForDrag: belowScaleForDrag,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else Object.keys(api).forEach(function (name) { root[name] = api[name]; });
})(typeof window !== 'undefined' ? window : this);
