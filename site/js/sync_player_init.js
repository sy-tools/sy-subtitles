// reviewState, manifest, markSpoken, refreshReviewMap, t and showToast are defined
// by js/app.js, loaded after this, and read only once a caller has run init(), by
// when they exist.
var SyncPlayer = (function() {
  var storage = null;
  try { storage = window.localStorage; } catch (_) {}
  return createSyncPlayer({
    document: document,
    window: window,
    storage: storage,
    reviewTalk: function() { return typeof reviewState !== 'undefined' && reviewState ? reviewState.talk : null; },
    alignedRows: function() { return reviewState ? reviewState.alignedRows : null; },
    manifestTalks: function() { return typeof manifest !== 'undefined' && manifest ? manifest.talks : null; },
    markSpoken: function(ms) { return markSpoken(ms); },
    wordStartMs: function(e) { return clickedWordStartMs(e); },
    changed: function() { refreshReviewMap(); },
    t: function(key, args) { return t(key, args); },
    showToast: function(message) { showToast(message); },
    createVideoPlayer: function(iframe, source) { return createVideoPlayer(iframe, source); },
    attachPoster: function(container, player, source, env) { return attachPoster(container, player, source, env); },
  });
})();
