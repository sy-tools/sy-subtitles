// One screen gives way to another before the reader's eyes, by a view transition
// of the browser's own, and a talk's title goes from its card to the header or
// back.
//
// Only presses in the page go through here. The browser's Back and Forward stay
// as they are: on a phone the swipe that asks for them draws its own movement.
var ScreenMotion = (function () {
  'use strict';

  var talkHashTarget = typeof require !== 'undefined' && typeof module !== 'undefined'
    ? require('./talk_slug').talkHashTarget
    : window.talkHashTarget;

  function screenOf(hash) {
    if (/^(?:#\/?)?$/.test(hash)) return 'index';
    if (/^#\/add(?:[\/?]|$)/.test(hash)) return 'add';
    var talk = talkHashTarget(hash.slice(1));
    return talk && talk.view;
  }

  // Five times what the movement takes. A picture not taken or not removed by
  // then is a fault of the browser's, and the reader must not wait for it.
  var LONGEST_MS = 1000;

  function createMover(win) {
    var doc = win.document;

    // None where it wraps, is cut short or lies under a bar: it would jump.
    function readableTitle(talk) {
      var title = talk && doc.querySelector('#view-index.active [data-talk-id="' + talk.talkId + '"] .talk-title, '
        + '#view-preview.active #p-title, #view-review.active #r-title');
      if (!title) return null;
      var text = doc.createRange();
      text.selectNodeContents(title);
      var lines = text.getClientRects(), line = lines[0];
      var overList = doc.querySelector('#view-index.active > .header');
      var top = overList ? overList.getBoundingClientRect().bottom : 0;
      var right = title.parentNode.getBoundingClientRect().right;
      return lines.length === 1 && line.top >= top && line.right < right + 1 ? title : null;
    }

    function letTravel(title) { if (title) title.classList.add('moving-title'); }

    return function goToScreen(hash) {
      var from = screenOf(win.location.hash), to = screenOf(hash);
      if (!from || !to || from === to || !doc.startViewTransition
        || win.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        win.location.hash = hash;
        return;
      }
      var talk = talkHashTarget(win.location.hash.slice(1)) || talkHashTarget(hash.slice(1));
      var isGone = false;

      function go() {
        if (isGone) return false;
        isGone = true;
        var address = win.location.hash;
        win.location.hash = hash;
        return win.location.hash !== address;
      }

      letTravel(readableTitle(talk));
      var transition = doc.startViewTransition(function () {
        // The router draws the screen when it hears of the address, and it hears first.
        return go() && new Promise(function (drawn) {
          win.addEventListener('hashchange', function () {
            letTravel(readableTitle(talk));
            drawn();
          }, { once: true });
        });
      });
      // Rejected when the browser skips the movement, which costs the reader nothing.
      transition.ready.catch(function () {});
      var tooLong = win.setTimeout(function () { transition.skipTransition(); go(); }, LONGEST_MS);
      transition.finished.then(function () {
        win.clearTimeout(tooLong);
        doc.querySelectorAll('.moving-title').forEach(function (title) { title.classList.remove('moving-title'); });
      });
    };
  }

  return { screenOf: screenOf, createMover: createMover, LONGEST_MS: LONGEST_MS };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = ScreenMotion;
}
