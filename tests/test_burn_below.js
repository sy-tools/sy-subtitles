// What a render with the subtitles below the picture is ordered with: the
// frame, the size and the theme. The page decides them here, in one place the
// menu row, the dispatch and (later) the frame preview all read.

const { describe, it } = require('node:test');
const assert = require('node:assert');

const G = require('../site/js/burn_geometry');
const B = require('../site/js/burn_below');

const close = (a, b, eps) => assert.ok(Math.abs(a - b) < (eps || 1e-9), a + ' != ' + b);

function memoryStorage(seed) {
  const map = new Map(Object.entries(seed || {}));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    map,
  };
}

describe('parseBurnFrame', () => {
  it('reads a ratio of whole numbers', () => {
    assert.deepStrictEqual(B.parseBurnFrame('16:9'), [16, 9]);
    assert.deepStrictEqual(B.parseBurnFrame('1568:757'), [1568, 757]);
  });

  it('refuses what the workflow refuses', () => {
    for (const bad of ['', '16', '16x9', '016:9', '16:09', '1.5:1', '-16:9', ' 16:9', '100000:9', '1:9', '9:1', null, 169]) {
      assert.strictEqual(B.parseBurnFrame(bad), null, String(bad));
    }
  });
});

describe('burnFrameFor', () => {
  it('is the box in whole pixels', () => {
    assert.strictEqual(B.burnFrameFor(1728, 1080), '1728:1080');
    assert.strictEqual(B.burnFrameFor(1567.6, 757.3), '1568:757');
  });

  it('holds a box no frame may have to the nearest frame that may', () => {
    assert.strictEqual(B.burnFrameFor(3840, 1080), '3:1');
    assert.strictEqual(B.burnFrameFor(300, 1000), '2:5');
  });

  it('always yields a frame the workflow accepts', () => {
    for (const [w, h] of [[1920, 1080], [390, 844], [844, 390], [5120, 1440], [1, 1], [99999.6, 60000]]) {
      assert.ok(B.parseBurnFrame(B.burnFrameFor(w, h)), w + 'x' + h + ' -> ' + B.burnFrameFor(w, h));
    }
  });

  it('has nothing to say about a box that is not one', () => {
    for (const [w, h] of [[0, 100], [100, 0], [NaN, 100], [-5, 5], [undefined, 5]]) {
      assert.strictEqual(B.burnFrameFor(w, h), null);
    }
  });
});

describe('burnFrameName', () => {
  it('calls a common screen by its name', () => {
    assert.strictEqual(B.burnFrameName(1920, 1080), '16:9');
    assert.strictEqual(B.burnFrameName(1728, 1080), '16:10');
    assert.strictEqual(B.burnFrameName(1024, 768), '4:3');
    assert.strictEqual(B.burnFrameName(2400, 1080), '20:9');
    assert.strictEqual(B.burnFrameName(1080, 1920), '9:16');
  });

  it('allows a name one percent of play, no more', () => {
    assert.strictEqual(B.burnFrameName(1728, 1085), '16:10');
    assert.strictEqual(B.burnFrameName(1728, 1117), '1.55:1');
  });

  it('spells any other screen as a ratio to one, the long side first', () => {
    assert.strictEqual(B.burnFrameName(1568, 757), '2.07:1');
    assert.strictEqual(B.burnFrameName(390, 844), '1:2.16');
  });

  it('names every frame in the list by itself', () => {
    for (const id of B.BURN_FRAME_PRESETS) {
      const [w, h] = B.parseBurnFrame(id);
      assert.strictEqual(B.burnFrameName(w, h), id);
    }
  });
});

describe('the list of frames', () => {
  it('is the short list of common screens', () => {
    assert.deepStrictEqual(B.BURN_FRAME_PRESETS, ['16:9', '16:10', '4:3', '20:9', '9:16']);
  });
});

describe('the recorded fullscreen box', () => {
  it('is what was last written', () => {
    const storage = memoryStorage();
    B.writeBelowBox(storage, 1728, 1080);
    assert.deepStrictEqual(B.readBelowBox(storage), { w: 1728, h: 1080 });
  });

  it('is absent before fullscreen was ever opened, and for junk', () => {
    assert.strictEqual(B.readBelowBox(memoryStorage()), null);
    for (const junk of ['', 'x', '0x100', '100x', '100x0', '-5x5', '1e9x5', '{}']) {
      assert.strictEqual(B.readBelowBox(memoryStorage({ [B.BELOW_BOX_KEY]: junk })), null, junk);
    }
  });

  it('survives a browser that refuses storage', () => {
    const refusing = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
    assert.strictEqual(B.readBelowBox(refusing), null);
    B.writeBelowBox(refusing, 100, 100);
    assert.strictEqual(B.readBelowBox(null), null);
    B.writeBelowBox(null, 100, 100);
  });

  it('does not record a box that is not one', () => {
    const storage = memoryStorage();
    B.writeBelowBox(storage, 0, 500);
    assert.strictEqual(storage.map.size, 0);
  });
});

