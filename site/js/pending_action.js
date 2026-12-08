// Pending-action feedback for the signed-in write actions (chains of
// sequential GitHub calls): WHETHER an action may start — a live trigger lets
// a second click create a second branch and PR — and WHAT the button says
// while it runs.
(function (root) {
  'use strict';

  // One registry of in-flight action keys. `run` starts the action only when
  // its key is free and releases the key however the action settles — a
  // failure must leave the button clickable again, or the only way back is a
  // reload.
  //
  // Contract: `run` returns whatever `fn()` returned, or null when the key is
  // already busy — AMBIGUOUS for a falsy value, so a caller that must undo
  // something on the "did not start" branch has to ask `isBusy` FIRST.
  function createActionLock() {
    // Object.create(null): a bare {} would answer isBusy('constructor') with
    // the inherited function and swallow that click.
    var inflight = Object.create(null);

    function isBusy(key) { return inflight[key] === true; }

    function run(key, fn) {
      if (isBusy(key)) return null;
      inflight[key] = true;
      var out;
      try {
        out = fn();
      } catch (e) {
        delete inflight[key];
        throw e;
      }
      if (!out || typeof out.then !== 'function') {
        delete inflight[key];
        return out;
      }
      function release() { delete inflight[key]; }
      // A release-only continuation: its rejection handler returns normally,
      // so this branch never becomes an unhandled rejection of its own. The
      // ORIGINAL promise is what the caller gets, so an existing .catch still
      // sees the error.
      out.then(release, release);
      return out;
    }

    return { run: run, isBusy: isBusy };
  }

  // Step name -> i18n key for the busy label. The one-click PR chain reports
  // 'branch' / 'commit' / 'pr' as it goes (see submitFilesPr), the
  // single-request actions report themselves once. An unknown name degrades to
  // the generic label: a typo must leave a legible button, never a blank one.
  // Null-prototype, for the same reason the lock's registry is: a plain object
  // answers 'toString' with the inherited function, and the button would end up
  // labelled with a stringified function.
  var STEP_KEYS = Object.create(null);
  STEP_KEYS.branch = 'pending.branch';
  STEP_KEYS.commit = 'pending.commit';
  STEP_KEYS.pr = 'pending.pr';
  STEP_KEYS.issue = 'pending.issue';

  function pendingStepKey(step) {
    return (step && STEP_KEYS[step]) || 'pending.working';
  }

  // withBusyButton(btn, key, fn): fn is handed a `step` function it calls to
  // name the current phase. A null btn is allowed — the lock and the narration
  // still apply, which is what a hidden trigger needs.
  //
  // deps: lock; t(key, args), the i18n message; announce(message), which
  // paints the phase into the page's live region and empties it on null.
  function createBusyRunner(deps) {
    var lock = deps.lock;
    var translate = deps.t;
    var announce = deps.announce || function () {};

    return function withBusyButton(btn, key, fn) {
      var restKey = btn ? btn.getAttribute('data-i18n') : null;
      var restArgs = btn ? btn.getAttribute('data-i18n-args') : null;
      var restText = btn ? btn.textContent : '';
      var restAria = btn ? btn.getAttribute('aria-disabled') : null;
      var settled = false;

      function paint(stepKey) {
        // A step reported after the action ended would repaint the busy state
        // with no restore left to run — a button stuck forever.
        if (settled) return;
        var label = translate(stepKey);
        // aria-busy on a button announces nothing, so the phase has to reach
        // assistive tech through a live region or it is invisible.
        announce(label);
        if (!btn) return;
        btn.classList.add('btn--busy');
        // aria-disabled, NOT the disabled property: disabling the element the
        // user just activated with Enter throws focus to <body> and takes the
        // accessible name with it. The lock is what actually refuses a second
        // click, so the button loses nothing by staying focusable.
        btn.setAttribute('aria-disabled', 'true');
        btn.setAttribute('aria-busy', 'true');
        label.paint(btn);
      }

      function restore() {
        settled = true;
        // Leave nothing in the live region: role="status" text lingers for the
        // rest of the session, and some screen readers re-announce it later.
        announce(null);
        if (!btn) return;
        btn.classList.remove('btn--busy');
        btn.removeAttribute('aria-busy');
        // Hand back what was there — a button already marked aria-disabled for
        // its own reasons must not come back enabled.
        if (restAria === null) btn.removeAttribute('aria-disabled');
        else btn.setAttribute('aria-disabled', restAria);
        // From its key, not from the text it had: the language may have been
        // switched while the action ran.
        if (restKey) {
          var args = null;
          // Values that cannot be read cost the label its numbers, never the
          // button its way back to rest.
          try { args = restArgs ? JSON.parse(restArgs) : null; } catch (e) { args = null; }
          translate(restKey, args).paint(btn);
        } else {
          btn.removeAttribute('data-i18n');
          btn.removeAttribute('data-i18n-args');
          btn.textContent = restText;
        }
      }

      // isBusy BEFORE run (see the run() contract): otherwise a button painted
      // here could never be un-painted.
      if (lock.isBusy(key)) return null;
      var started;
      try {
        started = lock.run(key, function () {
          // A generic label first, so an action that reports no step at all
          // still says something; a stepped one overwrites it in the same tick.
          paint(pendingStepKey(null));
          return fn(function (step) { paint(pendingStepKey(step)); });
        });
      } catch (e) {
        // fn threw before returning a promise. The lock has already released
        // its key; the button is ours to hand back before the error travels on.
        restore();
        throw e;
      }
      if (!started || typeof started.then !== 'function') { restore(); return started; }
      started.then(restore, restore);
      return started;
    };
  }

  var api = {
    createActionLock: createActionLock,
    pendingStepKey: pendingStepKey,
    createBusyRunner: createBusyRunner,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else Object.keys(api).forEach(function (k) { root[k] = api[k]; });
})(typeof window !== 'undefined' ? window : this);
