// When the loading mark may appear and how long it must stay. Shown at once,
// a warm-cache load flashes it for one frame; hidden at once, a load that just
// crossed the delay does the same.

// Neither a list this browser kept nor, on an ordinary network, a first visit's
// is waited for this long (js/early_reads.js), so neither meets the mark.
var LOADER_SHOW_DELAY_MS = 500;

var LOADER_MIN_VISIBLE_MS = 620;

function createBootLoader(deps) {
  var showDelay = deps.showDelay == null ? LOADER_SHOW_DELAY_MS : deps.showDelay;
  var minVisible = deps.minVisible == null ? LOADER_MIN_VISIBLE_MS : deps.minVisible;
  var cancelShow = null;
  var shownAt = null;
  var done = false;

  function start() {
    cancelShow = deps.schedule(function () {
      cancelShow = null;
      shownAt = deps.now();
      deps.show();
    }, showDelay);
  }

  // `outcome` (nothing, or the error) goes through the loader because the
  // caller may not paint it while the mark serves out its minimum. settle() is
  // called exactly once.
  function finish(outcome) {
    if (done) return;
    done = true;
    if (cancelShow) {
      cancelShow();
      cancelShow = null;
    }
    var left = shownAt == null ? 0 : minVisible - (deps.now() - shownAt);
    if (left <= 0) deps.settle(outcome);
    else deps.schedule(function () { deps.settle(outcome); }, left);
  }

  return { start: start, finish: finish };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    createBootLoader: createBootLoader,
    LOADER_SHOW_DELAY_MS: LOADER_SHOW_DELAY_MS,
    LOADER_MIN_VISIBLE_MS: LOADER_MIN_VISIBLE_MS,
  };
}