describe('the stored choice', () => {
  it('starts off, following this screen and this device\'s size', () => {
    assert.deepStrictEqual(B.readBelowChoice(memoryStorage()), { on: false, frame: 'screen', scale: null });
  });

  it('reads back what was written', () => {
    const storage = memoryStorage();
    B.writeBelowChoice(storage, { on: true, frame: '4:3', scale: 1.25 });
    assert.deepStrictEqual(B.readBelowChoice(storage), { on: true, frame: '4:3', scale: 1.25 });
  });

  it('falls back field by field on a stored value it does not know', () => {
    const stored = JSON.stringify({ on: 'yes', frame: '21:9', scale: 'big' });
    assert.deepStrictEqual(B.readBelowChoice(memoryStorage({ [B.BELOW_CHOICE_KEY]: stored })),
      { on: false, frame: 'screen', scale: null });
    for (const junk of ['', 'null', '[]', '{', '7']) {
      assert.deepStrictEqual(B.readBelowChoice(memoryStorage({ [B.BELOW_CHOICE_KEY]: junk })),
        { on: false, frame: 'screen', scale: null }, junk);
    }
  });

  it('keeps a stored size inside the handle\'s band', () => {
    const read = (scale) => B.readBelowChoice(memoryStorage({
      [B.BELOW_CHOICE_KEY]: JSON.stringify({ on: true, frame: 'screen', scale }) })).scale;
    assert.strictEqual(read(100), G.belowScaleMax);
    assert.strictEqual(read(0.01), G.belowScaleMin);
    assert.strictEqual(read(0), null);
  });

  it('survives a browser that refuses storage', () => {
    const refusing = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
    assert.deepStrictEqual(B.readBelowChoice(refusing), { on: false, frame: 'screen', scale: null });
    B.writeBelowChoice(refusing, { on: true, frame: 'screen', scale: null });
    assert.deepStrictEqual(B.readBelowChoice(null), { on: false, frame: 'screen', scale: null });
  });
});

describe('resolveBelowRender', () => {
  const base = { choice: { on: true, frame: 'screen', scale: null }, box: { w: 1728, h: 1080 },
    screen: { w: 1728, h: 1117 }, deviceScale: 1, theme: 'dark', geometry: G };

  it('follows the recorded fullscreen box, not the panel the screen reports', () => {
    const r = B.resolveBelowRender(base);
    assert.strictEqual(r.frame, '1728:1080');
    assert.strictEqual(r.frameName, '16:10');
    assert.strictEqual(r.followsScreen, true);
  });

  it('falls back to the screen before fullscreen was ever opened', () => {
    const r = B.resolveBelowRender(Object.assign({}, base, { box: null }));
    assert.strictEqual(r.frame, '1728:1117');
  });

  it('falls back to 16:9 where even the screen is unknown', () => {
    const r = B.resolveBelowRender(Object.assign({}, base, { box: null, screen: null }));
    assert.strictEqual(r.frame, '16:9');
  });

  it('takes a chosen frame as it is listed', () => {
    const r = B.resolveBelowRender(Object.assign({}, base, { choice: { on: true, frame: '9:16', scale: null } }));
    assert.strictEqual(r.frame, '9:16');
    assert.strictEqual(r.frameName, '9:16');
    assert.strictEqual(r.followsScreen, false);
  });

  it('sizes the text as fullscreen does on this device: a share of a 16:10 frame\'s width', () => {
    const r = B.resolveBelowRender(Object.assign({}, base, { deviceScale: 1.3 }));
    assert.strictEqual(r.scale, 1.3);
    // font / frame height = (W / H) * fontWidthRatio * scale
    close(r.fontRatio, (1728 / 1080) * G.fontWidthRatio * 1.3);
  });

  it('prefers the size set for renders over the device\'s', () => {
    const r = B.resolveBelowRender(Object.assign({}, base,
      { choice: { on: true, frame: '16:9', scale: 2 }, deviceScale: 1.3 }));
    assert.strictEqual(r.scale, 2);
    close(r.fontRatio, (16 / 9) * G.fontWidthRatio * 2);
  });

  it('asks a frame wider than 16:9 for the font of a 16:9 one as tall', () => {
    const r = B.resolveBelowRender(Object.assign({}, base,
      { choice: { on: true, frame: '20:9', scale: 1 } }));
    close(r.fontRatio, (16 / 9) * G.fontWidthRatio);
  });

  it('asks an upright frame for the font fullscreen draws on it', () => {
    const L = require('../site/js/fs_below_layout');
    for (const [w, h] of [[1920, 1080], [2520, 1080], [1440, 1080], [1000, 1000], [390, 844], [1080, 1920], [400, 1000]]) {
      const r = B.resolveBelowRender(Object.assign({}, base,
        { choice: { on: true, frame: 'screen', scale: null }, box: { w, h }, deviceScale: 1.3 }));
      close(r.fontRatio * h, L.belowFontPx(w, h, 1.3, G), 1e-9);
    }
    const upright = B.resolveBelowRender(Object.assign({}, base, { choice: { on: true, frame: '9:16', scale: 1 } }));
    close(upright.fontRatio, G.fontWidthRatio);
  });

  it('keeps the size inside the handle\'s band', () => {
    assert.strictEqual(B.resolveBelowRender(Object.assign({}, base, { deviceScale: 9 })).scale, G.belowScaleMax);
    assert.strictEqual(B.resolveBelowRender(Object.assign({}, base, { deviceScale: NaN })).scale, 1);
  });

  it('carries the theme, and only one the workflow knows', () => {
    assert.strictEqual(B.resolveBelowRender(base).theme, 'dark');
    assert.strictEqual(B.resolveBelowRender(Object.assign({}, base, { theme: 'light' })).theme, 'light');
    assert.strictEqual(B.resolveBelowRender(Object.assign({}, base, { theme: 'auto' })).theme, 'light');
  });
});

