// Fullscreen "subtitles below" layout — the band under the video.
//
// The band spans the screen, not the video, so its font is a fraction of the
// screen width (the burn's fontWidthRatio, so a 16:9 screen starts at the size
// the overlay layout draws). Its height is fixed for the talk: the longest cue
// at the current font, so the video above it does not jump from cue to cue.
// And it is capped at a share of the screen height, or a phone held upright
// would be left with a thumbnail of the video.

const { describe, it } = require('node:test');
const assert = require('node:assert');

const G = require('../site/js/burn_geometry');
const L = require('../site/js/fs_below_layout');

const MIN = 0.5, MAX = 4;
const close = (a, b, eps) => assert.ok(Math.abs(a - b) < (eps || 1e-9), a + ' != ' + b);

describe('belowFontPx', () => {
  it('starts a 16:9 screen at the overlay layout\'s own size', () => {
    close(L.belowFontPx(1920, 1080, 1, G), 1920 * G.fontWidthRatio);
  });

  it('scales with the handle', () => {
    close(L.belowFontPx(1920, 1080, 1.5, G), 1920 * G.fontWidthRatio * 1.5);
  });

  it('gives a bigger screen of the same shape a bigger font', () => {
    assert.ok(L.belowFontPx(2560, 1440, 1, G) > L.belowFontPx(1920, 1080, 1, G));
  });

  it('keeps a screen narrower than 16:9 at the font of its width', () => {
    close(L.belowFontPx(1440, 1080, 1, G), 1440 * G.fontWidthRatio);
    close(L.belowFontPx(1000, 1000, 1, G), 1000 * G.fontWidthRatio);
  });

  it('gives an upright screen the font it has turned on its side', () => {
    // An upright phone's width is its short side: at 4% of that the text is
    // too small to read without dragging it up every time.
    close(L.belowFontPx(390, 844, 1, G), L.belowFontPx(844, 390, 1, G));
    close(L.belowFontPx(390, 844, 1, G), 390 * (16 / 9) * G.fontWidthRatio);
    close(L.belowFontPx(1080, 1920, 1, G), 1920 * G.fontWidthRatio);
    close(L.belowFontPx(1080, 1920, 2, G), 1920 * G.fontWidthRatio * 2);
  });

  it('gives a screen wider than 16:9 the font of a 16:9 one as tall', () => {
    // The band is there to use a wide screen: its letters stay the height a
    // 16:9 screen gives them, and the extra width holds a longer line.
    close(L.belowFontPx(2520, 1080, 1, G), 1920 * G.fontWidthRatio);
    close(L.belowFontPx(2520, 1080, 1.5, G), 1920 * G.fontWidthRatio * 1.5);
  });

  it('takes the 16:9 bound from the geometry', () => {
    close(G.belowFontAspectMax, 16 / 9, 1e-12);
  });
});

// What a line may fill, as a share of the frame: the burn's insets, then its
// wrapSafety headroom inside them (wrap_text in tools/burn_subtitles.py).
const WRAP_SHARE = (1 - 2 * G.sideInsetRatio) * G.wrapSafety;

describe('belowPads', () => {
  it('pads the sides down to the burner\'s wrap limit, so a render breaks the lines the screen does', () => {
    close(2000 - 2 * L.belowPads(80, 2000, G).side, 2000 * WRAP_SHARE);
  });

  it('pads above and below in ems of the font', () => {
    const p = L.belowPads(80, 2000, G);
    close(p.top, 80 * L.BELOW_PAD_TOP_EM);
    close(p.bottom, 80 * L.BELOW_PAD_BOTTOM_EM);
  });
});

describe('belowBandHeight', () => {
  it('is the lines at the line advance plus both pads', () => {
    const font = 60;
    const want = 2 * G.lineAdvance * font + font * (L.BELOW_PAD_TOP_EM + L.BELOW_PAD_BOTTOM_EM);
    close(L.belowBandHeight(2, font, G), want);
  });
});

describe('belowLinesFromHeights', () => {
  it('counts the tallest cue\'s lines', () => {
    const font = 50, line = font * G.lineAdvance;
    assert.strictEqual(L.belowLinesFromHeights([line, 3 * line, 2 * line], font, G), 3);
  });

  it('rounds a sub-pixel layout to whole lines', () => {
    const font = 50, line = font * G.lineAdvance;
    assert.strictEqual(L.belowLinesFromHeights([2 * line + 0.4], font, G), 2);
  });

  it('holds room for the default lines when there is nothing to measure', () => {
    assert.strictEqual(L.belowLinesFromHeights([], 50, G), L.BELOW_DEFAULT_LINES);
  });

  it('never goes under one line', () => {
    assert.strictEqual(L.belowLinesFromHeights([0, 0], 50, G), 1);
  });
});

