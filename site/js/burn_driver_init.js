// Most of what the driver reads is defined by js/app.js, loaded after this, so
// each is a getter or a wrapper, called only once a handler runs. Its entry
// points are re-exported below as page globals of the same names.
var burnDriver = (function() {
  var storage = null;
  try { storage = window.localStorage; } catch (_) {}
  return createBurnDriver({
    document: document,
    window: window,
    storage: storage,
    fetch: function(url, opts) { return fetch(url, opts); },
    previewState: function() { return previewState; },
    editSync: function() { return editSync; },
    manifest: function() { return manifest; },
    currentLang: function() { return currentLang; },
    t: function(key) { return t(key); },
    pluralFor: function(n, key) { return pluralFor(n, key); },
    showToast: function(msg) { return showToast(msg); },
    confirm: function(opts) { return SPA.confirm(opts); },
    ghWriteUser: function() { return ghWriteUser(); },
    getAuthToken: function() { return getAuthToken(); },
    github: {
      api: function() { return API; },
      repo: function() { return REPO; },
      dispatchWorkflow: dispatchWorkflow,
      listWorkflowRuns: listWorkflowRuns,
      getRunJobs: getRunJobs,
      listRunArtifacts: listRunArtifacts,
      listBurnRuns: listBurnRuns,
    },
  });
})();
var burnBelowChoice = burnDriver.burnBelowChoice;
var burnBelowRenderFor = burnDriver.burnBelowRenderFor;
var burnFullVideo = burnDriver.burnFullVideo;
var burnMakeHover = burnDriver.burnMakeHover;
var clipPanelDragStart = burnDriver.clipPanelDragStart;
var closeClipPanel = burnDriver.closeClipPanel;
var createClip = burnDriver.createClip;
var downloadSrt = burnDriver.downloadSrt;
var keepBurnBelow = burnDriver.keepBurnBelow;
var onBurnDocumentClick = burnDriver.onBurnDocumentClick;
var onBurnKeydown = burnDriver.onBurnKeydown;
var onClipInput = burnDriver.onClipInput;
var openClipPanel = burnDriver.openClipPanel;
var placeClipPanel = burnDriver.placeClipPanel;
var refreshBurnHistory = burnDriver.refreshBurnHistory;
var resumeBurnWatch = burnDriver.resumeBurnWatch;
var retranslateBurnPanel = burnDriver.retranslateBurnPanel;
var setBurnBelow = burnDriver.setBurnBelow;
var setBurnFollowing = burnDriver.setBurnFollowing;
var setClipFromPlayer = burnDriver.setClipFromPlayer;
var stopBurnTimer = burnDriver.stopBurnTimer;
var syncBurnFollowing = burnDriver.syncBurnFollowing;
var toggleExportMenu = burnDriver.toggleExportMenu;
var updateExportUi = burnDriver.updateExportUi;
var videoItemAction = burnDriver.videoItemAction;