describe('belowBoxIsFinal', () => {
  const settled = { fsMode: true, layout: 'below', hasNativeFullscreen: true, nativeIsOn: true };
  const not = (over) => B.belowBoxIsFinal(Object.assign({}, settled, over));

  it('is the box once the browser\'s own fullscreen holds the view', () => {
    assert.strictEqual(B.belowBoxIsFinal(settled), true);
  });

  it('is not yet, between the class going on and the browser answering', () => {
    // Until then the container is still the window's size, not the screen's.
    assert.strictEqual(not({ nativeIsOn: false }), false);
  });

  it('is the viewport itself where the browser has no fullscreen to give', () => {
    assert.strictEqual(not({ hasNativeFullscreen: false, nativeIsOn: false }), true);
  });

  it('is not the overlay layout\'s box, nor the embedded player\'s', () => {
    assert.strictEqual(not({ layout: null }), false);
    assert.strictEqual(not({ fsMode: false }), false);
  });
});

describe('the device\'s own below size', () => {
  it('is read from the key the size handle writes', () => {
    // js/preview_resizers.js owns the key; a second spelling here would read
    // nothing and every render would silently be made at 100%.
    const src = require('node:fs').readFileSync(require.resolve('../site/js/preview_resizers'), 'utf8');
    assert.ok(src.includes("const KEY_BELOW_SCALE = '" + B.BELOW_SCALE_KEY + "';"));
  });

  it('is 1 until the viewer has dragged the handle', () => {
    assert.strictEqual(B.readBelowDeviceScale(memoryStorage()), 1);
    assert.strictEqual(B.readBelowDeviceScale(memoryStorage({ [B.BELOW_SCALE_KEY]: '1.45' })), 1.45);
    assert.strictEqual(B.readBelowDeviceScale(memoryStorage({ [B.BELOW_SCALE_KEY]: 'x' })), 1);
    assert.strictEqual(B.readBelowDeviceScale(null), 1);
  });
});

describe('resolvedTheme', () => {
  it('is the interface\'s own while it is pinned to one', () => {
    assert.strictEqual(B.resolvedTheme('dark', false), 'dark');
    assert.strictEqual(B.resolvedTheme('light', true), 'light');
  });

  it('is the system\'s while the interface follows it', () => {
    assert.strictEqual(B.resolvedTheme(null, true), 'dark');
    assert.strictEqual(B.resolvedTheme(null, false), 'light');
    assert.strictEqual(B.resolvedTheme('auto', true), 'dark');
  });
});

describe('the frame preview and the recorded box', () => {
  it('never records a preview\'s box: its shape was chosen, it is no screen\'s', () => {
    assert.strictEqual(B.belowBoxIsFinal({ fsMode: true, layout: 'below', framed: true,
      hasNativeFullscreen: false, nativeIsOn: false }), false);
    assert.strictEqual(B.belowBoxIsFinal({ fsMode: true, layout: 'below', framed: true,
      hasNativeFullscreen: true, nativeIsOn: true }), false);
  });
});

describe('burnFrameChoices', () => {
  it('offers this screen first, then the list', () => {
    assert.deepStrictEqual(B.burnFrameChoices(), ['screen'].concat(B.BURN_FRAME_PRESETS));
  });

  it('offers nothing readBelowChoice would not read back', () => {
    for (const frame of B.burnFrameChoices()) {
      const storage = memoryStorage();
      B.writeBelowChoice(storage, { on: true, frame, scale: null });
      assert.strictEqual(B.readBelowChoice(storage).frame, frame);
    }
  });
});
