// How often the preview looks at its player and draws what it finds there.
//
// While the video plays, at every frame: the gaps between subtitles are 80 ms
// long, and no player reports its position that often. Standing still, nothing
// changes by itself, and a look at every frame only keeps a phone's processor
// awake over a page nobody touches. So a still preview is looked at four times
// a second, which is soon enough for a change nobody announced (whatever moves
// the subtitle's box, a seek the player did not tell of), and at every frame
// again from the moment something may have changed it: wake().

var PACE_REST_MS = 250;
// How long after that moment the change can still be under way: a seek landing,
// a panel opening.
var PACE_AWAKE_MS = 600;

// look() is one look; it returns false when there is no more to look at, and
// the pace ends for good.
function createOverlayPace(look, win) {
  var isPlaying = false;
  var awakeUntil = 0;
  var restTimer = null;

  // The rest is a timer's, the look a frame's: a hidden page has no frames.
  function askFrame() {
    restTimer = null;
    win.requestAnimationFrame(onFrame);
  }

  function onFrame() {
    if (look() === false) return;
    if (isPlaying || win.performance.now() < awakeUntil) askFrame();
    else restTimer = win.setTimeout(askFrame, PACE_REST_MS);
  }

  function wake() {
    awakeUntil = win.performance.now() + PACE_AWAKE_MS;
    if (restTimer === null) return;  // a frame is asked for already, or it has not started, or has ended
    win.clearTimeout(restTimer);
    askFrame();
  }

  return {
    start: function () { wake(); askFrame(); },
    wake: wake,
    // Not told from the position: it stands still too while the player loads.
    setPlaying: function (playing) { isPlaying = playing; wake(); },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    PACE_REST_MS: PACE_REST_MS,
    PACE_AWAKE_MS: PACE_AWAKE_MS,
    createOverlayPace: createOverlayPace,
  };
}
