// The preview's export menu and the burned-in subtitle render it drives:
// dispatching burn-subtitles.yml, following the run through its job's step
// completions (the render gates), the list of created videos and their
// download, and the fragment panel.
//
// js/burn_driver_init.js makes the one instance right after this script, before
// js/app.js, which defines most of what the driver reads — hence the getters in
// `deps`, called only once a handler runs. The SPA.* exposure and the document
// listeners stay in js/app.js, where SPA is created.

// Sibling modules: require()d in Node, globals in the browser. Outside the
// factory on purpose: inside it, its locals of the same names would shadow the
// globals.
function burnDriverLib() {
  if (typeof module !== 'undefined' && module.exports) {
    return Object.assign({ parseAspect: require('./video_player').parseAspect },
      require('./burn_video'), require('./burn_artifact'), require('./export_menu'),
      require('./clip_time'), require('./float_panel'), require('./burn_below'));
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
    belowBurnRatios: belowBurnRatios,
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
    historyWhenOptions: historyWhenOptions,
    HISTORY_WHEN_LOCALES: HISTORY_WHEN_LOCALES,
    megabytes: megabytes,
    videoItemState: videoItemState,
    keepMenuOnScreen: keepMenuOnScreen,
    formatClipTime: formatClipTime,
    parseClipTime: parseClipTime,
    clampPanelPosition: clampPanelPosition,
    defaultPanelPosition: defaultPanelPosition,
    panelClearOf: panelClearOf,
    parseAspect: parseAspect,
    burnFrameName: burnFrameName,
    parseBurnFrame: parseBurnFrame,
    readBelowBox: readBelowBox,
    readBelowChoice: readBelowChoice,
    readBelowDeviceScale: readBelowDeviceScale,
    resolveBelowRender: resolveBelowRender,
    resolvedTheme: resolvedTheme,
    writeBelowChoice: writeBelowChoice
  };
}

