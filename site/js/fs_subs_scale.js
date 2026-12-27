// Dragging the fullscreen band's top edge. The geometry is passed in, never
// copied here: the band and font limits are the burn's (js/burn_geometry.js).
(function (root) {
  'use strict';

  function clamp(min, value, max) {
    return Math.max(min, Math.min(max, value));
  }

  function baseFontPx(videoW, g) {
    return videoW * g.fontWidthRatio;
  }

  // Outside this band the CSS clamp holds the font still, so a scale stored
  // there would be pointer travel that moves nothing.
  function fsScaleBand(videoW, videoH, g, scaleMin, scaleMax) {
    var base = baseFontPx(videoW, g);
    var max = clamp(scaleMin, (g.fontRatioMax * videoH) / base, scaleMax);
    var min = clamp(scaleMin, (g.fontRatioMin * videoH) / base, max);
    return { min: min, max: max };
  }

  function fsBandLines(bandH, fontPx, videoH, g) {
    var pads = ((g.padTopPx + g.padBotPx) / g.refHeight) * videoH;
    var lines = Math.round((bandH - pads) / (fontPx * g.lineAdvance));
    return lines >= 1 && isFinite(lines) ? lines : 1;
  }

  // drag: {startScale, dyUp, lines, videoW, videoH, geometry, scaleMin, scaleMax}
  // `lines` is held from the drag's start: a rewrap mid-drag would otherwise
  // change the slope under the hand.
  function fsScaleForDrag(drag) {
    var g = drag.geometry;
    var band = fsScaleBand(drag.videoW, drag.videoH, g, drag.scaleMin, drag.scaleMax);
    var start = clamp(band.min, isFinite(drag.startScale) ? drag.startScale : 1, band.max);
    var lines = drag.lines >= 1 ? drag.lines : 1;
    var dyUp = isFinite(drag.dyUp) ? drag.dyUp : 0;
    var fontDelta = dyUp / (lines * g.lineAdvance);
    return clamp(band.min, start + fontDelta / baseFontPx(drag.videoW, g), band.max);
  }

  // The size line stands where the talk's tallest block would reach at the
  // current font: never under the band already on screen, never over the
  // picture. A count it cannot use leaves it at the band.
  // b: {lines, fontPx, padTop, padBottom, bandH, videoH}
  function fsMaxBandPx(b, g) {
    var band = isFinite(b.bandH) ? b.bandH : 0;
    var block = isFinite(b.lines) && b.lines >= 1
      ? b.padTop + b.lines * g.lineAdvance * b.fontPx + b.padBottom
      : band;
    return Math.min(Math.max(block, band), isFinite(b.videoH) ? b.videoH : Infinity);
  }

  var api = {
    fsScaleBand: fsScaleBand,
    fsBandLines: fsBandLines,
    fsScaleForDrag: fsScaleForDrag,
    fsMaxBandPx: fsMaxBandPx,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else Object.keys(api).forEach(function (name) { root[name] = api[name]; });
})(typeof window !== 'undefined' ? window : this);
