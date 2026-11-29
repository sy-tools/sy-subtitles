// The review screen's synced video player: the bar above the review grid, its
// splitter (#sync-player-resize), Follow, keyboard control and the per-video
// state it keeps in localStorage. A classic script loaded right before the
// page's inline script; it touches nothing at load, and everything it reads
// (reviewState, manifest, t, showToast, the js/video_player.js adapter) only
// once a caller has run init().

var SyncPlayer = (function() {
  var state = null;
  var btnSync = null;
  var bar = null;
  var mount = null;
  var resizeHandle = null;
  var persistTimer = null;
  var gridClickHandler = null;
  var resizePointerMove = null;
  var resizePointerUp = null;

  // Bar height in vh. The minimum mirrors the CSS media-query default
  // (desktop 25vh / mobile 22vh) so dragging never snaps the bar above
  // the rendered initial size on first interaction.
  var BAR_MAX_VH = 75;
  var BAR_MIN_DESKTOP_VH = 25;
  var BAR_MIN_MOBILE_VH = 22;
  function barMinVh() {
    return window.innerWidth <= 768 ? BAR_MIN_MOBILE_VH : BAR_MIN_DESKTOP_VH;
  }
  // > max smooth-scroll animation duration so trailing scroll events don't
  // fool onWindowScroll into pausing Follow on its own auto-scroll.
  var SCROLL_GUARD_MS = 1000;
  var SEEK_STEP_MS = 5000;

  function freshState(talkId, videoSlug) {
    return {
      open: false, followPaused: false,
      lastTime: 0, currentIdx: null, currentEnIdx: null,
      player: null, isAutoScrolling: false,
      talkId: talkId, videoSlug: videoSlug,
      // null = "use CSS default" (desktop 25vh / mobile 22vh) until first drag.
      barHeightVh: null,
      _rowsCacheSrc: null, _rowsCache: { uk: [], en: [] },
    };
  }

  function clampBarHeight(vh) {
    var min = barMinVh();
    if (typeof vh !== 'number' || !isFinite(vh)) return min;
    if (vh < min) return min;
    if (vh > BAR_MAX_VH) return BAR_MAX_VH;
    return vh;
  }

  function applyBarHeight(vh) {
    document.documentElement.style.setProperty('--sync-player-h', vh + 'vh');
  }

  function storageKey(talkId, videoSlug) {
    return 'sy.sync_player.' + talkId + '.' + videoSlug;
  }

  function loadPersisted(talkId, videoSlug) {
    try {
      var raw = localStorage.getItem(storageKey(talkId, videoSlug));
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function persistNow() {
    if (!state) return;
    try {
      var data = { open: state.open, lastTime: state.lastTime };
      if (state.barHeightVh != null) data.barHeightVh = state.barHeightVh;
      localStorage.setItem(storageKey(state.talkId, state.videoSlug), JSON.stringify(data));
    } catch (e) { /* quota / private mode — ignore */ }
  }

  function throttledPersist() {
    if (persistTimer) return;
    persistTimer = setTimeout(function() { persistTimer = null; persistNow(); }, 1000);
  }

  function cacheDom() {
    btnSync      = document.getElementById('btn-sync-player');
    bar          = document.getElementById('sync-player-bar');
    mount        = document.getElementById('sync-player-mount');
    resizeHandle = document.getElementById('sync-player-resize');
  }

  function clearMount() {
    if (!mount) return;
    while (mount.firstChild) mount.removeChild(mount.firstChild);
  }

  function videoHasPlayer(talkId, videoSlug) {
    var talk = (typeof reviewState !== 'undefined' && reviewState && reviewState.talk && reviewState.talk.id === talkId)
      ? reviewState.talk
      : (typeof manifest !== 'undefined' && manifest
          ? manifest.talks.find(function(t) { return t.id === talkId; })
          : null);
    if (!talk || !talk.videos) return false;
    var v = talk.videos.find(function(x) { return x.slug === videoSlug; });
    return !!(v && isPlayableSource(v.source));
  }

  // startMs: open the player at this position (the preview's, carried by the
  // Preview · Review switcher) instead of where this player was left.
  function init(talkId, videoSlug, startMs) {
    cacheDom();
    state = freshState(talkId, videoSlug);
    var saved = loadPersisted(talkId, videoSlug);
    var startAt = typeof startMs === 'number';
    if (startAt) state.lastTime = startMs;
    if (saved && typeof saved === 'object') {
      if (!startAt && typeof saved.lastTime === 'number' && saved.lastTime >= 0) {
        state.lastTime = saved.lastTime;
      }
      if (typeof saved.barHeightVh === 'number') {
        state.barHeightVh = clampBarHeight(saved.barHeightVh);
        applyBarHeight(state.barHeightVh);
      }
    }
    var grid = document.getElementById('review-grid');
    if (grid) {
      gridClickHandler = onGridClick;
      grid.addEventListener('click', gridClickHandler);
      grid.addEventListener('focusin', onGridFocusIn);
      grid.addEventListener('keydown', onGridKeydown);
    }
    if (resizeHandle) resizeHandle.addEventListener('pointerdown', onResizeStart);
    document.addEventListener('keydown', onGlobalKeydown);
    window.addEventListener('scroll', onWindowScroll, { passive: true });
    // Only expose the sync-player toggle when the current video actually
    // has a playable source. Without this check the button lingered with
    // stale "Hide video" text after switching to a video that has no
    // playable source at all.
    var playable = videoHasPlayer(talkId, videoSlug);
    if (btnSync) btnSync.style.display = playable ? '' : 'none';
    // Refresh the button label off the fresh state so stale text from a
    // previous video (e.g. "Hide video" after we tore down an open bar)
    // doesn't carry over.
    updateToggleBtn();
    // Defer one tick so the caller finishes populating reviewState before show() reads it.
    if (playable && (startAt || (saved && saved.open === true))) setTimeout(show, 0);
  }

  function destroy() {
    if (!state) return;
    // Flush any in-flight throttled persist before we tear down, so the
    // most recent lastTime / barHeightVh isn't lost on route leave.
    if (persistTimer) { clearTimeout(persistTimer); persistTimer = null; }
    persistNow();
    // DOM-level hide: remove the bar visually without touching state.open,
    // so the saved "open" flag survives the navigation away from review.
    if (bar) bar.setAttribute('hidden', '');
    if (state.player) {
      try { state.player.pause(); } catch (_) {}
      try { state.player.destroy(); } catch (_) {}
    }
    clearMount();
    var grid = document.getElementById('review-grid');
    if (grid && gridClickHandler) grid.removeEventListener('click', gridClickHandler);
    if (grid) grid.removeEventListener('focusin', onGridFocusIn);
    if (grid) grid.removeEventListener('keydown', onGridKeydown);
    gridClickHandler = null;
    if (resizeHandle) resizeHandle.removeEventListener('pointerdown', onResizeStart);
    if (resizePointerMove) document.removeEventListener('pointermove', resizePointerMove);
    if (resizePointerUp) {
      document.removeEventListener('pointerup', resizePointerUp);
      document.removeEventListener('pointercancel', resizePointerUp);
    }
    resizePointerMove = null;
    resizePointerUp = null;
    // Tear down any in-flight drag styles so a destroy mid-drag (e.g. user
    // navigates away while resizing) doesn't leave the global ns-resize
    // cursor + user-select:none stuck on body for the rest of the session.
    if (resizeHandle) resizeHandle.classList.remove('dragging');
    document.body.classList.remove('sync-player-resizing');
    document.removeEventListener('keydown', onGlobalKeydown);
    window.removeEventListener('scroll', onWindowScroll);
    // Reset the CSS var so the next talk/viewport falls back to the
    // media-query default instead of inheriting this talk's custom height.
    document.documentElement.style.removeProperty('--sync-player-h');
    state = null;
    if (btnSync) btnSync.style.display = 'none';
  }

  function onResizeStart(e) {
    if (!state) return;
    // Primary button only: secondary/middle clicks would otherwise start a
    // drag and then lose the release to the native context menu, stranding
    // body.sync-player-resizing globally.
    if (e.button !== 0) return;
    // Defensive: if a previous drag is still in flight (e.g. browser lost
    // pointerup because the window lost focus), tear it down before starting a new one.
    if (resizePointerMove) {
      document.removeEventListener('pointermove', resizePointerMove);
      document.removeEventListener('pointerup', resizePointerUp);
      document.removeEventListener('pointercancel', resizePointerUp);
      resizePointerMove = null;
      resizePointerUp = null;
      if (resizeHandle) resizeHandle.classList.remove('dragging');
      document.body.classList.remove('sync-player-resizing');
    }
    e.preventDefault();
    var pointerId = e.pointerId;
    // Pointer capture routes pointerup to the handle even if released off-screen.
    if (resizeHandle && resizeHandle.setPointerCapture) {
      try { resizeHandle.setPointerCapture(pointerId); } catch (_) {}
    }
    var startY = e.clientY;
    var vpH = window.innerHeight;
    // Start from the actual rendered height rather than state.barHeightVh,
    // because the initial state is null (CSS default) until the first drag.
    var startVh = state.barHeightVh != null
      ? state.barHeightVh
      : (bar.getBoundingClientRect().height / vpH) * 100;
    if (resizeHandle) resizeHandle.classList.add('dragging');
    document.body.classList.add('sync-player-resizing');
    var rafPending = false;
    resizePointerMove = function(ev) {
      if (!state) return;
      if (ev.pointerId !== pointerId) return;
      var dyVh = ((ev.clientY - startY) / vpH) * 100;
      state.barHeightVh = clampBarHeight(startVh + dyVh);
      // Coalesce DOM writes to one per animation frame regardless of
      // pointer event rate (~60–120 Hz on modern browsers).
      if (rafPending) return;
      rafPending = true;
      requestAnimationFrame(function() {
        rafPending = false;
        if (state) applyBarHeight(state.barHeightVh);
      });
    };
    resizePointerUp = function(ev) {
      if (ev && ev.pointerId !== pointerId) return;
      document.removeEventListener('pointermove', resizePointerMove);
      document.removeEventListener('pointerup', resizePointerUp);
      document.removeEventListener('pointercancel', resizePointerUp);
      resizePointerMove = null;
      resizePointerUp = null;
      if (resizeHandle) resizeHandle.classList.remove('dragging');
      document.body.classList.remove('sync-player-resizing');
      if (resizeHandle && resizeHandle.releasePointerCapture) {
        try { resizeHandle.releasePointerCapture(pointerId); } catch (_) {}
      }
      persistNow();
      // Resize is a deliberate action — re-engage Follow so the grid
      // snaps back to the current row in the new viewport geometry.
      resumeFollow();
    };
    document.addEventListener('pointermove', resizePointerMove);
    document.addEventListener('pointerup', resizePointerUp);
    document.addEventListener('pointercancel', resizePointerUp);
  }

  function toggle() { if (!state) return; state.open ? hide() : show(); }

  function mountPlayer() {
    var videos = (reviewState && reviewState.talk && reviewState.talk.videos) || [];
    if (videos.length === 0) {
      console.warn('[SyncPlayer] mountPlayer: reviewState.talk.videos missing or empty');
      return false;
    }
    var video = videos.find(function(v) { return v.slug === state.videoSlug; });
    if (!video) {
      console.warn('[SyncPlayer] mountPlayer: no video matches slug', state.videoSlug);
      return false;
    }
    var src = embedUrl(video.source);
    if (!src) {
      console.warn('[SyncPlayer] mountPlayer: video has no playable source', state.videoSlug);
      return false;
    }

    clearMount();
    var iframe = document.createElement('iframe');
    iframe.allow = 'autoplay; fullscreen';
    iframe.setAttribute('allowfullscreen', '');
    iframe.src = src;
    mount.appendChild(iframe);

    var p;
    try {
      p = createVideoPlayer(iframe, video.source);
      state.player = p;
      attachPoster(mount, p, video.source, { label: t('preview.play_video') });
      // Box the player in the video's own shape, so the letterbox is the
      // page's colour rather than the player's black (#sync-player-mount).
      p.getAspect().then(function(aspect) {
        if (aspect && state && state.player === p) mount.style.setProperty('--sync-aspect', aspect);
      }).catch(function() {});
      // A YouTube player loads its API first, and can fail after this returns
      // (or never answer: the adapter times ready out). A Vimeo player that
      // fails keeps the bar open on Vimeo's own error message in the iframe.
      if (p.provider === 'yt') p.ready().catch(function(e) {
        if (!state || state.player !== p) return;
        console.warn('[SyncPlayer] player failed to load:', e);
        try { p.destroy(); } catch (_) {}
        state.player = null;
        clearMount();
        if (bar) bar.setAttribute('hidden', '');
        failOpen();
        updateToggleBtn();
      });
      // Capture player identity so late events (after destroy+reinit) are ignored.
      p.on('timeupdate', function(data) {
        if (!state || state.player !== p) return;
        onTimeUpdate(data);
      });
      p.on('play', function() {
        if (!state || state.player !== p || !state.open) return;
        resumeFollow();
      });
      p.on('pause', function() {
        if (!state || state.player !== p || !state.open) return;
        pauseFollow();
      });
      if (state.lastTime > 0) {
        p.setCurrentTime(state.lastTime / 1000).catch(function(e) {
          console.warn('[SyncPlayer] resume setCurrentTime failed:', e);
        });
      }
      return true;
    } catch (e) {
      console.warn('[SyncPlayer] player init error:', e);
      if (p) { try { p.destroy(); } catch (_) {} }
      state.player = null;
      clearMount();
      return false;
    }
  }

  function failOpen() {
    if (!state) return;
    state.open = false;
    persistNow();
    if (typeof showToast === 'function') showToast(t('toast.player_unavailable'));
  }

  function updateToggleBtn() {
    if (!btnSync || !state) return;
    var key = state.open ? 'btn.hide_video' : 'btn.show_video';
    var titleKey = state.open ? 'title.hide_video' : 'title.show_video';
    btnSync.textContent = t(key);
    btnSync.title = t(titleKey);
    btnSync.setAttribute('data-i18n', key);
    btnSync.setAttribute('data-i18n-title', titleKey);
  }

  function show() {
    if (!state) return;
    if (!state.player && !mountPlayer()) { failOpen(); return; }
    if (bar) bar.removeAttribute('hidden');
    state.open = true;
    updateToggleBtn();
    persistNow();
  }

  function hide() {
    if (!state) return;
    if (bar) bar.setAttribute('hidden', '');
    state.open = false;
    if (state.player) { try { state.player.pause(); } catch (_) {} }
    updateToggleBtn();
    persistNow();
  }

  function pauseFollow() {
    if (!state || state.followPaused) return;
    state.followPaused = true;
  }

  function resumeFollow() {
    if (!state) return;
    state.followPaused = false;
    if (state.currentIdx != null && state.currentIdx >= 0) {
      var row = filteredRows('uk')[state.currentIdx];
      if (row && row.uk) {
        var target = findCellByMs('uk', row.uk.startMs);
        if (target) scrollRowIntoView(target);
      }
    }
  }

  function filteredRows(side) {
    var src = (reviewState && reviewState.alignedRows) || [];
    if (state._rowsCacheSrc !== src) {
      state._rowsCacheSrc = src;
      state._rowsCache = {
        uk: src.filter(function(r) { return r && r.uk; }),
        en: src.filter(function(r) { return r && r.en; }),
      };
    }
    return state._rowsCache[side];
  }

  function binarySearchByMs(rows, ms, side) {
    side = side || 'uk';
    if (!rows || rows.length === 0) return -1;
    if (!rows[0][side] || ms < rows[0][side].startMs) return -1;
    var lo = 0, hi = rows.length - 1, ans = -1;
    while (lo <= hi) {
      var mid = (lo + hi) >> 1;
      var r = rows[mid][side];
      if (r && r.startMs <= ms) { ans = mid; lo = mid + 1; }
      else hi = mid - 1;
    }
    return ans;
  }

  function onTimeUpdate(data) {
    if (!state) return;
    state.lastTime = Math.round((data && data.seconds || 0) * 1000);
    var ukIdx = binarySearchByMs(filteredRows('uk'), state.lastTime, 'uk');
    if (ukIdx !== state.currentIdx) highlightUkRow(ukIdx);
    var enIdx = binarySearchByMs(filteredRows('en'), state.lastTime, 'en');
    if (enIdx !== state.currentEnIdx) highlightEnRow(enIdx);
    throttledPersist();
  }

  function highlightUkRow(idx) {
    clearCurrentCell('uk');
    state.currentIdx = idx;
    if (idx < 0) return;
    var row = filteredRows('uk')[idx];
    if (!row || !row.uk) return;
    var target = findCellByMs('uk', row.uk.startMs);
    if (target) {
      target.classList.add('current');
      // Scroll is driven by the UK row (primary edit target); EN follows.
      if (!state.followPaused) scrollRowIntoView(target);
    }
  }

  function highlightEnRow(idx) {
    clearCurrentCell('en');
    state.currentEnIdx = idx;
    if (idx < 0) return;
    var row = filteredRows('en')[idx];
    if (!row || !row.en) return;
    var target = findCellByMs('en', row.en.startMs);
    if (target) target.classList.add('current');
  }

  function clearCurrentCell(side) {
    var prev = document.querySelector('#review-grid .cell.' + side + '.current');
    if (prev) prev.classList.remove('current');
  }

  function scrollRowIntoView(el) {
    // Swallow scroll events caused by smooth scrollTo so onWindowScroll
    // doesn't misread auto-scroll as user intent and pause Follow.
    state.isAutoScrolling = true;
    // Account for the sticky sync-player-bar AND the sticky freshness-bar /
    // view-header sitting above it: native scrollIntoView({block:'center'})
    // centers relative to the whole viewport and leaves the row behind the
    // bar. Compute an ABSOLUTE target scroll position (idempotent across
    // mid-animation re-entries) that puts the row's center in the middle
    // of the area visible BELOW the bar. Use bar.bottom (viewport-space
    // y-coordinate) rather than bar.height — at max bar height on a tall
    // page, the ~80px gap between the viewport top and the bar's top is
    // large enough that height alone would leave the row visually above
    // the bar bottom.
    var barBottom = 0;
    if (bar && !bar.hasAttribute('hidden')) {
      barBottom = bar.getBoundingClientRect().bottom;
    }
    var rect = el.getBoundingClientRect();
    var absRowCenter = rect.top + rect.height / 2 + window.scrollY;
    var visibleH = Math.max(1, window.innerHeight - barBottom);
    var targetViewportCenter = barBottom + visibleH / 2;
    var targetScrollY = Math.max(0, absRowCenter - targetViewportCenter);
    try { window.scrollTo({ top: targetScrollY, behavior: 'smooth' }); }
    catch (e) { window.scrollTo(0, targetScrollY); }
    // Prefer the scrollend event (Chrome 114+, Firefox 109+, Safari 17+)
    // so the guard releases exactly when the smooth animation finishes;
    // fall back to a generous timeout for older browsers / cases where
    // the animation is interrupted before scrollend fires.
    var clearGuard = function() {
      window.removeEventListener('scrollend', clearGuard);
      if (state) state.isAutoScrolling = false;
    };
    window.addEventListener('scrollend', clearGuard, { once: true });
    setTimeout(clearGuard, SCROLL_GUARD_MS);
  }

  function findCellByMs(side, ms) {
    return document.querySelector('#review-grid .cell.' + side + '[data-ms-start="' + ms + '"]');
  }

  function seekTo(ms) {
    if (!state || !state.player) return;
    // Clear pause state synchronously: the next timeupdate after the seek
    // will call highlightUkRow → scrollRowIntoView with the new row, so we
    // intentionally do NOT scroll the OLD row here (avoids a brief flash).
    state.followPaused = false;
    var p = state.player;
    p.setCurrentTime(ms / 1000).catch(function(e) {
      console.warn('[SyncPlayer] seekTo failed:', ms, e);
    });
  }

  // For a caller outside the grid. A player not mounted yet starts at `ms`
  // the way it resumes a saved position, since it cannot be seeked before.
  function seek(ms) {
    if (!state) return;
    state.lastTime = ms;
    if (!state.player) { show(); return; }
    if (!state.open) show();
    seekTo(ms);
  }

  function onGridClick(e) {
    if (!state || !state.player) return;
    if (e.target.closest('.cell-text')) return;
    var isLabel = !!e.target.closest('.cell-label');
    var cell = e.target.closest('.cell');
    if (!cell) return;
    if (!isLabel && !cell.classList.contains('en')) return;
    var ms = Number(cell.dataset.msStart);
    if (Number.isNaN(ms)) return;
    seekTo(ms);
  }

  function onGridFocusIn(e) {
    if (!state || !state.open) return;
    if (!e.target.matches || !e.target.matches('.cell-text')) return;
    pauseFollow();
    if (state.player) { try { state.player.pause(); } catch (_) {} }
  }

  function onGridKeydown(e) {
    if (!state || !state.open) return;
    if (e.key !== 'Enter') return;
    if (e.isComposing || e.keyCode === 229) return;
    if (!e.target.matches || !e.target.matches('.cell-text')) return;
    e.preventDefault();
    e.target.blur();
    resumeFollow();
    if (state.player) { try { state.player.play(); } catch (_) {} }
  }

  function togglePlayPause() {
    if (!state || !state.player) return;
    var p = state.player;
    p.getPaused().then(function(paused) {
      if (!state || state.player !== p) return;
      return paused ? p.play() : p.pause();
    }).catch(function(e) {
      // Most often a browser autoplay-policy NotAllowedError on play().
      // Log so it's visible in devtools; don't toast (Space is hit often).
      console.warn('[SyncPlayer] togglePlayPause:', e);
    });
  }

  function onGlobalKeydown(e) {
    if (!state || !state.open) return;
    var ae = document.activeElement;
    // Space/k yield to any focusable control (e.g. mode select); arrows/Esc yield only to text inputs.
    if (e.key === ' ' || e.key === 'k') {
      if (ae && ae.matches && ae.matches('input, select, textarea, button, [contenteditable]')) return;
    } else {
      if (ae && ae.matches && ae.matches('input, textarea, [contenteditable]')) return;
    }
    switch (e.key) {
      case ' ':
      case 'k':
        e.preventDefault();
        togglePlayPause();
        break;
      case 'ArrowLeft':
      case 'j':
        e.preventDefault();
        seekTo(Math.max(0, state.lastTime - SEEK_STEP_MS));
        break;
      case 'ArrowRight':
      case 'l':
        e.preventDefault();
        seekTo(state.lastTime + SEEK_STEP_MS);
        break;
      case 'Escape':
        e.preventDefault();
        hide();
        break;
    }
  }

  function onWindowScroll() {
    if (!state || !state.open) return;
    if (state.isAutoScrolling || state.followPaused) return;
    pauseFollow();
  }

  function invalidateHighlight() {
    if (!state) return;
    // Clear live DOM markers as well — callers can rely on a clean slate
    // even without a full grid rebuild.
    clearCurrentCell('uk');
    clearCurrentCell('en');
    state.currentIdx = null;
    state.currentEnIdx = null;
  }

  return {
    init: init, destroy: destroy, toggle: toggle,
    show: show, hide: hide, seek: seek,
    invalidateHighlight: invalidateHighlight,
    isActive: function() { return state !== null; },
    isOpen: function() { return state ? !!state.open : false; },
    currentVideoSlug: function() { return state ? state.videoSlug : null; },
    currentTimeMs: function() { return state ? state.lastTime : null; },
    _binarySearchByMs: binarySearchByMs,
    _isFollowPaused: function() { return state ? state.followPaused : false; },
  };
})();
