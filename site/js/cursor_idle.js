// Fullscreen cursor auto-hide over the preview player.
//
// The browser shows the cursor of whichever document the last real mouse
// event went to (Chromium's CursorManager), so `cursor: none` on the page is
// never shown while the pointer rests over the cross-origin player iframe.
// Hence a shield of the page's own over the player for as long as fullscreen
// lasts; a press on it is a click on the video (play/pause, double click
// leaves fullscreen), as on the bare player.
//
// A hole in the shield over the player's control bar lets the pointer reach
// the player. Going down through it, or clicking in it, hands the pointer to
// the player ('vimeo'): the shield steps aside altogether, since the player's
// menus open upwards over the video. The page is then blind to the pointer,
// so the shield comes back on a player event, or after FS_VIMEO_MODE_MS
// counted from the click that took focus into the player (the page sees no
// later click in there). Back by timeout, a menu may still be open under the
// shield: focus is taken back (closing it) only once the pointer is off the
// shield or the cursor hides, and until then the first press on the shield
// only closes it (menuMayBeOpen).
//
// Entering fullscreen moves the page under a pointer that stays where it
// was, and the spot may come to lie over the player's bar: the browser then
// hands the pointer, and its cursor, to the player, though nobody went there.
// So the shield starts with its holes sealed, and opens them on the first
// move it sees. And while the player has the pointer, the page still sees it
// wherever the player is not (a YouTube player's margins, the band below the
// video): moved there, it is the page's again.
//
// YouTube behaves the same, with bars elsewhere; the state stays 'vimeo' for
// "the player has the pointer" whichever it is. The bars' heights per
// provider live in CSS as --fs-vimeo-bar-h and --fs-player-top-h.

var FS_CURSOR_IDLE_MS = 3000;
var FS_VIMEO_MODE_MS = 10000;
var FS_DOUBLE_PRESS_MS = 500;
// Pointer travel that is still no move: the jitter of a hand on a mouse or a
// trackpad tap, the same slop a double click is allowed.
var FS_MOVE_SLOP_PX = 4;
// How long focus going into the player waits for a player event before it
// counts as a menu opening: a button click reports itself up to this long
// after the page loses focus to the player.
var FS_FOCUS_SETTLE_MS = 300;
// How long after the shield comes back its :hover is settled — once it has
// been laid out and hit-tested under the pointer, a few frames.
var FS_HOVER_SETTLE_MS = 100;

// Must match the box the fullscreen CSS derives from --preview-aspect
// ("W / H"), with the same 16:9 fallback.
function videoBox(rect, aspect) {
  var m = /^\s*([\d.]+)\s*\/\s*([\d.]+)\s*$/.exec(aspect || '');
  var a = m && +m[1] > 0 && +m[2] > 0 ? m[1] / m[2] : 16 / 9;
  var w = Math.min(rect.width, rect.height * a);
  var h = Math.min(rect.height, rect.width / a);
  var left = rect.left + (rect.width - w) / 2;
  var top = rect.top + (rect.height - h) / 2;
  return { left: left, right: left + w, top: top, bottom: top + h };
}

// The point and box are in the same (client) coordinates. A press on the bars
// around the video is inert on the bare player, so it is no click here either.
function isVideoPress(press) {
  var b = press.box;
  return press.onShield && press.pointerType === 'mouse' && press.button === 0
    && !press.ctrlKey && press.x >= b.left && press.x < b.right
    && press.y >= b.top && press.y < b.bottom;
}

