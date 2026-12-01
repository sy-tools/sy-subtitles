// Fullscreen "subtitles below": the band under the video, sized from the
// screen. Never burned, so only the font's width ratio, the side inset and the
// line advance are borrowed from js/burn_geometry.js — the first so a 16:9
// screen opens at the size the overlay layout draws.
(function (root) {
  'use strict';

  var BELOW_MAX_SHARE = 0.45;
  var BELOW_SCALE_MIN = 0.5;
  var BELOW_SCALE_MAX = 4;
  var BELOW_DEFAULT_LINES = 2;
  var BELOW_PAD_TOP_EM = 0.35;
  var BELOW_PAD_BOTTOM_EM = 0.5;

  function clamp(min, value, max) {
    return Math.max(min, Math.min(max, value));
  }

  function belowFontPx(containerW, scale, g) {
    return containerW * g.fontWidthRatio * scale;
  }

  function belowPads(fontPx, containerW, g) {
    return {
      top: fontPx * BELOW_PAD_TOP_EM,
      bottom: fontPx * BELOW_PAD_BOTTOM_EM,
      side: containerW * g.sideInsetRatio,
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

  function belowScaleBand(containerW, containerH, lines, g, scaleMin, scaleMax) {
    var perPxOfFont = belowBandHeight(lines, 1, g);
    var maxFont = (containerH * BELOW_MAX_SHARE) / perPxOfFont;
    var max = clamp(scaleMin, maxFont / belowFontPx(containerW, 1, g), scaleMax);
    return { min: scaleMin, max: max };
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
    return clamp(band.min, start + fontDelta / belowFontPx(drag.containerW, 1, g), band.max);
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
    belowScaleBand: belowScaleBand,
    belowBandProps: belowBandProps,
    belowScaleForDrag: belowScaleForDrag,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else Object.keys(api).forEach(function (name) { root[name] = api[name]; });
})(typeof window !== 'undefined' ? window : this);
