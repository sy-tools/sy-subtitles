// The review screen's synced video player: the bar above the review grid, its
// splitter (#sync-player-resize), Follow, keyboard control and the per-video
// state it keeps in storage.
//
// js/sync_player_init.js makes the one instance, the global SyncPlayer, right
// after this module. Making it reads nothing: every dep is reached only once a
// caller has run init(), by when js/app.js, loaded later, has defined it.

// deps:
//   document, window — the page; the window gives innerWidth/innerHeight,
//     scrollY, scrollTo, the scroll events, setTimeout/clearTimeout,
//     requestAnimationFrame and performance.now().
//   storage — a localStorage, or null where the browser refuses one: every
//     read and write is guarded, and a refusal saves nothing.
//   reviewTalk() — the talk the review screen holds, or null.
//   alignedRows() — that screen's aligned rows: the same array until the app
//     replaces it, since the per-side filter is cached on its identity.
//   manifestTalks() — the manifest's talks, or null before it has loaded.
//   markSpoken(ms) — marks the words being said at that time in the grid, or
//     takes the mark off for null. Returns {uk, en}: the Ranges of the words the
//     voice is at in each column, one in each cell its subtitle runs through, in
//     a silence those of the last words it said.
//   wordStartMs(event) — for a click on an EN cell, when to play from to hear the
//     word clicked, or null for a click on no word.
//   changed() — told each time the bar opens or closes, and each time the player
//     tells where it is or how long the recording is.
//   t(key) — the i18n message for a key.
//   showToast(message) — takes that message.
//   createVideoPlayer(iframe, source), attachPoster(container, player, source,
//     env) — js/video_player.js, which reaches the provider SDKs on the page.
function createSyncPlayer(deps) {
  var doc = deps.document;
  var win = deps.window;
  var storage = deps.storage;
  var t = deps.t;

  var state = null;
  var btnSync = null;
  // init()'s deferred reopen: bound to the video it was set for, so a switch or
  // a leave within the tick drops it instead of opening another video.
  var showTimer = null;
  var bar = null;
  var mount = null;
  var resizeHandle = null;
  var persistTimer = null;
  var restTimer = null;
  var scrollGuard = null;
  var gridClickHandler = null;
  var resizePointerMove = null;
  var resizePointerUp = null;

  // Bar height in vh. The minimum mirrors the CSS default (--sync-player-h in
  // tokens.css, a phone's in components.css) so a first drag never snaps the bar
  // above its rendered size.
  var BAR_MAX_VH = 75;
  var BAR_MIN_DESKTOP_VH = 25;
  var BAR_MIN_MOBILE_VH = 22;
  function barMinVh() {
    return win.innerWidth <= 768 ? BAR_MIN_MOBILE_VH : BAR_MIN_DESKTOP_VH;
  }
  // How long an auto-scroll is taken to be on its way with no end told: older
  // Safaris tell of none, and take 0.2s. A page still moving then is waited for:
  // a long scroll takes 1.5s in Chromium.
  var SCROLL_GUARD_MS = 1000;
  // A smooth scroll moves the page by the third frame after it is asked for, in
  // every browser.
  var FRAMES_STILL = 6;
  // A turn of the wheel and a move of the page are told of in every frame, on a
  // slow machine in every fifth. With none told for longer than this the page is
  // at rest, and what comes next is another move.
  var AT_REST_MS = 200;
  // A trackpad's flick carries the page on for so long after the fingers have
  // left it.
  var GLIDE_MS = 1500;
  var SEEK_STEP_MS = 5000;
  // How far into the recording the old time goes on being told after a seek, at
  // most. While the video buffers it stands still, and by the clock that lasts
  // over a second and a half.
  var SEEK_LANDS_WITHIN_MS = 1000;

  function videoLib() {
    if (typeof module !== 'undefined' && module.exports) return require('./video_player');
    return { isPlayableSource: isPlayableSource, embedUrl: embedUrl, PLAYER_ALLOW: PLAYER_ALLOW };
  }

  function freshState(talkId, videoSlug) {
    return {
      open: false, followPaused: false,
      lastTime: 0, lengthMs: null, currentIdx: null, currentEnIdx: null,
      player: null, isAutoScrolling: false, isResizing: false, layoutsUntold: 0,
      toldScrollY: win.scrollY,
      // When the viewer last asked for Follow: by play, a seek, Enter after a
      // correction, the splitter let go, the window given another size.
      askedAt: 0,
      // The first and the last step told of the viewer's last move of the page.
      move: { since: -Infinity, last: -Infinity },
      // {fromMs, toMs} of a seek until the player tells of it.
      seek: null,
      // Set while the page is held still after a click on a word: {wasInSight, width}.
      wordHold: null,
      // The text selected as the mouse was last pressed over the grid.
      selectedAtPress: '',
      talkId: talkId, videoSlug: videoSlug,
      // null = the CSS default until the first drag.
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
    doc.documentElement.style.setProperty('--sync-player-h', vh + 'vh');
  }

  function storageKey(talkId, videoSlug) {
    return 'sy.sync_player.' + talkId + '.' + videoSlug;
  }

  function loadPersisted(talkId, videoSlug) {
    try {
      var raw = storage.getItem(storageKey(talkId, videoSlug));
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function persistNow() {
    if (!state) return;
    try {
      var data = { open: state.open, lastTime: state.lastTime };
      if (state.barHeightVh != null) data.barHeightVh = state.barHeightVh;
      storage.setItem(storageKey(state.talkId, state.videoSlug), JSON.stringify(data));
    } catch (e) { /* quota / private mode — ignore */ }
  }

  function throttledPersist() {
    if (persistTimer) return;
    persistTimer = win.setTimeout(function() { persistTimer = null; persistNow(); }, 1000);
  }

  function cacheDom() {
    btnSync      = doc.getElementById('btn-sync-player');
    bar          = doc.getElementById('sync-player-bar');
    mount        = doc.getElementById('sync-player-mount');
    resizeHandle = doc.getElementById('sync-player-resize');
  }

  function clearMount() {
    if (!mount) return;
    while (mount.firstChild) mount.removeChild(mount.firstChild);
  }

  function videoHasPlayer(talkId, videoSlug) {
    var reviewTalk = deps.reviewTalk();
    var talk;
    if (reviewTalk && reviewTalk.id === talkId) {
      talk = reviewTalk;
    } else {
      var talks = deps.manifestTalks();
      talk = talks ? talks.find(function(t) { return t.id === talkId; }) : null;
    }
    if (!talk || !talk.videos) return false;
    var v = talk.videos.find(function(x) { return x.slug === videoSlug; });
    return !!(v && videoLib().isPlayableSource(v.source));
  }

  // startMs: open the player at this position (the preview's, carried by the
  // Preview · Review switcher) instead of where this player was left.
  function init(talkId, videoSlug, startMs) {
    if (showTimer) { win.clearTimeout(showTimer); showTimer = null; }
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
    var grid = doc.getElementById('review-grid');
    if (grid) {
      gridClickHandler = onGridClick;
      grid.addEventListener('click', gridClickHandler);
      grid.addEventListener('mousedown', onGridPress);
      grid.addEventListener('focusin', onGridFocusIn);
      grid.addEventListener('keydown', onGridKeydown);
    }
    if (resizeHandle) resizeHandle.addEventListener('pointerdown', onResizeStart);
    doc.addEventListener('keydown', onGlobalKeydown);
    win.addEventListener('scroll', onWindowScroll, { passive: true });
    win.addEventListener('wheel', onWheel, { passive: true });
    win.addEventListener('resize', onWindowResize);
    win.addEventListener('touchmove', onViewerScroll, { passive: true });
    var playable = videoHasPlayer(talkId, videoSlug);
    if (btnSync) btnSync.style.display = playable ? '' : 'none';
    // Off the fresh state, so a previous video's "Hide video" doesn't carry over.
    updateToggleBtn();
    // Defer one tick so the caller finishes populating reviewState before show() reads it.
    if (playable && (startAt || (saved && saved.open === true))) {
      showTimer = win.setTimeout(function() { showTimer = null; show(); }, 0);
    }
  }

  function destroy() {
    if (!state) return;
    if (persistTimer) { win.clearTimeout(persistTimer); persistTimer = null; }
    win.clearTimeout(restTimer);
    // Left before the reopen ran: the player is still meant to be open, and
    // saving the fresh closed state would forget that.
    if (showTimer) { win.clearTimeout(showTimer); showTimer = null; state.open = true; }
    persistNow();
    // Not hide(): state.open must stay as saved across the navigation away.
    if (bar) bar.setAttribute('hidden', '');
    if (state.player) {
      try { state.player.pause(); } catch (_) {}
      try { state.player.destroy(); } catch (_) {}
    }
    deps.markSpoken(null);
    clearMount();
    var grid = doc.getElementById('review-grid');
    if (grid && gridClickHandler) grid.removeEventListener('click', gridClickHandler);
    if (grid) grid.removeEventListener('mousedown', onGridPress);
    if (grid) grid.removeEventListener('focusin', onGridFocusIn);
    if (grid) grid.removeEventListener('keydown', onGridKeydown);
    gridClickHandler = null;
    if (resizeHandle) resizeHandle.removeEventListener('pointerdown', onResizeStart);
    if (resizePointerMove) doc.removeEventListener('pointermove', resizePointerMove);
    if (resizePointerUp) {
      doc.removeEventListener('pointerup', resizePointerUp);
      doc.removeEventListener('pointercancel', resizePointerUp);
    }
    resizePointerMove = null;
    resizePointerUp = null;
    // A destroy mid-drag must not leave the drag styles stuck on body.
    if (resizeHandle) resizeHandle.classList.remove('dragging');
    doc.body.classList.remove('sync-player-resizing');
    doc.removeEventListener('keydown', onGlobalKeydown);
    win.removeEventListener('scroll', onWindowScroll);
    win.removeEventListener('wheel', onWheel);
    win.removeEventListener('resize', onWindowResize);
    win.removeEventListener('touchmove', onViewerScroll);
    releaseScrollGuard();
    doc.documentElement.style.removeProperty('--sync-player-h');
    state = null;
    if (btnSync) btnSync.style.display = 'none';
    deps.changed();
  }

  function onResizeStart(e) {
    if (!state) return;
    // Primary button only: secondary/middle clicks would otherwise start a
    // drag and then lose the release to the native context menu, stranding
    // body.sync-player-resizing globally.
    if (e.button !== 0) return;
    // A previous drag can still be in flight when the browser lost its
    // pointerup (e.g. the window lost focus).
    if (resizePointerMove) {
      doc.removeEventListener('pointermove', resizePointerMove);
      doc.removeEventListener('pointerup', resizePointerUp);
      doc.removeEventListener('pointercancel', resizePointerUp);
      resizePointerMove = null;
      resizePointerUp = null;
      if (resizeHandle) resizeHandle.classList.remove('dragging');
      doc.body.classList.remove('sync-player-resizing');
    }
    e.preventDefault();
    var pointerId = e.pointerId;
    if (resizeHandle && resizeHandle.setPointerCapture) {
      try { resizeHandle.setPointerCapture(pointerId); } catch (_) {}
    }
    var startY = e.clientY;
    var vpH = win.innerHeight;
    // barHeightVh is null (CSS default) until the first drag.
    var startVh = state.barHeightVh != null
      ? state.barHeightVh
      : (bar.getBoundingClientRect().height / vpH) * 100;
    if (resizeHandle) resizeHandle.classList.add('dragging');
    doc.body.classList.add('sync-player-resizing');
    state.isResizing = true;
    var rafPending = false;
    resizePointerMove = function(ev) {
      if (!state) return;
      if (ev.pointerId !== pointerId) return;
      var dyVh = ((ev.clientY - startY) / vpH) * 100;
      state.barHeightVh = clampBarHeight(startVh + dyVh);
      if (rafPending) return;
      rafPending = true;
      win.requestAnimationFrame(function() {
        rafPending = false;
        if (state) applyBarHeight(state.barHeightVh);
      });
    };
    resizePointerUp = function(ev) {
      if (ev && ev.pointerId !== pointerId) return;
      doc.removeEventListener('pointermove', resizePointerMove);
      doc.removeEventListener('pointerup', resizePointerUp);
      doc.removeEventListener('pointercancel', resizePointerUp);
      resizePointerMove = null;
      resizePointerUp = null;
      if (resizeHandle) resizeHandle.classList.remove('dragging');
      doc.body.classList.remove('sync-player-resizing');
      if (resizeHandle && resizeHandle.releasePointerCapture) {
        try { resizeHandle.releasePointerCapture(pointerId); } catch (_) {}
      }
      if (!state) return;
      if (state.barHeightVh != null) applyBarHeight(state.barHeightVh);
      persistNow();
      state.followPaused = false;
      // The page scrolls itself as the bar's height changes (scroll anchoring),
      // and the browser reports that scroll, with a scrollend, a frame after
      // the layout. Until then a scroll is not the viewer's, and the snap waits
      // too: that scrollend would end its smooth scroll's guard early.
      var owner = state;
      win.requestAnimationFrame(function() {
        win.requestAnimationFrame(function() {
          if (state !== owner || resizePointerMove) return;
          state.isResizing = false;
          resumeFollow();
        });
      });
    };
    doc.addEventListener('pointermove', resizePointerMove);
    doc.addEventListener('pointerup', resizePointerUp);
    doc.addEventListener('pointercancel', resizePointerUp);
  }

  function toggle() { if (!state) return; state.open ? hide() : show(); }

  function mountPlayer() {
    var reviewTalk = deps.reviewTalk();
    var videos = (reviewTalk && reviewTalk.videos) || [];
    if (videos.length === 0) {
      console.warn('[SyncPlayer] mountPlayer: reviewState.talk.videos missing or empty');
      return false;
    }
    var video = videos.find(function(v) { return v.slug === state.videoSlug; });
    if (!video) {
      console.warn('[SyncPlayer] mountPlayer: no video matches slug', state.videoSlug);
      return false;
    }
    var src = videoLib().embedUrl(video.source);
    if (!src) {
      console.warn('[SyncPlayer] mountPlayer: video has no playable source', state.videoSlug);
      return false;
    }

    clearMount();
    var iframe = doc.createElement('iframe');
    iframe.allow = videoLib().PLAYER_ALLOW;
    iframe.src = src;
    mount.appendChild(iframe);

    var p;
    try {
      p = deps.createVideoPlayer(iframe, video.source);
      state.player = p;
      deps.attachPoster(mount, p, video.source, { label: t('preview.play_video') });
      // Box the player in the video's own shape, so the letterbox is the
      // page's colour rather than the player's black (#sync-player-mount).
      p.getAspect().then(function(aspect) {
        if (aspect && state && state.player === p) mount.style.setProperty('--sync-aspect', aspect);
      }).catch(function() {});
      // A player loads its provider's API first, and can fail after this
      // returns (or, YouTube, never answer: the adapter times ready out). A
      // Vimeo player built and then failing keeps the bar open on Vimeo's own
      // error message in the iframe.
      p.ready().catch(function(e) {
        if (p.provider !== 'yt' && !(e && e.noPlayer)) return;
        if (!state || state.player !== p) return;
        console.warn('[SyncPlayer] player failed to load:', e);
        try { p.destroy(); } catch (_) {}
        state.player = null;
        clearMount();
        if (bar) bar.setAttribute('hidden', '');
        failOpen();
        updateToggleBtn();
      });
      // Late events from a destroyed player are ignored by identity.
      p.on('timeupdate', function(data) {
        if (!state || state.player !== p) return;
        onTimeUpdate(data);
        deps.changed();
      });
      p.on('durationchange', function(data) { learnLength(p, data.duration); });
      // The length known before the media loads is in whole seconds and can run
      // past its end, so it never takes the place of the media's own.
      p.getDuration().then(function(sec) {
        if (state && state.lengthMs === null) learnLength(p, sec);
      }).catch(function() {});
      p.on('play', function(data) {
        if (!state || state.player !== p || !state.open || state.wordHold) return;
        resumeFollow(data && data.waitedMs);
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

  function learnLength(p, sec) {
    if (!state || state.player !== p || !(sec > 0)) return;
    state.lengthMs = Math.round(sec * 1000);
    deps.changed();
  }

  function failOpen() {
    if (!state) return;
    state.open = false;
    persistNow();
    deps.showToast(t('toast.player_unavailable'));
    deps.changed();
  }

  function updateToggleBtn() {
    if (!btnSync || !state) return;
    var key = state.open ? 'btn.hide_video' : 'btn.show_video';
    var titleKey = state.open ? 'title.hide_video' : 'title.show_video';
    t(key).paint(btnSync);
    t(titleKey).paintAttr(btnSync, 'title');
  }

  function show() {
    if (!state) return;
    if (!state.player && !mountPlayer()) { failOpen(); return; }
    if (bar) bar.removeAttribute('hidden');
    state.open = true;
    passLayoutsOwnScroll();
    updateToggleBtn();
    persistNow();
    deps.changed();
  }

  // The bar's appearance moves the page (scroll anchoring), and so does a window
  // of another size. The browser reports that scroll a frame after the layout: it
  // is not the viewer's.
  function passLayoutsOwnScroll() {
    var owner = state;
    owner.layoutsUntold++;
    win.requestAnimationFrame(function() {
      win.requestAnimationFrame(function() { owner.layoutsUntold--; });
    });
  }

  function hide() {
    if (!state) return;
    if (bar) bar.setAttribute('hidden', '');
    state.open = false;
    markSpokenNow();
    if (state.player) { try { state.player.pause(); } catch (_) {} }
    updateToggleBtn();
    persistNow();
    deps.changed();
  }

  function pauseFollow() {
    if (!state) return;
    state.followPaused = true;
    state.wordHold = null;
  }

  function resumeFollow(waitedMs) {
    if (!state) return;
    askForFollow(waitedMs);
    if (state.followPaused || isSeeking()) return;
    if (state.currentIdx != null && state.currentIdx >= 0) {
      var row = filteredRows('uk')[state.currentIdx];
      if (row && row.uk) {
        var target = findCellByMs('uk', row.uk.startMs);
        if (target) followRow(target, markSpokenNow().uk);
      }
    }
  }

  // waitedMs: how long ago they asked, where that is told late. They may have
  // gone elsewhere since.
  function askForFollow(waitedMs) {
    state.wordHold = null;
    state.askedAt = Math.max(state.askedAt, win.performance.now() - (waitedMs || 0));
    state.followPaused = state.move.since > state.askedAt;
  }

  function isAtRest() {
    return win.performance.now() - state.move.last > AT_REST_MS;
  }

  function noteMove() {
    var now = win.performance.now();
    if (isAtRest()) state.move.since = now;
    state.move.last = now;
  }

  // What is left of a move they asked for Follow in the middle of says nothing
  // against it. A move begun after the ask does, or one that goes on for longer
  // than a glide.
  function isAgainstFollow(movedSince) {
    return movedSince >= state.askedAt || win.performance.now() - state.askedAt > GLIDE_MS;
  }

  // A timeupdate can still come after the bar has closed.
  function markSpokenNow() {
    return deps.markSpoken(state.open ? state.lastTime : null);
  }

  function filteredRows(side) {
    var src = deps.alignedRows() || [];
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
    if (isSeeking()) return;
    // WebKit moves the page with the viewer's wheel, and tells of the scroll a
    // frame later: words that took out of the room are not to be chased.
    var isScrollUntold = win.scrollY !== state.toldScrollY;
    state.toldScrollY = win.scrollY;
    var said = markSpokenNow();
    var ukIdx = binarySearchByMs(filteredRows('uk'), state.lastTime, 'uk');
    if (ukIdx !== state.currentIdx) highlightUkRow(ukIdx, said.uk);
    else if (!isScrollUntold) keepInSight(said.uk);
    var enIdx = binarySearchByMs(filteredRows('en'), state.lastTime, 'en');
    if (enIdx !== state.currentEnIdx) highlightEnRow(enIdx);
    var isVoiceGone = state.wordHold && state.open && hasLeftSight(said.en);
    if (isVoiceGone && !scrollGuard && !isScrollUntold && isAtRest()) resumeFollow();
    throttledPersist();
  }

  // The player goes on telling the old time until a seek has landed, and what is
  // said then is what the viewer has just left.
  function isSeeking() {
    var seek = state.seek;
    var goesOnFrom = function(ms) { return state.lastTime >= ms && state.lastTime < ms + SEEK_LANDS_WITHIN_MS; };
    if (seek && (!goesOnFrom(seek.fromMs) || goesOnFrom(seek.toMs))) state.seek = null;
    return state.seek !== null;
  }

  // The original's words, not the translation's: they are what the reader
  // clicked in, and on a phone the two stand one above the other. Which line of
  // its subtitle the voice is on is not known, so one of them in sight will do.
  function hasLeftSight(said) {
    var room = roomUnderBar();
    var bottom = room.top + room.height;
    var rects = said.map(function(range) { return range.getBoundingClientRect(); });
    if (rects.some(function(rect) { return rect.bottom > room.top && rect.top < bottom; })) {
      state.wordHold.wasInSight = true;
      return false;
    }
    // Played from a moment before it, the first word of a subtitle comes after
    // the end of the one above, which the page may show no more.
    return state.wordHold.wasInSight || rects.some(function(rect) { return rect.top >= bottom; });
  }

  function highlightUkRow(idx, said) {
    clearCurrentCell('uk');
    state.currentIdx = idx;
    if (idx < 0) return;
    var row = filteredRows('uk')[idx];
    if (!row || !row.uk) return;
    var target = findCellByMs('uk', row.uk.startMs);
    if (target) {
      target.classList.add('current');
      // Scroll is driven by the UK row (primary edit target); EN follows.
      if (!state.followPaused) followRow(target, said);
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

  function currentCell(side) {
    return doc.querySelector('#review-grid .cell.' + side + '.current');
  }

  function clearCurrentCell(side) {
    var prev = currentCell(side);
    if (prev) prev.classList.remove('current');
  }

  // What the page shows below the bar. bar.bottom, not bar.height, because
  // sticky headers sit above the bar.
  function roomUnderBar() {
    var top = bar && !bar.hasAttribute('hidden') ? bar.getBoundingClientRect().bottom : 0;
    return { top: top, height: Math.max(1, win.innerHeight - top) };
  }

  function wordsIn(cell, said) {
    return said.find(function(range) { return cell.contains(range.startContainer); });
  }

  // In a row taller than the room, common on a phone, the middle of the row is
  // not where the voice is. With none of the row's words said yet it is at the
  // start: a subtitle reworded there has no place, and the last words that have
  // one are those of the row above.
  function followRow(cell, said) {
    var isTall = cell.getBoundingClientRect().height > roomUnderBar().height;
    scrollIntoRoom(isTall && said.length ? wordsIn(cell, said) || cell.querySelector('.cell-label') : cell);
  }

  function keepInSight(said) {
    if (state.followPaused || state.isAutoScrolling) return;
    var cell = currentCell('uk');
    var words = cell && wordsIn(cell, said);
    if (!words) return;
    var room = roomUnderBar();
    var rect = words.getBoundingClientRect();
    if (rect.top < room.top || rect.bottom > room.top + room.height) scrollIntoRoom(words);
  }

  // Where the page stops when it is sent to `y`.
  function withinPage(y) {
    return Math.max(0, Math.min(y, doc.documentElement.scrollHeight - win.innerHeight));
  }

  // `el` is a cell, or a Range of words in one.
  function scrollIntoRoom(el) {
    // A hidden tab may put a smooth scroll off until it is looked at again, long
    // after the guard.
    if (doc.hidden) { state.currentIdx = null; return; }
    // Nor is a page pulled at that is, or may be, in the viewer's hands.
    if (scrollGuard ? scrollGuard.mayBeTheirs : !isAtRest()) { goOnceAtRest(); return; }
    // Not scrollIntoView({block:'center'}): that centers in the whole viewport
    // and leaves the row behind the sticky bars. An ABSOLUTE target is
    // idempotent across mid-animation re-entries.
    var room = roomUnderBar();
    var rect = el.getBoundingClientRect();
    var target = rect.top + rect.height / 2 + win.scrollY - (room.top + room.height / 2);
    var away = function() { return Math.abs(win.scrollY - withinPage(target)); };
    // A position is rounded to the screen's own pixels.
    var isThere = function() { return away() <= 2; };
    // A scroll that moves nothing ends in no scrollend, and its guard would
    // take the viewer's own scroll for this one.
    if (!state.isAutoScrolling && isThere()) return;
    // So onWindowScroll doesn't misread auto-scroll as user intent.
    state.isAutoScrolling = true;
    try { win.scrollTo({ top: withinPage(target), behavior: 'smooth' }); }
    catch (e) { win.scrollTo(0, withinPage(target)); }
    // scrollend releases the guard exactly; the timeout covers browsers
    // without it and an animation interrupted before it fires. A row reached
    // while the last scroll is still guarded takes the guard over: the older
    // timer would otherwise end it mid-animation, and the rest of this
    // scroll would read as the viewer's.
    releaseScrollGuard();
    var startedAt = win.performance.now();
    var strayedAt = null;
    var nearest = away();
    var clearGuard = function() {
      releaseScrollGuard();
      if (!state) return;
      state.isAutoScrolling = false;
      if (isThere()) return;
      // Whoever scrolled the page elsewhere meanwhile is still at it, and the
      // next words said would pull it back.
      state.move.since = Math.max(state.move.since, strayedAt || startedAt);
      if (isAgainstFollow(state.move.since)) pauseFollow();
      else goOnceAtRest();
    };
    // Short of its place, the page is judged once it stands still: an end may be
    // that of the scroll before this one, told with this one already begun, and
    // in a hidden tab, which draws no frames, a scroll waits with them.
    var guard = { letGo: clearGuard };
    // A scroll of Follow's own only comes nearer to its place, but for one turned
    // back in mid-way: that may run on a little first. So the page is not let go
    // of yet, and when it stops there after all nothing has happened.
    guard.moved = function() {
      if (strayedAt === null && away() > nearest + 2) {
        strayedAt = win.performance.now();
        guard.mayBeTheirs = true;
      }
      nearest = Math.min(nearest, away());
    };
    var whenStill = function() {
      var at = win.scrollY;
      var still = 0;
      win.requestAnimationFrame(function look() {
        if (scrollGuard !== guard) return;
        still = win.scrollY === at ? still + 1 : 0;
        at = win.scrollY;
        if (still < FRAMES_STILL) win.requestAnimationFrame(look);
        else clearGuard();
      });
    };
    guard.end = function() { if (isThere()) clearGuard(); else whenStill(); };
    guard.timer = win.setTimeout(function() {
      guard.mayBeTheirs = true;
      whenStill();
    }, SCROLL_GUARD_MS);
    win.addEventListener('scrollend', guard.end);
    scrollGuard = guard;
  }

  // The row is taken as new at the next time told, and a paused video tells no
  // more of it: so the last one is told again.
  function goOnceAtRest() {
    state.currentIdx = null;
    win.clearTimeout(restTimer);
    restTimer = win.setTimeout(function() {
      if (state.open) onTimeUpdate({ seconds: state.lastTime / 1000 });
    }, AT_REST_MS);
  }

  function releaseScrollGuard() {
    if (!scrollGuard) return;
    win.removeEventListener('scrollend', scrollGuard.end);
    win.clearTimeout(scrollGuard.timer);
    scrollGuard = null;
  }

  // Two paragraphs can begin with one subtitle: the voice goes on in the second.
  function findCellByMs(side, ms) {
    return Array.from(doc.querySelectorAll('#review-grid .cell.' + side + '[data-ms-start="' + ms + '"]')).pop();
  }

  function seekTo(ms) {
    if (!state || !state.player) return;
    // Not resumeFollow(): the next timeupdate scrolls to the new row, and
    // scrolling the OLD row here would flash.
    askForFollow();
    state.seek = { fromMs: state.lastTime, toMs: ms };
    var p = state.player;
    p.setCurrentTime(ms / 1000).catch(function(e) {
      console.warn('[SyncPlayer] seekTo failed:', ms, e);
    });
  }

  // For a caller outside the grid. A player not mounted yet starts at `ms`
  // the way it resumes a saved position, since it cannot be seeked before.
  function seek(ms) {
    if (!state) return;
    if (!state.player) { state.lastTime = ms; show(); return; }
    if (!state.open) show();
    seekTo(ms);
  }

  // The reader is looking at the word they clicked, so the page stays as it is.
  // Follow takes over again once the voice goes out of sight.
  function playFromWord(ms) {
    seekTo(ms);
    pauseFollow();
    state.wordHold = { wasInSight: false, width: win.innerWidth };
    state.player.play().catch(function(e) {
      console.warn('[SyncPlayer] play from a word failed:', e);
    });
  }

  function onGridPress() {
    if (state) state.selectedAtPress = win.getSelection().toString();
  }

  function onGridClick(e) {
    if (!state || !state.player) return;
    if (e.target.closest('.cell-text')) return;
    var isLabel = !!e.target.closest('.cell-label');
    var cell = e.target.closest('.cell');
    if (!cell) return;
    if (!isLabel) {
      if (!cell.classList.contains('en')) return;
      // The end of a drag over the text, or the second click of a double one. On
      // words selected before, a click finds them so still.
      var selected = win.getSelection().toString();
      if (selected && selected !== state.selectedAtPress) return;
      var wordMs = state.open ? deps.wordStartMs(e) : null;
      if (wordMs !== null) { playFromWord(wordMs); return; }
    }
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
      // Most often an autoplay-policy NotAllowedError; no toast, since Space
      // is hit often.
      console.warn('[SyncPlayer] togglePlayPause:', e);
    });
  }

  function onGlobalKeydown(e) {
    if (!state || !state.open) return;
    var ae = doc.activeElement;
    // Space/k yield to any focusable control (e.g. mode select); arrows/Esc yield only to text inputs.
    // A control marked data-player-keys leaves them to the player: Space on it
    // would press it once more, and a click on a finding's row leaves focus there.
    if (e.key === ' ' || e.key === 'k') {
      if (ae && ae.matches && ae.matches('input, select, textarea, button, [contenteditable]')
          && !ae.matches('[data-player-keys]')) return;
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

  function onWheel(e) {
    var isZoomOrSideways = e.ctrlKey || e.deltaY === 0;
    var movesPage = !isZoomOrSideways && !isCovered();
    // A flick dies away in turns too small to move the page each time: they carry
    // its move on, and begin none.
    if (movesPage || !isAtRest()) noteMove();
    if (movesPage) onViewerScroll();
  }

  // The wheel and a finger tell of the viewer's scroll before the page has moved.
  // A key and the scroll bar do not, nor the wheel over the player, whose frame
  // keeps it: then the page is judged only once it is still.
  function onViewerScroll() {
    if (scrollGuard && !isCovered()) scrollGuard.letGo();
  }

  // The help sheet covers the page, and keeps the wheel and the finger to itself.
  function isCovered() {
    return doc.documentElement.classList.contains('help-sheet-open');
  }

  function onWindowScroll() {
    if (!state) return;
    state.toldScrollY = win.scrollY;
    if (!state.open || state.isResizing || state.layoutsUntold) return;
    if (scrollGuard) { scrollGuard.moved(); return; }
    noteMove();
    if (isAgainstFollow(state.move.since)) pauseFollow();
  }

  // A turned phone or a window of another size lays the text out anew, and where
  // the page then stands is nobody's doing.
  function onWindowResize() {
    if (!state || !state.open) return;
    passLayoutsOwnScroll();
    // A phone's toolbar tells of a resize as well, and leaves the text a clicked
    // word holds where it is.
    var isTextMoved = state.wordHold && win.innerWidth !== state.wordHold.width;
    if (!state.followPaused || isTextMoved) resumeFollow();
  }

  // The grid has been drawn anew.
  function invalidateHighlight() {
    if (!state) return;
    passLayoutsOwnScroll();
    clearCurrentCell('uk');
    clearCurrentCell('en');
    deps.markSpoken(null);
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
    lengthMs: function() { return state ? state.lengthMs : null; },
    _binarySearchByMs: binarySearchByMs,
    _isFollowPaused: function() { return state ? state.followPaused : false; },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { createSyncPlayer: createSyncPlayer };
}
