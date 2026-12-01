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
    close(L.belowFontPx(1920, 1, G), 1920 * G.fontWidthRatio);
  });

  it('scales with the handle', () => {
    close(L.belowFontPx(1920, 1.5, G), 1920 * G.fontWidthRatio * 1.5);
  });

  it('gives a wider screen a bigger font', () => {
    assert.ok(L.belowFontPx(2560, 1, G) > L.belowFontPx(1920, 1, G));
  });
});

describe('belowPads', () => {
  it('pads the sides by the burn\'s inset of the screen width', () => {
    close(L.belowPads(80, 2000, G).side, 2000 * G.sideInsetRatio);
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
    const font = L.belowFontPx(1920, band.max, G);
    close(L.belowBandHeight(2, font, G), 1080 * L.BELOW_MAX_SHARE, 1e-6);
  });

  it('lets fewer lines grow further', () => {
    assert.ok(L.belowScaleBand(1920, 1080, 1, G, MIN, MAX).max
      > L.belowScaleBand(1920, 1080, 3, G, MIN, MAX).max);
  });

  it('keeps an upright phone\'s band inside its share too', () => {
    const band = L.belowScaleBand(390, 844, 3, G, MIN, MAX);
    const font = L.belowFontPx(390, band.max, G);
    assert.ok(L.belowBandHeight(3, font, G) <= 844 * L.BELOW_MAX_SHARE + 1e-6);
  });

  it('never drops under the handle minimum', () => {
    const band = L.belowScaleBand(3000, 200, 5, G, MIN, MAX);
    assert.deepStrictEqual(band, { min: MIN, max: MIN });
  });
});

describe('belowBandProps', () => {
  it('writes the band\'s font, pads and height as px', () => {
    const p = L.belowBandProps(2, 60, 2000, G);
    assert.strictEqual(p['--fs-below-font'], '60px');
    assert.strictEqual(p['--fs-below-pad-top'], 60 * L.BELOW_PAD_TOP_EM + 'px');
    assert.strictEqual(p['--fs-below-pad-bottom'], 60 * L.BELOW_PAD_BOTTOM_EM + 'px');
    assert.strictEqual(p['--fs-below-side'], 2000 * G.sideInsetRatio + 'px');
    assert.strictEqual(p['--fs-below-h'], L.belowBandHeight(2, 60, G) + 'px');
  });
});

describe('belowScaleForDrag', () => {
  const base = { startScale: 1, lines: 2, containerW: 1920, containerH: 1080,
    geometry: G, scaleMin: MIN, scaleMax: MAX };

  it('moves the band\'s top edge with the pointer', () => {
    const s = L.belowScaleForDrag(Object.assign({}, base, { dyUp: 40 }));
    const h0 = L.belowBandHeight(2, L.belowFontPx(1920, 1, G), G);
    const h1 = L.belowBandHeight(2, L.belowFontPx(1920, s, G), G);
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
