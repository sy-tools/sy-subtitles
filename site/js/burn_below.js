// What a render with the subtitles below the picture is ordered with: the
// frame's aspect, the text size and the theme. tools/burn_below.py builds the
// frame; this decides what to ask it for.
(function (root) {
  'use strict';

  var GEOMETRY = (typeof module !== 'undefined' && module.exports)
    ? require('./burn_geometry') : root.BURN_GEOMETRY;

  var BURN_FRAME_PRESETS = ['16:9', '16:10', '4:3', '20:9', '9:16'];

  // Mirror FRAME_ASPECT_MIN/MAX and _FRAME_RE in tools/burn_below.py: a frame
  // outside them is refused by the workflow after the wait.
  var BURN_FRAME_ASPECT_MIN = 0.4;
  var BURN_FRAME_ASPECT_MAX = 3;
  var FRAME_RE = /^([1-9][0-9]{0,4}):([1-9][0-9]{0,4})$/;
  var FRAME_SIDE_MAX = 99999;

  var FRAME_NAME_TOLERANCE = 0.01;

  var BELOW_CHOICE_KEY = 'sy.burn_below';
  // The box fullscreen-below last filled on this device. The screen's own size
  // is not it everywhere: a notched laptop reports the whole panel, and a
  // phone without the Fullscreen API fills only the viewport.
  var BELOW_BOX_KEY = 'sy.fs_below_box';

  // Where js/preview_resizers.js keeps the size the viewer set for
  // fullscreen-below on this device (its KEY_BELOW_SCALE).
  var BELOW_SCALE_KEY = 'sy.fs_below_scale';

  var THEMES = ['light', 'dark'];

  function clamp(min, value, max) {
    return Math.max(min, Math.min(max, value));
  }

  function isSize(value) {
    return typeof value === 'number' && isFinite(value) && value > 0;
  }

  function parseBurnFrame(text) {
    var match = typeof text === 'string' ? FRAME_RE.exec(text) : null;
    if (!match) return null;
    var w = Number(match[1]), h = Number(match[2]);
    if (w / h < BURN_FRAME_ASPECT_MIN || w / h > BURN_FRAME_ASPECT_MAX) return null;
    return [w, h];
  }

  // The frame for a box of CSS pixels, as the workflow's `frame` input.
  function burnFrameFor(w, h) {
    if (!isSize(w) || !isSize(h)) return null;
    if (w / h > BURN_FRAME_ASPECT_MAX) return '3:1';
    if (w / h < BURN_FRAME_ASPECT_MIN) return '2:5';
    // Scaled together, so a box past five digits keeps its shape.
    var shrink = Math.min(1, FRAME_SIDE_MAX / Math.max(w, h));
    var frame = Math.max(1, Math.round(w * shrink)) + ':' + Math.max(1, Math.round(h * shrink));
    // A box on a bound can round a hair past it.
    return parseBurnFrame(frame) ? frame : (w >= h ? '3:1' : '2:5');
  }

  function burnFrameName(w, h) {
    var aspect = w / h;
    for (var i = 0; i < BURN_FRAME_PRESETS.length; i++) {
      var preset = parseBurnFrame(BURN_FRAME_PRESETS[i]);
      if (Math.abs(aspect / (preset[0] / preset[1]) - 1) <= FRAME_NAME_TOLERANCE) return BURN_FRAME_PRESETS[i];
    }
    return aspect >= 1 ? aspect.toFixed(2) + ':1' : '1:' + (1 / aspect).toFixed(2);
  }

  function readStored(storage, key) {
    try { return storage ? storage.getItem(key) : null; } catch (e) { return null; }
  }

  function writeStored(storage, key, value) {
    try { if (storage) storage.setItem(key, value); } catch (e) { /* a refusal costs only the memory */ }
  }

  function readBelowBox(storage) {
    var match = /^([1-9][0-9]{0,4})x([1-9][0-9]{0,4})$/.exec(readStored(storage, BELOW_BOX_KEY) || '');
    return match ? { w: Number(match[1]), h: Number(match[2]) } : null;
  }

  function writeBelowBox(storage, w, h) {
    if (!isSize(w) || !isSize(h)) return;
    writeStored(storage, BELOW_BOX_KEY, Math.round(w) + 'x' + Math.round(h));
  }

  // Whether the player container is, right now, the box fullscreen-below fills.
  // q: {fsMode, layout, framed, hasNativeFullscreen, nativeIsOn}. The class
  // goes on before the browser's own fullscreen answers, and until it does the
  // container is still the window's size. The frame preview wears the same
  // class and layout in a box of a CHOSEN shape, which is no screen's.
  function belowBoxIsFinal(q) {
    if (!q.fsMode || q.layout !== 'below' || q.framed) return false;
    return !q.hasNativeFullscreen || !!q.nativeIsOn;
  }

  function readBelowDeviceScale(storage) {
    var value = parseFloat(readStored(storage, BELOW_SCALE_KEY));
    return isSize(value) ? value : 1;
  }

  // The theme on screen: the interface's own while it is pinned to one
  // (`data-theme`), the system's while it follows that.
  function resolvedTheme(pinned, systemIsDark) {
    if (THEMES.indexOf(pinned) >= 0) return pinned;
    return systemIsDark ? 'dark' : 'light';
  }

  // {on, frame, scale}: `frame` is 'screen' or a listed frame — a name, so
  // 'screen' keeps following the device; `scale` is null while a render
  // follows the device's own below scale.
  function readBelowChoice(storage) {
    var choice = { on: false, frame: 'screen', scale: null };
    var stored;
    try { stored = JSON.parse(readStored(storage, BELOW_CHOICE_KEY) || 'null'); } catch (e) { stored = null; }
    if (!stored || typeof stored !== 'object') return choice;
    if (stored.on === true) choice.on = true;
    if (BURN_FRAME_PRESETS.indexOf(stored.frame) >= 0) choice.frame = stored.frame;
    if (isSize(stored.scale)) choice.scale = clamp(GEOMETRY.belowScaleMin, stored.scale, GEOMETRY.belowScaleMax);
    return choice;
  }

  function writeBelowChoice(storage, choice) {
    writeStored(storage, BELOW_CHOICE_KEY,
      JSON.stringify({ on: !!choice.on, frame: choice.frame, scale: choice.scale }));
  }

  // q: {choice, box, screen, deviceScale, theme, geometry} -> what to dispatch
  // and what the menu row says. `box` is the recorded fullscreen box or null,
  // `screen` the screen's own size or null.
  function resolveBelowRender(q) {
    var g = q.geometry || GEOMETRY;
    var followsScreen = q.choice.frame === 'screen';
    var frame = followsScreen
      ? ((q.box && burnFrameFor(q.box.w, q.box.h)) || (q.screen && burnFrameFor(q.screen.w, q.screen.h)) || '16:9')
      : q.choice.frame;
    var wh = parseBurnFrame(frame);
    var asked = q.choice.scale !== null ? q.choice.scale : q.deviceScale;
    var scale = clamp(g.belowScaleMin, isSize(asked) ? asked : 1, g.belowScaleMax);
    return {
      frame: frame,
      frameName: burnFrameName(wh[0], wh[1]),
      followsScreen: followsScreen,
      theme: THEMES.indexOf(q.theme) >= 0 ? q.theme : 'light',
      scale: scale,
      // Of the frame's height, before the band's own cap: what --font-ratio
      // means for this layout (tools/burn_below.py scale_for_font_ratio).
      fontRatio: Math.min(Math.max(wh[0], wh[1]), Math.min(wh[0], wh[1]) * g.belowFontAspectMax)
        / wh[1] * g.fontWidthRatio * scale,
    };
  }

  // What the frame preview offers, in order: this screen, then the list.
  function burnFrameChoices() {
    return ['screen'].concat(BURN_FRAME_PRESETS);
  }

  var api = {
    BURN_FRAME_PRESETS: BURN_FRAME_PRESETS,
    burnFrameChoices: burnFrameChoices,
    BURN_FRAME_ASPECT_MIN: BURN_FRAME_ASPECT_MIN,
    BURN_FRAME_ASPECT_MAX: BURN_FRAME_ASPECT_MAX,
    BELOW_CHOICE_KEY: BELOW_CHOICE_KEY,
    BELOW_BOX_KEY: BELOW_BOX_KEY,
    BELOW_SCALE_KEY: BELOW_SCALE_KEY,
    readBelowDeviceScale: readBelowDeviceScale,
    resolvedTheme: resolvedTheme,
    parseBurnFrame: parseBurnFrame,
    burnFrameFor: burnFrameFor,
    burnFrameName: burnFrameName,
    readBelowBox: readBelowBox,
    writeBelowBox: writeBelowBox,
    belowBoxIsFinal: belowBoxIsFinal,
    readBelowChoice: readBelowChoice,
    writeBelowChoice: writeBelowChoice,
    resolveBelowRender: resolveBelowRender,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else Object.keys(api).forEach(function (name) { root[name] = api[name]; });
})(typeof window !== 'undefined' ? window : this);