// deps:
//   document, window — the page; burnRef() reads a local workflow override
//     from the window.
//   storage — a localStorage, or null where the browser refuses one: every
//     read and write is guarded, and a refusal only costs a render its survival
//     across a reload.
//   fetch(url, opts)
//   previewState(), editSync(), manifest() — read afresh at every use:
//     navigation replaces them.
//   t(key, args), plural(n, key), date(ms, options) — the i18n layer's: a
//     message, and a plural word and a date to hand it as values. Every text
//     is painted with its key, so a language switch redraws it in place and
//     nothing here is told of one.
//   showToast(msg) — takes a message, or text that has none (an API's error).
//   confirm — SPA.confirm: options in, a promise of the answer out. Its
//     title, body and labels are messages.
//   ghWriteUser(), getAuthToken() — the user with write access or null, and
//     its token.
//   github — api(), repo(), and the Actions calls of js/github_api.js:
//     dispatchWorkflow, listWorkflowRuns, getRunJobs, listRunArtifacts,
//     listBurnRuns.
function createBurnDriver(deps) {
  var doc = deps.document;
  var win = deps.window;
  var storage = deps.storage;
  var github = deps.github;
  var t = deps.t;
  var plural = deps.plural;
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
      belowBurnRatios = lib.belowBurnRatios,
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
      historyWhenOptions = lib.historyWhenOptions,
      HISTORY_WHEN_LOCALES = lib.HISTORY_WHEN_LOCALES,
      megabytes = lib.megabytes,
      videoItemState = lib.videoItemState,
      keepMenuOnScreen = lib.keepMenuOnScreen;
  // js/clip_time.js
  var formatClipTime = lib.formatClipTime,
      parseClipTime = lib.parseClipTime;
  // js/float_panel.js
  var clampPanelPosition = lib.clampPanelPosition,
      defaultPanelPosition = lib.defaultPanelPosition,
      panelClearOf = lib.panelClearOf;
  // js/video_player.js
  var parseAspect = lib.parseAspect;
  // js/burn_below.js
  var burnFrameName = lib.burnFrameName,
      parseBurnFrame = lib.parseBurnFrame,
      readBelowBox = lib.readBelowBox,
      readBelowChoice = lib.readBelowChoice,
      readBelowDeviceScale = lib.readBelowDeviceScale,
      resolveBelowRender = lib.resolveBelowRender,
      resolvedTheme = lib.resolvedTheme,
      writeBelowChoice = lib.writeBelowChoice;

  // Writes a line that shows a message, text that has none (an API's own
  // error), or nothing. A message is painted with its key; for the rest the key
  // a message left before is taken off, or a language switch would draw that
  // message back over what the line says now.
  function put(el, text) {
    if (text && typeof text.paint === 'function') { text.paint(el); return; }
    el.removeAttribute('data-i18n');
    el.removeAttribute('data-i18n-args');
    el.textContent = text || '';
  }

  // The same for a live region, which is written only when its words change:
  // rewriting identical text makes a screen reader say it again.
  function putIfChanged(el, text) {
    // i18n-plain: compared with the words on screen, to leave a live region alone when they are the same.
    var words = text && typeof text.plainText === 'function' ? text.plainText() : (text || '');
    if (el.textContent !== words) put(el, text);
  }

  // A title or label that is a message, or absent.
  function putAttr(el, name, message) {
    if (message) { message.paintAttr(el, name); return; }
    el.removeAttribute(name);
    el.removeAttribute('data-i18n-' + name);
    el.removeAttribute('data-i18n-' + name + '-args');
  }

  // An Error carries only a string, and the line that shows a failure is
  // redrawn on a language switch: the message rides along for it.
  function failure(message) {
    // i18n-plain: an Error's message is a string; the page shows `.shown`, the message itself.
    var err = new Error(message.plainText());
    err.shown = message;
    return err;
  }

  function shownError(err) {
    return (err && (err.shown || err.message)) || String(err);
  }

  // The browser may play the cross-origin video but never read its bytes, so the
  // re-encode happens in Actions. This file is DOM glue only; the decisions live
  // in the sibling modules.
  var BURN_POLL_MS = 5000;
  var BURN_RUN_WAIT_MS = 60000;
  // Actions artifacts are deleted after the 7-day retention, so a recorded run
  // older than that can no longer produce a download — drop it on resume.
  var BURN_STATE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
  // Without showSaveFilePicker the artifact is read into memory whole, which
  // fails past roughly a gigabyte with nothing legible to show. The streaming
  // path holds none of it, so this limit belongs to the buffered path alone.
  var BURN_GB = 1024 * 1024 * 1024;
  var BURN_MAX_DOWNLOAD_BYTES = BURN_GB;
  // The tail window that carries the EOCD and the central directory. A
  // one-entry, comment-less artifact needs 170 bytes of directory, so 4 KB is
  // generous; BURN_TAIL_RETRY_BYTES covers the shapes it cannot, once.
  var BURN_TAIL_BYTES = 4096;
  var BURN_TAIL_RETRY_BYTES = 262144;
  // A local file header's 30 fixed bytes plus any name and extra field a real
  // artifact carries.
  var BURN_LFH_BYTES = 1024;
  var burnWatch = null;   // {requestId, runId, runUrl, startedAt, talkId, videoSlug}
  var burnTimer = null;
  // True exactly while a non-terminal run is being followed: the single source
  // of "no second render may start", and what stops a poll continuation that
  // lands after the panel was hidden from re-arming the loop.
  var burnFollowing = false;
  // True exactly while the pending-edits dialog is open — nothing is followed
  // yet, so without it a second click opens a second dialog and dispatches twice.
  var burnConfirming = false;
  // The watch a poll request is out for, until its continuation settles.
  // burnFollowing cannot cover this: closing and reopening the menu inside one
  // round-trip restores it, and the first chain's continuation would arm a
  // second timer that burnTimer does not remember. A watch, not a boolean, so the
  // first poll of a newly navigated video is not refused while the old video's
  // request is still out.
  var burnPollingFor = null;
  // {talkId, videoSlug, runId, loaded, total} while a burned video is written to
  // disk. The write goes through the save dialog's file handle, so the browser
  // shows no download entry or progress — this is the only readout. It carries
  // the run id because nothing aborts a transfer on navigation: the id scopes the
  // readout to the one row that started it.
  var burnDownload = null;

  // {runId} of the transfer that verifiably reached disk; cleared when the menu
  // closes. A note BESIDE a live row, not instead of one — the row stays
  // pressable for a second copy.
  var burnDownloaded = null;

  // Called beside each success toast — exactly the "file landed" points. The run
  // comes from the transfer slot, not the screen: the transfer may outlive the
  // preview it started on.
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
  // requestId}. Its row says "new": without the mark the video seems to have
  // vanished from the item.
  var burnJustFinished = null;

  // The two choices under the video item. `pinned` means opened by a click, a
  // tap or a key — which a pointer drifting off the anchor must not close.
  var burnMake = { open: false, pinned: false, timer: null };
  // How long a hover-opened set of choices survives the pointer leaving: enough
  // to cross the gap to the flyout on a diagonal, too short to leave it hanging
  // after the pointer has simply passed by.
  var BURN_MAKE_GRACE_MS = 300;

  var clipPanelVideo = null;   // {talkId, videoSlug}
  var clipDurationMs = null;
  var clipPanelPos = null;     // {left, top}
  var clipDrag = null;         // {pointerId, dx, dy}
  var CLIP_PANEL_MARGIN = 12;

  // The workflow reads talks/{id}/{slug}/final/uk.srt and declares no language
  // input, so this is the one language a render can be about.
  var BURN_LANG = 'uk';

  // The previewed subtitles are not the ones a run would burn.
  function burnLangMismatch() {
    var lang = deps.previewState() && deps.previewState().srtLang;
    return !!(lang && lang !== BURN_LANG);
  }

  // Which ref carries the subtitles on screen, or null while it is not safe to
  // render. The edited SRT is committed to the autosync branch BEFORE the status
  // becomes 'synced', so a green cloud means the branch holds what the preview
  // shows; any other status means the branch is behind the screen.
  //
  //   no engine for this talk           -> burnRef(), the published subtitles
  //   engine, status 'synced' / 'ready' -> its branch, the edited subtitles
  //                                        ('ready' = synced + undrafted PR)
  //   engine, no local edits pending    -> burnRef(): the screen IS the
  //                                        published subtitles
  //   engine, unsynced local edits      -> null: refuse, and say why
  //
  // The no-edits arm is load-bearing: a signed-in reviewer ALWAYS has an engine
  // with a branch, and an engine with no state file stays 'idle' forever —
  // without the arm the control would be dead on every clean account.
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
      // Written once: rewriting a constant glyph on every poll churns the DOM.
      if (!btn.firstChild) btn.innerHTML = exportIconSvg();
      // BOTH downloads read the ref burnSourceRef() picks, so while it is behind
      // the screen the whole control goes quiet rather than serve stale text.
      var unsettled = burnSourceRef() === null;
      btn.disabled = unsettled;
      (unsettled ? t('burn.wait_for_sync') : t('export.title')).paintAttr(btn, 'title');
      if (unsettled) closeExportMenu();
    }
    renderVideoItem();
    paintBelowRow();
    // Without write access the panel goes but the menu stays (its subtitle
    // download needs no account) — so no surface closed, and the poll has to be
    // stopped by name here.
    if (!ghWriteUser()) { closeClipPanel(); syncBurnFollowing(); }
    else paintClipProblem();
    // Both writes above change heights the panel is placed against, and it is
    // otherwise placed only when the menu opens.
    clearClipPanelOfMenu();
  }

  // videoItemState() decides; this only draws. A finished render is not one of
  // the item's faces: it goes to the list of created videos, so the item keeps
  // offering a render (e.g. a fragment of the same subtitles).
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
    t(key).paint(label);
    item.disabled = s.disabled;
    putAttr(item, 'title', s.reasonKey === 'burn.wrong_lang' ? burnWrongLang() : null);
    // Choices left open under an item that can no longer act on them would
    // dispatch from under a face that says "please wait".
    if (s.state !== 'start' || s.disabled) closeBurnMakeMenu();
    // An item offering to build stands behind no render, so nothing of one may
    // show beneath it. A FAILED run is the exception: the error line and the run
    // link (the only way to see what the gate said) explain the offer.
    var err = doc.getElementById('burn-error');
    var explained = !!(err && !err.hidden && err.textContent);
    var disowned = s.state === 'start' && !explained;
    var showProgress = !disowned && (s.state !== 'start' || !!burnLastProgress);
    var track = doc.getElementById('burn-track');
    if (track) track.hidden = !showProgress;
    var meta = group.querySelector('.export-item__meta');
    if (meta) meta.hidden = !showProgress;
    // DERIVED, never merely switched off: a link only ever hidden here would stay
    // hidden once a later paint should show it again.
    var link = doc.getElementById('burn-run-link');
    if (link) {
      // From the watch, not from the element: an <a> with href="#" reports the
      // whole page URL back through .href, which on the deployed https:// origin
      // would pass a protocol test that means nothing.
      var haveRun = !!(burnWatch && /^https:\/\//.test(burnWatch.runUrl || ''));
      link.hidden = !(haveRun && !disowned && (showProgress || explained));
    }
  }

  function burnWrongLang() {
    var lang = String((deps.previewState() && deps.previewState().srtLang) || '').toUpperCase();
    return t('burn.wrong_lang', { lang: lang });
  }

  // What a render with the subtitles below the picture would be ordered with
  // right now. Read afresh each time: the theme, the recorded fullscreen box
  // and the size can all change while the menu is closed.
  function belowRender(draft) {
    var media = win.matchMedia ? win.matchMedia('(prefers-color-scheme: dark)') : null;
    var choice = draft || readBelowChoice(storage);
    return {
      choice: choice,
      render: resolveBelowRender({
        choice: choice,
        box: readBelowBox(storage),
        screen: fullscreenRoom(),
        deviceScale: readBelowDeviceScale(storage),
        theme: resolvedTheme(doc.documentElement.getAttribute('data-theme'), !!(media && media.matches))
      })
    };
  }

  // The box fullscreen would fill, for a device that has not recorded one yet:
  // the screen where the browser can hand it over, the window where it cannot
  // (a phone without the Fullscreen API fills the viewport, and its
  // screen.width x height stays upright however the phone is held).
  function fullscreenRoom() {
    var view = doc.getElementById('view-preview');
    var canTakeScreen = !!(view && (view.requestFullscreen || view.webkitRequestFullscreen));
    if (canTakeScreen && win.screen) return { w: win.screen.width, h: win.screen.height };
    return { w: win.innerWidth, h: win.innerHeight };
  }

  function belowScale(scale) {
    return t('history.scale', { n: Math.round(scale * 100) });
  }

  function paintBelowRow() {
    var box = doc.getElementById('burn-below');
    var detail = doc.getElementById('burn-below-detail');
    if (!box || !detail) return;
    var below = belowRender();
    box.checked = below.choice.on;
    var parts = { frame: below.render.frameName, scale: belowScale(below.render.scale) };
    if (below.render.followsScreen) parts.screen = t('export.below_screen');
    t(below.render.followsScreen ? 'export.below_detail_screen' : 'export.below_detail', parts).paint(detail);
  }

  function setBurnBelow(on) {
    var choice = readBelowChoice(storage);
    choice.on = !!on;
    writeBelowChoice(storage, choice);
    paintBelowRow();
  }

  // For the frame preview (index.html), which tries a frame and a size on
  // before they are kept: what a render would be ordered with for `draft`
  // ({frame, scale}), and the choice as it stands.
  function burnBelowChoice() {
    return readBelowChoice(storage);
  }

  function burnBelowRenderFor(draft) {
    return belowRender({ on: true, frame: draft.frame, scale: draft.scale }).render;
  }

  // Keeping a frame is asking for the layout: nobody sets up a render they
  // do not mean to make.
  function keepBurnBelow(draft) {
    writeBelowChoice(storage, { on: true, frame: draft.frame, scale: draft.scale });
    paintBelowRow();
  }

  // meta.yaml carries no video dimensions and the iframe is cross-origin, but
  // the player reports the aspect ratio, which is all that is needed: the
  // workflow re-probes the real pixels with ffprobe.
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

  // An ended run is never polled again. showBurnError() nulls burnLastProgress,
  // so for a failure the error line on screen is what says it ended.
  function burnRunTerminal() {
    var err = doc.getElementById('burn-error');
    if (err && !err.hidden && err.textContent) return true;
    return !!(burnLastProgress && (burnLastProgress.done || burnLastProgress.failed));
  }

  // Polling costs an API call every five seconds, so it runs only while the menu
  // or the fragment panel is on screen — and while EITHER is: a poll is the only
  // thing that tells the panel its "please wait" is over.
  function burnWatchShown() {
    var menu = doc.getElementById('export-menu');
    var panel = doc.getElementById('clip-panel');
    return !!((menu && !menu.hidden) || (panel && !panel.hidden));
  }

  // Follows the recorded run whether or not anything is on screen. A headless
  // follow is legitimate: resumeBurnWatch() arms one after a reload so that
  // startBurn()'s one-render guard knows about the run before any surface opens.
  // Without write access there is no API call to make, so nothing is armed.
  function armBurnFollowing() {
    if (!burnWatch || burnRunTerminal() || !ghWriteUser()) return;
    if (burnFollowing) return;   // already on that loop; a second is twice the rate
    // A run resumed on page load is already on its timer.
    stopBurnTimer();
    setBurnFollowing(true);
    pollBurn();
  }

  // Brings the poll loop into line with what is on screen: "followed while
  // someone is looking", one rule for every surface. Calling it during a
  // headless follow (armBurnFollowing) stops that follow — which is why the
  // surface-close paths return early when nothing was open to close.
  //
  // The export menu stays open after sign-out (its subtitle download needs no
  // account), hence the write check here too; the start half lives at the auth
  // transition, in checkWriteAccess().
  function syncBurnFollowing() {
    if (!burnWatchShown() || !burnWatch || burnRunTerminal() || !ghWriteUser()) {
      stopBurnTimer();
      // Conditional: setBurnFollowing() -> updateExportUi() -> here would
      // otherwise recurse until the stack ran out.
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

  function resetVideoItem() {
    var err = doc.getElementById('burn-error');
    if (err) { put(err, ''); err.hidden = true; }
    renderBurnProgress({ fraction: 0, label: '', done: false, failed: false,
                         failedStep: '', startedMs: null });
  }

  // `msg` is a message, or text that has none.
  function showBurnError(msg) {
    stopBurnTimer();
    setBurnFollowing(false);
    var err = doc.getElementById('burn-error');
    if (err) { put(err, msg); err.hidden = false; }
    // A frozen phase and clock beside an error read as "still working". Errors
    // raised before any job step ran never reach renderBurnProgress.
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
      if (el) put(el, '');
    }
  }

  // One segment per phase, flex-grow straight from the weight table, so the drawn
  // widths cannot drift from the workflow. Built once and then only updated: a
  // rebuild would restart the CSS width transition and make the fill jump.
  var burnTrack = null;   // {track: element, parts: [{seg, fill}]} once built

  // The payload the item was last drawn from: a reopened menu draws it again,
  // and the item reads it to know whether a render stands behind it.
  var burnLastProgress = null;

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

  // Every exit from the transfer state runs through here — success, dismissed
  // dialog, dead handle: a row left saying "downloading" over a stopped transfer
  // stays disabled with no way back.
  function setBurnDownload(progress) {
    var before = burnDownload;
    burnDownload = progress;
    if (before) paintBurnRow(before.runId);
    if (progress && (!before || before.runId !== progress.runId)) paintBurnRow(progress.runId);
  }

  // Byte counts arrive per ~64 KB chunk; the row repaints only when the whole
  // percent changes.
  function advanceBurnDownload(loaded, total) {
    if (!burnDownload) return;
    // The old loaded against the OLD total: with the new total on both sides the
    // step from "no length yet" to a known one would not repaint.
    var before = downloadFraction(burnDownload.loaded, burnDownload.total);
    var after = downloadFraction(loaded, total);
    burnDownload = { talkId: burnDownload.talkId, videoSlug: burnDownload.videoSlug,
                     runId: burnDownload.runId, loaded: loaded, total: total };
    if ((before === null) !== (after === null)
        || Math.floor((after || 0) * 100) !== Math.floor((before || 0) * 100)) {
      paintBurnRow(burnDownload.runId);
    }
  }

  // Minutes left, or null before the first render gate gives a measured rate.
  function burnEtaMinutes(p) {
    if (!p.renderStartedMs) return null;
    var elapsed = Math.max(0, (Date.now() - p.renderStartedMs) / 1000);
    var seconds = renderEtaSeconds(p.renderFraction, elapsed);
    return seconds === null ? null : Math.max(1, Math.round(seconds / 60));
  }

  // Whole minutes since our first step started, FLOORED so it never overstates,
  // null below one minute. A finished run is measured to when it finished, not
  // to now, or the figure would keep growing while the tab stays open.
  function burnElapsedMinutes(p) {
    if (!p.startedMs) return null;
    var until = (p.done || p.failed) ? (p.finishedMs || p.startedMs) : Date.now();
    var minutes = Math.floor(Math.max(0, until - p.startedMs) / 60000);
    return minutes >= 1 ? minutes : null;
  }

  // "Step 3 of 4 - Burning in the subtitles": the phase, never the raw English
  // step name the Actions API reports.
  // A message, or '' once the run has ended.
  function burnStepText(p) {
    if (p.done || p.failed) return '';
    // The dispatched workflow is not the one BURN_STEP_WEIGHTS describes; naming
    // the last recognised phase would be wrong for as long as this step runs.
    if (p.unknownStep) return t('burn.unknown_step', { step: p.unknownStep });
    var number = burnPhaseNumber(p);
    var key = burnPhaseKey(p.label);
    // The run-discovery window (empty label, up to 60s) and the trailing
    // 'Post ...' steps are not ours to name.
    if (!number || !key) return t('burn.queued');
    return t('burn.step_of', { n: number, total: burnPhases().length, step: t('burn.step.' + key) });
  }

  function renderBurnProgress(p) {
    var pct = p.done ? 100 : Math.round((Number(p.fraction) || 0) * 100);
    var track = ensureBurnTrack();
    if (track) {
      var segs = burnSegments(p);
      for (var i = 0; i < segs.length; i++) {
        var part = burnTrack.parts[i];
        // The breathing overlay only for a running phase with no fill yet: a tint
        // over the rest of a wide segment reads as a second, paler progress.
        var empty = segs[i].fill === 0 ? ' burn-seg--empty' : '';
        part.seg.className = 'burn-seg burn-seg--' + segs[i].state + empty;
        part.fill.style.width = Math.round(segs[i].fill * 100) + '%';
      }
      // A CSS width says nothing to a screen reader, so the progressbar publishes
      // its value as a number too.
      track.setAttribute('aria-valuenow', pct);
    }
    renderBurnStatus(p);
    // BEFORE the item is drawn: renderVideoItem() reads it.
    burnLastProgress = p;
    updateExportUi();
  }

  // Names the PHASE, not the workflow's own "Render 40%"; an unmappable step gets
  // the generic sentence — the run link carries the gate-level detail.
  function burnFailureMessage(p) {
    var key = burnPhaseKey(p && p.failedStep);
    return key
      ? t('burn.failed_step', { step: t('burn.step.' + key) })
      : t('burn.failed');
  }

  function renderBurnStatus(p) {
    var step = doc.getElementById('burn-step');
    // This span is the panel's live region.
    if (step) putIfChanged(step, burnStepText(p));
    var minutes = burnElapsedMinutes(p);
    var elapsed = doc.getElementById('burn-elapsed');
    if (elapsed) {
      put(elapsed, (minutes === null || p.done || p.failed) ? '' : t('burn.elapsed', { min: minutes }));
    }
    var eta = doc.getElementById('burn-eta');
    if (!eta) return;
    if (p.done) {
      put(eta, '');
      return;
    }
    // A run cancelled mid-render still carries a render rate.
    var left = p.failed ? null : burnEtaMinutes(p);
    put(eta, left === null ? '' : t('burn.estimate_soft', { min: left }));
  }

  // The render is a wait of many minutes, so the two things that could make the
  // file disagree with the preview — the subtitle language and unsynced edits —
  // are settled BEFORE anything is dispatched.
  //
  // `opts.clip` ({startMs, endMs}) renders a fragment. Anything else — including
  // the stray arguments a click handler passes along — renders the whole video.
  function startBurn(opts) {
    var clip = (opts && typeof opts === 'object' && opts.clip) ? opts.clip : null;
    var talkId = deps.previewState() && deps.previewState().talkId;
    var videoSlug = deps.previewState() && deps.previewState().videoSlug;
    if (!talkId || !videoSlug) return Promise.resolve();
    // One render at a time: a second run would orphan the first, which keeps
    // burning Actions minutes with no UI.
    if (burnFollowing || burnConfirming) return Promise.resolve();
    if (burnSourceRef() === null) {
      updateExportUi();
      showToast(t('burn.wait_for_sync'));
      return Promise.resolve();
    }
    if (burnLangMismatch()) {
      updateExportUi();
      showToast(burnWrongLang());
      return Promise.resolve();
    }
    // Warn only when the subtitles come from burnRef() — a synced branch carries
    // the edits; here pending edits are exactly what the video will not show.
    var pending = (burnSourceRef() === burnRef(win)) ? burnPendingEdits() : 0;
    if (!pending) return dispatchBurn(talkId, videoSlug, clip);
    burnConfirming = true;
    updateExportUi();
    return deps.confirm({
      title: t('burn.pending_title', { n: pending, word: plural(pending, 'edits') }),
      body: t('burn.pending_body'),
      confirmLabel: t(clip ? 'clip.create' : 'export.video_make'),
      cancelLabel: t('modal.cancel')
    }).then(function(ok) {
      burnConfirming = false;
      updateExportUi();
      if (!ok) return;
      // The router does not tear the dialog down, so it can be answered after
      // navigating to another video.
      if (talkId !== (deps.previewState() && deps.previewState().talkId)
          || videoSlug !== (deps.previewState() && deps.previewState().videoSlug)) return;
      return dispatchBurn(talkId, videoSlug, clip);
    }, function(err) {
      burnConfirming = false;
      updateExportUi();
      throw err;
    });
  }

  // A talk missing from the manifest yields empty strings, and the workflow falls
  // back to talk_id/video_slug.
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
      var below = belowRender();
      var ratios = below.choice.on ? belowBurnRatios(below.render.fontRatio) : measureBurnRatios(geometry);
      var requestId = makeRequestId(Date.now());
      var titles = burnRunTitles(talkId, videoSlug);
      var inputs = buildBurnInputs(talkId, videoSlug, ratios, requestId, {
        sourceRef: burnSourceRef(),
        talkTitle: titles.talkTitle,
        videoTitle: titles.videoTitle,
        // Written into the run name, for the list of created videos.
        subsScale: below.choice.on ? below.render.scale : geometry.subsScale,
        clip: clip,
        below: below.choice.on ? { frame: below.render.frame, theme: below.render.theme } : null
      });
      // TWO refs, deliberately: the workflow and tools/ from burnRef(), the
      // subtitles from `source_ref`. An edit-sync branch is never fast-forwarded,
      // so dispatching against it would run a stale renderer.
      return dispatchWorkflow(github.api(), getAuthToken(), BURN_WORKFLOW, burnRef(win), inputs)
        .then(function() {
          // The clip rides along so the item can say "fragment" after a reload.
          burnWatch = { requestId: requestId, runId: 0, runUrl: '', startedAt: Date.now(),
                        talkId: talkId, videoSlug: videoSlug, clip: clip || null };
          saveBurnState(burnWatch);
          pollBurn();
        });
    }).catch(function(err) {
      // A 403 here means the token predates the App's Actions grant.
      showBurnError(err && err.status === 403 ? t('burn.no_actions_permission') : shownError(err));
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
            throw failure(t('burn.run_not_found'));
          }
          return 0;
        });

    findRun.then(function(runId) {
      if (!runId) return null;
      return getRunJobs(github.api(), token, runId).then(function(jobs) { return jobs[0]; });
    }).then(function(job) {
      if (burnPollingFor === watch) burnPollingFor = null;
      // Another video, or no longer followed: do not re-arm the loop.
      if (watch !== burnWatch || !burnFollowing) return;
      var p = computeProgress(job, Date.now());
      // computeProgress never reports done over a failure, so this hides none.
      if (p.done) { onBurnFinished(); return; }
      renderBurnProgress(p);
      if (p.failed) {
        clearBurnState(watch.talkId, watch.videoSlug);
        showBurnError(burnFailureMessage(p));
        return;
      }
      burnTimer = win.setTimeout(pollBurn, BURN_POLL_MS);
    }).catch(function(err) {
      if (burnPollingFor === watch) burnPollingFor = null;
      if (watch !== burnWatch || !burnFollowing) return;
      showBurnError(shownError(err));
    });
  }

  // The finished video joins the list of created videos, marked as new; the
  // item goes straight back to offering a render.
  function onBurnFinished() {
    stopBurnTimer();
    var watch = burnWatch;
    if (watch) {
      clearBurnState(watch.talkId, watch.videoSlug);
      burnJustFinished = { talkId: watch.talkId, videoSlug: watch.videoSlug,
                           requestId: watch.requestId };
    }
    burnWatch = null;
    burnLastProgress = null;
    // Success must never sit under a leftover error line.
    var err = doc.getElementById('burn-error');
    if (err) { put(err, ''); err.hidden = true; }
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
    // Closed FIRST: updateExportUi() calls back in here, and via
    // setBurnFollowing() would otherwise recurse until the stack ran out.
    menu.hidden = true;
    var btn = doc.getElementById('btn-export');
    if (btn) btn.setAttribute('aria-expanded', 'false');
    closeBurnMakeMenu();
    // The next open is a fresh look at the list.
    burnDownloaded = null;
    burnRowErrors = {};
    burnJustFinished = null;
    stopBurnHistoryRetry();
    // Not an unconditional stop: the fragment panel may still be open over the run.
    syncBurnFollowing();
    updateExportUi();
  }

  // The created-videos list is fetched afresh on every open: a render may have
  // finished since the last look, in this tab or anyone else's.
  function openExportMenu() {
    var menu = doc.getElementById('export-menu');
    if (!menu) return;
    menu.hidden = false;
    var btn = doc.getElementById('btn-export');
    if (btn) btn.setAttribute('aria-expanded', 'true');
    if (burnLastProgress) renderBurnProgress(burnLastProgress);
    syncBurnFollowing();
    updateExportUi();
    keepMenuOnScreen(menu);
    clearClipPanelOfMenu();
    refreshBurnHistory();
  }

  function toggleExportMenu() {
    var menu = doc.getElementById('export-menu');
    if (!menu) return;
    if (menu.hidden) openExportMenu(); else closeExportMenu();
  }

  // A click outside the ANCHOR closes the menu — the anchor, not the menu, since
  // the toggle button sits inside it. The fragment panel counts as inside: its
  // create button opens this menu from inside that very click.
  function onBurnDocumentClick(e) {
    var menu = doc.getElementById('export-menu');
    if (!menu || menu.hidden) return;
    var target = e && e.target;
    if (target && target.closest && target.closest('.export-pop, .float-panel')) return;
    closeExportMenu();
  }

  // One Escape closes one surface, the topmost: the choices, then the menu, then
  // the fragment panel.
  function onBurnKeydown(e) {
    if (e.key !== 'Escape') return;
    // SPA.confirm handles Escape in the CAPTURE phase with preventDefault() but
    // without stopping propagation.
    if (e.defaultPrevented) return;
    // The preferences menu listens AFTER this handler, so its Escape cannot
    // arrive marked as handled — check it directly.
    var prefs = doc.getElementById('prefs-menu');
    if (prefs && /(^|\s)open(\s|$)/.test(prefs.className || '')) return;
    var menu = doc.getElementById('export-menu');
    var menuOpen = !!(menu && !menu.hidden);
    var panel = doc.getElementById('clip-panel');
    var panelOpen = !!(panel && !panel.hidden);
    if (!menuOpen && !panelOpen) return;
    // In fs-mode the menu and the panel are display:none; Escape leaves fullscreen.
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

  // The video item never dispatches on a click: it opens its two choices, the
  // whole video or a fragment of it.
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
    // Pinned choices close on a second press; hover-opened ones get pinned
    // instead, since the pointer is already on them.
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

  // Hover opens the choices only for a mouse, and only where they fly out: on a
  // narrow screen they unfold under the item and would shove the list about. The
  // query mirrors components.css.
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

  function burnFullVideo() {
    closeBurnMakeMenu();
    return startBurn();
  }

  // From the SAME ref the render reads, so the two downloads never disagree. The
  // language is the one on screen, unlike the video, which is always Ukrainian.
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
        throw failure(t('export.srt_failed', { status: resp.status }));
      }
      return resp.blob();
    }).then(function(blob) {
      saveBlob(blob, exportSrtName(talkId, videoSlug, lang));
    }).catch(function(err) {
      showToast(shownError(err));
    });
  }

  // The object URL is revoked late: revoking it synchronously can cancel the
  // download the click just started.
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
    // The previous video's state is cleared BEFORE setBurnFollowing() repaints:
    // the early returns below repaint nothing after the clear, so painting first
    // would leave video A's readout on video B.
    burnWatch = null;
    burnLastProgress = null;
    // "One render at a time" is scoped to a preview: a pending-edits dialog
    // stranded by navigation would otherwise refuse every render everywhere.
    burnConfirming = false;
    setBurnRunLink('');
    var err = doc.getElementById('burn-error');
    if (err) { put(err, ''); err.hidden = true; }
    // Drops any answer still out for the previous video's rows.
    burnHistorySeq++;
    stopBurnHistoryRetry();
    burnHistory = { status: 'idle', entries: [], errorKey: '' };
    renderBurnHistory();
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
    if (!ghWriteUser() || !getAuthToken()) return;
    burnWatch = saved;
    // The menu stays closed, so the START half by name: syncBurnFollowing() would
    // refuse a follow with no surface open.
    resetVideoItem();
    setBurnRunLink(saved.runUrl);
    armBurnFollowing();
  }

  // The ZIP reader throws SYNCHRONOUSLY on ZIP64 and DecompressionStream can
  // throw where unsupported; the try keeps both on the promise chain.
  function extractBurnedMp4(bytes) {
    try {
      // upload-artifact writes a streaming ZIP, so local headers may say zero —
      // the central directory is the only trustworthy source of sizes.
      var entry = pickMp4Entry(readCentralDirectory(bytes, findEocd(bytes)));
      if (!entry) throw failure(t('burn.no_mp4'));
      var at = localDataOffset(bytes, entry.localHeaderOffset);
      // STORED (upload-artifact runs at compression-level: 0) and gigabytes: a
      // VIEW, not a copy, saves one full-size allocation.
      if (entry.method === 0) {
        return Promise.resolve({ bytes: bytes.subarray(at, at + entry.compressedSize),
                                 name: entry.name });
      }
      var data = bytes.slice(at, at + entry.compressedSize);
      return new Response(new Blob([data]).stream()
          .pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()
        .then(function(b) { return { bytes: new Uint8Array(b), name: entry.name }; });
    } catch (err) {
      return Promise.reject(err);
    }
  }

  // Streaming: a Range header survives the API's 302 to the pre-signed blob
  // (measured), so the ZIP is read in pieces through the same URL. Three small
  // requests — the tail window with the central directory, the entry's local
  // header, then the data range piped straight into the file handle — so nothing
  // larger than the tail window is ever held.
  function burnRangeFetch(url, token, range) {
    return deps.fetch(url, { headers: { Authorization: 'Bearer ' + token, Range: range } });
  }

  // "bytes 1000-1999/28978456" -> {start, end, total}. A 416 answers with the
  // unsatisfied form "bytes */28978456": no window, but the file's length.
  function parseContentRange(value) {
    var m = /bytes\s+(?:(\d+)-(\d+)|\*)\/(\d+)/.exec(String(value || ''));
    if (!m) return null;
    return { start: m[1] === undefined ? null : Number(m[1]),
             end: m[2] === undefined ? null : Number(m[2]),
             total: Number(m[3]) };
  }

  // One window of the artifact, `start` to `end` inclusive and both absolute —
  // or null when the server ignored the Range header and answered 200 with the
  // WHOLE file.
  //
  // The range is always explicit: the blob host ignores a suffix range
  // (bytes=-N), and an open-ended bytes=N- would be unbounded whenever the API's
  // reported size is short of the truth.
  function fetchZipWindow(url, token, start, end) {
    return burnRangeFetch(url, token, 'bytes=' + start + '-' + end).then(function(resp) {
      if (resp.status === 416) {
        // The artifact is shorter than the API said. The blob host exposes
        // Content-Range to CORS on a 416 but not on a 206, so only here can the
        // real length be read.
        var over = parseContentRange(resp.headers && resp.headers.get('Content-Range'));
        var past = new Error('burn: requested range is past the end of the artifact');
        past.artifactTotal = over && over.total;
        throw past;
      }
      if (!resp.ok) throw failure(t('burn.download_failed', { status: resp.status }));
      if (resp.status !== 206) {
        // Don't leave a whole-artifact download running for a body we discard.
        if (resp.body && resp.body.cancel) resp.body.cancel();
        return null;
      }
      // Usually unreadable on a 206 (see above): the window is where we asked,
      // and the header only corroborates that when it can be read.
      var cr = parseContentRange(resp.headers && resp.headers.get('Content-Range'));
      // Kilobytes: arrayBuffer() is fine here, unlike for the data range.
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
        // A ZIP comment, several entries, or a slightly wrong reported size: one
        // larger window covers those; past that, the buffered path takes it.
        if (tailBytes < BURN_TAIL_RETRY_BYTES) {
          return locateBurnedMp4(url, token, total, BURN_TAIL_RETRY_BYTES);
        }
        return null;
      }
      var entry = pickMp4Entry(entries);
      // The directory parsed cleanly and holds no mp4 — downloading the whole
      // archive would only reach the same answer more slowly.
      if (!entry) throw failure(t('burn.no_mp4'));
      // A deflated entry must never be streamed to disk; the buffered path
      // decompresses it.
      if (entry.method !== 0) return null;
      return fetchZipWindow(url, token, entry.localHeaderOffset,
          Math.min(entry.localHeaderOffset + BURN_LFH_BYTES - 1, total - 1))
        .then(function(hdr) {
          if (!hdr) return null;
          // From the entry's OWN local header: its name and extra lengths can
          // differ from the central directory's copy.
          return { name: entry.name, size: entry.compressedSize,
                   start: localDataOffset(hdr.bytes, entry.localHeaderOffset, hdr.base) };
        });
    }, function(err) {
      // Exactly one correction, from the length the server reported; a second
      // 416 goes to the buffered path.
      if (err && err.artifactTotal && err.artifactTotal !== total) {
        return locateBurnedMp4(url, token, err.artifactTotal, tailBytes);
      }
      if (err && err.artifactTotal !== undefined) return null;
      throw err;
    });
  }

  // With `onProgress(bytesSoFar)` the reader loop is used even where pipeTo
  // exists, since pipeTo reports nothing. The loop awaits each write, so
  // backpressure survives.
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
    // The picker opens before the video is requested, so a cancel costs nothing.
    return win.showSaveFilePicker({
      suggestedName: name,
      types: [{ description: 'MP4 video', accept: { 'video/mp4': ['.mp4'] } }]
    }).catch(function(err) {
      // Cancelling the DIALOG is a no-op. Only this call is wrapped: an
      // AbortError once the transfer is under way means a truncated file.
      if (err && err.name === 'AbortError') return null;
      throw err;
    }).then(function(handle) {
      if (!handle) return;
      return burnRangeFetch(url, token,
          'bytes=' + file.start + '-' + (file.start + file.size - 1))
        .then(function(resp) {
          // A 200 here would be the whole ZIP, written as a broken mp4.
          if (resp.status !== 206 || !resp.body) {
            if (resp.body && resp.body.cancel) resp.body.cancel();
            throw failure(t('burn.range_ignored'));
          }
          return handle.createWritable().then(function(w) {
            return pumpToWritable(resp.body, w, function(loaded) {
              advanceBurnDownload(loaded, file.size);
            });
          }).then(function() {
            // A write through the file handle shows in no downloads list.
            markBurnDownloaded();
            showToast(t('burn.saved', { name: name }));
          });
        });
    });
  }

  // For browsers without a save dialog, and archives streaming refuses. It holds
  // the whole video in memory, so above the limit it refuses with the size
  // rather than let the allocation kill the tab.
  //
  // The body is read chunk by chunk ONLY so the byte counter can move: it is the
  // whole transfer UI such a browser gets, and the artifact host can crawl for
  // minutes.
  function downloadBurnedBuffered(url, token, art, name) {
    if (art.size_in_bytes > BURN_MAX_DOWNLOAD_BYTES) {
      throw failure(t('burn.too_large', { size: (art.size_in_bytes / BURN_GB).toFixed(1) }));
    }
    return deps.fetch(url, { headers: { Authorization: 'Bearer ' + token } })
      .then(function(resp) {
        if (!resp.ok) throw failure(t('burn.download_failed', { status: resp.status }));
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

  // The row knows its run, so no watch is consulted: any finished render in the
  // list, by anyone, can be downloaded.
  function downloadBurned(runId) {
    var entry = burnEntry(runId);
    if (!entry) return Promise.resolve();
    // One transfer at a time: burnDownload is a single slot, and a transfer
    // outlives its preview, so another video's is a real case.
    if (burnDownload) { showToast(t('burn.one_at_a_time')); return Promise.resolve(); }
    var token = getAuthToken();
    var talkId = deps.previewState() && deps.previewState().talkId;
    var videoSlug = deps.previewState() && deps.previewState().videoSlug;
    // Not the archive entry's name, which is the same for every render of a video.
    var name = burnedVideoName(talkId, videoSlug, entry.clip, entry.below);
    delete burnRowErrors[runId];
    // From the click, not the first byte: locating the mp4 is itself three requests.
    setBurnDownload({ talkId: talkId, videoSlug: videoSlug, runId: runId,
                      loaded: 0, total: 0 });
    return listRunArtifacts(github.api(), token, runId).then(function(arts) {
      var art = arts[0];
      if (!art) throw failure(t('burn.no_artifact'));
      if (art.expired) throw failure(t('burn.expired'));
      var url = github.api() + '/actions/artifacts/' + art.id + '/zip';
      // Streaming needs a save dialog and a length to count the tail back from.
      if (!win.showSaveFilePicker || !art.size_in_bytes) {
        return downloadBurnedBuffered(url, token, art, name);
      }
      return locateBurnedMp4(url, token, art.size_in_bytes, BURN_TAIL_BYTES).then(function(file) {
        if (!file) return downloadBurnedBuffered(url, token, art, name);
        return streamBurnedMp4(url, token, file, name);
      });
    }).catch(function(err) {
      // Into that row alone; if it is off screen the message waits with it.
      burnRowErrors[runId] = shownError(err);
      paintBurnRow(runId);
    }).then(function() {
      // Runs after a failure too: the catch above swallows the rejection.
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
          markBurnDownloaded();
          showToast(t('burn.saved', { name: name }));
        });
      }).catch(function(err) {
        // Cancelling the save dialog rejects with AbortError: not a failure, so
        // the row stays pressable. Everything else reaches downloadBurned().
        if (err && err.name === 'AbortError') return;
        throw err;
      });
    }
    // Safari/Firefox: no save dialog, so the file lands in Downloads unasked,
    // assembled in memory first — which the toast says, as it is why a long talk
    // can fail here.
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
    // The rows already listed for THIS video stay on screen beside the spinner:
    // blanking them would take a running transfer's readout down too. Another
    // video's rows were cleared by resumeBurnWatch.
    burnHistory = { status: 'loading', entries: burnHistory.entries || [], errorKey: '' };
    renderBurnHistory();
    var now = Date.now();
    return listBurnRuns(github.api(), token, BURN_WORKFLOW, burnHistorySince(now)).then(function(runs) {
      if (seq !== burnHistorySeq) return;
      var entries = burnHistoryEntries(runs, { talkId: talkId, videoSlug: videoSlug,
                                               login: user.login, nowMs: now });
      // A run is marked successful a moment after its job completes, and the
      // runs search can lag further: a look that misses it looks again.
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
      // A 403: a token that predates the App's Actions grant, as for dispatch.
      // The rows are carried over as in the loading branch: a failed look learned
      // nothing, and dropping them would take a running transfer's readout down.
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
    put(note, noteKey ? t(noteKey) : '');
    note.hidden = !noteKey;
    // Rebuilt rather than patched: everything a row shows lives outside it.
    list.innerHTML = '';
    burnRows = {};
    // Rows, not status, decide: loading and error carry the previous rows.
    var show = h.entries.length > 0;
    list.hidden = !show;
    // The rows land a round-trip after the menu opened, after the panel stepped
    // aside from a menu that was still short.
    if (!show) { clearClipPanelOfMenu(); return; }
    for (var i = 0; i < h.entries.length; i++) list.appendChild(buildBurnRow(h.entries[i]));
    clearClipPanelOfMenu();
  }

  // A row: one button that downloads, and under it the transfer's own readout.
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

  // '1728:1080' reads as nothing; the frame's name ('16:10') is what was chosen.
  function belowFrameName(frame) {
    var wh = parseBurnFrame(frame);
    return wh ? burnFrameName(wh[0], wh[1]) : frame;
  }

  // Everything a row says, from state kept outside it: the entry, the transfer
  // slot, the landed claim and the row's error.
  function paintBurnRow(runId) {
    var row = burnRows[runId];
    if (!row) return;
    var e = row.entry;
    var s = historyRowState({
      downloading: !!(burnDownload && burnDownload.runId === runId),
      downloaded: !!(burnDownloaded && burnDownloaded.runId === runId)
    });
    var when = deps.date(e.createdMs, historyWhenOptions(), HISTORY_WHEN_LOCALES);
    // Whose, only when it is someone else's: a 320px menu has no room to spare.
    (e.mine ? t('fmt.value', { v: when }) : t('history.when_by', { when: when, actor: e.actor })).paint(row.label);
    var parts = {
      scale: t('history.scale', { n: e.scalePct }),
      span: e.clip
        ? formatClipTime(e.clip.startMs, { trimZeroMs: true }) + '–'
          + formatClipTime(e.clip.endMs, { trimZeroMs: true })
        : t('history.full')
    };
    if (e.below) parts.below = t('history.below', { frame: belowFrameName(e.below.frame) });
    t(e.below ? 'history.detail_below' : 'history.detail', parts).paint(row.detail);
    var fresh = !!(burnJustFinished && burnJustFinished.requestId === e.requestId);
    put(row.badge, fresh ? t('history.new') : '');
    row.badge.hidden = !fresh;
    row.button.disabled = s.disabled;
    // The title is absent only while the bytes move: the label is a date, so
    // this is what says what pressing does.
    putAttr(row.button, 'title', s.disabled ? null : t('history.download'));
    if (s.state === 'downloading') {
      var d = burnDownload;
      var fraction = downloadFraction(d.loaded, d.total);
      // No length, no bar: a track stuck at zero for minutes reads as broken.
      row.track.hidden = fraction === null;
      row.track.setAttribute('aria-valuenow', String(Math.round((fraction || 0) * 100)));
      t('export.video_downloading').paintAttr(row.track, 'aria-label');
      row.fill.style.width = ((fraction || 0) * 100) + '%';
      row.meta.hidden = false;
      put(row.meta, fraction === null
        ? t('export.video_downloading')
        : t('burn.downloaded', { done: megabytes(d.loaded), total: megabytes(d.total) }));
    } else {
      row.track.hidden = true;
      row.meta.hidden = s.state !== 'downloaded';
      put(row.meta, s.state === 'downloaded' ? t('export.video_downloaded') : '');
    }
    var err = burnRowErrors[runId] || '';
    put(row.error, err);
    row.error.hidden = !err;
    // Written LAST, from what is actually on screen. Classes rather than CSS
    // :has(), so the node suite can see the decisions.
    //
    //   --busy       drops the hover tint: it promises a click a row
    //                mid-transfer would refuse.
    //   --continued  something shows beneath the button, so the row's box
    //                closes under it. NOT hover-conditional, or the row would
    //                jump under the pointer.
    var continued = !row.track.hidden || !row.meta.hidden || !row.error.hidden;
    row.li.className = 'export-history__row'
      + (s.disabled ? ' export-history__row--busy' : '')
      + (continued ? ' export-history__row--continued' : '');
    // The readout makes the menu taller.
    clearClipPanelOfMenu();
  }

  // ---- the fragment panel ----

  function clipPanelOpenFor(talkId, videoSlug) {
    var panel = doc.getElementById('clip-panel');
    return !!(panel && !panel.hidden && clipPanelVideo
      && clipPanelVideo.talkId === talkId && clipPanelVideo.videoSlug === videoSlug);
  }

  function openClipPanel() {
    var talkId = deps.previewState() && deps.previewState().talkId;
    var videoSlug = deps.previewState() && deps.previewState().videoSlug;
    var panel = doc.getElementById('clip-panel');
    var start = doc.getElementById('clip-start');
    var end = doc.getElementById('clip-end');
    if (!talkId || !videoSlug || !panel || !start || !end) return Promise.resolve();
    closeBurnMakeMenu();
    closeExportMenu();
    // Reopened on the same video, the panel keeps what the reviewer had set.
    var same = !!(clipPanelVideo && clipPanelVideo.talkId === talkId
                  && clipPanelVideo.videoSlug === videoSlug);
    if (!same) {
      start.value = formatClipTime(0, { trimZeroMs: true });
      end.value = '';
      clipDurationMs = null;
    }
    clipPanelVideo = { talkId: talkId, videoSlug: videoSlug };
    panel.hidden = false;
    // The panel takes the poll over from the menu it replaced.
    syncBurnFollowing();
    placeClipPanel();
    paintClipProblem();
    if (start.focus) start.focus();
    var player = deps.previewState() && deps.previewState().player;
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
    // Only once: syncBurnFollowing() reaches updateExportUi(), which closes this
    // panel whenever write access is gone.
    if (!panel || panel.hidden) return;
    // Asked BEFORE the panel goes (hiding it drops focus to <body>), and only
    // moved if it was in the panel: this is also the exit for navigation and
    // sign-out, under someone working elsewhere.
    var held = !!(doc.activeElement && panel.contains(doc.activeElement));
    panel.hidden = true;
    if (held) {
      var btn = doc.getElementById('btn-export');
      if (btn && btn.focus) btn.focus();
    }
    syncBurnFollowing();
  }

  // Where the reviewer last left it, re-clamped as the window may have shrunk;
  // the first time, under the header at the right, clear of the picture's middle.
  function placeClipPanel() {
    var panel = doc.getElementById('clip-panel');
    if (!panel) return;
    if (clipPanelPos) { moveClipPanel(clipPanelPos.left, clipPanelPos.top); return; }
    var header = doc.querySelector && doc.querySelector('#view-preview > .header');
    var rect = (header && header.getBoundingClientRect) ? header.getBoundingClientRect() : null;
    var top = rect ? Math.round(rect.bottom) + CLIP_PANEL_MARGIN : CLIP_PANEL_MARGIN;
    var p = defaultPanelPosition(panel.offsetWidth || 0, win.innerWidth || 0, top,
                                 CLIP_PANEL_MARGIN);
    moveClipPanel(p.left, p.top);
  }

  // How much of the top of the viewport the panel may not enter. The freshness
  // bar sits above #view-preview's layer, and a panel head behind it can be
  // neither dragged back nor closed. Measured, never assumed: the bar's height is
  // content (it can wrap), and a bar scrolled off the top takes no room. The bar
  // is never hidden, so only its presence is checked.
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
  // layer, so the panel steps aside from the menu and its flyout.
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
  function clipPanelDragStart(e, handle) {
    if (!e || e.button !== 0) return;
    if (e.target && e.target.closest && e.target.closest('button')) return;
    var panel = doc.getElementById('clip-panel');
    if (!panel || panel.hidden || !panel.getBoundingClientRect) return;
    var rect = panel.getBoundingClientRect();
    clipDrag = { pointerId: e.pointerId, dx: e.clientX - rect.left, dy: e.clientY - rect.top,
                 handle: handle || null };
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

  // getCurrentTime() is asked afresh rather than reading the preview's own clock,
  // which is sampled on a timer: a boundary a sample behind can clip the first
  // syllable.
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
  // render's own refusals come first: no change of the times would lift them.
  function clipProblemKey() {
    // startBurn refuses a second render silently, so the panel says so first.
    // The recorded-watch arm backs up burnFollowing: a run recorded, not
    // followed and not failed is still in flight.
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
    // An empty field is not a mistake to announce; the disabled button says enough.
    var quiet = (key === 'clip.bad_start' && !v.startText)
      || (key === 'clip.bad_end' && !v.endText);
    var shown = (typeof forced === 'string' && forced) || (quiet ? '' : key);
    var text = '';
    if (shown === 'burn.wrong_lang') text = burnWrongLang();
    else if (shown === 'clip.past_end') {
      text = t('clip.past_end', { duration: formatClipTime(clipDurationMs || 0, { trimZeroMs: true }) });
    } else if (shown) text = t(shown);
    // The line is a live region.
    putIfChanged(line, text);
    line.hidden = !text;
  }

  // The menu opens on the item's progress readout, the one place a render
  // reports on itself.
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
    burnBelowChoice: burnBelowChoice,
    burnBelowRenderFor: burnBelowRenderFor,
    burnFullVideo: burnFullVideo,
    burnMakeHover: burnMakeHover,
    clipPanelDragStart: clipPanelDragStart,
    closeClipPanel: closeClipPanel,
    createClip: createClip,
    downloadSrt: downloadSrt,
    keepBurnBelow: keepBurnBelow,
    onBurnDocumentClick: onBurnDocumentClick,
    onBurnKeydown: onBurnKeydown,
    onClipInput: onClipInput,
    openClipPanel: openClipPanel,
    placeClipPanel: placeClipPanel,
    refreshBurnHistory: refreshBurnHistory,
    resumeBurnWatch: resumeBurnWatch,
    setBurnBelow: setBurnBelow,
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
