// The preview's export menu and the burned-in subtitle render it drives:
// dispatching burn-subtitles.yml, following the run through its job's step
// completions (the render gates), the list of videos already created and their
// download, and the fragment panel. Single source for the browser (script tag)
// and the Node tests.
//
// index.html makes the one instance right after this script's tag, before the
// inline script that defines most of what the driver reads — hence the getters
// and wrappers in `deps`, called only once a handler runs. The SPA.* exposure
// and the document listeners stay in that inline script, which is where SPA is
// created.

// The decisions — run matching, progress, the ZIP reader, the menu and panel
// models — come from sibling modules: require()d in Node, globals set by their
// own <script src> in <head> in the browser. Outside the factory on purpose:
// there, the factory's own locals of the same names would shadow the globals.
function burnDriverLib() {
  if (typeof module !== 'undefined' && module.exports) {
    return Object.assign({ parseAspect: require('./video_player').parseAspect },
      require('./burn_video'), require('./burn_artifact'), require('./export_menu'),
      require('./clip_time'), require('./float_panel'));
  }
  return {
    BURN_WORKFLOW: BURN_WORKFLOW,
    buildBurnInputs: buildBurnInputs,
    burnClipProblem: burnClipProblem,
    burnHistoryEntries: burnHistoryEntries,
    burnHistorySince: burnHistorySince,
    burnPhaseKey: burnPhaseKey,
    burnPhaseNumber: burnPhaseNumber,
    burnPhases: burnPhases,
    burnRef: burnRef,
    burnSegments: burnSegments,
    burnStateKey: burnStateKey,
    computeProgress: computeProgress,
    makeRequestId: makeRequestId,
    matchRun: matchRun,
    measureBurnRatios: measureBurnRatios,
    renderEtaSeconds: renderEtaSeconds,
    findEocd: findEocd,
    localDataOffset: localDataOffset,
    pickMp4Entry: pickMp4Entry,
    readCentralDirectory: readCentralDirectory,
    burnedVideoName: burnedVideoName,
    downloadFraction: downloadFraction,
    exportIconSvg: exportIconSvg,
    exportSrtName: exportSrtName,
    exportSrtPath: exportSrtPath,
    historyRowState: historyRowState,
    historyWhen: historyWhen,
    megabytes: megabytes,
    videoItemState: videoItemState,
    formatClipTime: formatClipTime,
    parseClipTime: parseClipTime,
    clampPanelPosition: clampPanelPosition,
    defaultPanelPosition: defaultPanelPosition,
    panelClearOf: panelClearOf,
    parseAspect: parseAspect
  };
}

