// `t` is defined by js/app.js, loaded later; it is read only once a handle is
// built, by when it exists.
(function() {
  var storage = null;
  try { storage = window.localStorage; } catch (_) {}
  var resizers = createPreviewResizers({
    document: document,
    window: window,
    storage: storage,
    talkKey: function() { return previewTalkKey(location.hash); },
    t: function(key, args) { return t(key, args); },
    // Defined by js/app.js, which loads later; read only when called, by when it exists.
    fsTalkBand: function() { return layoutFsTalkBand(); },
    embeddedTalkLines: function() { return layoutEmbeddedBlock(); },
  });
  resizers.start();
  window.maybeInstallResize = resizers.maybeInstallResize;
  // For the frame preview, which draws the band at a render's size and then
  // gives fullscreen its own back.
  window.showBelowScale = resizers.showBelowScale;
  window.restoreBelowScale = resizers.restoreBelowScale;
})();