describe('belowScaleBand', () => {
  it('stops where the band reaches its share of the screen height', () => {
    const band = L.belowScaleBand(1920, 1080, 2, G, MIN, MAX);
    const font = L.belowFontPx(1920, 1080, band.max, G);
    close(L.belowBandHeight(2, font, G), 1080 * L.BELOW_MAX_SHARE, 1e-6);
  });

  it('lets fewer lines grow further', () => {
    assert.ok(L.belowScaleBand(1920, 1080, 1, G, MIN, MAX).max
      > L.belowScaleBand(1920, 1080, 3, G, MIN, MAX).max);
  });

  it('keeps an upright phone\'s band inside its share too', () => {
    const band = L.belowScaleBand(390, 844, 3, G, MIN, MAX);
    const font = L.belowFontPx(390, 844, band.max, G);
    assert.ok(L.belowBandHeight(3, font, G) <= 844 * L.BELOW_MAX_SHARE + 1e-6);
  });

  it('never drops under the handle minimum', () => {
    const band = L.belowScaleBand(1920, 1080, 12, G, MIN, MAX);
    assert.deepStrictEqual(band, { min: MIN, max: MIN });
  });
});

describe('belowBandProps', () => {
  it('writes the band\'s font, pads and height as px', () => {
    const p = L.belowBandProps(2, 60, 2000, G);
    assert.strictEqual(p['--fs-below-font'], '60px');
    assert.strictEqual(p['--fs-below-pad-top'], 60 * L.BELOW_PAD_TOP_EM + 'px');
    assert.strictEqual(p['--fs-below-pad-bottom'], 60 * L.BELOW_PAD_BOTTOM_EM + 'px');
    close(parseFloat(p['--fs-below-side']), 2000 * (1 - WRAP_SHARE) / 2);
    assert.ok(/px$/.test(p['--fs-below-side']));
    assert.strictEqual(p['--fs-below-h'], L.belowBandHeight(2, 60, G) + 'px');
  });
});

describe('belowScaleForDrag', () => {
  const base = { startScale: 1, lines: 2, containerW: 1920, containerH: 1080,
    geometry: G, scaleMin: MIN, scaleMax: MAX };

  it('moves the band\'s top edge with the pointer', () => {
    const s = L.belowScaleForDrag(Object.assign({}, base, { dyUp: 40 }));
    const h0 = L.belowBandHeight(2, L.belowFontPx(1920, 1080, 1, G), G);
    const h1 = L.belowBandHeight(2, L.belowFontPx(1920, 1080, s, G), G);
    close(h1 - h0, 40, 1e-6);
  });

  it('shrinks the font on a drag down', () => {
    assert.ok(L.belowScaleForDrag(Object.assign({}, base, { dyUp: -40 })) < 1);
  });

  it('stops at the band\'s share of the height', () => {
    const s = L.belowScaleForDrag(Object.assign({}, base, { dyUp: 5000 }));
    close(s, L.belowScaleBand(1920, 1080, 2, G, MIN, MAX).max);
  });

  it('treats a missing start or move as no change', () => {
    close(L.belowScaleForDrag(Object.assign({}, base, { startScale: NaN, dyUp: NaN })), 1);
  });
});

describe('the band\'s numbers', () => {
  // Burned as well as drawn (tools/burn_below.py), so the page keeps no number
  // of its own: both read site/js/burn_geometry.js.
  const pairs = {
    BELOW_MAX_SHARE: 'belowMaxShare',
    BELOW_SCALE_MIN: 'belowScaleMin',
    BELOW_SCALE_MAX: 'belowScaleMax',
    BELOW_DEFAULT_LINES: 'belowDefaultLines',
    BELOW_PAD_TOP_EM: 'belowPadTopEm',
    BELOW_PAD_BOTTOM_EM: 'belowPadBottomEm',
  };

  for (const name of Object.keys(pairs)) {
    it(name + ' is read from the burn geometry', () => {
      assert.strictEqual(typeof G[pairs[name]], 'number');
      assert.strictEqual(L[name], G[pairs[name]]);
    });
  }

  it('are not written a second time in the layout module', () => {
    const src = require('node:fs').readFileSync(require.resolve('../site/js/fs_below_layout'), 'utf8');
    assert.ok(!/var BELOW_[A-Z_]+ = [0-9.]+;/.test(src), 'a BELOW_* constant is a literal again');
  });
});

