// Fullscreen controls on a touch screen: the subtitle scale handle and the
// exit button show for a spell after something happens, then fade out.
//
// The desktop's cursor shield (cursor_idle.js) cannot serve here: a shield
// over the player would swallow the taps meant for it, and a tap that goes
// into the cross-origin player is invisible to the page. So "something
// happens" is what the page can see: entering fullscreen, a touch anywhere on
// the page's own part of the screen (its controls, the subtitle band, the
// margins around a video the page letterboxes), and the events the player
// reports (play, pause, seek...), which is what a tap on the video usually
// leads to.
//
// A faded exit button stays where it was and still takes taps. The first one
// only brings it back, so a stray touch in the corner cannot end fullscreen
// unseen.

var FS_TOUCH_IDLE_MS = 3000;

// opts: {idleMs, setTimer, clearTimer, onChange(state: 'visible' | 'hidden' | 'off')}
function createTouchFsChrome(opts) {
  var state = 'off';
  var timer = null;

  function setState(next) {
    if (state === next) return;
    state = next;
    opts.onChange(next);
  }
  function disarm() {
    if (timer !== null) { opts.clearTimer(timer); timer = null; }
  }
  function show() {
    setState('visible');
    disarm();
    timer = opts.setTimer(function() { timer = null; setState('hidden'); }, opts.idleMs);
  }

  return {
    enter: function() {
      if (state === 'off') show();
    },
    exit: function() {
      disarm();
      setState('off');
    },
    activity: function() {
      if (state !== 'off') show();
    },
    leavesOnExitTap: function() {
      if (state === 'visible') return true;
      if (state === 'hidden') show();
      return false;
    },
    state: function() { return state; },
  };
}

// Whether the screen is a touch one: this chrome or the cursor shield. The
// `(hover: hover)` query alone cannot say, as Chrome on Android takes it from
// the input devices a phone lists, and a phone listing one that hovers answers
// yes though a finger is all it has. So the last press the page saw decides,
// the query only until the first. A pen both hovers and taps: it decides nothing.
// opts: {hoverMatches()}
function createFsTouchInput(opts) {
  var pressed = null;
  function touch() {
    return pressed === null ? !opts.hoverMatches() : pressed === 'touch';
  }
  return {
    touch: touch,
    // Returns whether the answer changed.
    press: function(pointerType) {
      if (pointerType !== 'touch' && pointerType !== 'mouse') return false;
      var before = touch();
      pressed = pointerType;
      return touch() !== before;
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    FS_TOUCH_IDLE_MS: FS_TOUCH_IDLE_MS,
    createTouchFsChrome: createTouchFsChrome,
    createFsTouchInput: createFsTouchInput,
  };
}