// deps:
//   document, window — the page; the window gives the save dialog, matchMedia,
//     the viewport size, the drag's pointer listeners, getComputedStyle and the
//     timers, and is where burnRef() reads a local workflow override from.
//   storage — a localStorage, or null where the browser refuses one: every
//     read and write is guarded, and a refusal only costs a render its survival
//     across a reload.
//   fetch(url, opts) — the network, for the subtitle file and the artifact.
//   previewState(), editSync(), manifest(), currentLang() — the app's state as
//     it is now, read afresh at every use: navigation replaces it.
//   t(key), pluralFor(n, key), showToast(msg) — the UI strings and the toast.
//   confirm — the house dialog, SPA.confirm: its options in, a promise of the
//     answer out.
//   ghWriteUser(), getAuthToken() — the session: the user with write access or
//     null, and its token.
//   github — api() and repo(), the REST base URL and owner/name, and the
//     Actions calls of js/github_api.js: dispatchWorkflow, listWorkflowRuns,
//     getRunJobs, listRunArtifacts, listBurnRuns.
function createBurnDriver(deps) {
  var doc = deps.document;
  var win = deps.window;
  var storage = deps.storage;
  var github = deps.github;
  var t = deps.t;
  var pluralFor = deps.pluralFor;
  var showToast = deps.showToast;
  var ghWriteUser = deps.ghWriteUser;
  var getAuthToken = deps.getAuthToken;
  var dispatchWorkflow = github.dispatchWorkflow;
  var listWorkflowRuns = github.listWorkflowRuns;
  var getRunJobs = github.getRunJobs;
  var listRunArtifacts = github.listRunArtifacts;
  var listBurnRuns = github.listBurnRuns;

  var lib = burnDriverLib();
  // js/burn_video.js
  var BURN_WORKFLOW = lib.BURN_WORKFLOW,
      buildBurnInputs = lib.buildBurnInputs,
      burnClipProblem = lib.burnClipProblem,
      burnHistoryEntries = lib.burnHistoryEntries,
      burnHistorySince = lib.burnHistorySince,
      burnPhaseKey = lib.burnPhaseKey,
      burnPhaseNumber = lib.burnPhaseNumber,
      burnPhases = lib.burnPhases,
      burnRef = lib.burnRef,
      burnSegments = lib.burnSegments,
      burnStateKey = lib.burnStateKey,
      computeProgress = lib.computeProgress,
      makeRequestId = lib.makeRequestId,
      matchRun = lib.matchRun,
      measureBurnRatios = lib.measureBurnRatios,
      renderEtaSeconds = lib.renderEtaSeconds;
  // js/burn_artifact.js
  var findEocd = lib.findEocd,
      localDataOffset = lib.localDataOffset,
      pickMp4Entry = lib.pickMp4Entry,
      readCentralDirectory = lib.readCentralDirectory;
  // js/export_menu.js
  var burnedVideoName = lib.burnedVideoName,
      downloadFraction = lib.downloadFraction,
      exportIconSvg = lib.exportIconSvg,
      exportSrtName = lib.exportSrtName,
      exportSrtPath = lib.exportSrtPath,
      historyRowState = lib.historyRowState,
      historyWhen = lib.historyWhen,
      megabytes = lib.megabytes,
      videoItemState = lib.videoItemState;
  // js/clip_time.js
  var formatClipTime = lib.formatClipTime,
      parseClipTime = lib.parseClipTime;
  // js/float_panel.js
  var clampPanelPosition = lib.clampPanelPosition,
      defaultPanelPosition = lib.defaultPanelPosition,
      panelClearOf = lib.panelClearOf;
  // js/video_player.js
  var parseAspect = lib.parseAspect;

  // ============================================================
  // Burned-in subtitle render (preview → Actions → mp4)
  //
  // Vimeo streams the talk cross-origin: the browser may PLAY it but can never
  // read its bytes, so the re-encode has to happen in Actions. This block is DOM
  // glue only — every decision (ratios, run matching, progress, ZIP parsing)
  // lives in js/burn_video.js and js/burn_artifact.js, which the Node suite
  // tests directly.
  // ============================================================
  var BURN_POLL_MS = 5000;
  var BURN_RUN_WAIT_MS = 60000;
  // Actions artifacts are deleted after the 7-day retention, so a recorded run
  // older than that can no longer produce a download — drop it on resume.
  var BURN_STATE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
  // A browser without showSaveFilePicker reads the artifact into memory whole;
  // past roughly a gigabyte that allocation fails (or the tab is killed) with
  // nothing legible to show. The streaming path holds none of it, so this limit
  // belongs to the buffered path alone.
  var BURN_GB = 1024 * 1024 * 1024;
  var BURN_MAX_DOWNLOAD_BYTES = BURN_GB;
  // The tail window that carries the EOCD and the central directory. Measured:
  // a one-entry, comment-less artifact needs 170 bytes of directory, so 4 KB is
  // generous — and BURN_TAIL_RETRY_BYTES covers the shapes it cannot, once.
  var BURN_TAIL_BYTES = 4096;
  var BURN_TAIL_RETRY_BYTES = 262144;
  // Enough of a local file header for its 30 fixed bytes plus any name and extra
  // field a real artifact carries; nothing reads past them.
  var BURN_LFH_BYTES = 1024;
  var burnWatch = null;   // {requestId, runId, runUrl, startedAt, talkId, videoSlug}
  var burnTimer = null;
  // True exactly while a non-terminal run is being followed. Single source of
  // truth for "no second render may start": it drives the button's disabled
  // state AND stops a poll continuation that lands after the panel was hidden
  // from re-arming the 5s loop behind the user's back.
  var burnFollowing = false;
  // True exactly while the pending-edits dialog is open. burnFollowing cannot
  // cover that window — nothing is being followed yet — so without this a second
  // click opens a second dialog and, once both are answered, dispatches twice.
  var burnConfirming = false;
  // The watch a poll request is currently out for, from the moment it is sent
  // until its continuation settles. burnFollowing cannot cover this: closing and
  // reopening the menu inside one network round-trip restores it, so the first
  // chain's continuation found both `watch === burnWatch` and burnFollowing true
  // again, carried on, and armed a timer of its own — while burnTimer only ever
  // remembers the last id, so the escaped loop polled the API for as long as the
  // video stayed open.
  //
  // It holds the WATCH, not a bare boolean: a plain flag would also refuse the
  // first poll of a video the reviewer navigated to while the old video's request
  // was still out, and then nothing would poll at all.
  var burnPollingFor = null;
  // {talkId, videoSlug, runId, loaded, total} exactly while a burned video is being
  // written to disk, null otherwise. That write goes through the save dialog's own
  // file handle, so the browser files it under nothing at all: no downloads entry,
  // no shelf, no progress. Without this the menu is silent for the several minutes
  // a few hundred megabytes take, and there is no way to tell a running transfer
  // from a finished one or from a click that did nothing.
  //
  // It carries the RUN it belongs to because it outlives the preview it started
  // on: nothing aborts a transfer on navigation. The run id is what scopes the
  // readout to one row of the list — no row of another video carries that id, so
  // a transfer can never paint itself onto a video that did not start it.
  var burnDownload = null;

  // The transfer that LANDED, {runId} — set only where a file verifiably reached
  // disk, cleared when the menu closes. While set, that row says "the video has
  // been downloaded": flipping straight back to a bare row reads as if nothing
  // happened. It is a note BESIDE a live row, not instead of one — the row stays
  // pressable, so a second copy costs no trip out of the menu and back.
  var burnDownloaded = null;

  // Called beside each success toast — those are exactly the "file landed"
  // points. The run comes from the transfer slot, not from the screen: the
  // transfer may outlive the preview it started on.
  function markBurnDownloaded() {
    if (!burnDownload) return;
    burnDownloaded = { runId: burnDownload.runId };
    paintBurnRow(burnDownload.runId);
  }

  // The "already created videos" list for the video on screen:
  //   status    'idle' | 'loading' | 'ready' | 'error'
  //   entries   burnHistoryEntries() rows, newest first
  //   errorKey  what the note says on 'error'
  // Replaced wholesale, never mutated, so a late answer cannot half-update it.
  var burnHistory = { status: 'idle', entries: [], errorKey: '' };
  // Bumped by every look and every navigation. An answer carries the number it
  // was asked under and is dropped unless that is still the latest — a slow
  // answer for one video would otherwise fill the list of the next.
  var burnHistorySeq = 0;
  // A look that misses the render which has just finished tries again this often,
  // this many times: about twelve seconds, well past the lag measured on real runs.
  var BURN_HISTORY_RETRY_MS = 3000;
  var BURN_HISTORY_RETRIES = 4;
  var burnHistoryRetry = null;
  // The rows on screen by run id — {entry, li, button, label, badge, detail,
  // track, fill, meta, error} — so a byte counter repaints one row, not the list.
  var burnRows = {};
  // A transfer's failure by run id, painted into that row alone: a download that
  // died must not write onto the render readout, which may belong to the video
  // the reviewer has moved on to.
  var burnRowErrors = {};
  // The render that finished while this page was open, {talkId, videoSlug,
  // requestId}. Its row says "new": the item it came from has just stopped
  // talking about it, and without the mark the video seems to have vanished.
  var burnJustFinished = null;

  // The two choices under the video item. `pinned` means opened by a click, a
  // tap or a key — which a pointer drifting off the anchor must not close.
  var burnMake = { open: false, pinned: false, timer: null };
  // How long a hover-opened set of choices survives the pointer leaving: enough
  // to cross the gap to the flyout on a diagonal, too short to leave it hanging
  // after the pointer has simply passed by.
  var BURN_MAKE_GRACE_MS = 300;

  // The fragment panel: which video its fields were filled for, that video's
  // length once the player reports it, where the reviewer last dragged it, and
  // the pointer holding its head right now.
  var clipPanelVideo = null;   // {talkId, videoSlug}
  var clipDurationMs = null;
  var clipPanelPos = null;     // {left, top}
  var clipDrag = null;         // {pointerId, dx, dy}
  var CLIP_PANEL_MARGIN = 12;

  // The workflow reads talks/{id}/{slug}/final/uk.srt and declares no language
  // input, so this is the one language a render can be about.
  var BURN_LANG = 'uk';

  // The previewed subtitles are not the ones a run would burn. Previewing en.srt
  // and pressing Render would return Ukrainian subtitles after a wait of minutes.
  function burnLangMismatch() {
    var lang = deps.previewState() && deps.previewState().srtLang;
    return !!(lang && lang !== BURN_LANG);
  }

  // Blocks the reviewer has edited in this browser but not yet landed on main.
  // The dispatch targets ref 'main', so these are exactly the words the rendered
  // video will NOT show.
  // Which ref carries the subtitles the user is looking at, and whether it is
  // safe to render yet.
  //
  // The SPA commits the EDITED talks/<talk>/<slug>/final/<lang>.srt to its
  // autosync branch inside pushFiles(), which completes BEFORE the status becomes
  // 'synced'. So a green cloud is a promise that the branch already holds those
  // edits — rendering from it gives exactly what the preview shows. Any other
  // status means the branch is behind the screen, and rendering would quietly
  // produce the wrong video after a long wait.
  //
  //   no engine for this talk           -> 'main', the published subtitles
  //   engine, status 'synced' / 'ready' -> its branch, the edited subtitles
  //                                        ('ready' = synced + undrafted PR)
  //   engine, no local edits pending    -> 'main': the screen IS the published
  //                                        subtitles, whatever the sync says
  //   engine, unsynced local edits      -> null: refuse, and say why
  //
  // The no-edits arm is load-bearing: a signed-in reviewer ALWAYS has an engine
  // with a branch (the name is deterministic, minted before any edit or network
  // call), and an engine that finds no state file on attach stays at its
  // construction-time 'idle' forever. Without this arm the export control died
  // on every clean account, waiting for edits that do not exist.
  function burnSourceRef() {
    var sync = (deps.editSync()
                && deps.editSync().talkId === (deps.previewState() && deps.previewState().talkId))
      ? deps.editSync().getInfo() : null;
    if (!sync || !sync.branch) return burnRef(win);
    if (sync.status === 'synced' || sync.status === 'ready') return sync.branch;
    return burnPendingEdits() ? null : burnRef(win);
  }

  function burnPendingEdits() {
    var edits = deps.previewState() && deps.previewState().edits && deps.previewState().edits[BURN_LANG];
    return edits ? Object.keys(edits).length : 0;
  }

  // Everything that decides what the export control offers is read here, in one
  // place, so no two of them can disagree on screen. A control disabled for a
  // reason always carries that reason as its title: a dead control with no
  // explanation is indistinguishable from a bug.
  function updateExportUi() {
    var btn = doc.getElementById('btn-export');
    if (btn) {
      // The glyph is written once — it is a constant, and rewriting it on every
      // poll would churn the DOM 300 times over a render.
      if (!btn.firstChild) btn.innerHTML = exportIconSvg();
      // BOTH downloads read the ref burnSourceRef() picks. While that ref is
      // behind the screen there is nothing here worth handing over, so the whole
      // control goes quiet rather than serving stale text under a fresh preview.
      var unsettled = burnSourceRef() === null;
      btn.disabled = unsettled;
      btn.title = unsettled ? t('burn.wait_for_sync') : t('export.title');
      if (unsettled) closeExportMenu();
    }
    renderVideoItem();
    // The fragment panel dispatches too, so it belongs to the same session as the
    // item, and its refusals — a run in flight, edits still syncing, the wrong
    // language — move with the very inputs this function is called for.
    // A session that lost write access can neither create a fragment nor follow a
    // run. The panel goes; the menu stays (its subtitle download needs no account),
    // which is exactly why the poll has to be stopped by name here — no surface
    // closed, so nothing else would have.
    if (!ghWriteUser()) { closeClipPanel(); syncBurnFollowing(); }
    else paintClipProblem();
    // Both writes above change a height the panel is placed against — the item's
    // progress parts, and the panel's own problem line. The panel is placed once
    // when the menu opens, so without this it keeps a position that was right for
    // a surface of a different size.
    clearClipPanelOfMenu();
  }

  // The video item's face: label, enabled-ness, and which of its progress parts
  // are on screen. videoItemState() decides; this only draws.
  //
  // A finished render is not one of its faces any more. It used to turn the item
  // into "Download", which also hid the offer to build for as long as the
  // subtitles stayed the same — exactly when a reviewer wants a fragment of them.
  // The finished video goes to the list of created videos instead, and every
  // download starts there.
  function renderVideoItem() {
    var group = doc.getElementById('export-video');
    var item = doc.getElementById('btn-burn-video');
    var label = doc.getElementById('burn-item-label');
    if (!group || !item || !label) return;
    var s = videoItemState({
      writeUser: ghWriteUser(),
      langMismatch: burnLangMismatch(),
      following: burnFollowing || burnConfirming
    });
    var key = s.state !== 'working' ? 'export.video_make'
      : ((burnWatch && burnWatch.clip) ? 'export.clip_working' : 'export.video_working');
    // The key travels with the text so translatePage() repaints the right label.
    label.setAttribute('data-i18n', key);
    label.textContent = t(key);
    item.disabled = s.disabled;
    item.title = s.reasonKey === 'burn.wrong_lang' ? burnWrongLangText() : '';
    // Choices left open under an item that can no longer act on them would
    // dispatch from under a face that says "please wait".
    if (s.state !== 'start' || s.disabled) closeBurnMakeMenu();
    // An item offering to build, with nothing to explain the offer, stands behind
    // no render at all — so nothing of one may show beneath it: a track and a run
    // link under "Create the video with subtitles" say the opposite of the label
    // above them. A FAILED run is the exception: there the error line and the run
    // link are why the offer is there, and the link is the only way to see what
    // the gate actually said.
    var err = doc.getElementById('burn-error');
    var explained = !!(err && !err.hidden && err.textContent);
    var disowned = s.state === 'start' && !explained;
    // The progress parts belong to a run: an item merely offering to start one
    // shows a bare label, with no empty track and no stale times under it.
    var showProgress = !disowned && (s.state !== 'start' || !!burnLastProgress);
    var track = doc.getElementById('burn-track');
    if (track) track.hidden = !showProgress;
    var meta = group.querySelector('.export-item__meta');
    if (meta) meta.hidden = !showProgress;
    // The link's visibility is DERIVED, never merely switched off: a link only
    // ever hidden here would stay hidden once a later paint should show it again.
    // setBurnRunLink() owns the href; whether there is a run to point at is read
    // from the watch.
    var link = doc.getElementById('burn-run-link');
    if (link) {
      // From the watch, not from the element: an <a> with href="#" reports the
      // whole page URL back through .href, which on the deployed https:// origin
      // would pass a protocol test that means nothing.
      var haveRun = !!(burnWatch && /^https:\/\//.test(burnWatch.runUrl || ''));
      link.hidden = !(haveRun && !disowned && (showProgress || explained));
    }
  }

  function burnWrongLangText() {
    var lang = String((deps.previewState() && deps.previewState().srtLang) || '').toUpperCase();
    return t('burn.wrong_lang').replace('{lang}', lang);
  }

  // meta.yaml carries no video dimensions, and the iframe is cross-origin — but
  // the player reports the video's shape (js/video_player.js getAspect), and only
  // the aspect ratio is needed here. The workflow re-probes the real pixels with
  // ffprobe, so this affects the ratio only.
  function burnGeometry() {
    var player = deps.previewState() && deps.previewState().player;
    var scale = parseFloat(win.getComputedStyle(doc.documentElement)
      .getPropertyValue('--preview-subs-scale')) || 1;
    // No screen size: the band is a fraction of the video (measureBurnRatios).
    var base = { subsScale: scale };
    if (!player) {
      // 16:9 is the only sane default; a wrong aspect changes the ratio, not the
      // correctness of the render.
      return Promise.resolve(Object.assign(base, { videoWidth: 16, videoHeight: 9 }));
    }
    return player.getAspect()
      .then(function(aspect) {
        var wh = parseAspect(aspect) || [16, 9];
        return Object.assign(base, { videoWidth: wh[0], videoHeight: wh[1] });
      })
      .catch(function() {
        return Object.assign(base, { videoWidth: 16, videoHeight: 9 });
      });
  }

  function saveBurnState(watch) {
    if (!watch) return;
    // Best-effort: a full/blocked storage must not abort a running render — the
    // watch keeps working in memory, it just won't survive a reload.
    try {
      storage.setItem(burnStateKey(watch.talkId, watch.videoSlug), JSON.stringify(watch));
    } catch (e) {}
  }

  function clearBurnState(talkId, videoSlug) {
    try { storage.removeItem(burnStateKey(talkId, videoSlug)); } catch (e) {}
  }

  function stopBurnTimer() {
    if (burnTimer) { win.clearTimeout(burnTimer); burnTimer = null; }
  }

  function setBurnFollowing(on) {
    burnFollowing = !!on;
    updateExportUi();
  }

  // A run that has already ended is never picked back up: re-arming the loop over
  // it would poll a run that can no longer change, every five seconds, for as long
  // as a surface stays open. showBurnError() nulls burnLastProgress, so the
  // payload cannot say a failure happened — the error line still on screen is what
  // says it.
  function burnRunTerminal() {
    var err = doc.getElementById('burn-error');
    if (err && !err.hidden && err.textContent) return true;
    return !!(burnLastProgress && (burnLastProgress.done || burnLastProgress.failed));
  }

  // Who is looking at the run: the export menu, or the fragment panel. Polling
  // costs an API call every five seconds, so it runs only while one of them is on
  // screen — and it must run while EITHER is. The panel refuses to build a second
  // render over a run in flight, and a poll is the only thing that can tell it the
  // run has ended: without this the panel's "please wait" outlived the render.
  function burnWatchShown() {
    var menu = doc.getElementById('export-menu');
    var panel = doc.getElementById('clip-panel');
    return !!((menu && !menu.hidden) || (panel && !panel.hidden));
  }

  // The start half on its own: begins following the recorded run, whether or not
  // anything is on screen. It is a function of its own because a headless follow
  // is legitimate — resumeBurnWatch() arms one for a run recorded before a reload,
  // with the menu and the panel both closed, so that startBurn()'s "one render at
  // a time" guard (which reads burnFollowing) knows about the run before any
  // surface is opened.
  //
  // A run that is over, absent, or unreachable is never armed: write access is
  // part of this, not a separate rule — following a run is an API call, and a
  // session that signed out or lost write cannot make it (the same sentence
  // resumeBurnWatch refuses on).
  function armBurnFollowing() {
    if (!burnWatch || burnRunTerminal() || !ghWriteUser()) return;
    if (burnFollowing) return;   // already on that loop; a second is twice the rate
    // stopBurnTimer() first: a run resumed on page load is already on its 5 s
    // timer, and a second poll started beside it ran two loops at twice the rate.
    stopBurnTimer();
    setBurnFollowing(true);
    pollBurn();
  }

  // Brings the poll loop into line with what is on screen. Every surface that
  // opens or closes calls this, so "followed while someone is looking" is one
  // rule in one place instead of a start/stop pair per surface.
  //
  // That sentence is THIS function's rule, not an invariant of the app: the
  // headless follow armBurnFollowing() describes is a deliberate exception to it,
  // and calling this one while it runs stops it. That is why only the
  // surface-close paths call it on the way out, and why both of them return early
  // when there was nothing open to close — a caller who forgets that would kill a
  // resumed run without a word.
  //
  // The export menu is NOT signed-in-only — the subtitle download works without
  // an account — so a sign-out leaves it open, and "someone is looking" stayed
  // true over a loop that could only 401. Hence the write check here as well; the
  // start half of the same rule cannot travel with a paint, so it lives at the
  // auth transition, in checkWriteAccess().
  function syncBurnFollowing() {
    if (!burnWatchShown() || !burnWatch || burnRunTerminal() || !ghWriteUser()) {
      stopBurnTimer();
      // Only when it is actually on. updateExportUi() calls this, and
      // setBurnFollowing() calls updateExportUi() — an unconditional write here
      // would recur between the two until the stack ran out.
      if (burnFollowing) setBurnFollowing(false);
      return;
    }
    armBurnFollowing();
  }

  // Only ever link to an https run URL from the API — never let an unexpected
  // value become a javascript:/data: href.
  function setBurnRunLink(url) {
    var link = doc.getElementById('burn-run-link');
    if (!link) return;
    var ok = /^https:\/\//.test(url || '');
    link.href = ok ? url : '#';
    link.hidden = !ok;
  }

  // Puts the video item back into its starting state for a run that is about to
  // begin. Takes no label: the status line is derived from the progress payload
  // now, and the discovery window paints the burn.queued line on its own.
  function resetVideoItem() {
    var err = doc.getElementById('burn-error');
    if (err) { err.textContent = ''; err.hidden = true; }
    renderBurnProgress({ fraction: 0, label: '', done: false, failed: false,
                         failedStep: '', startedMs: null });
  }

  function showBurnError(msg) {
    stopBurnTimer();
    setBurnFollowing(false);
    var err = doc.getElementById('burn-error');
    if (err) { err.textContent = msg; err.hidden = false; }
    // The item has stopped being a progress report, so the status line goes: a
    // frozen phase and a frozen clock beside an error read as "still working".
    // Errors raised before any job step ran — dispatch, permissions,
    // run-not-found — never reach renderBurnProgress, which is why the item has
    // to be corrected here at all.
    clearBurnStatusLine();
    burnLastProgress = null;   // a failure is not a result to offer back
    updateExportUi();
  }

  // Phase, elapsed and remaining all come off together: any one of them left
  // behind alone would be a claim the panel can no longer stand behind.
  function clearBurnStatusLine() {
    var ids = ['burn-step', 'burn-elapsed', 'burn-eta'];
    for (var i = 0; i < ids.length; i++) {
      var el = doc.getElementById(ids[i]);
      if (el) el.textContent = '';
    }
  }

  // One segment per phase, flex-grow straight from the weight table, so the drawn
  // widths cannot drift from the workflow. Built once and then only updated: a
  // rebuild would restart the CSS width transition and make the fill jump.
  var burnTrack = null;   // {track: element, parts: [{seg, fill}]} once built

  // The payload the item was last drawn from. The status line is composed text
  // (a numbered phase, minutes elapsed and to go), which no data-i18n
  // attribute can repaint — so a UI-language switch has to draw the item again.
  var burnLastProgress = null;

  // Called by translatePage() on a UI-language switch. Everything here is composed
  // text — a numbered phase, a date, "150 %", a problem naming a length — which no
  // data-i18n attribute can repaint.
  function retranslateBurnPanel() {
    // The rows and the panel do not depend on a render having been drawn.
    renderBurnHistory();
    paintClipProblem();
    var group = doc.getElementById('export-video');
    // A closed menu is repainted too — it is one cheap write, not a poll, and it
    // closes the window where closing the menu then switching language would
    // leave stale text waiting to be revealed. Never drawn at all is the only
    // nothing-to-do case.
    if (!group || !burnLastProgress) return;
    var err = doc.getElementById('burn-error');
    // An error report must not become a progress report again: redrawing the
    // payload would resurrect the phase line showBurnError took down.
    if (err && !err.hidden) return;
    renderBurnProgress(burnLastProgress);
  }

  // Builds the track's segments once and then only updates them. `mode` names the
  // shape the cached parts were built for, so a differently shaped bar can never
  // inherit them.
  function ensureTrackParts(weights, mode) {
    var track = doc.getElementById('burn-track');
    if (!track) return null;
    if (burnTrack && burnTrack.track === track && burnTrack.mode === mode
        && burnTrack.parts.length === weights.length) {
      return track;
    }
    track.innerHTML = '';
    var parts = [];
    for (var i = 0; i < weights.length; i++) {
      var seg = doc.createElement('div');
      seg.className = 'burn-seg';
      // One control, not four: the value is published on the track itself.
      seg.setAttribute('aria-hidden', 'true');
      seg.style.flexGrow = String(weights[i] * 100);
      var fill = doc.createElement('div');
      fill.className = 'burn-seg__fill';
      seg.appendChild(fill);
      track.appendChild(seg);
      parts.push({ seg: seg, fill: fill });
    }
    burnTrack = { track: track, parts: parts, mode: mode };
    return track;
  }

  function ensureBurnTrack() {
    return ensureTrackParts(burnPhases().map(function(p) { return p.weight; }), 'phases');
  }

  // Enter, advance, and leave the transfer state. Every exit runs through here —
  // a success, a dismissed dialog, a dead handle — because a row left saying
  // "downloading, please wait" over a transfer that stopped is the one outcome
  // with no way back: the row stays disabled and the file never arrives.
  function setBurnDownload(progress) {
    var before = burnDownload;
    burnDownload = progress;
    if (before) paintBurnRow(before.runId);
    if (progress && (!before || before.runId !== progress.runId)) paintBurnRow(progress.runId);
  }

  // Byte counts arrive per chunk — ~64 KB at a time, so several thousand times
  // for a real video. The state is always current, but the row only repaints
  // when the whole percent changes: the bar cannot show more than that anyway.
  function advanceBurnDownload(loaded, total) {
    if (!burnDownload) return;
    // Compare like with like: the old loaded against the OLD total. Reading the
    // new total on both sides meant the step from "no length yet" to a known one
    // floored to 0 either way, so the bar and the counter stayed away until a
    // whole percent had landed — 20 MB into a 2 GB file.
    var before = downloadFraction(burnDownload.loaded, burnDownload.total);
    var after = downloadFraction(loaded, total);
    burnDownload = { talkId: burnDownload.talkId, videoSlug: burnDownload.videoSlug,
                     runId: burnDownload.runId, loaded: loaded, total: total };
    if ((before === null) !== (after === null)
        || Math.floor((after || 0) * 100) !== Math.floor((before || 0) * 100)) {
      paintBurnRow(burnDownload.runId);
    }
  }

  // Minutes left in the render, or null when there is nothing honest to say.
  // The rate is measured from the render's own gate steps: renderFraction of the
  // encode took (now - renderStartedMs). Before the first gate completes there is
  // no rate at all — say nothing rather than invent one.
  function burnEtaMinutes(p) {
    if (!p.renderStartedMs) return null;
    var elapsed = Math.max(0, (Date.now() - p.renderStartedMs) / 1000);
    var seconds = renderEtaSeconds(p.renderFraction, elapsed);
    return seconds === null ? null : Math.max(1, Math.round(seconds / 60));
  }

  // Whole minutes since our first step started, FLOORED so the counter can never
  // overstate, and null below one minute: "1 min elapsed" after ten seconds is a
  // small lie, and the phase name carries the first minute on its own.
  // Whole minutes since the job started, floored — empty below one, because
  // "1 min elapsed" after ten seconds is a small lie and the phase name already
  // carries the first minute.
  //
  // A FINISHED run is measured to when it finished, never to now: Date.now()
  // keeps ticking after the run ends, so "done in N min" would grow for as long
  // as the tab stays open (a one-minute run read as 17).
  function burnElapsedMinutes(p) {
    if (!p.startedMs) return null;
    var until = (p.done || p.failed) ? (p.finishedMs || p.startedMs) : Date.now();
    var minutes = Math.floor(Math.max(0, until - p.startedMs) / 60000);
    return minutes >= 1 ? minutes : null;
  }

  // "Step 3 of 4 - Burning in the subtitles": the phase, never the raw English
  // step name the Actions API reports.
  function burnStepText(p) {
    // A terminal state says it in the title; an empty line under it is honest.
    if (p.done || p.failed) return '';
    // A step is running that this build does not know: the dispatched workflow is
    // not the one BURN_STEP_WEIGHTS describes. Say so — borrowing the last phase
    // we DID recognise would name the wrong one for as long as that step runs.
    if (p.unknownStep) return t('burn.unknown_step').replace('{step}', p.unknownStep);
    var number = burnPhaseNumber(p);
    var key = burnPhaseKey(p.label);
    // computeProgress() returns an empty label for the whole run-discovery window
    // (up to 60s), and the trailing 'Post ...' steps are not ours to name. Keep
    // saying burn.queued rather than leaving the user at a blank panel.
    if (!number || !key) return t('burn.queued');
    return t('burn.step_of')
      .replace('{n}', number)
      .replace('{total}', burnPhases().length)
      .replace('{step}', t('burn.step.' + key));
  }

  function renderBurnProgress(p) {
    var pct = p.done ? 100 : Math.round((Number(p.fraction) || 0) * 100);
    var track = ensureBurnTrack();
    if (track) {
      // Every state — including the discovery window's breathing first phase —
      // comes from burnSegments(). The driver only sets classes and geometry.
      var segs = burnSegments(p);
      for (var i = 0; i < segs.length; i++) {
        var part = burnTrack.parts[i];
        // 'empty' is the one case the breathing overlay is for: a phase that IS
        // running and has earned nothing to show. Once it has credited fill, the
        // fill is the whole truth — a tint over the rest of a 70%-wide segment
        // reads as a second, paler shade of progress (a measured 44% looked ~78%
        // done), and the alive-signal is the elapsed counter and the fill itself.
        var empty = segs[i].fill === 0 ? ' burn-seg--empty' : '';
        part.seg.className = 'burn-seg burn-seg--' + segs[i].state + empty;
        part.fill.style.width = Math.round(segs[i].fill * 100) + '%';
      }
      // A CSS width says nothing to a screen reader, so the progressbar publishes
      // its value as a number too.
      track.setAttribute('aria-valuenow', pct);
    }
    renderBurnStatus(p);
    // Remembered for retranslateBurnPanel(): the status line is composed text, so
    // a UI-language switch can only be honoured by drawing it again. Set BEFORE
    // the item is drawn — renderVideoItem() reads it to tell a finished run from
    // one that has not started.
    burnLastProgress = p;
    updateExportUi();
  }

  // Where a run died, said in the language and the vocabulary of the panel: the
  // PHASE, not the workflow's own "Render 40%". A step we cannot map to a phase
  // gets the generic sentence rather than a name we have no translation for — the
  // View-run link carries the gate-level detail for anyone who wants it.
  function burnFailureMessage(p) {
    var key = burnPhaseKey(p && p.failedStep);
    return key
      ? t('burn.failed_step').replace('{step}', t('burn.step.' + key))
      : t('burn.failed');
  }

  function renderBurnStatus(p) {
    var step = doc.getElementById('burn-step');
    if (step) {
      var text = burnStepText(p);
      // Written only when it actually changes: this span is the panel's live
      // region, and re-writing identical text makes a screen reader say it again.
      if (step.textContent !== text) step.textContent = text;
    }
    var minutes = burnElapsedMinutes(p);
    var elapsed = doc.getElementById('burn-elapsed');
    // The elapsed line is the alive-signal while a single gate runs for minutes
    // with nothing else moving — on a terminal state there is nothing left to be
    // alive for.
    if (elapsed) {
      elapsed.textContent = (minutes === null || p.done || p.failed)
        ? '' : t('burn.elapsed').replace('{min}', minutes);
    }
    var eta = doc.getElementById('burn-eta');
    if (!eta) return;
    // A finished run hands its video to the list at once, so there is no
    // "done in N min" to show for it here.
    if (p.done) {
      eta.textContent = '';
      return;
    }
    // Terminal failure wins over the projection: a run cancelled mid-render still
    // carries a render rate, and "about 9 min to go" next to a failure is a lie.
    var left = p.failed ? null : burnEtaMinutes(p);
    eta.textContent = left === null
      ? ''
      : t('burn.estimate_soft').replace('{min}', left);
  }

  // The render is a wait of many minutes that ends in a file. Two things could
  // silently make that file disagree with the preview it promises to match — the
  // subtitle language, and edits that have not reached main — so both are settled
  // BEFORE anything is dispatched rather than discovered afterwards.
  //
  // `opts.clip` ({startMs, endMs}) renders a fragment. Anything else — including
  // the stray arguments a click handler passes along — renders the whole video.
  function startBurn(opts) {
    var clip = (opts && typeof opts === 'object' && opts.clip) ? opts.clip : null;
    var talkId = deps.previewState() && deps.previewState().talkId;
    var videoSlug = deps.previewState() && deps.previewState().videoSlug;
    if (!talkId || !videoSlug) return Promise.resolve();
    // One render at a time. Without this an impatient second click dispatches a
    // second run and orphans the first one — it keeps burning Actions minutes
    // with no UI and no way back to it.
    if (burnFollowing || burnConfirming) return Promise.resolve();
    // The edited subtitles are not on any branch yet — rendering now would burn
    // the published text under a preview showing something else.
    if (burnSourceRef() === null) {
      updateExportUi();
      showToast(t('burn.wait_for_sync'));
      return Promise.resolve();
    }
    // The workflow burns final/uk.srt and has no language input, so a render
    // started over an English preview would come back Ukrainian. Refuse, and say
    // so — the item carries the same sentence as its title.
    if (burnLangMismatch()) {
      updateExportUi();
      showToast(burnWrongLangText());
      return Promise.resolve();
    }
    // Only warn when the render genuinely will not carry the edits: rendering
    // from a synced branch includes them, so the old "your edits will be missing"
    // dialog would be a lie there.
    var pending = (burnSourceRef() === burnRef(win)) ? burnPendingEdits() : 0;
    if (!pending) return dispatchBurn(talkId, videoSlug, clip);
    // The dispatch targets ref 'main' (see below), so pending edits are precisely
    // what the video will not show. Say it before the wait, not after it.
    // Dispatching against the draft PR's branch instead would include them; that
    // is the better answer and a separate change.
    burnConfirming = true;
    updateExportUi();
    return deps.confirm({
      title: t('burn.pending_title').replace('{n}', pending)
        .replace('{word}', pluralFor(pending, 'edits')),
      body: t('burn.pending_body'),
      confirmLabel: t(clip ? 'clip.create' : 'export.video_make'),
      cancelLabel: t('modal.cancel')
    }).then(function(ok) {
      burnConfirming = false;
      updateExportUi();
      if (!ok) return;
      // The dialog is a floating overlay the router does not tear down, so it can
      // be answered on a page it no longer belongs to. This closure still holds
      // the video it was opened for: dispatching it now would start a render for
      // one video and paint its progress onto another.
      if (talkId !== (deps.previewState() && deps.previewState().talkId)
          || videoSlug !== (deps.previewState() && deps.previewState().videoSlug)) return;
      return dispatchBurn(talkId, videoSlug, clip);
    }, function(err) {
      burnConfirming = false;
      updateExportUi();
      throw err;
    });
  }

  // The human titles that name the run in the Actions list. A talk missing from
  // the manifest yields empty strings, and the workflow falls back to
  // talk_id/video_slug — a nameless run is better than a blocked render.
  function burnRunTitles(talkId, videoSlug) {
    var talk = deps.manifest()
      ? deps.manifest().talks.find(function(t) { return t.id === talkId; }) : null;
    var video = talk
      ? (talk.videos || []).find(function(v) { return v.slug === videoSlug; }) : null;
    return { talkTitle: (talk && talk.title) || '',
             videoTitle: (video && video.title) || '' };
  }

  function dispatchBurn(talkId, videoSlug, clip) {
    stopBurnTimer();
    // Drop the old watch BEFORE the first await: an already-scheduled pollBurn
    // continuation still holds it, and `watch !== burnWatch` is what makes that
    // continuation give up instead of re-arming a second poll loop.
    burnWatch = null;
    setBurnFollowing(true);
    resetVideoItem();
    setBurnRunLink('');
    return burnGeometry().then(function(geometry) {
      var ratios = measureBurnRatios(geometry);
      var requestId = makeRequestId(Date.now());
      var titles = burnRunTitles(talkId, videoSlug);
      var inputs = buildBurnInputs(talkId, videoSlug, ratios, requestId, {
        sourceRef: burnSourceRef(),
        talkTitle: titles.talkTitle,
        videoTitle: titles.videoTitle,
        // Written into the run name, so the list of created videos can say how
        // large the subtitles were set when this one was made.
        subsScale: geometry.subsScale,
        clip: clip
      });
      // TWO refs, deliberately: the workflow file and tools/ come from the ref
      // this SPA was built against, the subtitles from `source_ref` above. An
      // edit-sync branch is cut from main ONCE and never fast-forwarded, so
      // dispatching against it would run whatever renderer main happened to have
      // on the day the reviewer first edited.
      return dispatchWorkflow(github.api(), getAuthToken(), BURN_WORKFLOW, burnRef(win), inputs)
        .then(function() {
          // The clip rides along so the item can say it is building a fragment,
          // after a reload as well as now.
          burnWatch = { requestId: requestId, runId: 0, runUrl: '', startedAt: Date.now(),
                        talkId: talkId, videoSlug: videoSlug, clip: clip || null };
          saveBurnState(burnWatch);
          pollBurn();
        });
    }).catch(function(err) {
      // A 403 here means the token predates the App's Actions grant — say that
      // plainly instead of echoing an opaque API message.
      showBurnError(err && err.status === 403
        ? t('burn.no_actions_permission')
        : (err && err.message) || String(err));
    });
  }

  function pollBurn() {
    if (!burnWatch) return;
    if (burnPollingFor === burnWatch) return;   // one loop per watch, however many callers
    var watch = burnWatch;   // pin it: navigating away swaps burnWatch mid-flight
    burnPollingFor = watch;
    var token = getAuthToken();
    var findRun = watch.runId
      ? Promise.resolve(watch.runId)
      : listWorkflowRuns(github.api(), token, BURN_WORKFLOW).then(function(runs) {
          var run = matchRun(runs, watch.requestId);
          if (run) {
            watch.runId = run.id;
            watch.runUrl = run.html_url || '';
            saveBurnState(watch);
            // Only touch the panel if it still belongs to this watch.
            if (watch === burnWatch) setBurnRunLink(watch.runUrl);
            return run.id;
          }
          // Dispatch to run creation is not instant — keep waiting, but not forever.
          if (Date.now() - watch.startedAt > BURN_RUN_WAIT_MS) {
            throw new Error(t('burn.run_not_found'));
          }
          return 0;
        });

    findRun.then(function(runId) {
      if (!runId) return null;
      return getRunJobs(github.api(), token, runId).then(function(jobs) { return jobs[0]; });
    }).then(function(job) {
      if (burnPollingFor === watch) burnPollingFor = null;
      // Abandon if the panel moved on: another video (watch swapped) or the user
      // hid this one (no longer following). Either way, do not re-arm the loop.
      if (watch !== burnWatch || !burnFollowing) return;
      var p = computeProgress(job, Date.now());
      // Done is never drawn: the item hands the finished video straight to the
      // list. computeProgress never reports done over a failure, so this cannot
      // hide one.
      if (p.done) { onBurnFinished(); return; }
      renderBurnProgress(p);
      // A job that died in "Set up job" (before any named step) comes back failed
      // with an empty failedStep, and a run cancelled mid-render still carries a
      // render rate that must not be shown.
      if (p.failed) {
        clearBurnState(watch.talkId, watch.videoSlug);
        showBurnError(burnFailureMessage(p));
        return;
      }
      burnTimer = win.setTimeout(pollBurn, BURN_POLL_MS);
    }).catch(function(err) {
      if (burnPollingFor === watch) burnPollingFor = null;
      if (watch !== burnWatch || !burnFollowing) return;
      showBurnError((err && err.message) || String(err));
    });
  }

  // The run finished and its video exists. The item does not show it: the video
  // joins the list of created videos, marked as the new one, and the item goes
  // straight back to offering a render — whole, or a fragment of the same
  // subtitles.
  function onBurnFinished() {
    stopBurnTimer();
    var watch = burnWatch;
    if (watch) {
      // Nothing is left to resume on the next visit: the list is where it lives.
      clearBurnState(watch.talkId, watch.videoSlug);
      burnJustFinished = { talkId: watch.talkId, videoSlug: watch.videoSlug,
                           requestId: watch.requestId };
    }
    burnWatch = null;
    burnLastProgress = null;
    // Success must never sit under a leftover error line.
    var err = doc.getElementById('burn-error');
    if (err) { err.textContent = ''; err.hidden = true; }
    clearBurnStatusLine();
    setBurnRunLink('');
    setBurnFollowing(false);   // the run is terminal — rendering again is allowed
    var menu = doc.getElementById('export-menu');
    if (menu && !menu.hidden) refreshBurnHistory();
  }

  // The menu is a menu: closing it stops the polling but keeps the recorded run,
  // so reopening picks the render back up and nothing is lost by tidying up.
  function closeExportMenu() {
    var menu = doc.getElementById('export-menu');
    if (!menu || menu.hidden) return;
    // Closed FIRST, before anything that can call back in here. updateExportUi()
    // closes the menu whenever the ref goes behind the screen, and
    // setBurnFollowing() calls updateExportUi() — so with this line last the two
    // recursed until the stack ran out, on every poll tick during a sync.
    menu.hidden = true;
    var btn = doc.getElementById('btn-export');
    if (btn) btn.setAttribute('aria-expanded', 'false');
    closeBurnMakeMenu();
    // Closing retires the rows' "the video has been downloaded" claims, their
    // errors and the "new" mark: the next open is a fresh look at the list, and
    // nothing is left on screen for a pending second look to fill.
    burnDownloaded = null;
    burnRowErrors = {};
    burnJustFinished = null;
    stopBurnHistoryRetry();
    // Not an unconditional stop: the fragment panel may still be open over the
    // run, and it is the one surface that cannot learn the render ended any other
    // way. It stops with the last surface, not with this one.
    syncBurnFollowing();
    updateExportUi();
  }

  // Opens the menu, picks the followed run back up unless it already failed, and
  // looks for the videos already created — afresh every time, because a render
  // may have finished since the last look, in this tab or anyone else's.
  function openExportMenu() {
    var menu = doc.getElementById('export-menu');
    if (!menu) return;
    menu.hidden = false;
    var btn = doc.getElementById('btn-export');
    if (btn) btn.setAttribute('aria-expanded', 'true');
    if (burnLastProgress) renderBurnProgress(burnLastProgress);
    // Picks the run back up unless it already reached a terminal state — a reopen
    // used to re-arm the poll for a run that had died and wore "Building, please
    // wait" for one API round-trip.
    syncBurnFollowing();
    updateExportUi();
    clearClipPanelOfMenu();
    refreshBurnHistory();
  }

  function toggleExportMenu() {
    var menu = doc.getElementById('export-menu');
    if (!menu) return;
    if (menu.hidden) openExportMenu(); else closeExportMenu();
  }

  // The menu carries no dismiss control of its own: leaving it IS closing it.
  // A click anywhere outside the ANCHOR closes it — the anchor, not the menu,
  // because the download button sits inside it and is the toggle, and because a
  // menu item must not dismiss the surface it is on before it has acted. The
  // fragment panel counts as inside as well: its create button opens this menu on
  // the render it just started, from inside that very click.
  function onBurnDocumentClick(e) {
    var menu = doc.getElementById('export-menu');
    if (!menu || menu.hidden) return;
    var target = e && e.target;
    if (target && target.closest && target.closest('.export-pop, .float-panel')) return;
    closeExportMenu();
  }

  // A surface floating over the page is expected to close on Escape too — the
  // keyboard's version of clicking away from it. The run goes on either way, and
  // the button is the way back to it. One Escape closes one surface, the topmost:
  // the choices, then the menu, then the fragment panel.
  function onBurnKeydown(e) {
    if (e.key !== 'Escape') return;
    // Someone above has already spent this key. SPA.confirm listens in the CAPTURE
    // phase and calls preventDefault() without stopping propagation, so cancelling
    // the pending-edits dialog reached here too — and took the fragment panel the
    // dialog was asked about down with it.
    if (e.defaultPrevented) return;
    // The preferences menu listens on the document AFTER this handler, so its
    // Escape cannot arrive marked as handled: it has to be looked at directly, or
    // one press closes the gear menu and the panel underneath it. (It can never be
    // open beside the export menu — opening either closes the other.)
    var prefs = doc.getElementById('prefs-menu');
    if (prefs && /(^|\s)open(\s|$)/.test(prefs.className || '')) return;
    var menu = doc.getElementById('export-menu');
    var menuOpen = !!(menu && !menu.hidden);
    var panel = doc.getElementById('clip-panel');
    var panelOpen = !!(panel && !panel.hidden);
    // Nothing of ours is open, so the key is not ours to take: it is shared with
    // the CSS-only fullscreen exit below.
    if (!menuOpen && !panelOpen) return;
    // In fs-mode the header — and with it this menu — and the panel are
    // display:none. There Escape belongs to leaving fullscreen.
    var view = doc.getElementById('view-preview');
    if (view && /(^|\s)fs-mode(\s|$)/.test(view.className || '')) return;
    if (menuOpen && burnMake.open) {
      closeBurnMakeMenu();
      var item = doc.getElementById('btn-burn-video');
      if (item && item.focus) item.focus();
      return;
    }
    if (menuOpen) { closeExportMenu(); return; }
    closeClipPanel();
  }

  // The video item never dispatches on a click: it opens its two errands, the
  // whole video or a fragment of it. Its face is decided in one place, so the
  // click asks the same question the label answered — a press on "please wait",
  // or on an item refused for its language, opens nothing.
  //
  // `e.detail === 0` marks a click the keyboard made (Enter or Space): focus moves
  // to the first choice, or a keyboard user would open choices they cannot reach.
  function videoItemAction(e) {
    var s = videoItemState({
      writeUser: ghWriteUser(),
      langMismatch: burnLangMismatch(),
      following: burnFollowing || burnConfirming
    });
    if (s.state !== 'start' || s.disabled) return Promise.resolve();
    // Pinned choices close on a second press. Hover-opened ones get pinned
    // instead: the pointer is already on them, and closing under it reads as the
    // press having undone the hover.
    if (burnMake.open && burnMake.pinned) {
      closeBurnMakeMenu();
      return Promise.resolve();
    }
    setBurnMake(true, true);
    if (e && e.detail === 0) {
      var first = doc.getElementById('btn-burn-full');
      if (first && first.focus) first.focus();
    }
    return Promise.resolve();
  }

  function setBurnMake(open, pinned) {
    if (burnMake.timer) { win.clearTimeout(burnMake.timer); burnMake.timer = null; }
    burnMake.open = !!open;
    burnMake.pinned = !!(open && pinned);
    var choices = doc.getElementById('burn-make-menu');
    if (choices) choices.hidden = !burnMake.open;
    var item = doc.getElementById('btn-burn-video');
    if (item) item.setAttribute('aria-expanded', burnMake.open ? 'true' : 'false');
    if (burnMake.open) clearClipPanelOfMenu();
  }

  function closeBurnMakeMenu() {
    if (burnMake.open || burnMake.timer) setBurnMake(false, false);
  }

  // Hover is a mouse's way in, and only where the choices fly out. A touch screen
  // has no hover to give, and on a narrow screen the choices unfold under the item
  // (components.css), where opening on a passing pointer would shove the list of
  // created videos about beneath it. The query mirrors that stylesheet's.
  function burnMakeHoverable(e) {
    if (!e || e.pointerType !== 'mouse') return false;
    return !!(win.matchMedia
      && win.matchMedia('(hover: hover) and (min-width: 641px)').matches);
  }

  function burnMakeHover(e, entering) {
    if (!burnMakeHoverable(e)) return;
    if (entering) {
      if (burnMake.timer) { win.clearTimeout(burnMake.timer); burnMake.timer = null; }
      if (burnMake.open) return;
      var s = videoItemState({ writeUser: ghWriteUser(), langMismatch: burnLangMismatch(),
                               following: burnFollowing || burnConfirming });
      if (s.state === 'start' && !s.disabled) setBurnMake(true, false);
      return;
    }
    if (!burnMake.open || burnMake.pinned || burnMake.timer) return;
    burnMake.timer = win.setTimeout(function() {
      burnMake.timer = null;
      if (!burnMake.pinned) setBurnMake(false, false);
    }, BURN_MAKE_GRACE_MS);
  }

  // The first choice: exactly the render a click on the item used to start.
  function burnFullVideo() {
    closeBurnMakeMenu();
    return startBurn();
  }

  // The published subtitle file, from the SAME ref the render reads — so the two
  // downloads can never disagree about what "the subtitles" are. The language is
  // the one on screen: this file is what the reviewer is looking at, unlike the
  // video, which the workflow only ever burns in Ukrainian.
  function downloadSrt() {
    var talkId = deps.previewState() && deps.previewState().talkId;
    var videoSlug = deps.previewState() && deps.previewState().videoSlug;
    var lang = (deps.previewState() && deps.previewState().srtLang) || BURN_LANG;
    var ref = burnSourceRef();
    if (!talkId || !videoSlug || ref === null) return Promise.resolve();
    var url = 'https://raw.githubusercontent.com/' + github.repo() + '/' + ref + '/'
      + exportSrtPath(talkId, videoSlug, lang);
    return deps.fetch(url).then(function(resp) {
      if (!resp.ok) {
        throw new Error(t('export.srt_failed').replace('{status}', resp.status));
      }
      return resp.blob();
    }).then(function(blob) {
      saveBlob(blob, exportSrtName(talkId, videoSlug, lang));
    }).catch(function(err) {
      showToast((err && err.message) || String(err));
    });
  }

  // One anchor-click download, shared by the subtitle file and the buffered
  // video path. The object URL is revoked late: revoking it synchronously can
  // cancel the download the click just started.
  function saveBlob(blob, name) {
    var url = URL.createObjectURL(blob);
    var a = doc.createElement('a');
    a.href = url; a.download = name;
    a.click();
    win.setTimeout(function() { URL.revokeObjectURL(url); }, 10000);
  }

  // Called on every preview entry. Drops the previous video's watch, list and
  // fragment panel, and picks up this video's render if one is still recorded.
  function resumeBurnWatch(talkId, videoSlug) {
    stopBurnTimer();
    // Every early return below means "nothing is being followed here", so reset
    // first and only re-arm once a run is actually picked back up. The state —
    // the previous video's run, result, run link and error line included — is
    // cleared BEFORE setBurnFollowing() repaints: painting first left video A's
    // readout (and its error) on a video B that never rendered, because the
    // early returns repaint nothing after the clear.
    burnWatch = null;
    burnLastProgress = null;
    // "One render at a time" is scoped to a preview. An unanswered pending-edits
    // dialog, stranded by a navigation, would otherwise refuse every render on
    // every video until someone found and dismissed it.
    burnConfirming = false;
    setBurnRunLink('');
    var err = doc.getElementById('burn-error');
    if (err) { err.textContent = ''; err.hidden = true; }
    // The previous video's rows go, and an answer still out for them is dropped.
    burnHistorySeq++;
    stopBurnHistoryRetry();
    burnHistory = { status: 'idle', entries: [], errorKey: '' };
    renderBurnHistory();
    // The panel's times were read off the video being left.
    closeClipPanel();
    closeExportMenu();
    setBurnFollowing(false);
    var raw = null;
    try { raw = storage.getItem(burnStateKey(talkId, videoSlug)); } catch (e) {}
    if (!raw) return;
    var saved = null;
    try { saved = JSON.parse(raw); } catch (e) {}
    if (!saved || !saved.requestId) return;
    if (Date.now() - (saved.startedAt || 0) > BURN_STATE_TTL_MS) {
      clearBurnState(talkId, videoSlug);
      return;
    }
    // Following a run needs the API — a read-only or signed-out session cannot.
    if (!ghWriteUser() || !getAuthToken()) return;
    burnWatch = saved;
    // The recorded run may still be in flight — follow it, and keep the item
    // showing progress until this poll reaches a terminal state. The menu stays
    // closed: a resumed render is not a reason to open a menu over the preview.
    // Hence the START half by name, not syncBurnFollowing(): with no surface open
    // the synchronising one would refuse this very follow.
    resetVideoItem();
    setBurnRunLink(saved.runUrl);
    armBurnFollowing();
  }

  // The ZIP reader throws SYNCHRONOUSLY on a ZIP64 archive (js/burn_artifact.js
  // refuses to misread the sentinels) and DecompressionStream can throw where it
  // is unsupported. Wrapping the whole body keeps those on the promise chain, so
  // downloadBurned()'s .catch() reports them instead of letting them escape.
  function extractBurnedMp4(bytes) {
    try {
      // upload-artifact writes a streaming ZIP, so local headers may say zero —
      // the central directory is the only trustworthy source of sizes.
      var entry = pickMp4Entry(readCentralDirectory(bytes, findEocd(bytes)));
      if (!entry) throw new Error(t('burn.no_mp4'));
      var at = localDataOffset(bytes, entry.localHeaderOffset);
      // STORED is always our case (upload-artifact runs at compression-level: 0)
      // and it is the case where the payload is gigabytes, so take a VIEW rather
      // than a copy: Blob reads a view's bytes exactly, and one full-size
      // allocation of a feature-length MP4 disappears for free.
      if (entry.method === 0) {
        return Promise.resolve({ bytes: bytes.subarray(at, at + entry.compressedSize),
                                 name: entry.name });
      }
      // A deflated entry must NOT be viewed: those bytes are compressed, and
      // handing them on unchanged would be a silently corrupt file.
      var data = bytes.slice(at, at + entry.compressedSize);
      return new Response(new Blob([data]).stream()
          .pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()
        .then(function(b) { return { bytes: new Uint8Array(b), name: entry.name }; });
    } catch (err) {
      return Promise.reject(err);
    }
  }

  // ---- streaming: the video goes from the network into the file, unbuffered ----
  //
  // A Range header survives the API's 302 to the pre-signed blob (measured
  // against a real artifact), so the browser can read the ZIP in pieces through
  // the same URL — it never sees the blob URL, which CORS would not let it read
  // anyway. Three small requests locate the mp4: a tail window carrying the
  // central directory, the entry's own local header, then the data range, which
  // is piped straight into the file handle. Nothing larger than the tail window
  // is ever held, so the video's size stops mattering.
  function burnRangeFetch(url, token, range) {
    return deps.fetch(url, { headers: { Authorization: 'Bearer ' + token, Range: range } });
  }

  // "bytes 1000-1999/28978456" -> {start, end, total}. A 416 answers with the
  // unsatisfied form "bytes */28978456", which carries no window but does say
  // how long the file is — the one thing that response is useful for.
  function parseContentRange(value) {
    var m = /bytes\s+(?:(\d+)-(\d+)|\*)\/(\d+)/.exec(String(value || ''));
    if (!m) return null;
    return { start: m[1] === undefined ? null : Number(m[1]),
             end: m[2] === undefined ? null : Number(m[2]),
             total: Number(m[3]) };
  }

  // One window of the artifact, `start` to `end` inclusive and both absolute —
  // or null when the server ignored the Range header and answered 200 with the
  // WHOLE file, which written as if it were the slice would produce garbage.
  //
  // The range is always explicit. Measured against the real artifact: the blob
  // host the API redirects to ignores a suffix range (bytes=-N) and sends
  // everything, and an open-ended bytes=N- would be unbounded whenever the size
  // the API reported is short of the truth.
  function fetchZipWindow(url, token, start, end) {
    return burnRangeFetch(url, token, 'bytes=' + start + '-' + end).then(function(resp) {
      if (resp.status === 416) {
        // The artifact is shorter than the API said. Measured with an Origin
        // set, the blob host sends a DIFFERENT Access-Control-Expose-Headers per
        // status: Content-Range is on the 416 list and absent from the 206 one —
        // so only here can the browser read the real length and ask again.
        var over = parseContentRange(resp.headers && resp.headers.get('Content-Range'));
        var past = new Error('burn: requested range is past the end of the artifact');
        past.artifactTotal = over && over.total;
        throw past;
      }
      if (!resp.ok) throw new Error(t('burn.download_failed').replace('{status}', resp.status));
      if (resp.status !== 206) {
        // Don't leave a whole-artifact download running for a body we discard.
        if (resp.body && resp.body.cancel) resp.body.cancel();
        return null;
      }
      // Content-Range is not a CORS-safelisted response header and the blob host
      // does not expose it on a 206, so the window sits where we asked for it —
      // the header only corroborates that, where it can be read at all.
      var cr = parseContentRange(resp.headers && resp.headers.get('Content-Range'));
      // These windows are kilobytes; the prohibition on arrayBuffer() is about
      // the data range below, which is the one that would be gigabytes.
      return resp.arrayBuffer().then(function(buf) {
        return { bytes: new Uint8Array(buf),
                 base: (cr && cr.start !== null) ? cr.start : start };
      });
    });
  }

  // Locates the mp4's data range, or returns null when this artifact cannot be
  // streamed and the buffered path should take it. `total` is the artifact's
  // length as the API reported it.
  function locateBurnedMp4(url, token, total, tailBytes) {
    var from = Math.max(0, total - tailBytes);
    return fetchZipWindow(url, token, from, total - 1).then(function(win) {
      if (!win) return null;
      var entries = null;
      try {
        var at = findEocd(win.bytes);
        if (at >= 0) entries = readCentralDirectory(win.bytes, at, win.base);
      } catch (err) {
        // A window that stops short of the directory is a "fetch more" problem;
        // a ZIP64 refusal is not, and must not be retried into silence.
        if (!err || !err.needsLargerWindow) throw err;
      }
      if (!entries || !entries.length) {
        // A ZIP comment, more entries than one, or a reported size that is not
        // quite the archive's: one larger window covers all of those. Past that,
        // hand the archive to the buffered path rather than guess at its shape.
        if (tailBytes < BURN_TAIL_RETRY_BYTES) {
          return locateBurnedMp4(url, token, total, BURN_TAIL_RETRY_BYTES);
        }
        return null;
      }
      var entry = pickMp4Entry(entries);
      // The directory parsed cleanly and holds no mp4 — downloading the whole
      // archive would only reach the same answer more slowly.
      if (!entry) throw new Error(t('burn.no_mp4'));
      // A deflated entry must never be streamed: piping those bytes to disk
      // writes a file that looks fine until it is played. upload-artifact runs
      // at compression-level: 0, so this does not arise — and if it ever did,
      // the buffered path below decompresses it properly.
      if (entry.method !== 0) return null;
      return fetchZipWindow(url, token, entry.localHeaderOffset,
          Math.min(entry.localHeaderOffset + BURN_LFH_BYTES - 1, total - 1))
        .then(function(hdr) {
          if (!hdr) return null;
          // From the entry's OWN local header: its name and extra lengths can
          // differ from the central directory's copy, and a data range computed
          // from the wrong one is silently misaligned.
          return { name: entry.name, size: entry.compressedSize,
                   start: localDataOffset(hdr.bytes, entry.localHeaderOffset, hdr.base) };
        });
    }, function(err) {
      // Exactly one correction: ask again from the length the server itself
      // reported. A second 416 against that length would mean something we
      // cannot reason about, so the buffered path takes it.
      if (err && err.artifactTotal && err.artifactTotal !== total) {
        return locateBurnedMp4(url, token, err.artifactTotal, tailBytes);
      }
      if (err && err.artifactTotal !== undefined) return null;
      throw err;
    });
  }

  // `onProgress(bytesSoFar)` is optional. When it is given the reader loop is used
  // even where pipeTo exists: pipeTo hands the whole body over and reports
  // nothing, and a silent transfer is exactly what this argument is here to fix.
  // The loop awaits each write, so backpressure survives.
  function pumpToWritable(body, writable, onProgress) {
    // pipeTo closes the stream itself; the reader loop has to.
    if (body.pipeTo && !onProgress) return body.pipeTo(writable);
    var reader = body.getReader();
    var loaded = 0;
    return (function step() {
      return reader.read().then(function(r) {
        if (r.done) return writable.close();
        loaded += (r.value && r.value.length) || 0;
        if (onProgress) onProgress(loaded);
        return writable.write(r.value).then(step);
      });
    })();
  }

  function streamBurnedMp4(url, token, file, name) {
    // The picker opens before the video is asked for, so a cancel costs nothing
    // and the bytes have somewhere to go the moment they arrive.
    return win.showSaveFilePicker({
      suggestedName: name,
      types: [{ description: 'MP4 video', accept: { 'video/mp4': ['.mp4'] } }]
    }).catch(function(err) {
      // As in saveMp4: cancelling the DIALOG is a deliberate no-op. Only this
      // call is wrapped — an AbortError raised once the transfer is under way
      // means a half-written file, and swallowing that would report a truncated
      // video as a finished download.
      if (err && err.name === 'AbortError') return null;
      throw err;
    }).then(function(handle) {
      if (!handle) return;
      return burnRangeFetch(url, token,
          'bytes=' + file.start + '-' + (file.start + file.size - 1))
        .then(function(resp) {
          // The tail already proved this server honours Range; a 200 here would
          // be the whole ZIP, and writing it would leave a broken mp4 on disk.
          if (resp.status !== 206 || !resp.body) {
            // Don't leave a whole-artifact transfer running for a body nobody
            // will read.
            if (resp.body && resp.body.cancel) resp.body.cancel();
            throw new Error(t('burn.range_ignored'));
          }
          return handle.createWritable().then(function(w) {
            return pumpToWritable(resp.body, w, function(loaded) {
              advanceBurnDownload(loaded, file.size);
            });
          }).then(function() {
            // Written through the dialog's own file handle, this lands in no
            // downloads list, behind no shelf, with no progress of its own — a
            // few hundred MB arrive in silence while the menu says nothing more.
            // (The subtitle file goes through an anchor and DOES appear there,
            // so without this the two downloads behaved differently for no
            // reason the user could see.)
            markBurnDownloaded();
            showToast(t('burn.saved').replace('{name}', name));
          });
        });
    });
  }

  // The path for browsers without a save dialog, and for the archives streaming
  // refuses. It holds the whole video in memory, so past a point the allocation
  // simply fails and the tab dies with an untranslated error the user cannot act
  // on: say the size and point at the run instead.
  //
  // The body is read chunk by chunk ONLY so the byte counter can move: this is
  // the whole transfer UI a Firefox reviewer gets. GitHub's artifact host can
  // crawl for minutes, and a silent arrayBuffer() gulp over that left the item
  // saying "downloading, please wait" with no sign of life — reported as broken
  // while the transfer was in fact running.
  function downloadBurnedBuffered(url, token, art, name) {
    if (art.size_in_bytes > BURN_MAX_DOWNLOAD_BYTES) {
      throw new Error(t('burn.too_large')
        .replace('{size}', (art.size_in_bytes / BURN_GB).toFixed(1)));
    }
    return deps.fetch(url, { headers: { Authorization: 'Bearer ' + token } })
      .then(function(resp) {
        if (!resp.ok) throw new Error(t('burn.download_failed').replace('{status}', resp.status));
        if (!resp.body || !resp.body.getReader) return resp.arrayBuffer().then(function(buf) {
          return new Uint8Array(buf);
        });
        // The ZIP is stored (compression-level 0), so the body length matches
        // the API's size_in_bytes; Content-Length corroborates where exposed.
        var total = Number(resp.headers && resp.headers.get
          && resp.headers.get('Content-Length')) || art.size_in_bytes || 0;
        var reader = resp.body.getReader();
        var chunks = [], loaded = 0;
        return (function step() {
          return reader.read().then(function(r) {
            if (r.done) {
              var out = new Uint8Array(loaded), off = 0;
              for (var i = 0; i < chunks.length; i++) { out.set(chunks[i], off); off += chunks[i].length; }
              return out;
            }
            chunks.push(r.value);
            loaded += (r.value && r.value.length) || 0;
            advanceBurnDownload(loaded, total);
            return step();
          });
        })();
      }).then(function(bytes) {
        return extractBurnedMp4(bytes);
      }).then(function(file) {
        return saveMp4(file.bytes, name);
      });
  }

  // Downloads the video a row of the list stands for. The row knows its run, so
  // no watch is consulted: this serves any finished render in the list, by
  // anyone, as well as the one that finished a minute ago.
  function downloadBurned(runId) {
    var entry = burnEntry(runId);
    if (!entry) return Promise.resolve();
    // One transfer at a time. burnDownload is a single slot: a second one rebrands
    // the first one's chunks, makes the counter flicker between two totals, and
    // whichever finishes first clears the readout of the one still going. A
    // transfer deliberately outlives its preview, so "another video's" is a real
    // case, not a double-click.
    if (burnDownload) { showToast(t('burn.one_at_a_time')); return Promise.resolve(); }
    var token = getAuthToken();
    var talkId = deps.previewState() && deps.previewState().talkId;
    var videoSlug = deps.previewState() && deps.previewState().videoSlug;
    // The name it is saved under says which video and, for a fragment, which
    // span: several of them end up in one folder, and the archive entry is named
    // the same for every render of a video.
    var name = burnedVideoName(talkId, videoSlug, entry.clip);
    delete burnRowErrors[runId];
    // From the click, not from the first byte: locating the mp4 inside the
    // artifact is itself three requests, and a row that looks idle after a click
    // reads as a row that did nothing.
    setBurnDownload({ talkId: talkId, videoSlug: videoSlug, runId: runId,
                      loaded: 0, total: 0 });
    return listRunArtifacts(github.api(), token, runId).then(function(arts) {
      var art = arts[0];
      if (!art) throw new Error(t('burn.no_artifact'));
      // Artifacts vanish after the 7-day retention — name that, don't show a 404.
      if (art.expired) throw new Error(t('burn.expired'));
      var url = github.api() + '/actions/artifacts/' + art.id + '/zip';
      // Streaming needs a save dialog to write into and a length to count the
      // tail back from; without either, the buffered path is the only one.
      if (!win.showSaveFilePicker || !art.size_in_bytes) {
        return downloadBurnedBuffered(url, token, art, name);
      }
      return locateBurnedMp4(url, token, art.size_in_bytes, BURN_TAIL_BYTES).then(function(file) {
        if (!file) return downloadBurnedBuffered(url, token, art, name);
        return streamBurnedMp4(url, token, file, name);
      });
    }).catch(function(err) {
      // Into that row alone. When the row is not on screen — the reviewer moved
      // to another video — the message waits with it, and nothing else is written.
      burnRowErrors[runId] = (err && err.message) || String(err);
      paintBurnRow(runId);
    }).then(function() {
      // One exit for every outcome. The catch above swallows the rejection, so
      // this runs after a failure too — and a row still saying "downloading,
      // please wait" over a dead transfer can never be pressed again.
      setBurnDownload(null);
    });
  }

  function saveMp4(bytes, name) {
    var blob = new Blob([bytes], { type: 'video/mp4' });
    if (win.showSaveFilePicker) {
      return win.showSaveFilePicker({
        suggestedName: name,
        types: [{ description: 'MP4 video', accept: { 'video/mp4': ['.mp4'] } }]
      }).then(function(handle) {
        return handle.createWritable().then(function(w) {
          return w.write(blob).then(function() { return w.close(); });
        }).then(function() {
          // Same silence as the streaming path: written through the dialog's own
          // handle, this lands in no downloads list and behind no shelf.
          markBurnDownloaded();
          showToast(t('burn.saved').replace('{name}', name));
        });
      }).catch(function(err) {
        // Escape/Cancel in the save dialog rejects with AbortError. A deliberate
        // cancel is not a failure: swallow it so the panel stays in its finished
        // state and the user can click Download again. Everything else still
        // propagates to downloadBurned()'s .catch().
        if (err && err.name === 'AbortError') return;
        throw err;
      });
    }
    // Safari/Firefox: no save dialog, so the file lands in the Downloads folder
    // without asking — and, unlike the streaming path, it was assembled in
    // memory first. The toast says both, because the memory is why a long talk
    // can fail here and not in a browser that has a picker.
    markBurnDownloaded();
    showToast(t('burn.memory_fallback'));
    saveBlob(blob, name);
    return Promise.resolve();
  }

  // ---- the videos already created ----

  function burnEntry(runId) {
    var entries = burnHistory.entries || [];
    for (var i = 0; i < entries.length; i++) {
      if (entries[i].runId === runId) return entries[i];
    }
    return null;
  }

  function stopBurnHistoryRetry() {
    if (burnHistoryRetry) { win.clearTimeout(burnHistoryRetry); burnHistoryRetry = null; }
  }

  // One look at the list for the video on screen. A session that cannot use the
  // API has nothing to look with; data-gh-only hides its section anyway.
  // `attempt` counts the looks made for a render that has just finished.
  function refreshBurnHistory(attempt) {
    var tries = attempt || 0;
    stopBurnHistoryRetry();
    var talkId = deps.previewState() && deps.previewState().talkId;
    var videoSlug = deps.previewState() && deps.previewState().videoSlug;
    var user = ghWriteUser();
    var token = getAuthToken();
    var seq = ++burnHistorySeq;
    if (!talkId || !videoSlug || !user || !token) {
      burnHistory = { status: 'idle', entries: [], errorKey: '' };
      renderBurnHistory();
      return Promise.resolve();
    }
    // Whatever is already listed for THIS video stays on screen while the next
    // look is out, with the spinner beside it rather than in its place. The look
    // made when a render finishes is retried for about twelve seconds, and
    // blanking the list for that long took the readout of a transfer running on
    // one of those rows down with it. Entering another video clears the rows
    // outright (resumeBurnWatch), so none can ever be shown under the wrong one.
    burnHistory = { status: 'loading', entries: burnHistory.entries || [], errorKey: '' };
    renderBurnHistory();
    var now = Date.now();
    return listBurnRuns(github.api(), token, BURN_WORKFLOW, burnHistorySince(now)).then(function(runs) {
      if (seq !== burnHistorySeq) return;
      var entries = burnHistoryEntries(runs, { talkId: talkId, videoSlug: videoSlug,
                                               login: user.login, nowMs: now });
      // The run a render finished in is marked successful a moment after its job
      // completes (up to a second on real runs), and the runs search can lag
      // further. A look that misses it keeps the spinner and looks again, a few
      // times, rather than show a list that seems to have lost the video.
      var awaited = !!(burnJustFinished && burnJustFinished.talkId === talkId
        && burnJustFinished.videoSlug === videoSlug
        && !entries.some(function(e) { return e.requestId === burnJustFinished.requestId; }));
      if (awaited && tries < BURN_HISTORY_RETRIES) {
        burnHistoryRetry = win.setTimeout(function() {
          burnHistoryRetry = null;
          refreshBurnHistory(tries + 1);
        }, BURN_HISTORY_RETRY_MS);
        return;
      }
      burnHistory = { status: 'ready', entries: entries, errorKey: '' };
      renderBurnHistory();
    }, function(err) {
      if (seq !== burnHistorySeq) return;
      // A 403 has the same cause as a refused dispatch — a token that predates
      // the App's Actions grant — so it gets the same sentence.
      //
      // The rows are carried over exactly as the loading branch carries them: a
      // look that failed learned nothing, so it has nothing to take away. Dropping
      // them took the readout of a transfer running on one of those rows down too,
      // and a 403 never recovers, so they never came back. The note above says the
      // look failed; renderBurnHistory's row-count rule keeps the rows under it.
      burnHistory = { status: 'error', entries: burnHistory.entries || [],
                      errorKey: (err && err.status === 403)
                        ? 'burn.no_actions_permission' : 'history.failed' };
      renderBurnHistory();
    });
  }

  function renderBurnHistory() {
    var spinner = doc.getElementById('burn-history-spinner');
    var note = doc.getElementById('burn-history-note');
    var list = doc.getElementById('burn-history-list');
    if (!spinner || !note || !list) return;
    var h = burnHistory;
    spinner.hidden = h.status !== 'loading';
    var noteKey = h.status === 'error' ? h.errorKey
      : ((h.status === 'ready' && !h.entries.length) ? 'history.empty' : '');
    note.textContent = noteKey ? t(noteKey) : '';
    note.hidden = !noteKey;
    // Rebuilt rather than patched: the rows are few, and everything a row shows
    // lives outside it, so a rebuild can never forget a piece of it.
    list.innerHTML = '';
    burnRows = {};
    // Rows, not status, decide: a look still out — or one that failed — carries
    // the ones the last one found, and they stay on screen beside the spinner or
    // under the failure note. Only 'idle' empties the list, and it does so by
    // holding no entries, so no status needs to be named here.
    var show = h.entries.length > 0;
    list.hidden = !show;
    // The rows are the tallest thing in the menu and they land a round-trip after
    // it opened: the panel stepped aside from a menu that was still empty, and
    // would otherwise be sitting over the rows it made room for.
    if (!show) { clearClipPanelOfMenu(); return; }
    for (var i = 0; i < h.entries.length; i++) list.appendChild(buildBurnRow(h.entries[i]));
    clearClipPanelOfMenu();
  }

  // A row: one button that downloads, and under it the transfer's own readout —
  // the same track, counter and error line the render item uses, so a transfer
  // reads the same wherever it happens.
  function buildBurnRow(entry) {
    function node(tag, cls) {
      var el = doc.createElement(tag);
      el.className = cls;
      return el;
    }
    var li = node('li', 'export-history__row');
    li.setAttribute('data-run', String(entry.runId));
    var button = node('button', 'export-item export-history__item');
    button.type = 'button';
    button.onclick = function() { downloadBurned(entry.runId); };
    var text = node('span', 'export-history__text');
    var label = node('span', 'export-item__label');
    var detail = node('span', 'export-history__detail');
    text.appendChild(label);
    text.appendChild(detail);
    var badge = node('span', 'export-history__new');
    var icon = node('span', 'export-history__icon');
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = exportIconSvg();
    button.appendChild(text);
    button.appendChild(badge);
    button.appendChild(icon);
    var track = node('div', 'burn-track');
    track.setAttribute('role', 'progressbar');
    track.setAttribute('aria-valuemin', '0');
    track.setAttribute('aria-valuemax', '100');
    track.hidden = true;
    var seg = node('div', 'burn-seg');
    seg.setAttribute('aria-hidden', 'true');
    var fill = node('div', 'burn-seg__fill');
    seg.appendChild(fill);
    track.appendChild(seg);
    var meta = node('p', 'export-item__meta');
    meta.hidden = true;
    var error = node('p', 'burn-panel__error');
    error.setAttribute('role', 'alert');
    error.hidden = true;
    li.appendChild(button);
    li.appendChild(track);
    li.appendChild(meta);
    li.appendChild(error);
    // The <li> is kept because the hover tint lives on it, not on the button: a
    // row that refuses a click has to be able to turn that tint off.
    burnRows[entry.runId] = { entry: entry, li: li, button: button, label: label,
                              badge: badge, detail: detail, track: track, fill: fill,
                              meta: meta, error: error };
    paintBurnRow(entry.runId);
    return li;
  }

  // Everything a row says, from state kept outside it: the entry, the transfer
  // slot, the landed claim and the row's error. Called on build, on each whole
  // percent of a transfer, and on every exit from one.
  function paintBurnRow(runId) {
    var row = burnRows[runId];
    if (!row) return;
    var e = row.entry;
    var s = historyRowState({
      downloading: !!(burnDownload && burnDownload.runId === runId),
      downloaded: !!(burnDownloaded && burnDownloaded.runId === runId)
    });
    // When, then whose — but only when it is someone else's: the reviewer knows
    // their own, and a 320px menu has better use for the room.
    row.label.textContent = historyWhen(e.createdMs, deps.currentLang() === 'uk' ? 'uk-UA' : 'en-GB')
      + (e.mine ? '' : ' · ' + e.actor);
    var span = e.clip
      ? formatClipTime(e.clip.startMs, { trimZeroMs: true }) + '–'
        + formatClipTime(e.clip.endMs, { trimZeroMs: true })
      : t('history.full');
    row.detail.textContent = t('history.scale').replace('{n}', e.scalePct) + ' · ' + span;
    var fresh = !!(burnJustFinished && burnJustFinished.requestId === e.requestId);
    row.badge.textContent = fresh ? t('history.new') : '';
    row.badge.hidden = !fresh;
    row.button.disabled = s.disabled;
    // Self-synced for translatePage(); the language toggle also rebuilds the rows
    // (retranslateBurnPanel), which puts the empty title of a busy row back.
    //
    // Absent only while the bytes move — a press then goes nowhere, and a tooltip
    // offering one would be a lie. A row carrying the landed claim keeps it: the
    // label is a date, so this sentence is the only thing that says what pressing
    // does, and it went missing exactly when the row had most to explain.
    row.button.setAttribute('data-i18n-title', 'history.download');
    row.button.title = s.disabled ? '' : t('history.download');
    if (s.state === 'downloading') {
      var d = burnDownload;
      var fraction = downloadFraction(d.loaded, d.total);
      // No length, no bar: an empty track sitting at zero for the minutes the
      // buffered path can take reads as broken, and a bar that cannot move is not
      // a smaller version of one that can. The line under it says the transfer is
      // running, which is the fact.
      row.track.hidden = fraction === null;
      row.track.setAttribute('aria-valuenow', String(Math.round((fraction || 0) * 100)));
      row.track.setAttribute('data-i18n-aria-label', 'export.video_downloading');
      row.track.setAttribute('aria-label', t('export.video_downloading'));
      row.fill.style.width = ((fraction || 0) * 100) + '%';
      row.meta.hidden = false;
      row.meta.textContent = fraction === null
        ? t('export.video_downloading')
        : t('burn.downloaded').replace('{done}', megabytes(d.loaded))
                              .replace('{total}', megabytes(d.total));
    } else {
      row.track.hidden = true;
      row.meta.hidden = s.state !== 'downloaded';
      row.meta.textContent = s.state === 'downloaded' ? t('export.video_downloaded') : '';
    }
    var err = burnRowErrors[runId] || '';
    row.error.textContent = err;
    row.error.hidden = !err;
    // The row's own classes, written LAST: this is the first point where the
    // track, the note and the error line have all been decided, so the row can be
    // described from what is actually on screen rather than from a second reading
    // of the state that put it there. Both are classes rather than CSS-only
    // :has() tricks, so the node suite can see the decisions the stylesheet acts
    // on.
    //
    //   --busy       the tint is the row's, so the row is what has to stop
    //                wearing it: a highlight under the pointer promises a click,
    //                and a row mid-transfer would refuse one.
    //   --continued  something is showing beneath the button, so the row's box
    //                has to close under it. The tint made that box visible and it
    //                was open at the bottom — 6px above the first line from the
    //                button's own padding, nothing at all below the note — which
    //                reads as a block cropped short rather than as the thing the
    //                note belongs to. NOT hover-conditional: the spacing is right
    //                either way, and a padding that arrived with the pointer
    //                would make the row jump under it.
    var continued = !row.track.hidden || !row.meta.hidden || !row.error.hidden;
    row.li.className = 'export-history__row'
      + (s.disabled ? ' export-history__row--busy' : '')
      + (continued ? ' export-history__row--continued' : '');
    // A transfer's track, counter and error line all appear under the row and
    // make the menu taller while the panel sits where the shorter menu left room.
    clearClipPanelOfMenu();
  }

  // ---- the fragment panel ----

  function clipPanelOpenFor(talkId, videoSlug) {
    var panel = doc.getElementById('clip-panel');
    return !!(panel && !panel.hidden && clipPanelVideo
      && clipPanelVideo.talkId === talkId && clipPanelVideo.videoSlug === videoSlug);
  }

  // The second choice. The menu closes under it: the panel is where the reviewer
  // works now.
  function openClipPanel() {
    var talkId = deps.previewState() && deps.previewState().talkId;
    var videoSlug = deps.previewState() && deps.previewState().videoSlug;
    var panel = doc.getElementById('clip-panel');
    var start = doc.getElementById('clip-start');
    var end = doc.getElementById('clip-end');
    if (!talkId || !videoSlug || !panel || !start || !end) return Promise.resolve();
    closeBurnMakeMenu();
    closeExportMenu();
    // Reopened on the same video, the panel keeps what the reviewer had set; on
    // another video it starts again from the beginning to the whole length.
    var same = !!(clipPanelVideo && clipPanelVideo.talkId === talkId
                  && clipPanelVideo.videoSlug === videoSlug);
    if (!same) {
      start.value = formatClipTime(0, { trimZeroMs: true });
      end.value = '';
      clipDurationMs = null;
    }
    clipPanelVideo = { talkId: talkId, videoSlug: videoSlug };
    panel.hidden = false;
    // The panel is now the surface showing the run the menu it replaced was
    // showing: it takes the poll over rather than letting it stop with the menu.
    syncBurnFollowing();
    placeClipPanel();
    paintClipProblem();
    if (start.focus) start.focus();
    var player = deps.previewState().player;
    if (!player || !player.getDuration) return Promise.resolve();
    return player.getDuration().then(function(sec) {
      if (!clipPanelOpenFor(talkId, videoSlug)) return;
      var ms = Math.round(Number(sec) * 1000);
      if (!(ms > 0)) return;
      clipDurationMs = ms;
      // The end starts as the whole length — never over a value already there.
      if (!end.value) end.value = formatClipTime(ms, { trimZeroMs: true });
      paintClipProblem();
    }, function() { /* no length: the end stays for the reviewer to type */ });
  }

  function closeClipPanel() {
    endClipPanelDrag();
    var panel = doc.getElementById('clip-panel');
    // Closed FIRST, and only once: syncBurnFollowing() reaches updateExportUi(),
    // which closes this panel whenever write access is gone — so a second pass
    // through here has to find nothing left to do.
    if (!panel || panel.hidden) return;
    // Asked BEFORE the panel goes: hiding the section that holds the focused
    // element drops focus to <body>, and the next Tab restarts at the top of the
    // page. Asked at all, because this is equally the exit for navigation, a
    // sign-out and a lost write access — the panel then closes under someone
    // working elsewhere, and taking their focus would be worse than leaving it.
    var held = !!(doc.activeElement && panel.contains(doc.activeElement));
    panel.hidden = true;
    if (held) {
      var btn = doc.getElementById('btn-export');
      if (btn && btn.focus) btn.focus();
    }
    // With the menu closed too, nothing is left on screen for a poll to write
    // into, and the run goes on without being followed.
    syncBurnFollowing();
  }

  // Where the panel sits: where the reviewer last left it, re-clamped because the
  // window may have shrunk since; the first time, under the header at the right,
  // clear of the middle of the picture where the talk is.
  function placeClipPanel() {
    var panel = doc.getElementById('clip-panel');
    if (!panel) return;
    if (clipPanelPos) { moveClipPanel(clipPanelPos.left, clipPanelPos.top); return; }
    var header = doc.querySelector && doc.querySelector('#view-preview .preview-header');
    var rect = (header && header.getBoundingClientRect) ? header.getBoundingClientRect() : null;
    var top = rect ? Math.round(rect.bottom) + CLIP_PANEL_MARGIN : CLIP_PANEL_MARGIN;
    var p = defaultPanelPosition(panel.offsetWidth || 0, win.innerWidth || 0, top,
                                 CLIP_PANEL_MARGIN);
    moveClipPanel(p.left, p.top);
  }

  // How much of the top of the viewport the panel may not enter. The freshness
  // bar is fixed across it at z-index 30, above #view-preview's layer, so a panel
  // clamped or dragged to the margin keeps its head — and the only close button
  // there is — behind the bar: it can then be neither dragged back nor dismissed
  // with the pointer. Measured, never assumed: the bar's height is content (a
  // branch name can wrap it onto two lines), and a bar scrolled off the top
  // leaves the panel exactly the room it had.
  //
  // Presence is the only thing checked. The bar is shell markup and is never
  // hidden — nothing in the app sets `hidden` or `display:none` on it, and being
  // `position: sticky` it does not leave the flow — so a `bar.hidden` test here
  // would be a branch no run of the app can enter.
  function clipPanelTopInset() {
    var bar = doc.getElementById('freshness-bar');
    if (!bar || !bar.getBoundingClientRect) return 0;
    var bottom = bar.getBoundingClientRect().bottom;
    return bottom > 0 ? bottom : 0;
  }

  function moveClipPanel(left, top) {
    var panel = doc.getElementById('clip-panel');
    if (!panel) return;
    var pos = clampPanelPosition(left, top, panel.offsetWidth || 0, panel.offsetHeight || 0,
                                 win.innerWidth || 0, win.innerHeight || 0,
                                 CLIP_PANEL_MARGIN, clipPanelTopInset());
    clipPanelPos = pos;
    panel.style.left = pos.left + 'px';
    panel.style.top = pos.top + 'px';
    // The stylesheet parks a closed panel by its right edge; a dragged one is
    // placed by its left, and both at once would fight over the width.
    panel.style.right = 'auto';
  }

  // The menu lives in the sticky header's stacking context, below the panel's
  // layer, so a panel over the menu's corner hides the menu outright. When the
  // menu — or the choices flying out of it — opens under the panel, the panel
  // steps aside.
  function clearClipPanelOfMenu() {
    var panel = doc.getElementById('clip-panel');
    var menu = doc.getElementById('export-menu');
    if (!panel || panel.hidden || !menu || menu.hidden
        || !panel.getBoundingClientRect || !menu.getBoundingClientRect) return;
    var m = menu.getBoundingClientRect();
    var obstacle = { left: m.left, top: m.top, right: m.right, bottom: m.bottom };
    var choices = doc.getElementById('burn-make-menu');
    if (choices && !choices.hidden && choices.getBoundingClientRect) {
      var c = choices.getBoundingClientRect();
      obstacle = { left: Math.min(m.left, c.left), top: Math.min(m.top, c.top),
                   right: Math.max(m.right, c.right), bottom: Math.max(m.bottom, c.bottom) };
    }
    var p = panel.getBoundingClientRect();
    var pos = panelClearOf({ left: p.left, top: p.top, width: p.width, height: p.height }, obstacle,
                           win.innerWidth || 0, win.innerHeight || 0, CLIP_PANEL_MARGIN,
                           clipPanelTopInset());
    if (pos.left !== p.left || pos.top !== p.top) moveClipPanel(pos.left, pos.top);
  }

  // The head is the handle. Pointer capture keeps the drag alive when the pointer
  // outruns the panel; the close button on the head is not a handle.
  function clipPanelDragStart(e) {
    if (!e || e.button !== 0) return;
    if (e.target && e.target.closest && e.target.closest('button')) return;
    var panel = doc.getElementById('clip-panel');
    if (!panel || panel.hidden || !panel.getBoundingClientRect) return;
    var rect = panel.getBoundingClientRect();
    clipDrag = { pointerId: e.pointerId, dx: e.clientX - rect.left, dy: e.clientY - rect.top,
                 handle: e.currentTarget || null };
    try { if (clipDrag.handle) clipDrag.handle.setPointerCapture(e.pointerId); } catch (_) {}
    if (e.preventDefault) e.preventDefault();
    win.addEventListener('pointermove', onClipPanelDrag);
    win.addEventListener('pointerup', endClipPanelDrag);
    win.addEventListener('pointercancel', endClipPanelDrag);
  }

  function onClipPanelDrag(e) {
    if (!clipDrag || e.pointerId !== clipDrag.pointerId) return;
    moveClipPanel(e.clientX - clipDrag.dx, e.clientY - clipDrag.dy);
  }

  function endClipPanelDrag() {
    if (!clipDrag) return;
    try { if (clipDrag.handle) clipDrag.handle.releasePointerCapture(clipDrag.pointerId); } catch (_) {}
    clipDrag = null;
    win.removeEventListener('pointermove', onClipPanelDrag);
    win.removeEventListener('pointerup', endClipPanelDrag);
    win.removeEventListener('pointercancel', endClipPanelDrag);
  }

  // Reads the player's position at the finest grain it reports into one of the
  // two fields. getCurrentTime() is asked afresh rather than reading the
  // preview's own clock, which is sampled on a timer: a boundary a sample behind
  // can clip the first syllable of the fragment.
  function setClipFromPlayer(which) {
    var input = doc.getElementById(which === 'end' ? 'clip-end' : 'clip-start');
    var player = deps.previewState() && deps.previewState().player;
    if (!input) return Promise.resolve();
    if (!player || !player.getCurrentTime) {
      paintClipProblem('clip.no_player');
      return Promise.resolve();
    }
    return player.getCurrentTime().then(function(sec) {
      var ms = Math.round(Number(sec) * 1000);
      if (!isFinite(ms) || ms < 0) return;
      input.value = formatClipTime(ms);
      paintClipProblem();
    }, function() { paintClipProblem('clip.no_player'); });
  }

  function onClipInput() { paintClipProblem(); }

  function clipValues() {
    var start = doc.getElementById('clip-start');
    var end = doc.getElementById('clip-end');
    var startText = start ? String(start.value || '').trim() : '';
    var endText = end ? String(end.value || '').trim() : '';
    return { startMs: parseClipTime(startText), endMs: parseClipTime(endText),
             startText: startText, endText: endText };
  }

  // Why the fragment cannot be created right now, as an i18n key, or ''. The
  // render's own refusals come first: they are about the render, not the times,
  // and no change of the times would lift them.
  function clipProblemKey() {
    // A render is busy while it runs, followed or not — startBurn refuses a second
    // one silently, so the panel has to say so before the reviewer presses Create.
    //
    // burnFollowing is what normally answers that. The panel counts as a watching
    // surface (burnWatchShown), so opening it over a live run turns following back
    // on — openClipPanel calls syncBurnFollowing BEFORE its first paint — and the
    // menu closing under it no longer takes the poll down. The recorded-watch arm
    // is the belt to that pair of braces: a run recorded but not followed and not
    // declared failed is still a run in flight. The one moment it genuinely
    // decides is inside showBurnError, between setBurnFollowing(false) and the
    // error line being written — a window showBurnError closes with its own
    // repaint a few statements later, so nothing reaches the screen from it.
    var err = doc.getElementById('burn-error');
    var failed = !!(err && !err.hidden && err.textContent);
    if (burnFollowing || burnConfirming || (burnWatch && !failed)) return 'clip.busy';
    if (burnSourceRef() === null) return 'burn.wait_for_sync';
    if (burnLangMismatch()) return 'burn.wrong_lang';
    var v = clipValues();
    return burnClipProblem(v.startMs, v.endMs, clipDurationMs);
  }

  // The panel's one problem line, and the create button with it. `forced` names a
  // problem the fields cannot show — a player that is not ready.
  function paintClipProblem(forced) {
    var panel = doc.getElementById('clip-panel');
    var line = doc.getElementById('clip-problem');
    var create = doc.getElementById('btn-clip-create');
    if (!panel || panel.hidden || !line || !create) return;
    var key = clipProblemKey();
    create.disabled = !!key;
    var v = clipValues();
    // A field not filled in yet is not a mistake to announce: the disabled button
    // says enough until something has been typed.
    var quiet = (key === 'clip.bad_start' && !v.startText)
      || (key === 'clip.bad_end' && !v.endText);
    var shown = (typeof forced === 'string' && forced) || (quiet ? '' : key);
    var text = '';
    if (shown === 'burn.wrong_lang') text = burnWrongLangText();
    else if (shown === 'clip.past_end') {
      text = t('clip.past_end')
        .replace('{duration}', formatClipTime(clipDurationMs || 0, { trimZeroMs: true }));
    } else if (shown) text = t(shown);
    // Written only when it changes: the line is a live region.
    if (line.textContent !== text) line.textContent = text;
    line.hidden = !text;
  }

  // Creates the fragment: the same render as the whole video, with a span. The
  // panel closes and the menu opens on the item's progress readout — the one
  // place a render reports on itself.
  function createClip() {
    var key = clipProblemKey();
    if (key) { paintClipProblem(); return Promise.resolve(); }
    var talkId = deps.previewState() && deps.previewState().talkId;
    var videoSlug = deps.previewState() && deps.previewState().videoSlug;
    if (!clipPanelOpenFor(talkId, videoSlug)) return Promise.resolve();
    var v = clipValues();
    closeClipPanel();
    openExportMenu();
    return startBurn({ clip: { startMs: v.startMs, endMs: v.endMs } });
  }

  return {
    // The page's entry points: index.html gives each one a global of its name.
    burnFullVideo: burnFullVideo,
    burnMakeHover: burnMakeHover,
    clipPanelDragStart: clipPanelDragStart,
    closeClipPanel: closeClipPanel,
    createClip: createClip,
    downloadSrt: downloadSrt,
    onBurnDocumentClick: onBurnDocumentClick,
    onBurnKeydown: onBurnKeydown,
    onClipInput: onClipInput,
    openClipPanel: openClipPanel,
    placeClipPanel: placeClipPanel,
    refreshBurnHistory: refreshBurnHistory,
    resumeBurnWatch: resumeBurnWatch,
    retranslateBurnPanel: retranslateBurnPanel,
    setBurnFollowing: setBurnFollowing,
    setClipFromPlayer: setClipFromPlayer,
    stopBurnTimer: stopBurnTimer,
    syncBurnFollowing: syncBurnFollowing,
    toggleExportMenu: toggleExportMenu,
    updateExportUi: updateExportUi,
    videoItemAction: videoItemAction,
    // Steps the Node suites drive directly. The page reaches them only through
    // the entry points above.
    advanceBurnDownload: advanceBurnDownload,
    armBurnFollowing: armBurnFollowing,
    burnElapsedMinutes: burnElapsedMinutes,
    closeExportMenu: closeExportMenu,
    downloadBurned: downloadBurned,
    extractBurnedMp4: extractBurnedMp4,
    moveClipPanel: moveClipPanel,
    onBurnFinished: onBurnFinished,
    openExportMenu: openExportMenu,
    renderBurnProgress: renderBurnProgress,
    saveMp4: saveMp4,
    showBurnError: showBurnError,
    startBurn: startBurn,
    getWatch: function() { return burnWatch; }
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { createBurnDriver: createBurnDriver };
}