describe('belowLayout', () => {
  // The whole decision in one place — the font, then the lines it gives, then
  // the cap those lines bring — because a render makes it too
  // (tools/burn_below.py) and the two must land on the same band.
  const always = n => () => n;

  it('keeps the asked-for size while the band fits its share', () => {
    const r = L.belowLayout(1920, 1080, 1, always(2), G);
    close(r.font, 76.8);
    assert.strictEqual(r.lines, 2);
  });

  it('assumes the default lines when there is no cue to measure', () => {
    const r = L.belowLayout(1920, 1080, 1, always(null), G);
    close(r.font, 76.8);
    assert.strictEqual(r.lines, G.belowDefaultLines);
  });

  it('caps the size by the band\'s share for the default lines first', () => {
    // 0.45 * 1080 / (2 * 1.325 + 0.85) = 138.857…
    const r = L.belowLayout(1920, 1080, 3, always(2), G);
    close(r.font, 486 / 3.5, 1e-6);
  });

  it('shrinks again when the cues take more lines than assumed, and recounts', () => {
    const seen = [];
    const count = (font, textW) => { seen.push([font, textW]); return seen.length === 1 ? 3 : 2; };
    const r = L.belowLayout(1920, 1080, 3, count, G);
    // 0.45 * 1080 / (3 * 1.325 + 0.85) = 100.725…
    close(r.font, 486 / 4.825, 1e-6);
    assert.strictEqual(r.lines, 2);
    assert.strictEqual(seen.length, 2);
    close(seen[1][0], r.font, 1e-9);
  });

  it('does not recount when the measured lines bring no tighter cap', () => {
    let calls = 0;
    const r = L.belowLayout(1080, 1920, 1, () => { calls++; return 4; }, G);
    close(r.font, 76.8);
    assert.strictEqual(r.lines, 4);
    assert.strictEqual(calls, 1);
  });

  it('never goes under the smallest size, even past the share', () => {
    const r = L.belowLayout(1920, 1080, 1, always(12), G);
    close(r.font, 1920 * G.fontWidthRatio * G.belowScaleMin);
  });

  it('lets a screen wider than 16:9 hold a longer line at the same size', () => {
    const perLine = (W, H) => {
      let ems = 0;
      L.belowLayout(W, H, 1, (font, textW) => { ems = textW / font; return 1; }, G);
      return ems;
    };
    close(perLine(1440, 1080), perLine(1920, 1080), 1e-9);
    assert.ok(perLine(2520, 1080) > perLine(1920, 1080) * 1.3);
  });

  it('measures within the frame less both side insets', () => {
    let width = 0;
    L.belowLayout(2000, 1000, 1, (font, textW) => { width = textW; return 1; }, G);
    close(width, 2000 - 2 * L.belowPads(1, 2000, G).side);
    close(width, 2000 * WRAP_SHARE);
  });

  it('lands where the burner\'s twin lands, case by case', () => {
    const cases = require('./fixtures/below_layout_cases.json');
    assert.ok(cases.length >= 8);
    for (const c of cases) {
      const count = c.k == null ? always(null) : font => Math.ceil(c.k * font / c.W);
      const r = L.belowLayout(c.W, c.H, c.scale, count, G);
      close(r.font, c.font, 1e-6);
      assert.strictEqual(r.lines, c.lines, JSON.stringify(c));
      close(L.belowBandHeight(r.lines, r.font, G), c.band, 1e-6);
    }
  });
});

describe('belowGreedyLines', () => {
  // CSS wraps greedily: a word goes on the line if it fits, else starts the next.
  it('fills a line while the next word fits, spaces included', () => {
    assert.strictEqual(L.belowGreedyLines([3, 3, 3], 1, 7), 2);
    assert.strictEqual(L.belowGreedyLines([3, 3, 3], 1, 6.9), 3);
    assert.strictEqual(L.belowGreedyLines([3, 3, 3], 1, 11), 1);
  });

  it('keeps a word wider than the line on a line of its own', () => {
    assert.strictEqual(L.belowGreedyLines([10, 1, 1], 1, 5), 2);
    assert.strictEqual(L.belowGreedyLines([1, 10, 1], 1, 5), 3);
  });

  it('counts a cue with no words as one line, as the band does', () => {
    assert.strictEqual(L.belowGreedyLines([], 1, 5), 1);
  });
});

describe('belowLineCandidates', () => {
  // Laying every cue of a talk out again at each size cost a drag of the size
  // line a whole layout of the talk per frame. The words' widths, measured
  // once, say which cues can be the longest; only those are laid out.
  const REF = 100;
  const cue = (words, space) => ({ words, space: space === undefined ? 25 : space });

  it('needs no layout when one cue is clearly the longest', () => {
    const metrics = [cue([300, 300, 300, 300]), cue([100]), cue([200, 200])];
    const r = L.belowLineCandidates(metrics, 50, 400, REF);
    assert.strictEqual(r.floor, 2);
    assert.deepStrictEqual(r.candidates, []);
  });

  it('lays out a cue whose last word fits only by a hair', () => {
    // 400 + 25 + 375 = 800 at REF, the line is 400 at half the size: an exact fit.
    const metrics = [cue([400, 375]), cue([100])];
    const r = L.belowLineCandidates(metrics, 50, 400, REF);
    assert.strictEqual(r.floor, 1);
    assert.deepStrictEqual(r.candidates, [0]);
  });

  it('lays out a cue whose words were not measured', () => {
    const r = L.belowLineCandidates([cue([]), cue([100])], 50, 400, REF);
    assert.deepStrictEqual(r.candidates, [0]);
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
      const lines = truth.map(t => L.belowGreedyLines(t.words.map(w => w * k), t.space * k, textW));
      const r = L.belowLineCandidates(metrics, fontPx, textW, REF);
      const answer = Math.max(r.floor, ...r.candidates.map(i => lines[i]));
      assert.strictEqual(answer, Math.max(...lines), 'round ' + round);
    }
  });
});