// opts: {idleMs, vimeoMs, doublePressMs, now, setTimer, clearTimer,
//        onChange(state: 'visible' | 'hidden' | 'vimeo'),
//        onSeal(sealed) — the holes are closed,
//        onVideoClick(),
//        onVideoDoubleClick(toggled) — toggled: the press that opened it went
//        out as a click, and the double click must undo it}
function createCursorIdle(opts) {
  var active = false;
  var state = 'visible';
  var timer = null;
  // A browser may dispatch a move with no physical movement, so while hidden
  // only travel beyond the slop counts.
  var lastPos = null;
  var pressAt = null;
  var pressToggled = false;
  var menuMaybe = false;
  var lastEventAt = -Infinity;
  var sealed = false;

  function seal(next) {
    if (sealed === next) return;
    sealed = next;
    opts.onSeal(next);
  }
  function setState(next) {
    if (state === next) return;
    state = next;
    opts.onChange(next);
  }
  function disarm() {
    if (timer !== null) { opts.clearTimer(timer); timer = null; }
  }
  function schedule(ms, fn) {
    disarm();
    timer = opts.setTimer(function() { timer = null; if (active) fn(); }, ms);
  }
  function countdown() {
    schedule(opts.idleMs, function() { setState('hidden'); });
  }
  function show() {
    setState('visible');
    countdown();
  }
  function onShield() {
    return active && state !== 'vimeo';
  }
  function comeBack(byTimeout) {
    menuMaybe = byTimeout;
    show();
  }
  function handOver() {
    seal(false);
    lastPos = null;
    pressAt = null;
    menuMaybe = false;
    setState('vimeo');
    schedule(opts.vimeoMs, function() { comeBack(true); });
  }
  function firstHalf(toggled) {
    pressAt = opts.now();
    pressToggled = toggled;
  }
  function isSecondHalf() {
    return pressAt !== null && opts.now() - pressAt < opts.doublePressMs;
  }

  return {
    enter: function() {
      if (active) return;
      active = true;
      seal(true);
      comeBack(false);
    },
    exit: function() {
      active = false;
      disarm();
      lastPos = null;
      pressAt = null;
      menuMaybe = false;
      seal(false);
      setState('visible');
    },
    pointerMove: function(x, y) {
      if (!onShield()) return;
      // A re-layout under a still pointer may come with a move to where it
      // already was; only travel counts, the same as with the cursor hidden.
      if (state === 'hidden' || sealed) {
        if (lastPos === null) { lastPos = { x: x, y: y }; return; }
        if (Math.abs(x - lastPos.x) <= FS_MOVE_SLOP_PX
          && Math.abs(y - lastPos.y) <= FS_MOVE_SLOP_PX) return;
      }
      lastPos = { x: x, y: y };
      seal(false);
      show();
    },
    // A press anywhere but on the video.
    wake: function() {
      if (!onShield()) return;
      pressAt = null;
      menuMaybe = false;
      show();
    },
    videoPress: function() {
      if (!onShield()) return;
      menuMaybe = false;
      show();
      if (isSecondHalf()) {
        pressAt = null;
        opts.onVideoDoubleClick(pressToggled);
      } else {
        firstHalf(true);
        opts.onVideoClick();
      }
    },
    // A press on the video that only closes the menu which may be open under
    // the shield. It may still open a double click.
    focusPress: function() {
      if (!onShield()) return;
      menuMaybe = false;
      show();
      firstHalf(false);
    },
    menuMayBeOpen: function() { return onShield() && menuMaybe; },
    // The pointer went down through the hole.
    leaveToPlayer: function() {
      if (onShield() && !sealed) handOver();
    },
    // A move the page saw off the player. A menu left open in the player is
    // out of the pointer's way, as after the timeout.
    backOnPage: function() {
      if (active && state === 'vimeo') comeBack(true);
    },
    // A click into the player that reported no player event opened a menu,
    // and Vimeo mode runs its full spell from that click.
    focusedIntoPlayer: function(since) {
      if (active && lastEventAt < since) handOver();
    },
    // Only ends Vimeo mode: the keyboard drives the player too, and only the
    // mouse counts as activity on the shield.
    playerEvent: function() {
      lastEventAt = opts.now();
      if (active && state === 'vimeo') comeBack(false);
    },
    state: function() { return state; },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    FS_CURSOR_IDLE_MS: FS_CURSOR_IDLE_MS,
    FS_VIMEO_MODE_MS: FS_VIMEO_MODE_MS,
    FS_DOUBLE_PRESS_MS: FS_DOUBLE_PRESS_MS,
    FS_MOVE_SLOP_PX: FS_MOVE_SLOP_PX,
    FS_FOCUS_SETTLE_MS: FS_FOCUS_SETTLE_MS,
    FS_HOVER_SETTLE_MS: FS_HOVER_SETTLE_MS,
    createCursorIdle: createCursorIdle,
    isVideoPress: isVideoPress,
    videoBox: videoBox,
  };
}
