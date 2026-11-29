// The preview screen's resize handles: player height, embedded subtitle height,
// and the top edge of the fullscreen subtitle band. A classic script at the top
// of <body>: it runs before the markup it measures exists, hence the
// DOMContentLoaded wait and window.maybeInstallResize for showPreview().

(function(){
  // --- Preview player + subtitles resize ---
  // Two drag handles under the preview chrome:
  //   1) Player height (width follows aspect ratio)
  //   2) Subtitle overlay height
  // Both persist per-talk so returning to the same video keeps your layout.
  const PREVIEW_PLAYER_MIN = 18, PREVIEW_PLAYER_MAX = 88, PREVIEW_PLAYER_DEF = 54; // vh
  const PREVIEW_SUBS_MIN_PX = 60, PREVIEW_SUBS_MAX_PX = 720, PREVIEW_SUBS_DEF_PX = 120;

  const previewTalkKey = () => {
    const hash = location.hash || '';
    const m = hash.match(/^#\/preview\/([^/]+)\/([^/?#]+)/);
    return m ? m[1] + '.' + m[2] : '__default';
  };
  const keyPlayer = () => 'sy.preview_player.'   + previewTalkKey();
  const keySubs   = () => 'sy.preview_subs_h.'   + previewTalkKey();

  const clamp = (min, v, max) => Math.max(min, Math.min(max, v));

  const CSS_PLAYER_H = '--preview-player-h';
  const CSS_SUBS_H = '--preview-subs-h';
  const CSS_SUBS_SCALE = '--preview-subs-scale';

  function loadNum(k, def, min, max) {
    try {
      const raw = localStorage.getItem(k);
      if (!raw) return def;
      const v = parseFloat(raw);
      if (!isFinite(v)) return def;
      return clamp(min, v, max);
    } catch(_) { return def; }
  }
  function saveNum(k, v) { try { localStorage.setItem(k, String(v)); } catch(_){} }

  function applyPlayerVh(v) { document.documentElement.style.setProperty(CSS_PLAYER_H, v + 'vh'); }
  // Scale bounds for fs-mode: 0.5× to 4× of the video-width baseline (the
  // font itself stops at the burn's FONT_RATIO_MAX of the video height, see
  // components.css). 120px is the embedded default → scale 1.0.
  const PREVIEW_SUBS_SCALE_MIN = 0.5;
  const PREVIEW_SUBS_SCALE_MAX = 4;
  let _lastSubsH = NaN, _lastSubsScale = NaN;
  // `scaleFromPx` is the value the scale is read from when it is not `v`: the
  // embedded overlay's height is held to what its own width allows, and that
  // limit must not reach the scale fullscreen and the burn draw with.
  function applySubsPx(v, scaleFromPx) {
    // Reject non-finite input: writing "NaNpx" silently re-creates the
    // "tiny on fullscreen" bug: the fullscreen band's font-size multiplies
    // by the scale, turns invalid, and drops to the inherited size.
    if (!Number.isFinite(v)) {
      console.warn('[preview] applySubsPx ignored non-finite value:', v);
      return;
    }
    const root = document.documentElement.style;
    const scalePx = Number.isFinite(scaleFromPx) ? scaleFromPx : v;
    const scale = clamp(PREVIEW_SUBS_SCALE_MIN, scalePx / PREVIEW_SUBS_DEF_PX, PREVIEW_SUBS_SCALE_MAX);
    // Skip cascade work on no-op drag pixels — at the clamp boundaries
    // (e.g. h ≥ 480) every mousemove would rewrite the same scale value.
    if (v !== _lastSubsH) { root.setProperty(CSS_SUBS_H, v + 'px'); _lastSubsH = v; }
    if (scale !== _lastSubsScale) { root.setProperty(CSS_SUBS_SCALE, String(scale)); _lastSubsScale = scale; }
    const vp = document.getElementById('view-preview');
    if (vp && vp.getAttribute('data-subs-tuned') !== '1') vp.setAttribute('data-subs-tuned', '1');
  }

  // The max useful subtitle height is whatever lets the font grow to the
  // width-limited ceiling — pulling higher just adds whitespace. Compute
  // it from the live overlay width so we stop drag-resize exactly there.
  function computeSubsMaxPx() {
    const overlay = document.getElementById('subtitle-overlay');
    const w = overlay ? overlay.clientWidth : 960;
    // width_term = (w - padding 48) / 15.3  (see CSS)
    const widthFont = Math.max(24, (w - 48) / 15.3);
    // height_term = h * 0.32 → h = font / 0.32; add padding + small buffer.
    const h = Math.ceil(widthFont / 0.32) + 40;
    return clamp(PREVIEW_SUBS_MIN_PX, h, PREVIEW_SUBS_MAX_PX);
  }

  // `el` adopts an element already in the markup instead of creating one.
  // `upGrows` is for a handle on a TOP edge, where ArrowUp enlarges.
  function makeDragHandle({id, className, titleKey, onMove, onCommit, onReset, el, upGrows}) {
    const h = el || document.createElement('div');
    h.id = id;
    h.className = className;
    h.setAttribute('role','separator');
    h.setAttribute('aria-orientation','horizontal');
    // Carry the i18n keys so translatePage() re-translates the tooltip/label on
    // a UI-language toggle — the handle is built imperatively, not from markup.
    h.setAttribute('data-i18n-title', titleKey);
    h.setAttribute('data-i18n-aria-label', titleKey);
    h.setAttribute('aria-label', t(titleKey));
    h.title = t(titleKey);
    h.tabIndex = 0;
    let pid = null, startY = 0, startVal = 0, cur = 0, moved = false;
    h.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      startY = e.clientY;
      startVal = onMove.getStart();
      cur = startVal;
      moved = false;
      pid = e.pointerId;
      try { h.setPointerCapture(pid); } catch(_){}
      h.classList.add('dragging');
      document.body.classList.add(className + '-active-body');
      const mv = ev => { moved = true; cur = onMove.compute(startVal, ev.clientY - startY); onMove.apply(cur); };
      const up = () => {
        if (pid === null) return;
        try { h.releasePointerCapture(pid); } catch(_){}
        pid = null;
        h.classList.remove('dragging');
        document.body.classList.remove(className + '-active-body');
        // A press that never moved applied nothing, so it stores nothing:
        // the start value is what the overlay measures, not what was chosen.
        if (moved) onCommit(cur);
        window.removeEventListener('pointermove', mv);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
      };
      window.addEventListener('pointermove', mv);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
      e.preventDefault();
    });
    h.addEventListener('keydown', e => {
      const step = (e.shiftKey ? onMove.bigStep : onMove.smallStep) * (upGrows ? -1 : 1);
      let v = onMove.getStart();
      if (e.key === 'ArrowUp')   { v = onMove.clamp(v - step); onMove.apply(v); onCommit(v); e.preventDefault(); }
      if (e.key === 'ArrowDown') { v = onMove.clamp(v + step); onMove.apply(v); onCommit(v); e.preventDefault(); }
    });
    if (onReset) h.addEventListener('dblclick', () => { onReset(); });
    return h;
  }

  function resetSubsScale() {
    document.documentElement.style.removeProperty(CSS_SUBS_H);
    document.documentElement.style.removeProperty(CSS_SUBS_SCALE);
    _lastSubsH = NaN; _lastSubsScale = NaN;
    const vp = document.getElementById('view-preview');
    if (vp) vp.removeAttribute('data-subs-tuned');
    try { localStorage.removeItem(keySubs()); } catch(_){}
  }

  // Fullscreen: the band's top edge is a second handle on the SAME value the
  // embedded handle stores (a height in px, PREVIEW_SUBS_DEF_PX = 1x), so the
  // next visit, the embedded overlay and the burn all read one scale.
  function installFsSubsHandle() {
    const el = document.getElementById('fs-subs-resize');
    const overlay = document.getElementById('subtitle-overlay');
    const view = document.getElementById('view-preview');
    if (!el || !overlay || !view) return;
    const container = overlay.parentNode;
    // The band's height changes with every cue and eases between them; the
    // handle's CSS rides this property rather than guess at either.
    new ResizeObserver(() => {
      container.style.setProperty('--fs-band-h', overlay.offsetHeight + 'px');
    }).observe(overlay);
    // The drag writes the embedded overlay's height without the embedded
    // layout's limit, which only that layout can measure. Leaving fullscreen
    // re-applies it — a native exit resizes the window and gets there anyway,
    // the CSS-only one does not.
    new MutationObserver(() => {
      if (!view.classList.contains('fs-mode')) maybeInstallResize();
    }).observe(view, { attributes: true, attributeFilter: ['class'] });

    let drag = null;
    const toPx = scale => scale * PREVIEW_SUBS_DEF_PX;
    function beginDrag() {
      const box = videoBox(container.getBoundingClientRect(), view.style.getPropertyValue('--preview-aspect'));
      const videoW = box.right - box.left, videoH = box.bottom - box.top;
      const range = fsScaleBand(videoW, videoH, BURN_GEOMETRY, PREVIEW_SUBS_SCALE_MIN, PREVIEW_SUBS_SCALE_MAX);
      const stored = parseFloat(document.documentElement.style.getPropertyValue(CSS_SUBS_SCALE));
      drag = {
        // Where the font really is: a stored scale past the range draws at its end.
        startScale: clamp(range.min, isFinite(stored) ? stored : 1, range.max),
        lines: fsBandLines(overlay.offsetHeight, parseFloat(getComputedStyle(overlay).fontSize), videoH, BURN_GEOMETRY),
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
      onMove: {
        getStart: beginDrag,
        compute: (_start, dy) => toPx(fsScaleForDrag(Object.assign({}, drag, { dyUp: -dy }))),
        // A press that never left its spot must change nothing: storing a
        // value is what turns the embedded overlay into its "tuned" look.
        apply: v => {
          if (!drag.moved && v === toPx(drag.startScale)) return;
          drag.moved = true;
          applySubsPx(v);
        },
        clamp: v => clamp(toPx(drag.range.min), v, toPx(drag.range.max)),
        smallStep: 6, bigStep: 18,
      },
      onCommit: v => { if (drag.moved) saveNum(keySubs(), v); },
      onReset: resetSubsScale,
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', installFsSubsHandle);
  else installFsSubsHandle();

  function ensurePreviewResizers() {
    const wrap    = document.querySelector('#view-preview .video-wrap');
    const overlay = document.getElementById('subtitle-overlay');
    if (!wrap || !overlay) return;

    // Player handle: between wrap and overlay
    if (!document.getElementById('preview-player-resize')) {
      const h = makeDragHandle({
        id: 'preview-player-resize',
        className: 'preview-player-resize',
        titleKey: 'preview.resize_player',
        onMove: {
          getStart: () => {
            const cs = getComputedStyle(document.documentElement).getPropertyValue('--preview-player-h').trim();
            const p = parseFloat(cs);
            return isFinite(p) ? p : loadNum(keyPlayer(), PREVIEW_PLAYER_DEF, PREVIEW_PLAYER_MIN, PREVIEW_PLAYER_MAX);
          },
          compute: (start, dy) => clamp(PREVIEW_PLAYER_MIN, start + (dy / (window.innerHeight||800)) * 100, PREVIEW_PLAYER_MAX),
          apply: applyPlayerVh,
          clamp: v => clamp(PREVIEW_PLAYER_MIN, v, PREVIEW_PLAYER_MAX),
          smallStep: 2, bigStep: 6,
        },
        onCommit: v => saveNum(keyPlayer(), v),
        onReset: () => { applyPlayerVh(PREVIEW_PLAYER_DEF); saveNum(keyPlayer(), PREVIEW_PLAYER_DEF); },
      });
      wrap.parentNode.insertBefore(h, wrap.nextSibling);
    }

    // Subs handle: between overlay and controls
    if (!document.getElementById('preview-subs-resize')) {
      const h = makeDragHandle({
        id: 'preview-subs-resize',
        className: 'preview-subs-resize',
        titleKey: 'preview.resize_subs',
        onMove: {
          getStart: () => {
            // Prefer the live overlay height so first drag picks up the
            // visual reality, even if no CSS var has been set yet.
            const h = overlay.offsetHeight;
            const max = computeSubsMaxPx();
            return clamp(PREVIEW_SUBS_MIN_PX, h || loadNum(keySubs(), PREVIEW_SUBS_DEF_PX, PREVIEW_SUBS_MIN_PX, max), max);
          },
          compute: (start, dy) => clamp(PREVIEW_SUBS_MIN_PX, start + dy, computeSubsMaxPx()),
          apply: applySubsPx,
          clamp: v => clamp(PREVIEW_SUBS_MIN_PX, v, computeSubsMaxPx()),
          smallStep: 12, bigStep: 32,
        },
        onCommit: v => saveNum(keySubs(), v),
        onReset: resetSubsScale,
      });
      overlay.parentNode.insertBefore(h, overlay.nextSibling);
    }

    // Apply stored values — but subs ONLY if the user actually set a
    // custom height before. Otherwise keep the original auto-height +
    // 40px behavior.
    applyPlayerVh(loadNum(keyPlayer(), PREVIEW_PLAYER_DEF, PREVIEW_PLAYER_MIN, PREVIEW_PLAYER_MAX));
    const savedSubs = (() => { try { return localStorage.getItem(keySubs()); } catch(_) { return null; } })();
    if (savedSubs != null) {
      const stored = loadNum(keySubs(), PREVIEW_SUBS_DEF_PX, PREVIEW_SUBS_MIN_PX, PREVIEW_SUBS_MAX_PX);
      applySubsPx(Math.min(stored, computeSubsMaxPx()), stored);
    } else {
      const vp = document.getElementById('view-preview');
      if (vp) vp.removeAttribute('data-subs-tuned');
      document.documentElement.style.removeProperty(CSS_SUBS_SCALE);
      _lastSubsH = NaN; _lastSubsScale = NaN;
    }

    // Measure the view header + freshness bar so the sticky top offset is
    // always correct (values change with language toggle, mobile wrap, etc.).
    const fresh = document.getElementById('freshness-bar');
    const header = document.querySelector('#view-preview .header');
    if (fresh)  document.documentElement.style.setProperty('--freshness-h',    fresh.offsetHeight + 'px');
    if (header) document.documentElement.style.setProperty('--view-header-h',  header.offsetHeight + 'px');
  }

  function maybeInstallResize() {
    const vp = document.getElementById('view-preview');
    if (vp && vp.classList.contains('active') && !vp.classList.contains('fs-mode')) ensurePreviewResizers();
  }
  window.addEventListener('hashchange', () => setTimeout(maybeInstallResize, 50));
  window.addEventListener('resize', () => setTimeout(maybeInstallResize, 50));
  setTimeout(maybeInstallResize, 400);
  // Deterministic trigger: showPreview() calls this once the view is active and
  // its DOM is rendered, so the handles don't depend on the 400ms timer winning
  // the race against the page load (slow connections / extra <script> latency).
  window.maybeInstallResize = maybeInstallResize;
})();
