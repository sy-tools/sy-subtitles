// The preview screen's resize handles: player height, embedded subtitle letter
// size, and the top edge of the fullscreen subtitle band.
//
// js/preview_resizers_init.js makes the one instance at the top of <body>, before the markup it
// measures exists — hence start()'s DOMContentLoaded wait, and
// maybeInstallResize for showPreview() to call once the view is rendered.

// The layout is stored per talk and video: '{talk}.{video}' from a preview
// hash, '__default' from any other.
function previewTalkKey(hash) {
  const m = (hash || '').match(/^#\/preview\/([^/]+)\/([^/?#]+)/);
  return m ? m[1] + '.' + m[2] : '__default';
}

// The embedded block's letters from the stored value, as components.css draws
// them: 0.32px of letter per px of value (38.4px x the scale, value 120 being
// scale 1), held to what the overlay's width allows but never below 32px for
// it, so a phone still has 24..32px to choose from.
const EMBEDDED_LETTER_PER_VALUE = 0.32;
const EMBEDDED_LETTER_MIN = 24, EMBEDDED_LETTER_MAX = 198;
function embeddedWidthLetterPx(containerW) {
  return Math.max(32, (containerW - 48) / 15.3);
}
function embeddedLetterPx(value, containerW) {
  // The scale's own 0.5..4 is value 60..480. Written as 0.32 x value, as a
  // stored value has always drawn: 38.4 x (value / 120) can land an ulp short.
  const letters = EMBEDDED_LETTER_PER_VALUE * Math.max(60, Math.min(480, value));
  return Math.max(EMBEDDED_LETTER_MIN,
    Math.min(Math.min(letters, embeddedWidthLetterPx(containerW)), EMBEDDED_LETTER_MAX));
}
// The values that move the letters: past `max` the width holds them.
function embeddedValueRange(containerW) {
  const top = Math.min(EMBEDDED_LETTER_MAX, embeddedWidthLetterPx(containerW)) / EMBEDDED_LETTER_PER_VALUE;
  return { min: EMBEDDED_LETTER_MIN / EMBEDDED_LETTER_PER_VALUE, max: Math.min(480, top) };
}
// The block is `lines` lines tall, so the hand moves its bottom edge by
// lines x lineAdvance x the letter change: the value follows the hand.
function embeddedValueForDrag({ startValue, dy, lines, lineAdvance, range }) {
  const v = startValue + dy / (EMBEDDED_LETTER_PER_VALUE * lineAdvance * lines);
  return Math.max(range.min, Math.min(range.max, v));
}

// deps:
//   document, window — the page; the window gives the pointer, hashchange and
//     resize events, innerHeight, setTimeout, clearTimeout, getComputedStyle and
//     the observers.
//   storage — a localStorage, or null where the browser refuses one: every
//     read and write is guarded, and a refusal leaves the defaults.
//   talkKey() — the current talk key, previewTalkKey() of the hash.
//   t(key) — the i18n message for a key.
//   fsTalkBand() — the talk's tallest block in lines at the fullscreen band's
//     current font, 0 with no cues; it also places the size line (app.js).
//   embeddedTalkLines() — the same for the embedded block at its current
//     letters, 0 with no cues or untuned; it also writes the block's height
//     (app.js). Optional.
function createPreviewResizers(deps) {
  const doc = deps.document;
  const win = deps.window;
  const storage = deps.storage;
  const t = deps.t;
  const embeddedTalkLines = deps.embeddedTalkLines || (() => 0);

  const PREVIEW_PLAYER_MIN = 18, PREVIEW_PLAYER_MAX = 88, PREVIEW_PLAYER_DEF = 54; // vh
  const PREVIEW_SUBS_MIN_PX = 60, PREVIEW_SUBS_MAX_PX = 720, PREVIEW_SUBS_DEF_PX = 120;
  // An arrow key has no release to end sizing on, so the size line stays this
  // long after the last one, long enough to be read between presses.
  const SIZING_KEY_HOLD_MS = 1000;

  const keyPlayer = () => 'sy.preview_player.'   + deps.talkKey();
  const keySubs   = () => 'sy.preview_subs_h.'   + deps.talkKey();

  const clamp = (min, v, max) => Math.max(min, Math.min(max, v));

  const CSS_PLAYER_H = '--preview-player-h';
  const CSS_SUBS_H = '--preview-subs-h';
  const CSS_SUBS_SCALE = '--preview-subs-scale';
  const CSS_BLOCK_H = '--preview-subs-block-h';

  function loadNum(k, def, min, max) {
    try {
      const raw = storage.getItem(k);
      if (!raw) return def;
      const v = parseFloat(raw);
      if (!isFinite(v)) return def;
      return clamp(min, v, max);
    } catch(_) { return def; }
  }
  function saveNum(k, v) { try { storage.setItem(k, String(v)); } catch(_){} }

  function applyPlayerVh(v) { doc.documentElement.style.setProperty(CSS_PLAYER_H, v + 'vh'); }
  // Scale bounds for fs-mode: 0.5× to 4× of the video-width baseline (the
  // font itself stops at the burn's FONT_RATIO_MAX of the video height, see
  // components.css). 120px is the embedded default → scale 1.0.
  const PREVIEW_SUBS_SCALE_MIN = 0.5;
  const PREVIEW_SUBS_SCALE_MAX = 4;
  let _lastSubsH = NaN, _lastSubsScale = NaN;
  // `scaleFromPx` is the value the scale is read from when it is not `v`: the
  // embedded value is held to what the overlay's width lets the letters
  // reach, and that limit must not reach the scale fullscreen and the burn
  // draw with.
  function applySubsPx(v, scaleFromPx) {
    // "NaNpx" would make the fullscreen band's font-size (which multiplies by
    // the scale) invalid, and it would drop to the inherited size.
    if (!Number.isFinite(v)) {
      console.warn('[preview] applySubsPx ignored non-finite value:', v);
      return;
    }
    const root = doc.documentElement.style;
    const scalePx = Number.isFinite(scaleFromPx) ? scaleFromPx : v;
    const scale = clamp(PREVIEW_SUBS_SCALE_MIN, scalePx / PREVIEW_SUBS_DEF_PX, PREVIEW_SUBS_SCALE_MAX);
    // Skip cascade work on no-op drag pixels: at the clamp boundaries every
    // mousemove would rewrite the same scale value.
    if (v !== _lastSubsH) { root.setProperty(CSS_SUBS_H, v + 'px'); _lastSubsH = v; }
    if (scale !== _lastSubsScale) { root.setProperty(CSS_SUBS_SCALE, String(scale)); _lastSubsScale = scale; }
    const vp = doc.getElementById('view-preview');
    if (vp && vp.getAttribute('data-subs-tuned') !== '1') vp.setAttribute('data-subs-tuned', '1');
  }

  // One sizing for both subtitle handles, as there is one attribute: a key's
  // hold on one handle must not end a press on the other, nor outlast the
  // layout it was measured in.
  const heldGrips = new Set();
  let sizingTimer = null;
  function setSizing(on) {
    const vp = doc.getElementById('view-preview');
    if (!vp) return;
    if (on) vp.setAttribute('data-subs-sizing', '1');
    else vp.removeAttribute('data-subs-sizing');
  }
  function clearSizingTimer() {
    if (sizingTimer !== null) { win.clearTimeout(sizingTimer); sizingTimer = null; }
  }
  function holdSizing(grip) { clearSizingTimer(); heldGrips.add(grip); setSizing(true); }
  function releaseSizing(grip) {
    heldGrips.delete(grip);
    if (!heldGrips.size && sizingTimer === null) setSizing(false);
  }
  function keySizing() { clearSizingTimer(); setSizing(true); }
  function keySizingDone() {
    clearSizingTimer();
    sizingTimer = win.setTimeout(() => { sizingTimer = null; if (!heldGrips.size) setSizing(false); }, SIZING_KEY_HOLD_MS);
  }
  function dropSizing() { clearSizingTimer(); setSizing(false); }

  // The values that move the embedded letters. The CSS letters read the
  // container's width (100cqw); the overlay is 2px narrower, its borders.
  function embeddedRange() {
    const overlay = doc.getElementById('subtitle-overlay');
    return embeddedValueRange(overlay && overlay.parentNode ? overlay.parentNode.clientWidth : 960);
  }

  // `el` adopts an element already in the markup instead of creating one.
  // `upGrows` is for a handle on a TOP edge, where ArrowUp enlarges.
  // `sizing` marks #view-preview with data-subs-sizing while the handle is held
  // or keyed, which is what shows the talk's tallest block in CSS.
  function makeDragHandle({id, className, titleKey, onMove, onCommit, onReset, el, upGrows, sizing}) {
    const h = el || doc.createElement('div');
    h.id = id;
    h.className = className;
    h.setAttribute('role','separator');
    h.setAttribute('aria-orientation','horizontal');
    t(titleKey).paintAttr(h, 'aria-label');
    t(titleKey).paintAttr(h, 'title');
    h.tabIndex = 0;
    let pid = null, startY = 0, startVal = 0, cur = 0, moved = false;
    const startSizing = () => { if (sizing) holdSizing(h); };
    const endSizing = () => { if (sizing) releaseSizing(h); };
    h.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      startSizing();
      startY = e.clientY;
      // No release would ever come for a press that failed to start, so the
      // size line would stay until the next one.
      try { startVal = onMove.getStart(); } catch (err) { endSizing(); throw err; }
      cur = startVal;
      moved = false;
      pid = e.pointerId;
      try { h.setPointerCapture(pid); } catch(_){}
      h.classList.add('dragging');
      doc.body.classList.add(className + '-active-body');
      const mv = ev => { moved = true; cur = onMove.compute(startVal, ev.clientY - startY); onMove.apply(cur); };
      const up = () => {
        if (pid === null) return;
        try { h.releasePointerCapture(pid); } catch(_){}
        pid = null;
        h.classList.remove('dragging');
        doc.body.classList.remove(className + '-active-body');
        // A press that never moved applied nothing, so it stores nothing:
        // the start value is what the overlay measures, not what was chosen.
        if (moved) onCommit(cur);
        endSizing();
        win.removeEventListener('pointermove', mv);
        win.removeEventListener('pointerup', up);
        win.removeEventListener('pointercancel', up);
        h.removeEventListener('lostpointercapture', up);
      };
      win.addEventListener('pointermove', mv);
      win.addEventListener('pointerup', up);
      win.addEventListener('pointercancel', up);
      // A capture taken away (the handle detached, the browser reclaiming the
      // pointer) is a release that sends neither pointerup nor pointercancel.
      h.addEventListener('lostpointercapture', up);
      e.preventDefault();
    });
    h.addEventListener('keydown', e => {
      // getStart measures the talk; Tab or Space on the focused grip must
      // neither pay for that nor show the size line.
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      if (sizing) keySizing();
      // A key has no release, so only the hold can end its sizing: it is set
      // however the key went.
      try {
        const step = (e.shiftKey ? onMove.bigStep : onMove.smallStep) * (upGrows ? -1 : 1);
        let v = onMove.getStart();
        v = onMove.clamp(e.key === 'ArrowUp' ? v - step : v + step);
        onMove.apply(v); onCommit(v); e.preventDefault();
      } finally {
        if (sizing) keySizingDone();
      }
    });
    if (onReset) h.addEventListener('dblclick', () => { onReset(); });
    return h;
  }

  function resetSubsScale() {
    doc.documentElement.style.removeProperty(CSS_SUBS_H);
    doc.documentElement.style.removeProperty(CSS_SUBS_SCALE);
    _lastSubsH = NaN; _lastSubsScale = NaN;
    const vp = doc.getElementById('view-preview');
    if (vp) vp.removeAttribute('data-subs-tuned');
    try { storage.removeItem(keySubs()); } catch(_){}
  }

  // The fullscreen drag's arithmetic comes from sibling modules: require()d in
  // Node, globals set by their own <script src> in <head> in the browser.
  function fsDragLib() {
    if (typeof module !== 'undefined' && module.exports) {
      return Object.assign({
        videoBox: require('./cursor_idle').videoBox,
        BURN_GEOMETRY: require('./burn_geometry'),
      }, require('./fs_subs_scale'));
    }
    return { videoBox, BURN_GEOMETRY, fsScaleBand, fsBandLines, fsScaleForDrag };
  }

  // The "subtitles below" layout's own scale: one per device, not per talk —
  // it fits the screen, not the video — and never the burn's.
  const KEY_BELOW_SCALE = 'sy.fs_below_scale';
  const CSS_BELOW_SCALE = '--fs-below-scale';
  function belowLib() {
    if (typeof module !== 'undefined' && module.exports) return require('./fs_below_layout');
    return { belowScaleBand, belowScaleForDrag, BELOW_SCALE_MIN, BELOW_SCALE_MAX, BELOW_DEFAULT_LINES };
  }
  function applyBelowScale(v) { doc.documentElement.style.setProperty(CSS_BELOW_SCALE, String(v)); }
  function loadBelowScale() {
    const raw = (() => { try { return storage.getItem(KEY_BELOW_SCALE); } catch(_) { return null; } })();
    if (raw == null) return;
    const { BELOW_SCALE_MIN, BELOW_SCALE_MAX } = belowLib();
    applyBelowScale(loadNum(KEY_BELOW_SCALE, 1, BELOW_SCALE_MIN, BELOW_SCALE_MAX));
  }
  function resetBelowScale() {
    doc.documentElement.style.removeProperty(CSS_BELOW_SCALE);
    try { storage.removeItem(KEY_BELOW_SCALE); } catch(_){}
  }
  // The frame preview draws the band at a size of its own without storing
  // it; this puts the device's back.
  function restoreBelowScale() {
    doc.documentElement.style.removeProperty(CSS_BELOW_SCALE);
    loadBelowScale();
  }

  // Fullscreen: the band's top edge is a second handle on the SAME value the
  // embedded handle stores (px of value, PREVIEW_SUBS_DEF_PX = 1x), so the
  // next visit, the embedded overlay and the burn all read one scale.
  function installFsSubsHandle() {
    const el = doc.getElementById('fs-subs-resize');
    const overlay = doc.getElementById('subtitle-overlay');
    const view = doc.getElementById('view-preview');
    if (!el || !overlay || !view) return;
    const { videoBox, BURN_GEOMETRY, fsScaleBand, fsBandLines, fsScaleForDrag } = fsDragLib();
    const container = overlay.parentNode;
    // The band's height changes with every cue; its backdrop and the handle
    // ride this property. The border box: a video that only grows taller moves
    // the paddings and leaves the content as it was.
    new win.ResizeObserver(() => {
      // The backdrop eases to a new cue's height alone, which the render loop
      // has written by now; an easing under way is not stopped by this.
      overlay.classList.remove('fs-eases');
      container.style.setProperty('--fs-band-h', overlay.offsetHeight + 'px');
    }).observe(overlay, { box: 'border-box' });
    // The drag writes the embedded value without the embedded layout's
    // limit, which only that layout can measure. Leaving fullscreen
    // re-applies it — a native exit resizes the window and gets there anyway,
    // the CSS-only one does not.
    // Sizing measured in one layout means nothing in the next, so every
    // change of layout drops it — into fullscreen and out, to below and back —
    // a finger still on a grip included, which gets no pointerup on that
    // layout's terms. A class change within a layout leaves it: an embedded
    // handle sizes outside fullscreen. It goes first, as the embedded restore
    // must not run under a sizing that is over.
    let wasFs = view.classList.contains('fs-mode');
    let wasBelow = wasFs && view.getAttribute('data-fs-layout') === 'below';
    new win.MutationObserver(() => {
      const fs = view.classList.contains('fs-mode');
      const below = fs && isBelow();
      if (fs !== wasFs || below || wasBelow) dropSizing();
      if (!fs) maybeInstallResize();
      wasFs = fs;
      wasBelow = below;
    }).observe(view, { attributes: true, attributeFilter: ['class', 'data-fs-layout'] });

    let drag = null;
    const toPx = scale => scale * PREVIEW_SUBS_DEF_PX;
    const isBelow = () => view.classList.contains('fs-mode') && view.getAttribute('data-fs-layout') === 'below';
    // In the frame preview the size belongs to the render being set up, not
    // to this device: it is handed to the preview and the device's own key is
    // left alone. A reset is 100%, as it is in fullscreen.
    const isFramed = () => view.hasAttribute('data-fs-frame');
    // A share link's size is the sender's, drawn for this visit: dragging it
    // must not become this device's own size for its talks.
    const isShared = () => view.hasAttribute('data-share');
    const tellFrame = scale => view.dispatchEvent(new win.CustomEvent('sy:fs-frame-scale', { detail: { scale } }));
    // Below the video the handle moves a scale, not a height in px.
    function beginBelowDrag() {
      const { belowScaleBand, BELOW_SCALE_MIN, BELOW_SCALE_MAX, BELOW_DEFAULT_LINES } = belowLib();
      const containerW = container.clientWidth, containerH = container.clientHeight;
      const lines = parseInt(view.dataset.belowLines, 10) || BELOW_DEFAULT_LINES;
      const range = belowScaleBand(containerW, containerH, lines, BURN_GEOMETRY, BELOW_SCALE_MIN, BELOW_SCALE_MAX);
      const stored = parseFloat(doc.documentElement.style.getPropertyValue(CSS_BELOW_SCALE));
      drag = {
        below: true,
        startScale: clamp(range.min, isFinite(stored) ? stored : 1, range.max),
        lines, containerW, containerH, range,
        geometry: BURN_GEOMETRY,
        scaleMin: BELOW_SCALE_MIN, scaleMax: BELOW_SCALE_MAX,
        moved: false,
      };
      return drag.startScale;
    }
    function beginDrag() {
      if (isBelow()) return beginBelowDrag();
      const box = videoBox(container.getBoundingClientRect(), view.style.getPropertyValue('--preview-aspect'));
      const videoW = box.right - box.left, videoH = box.bottom - box.top;
      const range = fsScaleBand(videoW, videoH, BURN_GEOMETRY, PREVIEW_SUBS_SCALE_MIN, PREVIEW_SUBS_SCALE_MAX);
      const stored = parseFloat(doc.documentElement.style.getPropertyValue(CSS_SUBS_SCALE));
      drag = {
        // Where the font really is: a stored scale past the range draws at its end.
        startScale: clamp(range.min, isFinite(stored) ? stored : 1, range.max),
        // The size line is the talk's tallest block, so it is what follows
        // the hand; a band on screen taller still (a count the fallback face
        // got short) keeps its own edge under it.
        lines: Math.max(deps.fsTalkBand(),
          fsBandLines(overlay.offsetHeight, parseFloat(win.getComputedStyle(overlay).fontSize), videoH, BURN_GEOMETRY)),
        videoW, videoH, range,
        geometry: BURN_GEOMETRY,
        scaleMin: PREVIEW_SUBS_SCALE_MIN, scaleMax: PREVIEW_SUBS_SCALE_MAX,
        moved: false,
      };
      return toPx(drag.startScale);
    }
    makeDragHandle({
      el,
      id: 'fs-subs-resize',
      className: 'fs-subs-resize',
      titleKey: 'preview.resize_subs',
      upGrows: true,
      sizing: true,
      onMove: {
        getStart: beginDrag,
        compute: (_start, dy) => drag.below
          ? belowLib().belowScaleForDrag(Object.assign({}, drag, { dyUp: -dy }))
          : toPx(fsScaleForDrag(Object.assign({}, drag, { dyUp: -dy }))),
        // A press that never left its spot must change nothing: storing a
        // value is what turns the embedded overlay into its "tuned" look.
        apply: v => {
          const start = drag.below ? drag.startScale : toPx(drag.startScale);
          if (!drag.moved && v === start) return;
          drag.moved = true;
          if (drag.below) applyBelowScale(v);
          // A drag held through the exit goes on drawing the embedded block,
          // whose height only a layout of its own follows (a no-op in fullscreen).
          else { applySubsPx(v); deps.fsTalkBand(); embeddedTalkLines(); }
        },
        clamp: v => drag.below
          ? clamp(drag.range.min, v, drag.range.max)
          : clamp(toPx(drag.range.min), v, toPx(drag.range.max)),
        get smallStep() { return isBelow() ? 0.05 : 6; },
        get bigStep() { return isBelow() ? 0.15 : 18; },
      },
      onCommit: v => {
        if (!drag.moved || isShared()) return;
        if (!drag.below) saveNum(keySubs(), v);
        else if (isFramed()) tellFrame(v);
        else saveNum(KEY_BELOW_SCALE, v);
      },
      onReset: () => {
        if (isShared()) { if (isBelow()) applyBelowScale(1); else applySubsPx(toPx(1)); return; }
        if (!isBelow()) resetSubsScale();
        else if (isFramed()) { applyBelowScale(1); tellFrame(1); }
        else resetBelowScale();
      },
    });
  }

  // The sticky zone is the view header over the player, and both heights
  // move: the player's with the video, every cue and both handles, the
  // header's with the buttons sign-in and the mode show — so both are
  // observed, not read once. The header is only read here, for the pin:
  // --view-header-h has its one writer in js/sticky_offsets.js.
  // Pinned, a player taller than the window less this leaves the list nowhere
  // to show (a phone held sideways), so it scrolls away with the page instead.
  const LIST_ROOM_PX = 64;
  let chromeObserved = false;
  function trackChromeHeight(container) {
    const header = doc.querySelector('#view-preview .header');
    const sync = () => {
      const view = doc.getElementById('view-preview');
      if (!view || !view.classList.contains('active')) return;
      const headerH = header ? header.offsetHeight : 0;
      doc.documentElement.style.setProperty('--preview-chrome-h', container.offsetHeight + 'px');
      const fresh = doc.getElementById('freshness-bar');
      const pinned = (fresh ? fresh.offsetHeight : 0) + headerH + container.offsetHeight + LIST_ROOM_PX;
      if (pinned > win.innerHeight) view.setAttribute('data-chrome-pin', 'off');
      else view.removeAttribute('data-chrome-pin');
    };
    sync();
    if (chromeObserved) return;
    chromeObserved = true;
    new win.ResizeObserver(sync).observe(container);
    if (header) new win.ResizeObserver(sync).observe(header);
  }

  function ensurePreviewResizers() {
    const wrap    = doc.querySelector('#view-preview .video-wrap');
    const overlay = doc.getElementById('subtitle-overlay');
    if (!wrap || !overlay) return;
    trackChromeHeight(wrap.parentNode);

    if (!doc.getElementById('preview-player-resize')) {
      const h = makeDragHandle({
        id: 'preview-player-resize',
        className: 'preview-player-resize',
        titleKey: 'preview.resize_player',
        onMove: {
          getStart: () => {
            const cs = win.getComputedStyle(doc.documentElement).getPropertyValue('--preview-player-h').trim();
            const p = parseFloat(cs);
            const set = isFinite(p) ? p : loadNum(keyPlayer(), PREVIEW_PLAYER_DEF, PREVIEW_PLAYER_MIN, PREVIEW_PLAYER_MAX);
            // A narrow window draws the video lower than the value asks; from
            // the value, the first part of a drag up would change nothing seen.
            const drawn = wrap.offsetHeight / (win.innerHeight || 800) * 100;
            return drawn > 0 ? Math.min(set, drawn) : set;
          },
          compute: (start, dy) => clamp(PREVIEW_PLAYER_MIN, start + (dy / (win.innerHeight||800)) * 100, PREVIEW_PLAYER_MAX),
          apply: applyPlayerVh,
          clamp: v => clamp(PREVIEW_PLAYER_MIN, v, PREVIEW_PLAYER_MAX),
          smallStep: 2, bigStep: 6,
        },
        onCommit: v => saveNum(keyPlayer(), v),
        onReset: () => { applyPlayerVh(PREVIEW_PLAYER_DEF); saveNum(keyPlayer(), PREVIEW_PLAYER_DEF); },
      });
      wrap.parentNode.insertBefore(h, doc.getElementById('preview-speech-map').nextSibling);
    }

    if (!doc.getElementById('preview-subs-resize')) {
      const view = doc.getElementById('view-preview');
      const root = doc.documentElement.style;
      const { BURN_GEOMETRY } = fsDragLib();
      // The handle moves the letters; the block follows at the talk's line
      // count, held from the press as the slope the value moves at.
      let drag = null;
      const beginDrag = () => {
        const range = embeddedRange();
        const tuned = !!view && view.getAttribute('data-subs-tuned') === '1';
        const applied = parseFloat(root.getPropertyValue(CSS_SUBS_H));
        const start = tuned && isFinite(applied) ? clamp(range.min, applied, range.max) : 100;
        let measured;
        if (tuned || !view) measured = embeddedTalkLines();
        else {
          // What the block would take once tuned at value 100, the 32px it
          // draws now. Set and taken back within this handler, so nothing
          // paints in between: a press that never moves must leave the block
          // untouched. That includes the gap hold, which the layout releases.
          const blockH = view.style.getPropertyValue(CSS_BLOCK_H);
          const holdH = overlay.style.getPropertyValue('height');
          const holdPrio = overlay.style.getPropertyPriority('height');
          view.setAttribute('data-subs-tuned', '1');
          root.setProperty(CSS_SUBS_SCALE, String(100 / PREVIEW_SUBS_DEF_PX));
          try { measured = embeddedTalkLines(); } finally {
            view.removeAttribute('data-subs-tuned');
            root.removeProperty(CSS_SUBS_SCALE);
            if (blockH) view.style.setProperty(CSS_BLOCK_H, blockH);
            else view.style.removeProperty(CSS_BLOCK_H);
            if (holdH) overlay.style.setProperty('height', holdH, holdPrio);
          }
        }
        drag = { start, range, lines: Math.max(1, measured || 0), moved: false };
        return start;
      };
      const h = makeDragHandle({
        id: 'preview-subs-resize',
        className: 'preview-subs-resize',
        titleKey: 'preview.resize_subs',
        sizing: true,
        onMove: {
          getStart: beginDrag,
          compute: (_start, dy) => embeddedValueForDrag({
            startValue: drag.start, dy, lines: drag.lines, lineAdvance: BURN_GEOMETRY.lineAdvance, range: drag.range,
          }),
          // A press that never left its spot must change nothing: applying a
          // value is what tunes the block.
          apply: v => {
            if (!drag.moved && v === drag.start) return;
            drag.moved = true;
            // In a gap between cues the render loop holds the box at its last
            // height with an `important` inline height, which outranks the
            // block's own until the next cue releases it.
            overlay.style.removeProperty('height');
            applySubsPx(v);
            embeddedTalkLines();
          },
          clamp: v => { const range = embeddedRange(); return clamp(range.min, v, range.max); },
          // In value px: 12 is 3.84px of letters.
          smallStep: 12, bigStep: 32,
        },
        onCommit: v => { if (drag.moved) saveNum(keySubs(), v); },
        onReset: resetSubsScale,
      });
      overlay.parentNode.insertBefore(h, overlay.nextSibling);
    }

    // Subs only if the user set a size before; otherwise the overlay keeps
    // its default letters and its auto height.
    applyPlayerVh(loadNum(keyPlayer(), PREVIEW_PLAYER_DEF, PREVIEW_PLAYER_MIN, PREVIEW_PLAYER_MAX));
    // A grip held through a resize (a phone turned mid-drag) keeps what it
    // has applied: re-applying the stored value would snap it back, and the
    // un-tune branch would drop a first drag that has stored nothing yet. Only
    // a held pointer has: a key stores at once, so after one the restore is
    // the value it stored, or the next video's own.
    if (heldGrips.has(doc.getElementById('preview-subs-resize'))) return;
    const savedSubs = (() => { try { return storage.getItem(keySubs()); } catch(_) { return null; } })();
    if (savedSubs != null) {
      const stored = loadNum(keySubs(), PREVIEW_SUBS_DEF_PX, PREVIEW_SUBS_MIN_PX, PREVIEW_SUBS_MAX_PX);
      applySubsPx(Math.min(stored, embeddedRange().max), stored);
      embeddedTalkLines();
    } else {
      const vp = doc.getElementById('view-preview');
      if (vp) vp.removeAttribute('data-subs-tuned');
      doc.documentElement.style.removeProperty(CSS_SUBS_SCALE);
      _lastSubsH = NaN; _lastSubsScale = NaN;
    }
  }

  function maybeInstallResize() {
    const vp = doc.getElementById('view-preview');
    if (vp && vp.classList.contains('active') && !vp.classList.contains('fs-mode')) ensurePreviewResizers();
  }

  // The fullscreen handle is in the markup, so it is adopted once the document
  // is parsed. The embedded handles follow the view: re-installed on navigation
  // and resize, and once 400ms in as a fallback for showPreview()'s own call,
  // which is the deterministic trigger.
  function start() {
    loadBelowScale();
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', installFsSubsHandle);
    else installFsSubsHandle();
    win.addEventListener('hashchange', () => win.setTimeout(maybeInstallResize, 50));
    win.addEventListener('resize', () => win.setTimeout(maybeInstallResize, 50));
    win.setTimeout(maybeInstallResize, 400);
  }

  return { start, maybeInstallResize, applySubsPx, showBelowScale: applyBelowScale, restoreBelowScale };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    createPreviewResizers, previewTalkKey, embeddedLetterPx, embeddedValueRange, embeddedValueForDrag,
  };
}
