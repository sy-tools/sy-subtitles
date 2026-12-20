// The talk's line count: the most lines any cue takes at a font and width,
// whatever layout draws it. Fullscreen's band below the video sizes from it,
// and so can any other layout that must hold the talk's longest cue.

const { describe, it } = require('node:test');
const assert = require('node:assert');

const G = require('../site/js/burn_geometry');
const T = require('../site/js/talk_lines');

describe('module surface', () => {
  it('exports exactly the three counters', () => {
    assert.deepStrictEqual(Object.keys(T).sort(), ['greedyLines', 'lineCandidates', 'linesFromHeights']);
  });
});

describe('linesFromHeights', () => {
  it('counts the tallest cue\'s lines', () => {
    const font = 50, line = font * G.lineAdvance;
    assert.strictEqual(T.linesFromHeights([line, 3 * line, 2 * line], font, G), 3);
  });

  it('rounds a sub-pixel layout to whole lines', () => {
    const font = 50, line = font * G.lineAdvance;
    assert.strictEqual(T.linesFromHeights([2 * line + 0.4], font, G), 2);
  });

  it('holds room for the default lines when there is nothing to measure', () => {
    assert.strictEqual(T.linesFromHeights([], 50, G), G.belowDefaultLines);
    assert.strictEqual(G.belowDefaultLines, require('../site/js/fs_below_layout').BELOW_DEFAULT_LINES);
  });

  it('never goes under one line', () => {
    assert.strictEqual(T.linesFromHeights([0, 0], 50, G), 1);
  });
});

describe('greedyLines', () => {
  // CSS wraps greedily: a word goes on the line if it fits, else starts the next.
  it('fills a line while the next word fits, spaces included', () => {
    assert.strictEqual(T.greedyLines([3, 3, 3], 1, 7), 2);
    assert.strictEqual(T.greedyLines([3, 3, 3], 1, 6.9), 3);
    assert.strictEqual(T.greedyLines([3, 3, 3], 1, 11), 1);
  });

  it('keeps a word wider than the line on a line of its own', () => {
    assert.strictEqual(T.greedyLines([10, 1, 1], 1, 5), 2);
    assert.strictEqual(T.greedyLines([1, 10, 1], 1, 5), 3);
  });

  it('counts a cue with no words as one line, as the band does', () => {
    assert.strictEqual(T.greedyLines([], 1, 5), 1);
  });
});

describe('lineCandidates', () => {
  // Laying every cue of a talk out again at each size cost a drag of the size
  // line a whole layout of the talk per frame. The words' widths, measured
  // once, say which cues can be the longest; only those are laid out.
  const REF = 100;
  const cue = (words, space) => ({ words, space: space === undefined ? 25 : space });

  it('needs no layout when one cue is clearly the longest', () => {
    const metrics = [cue([300, 300, 300, 300]), cue([100]), cue([200, 200])];
    const r = T.lineCandidates(metrics, 50, 400, REF);
    assert.strictEqual(r.floor, 2);
    assert.deepStrictEqual(r.candidates, []);
  });

  it('lays out a cue whose last word fits only by a hair', () => {
    // 400 + 25 + 375 = 800 at REF, the line is 400 at half the size: an exact fit.
    const metrics = [cue([400, 375]), cue([100])];
    const r = T.lineCandidates(metrics, 50, 400, REF);
    assert.strictEqual(r.floor, 1);
    assert.deepStrictEqual(r.candidates, [0]);
  });

  it('lays out a cue whose words were not measured', () => {
    const r = T.lineCandidates([cue([]), cue([100])], 50, 400, REF);
    assert.deepStrictEqual(r.candidates, [0]);
  });

  it('a cue holding a word wider than the line is always laid out for real', () => {
    // The embedded block breaks such a word inside itself, so the greedy
    // count over whole words can say one line where the browser draws more.
    const metrics = [{ words: [500], space: 10 }, { words: [100, 100], space: 10 }];
    const r = T.lineCandidates(metrics, 100, 400, 100);
    assert.strictEqual(r.floor, 1);
    assert.deepStrictEqual(r.candidates, [0]);
  });

  it('a word that fits stays out of the candidates as before', () => {
    assert.deepStrictEqual(T.lineCandidates([{ words: [390], space: 10 }], 100, 1000, 100).candidates, []);
  });

  it('gives the most lines of the talk, whatever the true widths within the slack', () => {
    // A cheap deterministic generator: the property must hold for every talk,
    // not for the one a seed happened to draw.
    let seed = 12345;
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    for (let round = 0; round < 300; round++) {
      const metrics = [];
      const truth = [];
      const n = 5 + Math.floor(rnd() * 40);
      for (let i = 0; i < n; i++) {
        const words = [];
        const count = 1 + Math.floor(rnd() * 16);
        for (let j = 0; j < count; j++) words.push(40 + rnd() * 400);
        const space = 22 + rnd() * 6;
        metrics.push({ words, space });
        // What the browser really lays out: each word a little off its measure,
        // as kerning against the neighbouring space and rounding make it.
        truth.push({
          words: words.map(w => w * (1 + (rnd() - 0.5) * 0.02)),
          space: space + (rnd() - 0.5) * 6,
        });
      }
      const fontPx = 20 + rnd() * 60, textW = 400 + rnd() * 1200, k = fontPx / REF;
      const lines = truth.map(t => T.greedyLines(t.words.map(w => w * k), t.space * k, textW));
      const r = T.lineCandidates(metrics, fontPx, textW, REF);
      const answer = Math.max(r.floor, ...r.candidates.map(i => lines[i]));
      assert.strictEqual(answer, Math.max(...lines), 'round ' + round);
    }
  });
});
