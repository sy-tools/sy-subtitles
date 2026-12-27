// How many lines the talk's longest cue takes, whatever layout draws it.
(function (root) {
  'use strict';

  // `heights` are the cues' text boxes laid out at `fontPx`, pads excluded.
  function linesFromHeights(heights, fontPx, g) {
    if (!heights || !heights.length) return g.belowDefaultLines;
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
  function greedyLines(widths, space, limit) {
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
  function lineCandidates(metrics, fontPx, textW, refPx) {
    var k = fontPx / refPx, slackSpace = SPACE_SLACK_EM * refPx;
    var wrapped = function (cue, grow) {
      return greedyLines(
        cue.words.map(function (w) { return w * k * (1 + grow * WIDTH_SLACK); }),
        Math.max(0, cue.space + grow * slackSpace) * k, textW);
    };
    var overWide = function (cue) {
      return cue.words.some(function (w) { return w * k * (1 + WIDTH_SLACK) > textW; });
    };
    var floor = 1, most = [];
    for (var i = 0; i < metrics.length; i++) {
      var cue = metrics[i];
      if (!cue.words.length) { most.push(Infinity); continue; }
      floor = Math.max(floor, wrapped(cue, -1));
      // A word wider than the line breaks inside itself wherever a layout lets
      // it, which no count over whole words sees: only the browser can say.
      most.push(overWide(cue) ? Infinity : wrapped(cue, 1));
    }
    var candidates = [];
    for (var j = 0; j < most.length; j++) if (most[j] > floor) candidates.push(j);
    return { floor: floor, candidates: candidates };
  }

  var api = {
    greedyLines: greedyLines,
    lineCandidates: lineCandidates,
    linesFromHeights: linesFromHeights,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else Object.keys(api).forEach(function (name) { root[name] = api[name]; });
})(typeof window !== 'undefined' ? window : this);
