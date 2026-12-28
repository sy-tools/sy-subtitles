// === Config ===
// The OAuth callback returns to the BARE app URL (a GitHub App redirect_uri
// must exactly match a registered callback, so ?repo/?branch cannot ride
// along). Restore the params SPA.ghLogin saved BEFORE deriveRepo needs them.
// GitHub sends `state` back on both the success and the error path.
(function() {
  try {
    var saved = sessionStorage.getItem('sy_gh_return');
    if (saved == null) return;
    var cbState = new URLSearchParams(location.search).get('state');
    // Only OUR callback may consume the stash: a foreign ?state= (pasted link,
    // unrelated App-install callback) must not teleport the user to a stale
    // route. On mismatch the stash is left for the real callback.
    if (!cbState || cbState !== sessionStorage.getItem('sy_gh_state')) return;
    sessionStorage.removeItem('sy_gh_return');
    var savedHash = sessionStorage.getItem('sy_gh_return_hash');
    sessionStorage.removeItem('sy_gh_return_hash');
    var merged = mergeAuthReturn(location.search, saved);
    var hash = mergeAuthReturnHash(location.hash, savedHash);
    if (merged !== location.search || hash !== location.hash) {
      history.replaceState(null, '', location.pathname + merged + hash);
    }
  } catch (e) {}
})();
var openedWith = {
  hash: location.hash,
  referrer: document.referrer,
  how: (performance.getEntriesByType('navigation')[0] || {}).type,
};
var REPO = deriveRepo();
function getBranchFromURL() {
  var params = new URLSearchParams(location.search);
  return ShareLink.safeBranch(params.get('branch'));
}
var BRANCH = getBranchFromURL();
var RAW_ROOT = 'https://raw.githubusercontent.com/' + REPO;
var RAW = RAW_ROOT + '/' + ShareLink.branchPath(BRANCH);
// Content that has a blob sha in the manifest is read at the manifest's commit
// (js/manifest_fetch.js rawFileUrl): the branch URL can be answered from a CDN
// copy older than the push, whatever query it carries.
function rawPin(path, blobSha, list) {
  var of = list || manifest;
  return rawFileUrl(RAW_ROOT, of && of.commitSha, BRANCH, path, blobSha);
}
var API = 'https://api.github.com/repos/' + REPO;
var PAGES_BASE = location.pathname.replace(/\/[^/]*$/, '');

// === Deploy info: stamped by deploy-pages.yml at build time ===
// Into the page's <meta>s, not into this file: the page is fetched afresh at
// every visit, a script only when its bytes change, and a stamp in it would
// change them at every deploy.
function deployStamp(name) {
  var meta = document.querySelector('meta[name="' + name + '"]');
  return meta ? meta.content : '';
}
var APP_SHELL_VERSION = deployStamp('sy-shell-version'); // app-shell fingerprint at deploy (tools/compute_shell_version.sh)
var APP_DEPLOY_COMMIT = deployStamp('sy-deploy-commit'); // full SHA of the commit this deploy was built from
var APP_DEPLOY_DATE = deployStamp('sy-deploy-date'); // deploy date YYYY-MM-DD
var APP_DEPLOY_AT = deployStamp('sy-deploy-at'); // deploy time, epoch seconds (js/shell_version.js)
var APP_GATE_HASH = deployStamp('sy-gate-hash'); // passphrase-gate PBKDF2 hash, injected at deploy from the GATE_PASSPHRASE secret (empty => gate disabled / fail-open)
var APP_GH_CLIENT_ID = 'Iv23liUDzvKwr32aTyMc'; // GitHub App client id (public). Empty => GitHub sign-in hidden.
var APP_GH_EXCHANGE_URL = 'https://sy-subtitles-oauth.sy-tools.workers.dev/exchange'; // code->token exchange Worker (workers/oauth-exchange)
// Test hooks mirror __SY_GATE_HASH: Playwright injects these to enable the
// feature without editing the shipped (empty => disabled) config.
function ghClientId() { return window.__SY_GH_CLIENT_ID || APP_GH_CLIENT_ID; }
function ghExchangeUrl() { return window.__SY_GH_EXCHANGE_URL || APP_GH_EXCHANGE_URL; }

// === Cache ===
var CACHE_KEY = 'sy_tree_cache__' + BRANCH;
(function() {
  try {
    var raw = localStorage.getItem(CACHE_KEY);
    if (raw) {
      var c = JSON.parse(raw);
      if (c._schema !== CACHE_SCHEMA) {
        localStorage.removeItem(CACHE_KEY);
        localStorage.removeItem('sy_tree_cache'); // legacy key
      }
    }
  } catch(e) { localStorage.removeItem(CACHE_KEY); }
  // Clean legacy keys
  localStorage.removeItem('sy_app_version');
})();

// === Internationalization (i18n): js/i18n_msg.js ===

// Language is the one preference with no default to fall back TO: readPref
// reports "unset" and the browser decides, so a Ukrainian browser opens in
// Ukrainian without the user ever visiting the menu.
function detectLang() {
  var saved = readPref(localStorage, 'lang');
  if (saved) return saved;
  var nav = (navigator.language || navigator.userLanguage || '').toLowerCase();
  return nav.startsWith('uk') ? 'uk' : 'en';
}

// A leak (a message used as a string) is reported to the browser tests through
// a binding they expose (tests/e2e_i18n.py); production has none and reads on.
var i18n = I18nMsg.create({
  dict: I18N,
  plurals: PLURALS,
  lang: detectLang(),
  onLeak: function(key, use) {
    if (typeof window.__syI18nLeak === 'function') {
      window.__syI18nLeak({ key: key, use: use, stack: String(new Error().stack || '') });
    }
  },
});

function t(key, args) { return i18n.t(key, args); }
function plural(n, key) { return i18n.plural(n, key); }

// For a node that shows a message at one time and text with none (a title, an
// API's own error) at another. Plain text takes the node's stamp off, or a
// switch would redraw the message the node carried before.
function paintText(el, v) {
  if (I18nMsg.isMsg(v)) return v.paint(el);
  el.removeAttribute('data-i18n');
  el.removeAttribute('data-i18n-args');
  el.textContent = v === null || v === undefined ? '' : v;
  return el;
}

function translatePage() {
  i18n.repaint(document);
  // A sentence with Safari's buttons drawn in it: textContent would drop them.
  document.querySelectorAll('[data-i18n-glyphs]').forEach(function(el) {
    // i18n-plain: paintGlyphs draws the buttons into the text itself; the node keeps its key in data-i18n-glyphs.
    ShareLink.paintGlyphs(el, t(el.getAttribute('data-i18n-glyphs')).plainText());
  });
  document.documentElement.lang = i18n.lang();
}

// === SPA Router ===
var SPA = {};

// ----- Styled confirm dialog + toast (instead of native confirm()/alert()) -----
SPA.confirm = function(opts) {
  // opts = { title, body, confirmLabel, cancelLabel, danger, singleButton, armAfter }
  // armAfter: ms before it can be confirmed, so the click or key that raised it
  // (or a page laid over the app) cannot also answer it.
  // singleButton hides Cancel (an informational dialog with no "reject" branch).
  // Test hook, never set in production: window.__spa_auto_info_confirm
  // auto-resolves singleButton dialogs so Playwright stubs for window.open keep
  // their flow.
  if (opts.singleButton && window.__spa_auto_info_confirm) {
    return Promise.resolve(true);
  }
  return new Promise(function(resolve) {
    var prev = document.activeElement;
    var backdrop = document.createElement('div');
    backdrop.className = 'sy-modal-backdrop';
    var modal = document.createElement('div');
    modal.className = 'sy-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');

    // Corner close resolves `false`, like Escape/Cancel, so a caller never reads a
    // dismiss as a confirm.
    var closeBtn = document.createElement('button');
    closeBtn.className = 'sy-modal-close';
    closeBtn.type = 'button';
    t('modal.close').paintAttr(closeBtn, 'aria-label');
    closeBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>';
    modal.appendChild(closeBtn);

    var h = document.createElement('h3');
    h.className = 'sy-modal-title';
    paintText(h, opts.title);
    modal.appendChild(h);

    if (opts.body) {
      var b = document.createElement('div');
      b.className = 'sy-modal-body';
      // `body` is a message, or HTML (links, <strong>) whose caller escaped
      // anything untrusted.
      if (I18nMsg.isMsg(opts.body)) opts.body.paint(b);
      else b.innerHTML = opts.body;
      modal.appendChild(b);
    }

    var actions = document.createElement('div');
    actions.className = 'sy-modal-actions';

    var cancelBtn = null;
    if (!opts.singleButton) {
      cancelBtn = document.createElement('button');
      cancelBtn.className = 'sy-modal-btn';
      paintText(cancelBtn, opts.cancelLabel || t('modal.cancel'));
      cancelBtn.type = 'button';
    }

    var okBtn = document.createElement('button');
    okBtn.className = 'sy-modal-btn ' + (opts.danger ? 'danger' : 'primary');
    paintText(okBtn, opts.confirmLabel || t('modal.confirm'));
    okBtn.type = 'button';

    if (cancelBtn) actions.appendChild(cancelBtn);
    actions.appendChild(okBtn);
    modal.appendChild(actions);
    backdrop.appendChild(modal);
    document.body.appendChild(backdrop);

    function close(val) {
      backdrop.style.animation = 'sy-fade-in .12s reverse';
      setTimeout(function() { if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop); }, 120);
      document.removeEventListener('keydown', onKey, true);
      if (prev && prev.focus) try { prev.focus(); } catch(_){}
      resolve(val);
    }
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); close(false); }
      if (e.key === 'Enter')  { e.preventDefault(); if (!okBtn.disabled) close(true); }
    }
    backdrop.addEventListener('click', function(e) {
      if (e.target === backdrop && !opts.singleButton) close(false);
    });
    closeBtn.addEventListener('click', function() { close(false); });
    if (cancelBtn) cancelBtn.addEventListener('click', function() { close(false); });
    okBtn.addEventListener('click', function() { close(true); });
    document.addEventListener('keydown', onKey, true);
    if (opts.armAfter) {
      okBtn.disabled = true;
      modal.tabIndex = -1;
      modal.focus();
      setTimeout(function() {
        okBtn.disabled = false;
        // The reader is still at the top of a dialog taller than the screen.
        if (document.activeElement === modal) okBtn.focus({ preventScroll: true });
      }, opts.armAfter);
    } else {
      setTimeout(function() { okBtn.focus(); }, 20);
    }
  });
};

SPA.toast = function(msg) {
  var stack = document.getElementById('sy-toast-stack');
  if (!stack) {
    stack = document.createElement('div');
    stack.id = 'sy-toast-stack';
    stack.className = 'sy-toast-stack';
    document.body.appendChild(stack);
  }
  var t = document.createElement('div');
  t.className = 'sy-toast';
  paintText(t, msg);
  stack.appendChild(t);
  setTimeout(function() { if (t.parentNode) t.parentNode.removeChild(t); }, 3000);
};

// ----- Passphrase gate (soft, client-side; js/passphrase_gate.js) -----
// Test/dev override first, then the deploy-injected hash. Empty => gate
// disabled (fail-open).
function gateExpectedHash() {
  if (typeof window !== 'undefined' && typeof window.__SY_GATE_HASH === 'string') {
    return window.__SY_GATE_HASH;
  }
  return APP_GATE_HASH || '';
}

// Repo collaborators pass without the phrase. The grant is the last
// authoritative permissions probe for a token ({token, push}); it lives in
// memory only, so it is re-measured each page load and dies with the session.
var gateRepoGrant = null;
function recordRepoGrant(token, push) { gateRepoGrant = { token: token, push: !!push }; }
function gateRepoAccess() {
  return PassphraseGate.hasRepoAccess(gateRepoGrant, getAuthToken());
}
function gateAllowed() {
  return PassphraseGate.isAllowed(gateExpectedHash(), localStorage, gateRepoAccess());
}

// Resolves true if access is allowed (gate disabled, already unlocked, a repo
// collaborator, or a correct passphrase was just entered); false if the user
// cancelled. A signed-in viewer whose access is not measured yet (boot probe
// still in flight) is probed here first, so a collaborator never sees the
// prompt just because they clicked faster than the probe answered.
function ensureUnlocked() {
  if (gateAllowed()) return Promise.resolve(true);
  var expected = gateExpectedHash();
  var token = getAuthToken();
  var measured = gateRepoGrant && gateRepoGrant.token === token;
  var probe = (token && !measured)
    ? getRepoPermissions(API, token).then(function(p) {
        recordRepoGrant(token, p.push);
        return gateRepoAccess();
      }, function() { return false; })
    : Promise.resolve(false);
  return probe.then(function(ok) { return ok || SPA.passphrasePrompt(expected); });
}

SPA.passphrasePrompt = function(expectedHash) {
  return new Promise(function(resolve) {
    var prev = document.activeElement;
    var backdrop = document.createElement('div');
    backdrop.className = 'sy-modal-backdrop';
    var modal = document.createElement('div');
    modal.className = 'sy-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');

    var h = document.createElement('h3');
    h.className = 'sy-modal-title';
    t('gate.title').paint(h);
    modal.appendChild(h);

    var inputWrap = document.createElement('div');
    inputWrap.className = 'sy-modal-input-wrap';
    var input = document.createElement('input');
    input.type = 'password';
    input.id = 'sy-gate-input';
    input.className = 'sy-modal-input';
    input.setAttribute('autocomplete', 'current-password');
    inputWrap.appendChild(input);
    var EYE_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1.6 12S5.1 5.2 12 5.2 22.4 12 22.4 12 18.9 18.8 12 18.8 1.6 12 1.6 12Z"/><circle cx="12" cy="12" r="3.1"/></svg>';
    var EYE_OFF_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.9 5.4A10.6 10.6 0 0 1 12 5.2c6.9 0 10.4 6.8 10.4 6.8a18.3 18.3 0 0 1-2.4 3.4M6 6A18 18 0 0 0 1.6 12S5.1 18.8 12 18.8a10.2 10.2 0 0 0 4-.8"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><line x1="3.2" y1="3.2" x2="20.8" y2="20.8"/></svg>';
    var reveal = document.createElement('button');
    reveal.type = 'button';
    reveal.className = 'sy-gate-reveal';
    reveal.innerHTML = EYE_SVG;
    t('gate.reveal').paintAttr(reveal, 'aria-label');
    reveal.setAttribute('aria-pressed', 'false');
    t('gate.reveal').paintAttr(reveal, 'title');
    reveal.addEventListener('click', function() {
      var show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      reveal.innerHTML = show ? EYE_OFF_SVG : EYE_SVG;
      reveal.setAttribute('aria-pressed', show ? 'true' : 'false');
      var label = show ? t('gate.hide') : t('gate.reveal');
      label.paintAttr(reveal, 'aria-label');
      label.paintAttr(reveal, 'title');
      input.focus();
    });
    inputWrap.appendChild(reveal);
    modal.appendChild(inputWrap);

    var err = document.createElement('div');
    err.className = 'sy-modal-error';
    err.style.display = 'none';
    t('gate.error').paint(err);
    modal.appendChild(err);

    var actions = document.createElement('div');
    actions.className = 'sy-modal-actions';
    var cancelBtn = document.createElement('button');
    cancelBtn.className = 'sy-modal-btn';
    cancelBtn.type = 'button';
    t('modal.cancel').paint(cancelBtn);
    var okBtn = document.createElement('button');
    okBtn.className = 'sy-modal-btn primary';
    okBtn.type = 'button';
    t('gate.submit').paint(okBtn);
    actions.appendChild(cancelBtn);
    actions.appendChild(okBtn);
    modal.appendChild(actions);
    backdrop.appendChild(modal);
    document.body.appendChild(backdrop);

    var done = false;
    var submitting = false;
    function close(val) {
      if (done) return; done = true;
      backdrop.style.animation = 'sy-fade-in .12s reverse';
      setTimeout(function() { if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop); }, 120);
      document.removeEventListener('keydown', onKey, true);
      // An address can ask for it with the list scrolled far from what had the focus.
      if (prev && prev.focus) try { prev.focus({ preventScroll: true }); } catch(_){}
      resolve(val);
    }
    function submit() {
      if (submitting || done) return; // ignore re-entry while a verify is in flight
      submitting = true;
      PassphraseGate.verifyPassphrase(input.value, expectedHash).then(function(ok) {
        submitting = false;
        if (done) return; // cancelled mid-verify -> don't unlock or mutate the modal
        if (ok) {
          PassphraseGate.recordUnlock(expectedHash, localStorage);
          close(true);
        } else {
          err.style.display = '';
          input.value = '';
          input.focus();
        }
      });
    }
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); close(false); }
      if (e.key === 'Enter')  { e.preventDefault(); submit(); }
    }
    backdrop.addEventListener('click', function(e) { if (e.target === backdrop) close(false); });
    cancelBtn.addEventListener('click', function() { close(false); });
    okBtn.addEventListener('click', submit);
    document.addEventListener('keydown', onKey, true);
    setTimeout(function() { input.focus(); }, 20);
  });
};

// Intercept clicks on gated links from the index so the prompt appears BEFORE
// navigation. Correct phrase -> navigate; cancel -> stay put (no navigation).
document.addEventListener('click', function(e) {
  var a = e.target && e.target.closest ? e.target.closest('a') : null;
  if (!a) return;
  var href = a.getAttribute('href') || '';
  if (!/^#\/(preview|review)\//.test(href)) return;
  if (gateAllowed()) return; // gate off, unlocked, or a collaborator -> normal nav
  e.preventDefault();
  ensureUnlocked().then(function(ok) { if (ok) location.hash = href; });
});

var goToScreen = ScreenMotion.createMover(window);

// Registered after the gate's, which keeps the presses it has to ask about.
document.addEventListener('click', function(e) {
  var link = e.target && e.target.closest ? e.target.closest('a[href^="#/"]') : null;
  if (!link || link.target || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  goToScreen(link.getAttribute('href'));
});

var manifest = null;
var reviewStatus = null;
var sourceCheckIndex = null;   // state/source-check/index.json, null until read

window.addEventListener('hashchange', route);
// Not at `load`, which waits for every picture and font on the page: on a poor
// link one of them may never arrive.
window.addEventListener('DOMContentLoaded', route);

// Persist the preview playback position when the tab is hidden or unloaded —
// the throttled writer may have a pending tick that would otherwise be lost.
window.addEventListener('pagehide', flushPreviewPos);
document.addEventListener('visibilitychange', function() {
  if (document.visibilityState === 'hidden') flushPreviewPos();
});

window.addEventListener('hashchange', function() {
  if (!/^#\/review\//.test(location.hash)) {
    SyncPlayer.destroy();
  }
});

// What a screen holds in place of the subtitles it asked for and could not get.
var LOST_SUBTITLES = Object.freeze([]);

// A cue of the open preview, with the correction made to it here.
function previewCueText(i) {
  var edits = (previewState.edits && previewState.edits[previewState.srtLang || 'uk']) || {};
  return Object.prototype.hasOwnProperty.call(edits, i) ? edits[i] : previewState.subtitles[i].text;
}

function srtShaOf(talk, videoSlug, lang) {
  return (talk && talk._srtSha && talk._srtSha[videoSlug + '/' + lang]) || '';
}

function loadSubtitleLang(lang) {
  var s = previewState;
  if (!s) return Promise.resolve(false);
  var sha = srtShaOf(s.talk, s.videoSlug, lang);
  var url = rawPin('talks/' + s.talkId + '/' + s.videoSlug + '/final/' + lang + '.srt', sha);
  var read = s.lastRead = (s.lastRead || 0) + 1;
  // By the time it comes, a newer list may have named another file, or a
  // language picked since may be on screen. One only asked for since says
  // nothing: it may never come.
  function isWanted() {
    return s === previewState && srtShaOf(s.talk, s.videoSlug, lang) === sha && read > (s.shownRead || 0);
  }
  return fetchRepoRead(url)
    .then(function(r) {
      if (!r.ok) throw new Error('SRT fetch failed: HTTP ' + r.status);
      return r.text();
    })
    .then(function(text) {
      if (!isWanted()) return false;
      // Only mutate previewState on success so a failed switch leaves
      // the previous lang/subtitles intact — otherwise the edit list
      // and overlay would silently mix the new srtLang with stale blocks.
      s.subtitles = parseSRT(text);
      s.srtLang = lang;
      s.shownRead = read;
      keepRowsForSync();
      wakeOverlay();
      console.log('[SPA] SRT loaded (%s): %d blocks', lang, s.subtitles.length);
      retireLandedPreviewEdits(s, lang);
      // The block's layout is not the SRT's: a fault there must not read as
      // a failed fetch, nor keep the edit list from rendering.
      try { layoutEmbeddedBlockIfStale(); } catch (err) { console.error('[SPA] subtitle block layout:', err); }
      return true;
    })
    .catch(function(err) {
      console.warn('[SPA] SRT error:', err);
      if (!isWanted()) return false;
      // A video with no subtitles yet: nothing has failed.
      if (s.video && s.talk._srtLangs && !s.talk._srtLangs[s.videoSlug]) return false;
      // Non-blocking: keep the page usable. Offline gets a clearer note than the
      // generic load error; the freshness-bar offline badge is the global signal.
      // A child node, not paint(): the overlay's next subtitle is plain text
      // and must not inherit this message's key.
      document.getElementById('subtitle-overlay').innerHTML =
        (isOfflineError(err, navigator.onLine) ? t('error.offline_content') : t('error.srt')).html();
      if (!s.subtitles.length) s.subtitles = LOST_SUBTITLES;
      return false;
    });
}

SPA.switchSubLang = function(lang) {
  loadSubtitleLang(lang).then(function(ok) {
    if (!ok) return;
    document.getElementById('subtitle-overlay').textContent = '';
    // Persist only on confirmed success so a broken lang doesn't get
    // stuck as the default on next load.
    if (previewState) localStorage.setItem('sy_srt_lang_' + previewState.talkId, lang);
    // The subtitle language IS part of the sync target — re-key so edits sync
    // to the <video>-<lang> PR for the language now shown.
    ensureEditSync();
    if (previewState && previewState.mode === 'edit') {
      renderEditList();
      updateClearBtn();
    }
    // A render is only possible for the language the workflow burns, so the
    // button's availability changes with the language shown.
    updateExportUi();
    updateShareUi();
    previewMap.refresh();
  });
};

// A visit opens on what was kept for it, by this browser or, for a first one, by
// the deploy (anyManifest), and asks GitHub behind it. `_unconfirmed` marks a kept
// file until GitHub has answered, or is known to give none (loadManifest's `_stale`).
function unconfirmed(kept) {
  if (kept) kept._unconfirmed = true;
  return kept;
}
function isConfirmed(data) { return !!data && !data._unconfirmed; }
function isOnKeptList() { return !!manifest && !isConfirmed(manifest); }

function ensureManifest() { return isConfirmed(manifest) ? Promise.resolve(manifest) : askForManifest(); }
var askForManifest = singleFlight(function() {
  return loadManifest().then(function(m) {
    // Not over what ↻ has brought meanwhile.
    if (!isConfirmed(manifest)) { useManifest(m); updateLastModifiedUI(); }
    return manifest;
  }, function(err) {
    if (isConfirmed(manifest)) return manifest;
    throw err;
  });
});

// The first list to come, where none is kept: GitHub's, or the deploy's while
// GitHub is still to answer.
function anyManifest() {
  if (manifest) return Promise.resolve(manifest);
  var todays = ensureManifest();
  var deployed = deployedManifest().then(function(m) {
    if (!manifest && m) { manifest = unconfirmed(m); updateLastModifiedUI(); }
    return manifest || todays;
  });
  return Promise.race([deployed, todays.catch(function() { return deployed; })]);
}

// Every list GitHub gave comes in here, whoever asked for it, and a preview on
// screen moves to it at once: what the preview shows is never of another list
// than `manifest`, which is all isOnKeptList() looks at.
function useManifest(m) {
  manifest = m;
  var at = talkHashTarget(location.hash.slice(1) || '/');
  var isShown = at && at.view === 'preview' && previewState
    && previewState.talkId === at.talkId && previewState.videoSlug === at.videoSlug;
  if (!isShown) return;
  // Around the same player, and only for a talk changed since.
  if (!sameData(withoutPackage(previewState.talk), withoutPackage(talkInManifest(at.talkId)))) { openPreviewOrReview(at); return; }
  if (retireLandedPreviewEdits(previewState, previewState.srtLang) && previewState.mode === 'edit') renderEditList();
  ensureEditSync();
}

function talkInManifest(talkId) {
  return manifest ? manifest.talks.find(function(tk) { return tk.id === talkId; }) : null;
}

// The operator's package, which no preview shows, is made at any moment
// (pollOperatorStatus), and a preview opened again takes the caret out of the
// edit being typed.
function withoutPackage(talk) { return talk && Object.assign({}, talk, { packageFiles: null }); }

// What is done to the text on screen waits for today's: an edit is kept by the
// number of its block, and a copied file is pasted over the whole of today's.
function onTodaysFile(act) {
  if (!isOnKeptList()) { act(); return; }
  ensureManifest().then(function() { return previewState && previewState.subtitlesRead; })
    .then(ifStillAt(location.hash, act), ifStillAt(location.hash, function(err) { showToast(listLoadError(err)); }));
}

// Every screen scrolls the one page. The list is found where it was left, and a
// screen opened by a press starts at its top. The rest of Back and Forward is
// the browser's to place, and it gives up on a page scrolled meanwhile.
var listScroll = null;  // not known on a page just loaded, though the browser may know
var isBackOrForward = false;

function noteListPlace() {
  // On Forward the browser scrolls to the next screen's place with the list
  // still shown, and the address already changed.
  if (!location.hash && document.getElementById('view-index').classList.contains('active')) listScroll = window.scrollY;
}
window.addEventListener('scroll', noteListPlace, { passive: true });
if (window.navigation) navigation.addEventListener('navigate', function(e) {
  isBackOrForward = e.navigationType === 'traverse';
  noteListPlace();  // a page scrolled in this very moment tells of it a frame later
});

function placeScreen(left) {
  var shown = document.querySelector('.view.active');
  if (!left || left === shown) return;
  var place = shown.id === 'view-index' ? listScroll : null;
  if (place === null && isBackOrForward) return;
  window.scrollTo(0, place || 0);
}

function route() {
  var hash = location.hash.slice(1) || '/';
  var left = document.querySelector('.view.active');
  if (!parseProgressHash(hash)) stopAddProgress();

  // Persist the playback position before any navigation tears down or pauses
  // the player.
  flushPreviewPos();

  // Stop the burn poll on every navigation, the gated redirect included: off the
  // preview the panel is hidden, and the 5s loop would keep hitting the API for
  // up to ~30 min. burnWatch and its persisted state are kept on purpose —
  // resumeBurnWatch() picks the run back up on entering a preview.
  // setBurnFollowing(false) makes an already-issued poll give up instead of
  // re-arming the loop.
  stopBurnTimer();
  setBurnFollowing(false);
  closeShareMenu();

  // Soft passphrase gate: a gated route reached while locked (e.g. a pasted
  // deep link) redirects to the index and prompts there; only a correct
  // passphrase proceeds to the original target.
  var talkTarget = talkHashTarget(hash);
  if (talkTarget) {
    // On Back and Forward Chromium scrolls at the next layout, which a talk not
    // drawn yet is too short for: asked where the page stands, it does it now,
    // while the list is still there. A preview is no longer than such a talk.
    if (left && left.id === 'view-index') void window.scrollY;
    if (!gateAllowed()) {
      var target = hash;
      if (previewState && previewState.player) { try { previewState.player.pause(); } catch(e) {} }
      document.querySelectorAll('.view').forEach(function(v) { v.classList.remove('active'); });
      history.replaceState(null, '', location.pathname + location.search);
      showIndex();
      placeScreen(left);
      ensureEditSync();
      ensureUnlocked().then(function(ok) { if (ok) location.hash = target; });
      return;
    }
  }

  if (previewState && previewState.player) {
    try { previewState.player.pause(); } catch(e) {}
  }

  document.querySelectorAll('.view').forEach(function(v) { v.classList.remove('active'); });
  // showPreview / showReview draw it again for the talk they open.
  hideScreenNav();
  var sharing = ShareLink.isShareHash('#' + hash);
  if (!sharing) leaveShareMode();

  if (talkTarget && talkTarget.view === 'preview') {
    document.getElementById('view-preview').classList.add('active');
    openPreview(talkTarget, location.hash);
  } else if (talkTarget && talkTarget.view === 'review') {
    document.getElementById('view-review').classList.add('active');
    // Never the kept list: a correction is kept by the number of its paragraph,
    // and today's text may have another one there.
    var openReview = function() { showReview(talkTarget.talkId); };
    ensureManifest().then(ifStillAt(location.hash, openReview), ifStillAt(location.hash, function() {
      manifest = null;
      openReview();
    }));
  } else if (sharing) {
    showShare('#' + hash);
  } else if (hash.startsWith('/watch')) {
    document.getElementById('view-preview').classList.add('active');
    showWatch(hash);
  } else if (hash.startsWith('/add')) {
    document.getElementById('view-add').classList.add('active');
    showAddTalk(hash);
  } else if (HelpVideos.linkedFile('#' + hash)) {
    openHelpLink(HelpVideos.linkedFile('#' + hash));
  } else {
    if (location.hash && location.hash !== '') {
      history.replaceState(null, '', location.pathname + location.search);
    }
    showIndex();
  }
  placeScreen(left);
  // Edit auto-sync follows the view: engine for the open talk (signed-in),
  // left elsewhere. ensureMarkerSync tears the marker engine down when the
  // view is no longer preview-marker, so its chip can't linger on the index.
  ensureEditSync();
  ensureMarkerSync();
}

// GitHub can take seconds to answer, and the visitor may leave meanwhile.
function ifStillAt(hash, open) {
  return function(answer) { if (location.hash === hash) open(answer); };
}

// Opens at once on a kept list that knows the video: the subtitles are read by
// their blob sha, so they are that list's own. A first visit has no list to look
// in yet, and is back here with the first one to come.
function openPreview(target, hash) {
  manifest = manifest || unconfirmed(keptManifest());
  var isFirstVisit = !manifest;
  var kept = isOnKeptList() && talkInManifest(target.talkId);
  var isKnown = !!kept && (kept.videos || []).some(function(v) { return v.slug === target.videoSlug && v.source; });
  if (isKnown) openPreviewOrReview(target);
  // One opened already follows the answer by itself (useManifest).
  (isFirstVisit ? anyManifest() : ensureManifest()).then(isKnown ? null : ifStillAt(hash, function() {
    if (isFirstVisit) openPreview(target, hash); else openPreviewOrReview(target);
  }), ifStillAt(hash, function(err) {
    if (isKnown) { showToast(listLoadError(err)); return; }
    manifest = null;
    showPreview(target.talkId, target.videoSlug); // Still try without manifest
  }));
}

function openPreviewOrReview(target) {
  var redirect = previewRedirect(talkInManifest(target.talkId));
  if (redirect) {
    showToast(t('preview.text_only'), 4000);
    location.replace(redirect);
    return;
  }
  showPreview(target.talkId, target.videoSlug);
}

// === Manifest (talk discovery via Trees API) ===
// A view's own content, read again when the network drops it and given up when
// the network takes it and says nothing (manifest_fetch.js fetchRetrying,
// fetchAnsweredWithin).
function fetchRepoRead(url, init) {
  return fetchRetrying(function(u, i) {
    return fetchAnsweredWithin(EarlyReads.fetch, u, i, FETCH_ANSWER_TIMEOUT_MS);
  }, url, init, {
    online: function() { return navigator.onLine; }
  });
}

// A file that is not there reads as an empty one. Any other refusal is a failure
// to be said: an empty column would show a talk nobody has translated.
function textOrNone(r) {
  if (r.ok) return r.text();
  if (r.status === 404) return '';
  throw new Error('HTTP ' + r.status);
}

// What the deploy left beside the page (tools/visitor_list.py), or null: only
// a deploy has the files.
function deployedAnswer(name) {
  if (!APP_DEPLOY_COMMIT) return Promise.resolve(null);
  return fetchRepoRead('repo/' + name, { cache: 'no-cache' })
    .then(function(r) { return r.ok ? r.json() : null; })
    .catch(function() { return null; });
}

var readDeployedList = singleFlight(function() {
  return deployedAnswer('list.json').then(function(list) {
    // The worker's copy can be another deploy's, with a list of another shape.
    if (!list || list._schema !== CACHE_SCHEMA) return null;
    decodeSources(list.talks, { decodeVideoSource: decodeVideoSource, warn: console.warn.bind(console) });
    return list;
  }).catch(function(e) {
    // A defect in it is no reason to lose the list GitHub gives.
    console.error('[SPA] the deployed list cannot be read:', e);
    return null;
  });
});

// The deploy's list, for a visit that keeps none or that the API gives none, or
// null. It is main's, so it does not answer for another branch. Nor is it kept:
// where the API is never reached, the list would stay that of the first visit's
// deploy. A copy for each who asks, as each puts marks of its own on it.
function deployedManifest() {
  if (BRANCH !== 'main') return Promise.resolve(null);
  return readDeployedList().then(function(list) { return list && Object.assign({}, list); });
}

function keepManifest(m) {
  // With no room for it, it is today's list all the same.
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(m)); } catch (e) { console.warn('[SPA] the talk list is not kept:', e); }
  return m;
}

function keptManifest() {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY)); } catch(e) { return null; }
}

function loadManifest() {
  var cache = keptManifest();

  var headers = {};
  // 5000 req/h authenticated vs 60 unauthenticated; the token goes ONLY to
  // api.github.com (raw.githubusercontent fetches stay tokenless).
  var hadToken = getAuthToken();
  if (hadToken) headers['Authorization'] = 'Bearer ' + hadToken;
  if (cache && cache.etag) headers['If-None-Match'] = cache.etag;

  // What is known of the talks already: only one changed since is read again.
  var known = cache ? Promise.resolve(cache) : deployedManifest();

  // Serve the cached manifest, or the deploy's where that is newer or the only
  // one, (flagged stale) instead of a blank index when the API is rate-limited
  // (unauthenticated REST is ~60 req/h) or unreachable. A network that lost the
  // API is not waited for once more when there is a list to show.
  function withoutTheApi(reason, rlReset, err) {
    var outdated = reason !== 'network' && cache && cache.timestamp < Number(APP_DEPLOY_AT) * 1000;
    var deployed = !cache ? known : outdated ? deployedManifest() : Promise.resolve(null);
    return deployed.then(function(found) {
      // A slow server leaves the answer to the worker, whose copy can be an older
      // deploy's.
      var isOlder = found && cache && Date.parse(found.commitDate) < Date.parse(cache.commitDate);
      var m = found && !isOlder ? found : cache;
      if (!m) throw err;
      m._stale = true;
      m._staleReason = reason;
      m._rlReset = rlReset || null;
      return m;
    });
  }

  return fetchRepoRead(API + '/git/trees/' + ShareLink.branchPath(BRANCH) + '?recursive=1', { headers: headers })
    .then(function(r) {
      if (r.status === 401 && hadToken) {
        // Revoked/invalid token: silently sign out and retry unauthenticated
        // (loop-safe — the token is cleared before the retry).
        clearAuth();
        updateAuthUI();
        showToast(t('auth.expired'));
        return loadManifest();
      }
      if (r.status === 304 && cache) {
        // Stale flags are in-memory only; clear them so a revalidated 304 never
        // carries one.
        delete cache._stale; delete cache._staleReason; delete cache._rlReset;
        if (!cache.commitDate) dateManifest(cache, headers);
        return hydrateManifestMeta(cache).then(keepManifest);
      }
      if (!r.ok) {
        var info = rateLimitInfo(r.status, function(n) { return r.headers.get(n); });
        return withoutTheApi(info.rateLimited ? 'rate_limit' : 'http', info.rlReset, makeManifestError(r.status, info));
      }
      var etag = r.headers.get('ETag');
      return Promise.all([r.json(), known]).then(function(got) {
        var m = manifestOf(got[0], got[1]);
        m.etag = etag;
        if (!m.commitDate) dateManifest(m, headers);
        return hydrateManifestMeta(m).then(keepManifest);
      });
    }, function(networkErr) {
      // Only fetch()'s own rejection lands here (offline / DNS / CORS); a TypeError
      // thrown later in the chain cannot, so a code defect is never misread as
      // "offline".
      return withoutTheApi('network', null, networkErr);
    })
    .catch(function(err) {
      // Errors after a response arrived: a surfaced rate-limit/HTTP error (re-throw
      // as-is) or a processing failure (malformed JSON, a throw in buildManifest).
      // Surface it loudly; never disguise a defect as an "offline" fallback.
      if (err && err.status) throw err;
      console.error('[SPA] loadManifest processing error:', err);
      throw err;
    });
}

// The list does not wait for its date.
function dateManifest(m, headers) {
  fetchCommitDate(m.commitSha, headers).then(function(date) {
    m.commitDate = date;
    // Not the list on screen: still being read, and then stored and shown with
    // its date, or already replaced by a newer one.
    if (manifest !== m) return;
    keepManifest(m);
    // A refresh is saying there what it found, and brings the label back itself.
    if (!document.getElementById('last-updated').textContent) updateLastModifiedUI();
  });
}

// "Updated" is the head commit's date. Not the Trees API's Last-Modified:
// GitHub keeps that on one date across later commits. A commit never changes,
// so this is one request per new head, and a 304 keeps the cached date.
function fetchCommitDate(sha, headers) {
  if (!sha) return Promise.resolve('');
  var auth = headers.Authorization ? { Authorization: headers.Authorization } : {};
  return fetch(API + '/git/commits/' + sha, { headers: auth })
    .then(function(r) { return r.ok ? r.json() : null; })
    .then(function(c) { return (c && c.committer && c.committer.date) || ''; })
    .catch(function() { return ''; });
}

// Read meta.yaml for any talk still missing its title and re-sync hasSrt.
function hydrateManifestMeta(m) {
  var repo = REPO.split('/');
  return hydrateTalkMeta(m.talks, {
    token: getAuthToken(),
    owner: repo[0],
    name: repo[1],
    // The tree's own commit, so the blobs read are the ones the tree lists.
    ref: m.commitSha || BRANCH,
    graphql: function(token, query, variables) { return ghGraphql(token, query, variables); },
    // Pinned to the commit for the same reason as rawPin: a branch URL can be
    // answered from a CDN copy older than the push, and that copy would then
    // be kept for as long as the blob sha stays the same.
    fetchRaw: function(talk) {
      return fetch(rawFileUrl(RAW_ROOT, m.commitSha, BRANCH, 'talks/' + talk.id + '/meta.yaml', talk._metaSha))
        .then(function(r) { return r.ok ? r.text() : ''; });
    },
    apply: function(talk, text) {
      return applyMetaText(talk, text, {
        parseYaml: jsyaml.load,
        decodeVideoSource: decodeVideoSource,
        warn: console.warn.bind(console),
      });
    },
    warn: console.warn.bind(console),
    onUnauthorized: function() {
      clearAuth();
      updateAuthUI();
      showToast(t('auth.expired'));
    },
  }).then(function() {
    // Always sync hasSrt from _srtSlugs (covers both fresh and cached)
    m.talks.forEach(function(t) {
      var srtSet = Array.isArray(t._srtSlugs) ? t._srtSlugs : [];
      (t.videos || []).forEach(function(v) {
        v.hasSrt = srtSet.indexOf(v.slug) !== -1;
      });
    });
    return m;
  });
}

// === Review Status (static JSON, zero API cost) ===
// Expert chips count by talkPhase (js/operator.js); the chip ids keep their
// old names so saved filters and ?f= links still land on a chip.
var EXPERT_PHASE_STATUS = { 'operator': 'in-progress', 'needs-review': 'ready-for-review', 'in-review': 'in-review', 'sent': 'approved' };

function computeStats(talks, statuses, find) {
  var total = { talks: 0, needs_review: 0, in_review: 0, approved: 0, pending: 0, mine: 0 };
  var filtered = { talks: 0, needs_review: 0, in_review: 0, approved: 0, pending: 0, mine: 0 };
  var authLogin = (ghWriteUser() || {}).login || null;
  talks.forEach(function(t) {
    var matchesSearch = find(t);
    var st = statuses[t.id] || null;
    var stages = getPipelineStages(t, st);
    var status = expertMode ? EXPERT_PHASE_STATUS[talkPhase(st, stages)] : getOverallStatus(stages, st);
    var isMine = !!(authLogin && ((st && st.reviewer === authLogin)
      || myWorkItemsFor(myWork, t.id, expertMode).length));
    // Completed talks stay out of the normal-mode mine set even with open
    // PRs/issues; expert mode keeps them.
    var mineVisible = isMine && (expertMode || status !== 'approved');
    total.talks++;
    if (status === 'ready-for-review') total.needs_review++;
    if (status === 'in-review') total.in_review++;
    if (status === 'approved') total.approved++;
    if (status === 'in-progress') total.pending++;
    if (mineVisible) total.mine++;
    if (matchesSearch) {
      filtered.talks++;
      if (status === 'ready-for-review') filtered.needs_review++;
      if (status === 'in-review') filtered.in_review++;
      if (status === 'approved') filtered.approved++;
      if (status === 'in-progress') filtered.pending++;
      if (mineVisible) filtered.mine++;
    }
  });
  return { total: total, filtered: filtered };
}

// What the deploy knows of each talk besides its card, for the search
// (js/talk_search.js): null until it comes.
var talkDetails = null;
var talkDetailsAsked = false;
var talkDetailsFailed = false;

function searchQuery() { return document.getElementById('search-input').value.trim(); }
function searchFinder() { return TalkSearch.finder(searchQuery(), manifest.talks, talkDetails || {}); }

// Called with the list on screen, which does not wait for the details, and with
// every search: those that did not come are asked for again.
function loadTalkDetails() {
  if (talkDetails || talkDetailsAsked || !APP_DEPLOY_COMMIT) return;
  talkDetailsAsked = true;
  deployedAnswer('talks.json').then(function(details) {
    talkDetailsAsked = false;
    talkDetails = details;
    talkDetailsFailed = !details;
    if (!searchQuery()) return;
    renderStats();
    renderIndex(document.getElementById('index-content'));
  });
}

// What the list has to say of the search, or null. Without the names it did not
// get, the few talks it finds would pass for all there are.
function searchNote(isFound) {
  if (isFound && !talkDetailsFailed) return null;
  var isWaiting = !!APP_DEPLOY_COMMIT && !talkDetails && !talkDetailsFailed;
  var note = document.createElement('p');
  note.className = 'search-note' + (isWaiting ? ' search-note--wait' : '');
  t(talkDetailsFailed ? 'search.no_names' : isWaiting ? 'index.loading' : 'search.none').paint(note);
  return note;
}

// A redraw puts new nodes in the place of the old, and whoever is on the
// keyboard would start from the first of them again. The focus goes to the same
// control drawn anew, and to none if that is gone: Enter must not press another.
function noteFocus(box) {
  var was = document.activeElement;
  if (!box.contains(was)) return function() {};
  var name = controlName(was);
  return function() {
    var again = Array.prototype.find.call(box.querySelectorAll('a, button'), function(el) { return controlName(el) === name; });
    if (again) again.focus({ preventScroll: true });
  };
}

// By its words, but for a filter: its count is among them.
function controlName(el) {
  var card = el.closest('[data-talk-id]');
  return (card ? card.dataset.talkId : '') + ' ' + (el.dataset.arg || el.textContent);
}

function renderStats() {
  var bar = document.getElementById('stats-bar');
  if (!manifest) { bar.style.display = 'none'; return; }
  var giveFocusBack = noteFocus(bar);
  var statuses = (reviewStatus && reviewStatus.talks) || {};
  var find = searchFinder();
  var s = computeStats(manifest.talks, statuses, find);
  var hasSearch = !!searchQuery();
  var cards;
  syncFilterToOperatorMode();
  if (operatorModeOn()) {
    cards = operatorStatCards(manifest.talks, statuses, find);
  } else if (expertMode) {
    cards = [
      { f: s.filtered.talks, t: s.total.talks, label: t('stat.all'), cls: 'info', filter: 'all' },
      { f: s.filtered.pending, t: s.total.pending, label: t('stat.pending'), cls: 'info', filter: 'pending' },
      { f: s.filtered.needs_review, t: s.total.needs_review, label: t('stat.needs_review'), cls: 'warn', filter: 'needs-review' },
      { f: s.filtered.in_review, t: s.total.in_review, label: t('stat.in_review'), cls: 'info', filter: 'in-review' },
      { f: s.filtered.approved, t: s.total.approved, label: t('stat.approved'), cls: 'good', filter: 'approved' },
    ];
  } else {
    // Normal mode: "All" = only needs-review + in-review
    var allF = s.filtered.needs_review + s.filtered.in_review;
    var allT = s.total.needs_review + s.total.in_review;
    cards = [
      { f: allF, t: allT, label: t('stat.all'), cls: 'info', filter: 'all' },
      { f: s.filtered.needs_review, t: s.total.needs_review, label: t('stat.needs_review'), cls: 'warn', filter: 'needs-review' },
      { f: s.filtered.in_review, t: s.total.in_review, label: t('stat.in_review'), cls: 'info', filter: 'in-review' },
    ];
  }
  // Reviewers with write access get a "mine" chip in both modes.
  if (ghWriteUser() && !operatorModeOn()) {
    cards.push({ f: s.filtered.mine, t: s.total.mine, label: t('stat.mine'), cls: 'good', filter: 'mine' });
  }
  bar.innerHTML = '';
  cards.forEach(function(c) {
    var active = activeFilter === c.filter ? ' active' : '';
    var num = hasSearch ? c.f + '<span style="font-size:12px;color:var(--fg5)">/' + c.t + '</span>' : '' + c.t;
    bar.innerHTML += '<button type="button" class="stat-card ' + c.cls + active + '" data-filter="' + c.filter + '"' +
      ' aria-pressed="' + (activeFilter === c.filter) + '" data-action="filterTalks" data-arg="' + esc(c.filter) + '">' +
      '<span class="num">' + num + '</span>' + c.label.html('span', { class: 'label' }) + '</button>';
  });
  bar.style.display = 'flex';
  giveFocusBack();
}

var REVIEW_STATUS_CACHE_KEY = 'sy_review_status__' + BRANCH;
function cachedReviewStatus() {
  try { return JSON.parse(localStorage.getItem(REVIEW_STATUS_CACHE_KEY)); } catch (e) { return null; }
}
// The file just read becomes the statuses — unless this browser already holds
// a later one (js/review_status_source.js newerStatus): the raw CDN may answer
// with a copy minutes old.
function adoptReviewStatus(fetched) {
  var kept = newerStatus(fetched, cachedReviewStatus());
  reviewStatus = kept;
  if (kept === fetched) {
    try { localStorage.setItem(REVIEW_STATUS_CACHE_KEY, JSON.stringify(fetched)); } catch (e) {}
  }
  return kept;
}
// The EN source check's index (js/source_check_view.js). A read that fails
// changes nothing — at first load every node stays pending — and is never
// reported: the check informs, it gates nothing. A read that succeeds is kept
// only if it is not older than the copy this browser already holds: the raw
// CDN can answer with one minutes old.
var SOURCE_CHECK_CACHE_KEY = 'sy_source_check__' + BRANCH;
function cachedSourceCheckIndex() {
  try { return JSON.parse(localStorage.getItem(SOURCE_CHECK_CACHE_KEY)); } catch (e) { return null; }
}
var loadSourceCheck = singleFlight(function() {
  return fetchSourceCheckIndex(sourceCheckUrl(RAW_ROOT)).then(function(fetched) {
    if (!fetched) return sourceCheckIndex;
    sourceCheckIndex = newerStatus(fetched, cachedSourceCheckIndex());
    if (sourceCheckIndex === fetched) {
      try { localStorage.setItem(SOURCE_CHECK_CACHE_KEY, JSON.stringify(fetched)); } catch (e) {}
    }
    return sourceCheckIndex;
  });
});

// The list shows the verdict in expert mode (a card's pipeline detail) and in
// operator mode (its mark): nobody else asks for it there.
function readShownSourceCheck() {
  return expertOn() && !isConfirmed(sourceCheckIndex) ? loadSourceCheck() : Promise.resolve();
}

// The run behind a pending check, going or fallen (js/source_check_view.js
// sourceCheckRun), so its mark opens that run. Asked for only while a talk is
// pending: one API request, none at all when every verdict is current. A
// failed read leaves the mark plain text, as the index's own read does.
var sourceCheckRunNow = null;
function anySourceCheckPending() {
  return !!manifest && manifest.talks.some(function(tk) {
    return sourceCheckState(sourceCheckRecord(sourceCheckIndex, tk.id), tk) === 'pending';
  });
}
function refreshSourceCheckRun() {
  return fetchSourceCheckRun(API, getAuthToken()).then(function(run) {
    if (JSON.stringify(run) === JSON.stringify(sourceCheckRunNow)) return;
    sourceCheckRunNow = run;
    if (manifest) {
      renderStats();
      renderIndex(document.getElementById('index-content'));
    }
    if (reviewState.mode === 'findings' && reviewState.findingsView && reviewState.findingsView.status === 'pending') {
      paintSourceFindings();
    }
  });
}
function loadSourceCheckRun() {
  return anySourceCheckPending() ? refreshSourceCheckRun() : Promise.resolve();
}

function loadReviewStatus() {
  // On any failure (offline / rate-limited refresh / HTTP error) fall back to the
  // current or last-persisted statuses instead of an empty set — empties zero the
  // whole index (filters + stat counts key off review status).
  function onFail(err) {
    console.warn('[SPA] review-status refresh failed, keeping cached statuses:', err);
    reviewStatus = reviewStatusFallback(reviewStatus, cachedReviewStatus());
    return reviewStatus;
  }
  return fetchReviewStatusFile({ stateUrl: stateStatusUrl(RAW_ROOT), fetchImpl: EarlyReads.fetch }).then(adoptReviewStatus).catch(onFail);
}

// Signed in, the statuses are overlaid with what the Issues API says right now
// (js/review_status_live.js): review-status.json trails a label change by the
// minutes its workflow and the raw CDN take. The file stays the base — it is
// all an anonymous visitor has, and what remains when this fails.
//
// Never rejects. Resolves { ok, changed }: ok = GitHub answered, changed = the
// statuses on screen are no longer the ones this call started from. Callers
// that overlap share one request (singleFlight) and so one answer.
var REVIEW_CLAIM_HOLD_MS = 10 * 60 * 1000;
var reviewClaims = {};            // talkId → { entry, since }, see holdClaims
var liveStatusBlockedUntil = 0;   // epoch ms; a rate limit says when to ask again
var refreshLiveReviewStatus = singleFlight(function() {
  var token = getAuthToken();
  if (!token || !manifest || !reviewStatus || Date.now() < liveStatusBlockedUntil) {
    return Promise.resolve({ ok: false, changed: false });
  }
  var requestStartedMs = Date.now();
  return fetchLiveIssues({ api: API, token: token, branch: BRANCH, storage: localStorage })
    .then(function(issues) {
      var before = JSON.stringify(reviewStatus.talks || {});
      var ids = manifest.talks.map(function(tk) { return tk.id; });
      var live = overlayReviewStatus(reviewStatus, issues, ids);
      var held = holdClaims(live.talks, reviewClaims, Date.now(), REVIEW_CLAIM_HOLD_MS, requestStartedMs);
      live.talks = held.talks;
      reviewClaims = held.claims;
      reviewStatus = live;
      return { ok: true, changed: JSON.stringify(live.talks) !== before };
    })
    .catch(function(err) {
      if (err && err.status === 401 && getAuthToken() === token) {
        // Revoked/invalid token — the same exit loadManifest takes.
        clearAuth();
        updateAuthUI();
        showToast(t('auth.expired'));
      }
      // Primary limit only; a secondary one (403 + Retry-After) is simply retried on the next trigger.
      var info = rateLimitInfo(err && err.status, err && err.headerGet);
      if (info.rateLimited) liveStatusBlockedUntil = info.rlReset ? info.rlReset * 1000 : Date.now() + 60 * 1000;
      console.warn('[SPA] live review status unavailable, keeping review-status.json:', err);
      return { ok: false, changed: false };
    });
});

// True only while SPA.refreshManifest paints the answer it has just awaited:
// showIndex asking again there would be the same question twice in a row.
var liveStatusJustRefreshed = false;
function repaintIndexOnLiveStatus() {
  if (liveStatusJustRefreshed) return Promise.resolve();
  return refreshLiveReviewStatus().then(function(res) {
    if (!res.changed) return;
    renderStats();
    renderIndex(document.getElementById('index-content'));
  }).catch(function(err) {
    // Nobody awaits this on the showIndex paths: unlogged, a render that
    // throws would surface only as an unhandled rejection.
    console.error('[SPA] live status repaint failed:', err);
  });
}

// === INDEX VIEW ===
// Reflect / restore the index search + filter in URL query params (?q=, ?f=);
// branch and any other params are preserved.
function applyIndexUrlState() {
  var searchEl = document.getElementById('search-input');
  var urlQuery = readIndexQuery(location.search);
  // Don't clobber a value the user has already typed; URL only seeds an empty box.
  if (searchEl && urlQuery && !searchEl.value) searchEl.value = urlQuery;
  var urlFilter = readIndexFilter(location.search);
  if (urlFilter) activeFilter = urlFilter;
}

function syncIndexUrl() {
  var searchEl = document.getElementById('search-input');
  var qs = buildIndexSearch(location.search, {
    query: searchEl ? (searchEl.value || '') : '',
    filter: activeFilter,
    defaultFilter: operatorModeOn() ? 'op-all' : loadSavedFilter(expertMode),
  });
  // replaceState only — never touch the hash (the index has none; a fresh hash
  // would re-trigger the router). Keep any existing hash just in case.
  history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash);
}

// When loadManifest served a stale cache (rate-limit / offline), tell the user
// once — quietly, since the index still renders from cache. Re-arms when the
// manifest goes fresh again so a later outage re-notifies.
var _staleToastShown = false;
function maybeStaleToast() {
  if (!manifest || !manifest._stale) { _staleToastShown = false; return; }
  if (_staleToastShown || typeof showToast !== 'function') return;
  _staleToastShown = true;
  var msg = t('error.stale_cache');
  if (manifest._staleReason === 'rate_limit') {
    var min = minutesUntilReset(manifest._rlReset, Date.now());
    if (min) msg = t('error.rate_limit', { min: min });
  }
  showToast(msg);
}

// ----- The index's boot state (.app-loader) -----
// DOM only: the timing policy (a warm cache never sees the mark, a mark that
// appeared is not blinked away) is js/boot_loader.js.

// Must match the .app-loader fade in css/components.css.
var LOADER_FADE_MS = 240;

function paintIndexLoader() {
  var el = document.getElementById('index-status');
  el.classList.remove('status-error', 'app-loader--out');
  t('index.loading').paint(document.getElementById('index-status-text'));
  el.hidden = false;
}

// Fade the mark out (if it ever appeared), then hand over to `done`. The
// content is rendered inside that callback rather than before it: the loader
// claims most of the screen, so a list drawn while the mark is still fading
// would peek out underneath it and then jump up when it goes.
function dismissIndexLoader(done) {
  var el = document.getElementById('index-status');
  if (el.hidden) { done(); return; }   // never painted — nothing to fade
  el.classList.add('app-loader--out');
  setTimeout(function() {
    el.hidden = true;
    // A load that succeeded before the mark was due still has to clear the
    // error left on screen by the one before it.
    el.classList.remove('app-loader--out', 'status-error');
    done();
  }, LOADER_FADE_MS);
}

// The index's failure state reuses the loader's frame: same element, mark
// dropped by CSS, message in the caption.
function showIndexLoadError(msg) {
  var el = document.getElementById('index-status');
  paintText(document.getElementById('index-status-text'), msg);
  el.classList.add('status-error');
  el.classList.remove('app-loader--out');
  el.hidden = false;
}

// What comes next takes a while, and an error still there meanwhile reads as a
// button that did nothing.
SPA.retryIndex = function() {
  document.getElementById('index-status').hidden = true;
  route();
};

// One-shot entrance for freshly rendered content, so it arrives with the
// loader's fade instead of snapping in. The class is taken off again once it
// has played: `both` fill would otherwise leave a transform sitting on the
// element for the rest of the session, and a transformed ancestor is a
// containing block for anything fixed inside it.
function playContentEnter() {
  ['index-toolbar', 'index-content'].forEach(function(id) {
    var el = document.getElementById(id);
    el.classList.remove('sy-enter');
    void el.offsetWidth;   // restart the animation on a repeat load
    el.classList.add('sy-enter');
    el.addEventListener('animationend', function done() {
      el.classList.remove('sy-enter');
      el.removeEventListener('animationend', done);
    });
  });
}

function showIndex() {
  document.getElementById('view-index').classList.add('active');
  i18n.setTitle(t('page.title_index'));
  applyIndexUrlState();
  var statusEl = document.getElementById('index-status');
  var contentEl = document.getElementById('index-content');

  manifest = manifest || unconfirmed(keptManifest());
  reviewStatus = reviewStatus || unconfirmed(cachedReviewStatus());
  sourceCheckIndex = sourceCheckIndex || unconfirmed(cachedSourceCheckIndex());
  if (manifest && reviewStatus) {
    updateLastModifiedUI();
    renderStats();
    renderIndex(contentEl);
    statusEl.hidden = true;
    followIndex();
    return;
  }

  // `outcome` is null on success, { msg } on failure: it travels through the
  // loader because the screen may not be free to change the moment the data
  // lands — see boot_loader.js.
  var loader = createBootLoader({
    now: function() { return Date.now(); },
    schedule: function(cb, ms) { var id = setTimeout(cb, ms); return function() { clearTimeout(id); }; },
    show: paintIndexLoader,
    settle: function(outcome) {
      if (outcome) { showIndexLoadError(outcome.msg); return; }
      dismissIndexLoader(function() {
        renderStats();
        renderIndex(contentEl);
        // Render and reveal in one turn, so the browser paints them together
        // and there is no blank frame between the mark and the list.
        playContentEnter();
        followIndex();
      });
    }
  });
  loader.start();

  readIndex(anyManifest()).then(function() { loader.finish(null); })
    .catch(function(err) { loader.finish({ msg: listLoadError(err) }); });
}

// Once the list is drawn: what it does not wait for.
function followIndex() {
  loadTalkDetails();
  if (indexIsConfirmed()) enrichIndex();
  else confirmIndex().then(function() { if (listIsOpen()) enrichIndex(); });
}

// What the list is drawn from. Who is an operator matters only to someone
// signed in, and decides whether the source check shows.
function readIndex(list) {
  var roles = getAuthUser() ? loadOperatorRoles() : Promise.resolve();
  return Promise.all([
    list,
    isConfirmed(reviewStatus) ? reviewStatus : loadReviewStatus(),
    readShownSourceCheck(),
    roles.then(readShownSourceCheck),
  ]).then(function() { if (expertOn()) loadSourceCheckRun(); });
}

function listIsOpen() { return document.getElementById('view-index').classList.contains('active'); }

function indexIsConfirmed() {
  return isConfirmed(manifest) && isConfirmed(reviewStatus) && (!expertOn() || isConfirmed(sourceCheckIndex));
}

// Reads it behind the list on screen, which is drawn again only where that
// changes something: the visitor may be reading it.
function confirmIndex() {
  return readIndex(ensureManifest()).then(function() {
    if (!listIsOpen() || sameData(indexDrawnFrom, indexData())) return;
    renderStats();
    renderIndex(document.getElementById('index-content'));
  }, function(err) {
    if (listIsOpen()) showToast(listLoadError(err));
  });
}

// For expert or operator mode turned on over a list drawn without the check.
function confirmShownSourceCheck() {
  if (listIsOpen() && !indexIsConfirmed()) confirmIndex();
}

// Only once the statuses' file is read: read later, it would replace the live
// ones laid over it here.
function enrichIndex() {
  maybeStaleToast();
  loadMyWork();
  repaintIndexOnLiveStatus();
}

// With no cache to fall back on, a rate limit is phrased helpfully instead of
// as a raw "API 403".
function listLoadError(err) {
  if (err && err.rateLimited) {
    var min = minutesUntilReset(err.rlReset, Date.now());
    return min ? t('error.rate_limit_nocache', { min: min }) : t('index.load_error', { err: 'rate limit' });
  }
  return t('index.load_error', { err: (err && err.message) || String(err) });
}

var expertMode = readPref(localStorage, 'expert');
// Operator mode is above expert mode and includes everything it shows.
function expertOn() { return expertMode || operatorModeOn(); }
var experiments = readPref(localStorage, 'experiments');
function experimentsOn() { return experiments && expertOn(); }
function filterKey(isExpert) { return isExpert ? 'sy_filter_expert' : 'sy_filter_normal'; }
// The filter key of whichever chip set is on screen.
function activeFilterKey() { return operatorModeOn() ? 'sy_filter_operator' : filterKey(expertMode); }
function loadSavedFilter(isExpert) {
  var saved = localStorage.getItem(filterKey(isExpert));
  return saved || (isExpert ? 'pending' : 'needs-review');
}
var activeFilter = loadSavedFilter(expertMode);
var expandedTalkId = null;

// Of the list on screen: an answer that says the same is not drawn again.
var indexDrawnFrom = null;
function indexData() {
  return {
    talks: manifest.talks,
    statuses: reviewStatus && reviewStatus.talks,
    checks: expertOn() && sourceCheckIndex && sourceCheckIndex.talks,
  };
}

function renderIndex(el) {
  var giveFocusBack = noteFocus(el);
  indexDrawnFrom = indexData();
  el.innerHTML = '';
  document.getElementById('index-toolbar').style.display = 'block';
  var statuses = (reviewStatus && reviewStatus.talks) || {};
  var find = searchFinder();
  var authLogin = (ghWriteUser() || {}).login || null;
  syncFilterToOperatorMode();
  var opMode = operatorModeOn();

  // Mine filter renders as two groups: assigned first, then a labelled
  // separator + "work I started" (my PRs/issues, not assigned) — both modes.
  var mineGroups = activeFilter === 'mine'
    ? { assigned: document.createDocumentFragment(), started: document.createDocumentFragment() }
    : null;

  manifest.talks.forEach(function(tk) {
    var st = statuses[tk.id] || null;
    var stages = getPipelineStages(tk, st, sourceCheckOf(sourceCheckRecord(sourceCheckIndex, tk.id), tk, sourceCheckRunNow));
    var status = getOverallStatus(stages, st);
    var isAssigned = !!(authLogin && st && st.reviewer === authLogin);
    var workItems = authLogin ? myWorkItemsFor(myWork, tk.id, expertOn()) : [];
    var isMine = isAssigned || workItems.length > 0;

    var opStep = operatorStep(st, stages);
    var phase = talkPhase(st, stages);
    var reviewStatusOf = status;  // the translator's own state, for review-only controls
    if (expertMode && !opMode) status = EXPERT_PHASE_STATUS[phase];
    if (opMode) {
      if (!matchesOperatorFilter(opStep, activeFilter, stages.sourceCheck)) return;
    } else if (activeFilter === 'all' && !expertMode) {
      // Normal "all" = only needs-review + in-review
      if (status !== 'ready-for-review' && status !== 'in-review') return;
    } else if (activeFilter !== 'all') {
      if (activeFilter === 'needs-review' && status !== 'ready-for-review') return;
      if (activeFilter === 'in-review' && status !== 'in-review') return;
      if (activeFilter === 'pending' && status !== 'in-progress') return;
      if (activeFilter === 'approved' && status !== 'approved') return;
      if (activeFilter === 'mine') {
        if (!isMine) return;
        // Completed talks stay out of the normal-mode mine list even with open
        // PRs/issues; expert mode shows them.
        if (!expertMode && status === 'approved') return;
      }
    }

    var foundBy = find(tk);
    if (!foundBy) return;

    // Build card: every manifest value is escaped (esc(), safeHref() for URLs).
    var div = document.createElement('div');
    div.className = 'talk-item' + (isMine ? ' talk-item--mine' : '');
    var dateStr = tk.date || tk.id.substring(0, 10);
    // Which action links to show. View (preview) needs subtitles on a playable
    // video; Review needs any transcript or subtitles; "Take" needs EN+UK
    // transcripts. See js/talk_actions.js.
    var actions = talkActionVisibility(tk);
    var videoLinks = '';
    if (actions.preview) {
      // Prefer the last-viewed video for this talk; fall back to the first
      // valid one. Both must have an SRT and a playable source to be linkable.
      var validVideos = (tk.videos || []).filter(function(v) { return v.hasSrt && isPlayableSource(v.source); });
      var lastSlug = localStorage.getItem('sy_last_video_' + tk.id);
      var targetVideo = (lastSlug && validVideos.find(function(v) { return v.slug === lastSlug; }))
        || validVideos[0];
      videoLinks = t('link.preview').html('a', { href: '#/preview/' + tk.id + '/' + targetVideo.slug, class: 'preview-link' });
    }
    var reviewLink = '';
    if (actions.review) {
      reviewLink = '<a href="' + safeHref('#/review/' + tk.id) + '" class="review-link">&#x270E; ' + t('link.review').html() + '</a>';
    }
    // "Take for review" — signed-in reviewers claim an unassigned talk right
    // from the card (id is bound via addEventListener below, not inline HTML).
    var takeBtn = '';
    if (authLogin && actions.take && reviewStatusOf !== 'approved' && !(st && st.reviewer)) {
      // Busy comes from state, not from the node: a repaint mid-claim builds a new button.
      takeBtn = t('btn.take_review').html('button', { class: 'btn btn--sm btn--ghost take-review-btn', disabled: !!claimsInFlight[tk.id] });
    }
    // Expert mode: badge every card that has my PRs/issues (any filter),
    // right-aligned in the actions row. Links go to GitHub.
    var workBadges = '';
    if (expertOn() && workItems.length) {
      workBadges = '<span class="work-badges">' + workItems.map(function(w) {
        return '<a class="work-badge work-badge--' + w.state + '" target="_blank" rel="noopener" href="'
          + safeHref(w.url) + '">' + (w.kind === 'pr' ? 'PR ' : '') + '#' + w.number + '</a>';
      }).join('') + '</span>';
    }
    // Assemble card. amruta_url is attacker-influenceable (meta.yaml from a
    // PR / the amruta-scraping bookmarklet) so route it through safeHref;
    // dateStr is escaped too. The expert button's talk-id copy is bound via
    // addEventListener below (no raw tk.id in an inline onclick string).
    var amrutaHref = safeHref(tk.amrutaUrl);
    var dateHtml = amrutaHref
      ? '<a href="' + amrutaHref + '" target="_blank" rel="noopener"' + t('link.amruta').attr('title') + ' style="color:var(--fg5);text-decoration:none;">' + esc(dateStr) + ' &#x2197;</a>'
      : esc(dateStr);
    // A text-only talk has no video: say so up front, before anyone looks for a player.
    if (stages.textOnly) {
      dateHtml += ' <span class="talk-kind"' + t('talk.kind_text_title').attr('title') + '>' + t('talk.kind_text').html() + '</span>';
    }
    if (opMode && stages.sourceCheck) {
      dateHtml += ' ' + renderSourceCheckMark(tk.id, stages.sourceCheck, stages.sourceCheckNoSrt, t, esc, safeHref,
        stages.sourceCheckHasRecord, stages.sourceCheckRun);
    }
    // Signed in with write access, the button starts the run itself; otherwise
    // it can only hand the talk id over to GitHub's own "Run workflow" form.
    var expertHtml = authLogin
      ? ' <button type="button" class="expert-only expert-btn pipe-run-btn" style="display:none;"' + t('expert.run_pipeline').attr('title') + '>&#x25B6; pipeline</button>'
        + '<span class="pipe-run-slot" data-pipe-talk="' + esc(tk.id) + '">' + pipelineRunChip(tk.id) + '</span>'
      : ' <a href="' + safeHref('https://github.com/' + REPO + '/actions/workflows/subtitle-pipeline.yml') + '" target="_blank" rel="noopener" class="expert-only expert-btn" style="display:none;"' + t('expert.copy_and_run').attr('title') + '>&#x25B6; pipeline</a>';
    // A talk the operator holds shows which step it is at, in expert view too.
    var statusBadge = opStep && (opMode || (expertMode && (phase === 'operator' || phase === 'sent')))
      ? renderOperatorBadge(opStep, st) : renderStatusBadge(reviewStatusOf, st, t, esc, safeHref, REPO);
    if (opMode) takeBtn = '';
    div.dataset.talkId = tk.id;
    div.innerHTML = '<div class="talk-date"><span>' + dateHtml + expertHtml + '</span>' + statusBadge + '</div>'
      + '<div class="talk-title">' + esc(tk.title || tk.id) + '</div>'
      + (foundBy.length ? '<div class="talk-found">' + esc(foundBy.join(' · ')) + '</div>' : '')
      + ((videoLinks || reviewLink || takeBtn || workBadges) ? '<div class="talk-actions">' + videoLinks + reviewLink + takeBtn + workBadges + '</div>' : '');
    if (opMode) appendOperatorActions(div, tk, st, opStep, stages);

    var takeEl = div.querySelector('.take-review-btn');
    if (takeEl) takeEl.addEventListener('click', function(e) {
      e.stopPropagation();
      // takeForReview owns the button's busy state — see claimsInFlight.
      SPA.takeForReview(tk.id);
    });

    // Copy the talk id on expert-button click (id comes from the closure, never
    // injected into HTML). stopPropagation keeps the card from expanding; the
    // anchor's default action still opens the pipeline workflow in a new tab.
    var expBtn = div.querySelector('.expert-btn');
    if (expBtn && expBtn.classList.contains('pipe-run-btn')) markPipelineStart(expBtn, tk.id, 'expert');
    if (expBtn) expBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      if (expBtn.classList.contains('pipe-run-btn')) { openPipelineDialog(tk.id, stages, 'expert'); return; }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(tk.id);
    });

    // Expert mode: click card to expand inline DAG detail (one at a time)
    if (expertOn()) {
      div.style.cursor = 'pointer';
      var detailDiv = document.createElement('div');
      detailDiv.className = 'pipe-detail';
      detailDiv.style.display = 'none';
      detailDiv.style.marginTop = '10px';
      div.appendChild(detailDiv);
      div.dataset.talkId = tk.id;
      (function(tkRef, stagesRef, stRef, dd) {
        div.addEventListener('click', function(e) {
          if (e.target.closest('a')) return;
          var wasOpen = dd.style.display !== 'none';
          el.querySelectorAll('.talk-item').forEach(function(c) {
            c.classList.remove('selected');
            var d = c.querySelector('.pipe-detail');
            if (d) d.style.display = 'none';
          });
          if (!wasOpen) {
            div.classList.add('selected');
            dd.innerHTML = renderPipelineDAG(tkRef, stagesRef, stRef, t, esc, safeHref, REPO);
            dd.style.display = 'block';
            expandedTalkId = tkRef.id;
          } else {
            expandedTalkId = null;
          }
        });
      })(tk, stages, st, detailDiv);
    }

    if (mineGroups) (isAssigned ? mineGroups.assigned : mineGroups.started).appendChild(div);
    else el.appendChild(div);
  });
  if (mineGroups) {
    el.appendChild(mineGroups.assigned);
    if (mineGroups.started.childNodes.length) {
      var sep = document.createElement('div');
      sep.className = 'talk-sep';
      t('mine.sep_started').paint(sep);
      el.appendChild(sep);
    }
    el.appendChild(mineGroups.started);
  }
  var note = searchQuery() && searchNote(el.childNodes.length > 0);
  if (note) el.prepend(note);
  if (typeof applyExpertMode === 'function') applyExpertMode();
  if (expertOn() && authLogin) refreshPipelineRuns();
  if (expandedTalkId && expertOn()) {
    var card = el.querySelector('[data-talk-id="' + expandedTalkId + '"]');
    if (card) card.click();
  }
  giveFocusBack();
}

SPA.filterTalks = function(filter) {
  var allFilter = operatorModeOn() ? 'op-all' : 'all';
  activeFilter = (activeFilter === filter && filter !== allFilter) ? allFilter : filter;
  localStorage.setItem(activeFilterKey(), activeFilter);
  document.querySelectorAll('.stat-card').forEach(function(c) {
    c.classList.toggle('active', c.dataset.filter === activeFilter);
    c.setAttribute('aria-pressed', String(c.dataset.filter === activeFilter));
  });
  renderIndex(document.getElementById('index-content'));
  syncIndexUrl();
};

document.addEventListener('DOMContentLoaded', function() {
  handleAuthCallback();
  updateAuthUI();
  // Restored sessions: verify write access (on a callback boot the token is
  // not saved yet — handleAuthCallback probes after the exchange instead).
  checkWriteAccess();
  hydrateViewerId();
  loadOperatorRoles();
  setInterval(function() { if (hasNoWrite()) checkWriteAccess(); }, WRITE_RECHECK_MS);
  var searchEl = document.getElementById('search-input');
  if (searchEl) {
    var debounce;
    searchEl.addEventListener('input', function() {
      clearTimeout(debounce);
      debounce = setTimeout(function() {
        renderStats();
        renderIndex(document.getElementById('index-content'));
        syncIndexUrl();
        loadTalkDetails();
      }, 200);
    });
  }
  // A view header sticks under #freshness-bar, and the sync player and the
  // preview's player under the view header: both heights move (the bar wraps
  // on a phone, a header's buttons come and go), so they are measured live.
  createStickyOffsets({ document: document, window: window }).start();
});

// === PIPELINE RUNS (expert mode, signed in with write access) ===
// The newest subtitle-pipeline run per talk, as GitHub lists them. Shown on the
// card, and the guard against starting a second run for a talk while one is on.
var pipelineRuns = {};
var pipelineRunsTimer = null;
var pipelineRunsLoading = false;
var pipelineRunsFetchedAt = 0;
// Runs this tab started that GitHub does not list yet (withDispatchedRuns).
var pipelineDispatched = {};
// A full pipeline run takes 10-40 minutes; a slower poll than a burn's is plenty.
// window.__SY_PIPELINE_POLL_MS shortens it for the e2e suite only.
var PIPELINE_POLL_MS = 15000;
// Index re-renders (every search keystroke, every filter click) reuse a list
// this fresh instead of asking GitHub again.
var PIPELINE_RUNS_FRESH_MS = 10000;
var pipelineWorkflowCache = {};

function pipelinePollMs() {
  return window.__SY_PIPELINE_POLL_MS || PIPELINE_POLL_MS;
}

function pipelineRunChip(talkId) {
  if (!expertOn()) return '';
  return runChipHtml(pipelineRuns[talkId] || null, function(state) {
    return t('pipeline.state.' + state);
  }, safeHref);
}

function paintPipelineRuns() {
  document.querySelectorAll('.pipe-run-slot').forEach(function(slot) {
    slot.innerHTML = pipelineRunChip(slot.dataset.pipeTalk);
  });
}

function schedulePipelinePoll() {
  clearTimeout(pipelineRunsTimer);
  var active = Object.keys(pipelineRuns).some(function(id) { return isRunActive(pipelineRuns[id]); });
  if (active) {
    pipelineRunsTimer = setTimeout(function() { refreshPipelineRuns(true); }, pipelinePollMs());
  }
}

// fetchImpl: a start passes one that skips the HTTP cache; the cards' poll only
// paints, and a list up to a minute old (GitHub's max-age) is lag it outgrows.
function fetchPipelineRuns(fetchImpl) {
  return listWorkflowRuns(API, getAuthToken(), PIPELINE_WORKFLOW, fetchImpl).then(function(runs) {
    var merged = withDispatchedRuns(latestRunsByTalk(runs), pipelineDispatched, Date.now());
    pipelineRuns = merged.runs;
    pipelineDispatched = merged.dispatched;
    pipelineRunsFetchedAt = Date.now();
    return pipelineRuns;
  });
}

function refreshPipelineRuns(force) {
  if (pipelineRunsLoading || !ghWriteUser() || !expertOn()) return;
  // A hidden tab spends no requests; visibilitychange resumes it.
  if (document.visibilityState === 'hidden') return;
  if (!force && Date.now() - pipelineRunsFetchedAt < PIPELINE_RUNS_FRESH_MS) return;
  pipelineRunsLoading = true;
  // A failed list (network blip, 502, rate limit) keeps the last known runs and
  // tries again on the next tick, so an active run's chip never freezes.
  fetchPipelineRuns().catch(function() {}).then(function() {
    pipelineRunsLoading = false;
    paintPipelineRuns();
    schedulePipelinePoll();
  });
}

document.addEventListener('visibilitychange', function() {
  if (document.visibilityState === 'visible' && document.querySelector('.pipe-run-slot')) refreshPipelineRuns(true);
});

// again: read past the page's copy (an auto-start is checked against the
// workflow as it is when it fires, not as it was when the page loaded).
function loadPipelineInputs(ref, fetchImpl, again) {
  if (pipelineWorkflowCache[ref] && !again) return Promise.resolve(pipelineWorkflowCache[ref]);
  return getWorkflowFile(API, getAuthToken(), PIPELINE_WORKFLOW, ref, fetchImpl).then(function(text) {
    var inputs = dispatchInputsFromDoc(jsyaml.load(text));
    pipelineWorkflowCache[ref] = inputs;
    return inputs;
  });
}

function pipelineError(err) {
  showToast(err && err.status === 403 ? t('burn.no_actions_permission')
    : t('fmt.detail', { msg: t('pipeline.failed'), detail: (err && err.message) || String(err) }), 5000);
}

var startPipeline = createPipelineStarter({
  now: function() { return Date.now(); },
  readRuns: fetchPipelineRuns,
  readInputs: function(f, opts) { return loadPipelineInputs(pipelineRef(window), f, !!opts.preset); },
  ask: function(talkId, inputs, stages, opts) {
    // An auto-start was chosen ahead: no dialog, only the check against the inputs just read.
    if (opts.preset) return autoStartPayload(inputs, opts.preset, talkId);
    var pressed = pressedPipelineStart(talkId, opts.kind);
    return pipelineDialogValues(talkId, inputs, stages, 'pipeline.run_title', t('pipeline.run')).then(function(values) {
      giveStartFocusBack(talkId, opts.kind, pressed);
      return values && buildPipelineInputs(inputs, values);
    });
  },
  dispatch: function(payload, f) {
    return dispatchWorkflow(API, getAuthToken(), PIPELINE_WORKFLOW, pipelineRef(window), payload, f);
  },
  refused: function() {
    paintPipelineRuns();
    showToast(t('pipeline.already_running'), 4000);
  },
  sent: function(talkId, sent) {
    pipelineDispatched[talkId] = sent;
    pipelineRuns[talkId] = sent.run;
    paintPipelineRuns();
    showToast(t('pipeline.started'), 3000);
    schedulePipelinePoll();
  },
  failed: pipelineError,
  busy: paintPipelineStarts,
});

// The talk card's dialog, drawn from the workflow's inputs: what it was left
// set to, or null when dismissed. titleKey names a message that holds {talk}.
function pipelineDialogValues(talkId, inputs, stages, titleKey, confirmLabel) {
  return SPA.confirm({
    title: t(titleKey, { talk: talkId }),
    body: pipelineFormHtml(inputs, initialValues(inputs, talkId, stages), esc),
    confirmLabel: confirmLabel
  }).then(function(ok) {
    if (!ok) return null;
    // The dialog removes itself a moment after resolving; read it first.
    var form = document.querySelector('.sy-modal .pipe-form');
    return readPipelineForm(inputs, talkId, function(name) {
      return form && form.querySelector('[data-pipe-input="' + name + '"]');
    });
  });
}

// The busy pattern (.btn--busy), not `disabled`: disabling the button the user
// pressed with Enter throws focus to <body>. The starter's lock is what refuses
// a second click.
function setPipelineStartBusy(button, on) {
  button.classList.toggle('btn--busy', on);
  if (on) {
    button.setAttribute('aria-disabled', 'true');
    button.setAttribute('aria-busy', 'true');
  } else {
    button.removeAttribute('aria-disabled');
    button.removeAttribute('aria-busy');
  }
}

// Every start button of the talk, on whichever page: a start begun on the
// progress page can end over the index, and the other way round.
function paintPipelineStarts(talkId, on) {
  pipelineStartButtons(talkId).forEach(function(button) { setPipelineStartBusy(button, on); });
}

// kind: which of the talk's start buttons (progress, op, expert); none, all.
function pipelineStartButtons(talkId, kind) {
  return Array.prototype.filter.call(document.querySelectorAll('[data-pipe-start]'), function(button) {
    return button.dataset.pipeStart === talkId && (!kind || button.dataset.pipeKind === kind);
  });
}

// The start button that had the focus as its dialog opened: the one the dialog
// hands it back to.
function pressedPipelineStart(talkId, kind) {
  var active = document.activeElement;
  return pipelineStartButtons(talkId, kind).indexOf(active) !== -1 ? active : null;
}

// The dialog gives the focus back to what had it, unless a redraw replaced
// that node under it (the progress view's poll, the index's re-render): the
// focus would then be left on <body>. Only that case, which the start itself
// caused, is put right, onto the same button drawn anew; and not while another
// dialog is open over the page, which keeps its own focus.
function giveStartFocusBack(talkId, kind, pressed) {
  if (!pressed || pressed.isConnected) return;
  if (document.querySelectorAll('.sy-modal-backdrop').length > 1) return;
  var again = pipelineStartButtons(talkId, kind)[0];
  if (again) again.focus({ preventScroll: true });
}

// A card's start buttons are found by talk, not kept: the index re-renders its
// cards (a search keystroke, a status repaint) while a start is asking GitHub,
// and a button drawn then is busy from the start.
function markPipelineStart(button, talkId, kind) {
  button.dataset.pipeStart = talkId;
  button.dataset.pipeKind = kind;
  setPipelineStartBusy(button, startPipeline.inFlight(talkId));
}

// A talk card's start: its stages are the card's, and it is not wanted once
// the page has moved to another view while GitHub was answering.
function openPipelineDialog(talkId, stages, kind) {
  var from = location.hash;
  return startPipeline(talkId, {
    kind: kind,
    stages: function() { return stages; },
    wanted: function() { return location.hash === from; },
  });
}

// === PREVIEW VIEW ===
var previewState = {};
// Bumped whenever the subtitle face lands, which may be after a cue was already
// laid out in the fallback: the next look draws the cue anew when this moves,
// and the talk's line count is keyed on it. By no other face: half a dozen land
// while a page opens, and a phone takes tens of milliseconds to count a talk.
// Each face's own `loaded` promise, not the set's: WebKit never fires
// `loadingdone`, and calls a face still loading `error`, which `check()` takes
// for done. And per face, as the set's "all done" waits on every font the page
// is loading, and the subtitle face can be drawn long before a slow one answers.
// `loading` brings in faces added after this ran.
var subtitleFaceLanded = 0;
var _fontsWatched = new WeakSet();
function watchFontFaces() {
  document.fonts.forEach(function(face) {
    if (_fontsWatched.has(face)) return;
    _fontsWatched.add(face);
    face.loaded.then(function() {
      if (!drawsSubtitles(face)) return;
      subtitleFaceLanded++;
      wakeOverlay();
      // The size line was counted in the fallback face; a held drag would
      // otherwise keep it there until the next move.
      if (fsSizing()) layoutFsTalkBand();
      layoutEmbeddedBlockIfStale();
    }, function() {});
  });
}
function subtitleFamilies() {
  return getComputedStyle(document.getElementById('subtitle-overlay')).fontFamily;
}
function drawsSubtitles(face) {
  // Engines differ on whether a family keeps the quotes it is written with.
  return subtitleFamilies().indexOf(face.family.replace(/["']/g, '')) !== -1;
}
if (document.fonts) {
  watchFontFaces();
  document.fonts.addEventListener('loading', watchFontFaces);
}

// A preview standing still is looked at only now and then (js/overlay_pace.js):
// this has what changed drawn with the next frame.
function wakeOverlay() {
  var isShown = document.getElementById('view-preview').classList.contains('active');
  if (isShown && previewState && previewState.pace) previewState.pace.wake();
}
// A visitor's hand may move, resize or reword the subtitle in any of a dozen
// ways; that there was one is all the pace has to know. A pointer passing over
// moves nothing.
['click', 'keydown', 'input', 'resize'].forEach(function(ev) { window.addEventListener(ev, wakeOverlay); });
window.addEventListener('pointermove', function(e) { if (e.buttons) wakeOverlay(); });

// === WATCH PAGE (js/yt_watch.js) ===
// Any YouTube video in the preview's player, with the YouTube caption track
// the bookmarklet handed over. The hand-over rides in the fragment once, and
// is kept, so the address bar and history hold only #/watch/<id>.
// The query stays: off GitHub Pages it names the repo the app reads.
function watchPageBase() {
  return location.origin + location.pathname + location.search;
}

function youtubeWatchUrl(id) {
  return 'https://www.youtube.com/watch?v=' + id;
}

// state: '' | 'none' (no track kept for this video) | 'track'.
function setWatchNote(state, id, data) {
  var note = document.getElementById('watch-note');
  if (!note) return;
  note.dataset.state = state;
  note.textContent = '';
  if (state === 'none' || state === 'track') {
    var lead = state === 'none' ? t('watch.none') : t('watch.track', { label: YtWatch.trackLabel(data) });
    note.appendChild(lead.paint(document.createElement('span')));
    note.appendChild(document.createTextNode(' '));
    var a = document.createElement('a');
    a.id = 'watch-youtube';
    a.href = youtubeWatchUrl(id);
    a.target = '_blank';
    a.rel = 'noopener';
    t(state === 'none' ? 'watch.open_youtube' : 'watch.change_youtube').paint(a);
    note.appendChild(a);
  }
  if (state === 'track' && data && data.refusedTlang) {
    var refused = document.createElement('span');
    refused.id = 'watch-refused';
    refused.className = 'watch-intro__refused';
    t('watch.refused', { lang: data.refusedTlang.toUpperCase() }).paint(refused);
    note.appendChild(refused);
  }
}

function showWatch(hash) {
  var view = document.getElementById('view-preview');
  var parsed = YtWatch.parseWatchHash('#' + hash);
  var id = parsed.id;
  if (id && parsed.data) {
    YtWatch.saveWatchSubs(localStorage, id, parsed.data, Date.now());
    history.replaceState(null, '', location.pathname + location.search + '#/watch/' + id);
  }
  // i18n-plain: the bookmark carries its messages to YouTube's page, where it runs without this app.
  function carried(key) { return t(key).plainText(); }
  document.getElementById('watch-bookmarklet').href = YtWatch.bookmarkletHref(watchPageBase(), {
    noPlayer: carried('watch.bm_no_player'),
    noTracks: carried('watch.bm_no_tracks'),
    failed: carried('watch.bm_failed'),
    blocked: carried('watch.bm_blocked'),
  });
  if (!id) {
    view.dataset.watch = 'empty';
    // showPreview puts a talk's video pick away, and this branch never
    // reaches it: without this the title stays marked for the pick.
    setHeaderPick(document.getElementById('preview-video-select'), false);
    t('watch.title').paint(document.getElementById('p-title'));
    document.getElementById('p-title-video').textContent = '';
    i18n.setTitle(t('watch.title'));
    setWatchNote('');
    return;
  }
  var data = parsed.data || YtWatch.loadWatchSubs(localStorage, id);
  view.dataset.watch = 'video';
  showPreview('yt:' + id, id, {
    source: { provider: 'yt', id: id, watchUrl: youtubeWatchUrl(id) },
    title: (data && data.title) || id,
    subtitles: data ? YtWatch.cuesFromRows(data.rows) : [],
    // Only a fresh hand-over carries YouTube's moment; a reload resumes
    // where this page left off, as the preview does.
    startSec: parsed.data ? parsed.data.t : null,
  });
  setWatchNote(data ? 'track' : 'none', id, data);
}

// === SHARE LINK (js/share_link.js) ===
// The preview view in its fullscreen and nothing else, for anyone who has the
// link: no passphrase (route() gates only the talk screens), no way out to
// the rest of the app, and the subtitles as the branch has them — never this
// device's own edits, which is why it goes through showPreview's watch path.
function setShareNote(state, text) {
  var note = document.getElementById('share-note');
  if (!note) return;
  note.dataset.state = state || '';
  paintText(note, text);
  note.hidden = !state;
  document.getElementById('view-preview').toggleAttribute('data-share-note', !!state);
}

function shareNativeAvailable(view) {
  return !!((document.fullscreenEnabled || document.webkitFullscreenEnabled)
    && (view.requestFullscreen || view.webkitRequestFullscreen));
}

function paintShareNative() {
  var view = document.getElementById('view-preview');
  if (!view || !view.hasAttribute('data-share')) return;
  var corner = ShareLink.shareCorner({
    fullscreen: shareNativeAvailable(view),
    on: fsEl() === view,
    homeScreen: ShareLink.runsAsHomeScreenApp(window),
  });
  view.dataset.shareNative = corner;
  var btn = document.getElementById('fs-enter');
  if (corner === 'tip') {
    btn.setAttribute('aria-controls', 'share-tip');
    btn.setAttribute('aria-expanded', String(!document.getElementById('share-tip').hidden));
  } else {
    setShareTip(false);
    btn.removeAttribute('aria-controls');
    btn.removeAttribute('aria-expanded');
  }
}

function setShareTip(open) {
  var tip = document.getElementById('share-tip');
  var view = document.getElementById('view-preview');
  if (!tip || !view) return;
  tip.hidden = !open;
  view.toggleAttribute('data-share-tip', open);
  if (view.dataset.shareNative === 'tip') {
    document.getElementById('fs-enter').setAttribute('aria-expanded', String(open));
  }
}

SPA.closeShareTip = function() { setShareTip(false); };

// The tip goes at any touch on the page outside it, at Escape, and when the
// player takes the focus: a touch on the player lands in its own frame, and
// the page hears nothing of it but the blur. It goes too once its work is
// done and Safari's bars are away; Safari's menu, open over the page, blurs
// nothing, so the tip stays beside it until then.
(function() {
  function shown() {
    var tip = document.getElementById('share-tip');
    return !!tip && !tip.hidden;
  }
  document.addEventListener('pointerdown', function(e) {
    if (!shown()) return;
    if (e.target.closest && e.target.closest('#share-tip, #fs-enter')) return;
    setShareTip(false);
  }, true);
  document.addEventListener('keydown', function(e) {
    if (e.key === 'Escape' && shown()) setShareTip(false);
  });
  window.addEventListener('blur', function() { if (shown()) setShareTip(false); });
  var settled = { w: window.innerWidth, h: window.innerHeight };
  var settling = 0;
  window.addEventListener('resize', function() {
    clearTimeout(settling);
    settling = setTimeout(function() {
      var now = { w: window.innerWidth, h: window.innerHeight };
      var gone = ShareLink.barsWentAway(settled, now);
      settled = now;
      if (gone && shown()) setShareTip(false);
    }, 300);
  });
})();

// The page a share link names holds the app in a frame (tools/share_pages.py,
// 404.html). There the app's own page must not scroll: WebKit then gives the
// frame no scrolling of its own, and a swipe on it scrolls the page around
// it, which is the scroll that hides a phone browser's bars.
function appIsFramed() {
  try {
    return window.top !== window.self;
  } catch (e) {
    return true;
  }
}

// The theme the sender chose on the portal, worn for this visit only: the
// viewer's own stays stored, and comes back when the route is left.
function applyThemeAttr(mode) {
  if (mode === 'dark' || mode === 'light') document.documentElement.setAttribute('data-theme', mode);
  else document.documentElement.removeAttribute('data-theme');
}

function enterShareMode(layout, theme) {
  applyThemeAttr(theme);
  var view = document.getElementById('view-preview');
  view.classList.add('active');
  view.dataset.share = '1';
  delete view.dataset.watch;
  if (layout === 'below') view.setAttribute('data-fs-layout', 'below');
  else view.removeAttribute('data-fs-layout');
  view.classList.add('fs-mode');
  document.body.classList.add('sy-fs-active', 'sy-share');
  document.documentElement.toggleAttribute('data-share-framed', appIsFramed());
  SY_CSS_ONLY_FS = true;
  paintShareNative();
}

function leaveShareMode() {
  var view = document.getElementById('view-preview');
  if (!view || !view.hasAttribute('data-share')) return;
  setShareTip(false);
  delete view.dataset.share;
  delete view.dataset.shareNative;
  document.documentElement.removeAttribute('data-share-framed');
  var corner = document.getElementById('fs-enter');
  corner.removeAttribute('aria-controls');
  corner.removeAttribute('aria-expanded');
  view.classList.remove('fs-mode');
  view.removeAttribute('data-fs-layout');
  document.body.classList.remove('sy-fs-active', 'sy-share');
  SY_CSS_ONLY_FS = false;
  SY_FS_WANTED = false;
  if (fsEl()) {
    try {
      if (document.exitFullscreen) document.exitFullscreen();
      else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
    } catch (e) {}
  }
  setShareNote('');
  applyThemeAttr(readPref(localStorage, 'theme'));
  // The link's size was drawn and never stored; this device's comes back.
  if (window.restoreBelowScale) window.restoreBelowScale();
}

// A share link's page stays fullscreen: what toggles is only the browser's
// own fullscreen over it, which needs a press and so cannot open with it.
function toggleShareNative(view) {
  if (view.dataset.shareNative === 'tip') {
    setShareTip(document.getElementById('share-tip').hidden);
    return;
  }
  if (fsEl()) {
    SY_FS_WANTED = false;
    try {
      if (document.exitFullscreen) document.exitFullscreen();
      else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
    } catch (e) {
      console.warn('[share] exitFullscreen failed:', e);
    }
    return;
  }
  var reqFn = view.requestFullscreen || view.webkitRequestFullscreen;
  if (!reqFn) return;
  SY_FS_WANTED = true;
  try {
    var req = reqFn.call(view);
    if (req && typeof req.catch === 'function') req.catch(function() { SY_FS_WANTED = false; });
  } catch (e) {
    SY_FS_WANTED = false;
  }
}

function applyShareScale(link) {
  if (link.layout === 'below') window.showBelowScale(link.scale);
  else document.documentElement.style.setProperty('--preview-subs-scale', String(link.scale));
}

function shareFailure(state) {
  var err = new Error('share: ' + state);
  err.shareState = state;
  return err;
}

function shareFailureText(err) {
  if (err && err.shareState === 'missing') return { state: 'missing', text: t('share.missing') };
  var resp = err && err.response;
  if (resp) {
    var info = rateLimitInfo(err.status, function(n) { return resp.headers.get(n); });
    var min = info.rateLimited ? minutesUntilReset(info.rlReset, Date.now()) : null;
    if (min) return { state: 'rate_limit', text: t('error.rate_limit_nocache', { min: min }) };
  }
  return { state: 'error', text: t('share.error') };
}

// The copy the deploy leaves of what the link shows (tools/share_pages.py says
// why), or null where there is none. 'no-cache' asks the server whether it is
// still the same one: Pages lets a browser keep it for ten minutes, past a
// deploy that corrects the text.
function loadShareCopy(link) {
  var path = ShareLink.shareCopyPath(link);
  if (!path) return Promise.resolve(null);
  return fetchRepoRead(path, { cache: 'no-cache' }).then(function(r) {
    return r.ok ? r.json() : null;
  }).then(function(copy) {
    return copy && {
      talkId: copy.talk,
      video: { slug: copy.video, source: decodeVideoSource(copy.ref) },
      title: copy.title,
      subtitles: parseSRT(copy.srt),
    };
  }).catch(function(err) {
    console.warn('[share] the deployed copy cannot be read:', err);
    return null;
  });
}

function loadSharedVideo(link) {
  return loadShareCopy(link).then(function(got) { return got || findSharedVideo(link); });
}

// The video a link's token names, from the tree of the branch it was shared
// from (or main's, once that branch is merged and gone), read at that tree's
// commit so the two files agree with each other.
function findSharedVideo(link) {
  var headers = {};
  var token = getAuthToken();
  if (token) headers.Authorization = 'Bearer ' + token;
  return ShareLink.loadShareTree({ fetch: fetchRepoRead, api: API, branch: link.branch, headers: headers })
    .then(function(tree) {
      if (tree.droppedAuth) { clearAuth(); updateAuthUI(); }
      return ShareLink.findShareTarget(tree.tree, link.token, window.crypto.subtle).then(function(target) {
        if (!target) throw shareFailure('missing');
        function read(path) {
          var blob = tree.tree.find(function(e) { return e.path === path; });
          if (!blob) return Promise.reject(shareFailure('missing'));
          return fetchRepoRead(rawFileUrl(RAW_ROOT, tree.commitSha, tree.ref, path, blob.sha)).then(function(r) {
            if (!r.ok) throw shareFailure('error');
            return r.text();
          });
        }
        var dir = 'talks/' + target.talkId + '/';
        return Promise.all([
          read(dir + 'meta.yaml'),
          read(dir + target.videoSlug + '/final/' + link.lang + '.srt'),
        ]).then(function(texts) {
          var talk = { id: target.talkId };
          applyMetaText(talk, texts[0], {
            parseYaml: jsyaml.load,
            decodeVideoSource: decodeVideoSource,
            warn: console.warn.bind(console),
          });
          var videos = talk.videos || [];
          var video = videos.find(function(v) { return v.slug === target.videoSlug; });
          if (!video || !video.source) throw shareFailure('missing');
          return {
            talkId: talk.id,
            video: video,
            title: videos.length > 1 ? talk.title + ' — ' + video.title : talk.title,
            subtitles: parseSRT(texts[1]),
          };
        });
      });
    });
}

function showShare(hash) {
  var link = ShareLink.parseShareHash(hash);
  enterShareMode(link ? link.layout : 'overlay', link ? link.theme : 'auto');
  if (!link) { setShareNote('missing', t('share.missing')); return; }
  applyShareScale(link);
  var entry = location.hash;
  if (previewState && previewState.watch && previewState.watch.share
      && previewState.watch.share.token === link.token && previewState.player) {
    setShareNote('');
    return;
  }
  setShareNote('loading', t('share.loading'));
  loadSharedVideo(link).then(function(got) {
    if (location.hash !== entry) return;
    setShareNote('');
    showPreview('share:' + got.talkId, got.video.slug, {
      source: got.video.source,
      title: got.title,
      subtitles: got.subtitles,
      startSec: link.time,
      share: link,
    });
  }).catch(function(err) {
    if (location.hash !== entry) return;
    console.warn('[share] the link could not be opened:', err);
    var f = shareFailureText(err);
    setShareNote(f.state, f.text);
  });
}

// --- The share button on a talk's preview ---
function sharePageBase() {
  return location.origin + location.pathname.replace(/[^/]*$/, '');
}

function shareOverlayScale() {
  var v = parseFloat(document.documentElement.style.getPropertyValue('--preview-subs-scale'));
  return isFinite(v) && v > 0 ? v : 1;
}

// Edits on screen in a session that cannot sync them: they will reach no
// branch from here, so the link shows the text without them, and says so.
function shareLeavesEditsOut() {
  var s = previewState;
  if (!s || (editSync && editSync.talkId === s.talkId)) return false;
  var edits = s.edits && s.edits[s.srtLang || 'uk'];
  return !!edits && Object.keys(edits).length > 0;
}

// Null while the screen shows edits no branch has yet (js/share_link.js shareRef).
function currentShareRef() {
  var s = previewState;
  if (!s || !s.talkId || s.watch) return null;
  var sync = (editSync && editSync.talkId === s.talkId) ? editSync.getInfo() : null;
  var edits = s.edits && s.edits[s.srtLang || 'uk'];
  return ShareLink.shareRef({ branch: BRANCH, sync: sync, pendingEdits: edits ? Object.keys(edits).length : 0 });
}

function updateShareUi() {
  var btn = document.getElementById('btn-share');
  if (!btn) return;
  if (!btn.firstChild) btn.innerHTML = ShareLink.shareIconSvg();
  var unsettled = !!previewState && !previewState.watch && currentShareRef() === null;
  btn.disabled = unsettled;
  (unsettled ? t('burn.wait_for_sync') : t('share.title')).paintAttr(btn, 'title');
  if (unsettled) closeShareMenu();
}

var shareTimeTimer = null;
function paintShareTime() {
  var label = document.getElementById('share-time-label');
  var sec = Math.floor((previewState && previewState.currentTime) || 0);
  var hms = [Math.floor(sec / 3600), Math.floor(sec % 3600 / 60), sec % 60]
    .map(function(n) { return String(n).padStart(2, '0'); }).join(':');
  if (label) t('share.time', { time: hms }).paint(label);
}

function closeShareMenu() {
  var menu = document.getElementById('share-menu');
  if (!menu || menu.hidden) return;
  menu.hidden = true;
  document.getElementById('btn-share').setAttribute('aria-expanded', 'false');
  clearInterval(shareTimeTimer);
  shareTimeTimer = null;
}

// The token is hashed when the menu opens, not on the click: Safari lets a
// page write the clipboard only within the press, and an await in between
// (crypto.subtle answers with a promise) is enough to lose it.
var shareTokenCache = { key: '', token: '' };
function shareTokenKey(s) { return s.talkId + '/' + s.videoSlug; }
function warmShareToken() {
  var s = previewState;
  if (!s || !s.talkId || s.watch) return Promise.resolve('');
  var key = shareTokenKey(s);
  if (shareTokenCache.key === key) return Promise.resolve(shareTokenCache.token);
  return ShareLink.shareToken(s.talkId, s.videoSlug, window.crypto.subtle).then(function(token) {
    shareTokenCache = { key: key, token: token };
    return token;
  });
}

SPA.toggleShareMenu = function() {
  var menu = document.getElementById('share-menu');
  if (!menu) return;
  if (!menu.hidden) { closeShareMenu(); return; }
  var exportMenu = document.getElementById('export-menu');
  if (exportMenu && !exportMenu.hidden) toggleExportMenu();
  menu.hidden = false;
  document.getElementById('btn-share').setAttribute('aria-expanded', 'true');
  keepMenuOnScreen(menu);
  paintShareTime();
  shareTimeTimer = setInterval(paintShareTime, 500);
  // A failure here is met again, and reported, by the copy.
  warmShareToken().catch(function() {});
};

SPA.copyShareLink = function(layout) {
  var s = previewState;
  var ref = currentShareRef();
  if (!s || ref === null) { showToast(t('burn.wait_for_sync')); return Promise.resolve(); }
  var withTime = document.getElementById('share-time').checked;
  var opts = {
    branch: ref,
    lang: s.srtLang || 'uk',
    scale: layout === 'below' ? belowStoredScale() : shareOverlayScale(),
    time: withTime ? s.currentTime : null,
    layout: layout,
    theme: readPref(localStorage, 'theme'),
  };
  var repo = new URLSearchParams(location.search).get('repo');
  var editsLeftOut = shareLeavesEditsOut();
  function write(token) {
    if (!navigator.clipboard || !navigator.clipboard.writeText) return Promise.reject(new Error('no clipboard'));
    return navigator.clipboard.writeText(ShareLink.shareUrl(sharePageBase(), token, opts, repo));
  }
  var key = shareTokenKey(s);
  var written = shareTokenCache.key === key ? write(shareTokenCache.token) : warmShareToken().then(write);
  return written.then(function() {
    closeShareMenu();
    if (editsLeftOut) showToast(t('share.copied_without_edits'), 6000);
    else showToast(t('share.copied'));
  }, function(err) {
    console.warn('[share] copy failed:', err);
    showToast(t('share.copy_failed'));
  });
};

// A turned phone moves the icons, and an open menu with them.
window.addEventListener('resize', function() {
  document.querySelectorAll('.export-menu:not([hidden])').forEach(keepMenuOnScreen);
});
document.addEventListener('click', function(e) {
  var menu = document.getElementById('share-menu');
  if (!menu || menu.hidden) return;
  if (e.target && e.target.closest && e.target.closest('#share-pop')) return;
  closeShareMenu();
});
document.addEventListener('keydown', function(e) {
  if (e.key !== 'Escape' || e.defaultPrevented) return;
  var menu = document.getElementById('share-menu');
  if (menu && !menu.hidden) closeShareMenu();
});

// watch: {source, title, subtitles, startSec[, share]} for a video that is not a talk's (the watch
// page, showWatch; a share link, showShare): no edits, markers, burns or talk navigation, and the
// subtitles come with it rather than from the repo.
function showPreview(talkId, videoSlug, watch) {
  document.getElementById('view-preview').classList.add('active');
  if (!watch) delete document.getElementById('view-preview').dataset.watch;

  document.getElementById('subtitle-overlay').textContent = '';
  // Clear renderOverlayAt's change detector with the overlay: on a same-video
  // re-entry (e.g. the freshness-bar refresh re-running showPreview) lastText
  // would still equal the current subtitle, and it would never be painted again.
  if (previewState) { previewState.lastText = ''; previewState.lastSec = null; }
  wakeOverlay();

  var talk = !watch && manifest ? manifest.talks.find(function(t) { return t.id === talkId; }) : null;
  var video = watch ? { slug: videoSlug, title: watch.title, source: watch.source }
    : talk ? (talk.videos || []).find(function(v) { return v.slug === videoSlug; }) : null;
  var handoff = watch ? null : screenHandoff.take(talkId);
  var startSec = watch ? watch.startSec : handoff && handoff.videoSlug === videoSlug ? handoff.sec : null;

  // Remember this as the last-viewed video for the talk so the index
  // link points here next time.
  if (video && !watch) localStorage.setItem('sy_last_video_' + talkId, videoSlug);

  paintText(document.getElementById('p-title'), watch ? watch.title : talk ? talk.title : talkId);
  document.getElementById('p-title-video').textContent = watch ? '' : ' — ' + (video ? video.title : videoSlug);
  i18n.setTitle(watch
    ? (watch.share ? t('fmt.value', { v: watch.title }) : t('page.title_watch', { title: watch.title, page: t('watch.title') }))
    : t('page.title_preview', { title: video ? video.title : videoSlug }));

  // The browser fetches a face only once some text is drawn in it, and the
  // subtitle block is empty until the first cue: load it with the preview,
  // so that cue and the talk's line count are not laid out in the fallback.
  if (document.fonts) document.fonts.load('1em ' + subtitleFamilies()).catch(function() {});

  // Re-entry for the already-loaded video (e.g. a manifest refresh that
  // re-runs route()) must NOT tear down the player — that would reset
  // playback. Detect it and keep the live player + position; only the lighter
  // marker/edit state below is refreshed.
  var playerSrc = video ? embedUrl(video.source, { preview: true }) : '';
  var oldIframe = document.getElementById('vimeo-player');
  var sameVideo = canReusePreviewPlayer(previewState, talkId, videoSlug, !!oldIframe, playerSrc);

  var iframe = oldIframe;
  if (!sameVideo) {
    if (previewState && previewState.player) {
      try { previewState.player.pause(); } catch(e) {}
    }
    // Replace iframe to avoid a stale SDK player when switching videos.
    iframe = document.createElement('iframe');
    iframe.id = 'vimeo-player';
    iframe.allow = PLAYER_ALLOW;
    iframe.style.cssText = oldIframe.style.cssText || 'position:absolute;top:0;left:0;width:100%;height:100%;border:0;';
    if (playerSrc) iframe.src = playerSrc;
    oldIframe.parentNode.replaceChild(iframe, oldIframe);
    // The previous video's poster (video_player.js attachPoster) goes with it.
    iframe.parentNode.querySelectorAll('.video-poster').forEach(function(el) { el.remove(); });
    // The player's own chrome differs by provider (components.css).
    var previewView = document.getElementById('view-preview');
    if (playerSrc) previewView.dataset.provider = video.source.provider;
    else delete previewView.dataset.provider;
    // The last video's tallest cue is no measure of this one's.
    previewView.style.removeProperty('--preview-subs-block-h');
    _embeddedLaidOut = '';
  }

  var availLangs = (talk && talk._srtLangs && talk._srtLangs[videoSlug]) || ['uk'];
  var savedSrtLang = localStorage.getItem('sy_srt_lang_' + talkId);
  var defaultLang = watch && watch.share ? watch.share.lang
    : (savedSrtLang && availLangs.indexOf(savedSrtLang) !== -1) ? savedSrtLang
    : availLangs.indexOf('uk') !== -1 ? 'uk' : availLangs[0];

  var persisted = loadPreviewState(talkId, videoSlug, localStorage);
  // Subtitle edits live in the canonical per-block store (js/edit_store.js),
  // shared with the review-SRT view; the legacy in-state edits are migrated
  // losslessly on first load. On a failed migration (e.g. storage quota) the
  // session keeps the legacy write path — nothing moves, nothing is lost.
  var editsMigration = watch ? null : migratePreviewEdits(talkId, videoSlug, localStorage);
  var legacyEditMode = !!(editsMigration && editsMigration.error);
  var editsCache = {};
  if (!watch) availLangs.forEach(function(l) {
    editsCache[l] = loadPreviewLangEdits(talkId, videoSlug, l, localStorage);
  });
  if (sameVideo) {
    // Keep player, playback position and loaded subtitles; refresh the
    // persisted marker/edit state and keep the user's current language.
    previewState.mode = persisted.mode;
    previewState.markers = persisted.markers;
    previewState.edits = editsCache;
    previewState._editLangs = availLangs;
    previewState._legacyEdits = legacyEditMode;
    // Not an old file's blocks until the new one lands: an edit begins with
    // the text of its block.
    var shownLang = previewState.srtLang;
    if (srtShaOf(talk, videoSlug, shownLang) !== srtShaOf(previewState.talk, videoSlug, shownLang)) previewState.subtitles = [];
    previewState.talk = talk;
    previewState.video = video;
    previewState.watch = watch || null;
    if (watch) {
      previewState.subtitles = watch.subtitles;
      previewState.lastText = '';
    }
    if (startSec !== null) {
      previewState.player.setCurrentTime(startSec).catch(function(e) {
        console.warn('[SPA] preview handoff setCurrentTime failed:', e);
      });
    }
  } else {
    previewState = {
      talkId: talkId,
      videoSlug: videoSlug,
      playerSrc: playerSrc,
      talk: talk,
      video: video,
      watch: watch || null,
      subtitles: watch ? watch.subtitles : [],
      mode: persisted.mode,
      markers: persisted.markers,
      edits: editsCache,
      _editLangs: availLangs,
      _legacyEdits: legacyEditMode,
      currentTime: 0,
      lastText: '',
      srtLang: defaultLang,
    };
  }
  var curLang = previewState.srtLang || defaultLang;

  var langSel = document.getElementById('srt-lang-select');
  if (langSel) {
    if (availLangs.length > 1) {
      langSel.innerHTML = availLangs.map(function(l) {
        return '<option value="' + l + '"' + (l === curLang ? ' selected' : '') + '>' + l.toUpperCase() + '</option>';
      }).join('');
      langSel.style.display = 'inline-block';
      langSel.onchange = function() { SPA.switchSubLang(langSel.value); };
    } else {
      langSel.style.display = 'none';
    }
  }

  var videoSel = document.getElementById('preview-video-select');
  if (videoSel) {
    var videos = (talk && talk.videos) || [];
    while (videoSel.firstChild) videoSel.removeChild(videoSel.firstChild);
    if (videos.length > 1) {
      videos.forEach(function(v) {
        var opt = document.createElement('option');
        opt.value = v.slug;
        opt.textContent = v.title || v.slug;
        if (v.slug === videoSlug) opt.selected = true;
        videoSel.appendChild(opt);
      });
    }
    setHeaderPick(videoSel, videos.length > 1);
  }

  applyPreviewMode();
  renderMarkers();
  renderEditList();
  updateClearBtn();
  if (!watch) {
    renderScreenNav('preview', talk);
    // A burn dispatched here (or on another device/tab) keeps running in Actions
    // — pick the recorded run back up so leaving the page doesn't lose it.
    resumeBurnWatch(talkId, videoSlug);
  }

  // The view is active and its DOM is rendered — install the resize handles now
  // rather than waiting for the 400ms timer, which can lose the race against a
  // slow page load.
  if (window.maybeInstallResize) window.maybeInstallResize();
  // The watch page's track and a preview with no player are already here, and
  // no render loop lays the block out.
  layoutEmbeddedBlockIfStale();

  // previewState (video + srtLang) is now set — re-key the sync engine onto
  // this video's SRT target (shared with review-SRT). route()'s own call ran
  // before the async manifest resolved, so this is where preview attaches.
  ensureEditSync();
  ensureMarkerSync();   // marker mode → the markers issue engine
  updateShareUi();

  // Capture the entry {talkId, videoSlug} so fetch-settled callbacks
  // from a stale entry don't mutate state for the next one if the user
  // navigates away before the network resolves.
  var entryTalkId = talkId;
  var entryVideoSlug = videoSlug;
  function stillOnSameVideo() {
    return previewState
      && previewState.talkId === entryTalkId
      && previewState.videoSlug === entryVideoSlug;
  }

  if (!watch) previewState.subtitlesRead = loadSubtitleLang(curLang).then(function(ok) {
    if (ok && stillOnSameVideo() && previewState.mode === 'edit') renderEditList();
    previewMap.refresh();
  });

  // Hot-path DOM nodes: while the video plays the overlay is rewritten at every
  // frame, from player.getCurrentTime() (a ~0.5ms page↔iframe postMessage), NOT
  // from `timeupdate`, which fires only ~4×/sec — too coarse to show the
  // deliberate 80ms gaps between subtitles.
  var overlayEl = document.getElementById('subtitle-overlay');
  var overlayStyle = getComputedStyle(overlayEl);
  var timeEl = document.getElementById('time-display');
  var viewEl = document.getElementById('view-preview');

  // Sole writer of the overlay + time display, called at every look (overlayLook).
  function renderOverlayAt(sec) {
    previewState.currentTime = sec;
    throttlePreviewPos();
    var ms = Math.round(sec * 1000);
    var idx = findActiveSubtitleIdx(previewState.subtitles, ms);
    var text = idx === -1 ? '' : previewCueText(idx);
    // A fullscreen toggle draws anew too, not just a change of the text: a
    // height held through a gap is no measure of the other mode.
    var fs = !!(viewEl && viewEl.classList.contains('fs-mode'));
    var fsBelow = fs && viewEl.getAttribute('data-fs-layout') === 'below';
    if (fsBelow) layoutBelowBandIfStale();
    var modeChanged = fs !== previewState.lastFsMode;
    previewState.lastFsMode = fs;
    // ...and whenever the cue's box is no longer the one its lines were set
    // in. Read off the block itself, not gathered from what can move it: every
    // layout has causes of its own (the window, the video's shape landing,
    // either size handle, the frame preview, a scrollbar beside the block),
    // and one left out is a cue left in breaks set for another width. The face
    // landing after the fallback drew the cue moves no box, so it is counted
    // in. (About a microsecond a look, the layout being clean.)
    var box = overlayEl.getBoundingClientRect().width + ' ' + overlayStyle.fontSize
      + ' ' + overlayStyle.paddingTop + ' ' + overlayStyle.paddingRight
      + ' ' + overlayStyle.paddingBottom + ' ' + overlayStyle.paddingLeft + ' #' + subtitleFaceLanded;
    // With no cue there are no lines to set, and the block's height is not this
    // loop's to take back from the size handle. The note of a failed switch
    // stands over its cue until the next one.
    var sameBox = box === previewState.lastBox;
    var cueBoxChanged = text !== '' && !sameBox && !overlayEl.querySelector('[data-i18n]');
    previewState.lastBox = box;
    if (text !== previewState.lastText || modeChanged || cueBoxChanged) {
      if (text === '') {
        // Entering a gap: pin the box to the height of the subtitle that is
        // still showing so the background holds through the 80ms pause instead
        // of collapsing and bouncing. Inline `height` with `important` priority
        // — fullscreen sets `height: auto !important` and forces min-height to
        // 0, so only this wins in every mode.
        // Below the video the band's height is fixed for the talk already, and
        // the height held in the mode just left is no measure of this one.
        if (fsBelow || modeChanged) overlayEl.style.removeProperty('height');
        // Only a cue goes with its time. The note of a failed first fetch stays,
        // in a block free to grow with it.
        if (previewState.lastText) {
          if (!fsBelow) overlayEl.style.setProperty('height', overlayEl.offsetHeight + 'px', 'important');
          overlayEl.textContent = '';
        }
      } else {
        // One drawing for every layout. In the burner's words, so a line
        // breaks only where the burned video's can (fillFullscreenSubtitle,
        // js/burn_video.js) and where the talk's line count says it does,
        // then set even by the module the burn sets its own with.
        fillFullscreenSubtitle(overlayEl, text);
        // The wrap alone will do where that module did not load; the clock and
        // the markers wait on this drawing.
        if (window.BalanceLines) BalanceLines.balanceSubtitle(overlayEl);
        // What a gap held is let go: a cue takes its block's own height (the
        // cue's, the tuned block's, the band's).
        overlayEl.style.removeProperty('height');
        // The backdrop eases to it (css/components.css) from a cue in the same
        // box. Only this loop can tell that, so it writes that height itself;
        // what else changes the block's is for the observer in
        // js/preview_resizers.js, which lets nothing ease: the backdrop would
        // trail the words into fullscreen, or a window's edge.
        if (sameBox) {
          overlayEl.classList.add('fs-eases');
          overlayEl.parentNode.style.setProperty('--fs-band-h', overlayEl.offsetHeight + 'px');
        }
      }
      previewState.lastText = text;
    }
    var s = Math.floor(sec);
    if (s !== previewState.lastSec) {
      timeEl.textContent =
        String(Math.floor(s/3600)).padStart(2,'0') + ':' + String(Math.floor((s%3600)/60)).padStart(2,'0') + ':' + String(s%60).padStart(2,'0');
      previewState.lastSec = s;
    }
  }

  if (!sameVideo && playerSrc) {
    try {
      var player = createVideoPlayer(iframe, video.source);
      previewState.player = player;
      // Token guarding everything this player settles later: a fresh entry for
      // the same video (player rebuilt) installs a new token, so the prior
      // player's loop stops and its late answers are dropped. Navigating to a
      // different video does the same via stillOnSameVideo().
      var rafToken = {};
      previewState._rafToken = rafToken;
      function isCurrentPlayer() {
        return stillOnSameVideo() && previewState._rafToken === rafToken;
      }
      // Box the player to the video's shape as soon as it is known. YouTube's
      // comes without waiting for the player, and the poster shows its still
      // and button from that same answer (attachPoster), already in place;
      // Vimeo's comes from the player, so it is asked once the player is ready.
      if (player.provider === 'yt') setPreviewAspect(player, isCurrentPlayer);
      attachPoster(iframe.parentNode, player, video.source, { label: t('preview.play_video') });
      // Reaching the end clears the saved position so the next visit starts
      // fresh. The overlay loop keeps polling after 'ended' and reports ~duration,
      // so we must (a) cancel the pending throttled write and (b) set _ended — both
      // stop writePreviewPosNow from resurrecting the end position. Cleared on the
      // next play so a replay re-persists normally.
      player.on('ended', function() {
        if (!stillOnSameVideo()) return;
        if (_previewPosTimer) { clearTimeout(_previewPosTimer); _previewPosTimer = null; }
        previewState._ended = true;
        savePreviewPos(previewState.talkId, previewState.videoSlug, localStorage, 0);
      });
      player.on('play', function() {
        if (stillOnSameVideo()) previewState._ended = false;
      });
      // The end-freeze threshold needs where the media really ends. getDuration() at
      // ready, before the media loads, answers with the metadata length (Vimeo and
      // YouTube alike), rounded to whole seconds — 1591 for a video that ends at
      // 1590.741 leaves the freeze a window too short or none. 'durationchange'
      // repeats the metadata, then brings the true length once the media loads: the
      // latest event wins, and wins over getDuration() whichever lands first.
      player.on('durationchange', function(data) {
        var d = data && data.duration;
        if (!isCurrentPlayer() || typeof d !== 'number' || !isFinite(d) || d <= 0) return;
        previewState._duration = d;
        previewState._durationFromEvent = true;
      });
      // While the player has the pointer the page is blind to it; a change the
      // player reports is the sign that a button or a menu choice was used.
      // Not a volume change: the volume slider stays open while it is dragged.
      ['play', 'pause', 'seeked', 'texttrackchange', 'qualitychange',
        'playbackratechange'].forEach(function(ev) {
        player.on(ev, function() {
          if (fsCursorIdle) fsCursorIdle.playerEvent();
          if (fsTouchChrome) fsTouchChrome.activity();
        });
      });
      var pollInFlight = false;
      var pace = createOverlayPace(overlayLook, window);
      previewState.pace = pace;
      player.on('play', function() { pace.setPlaying(true); });
      ['pause', 'ended'].forEach(function(ev) {
        player.on(ev, function() { pace.setPlaying(false); });
      });
      // All that Vimeo tells of a seek made while it stands still.
      player.on('seeked', pace.wake);
      function overlayLook() {
        if (!isCurrentPlayer()) return false;
        // In-flight guard: at most one getCurrentTime() outstanding. It resolves
        // in well under a frame, so most frames still get a fresh position.
        if (!pollInFlight) {
          pollInFlight = true;
          player.getCurrentTime().then(function(sec) {
            pollInFlight = false;
            if (isCurrentPlayer()) {
              // Followed wherever it moves, also where the player told of nothing.
              if (sec !== previewState.currentTime) pace.wake();
              renderOverlayAt(sec);
              // End-freeze, in every view mode: pause on the last frame before
              // 'ended' can fire, so the player's end screen never appears
              // (js/end_freeze.js).
              var freezeAct = endFreezeAction({
                sec: sec,
                duration: previewState._duration,
                frozen: !!previewState._frozen,
                provider: player.provider,
              });
              if (freezeAct === 'freeze') {
                previewState._frozen = true;
                // Mirror the 'ended' handler: the freeze is our end-of-video,
                // so the next visit must start fresh, not resume at the end.
                if (_previewPosTimer) { clearTimeout(_previewPosTimer); _previewPosTimer = null; }
                previewState._ended = true;
                savePreviewPos(previewState.talkId, previewState.videoSlug, localStorage, 0);
                player.pause().catch(function(e) {
                  console.warn('[SPA] end-freeze pause failed:', e);
                });
              } else if (freezeAct === 'unfreeze') {
                // Back below the threshold is back out of the end: the position
                // persists again (a paused seek past the end and back never
                // brings the 'play' that would otherwise clear _ended).
                previewState._frozen = false;
                previewState._ended = false;
              }
              previewMap.refresh();
            }
          }).catch(function() { pollInFlight = false; });
        }
        return true;
      }
      player.ready().then(function() {
        console.log('[SPA] ' + player.provider + ' player ready');
        if (player.provider !== 'yt') setPreviewAspect(player, isCurrentPlayer);
        // Resume where the user left off on this video. Only fresh entries reach
        // here (sameVideo re-entry keeps the live player + position); trivial
        // near-start positions are skipped by shouldResumePreviewPos. A position
        // the switcher brought from the review wins over both.
        var resumeSec = startSec !== null ? startSec : loadPreviewPos(talkId, videoSlug, localStorage);
        if (startSec !== null || shouldResumePreviewPos(resumeSec)) {
          player.setCurrentTime(resumeSec).catch(function(e) {
            console.warn('[SPA] preview resume setCurrentTime failed:', e);
          });
        }
        pace.start();
        // Duration feeds the end-freeze threshold; fetched once per player
        // (sameVideo re-entries keep previewState, so the value survives).
        // Best-effort and strictly AFTER the loop starts: a player without
        // getDuration must degrade to no freeze, never to a dead overlay.
        try {
          player.getDuration().then(function(d) {
            // Only a fallback until 'durationchange' has reported a length.
            if (isCurrentPlayer() && !previewState._durationFromEvent) previewState._duration = d;
          }).catch(function() {});
        } catch (e) {
          console.warn('[SPA] end-freeze getDuration unavailable:', e);
        }
      }).catch(function(err) {
        console.warn('[SPA] player error:', err);
        setPreviewAspect(null, isCurrentPlayer);
      });
    } catch(e) {
      console.warn('[SPA] player init error:', e);
      setPreviewAspect(null);
    }
  } else {
    console.warn('[SPA] No embed URL — video info not available');
    // A re-entry into the same video lands here too, and keeps its shape.
    if (!playerSrc) setPreviewAspect(null);
  }
  previewMap.refresh();
}

// The video's shape, on #view-preview: .video-wrap boxes the player in it, and
// fullscreen draws the subtitle band on that box (components.css) — the box
// the burn's ratios describe. Replaced only once the new shape is known: the
// previous one is a better guess than the fallback, which would snap a 4:3
// player to 16:9 and back on every switch. Unknown shape → 16:9, which is what
// burnGeometry dispatches then.
function setPreviewAspect(player, stillCurrent) {
  var view = document.getElementById('view-preview');
  if (!view) return;
  var current = stillCurrent || function() { return true; };
  function unknown() {
    if (current()) view.style.removeProperty('--preview-aspect');
  }
  if (!player) { unknown(); return; }
  try {
    player.getAspect().then(function(aspect) {
      var wh = parseAspect(aspect);
      if (!wh) { unknown(); return; }
      if (current()) view.style.setProperty('--preview-aspect', wh[0] + ' / ' + wh[1]);
    }, unknown);
  } catch (e) {
    console.warn('[SPA] video size unavailable:', e);
    unknown();
  }
}

function savePreviewState() {
  if (!previewState || !previewState.talkId) return;
  var key = 'preview_' + previewState.talkId + '_' + previewState.videoSlug;
  var edits = previewState.edits || {};
  var payload = {
    mode: previewState.mode || 'edit',
    markers: previewState.markers || [],
    edits: {},
  };
  if (previewState._legacyEdits) {
    // Migration failed for this video (e.g. storage quota) — keep the legacy
    // in-state shape so no edit is stranded half-way; dual-read shows it and
    // the next healthy load migrates it.
    payload.edits = edits;
  } else {
    Object.keys(edits).forEach(function(lang) {
      saveSrtEdits(previewState.talkId, previewState.videoSlug, lang, edits[lang], localStorage);
    });
  }
  localStorage.setItem(key, JSON.stringify(payload));
  // NOTE: do NOT notify editSync here. savePreviewState persists BOTH edits and
  // markers, and is also called on marker changes / mode switches / marker pull.
  // The edit engine must be nudged only by real SRT edits (see editNotify), or a
  // marker action spuriously drafts an edit PR and flashes the edit chip.
}

// Playback position is persisted under its own key (sy.preview_pos.*) on a 2s
// throttle so the ~60fps overlay loop doesn't thrash storage; flush writes
// immediately (tab hide / route leave). Both swallow quota errors.
var _previewPosTimer = null;
function writePreviewPosNow() {
  // previewPosToPersist (js/preview_state.js) gates out the sentinels — the
  // fresh-load 0 (would wipe a saved resume) and the post-`ended` end position.
  var pos = previewPosToPersist(previewState);
  if (pos === null) return;
  savePreviewPos(previewState.talkId, previewState.videoSlug, localStorage, pos);
}
function throttlePreviewPos() {
  if (_previewPosTimer) return;
  _previewPosTimer = setTimeout(function() { _previewPosTimer = null; writePreviewPosNow(); }, 2000);
}
function flushPreviewPos() {
  if (_previewPosTimer) { clearTimeout(_previewPosTimer); _previewPosTimer = null; }
  writePreviewPosNow();
}

// === Preview · Review switcher + amruta.org link (both screens' headers) ===
var screenHandoff = makeScreenHandoff();

function screenVideoSlug(screen) {
  if (screen === 'preview') return previewState ? previewState.videoSlug : null;
  return SyncPlayer.isActive() ? SyncPlayer.currentVideoSlug() : null;
}

function screenTargets(screen, talk) {
  if (!talk) return { preview: null, review: null };
  return screenSwitchTargets(talk, screenVideoSlug(screen), localStorage.getItem('sy_last_video_' + talk.id));
}

// null hides the bar's talk nav: every route but a talk's preview and review.
var talkNavScreen = null;

function renderScreenNav(screen, talk) {
  talkNavScreen = screen;
  var other = screen === 'preview' ? 'review' : 'preview';
  var target = screenTargets(screen, talk)[other];
  var nav = document.getElementById('talk-nav');
  nav.querySelectorAll('.talk-nav__item').forEach(function(item) {
    var here = item.dataset.screen === screen;
    if (here) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
    if (!here && target) item.setAttribute('href', target);
    else item.removeAttribute('href');
  });
  // A switcher with nothing to switch to is only noise.
  document.getElementById('talk-nav-switch').hidden = !target;
  var amruta = document.getElementById('talk-nav-amruta');
  var href = talkAmrutaHref(talk);
  amruta.hidden = !href;
  if (href) {
    amruta.href = href;
    amruta.querySelector('.talk-nav__date').textContent = talk.date || talk.id.substring(0, 10);
  }
  setTalkNavShown(!!(target || href));
}

function hideScreenNav() {
  talkNavScreen = null;
  setTalkNavShown(false);
}

function setTalkNavShown(shown) {
  document.getElementById('talk-nav').hidden = !shown;
  document.getElementById('freshness-bar').classList.toggle('freshness-bar--talk', shown);
}

// The click decides the target itself, from where the screen is NOW: the
// review's docked player may have been opened (or changed video) since the
// bar was drawn.
SPA.switchScreen = function(e, to) {
  // A modified click opens the href in a new tab, which carries no position.
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  if (!talkNavScreen || to === talkNavScreen) return;
  var from = talkNavScreen;
  var talk = from === 'preview' ? previewState.talk : reviewState.talk;
  var target = screenTargets(from, talk)[to];
  if (!target) return;
  if (from === 'preview') {
    screenHandoff.give(talk.id, previewState.videoSlug, previewState.currentTime);
  } else {
    var docked = SyncPlayer.isOpen();
    screenHandoff.give(talk.id, SyncPlayer.currentVideoSlug(), docked ? SyncPlayer.currentTimeMs() / 1000 : null);
  }
  goToScreen(target);
};

// Signed out, edit mode: the clipboard+editor flow is the only submit path.
// Signed in there is NO submit button at all — edits auto-sync to the draft
// PR and the whole lifecycle lives in the sync chip. Called from
// applyPreviewMode (mode flips) AND updateAuthUI (login/logout mid-preview).
function updatePreviewSubmitButtons() {
  var mode = (typeof previewState !== 'undefined' && previewState.mode) || 'edit';
  var signedIn = !!ghWriteUser();
  var editorBtn = document.getElementById('btn-preview-editor');
  if (editorBtn) editorBtn.style.display = (mode === 'edit' && !signedIn) ? 'inline-block' : 'none';
}

function applyPreviewMode() {
  var mode = previewState.mode || 'edit';
  document.querySelectorAll('.preview-mode-toggle button').forEach(function(b) {
    if (b.dataset.mode === mode) b.classList.add('active');
    else b.classList.remove('active');
  });
  var markBtn = document.getElementById('btn-mark');
  if (markBtn) {
    (mode === 'edit' ? t('btn.edit') : t('btn.mark')).paint(markBtn);
    (mode === 'edit' ? t('btn.edit_title') : t('btn.mark_title')).paintAttr(markBtn, 'title');
  }
  // Copy-all is a signed-out affordance (data-gh-hide): signed in, marker_sync
  // auto-syncs the markers to their GitHub issue (see ensureMarkerSync) and the
  // marker chip links to it. Keep the mode × auth gating consistent here since
  // this assignment would otherwise override updateAuthUI's hiding.
  var copyBtn = document.getElementById('btn-copy-all');
  if (copyBtn) copyBtn.style.display = (mode === 'marker' && !getAuthUser()) ? 'inline-block' : 'none';
  updatePreviewSubmitButtons();
  var label = document.getElementById('preview-list-label');
  if (label) {
    (mode === 'edit' ? t('edits.summary') : t('markers.summary')).paint(label);
  }
  var markerList = document.getElementById('marker-list');
  var editList = document.getElementById('edit-list');
  if (markerList) markerList.style.display = mode === 'marker' ? '' : 'none';
  if (editList) editList.style.display = mode === 'edit' ? '' : 'none';
}

SPA.setPreviewMode = function(mode) {
  if (mode !== 'marker' && mode !== 'edit') return;
  if (previewState.mode === mode) return;
  previewState.mode = mode;
  savePreviewState();
  applyPreviewMode();
  ensureMarkerSync();   // attach in marker mode, detach in edit mode
  // Re-render the edit chip for the new mode: hide it in marker mode, restore it
  // (with its live status) when returning to edit mode.
  renderSyncStatus(editSync ? editSync.getInfo().status : 'idle', editSync ? editSync.getInfo() : null);
  renderMarkers();
  renderEditList();
  updateClearBtn();
};

SPA.switchPreviewVideo = function(newSlug) {
  if (!previewState || !previewState.talkId || !newSlug) return;
  if (newSlug === previewState.videoSlug) return;
  location.hash = '#/preview/' + previewState.talkId + '/' + newSlug;
};

// In fullscreen the list is out of sight, so a mark or an edit is only
// recorded: the talk plays on, nothing takes focus, and the capture dot shows
// that the key was heard. The comment or the new wording is written afterwards.
function previewIsFullscreen() {
  return document.getElementById('view-preview').classList.contains('fs-mode');
}

var fsCaptureTimer = null;
function flashFsCaptureDot() {
  var dot = document.getElementById('fs-capture-dot');
  if (!dot) return;
  dot.removeAttribute('data-flash');
  void dot.offsetWidth;  // restart the animation on a quick second press
  dot.setAttribute('data-flash', '');
  clearTimeout(fsCaptureTimer);
  fsCaptureTimer = setTimeout(function() { dot.removeAttribute('data-flash'); }, 1200);
}

SPA.addMarkOrEdit = function() {
  if (previewState && previewState.watch) return;
  // Nobody is watching in the frame preview: a mark there marks nothing.
  if (fsFramed()) return;
  var inBackground = previewIsFullscreen();
  if (previewState.mode === 'edit') SPA.addEdit({ inBackground: inBackground });
  else SPA.addMarker({ inBackground: inBackground });
};

SPA.addMarker = function(opts) {
  var inBackground = !!(opts && opts.inBackground);
  var tSec = previewState.currentTime;
  var text = previewState.lastText || '(no subtitle)';
  previewState.markers.push({ time: tSec, tc: fmtTime(tSec), text: text, comment: '' });
  if (previewState.player && !inBackground) previewState.player.pause();
  savePreviewState();
  markerNotifySoon();
  renderMarkers();
  updateClearBtn();
  if (inBackground) { flashFsCaptureDot(); return; }
  var inputs = document.querySelectorAll('.marker-item .comment');
  if (inputs.length) inputs[inputs.length - 1].focus();
};

SPA.removeMarker = function(i) {
  previewState.markers.splice(i, 1);
  savePreviewState();
  markerNotifySoon();
  renderMarkers();
  updateClearBtn();
};
SPA.updateMarkerComment = function(i, val) {
  previewState.markers[i].comment = val;
  savePreviewState();
  markerNotify();
};
SPA.seekTo = function(sec) { if (previewState.player) previewState.player.setCurrentTime(sec); };
SPA.seek = function(delta) {
  if (!previewState.player) return;
  var t = Math.max(0, previewState.currentTime + delta);
  previewState.player.setCurrentTime(t);
};
SPA.togglePlay = function() {
  if (!previewState.player) return;
  previewState.player.getPaused().then(function(paused) {
    if (paused) previewState.player.play(); else previewState.player.pause();
  });
};
SPA.resumePlayer = function() {
  if (previewState.player) previewState.player.play();
  // Blur input so document keydown handler catches arrow keys
  if (document.activeElement) document.activeElement.blur();
};

// --- Fullscreen, subtitles below the video (js/fs_below_layout.js) ---
// The band's height is the talk's tallest cue at the current font, so the
// video above it holds still from cue to cue.

// The talk's line count: the most lines any cue takes at a font and width,
// laid out by the same fillFullscreenSubtitle every subtitle layout draws with,
// because only the page's own text layout knows where its lines break.
function talkCueTexts() {
  var subs = (previewState && previewState.subtitles) || [];
  var lang = previewState.srtLang || 'uk';
  var edits = (previewState.edits && previewState.edits[lang]) || {};
  var seen = Object.create(null), texts = [];
  for (var i = 0; i < subs.length; i++) {
    var text = Object.prototype.hasOwnProperty.call(edits, i) ? edits[i] : subs[i].text;
    if (text && !seen[text]) { seen[text] = true; texts.push(text); }
  }
  return texts;
}

function talkProbe(container, id, className) {
  var probe = document.getElementById(id);
  if (!probe) {
    probe = document.createElement('div');
    probe.id = id;
    probe.className = className;
    probe.setAttribute('aria-hidden', 'true');
    container.appendChild(probe);
  }
  return probe;
}

function layOutCues(probe, texts) {
  probe.textContent = '';
  var frag = document.createDocumentFragment();
  texts.forEach(function(text) {
    var cue = document.createElement('div');
    fillFullscreenSubtitle(cue, text);
    frag.appendChild(cue);
  });
  probe.appendChild(frag);
  return probe.children;
}

// The talk's words, each cue on one unbroken line at TALK_METRICS_PX: laid
// out once per cue text and font, so a new size needs the browser only for
// the few cues they leave in doubt (lineCandidates, js/talk_lines.js), and an
// edit only for the cue it changed: every keystroke in the edit list recounts
// a tuned block.
var TALK_METRICS_PX = 100;
var _talkMetrics = { key: '', metrics: null, fonts: null, byText: new Map() };
function talkCueMetrics(container, texts) {
  var key = subtitleFaceLanded + '\n' + texts.join('\n');
  if (_talkMetrics.key === key) return _talkMetrics.metrics;
  var known = _talkMetrics.fonts === subtitleFaceLanded ? _talkMetrics.byText : new Map();
  var fresh = texts.filter(function(text) { return !known.has(text); });
  var laid = {};
  if (fresh.length) {
    var probe = talkProbe(container, 'talk-metrics', 'talk-probe talk-probe--unbroken');
    probe.style.fontSize = TALK_METRICS_PX + 'px';
    Array.prototype.forEach.call(layOutCues(probe, fresh), function(cue, i) {
      var words = Array.prototype.map.call(cue.querySelectorAll('.fs-word'), function(w) { return w.getBoundingClientRect().width; });
      var whole = cue.firstChild ? cue.firstChild.getBoundingClientRect().width : 0;
      var inWords = words.reduce(function(a, b) { return a + b; }, 0);
      laid[i] = { words: words, space: words.length > 1 ? (whole - inWords) / (words.length - 1) : 0 };
    });
    probe.textContent = '';
  }
  // Rebuilt from this talk's texts alone, so the store never outgrows one talk.
  var byText = new Map();
  fresh.forEach(function(text, i) { byText.set(text, laid[i]); });
  var metrics = texts.map(function(text) {
    var m = byText.get(text) || known.get(text);
    byText.set(text, m);
    return m;
  });
  _talkMetrics = { key: key, metrics: metrics, fonts: subtitleFaceLanded, byText: byText };
  return metrics;
}

var _talkLinesCache = { key: '', lines: 0 };
function measureTalkLines(container, texts, textW, fontPx) {
  // The probe's words break differently in and out of fullscreen (the word
  // box rules in components.css), so a count is only good in the mode it was
  // made in.
  var fsMode = container.closest('#view-preview.fs-mode') ? 'f' : 'e';
  var key = fsMode + textW + '@' + fontPx + '#' + subtitleFaceLanded + '\n' + texts.join('\n');
  if (_talkLinesCache.key === key) return _talkLinesCache.lines;
  var bounds = lineCandidates(talkCueMetrics(container, texts), fontPx, textW, TALK_METRICS_PX);
  var lines = bounds.floor;
  if (bounds.candidates.length) {
    var probe = talkProbe(container, 'talk-probe', 'talk-probe');
    probe.style.width = textW + 'px';
    probe.style.fontSize = fontPx + 'px';
    var cues = layOutCues(probe, bounds.candidates.map(function(i) { return texts[i]; }));
    var heights = Array.prototype.map.call(cues, function(c) { return c.getBoundingClientRect().height; });
    probe.textContent = '';
    lines = Math.max(lines, linesFromHeights(heights, fontPx, BURN_GEOMETRY));
  }
  _talkLinesCache = { key: key, lines: lines };
  return lines;
}

// --- Fullscreen overlay: the size line (#fs-subs-max) ---
// While the band is sized, the talk's tallest block at the current font
// stands behind it, so the size is chosen for every cue, not the one shown.
function fsSizing() {
  var view = document.getElementById('view-preview');
  return !!(view && view.hasAttribute('data-subs-sizing'));
}

// Writes --fs-max-h on the player container and returns the talk's line
// count, which the drag reads as its slope (js/preview_resizers.js,
// fsTalkBand). It returns 0 when there is nothing to count: with no cues it
// removes the property, so the layer falls back to the band on screen; outside
// the overlay layout, or with a band it cannot measure, it leaves it as it was.
function layoutFsTalkBand() {
  var view = document.getElementById('view-preview');
  if (!view || !view.classList.contains('fs-mode') || view.getAttribute('data-fs-layout') === 'below') return 0;
  var container = view.querySelector('.player-container');
  var overlay = document.getElementById('subtitle-overlay');
  if (!container || !overlay) return 0;
  var texts = talkCueTexts();
  if (!texts.length) { container.style.removeProperty('--fs-max-h'); return 0; }
  var cs = getComputedStyle(overlay);
  var font = parseFloat(cs.fontSize);
  var padL = parseFloat(cs.paddingLeft), padR = parseFloat(cs.paddingRight);
  var padTop = parseFloat(cs.paddingTop), padBottom = parseFloat(cs.paddingBottom);
  var textW = overlay.getBoundingClientRect().width - padL - padR;
  if (!(font > 0) || !(textW > 0)) return 0;
  var lines = measureTalkLines(container, texts, textW, font);
  // The floor is the cue laid out at this font, not overlay.offsetHeight: a
  // gap holds that at the font of the cue before it, and a shrinking line
  // would stay behind the hand. A gap has nothing to keep the line above.
  var text = overlay.firstElementChild;
  var drawnH = text ? padTop + text.getBoundingClientRect().height + padBottom : 0;
  container.style.setProperty('--fs-max-h', fsMaxBandPx({
    lines: lines, fontPx: font, padTop: padTop, padBottom: padBottom,
    bandH: drawnH, videoH: parseFloat(cs.maxHeight),
  }, BURN_GEOMETRY) + 'px');
  return lines;
}
// A held drag outlives a window resize or rotation: the line is re-laid at
// the new video box instead of waiting for the next move.
window.addEventListener('resize', function() { if (fsSizing()) layoutFsTalkBand(); });

function belowStoredScale() {
  var v = parseFloat(document.documentElement.style.getPropertyValue('--fs-below-scale'));
  return isFinite(v) && v > 0 ? v : 1;
}

function layoutBelowBand() {
  var view = document.getElementById('view-preview');
  var container = view && view.querySelector('.player-container');
  if (!container) return;
  var W = container.clientWidth, H = container.clientHeight;
  if (!W || !H) return;
  var g = BURN_GEOMETRY;
  var texts = talkCueTexts();
  var band = belowLayout(W, H, belowStoredScale(), function(fontPx, textW) {
    return texts.length ? measureTalkLines(container, texts, textW, fontPx) : null;
  }, g);
  var props = belowBandProps(band.lines, band.font, W, g);
  Object.keys(props).forEach(function(name) { view.style.setProperty(name, props[name]); });
  view.dataset.belowLines = String(band.lines);
  if (view.hasAttribute('data-fs-frame')) paintFrameSize(band.font / belowFontPx(W, H, 1, g));
  recordBelowBox();
}

// The size as drawn, which is the size the render gets: a size past the
// band's cap is drawn at the cap, and burned at it too.
function paintFrameSize(scale) {
  var label = document.getElementById('fs-frame-size');
  if (label) t('frame.size', { n: Math.round(scale * 100) }).paint(label);
}

// Kept for the render that copies this layout (js/burn_below.js): the frame it
// asks for is the box this screen's fullscreen really gives the player.
function recordBelowBox() {
  var view = document.getElementById('view-preview');
  var container = view && view.querySelector('.player-container');
  if (!container || view.hasAttribute('data-share')) return;
  if (!belowBoxIsFinal({
    fsMode: view.classList.contains('fs-mode'),
    layout: view.getAttribute('data-fs-layout'),
    framed: view.hasAttribute('data-fs-frame'),
    hasNativeFullscreen: !!(view.requestFullscreen || view.webkitRequestFullscreen),
    nativeIsOn: fsEl() === view,
  })) return;
  var storage = null;
  try { storage = window.localStorage; } catch (_) {}
  writeBelowBox(storage, container.clientWidth, container.clientHeight);
}

// Called at every look of the render loop: re-lays the band only when what it is
// measured from has changed (screen, scale, font, the cues or their edits).
var _belowLaidOut = '';
function layoutBelowBandIfStale() {
  var lang = previewState.srtLang || 'uk';
  var edits = (previewState.edits && previewState.edits[lang]) || {};
  var editSig = 0;
  for (var k in edits) editSig += 1 + String(edits[k]).length;
  // The player container, not the window: the band is laid out from it, and
  // in the frame preview it changes shape while the window stays as it is.
  var container = document.querySelector('#view-preview .player-container');
  var key = (container ? container.clientWidth + 'x' + container.clientHeight : '')
    + '*' + belowStoredScale() + '#' + subtitleFaceLanded
    + '|' + lang + '|' + ((previewState.subtitles || []).length) + '|' + editSig;
  if (key === _belowLaidOut) return;
  _belowLaidOut = key;
  layoutBelowBand();
}

// --- The embedded subtitle block, once tuned ---
// Writes --preview-subs-block-h on #view-preview: the talk's tallest cue at
// the block's own letters, so the list under the video holds still from cue
// to cue. The render loop never writes it, so it is laid out wherever what it
// is measured from changes. Returns the talk's line count, which the embedded
// handle reads as its slope (js/preview_resizers.js, embeddedTalkLines).
function layoutEmbeddedBlock() {
  var view = document.getElementById('view-preview');
  var overlay = document.getElementById('subtitle-overlay');
  if (!view || !overlay || view.classList.contains('fs-mode') || !overlay.clientWidth) return 0;
  var texts = view.getAttribute('data-subs-tuned') === '1' ? talkCueTexts() : [];
  if (!texts.length) { view.style.removeProperty('--preview-subs-block-h'); return 0; }
  var cs = getComputedStyle(overlay);
  var font = parseFloat(cs.fontSize);
  // The unrounded width: clientWidth can round up past the text box, and a
  // probe wider than the box counts one line short of what a cue takes.
  var textW = overlay.getBoundingClientRect().width
    - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)
    - parseFloat(cs.borderLeftWidth) - parseFloat(cs.borderRightWidth);
  var lines = measureTalkLines(overlay.parentNode, texts, textW, font);
  var h = parseFloat(cs.paddingTop) + lines * BURN_GEOMETRY.lineAdvance * font + parseFloat(cs.paddingBottom)
    + parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth);
  view.style.setProperty('--preview-subs-block-h', Math.ceil(h) + 'px');
  // A gap's hold is the last cue's height, taller than the block once the
  // block shrinks under it, and only the next cue would let it go: the tuned
  // block's own height is what a gap holds anyway.
  overlay.style.removeProperty('height');
  return lines;
}

var _embeddedLaidOut = '';
function layoutEmbeddedBlockIfStale() {
  var view = document.getElementById('view-preview');
  var overlay = document.getElementById('subtitle-overlay');
  // An untouched block has no height of its own: a keystroke in the edit
  // list must not pay for the talk's count.
  if (!view || !overlay || view.getAttribute('data-subs-tuned') !== '1') { _embeddedLaidOut = ''; return; }
  if (view.classList.contains('fs-mode')) return;
  var key = overlay.clientWidth
    + '*' + document.documentElement.style.getPropertyValue('--preview-subs-scale') + '#' + subtitleFaceLanded
    + '|' + previewState.talkId + '/' + previewState.videoSlug + '|' + (previewState.srtLang || 'uk')
    + '|' + talkCueTexts().join('\n');
  if (key === _embeddedLaidOut) return;
  _embeddedLaidOut = key;
  layoutEmbeddedBlock();
}
window.addEventListener('resize', layoutEmbeddedBlockIfStale);
// The block's own width can change with no window resize: a classic scrollbar
// appearing once the list renders narrows it. Its height changes with every
// cue, which only the width can make stale.
function observeEmbeddedBlockWidth() {
  var overlay = document.getElementById('subtitle-overlay');
  if (!overlay || !window.ResizeObserver) return;
  var lastW = -1;
  new ResizeObserver(function() {
    if (overlay.clientWidth === lastW) return;
    lastW = overlay.clientWidth;
    layoutEmbeddedBlockIfStale();
  }).observe(overlay);
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', observeEmbeddedBlockWidth);
else observeEmbeddedBlockWidth();

// True between the synchronous .fs-mode add and the requestFullscreen
// promise resolving — used by syncFsMode to avoid clearing our class on
// a foreign fullscreenchange (e.g. a Vimeo iframe going FS and back)
// when we never had native fullscreen of our own.
let SY_CSS_ONLY_FS = false;
// What the last toggle asked for. requestFullscreen settles after the toggle
// returns, so a toggle back can come first; the late entry must then be
// undone, not adopted.
let SY_FS_WANTED = false;

const fsEl = () => document.fullscreenElement
  || document.webkitFullscreenElement
  || document.mozFullScreenElement
  || document.msFullscreenElement;

// layout: 'below' puts the subtitles in a band under the video
// (layoutBelowBand); anything else is the overlay layout the burn reproduces.
SPA.toggleFullscreen = function(layout) {
  var el = document.getElementById('view-preview');
  if (!el) return;
  // F, Shift+F and a double click mean fullscreen; the frame preview wears
  // its class but has its own ways out (Done, Cancel, Escape, leaving the page).
  if (el.hasAttribute('data-fs-frame')) return;
  if (el.hasAttribute('data-share')) { toggleShareNative(el); return; }
  var nativeIsOn = fsEl() === el;
  var cssIsOn = el.classList.contains('fs-mode');

  if (nativeIsOn || cssIsOn) {
    if (fsEl()) {
      try {
        if (document.exitFullscreen) document.exitFullscreen();
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
      } catch (e) {
        console.warn('[fs] exitFullscreen failed:', e);
      }
    }
    el.classList.remove('fs-mode');
    document.body.classList.remove('sy-fs-active');
    SY_CSS_ONLY_FS = false;
    SY_FS_WANTED = false;
    return;
  }

  // Add the .fs-mode class SYNCHRONOUSLY: we can't wait for
  // fullscreenchange — Safari fires only the webkit-prefixed variant and
  // headless browsers may not fire it at all. Without this the overlay
  // would render at the embedded base 32px font until (or unless) the
  // event arrives.
  if (layout === 'below') el.setAttribute('data-fs-layout', 'below');
  else el.removeAttribute('data-fs-layout');
  el.classList.add('fs-mode');
  document.body.classList.add('sy-fs-active');
  if (layout === 'below') layoutBelowBand();
  SY_CSS_ONLY_FS = true;
  SY_FS_WANTED = true;

  var reqFn = el.requestFullscreen || el.webkitRequestFullscreen;
  if (!reqFn) return;
  var req;
  try { req = reqFn.call(el); }
  catch (e) {
    console.warn('[fs] requestFullscreen threw synchronously:', e);
    return;
  }
  if (req && typeof req.then === 'function') {
    req.then(function() { SY_CSS_ONLY_FS = false; },
             function(e) { console.warn('[fs] requestFullscreen rejected — CSS fallback active:', e); });
  } else {
    SY_CSS_ONLY_FS = false;
  }
};

function syncFsMode() {
  var el = document.getElementById('view-preview');
  if (!el) return;
  // The player's own fullscreen button fires this too; the frame preview was
  // never the browser's fullscreen and has nothing to follow.
  if (el.hasAttribute('data-fs-frame')) return;
  if (el.hasAttribute('data-share')) {
    if (!fsEl()) SY_FS_WANTED = false;
    paintShareNative();
    return;
  }
  var native = fsEl();
  if (native === el && !SY_FS_WANTED) {
    try {
      if (document.exitFullscreen) document.exitFullscreen();
      else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
    } catch (e) {
      console.warn('[fs] exitFullscreen failed:', e);
    }
    return;
  }
  if (native === el) {
    el.classList.add('fs-mode');
    document.body.classList.add('sy-fs-active');
    SY_CSS_ONLY_FS = false;
    // A window already as large as the screen is not laid out again on
    // entering, so the band's own layout would never see the settled box.
    recordBelowBox();
  } else if (!native && el.classList.contains('fs-mode') && !SY_CSS_ONLY_FS) {
    el.classList.remove('fs-mode');
    document.body.classList.remove('sy-fs-active');
    SY_FS_WANTED = false;
  }
}
['fullscreenchange', 'webkitfullscreenchange', 'mozfullscreenchange', 'MSFullscreenChange']
  .forEach(ev => document.addEventListener(ev, syncFsMode));

// --- The frame preview: fullscreen-below in a box (js/burn_below.js) ---
// A render with the subtitles below the picture can be ordered for another
// screen than this one. The frame is tried on here: #view-preview wears the
// fullscreen class and the below layout, boxed to the frame's shape by
// components.css ([data-fs-frame]), so the band, the player and the size line
// are the real ones. It is a modal, not a fullscreen — see fsFramed()'s callers.
var fsFrameDraft = null;   // {frame, scale} while the preview is open
var fsFrameInerted = [];   // what the preview put out of reach, to give back

function fsFramed() {
  var view = document.getElementById('view-preview');
  return !!view && view.hasAttribute('data-fs-frame');
}

function paintFramePreview() {
  var view = document.getElementById('view-preview');
  var layer = document.getElementById('fs-frame-layer');
  var chips = document.getElementById('fs-frame-chips');
  if (!view || !layer || !chips || !fsFrameDraft) return;
  var render = burnBelowRenderFor(fsFrameDraft);
  var wh = parseBurnFrame(render.frame);
  view.style.setProperty('--fs-frame-aspect', String(wh[0] / wh[1]));
  showBelowScale(render.scale);
  // What "this screen" comes to is said on its chip; the others are their own
  // names. Built once and then repainted in place: a rebuilt chip would drop
  // the keyboard's focus on every choice.
  var screenName = burnBelowRenderFor({ frame: 'screen', scale: null }).frameName;
  if (!chips.firstChild) {
    burnFrameChoices().forEach(function(id) {
      var chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'fs-frame-chip';
      chip.dataset.frame = id;
      chip.addEventListener('click', function() {
        if (!fsFrameDraft) return;
        fsFrameDraft.frame = id;
        paintFramePreview();
      });
      chips.appendChild(chip);
    });
  }
  Array.prototype.forEach.call(chips.children, function(chip) {
    var id = chip.dataset.frame;
    chip.setAttribute('aria-pressed', String(id === fsFrameDraft.frame));
    paintText(chip, id === 'screen' ? t('frame.chip_screen', { label: t('export.below_screen'), name: screenName }) : id);
  });
  // The chips wrap on a narrow window, so the bar's height is measured, and
  // the frame is boxed under whatever it came to.
  var bar = layer.querySelector('.fs-frame-bar');
  view.style.setProperty('--fs-frame-bar-h', (bar ? bar.offsetHeight : 0) + 'px');
  layoutBelowBand();
}

SPA.openFramePreview = function() {
  var view = document.getElementById('view-preview');
  var layer = document.getElementById('fs-frame-layer');
  if (!view || !layer || view.classList.contains('fs-mode')) return;
  var choice = burnBelowChoice();
  fsFrameDraft = { frame: choice.frame, scale: choice.scale };
  // The attributes before the class: what follows the class (the cursor's
  // idle shield, the touch exit) reads them to stay out of a preview.
  view.setAttribute('data-fs-layout', 'below');
  view.setAttribute('data-fs-frame', '');
  view.classList.add('fs-mode');
  document.body.classList.add('sy-fs-frame');
  layer.hidden = false;
  // The scrim stops a pointer; this stops the keyboard and a screen reader
  // from walking into the page under it. Only what was reachable is noted,
  // so closing gives back exactly that.
  fsFrameInerted = Array.prototype.filter.call(document.body.children, function(el) {
    return el !== layer && el !== view && !el.inert && !/^(SCRIPT|STYLE|LINK|TEMPLATE)$/.test(el.tagName);
  });
  fsFrameInerted.forEach(function(el) { el.inert = true; });
  paintFramePreview();
  // The keyboard starts on the frame in use.
  var pressed = layer.querySelector('.fs-frame-chip[aria-pressed="true"]');
  if (pressed) pressed.focus();
};

// keep: true for Done, false for Cancel and Escape.
SPA.closeFramePreview = function(keep) { leaveFramePreview(keep, true); };

// toMenu: back into the download menu it was opened from — unless it is being
// closed because the page under it is going away.
function leaveFramePreview(keep, toMenu) {
  var view = document.getElementById('view-preview');
  var layer = document.getElementById('fs-frame-layer');
  if (!view || !fsFrameDraft) return;
  if (keep) keepBurnBelow(fsFrameDraft);
  fsFrameDraft = null;
  view.classList.remove('fs-mode');
  view.removeAttribute('data-fs-frame');
  view.removeAttribute('data-fs-layout');
  view.style.removeProperty('--fs-frame-aspect');
  view.style.removeProperty('--fs-frame-bar-h');
  document.body.classList.remove('sy-fs-frame');
  if (layer) layer.hidden = true;
  fsFrameInerted.forEach(function(el) { el.inert = false; });
  fsFrameInerted = [];
  restoreBelowScale();
  updateExportUi();
  if (!toMenu) return;
  // Back to where it was opened from: the row now says what was chosen, and
  // the two "create" items are one step away. After this turn, not in it: the
  // click on Done is still on its way to the document, where it counts as a
  // click outside the menu and would close it again.
  setTimeout(function() {
    var menu = document.getElementById('export-menu');
    var button = document.getElementById('btn-export');
    if (!menu || !button || button.disabled || fsFramed() || !view.classList.contains('active')) return;
    if (menu.hidden) toggleExportMenu();
    var opener = document.getElementById('btn-burn-frame');
    if (opener) opener.focus();
  }, 0);
}

(function() {
  var view = document.getElementById('view-preview');
  if (!view) return;
  // The size line reports here instead of storing the device's own size
  // (js/preview_resizers.js): `scale` null means "follow the device again".
  view.addEventListener('sy:fs-frame-scale', function(e) {
    if (!fsFrameDraft) return;
    fsFrameDraft.scale = e.detail.scale;
    paintFramePreview();
  });
  window.addEventListener('resize', function() { if (fsFrameDraft) paintFramePreview(); });
  // The frame is the preview view itself; over any other page it would be a
  // box of nothing with a toolbar, and over another talk's, that talk in the
  // frame of this one's draft.
  window.addEventListener('hashchange', function() { leaveFramePreview(false, false); });
})();

// Escape out of CSS-only fullscreen (native Esc is handled by the browser).
document.addEventListener('keydown', function(e) {
  if (e.key !== 'Escape') return;
  var el = document.getElementById('view-preview');
  // Spent here: the download menu and the fragment panel listen for Escape
  // too, and one press must not close them along with the preview.
  if (el && el.hasAttribute('data-fs-frame')) { e.preventDefault(); SPA.closeFramePreview(false); return; }
  // A share link has no page behind its fullscreen to go back to.
  if (el && el.hasAttribute('data-share')) return;
  if (el && el.classList.contains('fs-mode') && !document.fullscreenElement) {
    el.classList.remove('fs-mode');
    document.body.classList.remove('sy-fs-active');
    SY_FS_WANTED = false;
  }
});

// Fullscreen cursor auto-hide (js/cursor_idle.js). It follows the .fs-mode
// class itself rather than every path that flips it (toggleFullscreen,
// syncFsMode, the Escape handler above). A touch screen has no cursor to hide,
// and there the shield would only swallow the tap meant for the player.
// The touch-screen counterpart (js/touch_fs_chrome.js): where the shield is
// off for want of hover, the scale grip and the exit button fade on their own.
// Which of the two a screen gets is fsTouchInput's to say.
var fsTouchInput = (function() {
  var hover = window.matchMedia ? window.matchMedia('(hover: hover)') : null;
  var input = createFsTouchInput({ hoverMatches: function() { return !hover || hover.matches; } });
  var followers = [];
  function changed() { followers.forEach(function(fn) { fn(); }); }
  // In the capture phase, so a press that turns the screen is counted before
  // the control it lands on acts: a tap on a fullscreen button enters the
  // touch screen's fullscreen.
  window.addEventListener('pointerdown', function(e) { if (input.press(e.pointerType)) changed(); }, true);
  if (hover && hover.addEventListener) hover.addEventListener('change', changed);
  return { touch: input.touch, follow: function(fn) { followers.push(fn); } };
})();

var fsTouchChrome = (function() {
  var view = document.getElementById('view-preview');
  var exitBtn = document.getElementById('fs-exit');
  if (!view || !exitBtn) return null;
  var chrome = createTouchFsChrome({
    idleMs: FS_TOUCH_IDLE_MS,
    setTimer: function(fn, ms) { return setTimeout(fn, ms); },
    clearTimer: function(id) { clearTimeout(id); },
    onChange: function(state) { view.dataset.touchFs = state; },
  });
  function follow() {
    if (fsTouchInput.touch() && view.classList.contains('fs-mode') && !fsFramed()) chrome.enter();
    else chrome.exit();
  }
  new MutationObserver(follow).observe(view, { attributes: true, attributeFilter: ['class'] });
  fsTouchInput.follow(follow);
  follow();
  exitBtn.addEventListener('click', function() {
    if (chrome.leavesOnExitTap()) SPA.toggleFullscreen();
  });
  // Not the exit button's own press: its click decides whether that tap only
  // brings it back, and a press that had already brought it back would leave.
  view.addEventListener('pointerdown', function(e) {
    if (!exitBtn.contains(e.target)) chrome.activity();
  });
  return chrome;
})();

var fsCursorIdle = (function() {
  var view = document.getElementById('view-preview');
  var shield = document.getElementById('fs-idle-shield');
  var mount = view && view.querySelector('.video-wrap');
  if (!view || !shield || !mount) return null;
  var clickPlayer = null;
  var beforeClick = null;
  // A click on the player leaves keyboard focus inside the iframe, where the
  // SPA's shortcuts go dead — and where a Vimeo menu may still be open.
  function playerHasFocus() {
    var focused = document.activeElement;
    return !!focused && focused.tagName === 'IFRAME' && view.contains(focused);
  }
  // WebKit's blur() on the frame blurs the control inside it but leaves the
  // frame focused, so the keys still go to the player; focusing the page's own
  // window is what moves them out there. Without a user gesture it does not
  // raise the browser window.
  function reclaimFocus() {
    if (playerHasFocus()) {
      document.activeElement.blur();
      window.focus();
    }
    paintKeysAway();
  }
  // While the player holds the keyboard the page hears no key at all, so a
  // mark pressed then would be lost without a trace: the capture dot shows a
  // faint ring for as long as that lasts.
  var captureDot = document.getElementById('fs-capture-dot');
  function paintKeysAway() {
    if (!captureDot) return;
    var away = view.classList.contains('fs-mode') && playerHasFocus();
    if (away) captureDot.setAttribute('data-keys-away', '');
    else captureDot.removeAttribute('data-keys-away');
  }
  function box() {
    return videoBox(shield.getBoundingClientRect(), view.style.getPropertyValue('--preview-aspect'));
  }
  var idle = createCursorIdle({
    idleMs: FS_CURSOR_IDLE_MS,
    vimeoMs: FS_VIMEO_MODE_MS,
    doublePressMs: FS_DOUBLE_PRESS_MS,
    now: function() { return Date.now(); },
    setTimer: function(fn, ms) { return setTimeout(fn, ms); },
    clearTimer: function(id) { clearTimeout(id); },
    onChange: function(state) {
      var wasVimeo = shield.dataset.state === 'vimeo';
      shield.dataset.state = state;
      if (wasVimeo && state === 'visible' && idle.menuMayBeOpen()) {
        // Back by timeout. A menu above a pointer resting on the bar is out
        // of reach under the shield anyway; taking focus closes it, and the
        // next click on a menu button is seen again. :hover settles only
        // once the shield has been laid out under the pointer.
        setTimeout(function() {
          if (shield.dataset.state === 'visible' && !shield.matches(':hover')) reclaimFocus();
        }, FS_HOVER_SETTLE_MS);
      }
      // Idle over the shield, nobody is using the player: the keys are the
      // page's again. Not while the pointer rests on Vimeo's bar.
      if (state === 'hidden' && shield.matches(':hover')) reclaimFocus();
    },
    onSeal: function(sealed) {
      if (sealed) shield.setAttribute('data-sealed', '');
      else shield.removeAttribute('data-sealed');
    },
    onVideoClick: function() {
      var player = previewState.player;
      if (!player) return;
      clickPlayer = player;
      beforeClick = player.getPaused();
      beforeClick.then(function(paused) { if (paused) player.play(); else player.pause(); });
    },
    // Restore what the first click changed from, rather than toggle again: the
    // player answers getPaused() over postMessage, and a quick second press
    // can read the state from before the first toggle landed.
    onVideoDoubleClick: function(toggled) {
      var player = clickPlayer;
      if (toggled && player && player === previewState.player && beforeClick) {
        beforeClick.then(function(paused) { if (paused) player.pause(); else player.play(); });
      }
      SPA.toggleFullscreen();
    },
  });
  function follow() {
    // Not in the frame preview: its toolbar needs the pointer, and with the
    // shield off the player takes its own clicks.
    if (!fsTouchInput.touch() && view.classList.contains('fs-mode') && !fsFramed()) {
      idle.enter();
      if (shield.dataset.state === 'off' || !shield.dataset.state) reclaimFocus();
      shield.dataset.state = idle.state();
    } else {
      idle.exit();
      shield.dataset.state = 'off';
    }
    paintKeysAway();
  }
  new MutationObserver(follow).observe(view, { attributes: true, attributeFilter: ['class'] });
  fsTouchInput.follow(follow);
  follow();
  shield.addEventListener('pointermove', function(e) { idle.pointerMove(e.screenX, e.screenY); });
  // The scale handle lies over the shield and captures the pointer through a
  // drag; unseen, those moves would let the cursor (and the handle) hide
  // under the hand.
  var subsHandle = document.getElementById('fs-subs-resize');
  if (subsHandle) {
    subsHandle.addEventListener('pointermove', function(e) { idle.pointerMove(e.screenX, e.screenY); });
    // A fast pointer can go from the handle into the player without an event
    // on the strip of shield between them.
    subsHandle.addEventListener('pointerleave', function(e) {
      if (e.relatedTarget && mount.contains(e.relatedTarget)) idle.leaveToPlayer();
    });
  }
  shield.addEventListener('pointerleave', function(e) {
    if (e.relatedTarget && mount.contains(e.relatedTarget)) idle.leaveToPlayer();
  });
  // The mount itself is the page's: a YouTube player is boxed inside it.
  view.addEventListener('pointermove', function(e) {
    if (e.target === mount || !mount.contains(e.target)) idle.backOnPage();
  });
  // A click in the hole takes focus into the player: that is how Vimeo's
  // menus open. Focus leaving the window for another app does not count.
  window.addEventListener('blur', function() {
    var since = Date.now();
    paintKeysAway();
    setTimeout(function() {
      if (playerHasFocus()) idle.focusedIntoPlayer(since);
      paintKeysAway();
    }, FS_FOCUS_SETTLE_MS);
  });
  window.addEventListener('focus', paintKeysAway);
  function playerEvent() {
    idle.playerEvent();
    // A button, a menu choice, the keyboard or the SPA's own pause: whatever
    // menu was open is past use. Taking focus back lets the next click on a
    // menu button be seen.
    var state = shield.dataset.state;
    if (state !== 'off' && state !== 'vimeo') reclaimFocus();
  }
  document.addEventListener('pointerdown', function(e) {
    if (e.target !== shield) {
      // The handle is the page's, like the shield: a press on it takes the
      // keys back from the player and closes a menu left open there.
      if (e.target === subsHandle) reclaimFocus();
      idle.wake();
      return;
    }
    var videoPress = isVideoPress({
      onShield: true, pointerType: e.pointerType, button: e.button, ctrlKey: e.ctrlKey,
      x: e.clientX, y: e.clientY, box: box(),
    });
    var menuMaybe = playerHasFocus() && idle.menuMayBeOpen();
    reclaimFocus();
    // Taking focus from the player closes its menus. With one maybe open under
    // the shield, that is all the press does, like a click beside a menu.
    if (videoPress && menuMaybe) idle.focusPress();
    else if (videoPress) idle.videoPress();
    else idle.wake();
  });
  return { playerEvent: playerEvent };
})();

// --- Edit-field input guards ---
// Both editing surfaces are contenteditable: `.edited` in the preview edit list
// and `.cell-text` in the review grid. A line break in either is damage (a block
// and a transcript paragraph are single-line), and rich paste carries NBSP and
// smart quotes. Delegated at the document, capture phase: the grid builds
// `.cell-text` in two places, and SyncPlayer's own Enter guard runs only while
// the video panel is open.

// The review grid's editable column follows the user's column choice
// (?right=<lang>, the header dropdown, or the first available final SRT
// language) -- it is NOT always Ukrainian. Hardcoding 'uk' here would force
// Ukrainian typography onto English or Hindi text and edit_sync would commit
// the corruption upstream.
function reviewRightLang() {
  if (typeof reviewState === 'undefined' || !reviewState) return 'uk';
  var lang = reviewState.mode === 'srt' ? reviewState.srtRightLang : reviewState.rightLang;
  return lang || 'uk';
}

// Language of the surface the event landed on.
function editFieldLang(el) {
  if (el.matches('.cell-text')) return reviewRightLang();
  return (typeof previewState !== 'undefined' && previewState && previewState.srtLang) || 'uk';
}

function isEditField(el) {
  return !!(el && el.matches && (el.matches('.cell-text') || el.matches('.edited')));
}

document.addEventListener('keydown', function(e) {
  if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
  // The preview cell keeps its own handler (it also resumes the player); this
  // one exists for the review grid, where nothing unconditional blocked Enter.
  if (!e.target || !e.target.matches || !e.target.matches('.cell-text')) return;
  e.preventDefault();
  e.target.blur();
}, true);

// Typography is applied WHILE TYPING, under the caret: waiting for blur reads
// as the field ignoring you. Whitespace is deliberately NOT touched here --
// `.cell-text` is not `white-space: pre-wrap`, so folding the NBSP
// contenteditable injects for a just-typed trailing space would collapse it on
// screen and the field would look dead. Space folding, run collapsing and
// trimming stay on the store-read and focusout paths, which run once the caret
// is out of play. sanitizeLiveText also holds back the hyphen-as-dash rule
// until a real space follows, so `будь-` does not become `будь–` before the
// user gets to type `хто`.

// Plain-text offset of the caret within `el`, or null when it is elsewhere.
function caretOffsetIn(el) {
  var sel = window.getSelection();
  if (!sel || !sel.rangeCount) return null;
  var r = sel.getRangeAt(0);
  if (!el.contains(r.endContainer)) return null;
  var pre = document.createRange();
  pre.selectNodeContents(el);
  pre.setEnd(r.endContainer, r.endOffset);
  return pre.toString().length;
}

// (node, offset) for a plain-text offset within `el`.
function textPositionAt(el, target) {
  var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
  var node, last = null, seen = 0;
  while ((node = walker.nextNode())) {
    var len = node.nodeValue.length;
    if (seen + len >= target) return { node: node, offset: target - seen };
    seen += len;
    last = node;
  }
  return last ? { node: last, offset: last.nodeValue.length } : null;
}

function setCaretOffset(el, offset) {
  var pos = textPositionAt(el, offset);
  if (!pos) return;
  var r = document.createRange();
  r.setStart(pos.node, pos.offset);
  r.collapse(true);
  var sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(r);
}

function applyLiveTypography(el, lang) {
  var raw = el.textContent;
  var clean = sanitizeLiveText(raw, lang);
  if (clean === raw) return;

  var caret = caretOffsetIn(el);
  // Replace only what actually differs, so the edit is one small command
  // instead of a whole-node rewrite.
  var start = 0;
  var max = Math.min(raw.length, clean.length);
  while (start < max && raw.charAt(start) === clean.charAt(start)) start++;
  var endRaw = raw.length;
  var endClean = clean.length;
  while (endRaw > start && endClean > start &&
         raw.charAt(endRaw - 1) === clean.charAt(endClean - 1)) { endRaw--; endClean--; }

  var replacement = clean.slice(start, endClean);
  var from = textPositionAt(el, start);
  var to = textPositionAt(el, endRaw);
  var applied = false;
  if (from && to) {
    var range = document.createRange();
    range.setStart(from.node, from.offset);
    range.setEnd(to.node, to.offset);
    var sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    // execCommand goes through the browser's own editing pipeline, so the
    // undo stack survives; a textContent rewrite would flatten it on every
    // converted character.
    applied = replacement
      ? document.execCommand('insertText', false, replacement)
      : document.execCommand('delete');
  }
  if (!applied) el.textContent = clean;
  // The caret is placed from the transformed head rather than left where the
  // command dropped it: a rule can shorten text BEFORE the caret (the space
  // before an ellipsis), which would otherwise pull the caret backwards.
  if (caret !== null) setCaretOffset(el, sanitizeLiveText(raw.slice(0, caret), lang).length);
}

document.addEventListener('input', function(e) {
  // isComposing: never rewrite mid-IME, it cancels the composition.
  if (!isEditField(e.target) || e.isComposing) return;
  applyLiveTypography(e.target, editFieldLang(e.target));
}, true);

document.addEventListener('paste', function(e) {
  if (!isEditField(e.target) || !e.clipboardData) return;
  // Invisible cleanup and flattened breaks ONLY: a pasted fragment has no
  // caret context, so the field-level trim would eat an intended leading
  // space and quote resolution would open a quote that must close. The
  // store-level sanitize on the input event this insert fires finishes the
  // job. Sanitize BEFORE preventDefault: if anything here throws (e.g. the
  // sanitizer failed to load), the native paste proceeds instead of the
  // event being swallowed with nothing inserted.
  var clean;
  try {
    clean = sanitizePastedText(e.clipboardData.getData('text/plain'));
  } catch (err) {
    return;
  }
  e.preventDefault();
  document.execCommand('insertText', false, clean);
}, true);

// The store is sanitized on read, so the field can briefly show what was typed
// -- straight quotes, an em dash -- while the store already holds the corrected
// form. Reconcile the visible text once focus leaves, where moving the caret
// costs nothing. focusout (not blur) because it bubbles to the document.
// Known tradeoff: a programmatic textContent write resets the browser's undo
// stack for the field. Accepted -- every alternative (re-render from the
// store) resets it too, and the store itself is always correct.
document.addEventListener('focusout', function(e) {
  var el = e.target;
  if (!isEditField(el)) return;
  var clean = sanitizeEditedText(el.innerText, editFieldLang(el));
  if (el.innerText !== clean) el.textContent = clean;
});

// === Typo hints ===
// Underlines words that neither a Ukrainian dictionary nor this project's own
// vocabulary knows. Both live in a worker (js/typo_worker.js), started by the
// first text there is to judge: the hints are on for everyone, and whoever only
// watches must not pay for the dictionary. It is terminated when they go off.
//
// Nothing here touches the DOM. The CSS Custom Highlight API paints ranges
// over the text as it stands, so the caret, the undo stack and the innerText
// the edit store reads are all left exactly as they were — which is the only
// reason this can run inside a live contenteditable at all.
var typoWorker = null;
var typoSeq = 0;
var typoScanTimer = null;
var typoObserver = null;
// The fields the outstanding request was built from, held so the reply can be
// matched back to the very elements whose text was measured — and the text as
// it was measured, because that is what the offsets in the reply describe.
var typoFieldsInFlight = [];
var typoTextsInFlight = [];
// The request whose spans are currently on screen. Equal to typoSeq once the
// paint has caught up with the text; behind it while a scan is in flight.
var typoPaintedSeq = 0;

function typoHintsSupported() {
  return typeof CSS !== 'undefined' && !!CSS.highlights && typeof Highlight !== 'undefined';
}

// `.edited` is two different things: the preview's editable line, and a STATE
// class the review grid puts on the whole cell once it has been edited. Asking
// for contenteditable as well keeps the state class out — otherwise a cell and
// the field inside it both answer, and the word underneath is painted twice.
//
// Ukrainian fields only: the review's right column can hold another language.
function typoFields() {
  return Array.prototype.filter.call(
    document.querySelectorAll('.cell-text[contenteditable], .edited[contenteditable]'),
    function(el) { return editFieldLang(el) === 'uk'; }
  );
}

// A Range over characters [start, end) of `el`'s text, walking its text nodes:
// contenteditable splits one visible line into several nodes as it is edited.
function textRange(el, start, end) {
  var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  var range = document.createRange();
  var pos = 0;
  var node;
  var open = false;
  while ((node = walker.nextNode())) {
    var len = node.nodeValue.length;
    if (!open && pos + len >= start) { range.setStart(node, start - pos); open = true; }
    if (open && pos + len >= end) { range.setEnd(node, end - pos); return range; }
    pos += len;
  }
  return null;
}

// The wrong-script spans currently on screen, each with the Range it is painted
// through, so the pointer can be matched back to the word it is over without
// asking the document where the caret would land.
var typoScriptMarks = [];

function paintTypoHints(fields, spansPerField) {
  var plain = [];
  var script = [];
  var letters = [];
  typoScriptMarks = [];
  for (var i = 0; i < fields.length; i++) {
    var spans = spansPerField[i] || [];
    for (var j = 0; j < spans.length; j++) {
      var span = spans[j];
      var r = textRange(fields[i], span.start, span.end);
      if (!r) continue;
      // `latin` rides along only on a hit that names a Latin letter — the one
      // kind of flag that carries a diagnosis rather than just an absence from
      // both sources.
      if (span.latin && span.latin.length) {
        script.push(r);
        typoScriptMarks.push({ range: r, latin: span.latin, lone: span.lone });
        // And the letters themselves: `T` and `Т` are the same shape, so only a mark
        // sitting ON the letter shows which one is Latin.
        span.latin.forEach(function(l) {
          var lr = textRange(fields[i], span.start + l.at, span.start + l.at + 1);
          if (lr) letters.push(lr);
        });
      } else {
        plain.push(r);
      }
    }
  }
  // Rebuilt whole rather than patched: a re-render replaces the cells, and a
  // Range still pointing at a detached node would paint nothing while keeping
  // the registry growing. Added one by one rather than spread as arguments —
  // a long transcript can produce more ranges than a call can take.
  // Registered last so it paints over the word-wide mark it sits inside.
  [['sy-typo', plain], ['sy-typo-script', script], ['sy-typo-letter', letters]].forEach(function(pair) {
    var highlight = new Highlight();
    pair[1].forEach(function(r) { highlight.add(r); });
    CSS.highlights.set(pair[0], highlight);
  });
  // The marks the tip was answering from are gone; re-answer from the pointer.
  refreshTypoTip();
}

function clearTypoHints() {
  typoScriptMarks = [];
  hideTypoTip();
  if (typoHintsSupported()) {
    CSS.highlights.delete('sy-typo');
    CSS.highlights.delete('sy-typo-script');
    CSS.highlights.delete('sy-typo-letter');
  }
}

// ---- the tip ----
// A word wearing a Latin lookalike reads as correct, so the underline alone
// finds nothing; the tip names the letter. It floats outside the editable text,
// positioned from the painted Range, so the edited document is never touched.

function hideTypoTip() {
  var tip = document.getElementById('typo-tip');
  // Only when showing: assigning `hidden = true` to a hidden element still
  // costs a style recalc — one per mousemove anywhere on the page.
  if (tip && !tip.hidden) tip.hidden = true;
}

function showTypoTip(mark) {
  var tip = document.getElementById('typo-tip');
  if (!tip) return;
  latinHintMessage(mark, t).paint(tip);
  tip.hidden = false;
  // Measured only once it is laid out, so the clamping below sees real numbers.
  var word = mark.range.getBoundingClientRect();
  var box = tip.getBoundingClientRect();
  var left = Math.min(
    Math.max(4, word.left + word.width / 2 - box.width / 2),
    Math.max(4, window.innerWidth - box.width - 4)
  );
  // Above the word by default; below it when there is no room, so the tip never
  // covers the very letters it is talking about.
  var above = word.top - box.height - 6;
  tip.style.left = left + 'px';
  tip.style.top = (above >= 4 ? above : word.bottom + 6) + 'px';
}

// Where the pointer last was inside an editable cell; null elsewhere or off
// the window. Every Range is replaced on the next paint, so the paint must be
// able to re-ask what the pointer is over: no mousemove comes while the writer
// types.
var typoPointer = null;

// The single answer to "should a tip be showing, and about what". Everything
// that can change that answer ends here: the pointer moving, the pointer
// leaving the window, a repaint, a view change.
//
// Scrolling and resizing are the known exception. They move the word out from
// under a still pointer without dispatching anything this can listen to
// cheaply, so between such an event and the next of the four above, a tip can
// sit beside its word rather than over it.
function refreshTypoTip() {
  // Two guards before any measuring: the hit test calls getClientRects(), which
  // forces layout, and a mousemove fires on every pixel across the whole page. A
  // pointer that is not over an editable cell cannot be over a marked word, and
  // with no marks there is nothing to be over. Both still HIDE — returning early
  // without hiding is what left a tip on screen that nothing could dismiss.
  if (!typoPointer || !typoScriptMarks.length) { hideTypoTip(); return; }
  var mark = typoMarkAt(typoPointer.x, typoPointer.y);
  if (mark) showTypoTip(mark); else hideTypoTip();
}

// Whether the pointer is INSIDE an editable cell — `closest`, not `matches`.
// The text of a cell does not always sit in it directly: Cmd+B is not blocked
// and leaves the whole line wrapped in a <b>, and from then on every pointer
// event over that text targets the wrapper. Asking only what the target IS lost
// the word permanently — the underline stayed and nothing ever explained it.
function isInsideEditField(el) {
  return !!(el && el.closest && el.closest('.cell-text, .edited'));
}

function typoMarkAt(x, y) {
  for (var i = 0; i < typoScriptMarks.length; i++) {
    var rects = typoScriptMarks[i].range.getClientRects();
    for (var j = 0; j < rects.length; j++) {
      var r = rects[j];
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return typoScriptMarks[i];
    }
  }
  return null;
}

// Every trigger funnels through here: a keystroke, a re-render, the worker
// becoming ready. One debounce, one full scan — the worker judges a whole talk
// in milliseconds, so there is nothing to gain from tracking which cell changed
// and a great deal of stale-element bookkeeping to lose.
function scheduleTypoScan() {
  if (!typoObserver) return;
  clearTimeout(typoScanTimer);
  typoScanTimer = setTimeout(function() {
    var fields = typoFields();
    // Nothing to judge: a skeleton while a talk loads, or a view without cells.
    // Giving up is right, but giving up quietly is not — the marks from the
    // previous screen still paint, and the tip goes on explaining text that has
    // been removed.
    if (!fields.length) { clearTypoHints(); return; }
    if (!typoWorker) {
      // A review left for another screen stays in the page. The worker asks for
      // this scan again once it is ready.
      if (fields.some(function(el) { return el.closest('.view.active'); })) startTypoWorker();
      return;
    }
    typoSeq++;
    typoFieldsInFlight = fields;
    // textContent, not innerText: the spans come back as offsets and are turned
    // into Ranges by walking the text nodes, which is exactly what textContent
    // concatenates. innerText is the RENDERED text — it drops the indentation
    // the cell markup carries — so measuring on one and painting on the other
    // slides every underline off its word.
    typoTextsInFlight = fields.map(function(el) { return el.textContent; });
    typoWorker.postMessage({ seq: typoSeq, texts: typoTextsInFlight });
  }, 200);
}

// Whether every field still holds the exact text its offsets were measured on.
function typoTextIsUnchanged() {
  if (typoFieldsInFlight.length !== typoTextsInFlight.length) return false;
  for (var i = 0; i < typoFieldsInFlight.length; i++) {
    if (typoFieldsInFlight[i].textContent !== typoTextsInFlight[i]) return false;
  }
  return true;
}

// The dictionary never arrived, or the worker died carrying it. Never stored:
// one failed request would then leave the hints off for good. But the switch
// goes off with them, because it has to say what is true: a click on it is then
// a click to try again. The next screen tries again by itself.
var typoFailed = false;
function typoWorkerFailed(why) {
  console.warn('typo hints: ' + why);
  typoFailed = true;
  stopTypoHints();
  renderPrefsMenu();
}

// The page's own copy: a full storage cannot keep the choice, and it holds for
// this visit all the same.
var typoHintsWanted = readPref(localStorage, 'typoHints');
function typoHintsOn() {
  return typoHintsSupported() && !typoFailed && typoHintsWanted;
}

function startTypoWorker() {
  typoWorker = new Worker('js/typo_worker.js');
  // A worker that died, its script unreachable offline, otherwise stays a
  // live-looking object that swallows every scan.
  typoWorker.onerror = function(e) {
    typoWorkerFailed('worker failed — ' + ((e && e.message) || e));
  };
  typoWorker.onmessage = function(e) {
    var msg = e.data || {};
    if (msg.failed) {
      // Offline, or the dictionary is missing. Stop rather than leave the user
      // waiting for underlines that will never come.
      typoWorkerFailed('dictionary unavailable — ' + msg.failed);
      return;
    }
    if (msg.ready) { scheduleTypoScan(); return; }
    // A reply for text the user has already typed past: its offsets no longer
    // describe what is on screen. The sequence number alone does not catch this —
    // it advances when a request is SENT, so an edit between send and reply leaves
    // the two equal. The edit has already scheduled the scan that replaces this.
    if (msg.seq !== typoSeq) return;
    if (!typoTextIsUnchanged()) return;
    paintTypoHints(typoFieldsInFlight, msg.spans);
    typoPaintedSeq = msg.seq;
  };
}

function startTypoHints() {
  if (typoObserver || !typoHintsOn()) return;
  typoObserver = new MutationObserver(scheduleTypoScan);
  ['review-grid', 'edit-list'].forEach(function(id) {
    var host = document.getElementById(id);
    if (host) typoObserver.observe(host, { childList: true, subtree: true });
  });
  scheduleTypoScan();
}

function stopTypoHints() {
  if (typoObserver) { typoObserver.disconnect(); typoObserver = null; }
  if (typoWorker) {
    // What went wrong with it before this can still be reported after it, and
    // would stop the worker that follows.
    typoWorker.onmessage = typoWorker.onerror = null;
    typoWorker.terminate();
    typoWorker = null;
  }
  clearTimeout(typoScanTimer);
  clearTypoHints();
}

function switchTypoHints(on) {
  typoFailed = false;
  typoHintsWanted = on;
  if (on) startTypoHints(); else stopTypoHints();
  renderPrefsMenu();
}

SPA.toggleTypoHints = function() {
  switchTypoHints(!typoHintsOn());
  writePref(localStorage, 'typoHints', typoHintsWanted);
};

// Switched in another tab.
window.addEventListener('storage', function(e) {
  if (e.key === PREFS.typoHints.key) switchTypoHints(readPref(localStorage, 'typoHints'));
});

// Bubble phase, after the capture-phase listener that rewrites typography: the
// hints must judge the text as it ends up, not as it was typed.
document.addEventListener('input', function(e) {
  if (isEditField(e.target)) scheduleTypoScan();
});

document.addEventListener('mousemove', function(e) {
  typoPointer = isInsideEditField(e.target) ? { x: e.clientX, y: e.clientY } : null;
  refreshTypoTip();
});

// Leaving the window is reported as a mouseout with no relatedTarget, and by no
// mousemove at all. Nothing else says it, so without this the last position
// outlives the pointer itself: the tip stays where the mouse used to be, and a
// later repaint can even raise one with the mouse off the page entirely.
document.addEventListener('mouseout', function(e) {
  if (e.relatedTarget) return;
  typoPointer = null;
  refreshTypoTip();
});

// A view change hides the grid without emptying it — no mutation, so no scan,
// so every mark stays valid while the cells they describe are off screen.
// Registered after the router's own hashchange listener, which therefore runs
// first: by the time this asks, the marks it measures are the ones the reader
// can actually see, and a hidden cell yields no rectangles to be over.
window.addEventListener('hashchange', refreshTypoTip);
window.addEventListener('hashchange', function() { if (typoFailed) switchTypoHints(true); });

// The list is rebuilt whenever the marker sync merges (seconds after a mark,
// while its comment is still being typed), so a comment field that had focus
// gets it back, caret and all, on the rebuilt row of the same marker.
function captureMarkerCommentFocus(list) {
  var el = document.activeElement;
  if (!el || !list.contains(el) || !el.classList.contains('comment')) return null;
  return { key: el.dataset.markerKey, start: el.selectionStart, end: el.selectionEnd };
}

function restoreMarkerCommentFocus(list, focus) {
  if (!focus) return;
  var inputs = list.querySelectorAll('.marker-item .comment');
  for (var i = 0; i < inputs.length; i++) {
    if (inputs[i].dataset.markerKey !== focus.key) continue;
    inputs[i].focus();
    try { inputs[i].setSelectionRange(focus.start, focus.end); } catch (_) {}
    return;
  }
}

// Removing the focused field fires blur, and a blur flushes the sync, whose
// merge rebuilds the list again: with a comment being typed that loops into a
// push every couple of seconds. A rebuild is not the reviewer leaving the field.
var markerListRebuilding = false;

function renderMarkers() {
  var list = document.getElementById('marker-list');
  var count = document.getElementById('marker-count');
  if (previewState.mode === 'marker') count.textContent = previewState.markers.length;
  if (!list) return;
  var focus = captureMarkerCommentFocus(list);
  markerListRebuilding = true;
  try {
    while (list.firstChild) list.removeChild(list.firstChild);
  } finally {
    markerListRebuilding = false;
  }
  var keysSeen = {};
  previewState.markers.forEach(function(m, i) {
    var li = document.createElement('li');
    li.className = 'marker-item';
    var rowTop = document.createElement('div');
    rowTop.style.cssText = 'display:flex;align-items:center;gap:8px;width:100%';
    var tcSpan = document.createElement('span');
    tcSpan.className = 'tc';
    tcSpan.textContent = m.tc;
    tcSpan.addEventListener('click', function() { SPA.seekTo(m.time); });
    var textSpan = document.createElement('span');
    textSpan.className = 'text';
    textSpan.textContent = m.text;
    rowTop.appendChild(tcSpan);
    rowTop.appendChild(textSpan);
    var rowBottom = document.createElement('div');
    rowBottom.style.cssText = 'display:flex;align-items:center;gap:4px';
    var input = document.createElement('input');
    input.className = 'comment';
    input.type = 'text';
    input.placeholder = 'comment...';
    input.value = m.comment || '';
    // Two marks taken at one moment (the player is paused after a mark) share
    // a time, so the key also counts which of them this is.
    var timeKey = String(m.time) + '|' + m.tc;
    keysSeen[timeKey] = (keysSeen[timeKey] || 0) + 1;
    input.dataset.markerKey = timeKey + '#' + keysSeen[timeKey];
    // Stored on every keystroke, not on change: a rebuild of the list in the
    // middle of typing redraws the field from the stored comment.
    input.addEventListener('input', function() { SPA.updateMarkerComment(i, input.value); });
    input.addEventListener('keydown', function(e) {
      if (e.key === 'Enter') { input.blur(); SPA.resumePlayer(); }
    });
    var del = document.createElement('span');
    del.className = 'del';
    del.textContent = '✕';
    del.addEventListener('click', function() { SPA.removeMarker(i); });
    rowBottom.appendChild(input);
    rowBottom.appendChild(del);
    li.appendChild(rowTop);
    li.appendChild(rowBottom);
    list.appendChild(li);
  });
  restoreMarkerCommentFocus(list, focus);
}

function renderEditList() {
  var list = document.getElementById('edit-list');
  var count = document.getElementById('marker-count');
  if (!list) return;
  var lang = previewState.srtLang || 'uk';
  var langEdits = (previewState.edits && previewState.edits[lang]) || {};
  var idxs = Object.keys(langEdits).map(Number).sort(function(a, b) { return a - b; });
  if (previewState.mode === 'edit') count.textContent = idxs.length;
  while (list.firstChild) list.removeChild(list.firstChild);
  var blocks = previewState.subtitles || [];
  idxs.forEach(function(idx) {
    var block = blocks[idx];
    if (!block) return;
    var li = document.createElement('li');
    li.className = 'edit-item';
    li.dataset.idx = String(idx);
    var tc = document.createElement('span');
    tc.className = 'tc';
    tc.textContent = msToSrtTime(block.startMs).slice(0, 8);
    tc.addEventListener('click', function() { SPA.seekTo(block.startMs / 1000); });
    var orig = document.createElement('div');
    orig.className = 'orig';
    orig.textContent = block.text;
    var edited = document.createElement('div');
    edited.className = 'edited';
    edited.setAttribute('contenteditable', 'true');
    edited.dataset.idx = String(idx);
    edited.textContent = langEdits[idx];
    if (langEdits[idx] !== block.text) edited.classList.add('edited-dirty');
    edited.addEventListener('input', function() { SPA.onEditInput(idx, edited); });
    edited.addEventListener('keydown', function(e) {
      // Enter always commits, Shift or not: a subtitle block is single-line by
      // project rule, so a break here is damage, never intent.
      if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
      e.preventDefault();
      edited.blur();
      SPA.resumePlayer();
    });
    var del = document.createElement('span');
    del.className = 'del';
    del.textContent = '✕';
    del.addEventListener('click', function() { SPA.deleteEdit(idx); });
    li.appendChild(tc);
    li.appendChild(orig);
    li.appendChild(edited);
    li.appendChild(del);
    list.appendChild(li);
  });
}

SPA.addEdit = function(opts) {
  var sec = previewState.currentTime || 0;
  // At once, though the edit may have to wait: the press is heard.
  if (isOnKeptList() && previewState.player && !(opts && opts.inBackground)) previewState.player.pause();
  onTodaysFile(function() { addEditAt(sec, opts); });
};

function addEditAt(sec, opts) {
  var inBackground = !!(opts && opts.inBackground);
  var blocks = previewState.subtitles || [];
  if (!blocks.length) { showToast(t('error.srt')); return; }
  var ms = Math.round(sec * 1000);
  var idx = findActiveSubtitleIdx(blocks, ms);
  if (idx === -1) { showToast(t('toast.no_active_subtitle')); return; }
  var lang = previewState.srtLang || 'uk';
  if (!previewState.edits) previewState.edits = {};
  if (!previewState.edits[lang]) previewState.edits[lang] = {};
  if (previewState.player && !inBackground) previewState.player.pause();
  if (previewState.edits[lang][idx] === undefined) {
    previewState.edits[lang][idx] = blocks[idx].text;
    savePreviewState();
    markSrtPlaceholder(previewState.talkId, previewState.videoSlug, lang, idx, blocks[idx].text, localStorage);
    editNotify();
    renderEditList();
    updateClearBtn();
  }
  if (inBackground) { flashFsCaptureDot(); return; }
  var row = document.querySelector('.edit-item[data-idx="' + idx + '"] .edited');
  if (row) {
    row.focus();
    try {
      var sel = window.getSelection();
      var range = document.createRange();
      range.selectNodeContents(row);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    } catch (_) {}
  }
}

SPA.onEditInput = function(idx, el) {
  var lang = previewState.srtLang || 'uk';
  if (!previewState.edits[lang]) previewState.edits[lang] = {};
  var blocks = previewState.subtitles || [];
  var orig = blocks[idx] ? blocks[idx].text : '';
  // contenteditable injects &nbsp; on its own and paste brings in line breaks;
  // the store must hold clean bytes because edit_sync commits it verbatim.
  // Sanitizing on READ rather than rewriting the node avoids caret-position
  // bugs -- the next render comes from the store anyway.
  var text = sanitizeEditedText(el.innerText, lang);
  // On a kept list the original can be an old one, and today's text another:
  // the edit is weighed once that is known (retireLandedPreviewEdits).
  if (text === orig && !isOnKeptList()) {
    delete previewState.edits[lang][idx];
    el.classList.remove('edited-dirty');
  } else {
    previewState.edits[lang][idx] = text;
    el.classList.add('edited-dirty');
  }
  savePreviewState();
  editNotify();
  updateClearBtn();
};

SPA.deleteEdit = function(idx) {
  var lang = previewState.srtLang || 'uk';
  if (previewState.edits && previewState.edits[lang]) {
    delete previewState.edits[lang][idx];
    savePreviewState();
    editNotify();
    syncRevertSoon();
    renderEditList();
    updateClearBtn();
  }
};

function updateClearBtn() {
  // Every path that changes previewState.edits ends here (add, typing, undo,
  // clear-all, remote merge) — and those edits decide whether the export
  // control may render at all (pending edits wait for the sync), so it is
  // repainted here too. Marker-only changes take the call as well; it is
  // idempotent and cheap. So is the tuned embedded block's height, which an
  // edit can lengthen or shorten.
  updateExportUi();
  layoutEmbeddedBlockIfStale();
  var btn = document.getElementById('btn-clear-all');
  if (!btn) return;
  var n = 0;
  if (previewState.mode === 'edit') {
    var lang = previewState.srtLang || 'uk';
    var langEdits = (previewState.edits && previewState.edits[lang]) || {};
    n = Object.keys(langEdits).length;
  } else {
    n = (previewState.markers || []).length;
  }
  btn.style.display = n > 0 ? 'inline-block' : 'none';
  (n > 0 ? t('fmt.count', { label: t('btn.clear_all'), n: n }) : t('btn.clear_all')).paint(btn);
}

SPA.clearAll = function() {
  if (previewState.mode === 'edit') {
    var lang = previewState.srtLang || 'uk';
    var langEdits = (previewState.edits && previewState.edits[lang]) || {};
    var n = Object.keys(langEdits).length;
    if (!n) return;
    SPA.confirm({
      title: t('confirm.clear_edits', { n: n, word: plural(n, 'edits'), lang: lang.toUpperCase() }),
      body: t('modal.clear_edits_body'),
      confirmLabel: t('modal.clear'),
      cancelLabel: t('modal.cancel'),
      danger: true,
    }).then(function(ok) {
      if (!ok) return;
      previewState.edits[lang] = {};
      savePreviewState();
      editNotify();
      syncRevertSoon();
      renderEditList();
      updateClearBtn();
      showToast(t('toast.edits_cleared'));
    });
  } else {
    if (!previewState.markers.length) return;
    SPA.confirm({
      title: t('confirm.clear_markers', { n: previewState.markers.length, word: plural(previewState.markers.length, 'markers') }),
      body: t('modal.clear_edits_body'),
      confirmLabel: t('modal.clear'),
      cancelLabel: t('modal.cancel'),
      danger: true,
    }).then(function(ok) {
      if (!ok) return;
      previewState.markers = [];
      savePreviewState();
      markerNotifySoon();
      renderMarkers();
      updateClearBtn();
      showToast(t('toast.markers_cleared'));
    });
  }
};

SPA.copyMarkers = function() {
  var lines = ['# ' + document.title, ''];
  previewState.markers.forEach(function(m) {
    var line = '- **' + m.tc + '** ' + m.text;
    if (m.comment) line += ' — _' + m.comment + '_';
    lines.push(line);
  });
  navigator.clipboard.writeText(lines.join('\n')).then(function() {
    showToast(t('toast.copied_markers', { n: previewState.markers.length }));
  });
};

// {title, body} of the preview issue (the signed-out reporting flow).
function buildPreviewIssueContent() {
  var s = previewState;
  var gh = 'https://github.com/' + REPO;
  var lang = s.srtLang || 'uk';
  var title = (s.talk ? s.talk.title : s.talkId) + ' — ' + (s.video ? s.video.title : s.videoSlug);
  var srtPath = 'talks/' + s.talkId + '/' + s.videoSlug + '/final/' + lang + '.srt';
  var lines = [
    '## ' + title,
    '', '| | |', '|---|---|',
    '| SRT | [`' + srtPath + '`](' + gh + '/blob/main/' + srtPath + ') |',
    '| Transcript | [`talks/' + s.talkId + '/transcript_uk.txt`](' + gh + '/blob/main/talks/' + s.talkId + '/transcript_uk.txt) |',
    ''
  ];
  if (s.mode === 'edit') {
    var langEdits = (s.edits && s.edits[lang]) || {};
    var idxs = Object.keys(langEdits).map(Number).sort(function(a, b) { return a - b; });
    var blocks = s.subtitles || [];
    lines.push('### Suggested edits (' + lang + ')', '');
    idxs.forEach(function(idx) {
      var blk = blocks[idx];
      var tc = blk ? msToSrtTime(blk.startMs).slice(0, 8) : '';
      var orig = blk ? blk.text : '';
      var next = langEdits[idx];
      lines.push('<details><summary><b>' + tc + '</b></summary>', '', '**Before:**', '> ' + orig, '', '**After:**', '> ' + next, '', '</details>', '');
    });
  } else {
    lines.push('### Markers', '', '| Time | Subtitle | Comment |', '|------|----------|---------|');
    s.markers.forEach(function(m) {
      lines.push('| ' + m.tc + ' | ' + m.text + ' | ' + (m.comment || '') + ' |');
    });
  }
  return {
    title: (s.mode === 'edit' ? 'Subtitle edits: ' : 'Subtitle review: ') + (s.video ? s.video.title : s.videoSlug),
    body: lines.join('\n')
  };
}

SPA.createPreviewIssue = function() {
  var content = buildPreviewIssueContent();
  if (ghWriteUser() && getAuthToken()) {
    withBusyButton(document.getElementById('btn-preview-issue'), 'preview-issue',
      function(step) {
        step('issue');
        return submitIssueViaApi(content.title, content.body);
      });
    return;
  }
  openIssuePage(content.title, content.body);
};

// Signed-in preview edits auto-sync to the draft PR — see keepRowsForSync and
// the sync chip. Signed out, the clipboard + GitHub-editor flow below is the
// submit path.

SPA.openPreviewEditor = function() {
  var edits = (previewState.edits && previewState.edits[previewState.srtLang || 'uk']) || {};
  // Only a file with edits is copied; the page alone opens within the press.
  if (Object.keys(edits).length) onTodaysFile(openFileOnGithub); else openFileOnGithub();
};

function openFileOnGithub() {
  var s = previewState;
  var lang = s.srtLang || 'uk';
  var filePath = 'talks/' + s.talkId + '/' + s.videoSlug + '/final/' + lang + '.srt';
  var url = 'https://github.com/' + REPO + '/edit/main/' + filePath;
  var langEdits = (s.edits && s.edits[lang]) || {};
  if (Object.keys(langEdits).length > 0) {
    var full = applyEditsToSrt(s.subtitles || [], langEdits);
    navigator.clipboard.writeText(full).then(function() {
      SPA.confirm({
        title: t('modal.copied_title_srt'),
        body: t('modal.copied_body_srt'),
        confirmLabel: t('modal.open_github'),
        singleButton: true
      }).then(function(ok) { if (ok) window.open(url, '_blank', 'noopener'); });
    }).catch(function() {
      window.open(url, '_blank', 'noopener');
    });
  } else {
    window.open(url, '_blank', 'noopener');
  }
}

// The burn driver's entry points (js/burn_driver.js, its instance made right
// after the module's tag). Wired here, not there: SPA does not exist
// until this script creates it, and the listeners keep their place among the
// page's other document listeners.
SPA.toggleExportMenu = toggleExportMenu;
SPA.downloadSrt = downloadSrt;
SPA.videoItemAction = videoItemAction;
SPA.burnFullVideo = burnFullVideo;
SPA.burnMakeHover = burnMakeHover;
SPA.setBurnBelow = setBurnBelow;
SPA.openClipPanel = openClipPanel;
SPA.closeClipPanel = closeClipPanel;
SPA.setClipFromPlayer = setClipFromPlayer;
SPA.onClipInput = onClipInput;
SPA.createClip = createClip;
SPA.clipPanelDragStart = clipPanelDragStart;
// A window that shrinks under an open panel must not strand its head off-screen.
window.addEventListener('resize', function() {
  var panel = document.getElementById('clip-panel');
  if (panel && !panel.hidden) placeClipPanel();
});
document.addEventListener('keydown', onBurnKeydown);
// Added after js/ui_actions.js put its listener on the document, so the
// download button's own action has already run: by the time this sees the
// click the toggle has settled the menu's state, and the anchor test then finds
// nothing to do instead of undoing it.
document.addEventListener('click', onBurnDocumentClick);

document.addEventListener('keydown', function(e) {
  if (!document.getElementById('view-preview').classList.contains('active')) return;
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
  if (e.target && e.target.isContentEditable) return;
  // Inside the preferences panel the keys belong to the control under focus:
  // swallowing Space would preventDefault() the option's own click, so it would
  // play the video instead of choosing a theme. The fragment panel is the same
  // case, with its "set the player's current time" buttons, and so is the
  // download menu: Space on one of its choices or rows must press it — and the
  // frame preview's toolbar, where the keyboard starts on a chip. Scoped to
  // these surfaces — the player's other buttons deliberately leave Space to the
  // video.
  if (e.target && e.target.closest && e.target.closest('.prefs, .float-panel, .export-pop, .fs-frame-bar')) return;
  if (isFullscreenKey(e)) { SPA.toggleFullscreen(fullscreenLayout(e)); return; }
  // preventDefault: the handler moves focus into the new comment field, and
  // the press would otherwise go on to type its own letter there.
  if (isMarkKey(e)) { e.preventDefault(); SPA.addMarkOrEdit(); return; }
  if (e.key === 'ArrowLeft') { e.preventDefault(); SPA.seek(-5); return; }
  if (e.key === 'ArrowRight') { e.preventDefault(); SPA.seek(5); return; }
  if (e.key === ' ') { e.preventDefault(); SPA.togglePlay(); return; }
});

// === REVIEW VIEW ===
var LANG_NAMES = {
  en: 'English', uk: 'Ukrainian', hi: 'Hindi',
  hi_corrected: 'Hindi (corrected)', hi_corrected_whisperx: 'Hindi (WhisperX)'
};
function langName(code) { return LANG_NAMES[code] || code.charAt(0).toUpperCase() + code.slice(1); }

var reviewState = { talkId: '', leftLang: 'en', rightLang: 'uk', leftParas: [], rightParas: [], marks: {}, edits: {}, rightParsed: null, mode: 'transcript', videoSlug: '', srtLeftLang: 'en', srtRightLang: 'uk' };

function parseReviewLangs(hash, talkId) {
  var left = 'en', right = 'uk';
  var qm = hash.indexOf('?');
  if (qm !== -1) {
    var params = new URLSearchParams(hash.slice(qm));
    if (params.get('left')) left = params.get('left');
    if (params.get('right')) right = params.get('right');
  } else if (talkId) {
    try {
      var saved = JSON.parse(localStorage.getItem('sy_review_langs_' + talkId));
      if (saved && saved.left) left = saved.left;
      if (saved && saved.right) right = saved.right;
    } catch(e) {}
  }
  return { left: left, right: right };
}

function updateColHeaders() {
  var lh = document.getElementById('col-header-left');
  var rh = document.getElementById('col-header-right');
  if (reviewState.mode === 'srt') {
    var leftDir = resolveReviewSourceSrt(reviewState.talk, reviewState.videoSlug, reviewState.srtLeftLang).dir;
    if (lh) lh.firstChild.textContent = langName(reviewState.srtLeftLang) + ' (' + leftDir + ') ▾';
    if (rh) rh.firstChild.textContent = langName(reviewState.srtRightLang) + ' (final) ▾';
  } else {
    if (lh) lh.firstChild.textContent = langName(reviewState.leftLang) + ' ▾';
    if (rh) rh.firstChild.textContent = langName(reviewState.rightLang) + ' ▾';
  }
}

function showReview(talkId) {
  document.getElementById('view-review').classList.add('active');
  SyncPlayer.destroy();
  reviewState = { talkId: talkId, leftLang: 'en', rightLang: 'uk', leftParas: [], rightParas: [], marks: {}, edits: {}, rightParsed: null, mode: 'transcript', videoSlug: '', alignedRows: null, srtLeftLang: 'en', srtRightLang: 'uk' };

  var talk = manifest ? manifest.talks.find(function(t) { return t.id === talkId; }) : null;
  var langs = reviewColumnLangs(parseReviewLangs(location.hash, talkId), talk && talk.transcripts);
  reviewState.leftLang = langs.left;
  reviewState.rightLang = langs.right;
  reviewState.talk = talk;
  reviewState.handoff = screenHandoff.take(talkId);
  document.getElementById('r-title').textContent = talk ? talk.title : talkId;
  i18n.setTitle(t('page.title_review', { title: talk ? talk.title : talkId }));
  renderScreenNav('review', talk);

  migrateLegacyTranscriptDrafts(talkId, localStorage);

  updateColHeaders();
  updateRevertBtn();

  var statusEl = document.getElementById('review-status');
  showReviewLoading(statusEl);
  renderReviewSkeleton();
  setReviewFindingsPane(false);

  // Populate the mode selector and detect an SRT-mode resume BEFORE
  // firing any fetches. When resuming into SRT mode we skip the
  // transcript load entirely — switchReviewMode handles its own SRT
  // fetches. The selector is hidden when there's nothing to choose
  // between (only the transcript option, no SRT-capable video).
  var modeSel = document.getElementById('review-mode-select');
  var savedObj = null;
  // Each talk earns its own pick: one this browser knows nothing of builds no
  // options, and would otherwise be shown under the options of the talk before.
  if (modeSel) setHeaderPick(modeSel, false);
  if (modeSel && talk) {
    var saved = localStorage.getItem('sy_review_mode_' + talkId);
    try { savedObj = JSON.parse(saved); } catch(e) {}
    // Earlier versions remembered the findings as a mode like the others.
    if (savedObj && savedObj.mode === 'findings') savedObj = null;
    var findingsOffered = reviewFindingsOffered(talk);
    // A findings link is followed whatever this browser's index says: the
    // index can be minutes older than the link (the page that adds a talk
    // reads the check from GitHub itself), or not there yet. The pane's own
    // read of the report says what there is, and turns the link down then.
    if (reviewHashWantsFindings(location.hash)) {
      reviewState.findingsOnTheLinksWord = !findingsOffered;
      findingsOffered = true;
      savedObj = { mode: 'findings' };
    }
    var srtOnlyVideo = subtitlesOnlyReviewVideo(talk);
    if (srtOnlyVideo && !(savedObj && (savedObj.mode === 'srt' || savedObj.mode === 'findings'))) savedObj = { mode: 'srt', video: srtOnlyVideo };
    // Subtitle mode opened from a preview follows the preview's video.
    var handoffVideo = reviewState.handoff && reviewState.handoff.videoSlug;
    if (savedObj && savedObj.mode === 'srt'
        && (talk.videos || []).some(function(v) { return v.hasSrt && v.slug === handoffVideo; })) {
      savedObj = { mode: 'srt', video: handoffVideo };
    }
    // data-repeats-name: the option says the talk's title itself, so a phone
    // need not show the title beside it. A subtitles option names a video.
    var opts = t('review.mode_option', { name: talk.title || talkId, mode: t('review.mode_transcript') })
      .html('option', { value: 'transcript', 'data-repeats-name': true });
    var srtOptCount = 0;
    (talk.videos || []).forEach(function(v) {
      if (v.hasSrt) {
        srtOptCount++;
        var sel = !!savedObj && savedObj.mode === 'srt' && savedObj.video === v.slug;
        opts += t('review.mode_option', { name: v.title || v.slug, mode: t('review.mode_srt') })
          .html('option', { value: 'srt', 'data-video': v.slug, selected: sel });
      }
    });
    if (findingsOffered) opts += findingsOptionHtml(talk, savedObj && savedObj.mode === 'findings');
    modeSel.innerHTML = opts;
    setHeaderPick(modeSel, srtOptCount >= 1 || findingsOffered);
    if (!isConfirmed(sourceCheckIndex)) loadSourceCheck().then(function() { offerSourceFindingsLate(talk); });
  }

  if (savedObj && savedObj.mode === 'srt') {
    reviewState.mode = 'srt';
    reviewState.videoSlug = savedObj.video;
    SPA.switchReviewMode('srt', savedObj.video);
    return;
  }
  if (savedObj && savedObj.mode === 'findings') {
    SPA.switchReviewMode('findings');
    return;
  }

  // Transcript-default entry: the target (transcript-<rightLang>) is known now
  // — showReview runs after route()'s own ensureEditSync (async manifest), so
  // this is where the engine first attaches for a review view.
  ensureEditSync();

  var leftSha = (talk && talk._transcriptSha && talk._transcriptSha[reviewState.leftLang]) || '';
  var rightSha = (talk && talk._transcriptSha && talk._transcriptSha[reviewState.rightLang]) || '';
  var leftUrl = rawPin('talks/' + talkId + '/transcript_' + reviewState.leftLang + '.txt', leftSha);
  var rightUrl = rawPin('talks/' + talkId + '/transcript_' + reviewState.rightLang + '.txt', rightSha);

  // Stale-fetch guard: navigating away (or switching mode/lang) before this
  // resolves must not let the late response render into the new view or save
  // edits under the wrong localStorage key.
  var loadToken = bumpLoadToken(reviewState);
  reviewState.rowsLoad = Promise.all([
    fetchRepoRead(leftUrl).then(textOrNone),
    fetchRepoRead(rightUrl).then(textOrNone)
  ]).then(function(texts) {
    if (!isCurrentLoad(reviewState, loadToken)) return;
    putReviewTranscripts(talk, texts);
    updateTranscriptSyncBtn();
    var savedSlug = (reviewState.handoff && reviewState.handoff.videoSlug)
      || localStorage.getItem(transcriptVideoStorageKey(talkId)) || '';
    var videos = playableVideosForTalk(reviewState.talk);
    if (savedSlug && videos.some(function(v) { return v.slug === savedSlug; })) {
      SPA.openTranscriptVideo(savedSlug);
    }
  }).catch(function(err) {
    if (!isCurrentLoad(reviewState, loadToken)) return;
    clearReviewContent();
    (isOfflineError(err, navigator.onLine)
      ? t('error.offline_content') : t('review.load_error', { err: String(err) })).paint(statusEl);
    statusEl.classList.add('status-error');
  });
}

// --- Transcript-mode video sync --------------------------------------------
// These helpers let the transcript review mode reuse SyncPlayer (designed for
// SRT mode) by deriving per-paragraph timings from the chosen video's SRT via
// matchParagraphsToSrt, writing data-ms-start onto cells, and synthesizing an
// alignedRows structure SyncPlayer can consume unchanged.

function transcriptVideoStorageKey(talkId) {
  return 'sy_review_transcript_video_' + talkId;
}

// The preview's position, once, for the video the review opened from it.
// undefined = the player starts where it was left.
function takeReviewStartMs(videoSlug) {
  var h = reviewState.handoff;
  if (!h || h.videoSlug !== videoSlug) return undefined;
  reviewState.handoff = null;
  return Math.round(h.sec * 1000);
}

function playableVideosForTalk(talk) {
  if (!talk || !talk.videos) return [];
  return talk.videos.filter(function(v) { return v && isPlayableSource(v.source) && v.hasSrt; });
}

function updateTranscriptSyncBtn() {
  var btn = document.getElementById('btn-sync-player');
  if (!btn) return;
  if (reviewState.mode !== 'transcript') return;
  if (SyncPlayer.isActive()) return;
  var videos = playableVideosForTalk(reviewState.talk);
  btn.style.display = videos.length > 0 ? '' : 'none';
  t('btn.show_video').paint(btn);
  t('title.show_video').paintAttr(btn, 'title');
}

SPA.onSyncBtnClick = function() {
  if (reviewState.mode !== 'transcript') { SyncPlayer.toggle(); return; }
  // Transcript mode. Visible player → this click hides it. Otherwise fall
  // through to the picker: the only way to choose (or re-choose) a video without
  // leaving review.
  if (SyncPlayer.isActive() && SyncPlayer.isOpen()) { SyncPlayer.hide(); return; }
  var videos = playableVideosForTalk(reviewState.talk);
  if (videos.length === 0) return;
  if (videos.length === 1) { SPA.openTranscriptVideo(videos[0].slug); return; }
  SPA.toggleVideoPicker();
};

SPA.toggleVideoPicker = function() {
  var dd = document.getElementById('video-picker-dropdown');
  if (!dd) return;
  if (dd.classList.contains('open')) { dd.classList.remove('open'); return; }
  while (dd.firstChild) dd.removeChild(dd.firstChild);
  var videos = playableVideosForTalk(reviewState.talk);
  var savedSlug = localStorage.getItem(transcriptVideoStorageKey(reviewState.talkId)) || '';
  videos.forEach(function(v) {
    var d = document.createElement('div');
    d.setAttribute('role', 'option');
    d.dataset.slug = v.slug;
    if (v.slug === savedSlug) d.classList.add('active');
    d.textContent = v.title || v.slug;
    d.addEventListener('click', function() { SPA.openTranscriptVideo(v.slug); });
    dd.appendChild(d);
  });
  dd.classList.add('open');
};

SPA.openTranscriptVideo = function(videoSlug) {
  var dd = document.getElementById('video-picker-dropdown');
  if (dd) dd.classList.remove('open');
  var talk = reviewState.talk;
  if (!talk) return;
  // Switching to a different video while a player is already live: tear
  // down first so SyncPlayer.init binds grid handlers exactly once.
  if (SyncPlayer.isActive() && SyncPlayer.currentVideoSlug() !== videoSlug) {
    SyncPlayer.destroy();
  }
  var langs = (talk._srtLangs && talk._srtLangs[videoSlug]) || ['uk'];
  var srtLang = langs.indexOf('uk') !== -1 ? 'uk' : langs[0];
  var sha = (talk._srtSha && talk._srtSha[videoSlug + '/' + srtLang]) || '';
  var url = rawPin('talks/' + reviewState.talkId + '/' + videoSlug + '/final/' + srtLang + '.srt', sha);
  var loadToken = bumpLoadToken(reviewState);
  fetchRepoRead(url).then(textOrNone).then(function(text) {
    if (!isCurrentLoad(reviewState, loadToken)) return;
    if (!text) { showToast(t('review.srt_load_error', { err: 'SRT not found' })); return; }
    var blocks = parseSRT(text);
    var timings = matchParagraphsToSrt(reviewState.rightParas, blocks);
    reviewState.paragraphTimings = timings;
    reviewState.videoCues = blocks;
    reviewState.videoSlug = videoSlug;
    applyTranscriptTimings(timings);
    reviewState.spoken = { uk: spokenColumn('.cell.uk .cell-text', blocks), en: null, heard: [] };
    loadSpokenSource(talk, videoSlug, loadToken);
    localStorage.setItem(transcriptVideoStorageKey(reviewState.talkId), videoSlug);
    SyncPlayer.init(reviewState.talkId, videoSlug, takeReviewStartMs(videoSlug));
    SyncPlayer.show();
  }).catch(function(err) {
    if (!isCurrentLoad(reviewState, loadToken)) return;
    showToast(isOfflineError(err, navigator.onLine)
      ? t('error.offline_content') : t('review.srt_load_error', { err: String(err) }));
  });
};

function applyTranscriptTimings(timings) {
  var rows = [];
  for (var i = 0; i < timings.length; i++) {
    var tm = timings[i];
    if (!tm) { rows.push({ en: null, uk: null, startMs: 0, endMs: 0 }); continue; }
    var enText = reviewState.leftParas[i] || '';
    var ukText = reviewState.rightParas[i] || '';
    var side = { startMs: tm.startMs, endMs: tm.endMs };
    rows.push({
      en: Object.assign({ text: enText }, side),
      uk: Object.assign({ text: ukText }, side),
      startMs: tm.startMs, endMs: tm.endMs,
    });
  }
  reviewState.alignedRows = rows;
  var grid = document.getElementById('review-grid');
  if (!grid) return;
  var enCells = grid.querySelectorAll('.cell.en');
  var ukCells = grid.querySelectorAll('.cell.uk');
  var enLabels = grid.querySelectorAll('.cell.en .cell-label');
  var ukLabels = grid.querySelectorAll('.cell.uk .cell-label');
  for (var j = 0; j < timings.length; j++) {
    var t2 = timings[j];
    var base = 'P' + (j + 1);
    var labelText = t2
      ? base + ' · ' + msToTC(t2.startMs) + ' – ' + msToTC(t2.endMs)
      : base;
    if (enCells[j]) {
      if (t2) enCells[j].dataset.msStart = t2.startMs;
      else delete enCells[j].dataset.msStart;
    }
    if (ukCells[j]) {
      if (t2) ukCells[j].dataset.msStart = t2.startMs;
      else delete ukCells[j].dataset.msStart;
    }
    if (enLabels[j]) enLabels[j].textContent = labelText;
    if (ukLabels[j]) ukLabels[j].textContent = labelText;
  }
}

// --- The words being said ---------------------------------------------------
// With a video open over the transcripts, the subtitle block being said is
// marked where it stands in each column, by the subtitles in that column's own
// language. Painted the way the typo hints are, so the cells' DOM, the caret
// and the text the editor saves are left exactly as they were.
var spokenMark = typeof Highlight === 'undefined' ? null : new Highlight();
if (spokenMark) {
  // Under the typo hints, which have to stay readable on it.
  spokenMark.priority = -1;
  CSS.highlights.set('sy-spoken', spokenMark);
}

// A column's cells and its subtitles. The places are looked up in the text the
// cells hold now: an edit moves whatever follows it, and a redrawn grid has
// other nodes.
function spokenColumn(selector, blocks) {
  var fields = [];
  var texts = [];
  var places = [];
  function look() {
    fields = Array.from(document.querySelectorAll(selector));
    var now = fields.map(function(el) { return el.textContent; });
    if (now.length !== texts.length || now.some(function(text, i) { return text !== texts[i]; })) {
      texts = now;
      places = placeSubtitles(texts, blocks);
    }
  }
  return {
    // The Ranges of the words the voice is at, and whether it is saying them at
    // `ms`.
    voiceAt: function(ms) {
      look();
      var voice = voiceAt(blocks, places, ms);
      return {
        speaking: voice.speaking,
        ranges: voice.place.map(function(span) { return textRange(fields[span.para], span.from, span.to); }),
      };
    },
    // When to play from to hear the word at character `at` of a cell's text.
    wordStartMs: function(field, at, heard) {
      look();
      return wordStartMs(texts, blocks, places, heard, fields.indexOf(field), at);
    },
  };
}

function readTalkFile(talk, relPath, sha) { return readListed('talks/' + talk.id + '/' + relPath, sha); }

// A file that the list names is there: a 404 is a copy of GitHub's that is behind, not an empty file.
function readListed(path, sha, list) {
  return fetchRepoRead(rawPin(path, sha, list)).then(function(r) {
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.text();
  });
}

// The left column's subtitles. A video without any is reviewed without them, and
// a refusal to say so must not take the right column along.
function readReviewSourceSrt(talk, videoSlug, lang) {
  if (!hasReviewSourceSrt(talk, videoSlug, lang)) return Promise.resolve('');
  var srt = resolveReviewSourceSrt(talk, videoSlug, lang);
  return fetchRepoRead(rawPin('talks/' + talk.id + '/' + srt.relPath, srt.sha)).then(textOrNone);
}

// The left column of the review on screen as `list` has it, empty where there is no file for it.
function readReviewSource(talk, list) {
  var s = reviewState;
  var file = s.mode === 'srt' ? resolveReviewSourceSrt(talk, s.videoSlug, s.srtLeftLang)
    : { relPath: 'transcript_' + s.leftLang + '.txt', sha: talk._transcriptSha[s.leftLang] };
  return file.sha ? readListed('talks/' + talk.id + '/' + file.relPath, file.sha, list) : '';
}

// What whisper heard, asked for at once by the review's words and by the map
// under its player: one request answers both. It is not kept after that, being
// megabytes when parsed.
var whisperReads = {};
function readWhisper(talk, videoSlug) {
  var key = talk.id + '/' + videoSlug;
  if (!whisperReads[key]) {
    whisperReads[key] = readTalkFile(talk, videoSlug + '/source/whisper.json', talk._whisperSha[videoSlug]).then(JSON.parse);
    var forget = function() { delete whisperReads[key]; };
    whisperReads[key].then(forget, forget);
  }
  return whisperReads[key];
}

// Nothing waits for these. Without the subtitles the left column goes unmarked
// and a click on it goes to its paragraph; without what whisper heard, a word
// plays from the start of its subtitle.
function loadSpokenSource(talk, videoSlug, loadToken) {
  var lang = reviewState.leftLang;
  if (!hasReviewSourceSrt(talk, videoSlug, lang)) return;
  function use(reading, name, take) {
    reading.then(function(read) {
      if (isCurrentLoad(reviewState, loadToken)) take(read);
    }).catch(function(err) { console.warn('the words being said go without ' + name + ':', err); });
  }
  var srt = resolveReviewSourceSrt(talk, videoSlug, lang);
  use(readTalkFile(talk, srt.relPath, srt.sha), srt.relPath, function(text) {
    reviewState.spoken.en = spokenColumn('.cell.en .cell-source', parseSRT(text));
  });
  if (talk._whisperSlugs.indexOf(videoSlug) === -1) return;
  use(readWhisper(talk, videoSlug), 'whisper.json', function(whisper) {
    reviewState.spoken.heard = heardWords(whisper);
  });
}

// js/sync_player.js calls this with the player's time, or with null once there
// is nothing to mark. Returns, for each column, the Ranges of the words the voice
// is at, one in each paragraph its subtitle runs through. In a silence they stay
// unmarked, and are where the page goes back to.
function markSpoken(ms) {
  var columns = (ms !== null && reviewState.mode === 'transcript' && reviewState.spoken) || {};
  var said = {};
  if (spokenMark) spokenMark.clear();
  ['uk', 'en'].forEach(function(side) {
    var voice = columns[side] ? columns[side].voiceAt(ms) : { speaking: false, ranges: [] };
    if (spokenMark && voice.speaking) voice.ranges.forEach(function(range) { spokenMark.add(range); });
    said[side] = voice.ranges;
  });
  return said;
}

// How much of an element's text comes before a point on the screen, or -1 where
// the point is on none of it.
function textOffsetAt(el, x, y) {
  var node, offset;
  if (document.caretPositionFromPoint) {
    var position = document.caretPositionFromPoint(x, y);
    if (position) { node = position.offsetNode; offset = position.offset; }
  } else {
    var caret = document.caretRangeFromPoint(x, y);
    if (caret) { node = caret.startContainer; offset = caret.startOffset; }
  }
  if (!node || !el.contains(node)) return -1;
  var before = document.createRange();
  before.selectNodeContents(el);
  before.setEnd(node, offset);
  return before.toString().length;
}

// js/sync_player.js calls this with a click on the left column. Returns when to
// play from to hear the word clicked, or null for a click on no word.
function clickedWordStartMs(e) {
  var source = e.target.closest('.cell-source');
  var en = reviewState.mode === 'transcript' && reviewState.spoken && reviewState.spoken.en;
  if (!source || !en) return null;
  var at = textOffsetAt(source, e.clientX, e.clientY);
  return at === -1 ? null : en.wordStartMs(source, at, reviewState.spoken.heard);
}

// --- Findings mode (js/source_check_findings.js) ----------------------------
// Read-only: the pane replaces the grid and the edit actions. It is never
// remembered as the talk's mode: the screen is for the text, and opens on it
// unless the address names the findings.

// A review link opened straight from outside has no index yet: this browser's
// last copy decides, so the screen never waits on the index to appear.
function reviewFindingsOffered(talk) {
  var index = sourceCheckIndex || cachedSourceCheckIndex();
  return sourceFindingsOffered(sourceCheckRecord(index, talk.id), talk);
}

function findingsOptionHtml(talk, selected) {
  return t('review.mode_option', { name: talk.title || talk.id, mode: t('review.mode_findings') })
    .html('option', { value: 'findings', 'data-repeats-name': true, selected: !!selected });
}

// The fresh index arrived after the screen was drawn: offer the mode now,
// without switching to it.
function offerSourceFindingsLate(talk) {
  var modeSel = document.getElementById('review-mode-select');
  if (!modeSel || reviewState.talkId !== talk.id) return;
  if (modeSel.querySelector('option[value="findings"]') || !reviewFindingsOffered(talk)) return;
  modeSel.insertAdjacentHTML('beforeend', findingsOptionHtml(talk, false));
  setHeaderPick(modeSel, true);
}

// The address names the findings mode while it is open, so a reload or a
// history step comes back to it. replaceState: a mode switch is not a page.
function replaceReviewHash(findings) {
  var next = reviewHashInMode(location.hash, findings);
  if (next !== location.hash) history.replaceState(history.state, '', location.pathname + location.search + next);
}

function setReviewFindingsPane(on) {
  document.getElementById('view-review').classList.toggle('review-findings', on);
  document.getElementById('review-findings').hidden = !on;
}

function reviewVideoPlayable(slug) {
  var videos = (reviewState.talk && reviewState.talk.videos) || [];
  return videos.some(function(v) { return v.slug === slug && isPlayableSource(v.source); });
}

function sourceFindingsRenderOptions() {
  return { t: t, esc: esc, safeHref: safeHref, repo: REPO, talkId: reviewState.talkId, run: sourceCheckRunNow,
    accept: sourceAcceptOptions() };
}

// A repaint must not take the caret out of a comment being typed: the
// textarea is rebuilt from the draft, then focused again where it was.
function paintSourceFindings() {
  var pane = document.getElementById('review-findings');
  var active = document.activeElement;
  var typing = active && pane.contains(active) && active.getAttribute('data-comment-key');
  var caret = typing ? [active.selectionStart, active.selectionEnd] : null;
  pane.innerHTML = renderSourceFindings(reviewState.findingsView || { status: 'loading' }, sourceFindingsRenderOptions());
  if (!typing) return;
  var again = Array.prototype.find.call(pane.querySelectorAll('[data-comment-key]'),
    function(el) { return el.getAttribute('data-comment-key') === typing; });
  if (again) { again.focus(); again.setSelectionRange(caret[0], caret[1]); }
}

// --- Accepting and revoking findings (js/source_accept_*.js) ----------------
// reviewState.accept exists only for a writer on the findings pane. The lock
// is recomputed from GitHub, never kept only here: another device, or this
// one after a reload, must see the same package on its way.
// 'unknown' locks too: until GitHub has answered, a send could open a second
// package for the talk.
var SOURCE_ACCEPT_LOCKING = ['unknown', 'open', 'merged_waiting'];

function sourceAcceptStart(talkId) {
  var user = ghWriteUser();
  stopSourceAcceptPoll();
  reviewState.accept = user && getAuthToken() ? {
    talkId: talkId, drafts: createAcceptDrafts(localStorage, talkId), lock: { state: 'unknown' }, lockedKeys: [],
    sending: null, cancelArmed: false, showClosed: false, fillText: '', error: '', readFailed: false,
  } : null;
}

function sourceAcceptOptions() {
  var a = reviewState.accept, view = reviewState.findingsView;
  if (!a || a.talkId !== reviewState.talkId || !view || view.status === 'loading' || view.status === 'error') return null;
  return Object.assign({}, a, { pkg: buildAcceptPackage(view, a.drafts, ghWriteUser() || {}, a.lockedKeys),
    error: a.error || (a.readFailed ? t('src_accept.error_read') : '') });
}

function paintSourceAcceptBar() {
  var slot = document.querySelector('#review-findings .src-accept-slot');
  var status = document.querySelector('#review-findings .src-accept-status-slot');
  var opts = sourceFindingsRenderOptions();
  if (!opts.accept) return;
  if (slot) slot.innerHTML = renderSourceAcceptBar(reviewState.findingsView, opts);
  if (status) status.innerHTML = renderSourceAcceptStatus(reviewState.findingsView, opts);
}

// The status card stands above the list; whoever pressed Send at the bottom
// of a long list is taken to it.
function showSourceAcceptStatus() {
  var card = document.querySelector('#review-findings .src-accept-lock');
  if (card) card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function sourceAcceptReportMetaSha(talkId) {
  var report = reviewState.findingsReport;
  return report && report.inputs ? report.inputs['talks/' + talkId + '/meta.yaml'] || null : null;
}

// One look at GitHub: which package is on its way, and which findings it carries.
function refreshSourceAccept() {
  var a = reviewState.accept;
  if (!a) return Promise.resolve();
  var token = getAuthToken(), talkId = a.talkId;
  return findSourceAcceptPrs(API, token, talkId).then(function(found) {
    var last = found.lastPr;
    var merged = !found.openPr && last && last.merged;
    return Promise.all([
      merged ? metaShaAt(API, token, talkId, last.mergeCommitSha) : null,
      merged ? metaShaAt(API, token, talkId, BRANCH) : null,
      merged ? refreshSourceCheckRun() : null,
    ]).then(function(shas) {
      if (reviewState.accept !== a) return;
      // The tree listing was read when the page loaded; a merged package has
      // moved meta.yaml since, and the report is judged against the fresh blob.
      [reviewState.talk, reviewState.findingsTalk].forEach(function(tk) { if (shas[1] && tk) tk._metaBlobSha = shas[1]; });
      var lock = acceptLockState({ openPr: found.openPr, lastPr: last, mergedMetaSha: shas[0], mainMetaSha: shas[1],
        reportMetaSha: sourceAcceptReportMetaSha(talkId), run: sourceCheckRunNow });
      var sent = a.drafts.sent();
      a.readFailed = false;
      a.lock = lock;
      a.showClosed = lock.state === 'closed' && !!sent && sent.pr === lock.pr.number;
      if (lock.state === 'free' && sent) a.drafts.setSent(null);
      if (SOURCE_ACCEPT_LOCKING.indexOf(lock.state) === -1) { a.lockedKeys = []; return; }
      if (sent && sent.pr === lock.pr.number) { a.lockedKeys = sent.keys.slice(); return; }
      return inflightKeysFromPr(API, token, talkId, lock.pr, reviewState.findingsView).then(function(keys) {
        if (reviewState.accept === a) a.lockedKeys = keys;
      });
    });
  }).catch(function(e) {
    console.warn('[SPA] source-accept state not read:', e && e.message);
    if (reviewState.accept !== a) return;
    a.lock = { state: 'unknown' };
    a.readFailed = true;
  });
}

var sourceAcceptPoll = null;

function stopSourceAcceptPoll() {
  if (sourceAcceptPoll) clearInterval(sourceAcceptPoll.timer);
  sourceAcceptPoll = null;
}

// While a package is on its way the pane looks again every OPERATOR_POLL_MS,
// and gives up after OPERATOR_WAIT_MAX_MS without a change, as the operator
// stage does.
function startSourceAcceptPoll() {
  var a = reviewState.accept;
  if (!a || SOURCE_ACCEPT_LOCKING.indexOf(a.lock.state) === -1) { stopSourceAcceptPoll(); return; }
  if (sourceAcceptPoll && sourceAcceptPoll.accept === a) return;
  stopSourceAcceptPoll();
  var poll = { accept: a, since: Date.now(), last: '' };
  poll.timer = setInterval(function() {
    if (reviewState.accept !== a || reviewState.mode !== 'findings') { stopSourceAcceptPoll(); return; }
    reloadSourceFindingsReport().then(function() {
      var seen = JSON.stringify([a.lock, reviewState.findingsView && reviewState.findingsView.status]);
      if (seen !== poll.last) { poll.last = seen; poll.since = Date.now(); }
      if (Date.now() - poll.since > OPERATOR_WAIT_MAX_MS) stopSourceAcceptPoll();
      else if (SOURCE_ACCEPT_LOCKING.indexOf(a.lock.state) === -1) stopSourceAcceptPoll();
    });
  }, OPERATOR_POLL_MS);
  sourceAcceptPoll = poll;
}

function reloadSourceFindingsReport() {
  var talkId = reviewState.talkId;
  var rawUrl = sourceCheckJsonUrl(RAW_ROOT, talkId);
  return fetchFreshestReport(API, getAuthToken(), talkId, rawUrl, {}).then(function(report) {
    if (reviewState.talkId !== talkId || reviewState.mode !== 'findings') return;
    reviewState.findingsReport = reportToHold(reviewState.findingsReport, report, findingsTalkNow());
    return refreshSourceAccept().then(function() {
      if (reviewState.talkId === talkId) showSourceFindingsNow();
    });
  });
}

function showSourceFindingsNow() {
  reviewState.findingsView = sourceFindingsView(reviewState.findingsReport, findingsTalkNow(), reviewVideoPlayable);
  pruneSourceAcceptDrafts();
  paintSourceFindings();
}

// Only a report that lists findings can say a draft's finding is gone: one
// being recomputed lists none, and would take every comment with it.
function pruneSourceAcceptDrafts() {
  var view = reviewState.findingsView;
  if (reviewState.accept && view && (view.status === 'clean' || view.status === 'attention')) reviewState.accept.drafts.prune(view);
}

function sourceAcceptRows() {
  var view = reviewState.findingsView || {};
  return (view.open || []).concat(view.declared || []);
}

function sourceAcceptSummary(pkg, drafts) {
  var rows = sourceAcceptRows();
  return pkg.keys.map(function(key) {
    var row = rows.filter(function(r) { return sourceFindingKey(r) === key; })[0];
    var draft = drafts.get(key);
    return { action: draft.action, kind: row.kind, line: row.line, text: row.text,
      comment: draft.action === 'accept' ? String(draft.comment).trim() : '' };
  });
}

function sourceAcceptErrorText(e) {
  if (e && e.code === 'stale_base') return t('src_accept.error_stale');
  if (e && e.code === 'source_accept_noop') return t('src_accept.error_noop');
  if (e && e.code === 'source_accept_yaml') return t('src_accept.error_yaml', { e: e.message });
  return (e && e.message) || String(e);
}

function sendSourceAccept() {
  var a = reviewState.accept, user = ghWriteUser(), token = getAuthToken();
  var opts = sourceAcceptOptions();
  if (!a || !user || !token || !opts || a.sending) return;
  var pkg = opts.pkg;
  if (!pkg.keys.length || pkg.missingComment.length || SOURCE_ACCEPT_LOCKING.indexOf(a.lock.state) !== -1) return;
  var summary = sourceAcceptSummary(pkg, a.drafts);
  actionLock.run('source-accept', function() {
    a.sending = 'pending.working';
    a.error = '';
    paintSourceAcceptBar();
    showSourceAcceptStatus();
    // The pane's lock may be minutes old: another device can have opened a
    // package since, and two open packages for one talk would conflict.
    return refreshSourceAccept().then(function() {
      if (a.lock.state !== 'free' && a.lock.state !== 'closed' && a.lock.state !== 'check_fell') {
        a.sending = null;
        paintSourceFindings();
        startSourceAcceptPoll();
        return;
      }
      return sendSourceAcceptNow(a, token, pkg, user, summary);
    });
  });
}

function sendSourceAcceptNow(a, token, pkg, user, summary) {
  return sendSourceAcceptPackage(API, token, { talkId: a.talkId, base: BRANCH, pkg: pkg, user: user, summary: summary,
    onStep: function(step) {
      a.sending = pendingStepKey(step);
      var live = document.getElementById('sr-action-status');
      if (live) t(a.sending).paint(live);
      paintSourceAcceptBar();
    } })
    .then(function(pr) {
      if (pr.autoMerge === false) console.warn('[SPA] auto-merge not enabled:', pr.autoMergeError);
      a.sending = null;
      a.drafts.setSent({ pr: pr.number, keys: pkg.keys });
      a.lock = { state: 'open', pr: { number: pr.number, html_url: pr.html_url, branch: pr.branch, state: 'open', merged: false } };
      a.lockedKeys = pkg.keys.slice();
      a.showClosed = false;
      paintSourceFindings();
      showSourceAcceptStatus();
      startSourceAcceptPoll();
    }, function(e) {
      a.sending = null;
      if (e && (e.status === 401 || e.status === 403)) ghWriteError(e);
      // A send can fail after its PR was made (a timeout on the last call):
      // GitHub, not this page, says whether a package is now on its way.
      return refreshSourceAccept().then(function() {
        a.error = sourceAcceptErrorText(e);
        paintSourceFindings();
        startSourceAcceptPoll();
      });
    });
}

function cancelSourceAccept() {
  var a = reviewState.accept;
  if (!a || a.lock.state !== 'open') return;
  if (!a.cancelArmed) { a.cancelArmed = true; paintSourceAcceptBar(); return; }
  var pr = a.lock.pr;
  actionLock.run('source-accept', function() {
    return cancelSourceAcceptPackage(API, getAuthToken(), pr).then(function() {
      a.cancelArmed = false;
      a.lock = { state: 'closed', pr: pr };
      a.showClosed = true;
      a.lockedKeys = [];
      stopSourceAcceptPoll();
      paintSourceFindings();
    }, function(e) {
      a.cancelArmed = false;
      a.error = sourceAcceptErrorText(e);
      paintSourceAcceptBar();
    });
  });
}

(function() {
  var pane = document.getElementById('review-findings');
  pane.addEventListener('change', function(e) {
    var box = e.target.closest('input[data-accept-key]');
    if (!box || !reviewState.accept) return;
    reviewState.accept.drafts.set(box.getAttribute('data-accept-key'),
      { selected: box.checked, action: box.getAttribute('data-accept-action') });
    paintSourceFindings();
  });
  pane.addEventListener('input', function(e) {
    var a = reviewState.accept;
    if (!a) return;
    var key = e.target.getAttribute('data-comment-key');
    if (key) { a.drafts.set(key, { comment: e.target.value }); paintSourceAcceptBar(); return; }
    if (e.target.hasAttribute('data-accept-fill')) a.fillText = e.target.value;
  });
  pane.addEventListener('click', function(e) {
    var a = reviewState.accept;
    if (!a) return;
    if (e.target.closest('[data-accept-fill-apply]')) {
      var opts = sourceAcceptOptions();
      if (!opts || !a.fillText.trim()) return;
      a.drafts.fillEmpty(opts.pkg.missingComment, a.fillText);
      paintSourceFindings();
    } else if (e.target.closest('[data-accept-send]')) {
      sendSourceAccept();
    } else if (e.target.closest('[data-accept-cancel]')) {
      cancelSourceAccept();
    }
  });
})();

function openSourceFindings() {
  var talkId = reviewState.talkId;
  reviewState.mode = 'findings';
  reviewState.videoSlug = '';
  reviewState.alignedRows = null;
  document.getElementById('review-status').style.display = 'none';
  // No player until a finding names its video; SyncPlayer.init shows the button
  // again. destroy() leaves it alone when no player was ever made.
  document.getElementById('btn-sync-player').style.display = 'none';
  reviewState.findingsView = { status: 'loading' };
  reviewState.findingsReport = null;
  reviewState.findingsTalk = null;
  stopFindingsFollow();
  sourceAcceptStart(talkId);
  paintSourceFindings();
  var token = bumpLoadToken(reviewState);
  fetchSourceCheckReport(sourceCheckJsonUrl(RAW_ROOT, talkId)).then(function(report) {
    if (!isCurrentLoad(reviewState, token)) return;
    // No index offered these findings and no report holds them: the talk has
    // no check, and opens as it would without the link.
    if (!report && reviewState.findingsOnTheLinksWord) {
      replaceReviewHash(false);
      showReview(talkId);
      return;
    }
    reviewState.findingsReport = report;
    reviewState.findingsView = sourceFindingsView(report, reviewState.talk, reviewVideoPlayable);
    paintSourceFindings();
    if (reviewState.accept) {
      refreshSourceAccept().then(function() {
        if (!isCurrentLoad(reviewState, token)) return;
        showSourceFindingsNow();
        startSourceAcceptPoll();
      });
    }
    // A review link opened from outside drew no index, so nothing asked yet.
    if (reviewState.findingsView.status === 'pending') refreshSourceCheckRun();
    startFindingsFollow();
  });
}

// --- Following the check (js/source_check_follow.js) -------------------------
// reviewState.findingsTalk is the talk as its branch has it now, and is the
// pane's alone: the blob shas of reviewState.talk are those the page read its
// text at, and an edit is sent as a change to exactly that text.
var findingsFollow = null;

function findingsTalkNow() {
  return reviewState.findingsTalk || reviewState.talk;
}

function stopFindingsFollow() {
  if (findingsFollow) clearInterval(findingsFollow.timer);
  findingsFollow = null;
}

function startFindingsFollow() {
  stopFindingsFollow();
  findingsFollow = { talkId: reviewState.talkId, meta: null, busy: false, changedAt: Date.now() };
  findingsFollow.timer = setInterval(followSourceCheck, FOLLOW_MS);
  followSourceCheck();
}

function findingsFollowed(follow) {
  return findingsFollow === follow && isReviewOpen() && reviewState.talkId === follow.talkId && reviewState.mode === 'findings';
}

// A repaint takes the reader's place away (the finding picked, the wording
// folded open), so the pane is painted only when what it shows changed.
// The lock of a package on its way is read again with it: the card would
// otherwise go on waiting for the check beside the check's own findings.
function showFindingsFollowed(follow) {
  var view = sourceFindingsView(reviewState.findingsReport, findingsTalkNow(), reviewVideoPlayable);
  if (JSON.stringify(view) === JSON.stringify(reviewState.findingsView)) return;
  follow.changedAt = Date.now();
  showSourceFindingsNow();
  if (!reviewState.accept) return;
  refreshSourceAccept().then(function() {
    if (!findingsFollowed(follow)) return;
    showSourceFindingsNow();
    startSourceAcceptPoll();
  });
}

function followSourceCheck() {
  var follow = findingsFollow;
  if (!follow) return Promise.resolve();
  if (!findingsFollowed(follow)) { stopFindingsFollow(); return Promise.resolve(); }
  if (follow.busy || document.visibilityState !== 'visible') return Promise.resolve();
  var token = getAuthToken();
  // Signed out, all a look can do is read the CDN's copy again, and a page
  // older than the report waits for nothing that copy will ever bring. The
  // timer stops asking; coming back to the tab asks once more.
  if (!token && Date.now() - follow.changedAt > OPERATOR_WAIT_MAX_MS) return Promise.resolve();
  follow.busy = true;
  return lookAtSourceCheck({
    api: API, token: token, talkId: follow.talkId, branchPath: ShareLink.branchPath(BRANCH),
    rawReportUrl: sourceCheckJsonUrl(RAW_ROOT, follow.talkId), talk: findingsTalkNow(), meta: follow.meta,
    report: reviewState.findingsReport, parseYaml: jsyaml.load,
  }).then(function(seen) {
    follow.busy = false;
    if (seen.unauthorized && getAuthToken() === token) {
      // Revoked/invalid token: the same exit loadManifest takes.
      clearAuth();
      updateAuthUI();
      showToast(t('auth.expired'));
    }
    if (!findingsFollowed(follow)) return;
    follow.meta = seen.meta;
    if (seen.talk !== reviewState.talk) reviewState.findingsTalk = seen.talk;
    // The accept flow reads the report too, and may have read a newer one meanwhile.
    reviewState.findingsReport = reportToHold(reviewState.findingsReport, seen.report, findingsTalkNow());
    showFindingsFollowed(follow);
    if (token && !seen.unauthorized && reviewState.findingsView.status === 'pending') refreshSourceCheckRun();
  });
}

// Whoever merged something in another tab comes back to see what it did.
document.addEventListener('visibilitychange', function() {
  if (document.visibilityState !== 'visible' || !findingsFollow) return;
  findingsFollow.changedAt = Date.now();
  followSourceCheck();
});

SPA.seekSourceFinding = function(videoSlug, ms) {
  if (reviewState.mode !== 'findings' || !reviewVideoPlayable(videoSlug)) return;
  if (SyncPlayer.currentVideoSlug() !== videoSlug) {
    SyncPlayer.destroy();
    SyncPlayer.init(reviewState.talkId, videoSlug);
  }
  SyncPlayer.seek(ms);
};

document.getElementById('review-findings').addEventListener('click', function(e) {
  var row = e.target.closest('[data-seek-ms]');
  if (!row) return;
  var prev = this.querySelector('.src-finding.is-current');
  if (prev) prev.classList.remove('is-current');
  row.classList.add('is-current');
  SPA.seekSourceFinding(row.dataset.seekVideo, Number(row.dataset.seekMs));
});

// The select's onchange is only one of switchReviewMode's callers.
function selectReviewModeOption(mode, videoSlug) {
  var sel = document.getElementById('review-mode-select');
  if (!sel) return;
  for (var i = 0; i < sel.options.length; i++) {
    var o = sel.options[i];
    if (o.value === mode && (mode !== 'srt' || o.dataset.video === videoSlug)) { sel.selectedIndex = i; break; }
  }
  markHeaderPick(sel);
}

SPA.switchReviewMode = function(mode, videoSlug) {
  var talkId = reviewState.talkId;
  // The list may have been replaced since, and what is read here is read as of today's (rawPin).
  reviewState.talk = talkInManifest(talkId);
  var statusEl = document.getElementById('review-status');

  selectReviewModeOption(mode, videoSlug);
  SyncPlayer.destroy();
  clearReviewContent();
  setReviewFindingsPane(mode === 'findings');
  replaceReviewHash(mode === 'findings');

  if (mode === 'findings') {
    openSourceFindings();
    return;
  }

  if (mode === 'transcript') {
    reviewState.mode = 'transcript';
    reviewState.videoSlug = '';
    localStorage.setItem('sy_review_mode_' + talkId, JSON.stringify({ mode: 'transcript' }));
    updateColHeaders();
    ensureEditSync();   // re-key: transcript target
    showReviewLoading(statusEl);
    renderReviewSkeleton();
    var talk = reviewState.talk;
    var leftSha = (talk && talk._transcriptSha && talk._transcriptSha[reviewState.leftLang]) || '';
    var rightSha = (talk && talk._transcriptSha && talk._transcriptSha[reviewState.rightLang]) || '';
    var leftUrl = rawPin('talks/' + talkId + '/transcript_' + reviewState.leftLang + '.txt', leftSha);
    var rightUrl = rawPin('talks/' + talkId + '/transcript_' + reviewState.rightLang + '.txt', rightSha);
    var tToken = bumpLoadToken(reviewState);
    reviewState.rowsLoad = Promise.all([
      fetchRepoRead(leftUrl).then(textOrNone),
      fetchRepoRead(rightUrl).then(textOrNone)
    ]).then(function(texts) {
      if (!isCurrentLoad(reviewState, tToken)) return;
      putReviewTranscripts(talk, texts);
      updateTranscriptSyncBtn();
      // Re-open the last-chosen video so leaving and returning to the
      // same talk restores the player (memory). Skipped when no saved
      // slug (first visit) or when the slug no longer points to a
      // playable video (renamed/removed).
      var savedSlug = localStorage.getItem(transcriptVideoStorageKey(talkId)) || '';
      var videos = playableVideosForTalk(reviewState.talk);
      if (savedSlug && videos.some(function(v) { return v.slug === savedSlug; })) {
        SPA.openTranscriptVideo(savedSlug);
      }
    }).catch(function(err) {
      if (!isCurrentLoad(reviewState, tToken)) return;
      clearReviewContent();
      (isOfflineError(err, navigator.onLine)
        ? t('error.offline_content') : t('review.load_error', { err: String(err) })).paint(statusEl);
      statusEl.classList.add('status-error');
    });
    return;
  }

  reviewState.mode = 'srt';
  reviewState.videoSlug = videoSlug || '';
  localStorage.setItem('sy_review_mode_' + talkId, JSON.stringify({ mode: 'srt', video: videoSlug }));
  showReviewLoading(statusEl);
  renderReviewSkeleton();

  SyncPlayer.init(talkId, videoSlug, takeReviewStartMs(videoSlug));

  var talk = reviewState.talk;
  var srcLangs = reviewSourceSrtLangs(talk, videoSlug);
  var finalLangs = (talk && talk._srtLangs && talk._srtLangs[videoSlug]) || ['uk'];
  var savedLeft = localStorage.getItem('sy_review_srt_left_' + talkId);
  var savedRight = localStorage.getItem('sy_review_srt_right_' + talkId);
  var leftLang = (savedLeft && srcLangs.indexOf(savedLeft) !== -1) ? savedLeft : (srcLangs.indexOf('en') !== -1 ? 'en' : srcLangs[0]);
  var rightLang = (savedRight && finalLangs.indexOf(savedRight) !== -1) ? savedRight : (finalLangs.indexOf('uk') !== -1 ? 'uk' : finalLangs[0]);
  reviewState.srtLeftLang = leftLang;
  reviewState.srtRightLang = rightLang;
  updateColHeaders();
  ensureEditSync();   // re-key: <video>-<rightLang> SRT target
  var rightSha = (talk && talk._srtSha && talk._srtSha[videoSlug + '/' + rightLang]) || '';
  var ukUrl = rawPin('talks/' + talkId + '/' + videoSlug + '/final/' + rightLang + '.srt', rightSha);

  var srtToken = bumpLoadToken(reviewState);
  reviewState.rowsLoad = Promise.all([
    readReviewSourceSrt(talk, videoSlug, leftLang),
    fetchRepoRead(ukUrl).then(textOrNone)
  ]).then(function(texts) {
    if (!isCurrentLoad(reviewState, srtToken)) return;
    putReviewSubtitles(talk, texts);
  }).catch(function(err) {
    if (!isCurrentLoad(reviewState, srtToken)) return;
    clearReviewContent();
    reviewState.ukBlocks = LOST_SUBTITLES;
    refreshReviewMap();
    (isOfflineError(err, navigator.onLine)
      ? t('error.offline_content') : t('review.srt_load_error', { err: String(err) })).paint(statusEl);
    statusEl.classList.add('status-error');
  });
};

// The files of the two columns, read for `talk`: a corrected file is made for the version that this talk
// names, so the rows and the talk change together.
function putReviewTranscripts(talk, texts) {
  reviewState.talk = talk;
  reviewState.leftParas = parseTranscript(texts[0]).paragraphs;
  reviewState.rightParsed = parseTranscript(texts[1]);
  reviewState.rightParas = reviewState.rightParsed.paragraphs;
  if (reviewState.videoCues) reviewState.paragraphTimings = matchParagraphsToSrt(reviewState.rightParas, reviewState.videoCues);
  loadReviewEditsForMode();
  renderReview();
  document.getElementById('review-status').style.display = 'none';
}

function putReviewSubtitles(talk, texts) {
  var s = reviewState, ukBlocks = parseSRT(texts[1]);
  var aligned = alignSubtitlesByTime(parseSRT(texts[0]), ukBlocks);
  s.talk = talk;
  s.leftParas = aligned.map(function(r) { return r.en ? r.en.text : ''; });
  s.rightParas = aligned.map(function(r) { return r.uk ? r.uk.text : ''; });
  s.alignedRows = aligned;
  // SRT edits live in the canonical per-block store (js/edit_store.js),
  // shared with the preview view of the same video+lang. Legacy row-keyed
  // edits migrate lazily here — the first moment the row->block map exists.
  s.ukBlocks = ukBlocks;
  s.rowToBlock = mapRowsToBlockIdx(aligned, ukBlocks);
  var mig = migrateReviewSrtEdits(s.talkId, s.videoSlug, s.srtLeftLang, s.srtRightLang, s.rowToBlock, localStorage);
  s._legacyEdits = !!(mig && mig.error);
  retireLandedReviewSrtEdits();
  loadReviewEditsForMode();
  renderReview();
  document.getElementById('review-status').style.display = 'none';
}

function renderReview() {
  var grid = document.getElementById('review-grid');
  // Keep the header row (the first 2 children).
  while (grid.children.length > 2) grid.removeChild(grid.lastChild);

  var isSrt = reviewState.mode === 'srt';

  if (isSrt) {
    renderReviewSrt(grid);
  } else {
    renderReviewTranscript(grid);
    // Re-stamp data-ms-start and timecode labels after a rebuild
    // (revert, language switch, edit refresh) so the transcript-mode
    // video sync survives re-renders without the user re-picking.
    if (reviewState.paragraphTimings) {
      applyTranscriptTimings(reviewState.paragraphTimings);
    }
  }
  updateRevertBtn();
  SyncPlayer.invalidateHighlight();
  refreshReviewMap();
  if (editSync) editSync.notifyRedraw();
}

// An error left by the load before would read as the answer to this one.
function showReviewLoading(statusEl) {
  t('review.loading').paint(statusEl);
  statusEl.classList.remove('status-error');
  statusEl.style.display = 'block';
}

function renderReviewSkeleton() {
  var grid = document.getElementById('review-grid');
  while (grid.children.length > 2) grid.removeChild(grid.lastChild);
  // Use a dedicated `.skeleton` class (not `.cell`) so tests/helpers
  // that wait on `.cell.uk` / `.cell.en` still correctly distinguish
  // real content from placeholder shimmer.
  for (var i = 0; i < 12; i++) {
    var d = document.createElement('div');
    d.className = 'skeleton-cell';
    grid.appendChild(d);
  }
}

// Counter for unique cell label ids so contenteditable cells can aria-labelledby them.
var _cellLabelSeq = 0;
function cellLabel(text) {
  var id = 'cell-label-' + (++_cellLabelSeq);
  return { html: '<div id="' + id + '" class="cell-label">' + text + '</div>', id: id };
}

function renderReviewTranscript(grid) {
  var n = Math.max(reviewState.leftParas.length, reviewState.rightParas.length);
  for (var i = 0; i < n; i++) {
    var left = reviewState.leftParas[i] || '';
    var right = reviewState.rightParas[i] || '';
    var edited = reviewState.edits[i] !== undefined;
    var marked = reviewState.marks[i] !== undefined;
    var displayRight = edited ? reviewState.edits[i] : right;
    var label = 'P' + (i+1);

    var leftLbl = cellLabel(label);
    var leftDiv = document.createElement('div');
    leftDiv.className = 'cell en';
    leftDiv.innerHTML = leftLbl.html + '<span class="cell-source">' + esc(left) + '</span>';

    var rightLbl = cellLabel(label);
    var rightDiv = document.createElement('div');
    rightDiv.className = 'cell uk' + (edited ? ' edited' : '') + (marked ? ' marked' : '');
    rightDiv.innerHTML = rightLbl.html +
      '<button type="button" class="cell-revert" data-idx="' + i + '"' + t('btn.revert_cell').attr('title') + t('btn.revert_cell').attr('aria-label') + '>↺</button>' +
      '<div class="cell-text" contenteditable="true" role="textbox" aria-multiline="true" aria-labelledby="' + rightLbl.id + '" data-idx="' + i + '">' +
      esc(displayRight) + '</div>';
    rightDiv.querySelector('.cell-text').addEventListener('input', (function(idx) { return function() { onReviewEdit(idx, this); }; })(i));
    rightDiv.querySelector('.cell-revert').addEventListener('click', (function(idx) { return function(e) { e.stopPropagation(); SPA.revertEdit(idx); }; })(i));

    grid.appendChild(leftDiv);
    grid.appendChild(rightDiv);
  }
}

function renderReviewSrt(grid) {
  var aligned = reviewState.alignedRows || [];
  // Build grouped rows: each EN block spans all its aligned UK blocks and vice versa
  // Use CSS subgrid-like approach: each aligned row = one grid row, blocks span multiple rows
  var enUsed = {}, ukUsed = {};
  var rowIdx = 0;

  for (var i = 0; i < aligned.length; i++) {
    var row = aligned[i];
    var enTc = row.en ? msToTC(row.en.startMs) + ' – ' + msToTC(row.en.endMs) : '';
    var ukTc = row.uk ? msToTC(row.uk.startMs) + ' – ' + msToTC(row.uk.endMs) : '';

    // EN cell: skip if this EN block was already rendered (spanning)
    var enKey = row.en ? row.en.startMs + '_' + row.en.endMs : null;
    var ukKey = row.uk ? row.uk.startMs + '_' + row.uk.endMs : null;

    // Count how many aligned rows this EN block spans
    var enSpan = 1, ukSpan = 1;
    if (enKey && !enUsed[enKey]) {
      for (var j = i + 1; j < aligned.length; j++) {
        var nextEn = aligned[j].en;
        if (nextEn && nextEn.startMs === row.en.startMs && nextEn.endMs === row.en.endMs) enSpan++;
        else break;
      }
    }
    if (ukKey && !ukUsed[ukKey]) {
      for (var j = i + 1; j < aligned.length; j++) {
        var nextUk = aligned[j].uk;
        if (nextUk && nextUk.startMs === row.uk.startMs && nextUk.endMs === row.uk.endMs) ukSpan++;
        else break;
      }
    }

    if (enKey && !enUsed[enKey]) {
      enUsed[enKey] = true;
      var leftDiv = document.createElement('div');
      leftDiv.className = 'cell en';
      leftDiv.dataset.msStart = row.en.startMs;
      if (enSpan > 1) leftDiv.style.gridRow = 'span ' + enSpan;
      leftDiv.innerHTML = cellLabel(enTc).html + esc(row.en.text);
      grid.appendChild(leftDiv);
    } else if (!enKey) {
      var leftDiv = document.createElement('div');
      leftDiv.className = 'cell en';
      leftDiv.innerHTML = cellLabel('').html;
      grid.appendChild(leftDiv);
    }

    if (ukKey && !ukUsed[ukKey]) {
      ukUsed[ukKey] = true;
      var rightDiv = document.createElement('div');
      rightDiv.className = 'cell uk' + (reviewState.edits[rowIdx] !== undefined ? ' edited' : '') + (reviewState.marks[rowIdx] !== undefined ? ' marked' : '');
      rightDiv.dataset.msStart = row.uk.startMs;
      if (ukSpan > 1) rightDiv.style.gridRow = 'span ' + ukSpan;
      var displayRight = reviewState.edits[rowIdx] !== undefined ? reviewState.edits[rowIdx] : row.uk.text;
      var ukLbl = cellLabel(ukTc);
      rightDiv.innerHTML = ukLbl.html +
        '<button type="button" class="cell-revert" data-idx="' + rowIdx + '"' + t('btn.revert_cell').attr('title') + t('btn.revert_cell').attr('aria-label') + '>↺</button>' +
        '<div class="cell-text" contenteditable="true" role="textbox" aria-multiline="true" aria-labelledby="' + ukLbl.id + '" data-idx="' + rowIdx + '">' +
        esc(displayRight) + '</div>';
      rightDiv.querySelector('.cell-text').addEventListener('input', (function(idx) { return function() { onReviewEdit(idx, this); }; })(rowIdx));
      rightDiv.querySelector('.cell-revert').addEventListener('click', (function(idx) { return function(e) { e.stopPropagation(); SPA.revertEdit(idx); }; })(rowIdx));
      grid.appendChild(rightDiv);
    } else if (!ukKey) {
      var rightDiv = document.createElement('div');
      rightDiv.className = 'cell uk';
      rightDiv.innerHTML = cellLabel('').html;
      grid.appendChild(rightDiv);
    }

    rowIdx++;
  }
}

function onReviewEdit(idx, el) {
  // Sanitizing on READ keeps the store clean without disturbing the caret. The
  // language follows the column (see reviewRightLang): typography must not touch
  // an English or Hindi right column.
  var text = sanitizeEditedText(el.innerText, reviewRightLang());
  var orig = reviewState.rightParas[idx] || '';
  var cell = el.closest('.cell.uk');
  if (text === orig) { delete reviewState.edits[idx]; if (cell) cell.classList.remove('edited'); }
  else { reviewState.edits[idx] = text; if (cell) cell.classList.add('edited'); }
  saveReview();
}

// SRT edits are keyed by aligned-row index, which depends on the video and the
// chosen source/final languages, so they need their own storage key, separate
// from transcript edits (keyed by paragraph index): a shared key lets the two
// clobber each other.
function reviewStorageKey() {
  if (reviewState.mode === 'srt') {
    return 'review_srt_' + reviewState.talkId + '_' + reviewState.videoSlug
      + '_' + reviewState.srtLeftLang + '_' + reviewState.srtRightLang;
  }
  return transcriptReviewKey(reviewState.talkId, reviewState.rightLang);
}

// From a mode switch until its files arrive, and for good if they never do, the
// in-memory rows/edits belong to the PREVIOUS view while mode/videoSlug already
// point at the new one — an openEditor export would mix the two. Drop the
// in-memory content: every edit is already persisted under its own key on each
// keystroke, so nothing is lost, and the next successful load restores it via
// loadReviewEditsForMode.
function clearReviewContent() {
  reviewState.leftParas = [];
  reviewState.rightParas = [];
  reviewState.alignedRows = null;
  reviewState.rightParsed = null;
  reviewState.ukBlocks = null;
  reviewState.rowToBlock = null;
  reviewState.marks = {};
  reviewState.edits = {};
  updateRevertBtn();
}

// Restore saved marks/edits for the current mode (and, for SRT, the current
// video + language pair) instead of discarding them. In SRT mode the edits
// come from the canonical per-block store (shared with preview), projected
// onto rows; the legacy key keeps only marks and unmappable row edits.
function loadReviewEditsForMode() {
  try {
    var s = JSON.parse(localStorage.getItem(reviewStorageKey()) || '{}');
    reviewState.marks = s.marks || {};
    if (reviewState.mode === 'srt' && reviewState.rowToBlock && !reviewState._legacyEdits) {
      reviewState.edits = loadReviewRowEdits(reviewState.talkId, reviewState.videoSlug,
        reviewState.srtLeftLang, reviewState.srtRightLang, reviewState.rowToBlock, localStorage);
    } else {
      reviewState.edits = s.edits || {};
    }
  } catch (e) {
    reviewState.marks = {};
    reviewState.edits = {};
  }
  keepRowsForSync();
}

function saveReview() {
  if (reviewState.mode === 'srt' && reviewState.rowToBlock && !reviewState._legacyEdits) {
    // Split row-keyed edits: block-mapped ones go to the canonical store
    // (shared with preview), rows without a subtitle block stay in the
    // legacy key alongside the marks. MERGE into the canonical store (never
    // replace) so a canonical block edit with no aligned row here — e.g. a
    // preview edit on a block alignSubtitlesByTime couldn't pair — survives.
    var split = splitReviewRowEdits(reviewState.edits, reviewState.rowToBlock);
    var mergedCanonical = mergeReviewEditsIntoCanonical(
      loadSrtEdits(reviewState.talkId, reviewState.videoSlug, reviewState.srtRightLang, localStorage),
      reviewState.edits, reviewState.rowToBlock);
    saveSrtEdits(reviewState.talkId, reviewState.videoSlug, reviewState.srtRightLang,
      mergedCanonical, localStorage);
    if (Object.keys(reviewState.marks).length || Object.keys(split.legacy).length) {
      localStorage.setItem(reviewStorageKey(),
        JSON.stringify({ marks: reviewState.marks, edits: split.legacy }));
    } else {
      localStorage.removeItem(reviewStorageKey());
    }
  } else {
    localStorage.setItem(reviewStorageKey(), JSON.stringify({ marks: reviewState.marks, edits: reviewState.edits }));
  }
  updateRevertBtn();
  if (editSync) editSync.notifyEdit();
}

SPA.revertEdit = function(idx) {
  delete reviewState.edits[idx];
  var textEl = document.querySelector('.cell-text[data-idx="' + idx + '"]');
  if (textEl) {
    textEl.textContent = reviewState.rightParas[idx] || '';
    var cell = textEl.closest('.cell.uk');
    if (cell) cell.classList.remove('edited');
  }
  saveReview();
  syncRevertSoon();
  showToast(t('toast.reverted', { n: idx + 1 }));
};

SPA.revertAllEdits = function() {
  var n = Object.keys(reviewState.edits).length;
  if (!n) return;
  SPA.confirm({
    title: t('confirm.revert_all', { n: n, word: plural(n, 'edits') }),
    body: t('modal.clear_edits_body'),
    confirmLabel: t('modal.revert'),
    cancelLabel: t('modal.cancel'),
    danger: true,
  }).then(function(ok) {
    if (!ok) return;
    reviewState.edits = {};
    saveReview();
    syncRevertSoon();
    renderReview();
    showToast(t('toast.all_reverted'));
  });
};

function updateRevertBtn() {
  var ec = Object.keys(reviewState.edits).length;
  var btn = document.getElementById('btn-revert-all');
  if (!btn) return;
  btn.style.display = ec > 0 ? 'inline-block' : 'none';
  (ec > 0 ? t('fmt.count', { label: t('btn.revert_all'), n: ec }) : t('btn.revert_all')).paint(btn);
}

// Path + label of the file the review view edits (the right column). Shared
// by the issue body, the GitHub-editor flow and the signed-in PR flow.
function reviewFilePath() {
  var isSrt = reviewState.mode === 'srt';
  return {
    isSrt: isSrt,
    path: isSrt
      ? 'talks/' + reviewState.talkId + '/' + reviewState.videoSlug + '/final/' + (reviewState.srtRightLang) + '.srt'
      : 'talks/' + reviewState.talkId + '/transcript_' + reviewState.rightLang + '.txt',
    label: isSrt ? 'Subtitles' : 'Transcript'
  };
}

// One lock for every signed-in write action. These are chains of sequential
// GitHub calls — seconds of wall clock — so a second click would create a
// second branch and a second PR. Keys are per action, so Finalize and
// Create-PR never block each other.
var actionLock = createActionLock();

// withBusyButton(btn, key, fn): dress the trigger for the length of the action
// and narrate its phase. Every decision — paint, restore, refuse — lives in
// js/pending_action.js where the Node suite can reach it; this supplies only
// the three things the module cannot see: the lock, the translator, and the
// page's shared aria-live region.
var withBusyButton = createBusyRunner({
  lock: actionLock,
  t: t,
  announce: function(msg) {
    var el = document.getElementById('sr-action-status');
    if (el) paintText(el, msg);
  }
});

// Success dialog for a created issue/PR: window.open must happen on the
// dialog's confirm click (a user gesture) or popup blockers eat it.
//
// The button says "View on GitHub", not the paste flows' "Open GitHub": under
// a "PR created" title, "Open the PR" reads as an invitation to create one.
// The two labels are separate keys because the paste dialogs' body text names
// their button verbatim.
function ghCreatedDialog(titleKey, res) {
  SPA.confirm({
    title: t(titleKey),
    body: '<a href="' + safeHref(res.html_url) + '" target="_blank" rel="noopener">#' + res.number + '</a>',
    confirmLabel: t('modal.view_on_github'),
    singleButton: true
  }).then(function(ok) { if (ok) window.open(res.html_url, '_blank', 'noopener'); });
}

// Shared failure path for signed-in write calls. 401 = revoked token → silent
// sign-out; an error carrying .branch (the PR chain died after the branch was
// pushed) links to the orphan branch; anything else is a toast.
function ghWriteError(err) {
  console.warn('GitHub write failed:', err && err.status, err && err.message);
  if (err && err.status === 401) {
    clearAuth();
    updateAuthUI();
    showToast(t('auth.expired'));
    return;
  }
  // 403 "Resource not accessible by integration" covers TWO distinct causes;
  // the permissions probe tells them apart: push=false → the USER has not
  // been added to the repo (degrade to read-only mode); push=true → the App
  // itself is missing a permission / not installed. Name the right fix
  // instead of echoing the opaque API message (or blaming the wrong party).
  if (isIntegrationAccessError(err)) {
    getRepoPermissions(API, getAuthToken())
      .then(function(p) {
        if (!p.push) {
          if (!hasNoWrite()) {
            saveNoWrite();
            updateAuthUI();
          }
          showToast(t('gh.no_repo_access'), 6000);
        } else {
          showToast(t('gh.no_app_access'), 6000);
        }
      })
      .catch(function() { showToast(t('gh.no_app_access'), 6000); });
    return;
  }
  var msg = err && err.message ? t('fmt.detail', { msg: t('gh.error'), detail: err.message }) : t('gh.error');
  if (err && err.branch) {
    var burl = 'https://github.com/' + REPO + '/tree/' + err.branch;
    SPA.confirm({
      title: t('pr.failed'),
      body: msg.html() + '<br><br><a href="' + safeHref(burl) + '" target="_blank" rel="noopener">' + esc(err.branch) + '</a>',
      confirmLabel: 'OK',
      singleButton: true
    });
    return;
  }
  showToast(msg, 4000);
}

// Signed-in issue path: POST /issues directly (no URL-length limit, no
// clipboard round-trip).
function submitIssueViaApi(issueTitle, issueBody) {
  return createIssue(API, getAuthToken(),
    { title: issueTitle, body: issueBody, labels: ['review:pending'] })
    .then(function(res) { ghCreatedDialog('issue.created', res); })
    .catch(ghWriteError);
}

// === Edit auto-sync (signed-in) ===
// Review/preview edits replicate in the background to a state file on a
// deterministic branch with a draft PR. Logic: js/edit_sync.js +
// js/github_api.js; this block wires lifecycle (route/auth), the status chip and
// re-renders.
var editSync = null;
// By branch: the open view's engine, and those of views left before all they were given was sent.
var editSyncs = {};
// By branch: has it merged with its view not there to show it, or typed in? See showMergeThatWaits.
var mergesToShow = {};
var markerSync = null;

// Stroke SVG icons (project rule: no emoji in UI controls).
// Per-status label (accessible name + hover tooltip). The visible glyph folds
// these into three cloud tones (see sync_status_view.js), but the text keeps
// the precise state for screen readers and the title tooltip.
var SYNC_LABELS = { synced: 'sync.synced', syncing: 'sync.syncing', pending: 'sync.pending',
  error: 'sync.error', ready: 'sync.ready' };

// Paint one cloud chip (prefix 'sync' or 'marker') from an engine status.
// The state word lives on in the DOM (sr-only) as the button's accessible name
// and drives the hover tooltip; the cloud colour carries the three tones.
function paintSyncChip(prefix, status) {
  var chip = document.getElementById(prefix + '-chip');
  if (!chip) return;
  var vis = syncStatusVisual(status);
  if (vis.hidden) {
    chip.style.display = 'none';
    var dd0 = document.getElementById(prefix + '-chip-dropdown');
    if (dd0) dd0.classList.remove('open');
    return;
  }
  chip.style.display = '';
  var label = t(SYNC_LABELS[status] || status);
  label.paint(document.getElementById(prefix + '-chip-text'));
  var iconEl = document.getElementById(prefix + '-chip-icon');
  iconEl.className = 'sync-cloud sync-cloud--' + vis.tone;
  iconEl.innerHTML = syncCloudSvg(vis.tone);
  label.paintAttr(document.getElementById(prefix + '-chip-btn'), 'title');
}

function currentSyncTalkId() {
  var target = talkHashTarget(location.hash.slice(1));
  return target && target.talkId;
}

// The file-scoped sync target of the currently open view: the preview and the
// review-SRT of a video+lang share one target (same committed file); the
// review-transcript is its own target. Returns null while a view's async load
// has not populated its state yet — the view's own ensureEditSync() call
// re-keys once the state (video/lang/mode) is known.
function activeSyncTarget(talkId) {
  var reviewOpen = document.getElementById('view-review').classList.contains('active');
  if (reviewOpen && reviewState && reviewState.talkId === talkId) {
    if (reviewState.mode === 'srt' && reviewState.videoSlug) {
      return srtSyncTarget(talkId, reviewState.videoSlug, reviewState.srtRightLang || 'uk');
    }
    return transcriptSyncTarget(talkId, reviewState.rightLang || 'uk');
  }
  var previewOpen = document.getElementById('view-preview').classList.contains('active');
  if (previewOpen && previewState && previewState.talkId === talkId && previewState.videoSlug) {
    return srtSyncTarget(talkId, previewState.videoSlug, previewState.srtLang || 'uk');
  }
  return null;
}

// (Re)create the engine for the active view's sync target, leave it when not
// on a talk view, or tear every one down when signed out. Idempotent and
// target-aware: called from route(), updateAuthUI() AND every mode/video/lang
// switch, it re-keys the engine (new branch/state/PR) whenever the target changes.
function ensureEditSync() {
  var talkId = currentSyncTalkId();
  // ghWriteUser() is null in read-only mode (signed in, no repo write access) —
  // attaching the engine would 403 on every push. updateAuthUI() calls this on
  // the write-access transition, so the engine detaches/attaches automatically.
  var user = ghWriteUser(), token = getAuthToken();
  if (!user || !token || typeof createSyncEngine === 'undefined') {
    destroyEditSync();
    return;
  }
  if (!talkId) { leaveEditSync(); return; }
  // What is done to the text waits for today's file (onTodaysFile), and so does
  // what sends it. useManifest comes back.
  if (isOnKeptList()) return;
  // Navigated to a different talk: leave the old talk's engine now; the new
  // view re-keys when its state is ready.
  if (editSync && editSync.talkId !== talkId) leaveEditSync();
  var tgt = activeSyncTarget(talkId);
  if (!tgt) return;                                   // view not ready yet
  if (editSync && editSync.talkId === talkId && editSync.target === tgt.slug) {
    // Same target, engine kept — but the VIEW/mode may have changed (preview and
    // review-SRT share the <video>-<lang> target). Re-render so the marker-mode
    // gate applies: every view/mode/lang switch passes through here.
    renderSyncStatus(editSync.getInfo().status, editSync.getInfo());
    return;
  }
  leaveEditSync();
  var branch = makeSyncBranchName(user.login, talkId, tgt.slug);
  var engine = editSyncs[branch] || createSyncEngine({
    api: API,
    owner: REPO.split('/')[0],
    token: token,
    login: user.login,
    talkId: talkId,
    target: tgt.slug,
    entryFilter: tgt.filter,
    base: BRANCH,
    branch: branch,
    storage: localStorage,
    gh: {
      getFileContent: getFileContent,
      getFileVersions: getFileVersions,
      getFileCommits: getFileCommits,
      getMergeBase: getMergeBase,
      getBranchHeadSha: getBranchHeadSha,
      createRef: createRef,
      putFile: putFile,
      deleteFile: deleteFile,
      createPull: createPull,
      findOpenPrByHead: findOpenPrByHead,
      listPrsByHead: listPrsByHead,
      markPullReady: markPullReady,
      convertPullToDraft: convertPullToDraft,
      closePull: closePull,
      deleteRef: deleteRef,
    },
    isOffline: isOfflineError,
    buildFiles: function() {
      return engine.makeFile ? [Object.assign({ path: tgt.filePath }, engine.makeFile())] : [];
    },
    filePath: tgt.filePath,
    editsKey: tgt.editsKey,
    legacyEditsKeys: tgt.legacyEditsKeys,
    editsLang: tgt.editsLang,
    parseFile: syncFileTexts(tgt.fileKind),
    mergeFile: function(before, made, after) { return mergeByHand(tgt.fileKind, before, made, after); },
    // Invisible characters only -- these are whole rebuilt files.
    sanitize: sanitizeInvisible,
    // One let go may still be waiting for an answer.
    onStatus: function(status, info) { if (engine === editSyncs[branch]) onSyncStatus(status, info); },
    onRemoteApplied: function(keys, isMerged) {
      if (engine === editSync) onSyncRemoteApplied(isMerged);
      else if (isMerged) mergesToShow[branch] = true;
    },
  });
  engine.talkId = talkId;
  engine.target = tgt.slug;
  editSync = editSyncs[branch] = engine;
  keepRowsForSync();
  engine.attach();
  renderSyncStatus(engine.getInfo().status, engine.getInfo());
}

// A sync target's file as the texts its edits are keyed against: an SRT by
// block, a transcript by paragraph — the parsers the views themselves load
// the file with, so an index means here what it means in the edit store.
function syncFileTexts(fileKind) {
  if (fileKind === 'srt') {
    return function(content) { return parseSRT(content).map(function(block) { return block.text; }); };
  }
  return function(content) { return parseTranscript(content).paragraphs; };
}

function eachEditSync(act) {
  Object.keys(editSyncs).forEach(function(branch) { act(editSyncs[branch]); });
}

// The target of the view on screen, where this engine is that view's: while the next view of a talk is
// still to come, the engine is the one of the view before.
function ownSyncTarget(sync) {
  var tgt = sync && activeSyncTarget(sync.talkId);
  return tgt && tgt.slug === sync.target ? tgt : null;
}

// The corrected file is made of the rows its view has read and of the edits this browser holds by
// then. The rows stay with the engine, for the view may be left before that file has gone out.
function keepRowsForSync() {
  var sync = editSync, tgt = ownSyncTarget(sync);
  if (!tgt) return;
  var isSrt = tgt.fileKind === 'srt';
  var isReview = document.getElementById('view-review').classList.contains('active');
  var rows = !isSrt ? reviewState.rightParsed : isReview ? reviewState.ukBlocks : previewState.subtitles;
  if (!rows || !(isSrt ? rows : rows.paragraphs).length) return;
  // On the legacy store the review's edits are still by row, not by block.
  var rowsKey = isSrt && isReview && reviewState._legacyEdits ? reviewStorageKey() : null;
  var rowToBlock = reviewState.rowToBlock;
  var sha = tgt.shaIn(isReview ? reviewState.talk : previewState.talk);
  var fileWith = isSrt ? applyEditsToSrt : editedTranscript;
  sync.makeFile = function(ofRows) {
    var stored = readJson(localStorage, rowsKey || tgt.editsKey) || {};
    var edits = rowsKey ? splitReviewRowEdits(stored.edits, rowToBlock).canonical : isSrt ? coerceEditMap(stored) : stored.edits || {};
    return { content: fileWith(ofRows || rows, edits), asRead: fileWith(ofRows || rows, sync.typedOver()), sha: sha };
  };
  showMergeThatWaits();
}

// Would each correction kept here stand in this version of the file under the number it has now? The sync
// puts them into any version at their place, so it is asked what it would send.
function areEditsInPlace(sync, tgt, content) {
  var made = sync.makeFile(), texts = syncFileTexts(tgt.fileKind);
  var sent = mergeByHand(tgt.fileKind, made.asRead, made.content, content);
  var rows = tgt.fileKind === 'srt' ? parseSRT(content) : parseTranscript(content);
  return sameData(texts(sent), texts(sync.makeFile(rows).content));
}

// What is unsent as a view is left goes out at once, and its engine ends with the last of it. One
// without the rows can make no file: what it found in this browser waits for the next visit.
function leaveEditSync() {
  var left = editSync;
  editSync = null;
  if (left && !endSyncIfSent(left) && !actionLock.isBusy(finalizeLockKey(left.getInfo()))) left.flush();
  renderSyncStatus('idle', null);
}

function endSyncIfSent(engine) {
  if (engine.makeFile && engine.isToSend()) return false;
  engine.destroy();
  delete editSyncs[engine.getInfo().branch];
  return true;
}

// Signed out: nothing more goes out on this token.
function destroyEditSync() {
  eachEditSync(function(engine) { engine.destroy(); });
  editSyncs = {};
  editSync = null;
  renderSyncStatus('idle', null);
}

function onSyncStatus(status, info) {
  // A background 401 means the token was revoked — same silent sign-out the
  // foreground write paths perform (ghWriteError).
  if (status === 'error' && info && info.error && info.error.kind === 'auth') {
    destroyEditSync();
    clearAuth();
    updateAuthUI();
    showToast(t('auth.expired'));
    return;
  }
  if (!editSync || info.branch !== editSync.getInfo().branch) { endSyncIfSent(editSyncs[info.branch]); return; }
  renderSyncStatus(status, info);
}

// Remote edits just landed in localStorage (pull/merge) — refresh whichever
// talk view is open so the cells show them without a reload. In-memory state
// is ALWAYS reloaded (a later save must not clobber the merged storage), but
// the DOM re-render is skipped while the user is typing in a field — it
// would drop their caret; the next render picks the changes up. It waits for
// a frame, which a tab in the background gets once it is looked at: every
// letter typed in another tab calls this, and a long talk takes a third of a
// second to draw.
function syncUserIsTyping() {
  var el = document.activeElement;
  return document.hasFocus() && !!(el && (el.isContentEditable || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA'));
}

function isReviewOpen() {
  return document.getElementById('view-review').classList.contains('active') && !!reviewState.talkId;
}

function isPreviewOpen() {
  return document.getElementById('view-preview').classList.contains('active') && !!(previewState && previewState.talkId);
}

// What is read stays at its place on the screen, though the rows above it come back longer, shorter or fewer. It is
// held by the row nearest to the middle, of those that say what no other does.
function keepingThePlace(redraw) {
  function rows() {
    return Array.from(document.querySelectorAll('#review-grid .cell.uk .cell-text'), function(cell) {
      return { text: cell.textContent, top: cell.getBoundingClientRect().top };
    });
  }
  function theOnly(all, text) {
    var same = all.filter(function(row) { return row.text === text; });
    return same.length === 1 && same[0];
  }
  var middle = (document.getElementById('sync-player-bar').getBoundingClientRect().bottom + window.innerHeight) / 2;
  var before = rows().sort(function(a, b) { return Math.abs(a.top - middle) - Math.abs(b.top - middle); });
  redraw();
  var after = rows();
  var held = before.find(function(row) { return theOnly(before, row.text) && theOnly(after, row.text); });
  if (held) window.scrollBy(0, theOnly(after, held.text).top - held.top);
}

// A merged PR has decided on corrections made here, and they are gone. What is on screen was read before the
// merge: it is read again where it stands, unless a correction made since would come to stand elsewhere.
// Rows still on their way are from before the merge too, and would cover what is shown ahead of them.
function showMerged() {
  var load = reviewState.rowsLoad, list = manifest, branch = editSync.getInfo().branch;
  function isLeft() { return !editSync || editSync.getInfo().branch !== branch; }
  // For rows to take the place of, and for the caret to leave them. The EN check has no rows.
  function isToWait() {
    return isLeft() || !editSync.makeFile || !ownSyncTarget(editSync)
      || (isReviewOpen() && reviewState.mode === 'findings') || syncUserIsTyping();
  }
  mergesToShow[branch] = false;
  return Promise.resolve(load).then(function() {
    if (isToWait()) return 'later';
    var sync = editSync, tgt = ownSyncTarget(sync);
    return loadManifest().then(function(m) {
      var talk = m.talks.find(function(tk) { return tk.id === sync.talkId; }), sha = talk && tgt.shaIn(talk);
      if (!sha || sha === sync.makeFile().sha) return 'never';
      return Promise.all([
        isReviewOpen() ? readReviewSource(talk, m) : null,
        readListed(tgt.filePath, sha, m)
      ]).then(function(texts) {
        if (isToWait()) return 'later';
        if (load !== reviewState.rowsLoad || list !== manifest) return showMerged();
        if (!areEditsInPlace(sync, tgt, texts[1])) return 'never';
        useManifest(m);
        updateLastModifiedUI();
        setRefreshFresh(false);
        var put = reviewState.mode === 'srt' ? putReviewSubtitles : putReviewTranscripts;
        if (isReviewOpen()) keepingThePlace(function() { put(talk, texts); });
        return 'shown';
      });
    });
  }).catch(function(e) {
    console.warn('[SPA] The merged text was not read:', e);
    return 'never';
  }).then(function(outcome) {
    mergesToShow[branch] = outcome === 'later';
    if (outcome === 'never') redrawEdits();
    return outcome;
  });
}

function showMergeThatWaits() {
  if (editSync && mergesToShow[editSync.getInfo().branch]) showMerged();
}

function onSyncRemoteApplied(isMerged) {
  if (isReviewOpen()) {
    loadReviewEditsForMode();
    updateRevertBtn();
  }
  if (isPreviewOpen()) {
    var cache = {};
    (previewState._editLangs || [previewState.srtLang || 'uk']).forEach(function(l) {
      cache[l] = loadPreviewLangEdits(previewState.talkId, previewState.videoSlug, l, localStorage);
    });
    previewState.edits = cache;
    updateClearBtn();
  }
  if (isMerged) showMerged(); else redrawEdits();
}

var _isRedrawAsked = false;
function redrawEdits() {
  if (_isRedrawAsked || syncUserIsTyping()) return;
  _isRedrawAsked = true;
  var field = document.activeElement;
  requestAnimationFrame(function() {
    _isRedrawAsked = false;
    // A caret put into a cell since would be lost, with the letters typed after it.
    if (document.activeElement !== field && syncUserIsTyping()) return;
    if (isReviewOpen()) renderReview();
    if (isPreviewOpen()) renderEditList();
  });
}

// The preview shows one sync chip per mode: the edit chip belongs to edit mode
// (and to review), the marker chip to marker mode. Suppress the edit chip while
// preview marker mode is active so the two never stack (the engine keeps running
// in the background — edits made in edit mode still sync while markers are shown).
function previewMarkerModeActive() {
  var previewOpen = document.getElementById('view-preview').classList.contains('active');
  return !!(previewOpen && previewState && previewState.mode === 'marker');
}

function renderSyncStatus(status, info) {
  // The edit chip is suppressed while preview marker mode is active (the marker
  // chip takes over) and whenever there is no engine attached.
  paintSyncChip('sync', (!editSync || previewMarkerModeActive()) ? 'idle' : status);
  // The export control reads the same engine (burnSourceRef), and every status
  // transition, engine attach and teardown funnels through this paint, so the
  // export writer runs here too — otherwise a download button disabled to "wait
  // for the sync" stays dead after the cloud turns green. No cycle:
  // updateExportUi() never paints the chip back.
  updateExportUi();
  updateShareUi();
}

// The chip is the whole signed-in lifecycle: its dropdown carries the PR
// link, the finalize action, a manual sync and the local backup.
SPA.syncChipClick = function() {
  if (!editSync) return;
  toggleSyncDropdown(editSync.getInfo());
};

// Per-ENGINE, not global: the sync branch is deterministic per talk+target, so
// keying on it means finalizing one talk cannot make the Finalize item vanish
// from another talk the user opens while the chain is still in the air.
// Without a branch there is no per-talk key to be had, and falling back to a
// shared one would reinstate exactly that cross-talk blocking — so return
// null and let the caller refuse instead.
function finalizeLockKey(inf) {
  return (inf && inf.branch) ? 'sync-finalize:' + inf.branch : null;
}

// Fired from a dropdown item that closes itself, so there is no button to
// dress: the chip carries the wait instead (finalize() claims the progress
// tone before its first call). The lock is still needed — re-opening the
// dropdown and clicking again would fire a second finalize chain.
SPA.syncFinalize = function() {
  if (!editSync) return;
  var key = finalizeLockKey(editSync.getInfo());
  if (!key) return;   // no branch = no engine to finalize
  actionLock.run(key, function() {
    return editSync.finalize()
      .then(function(pr) { ghCreatedDialog('pr.finalized', pr); })
      .catch(function(err) {
        if (err && err.isFileDue) showToast(t('sync.file_due'), 6000);
        else ghWriteError(err);
      });
  });
};

function toggleSyncDropdown(inf) {
  var dd = document.getElementById('sync-chip-dropdown');
  if (!dd) return;
  if (dd.classList.contains('open')) { dd.classList.remove('open'); return; }
  dd.innerHTML = '';
  function item(label, fn) {
    var d = document.createElement('div');
    label.paint(d);
    d.onclick = function() { dd.classList.remove('open'); fn(); };
    dd.appendChild(d);
  }
  if (inf.prUrl || inf.branch) {
    item(t('sync.open_pr'), function() {
      window.open(inf.prUrl || ('https://github.com/' + REPO + '/tree/' + inf.branch), '_blank', 'noopener');
    });
  }
  // Finalize: only meaningful until the PR is submitted. After it, the
  // chip shows 'ready'; any further edit silently re-drafts the PR. While one
  // is in flight the item is not offered at all — the chip already says the
  // work is happening, and a second click would fire a second chain.
  var finKey = finalizeLockKey(inf);
  if (inf.prNumber && !inf.isSubmitted && finKey && !actionLock.isBusy(finKey)) {
    item(t('sync.finalize'), function() { SPA.syncFinalize(); });
  }
  if (inf.status === 'pending' || inf.status === 'error' || inf.dirty) {
    item(t('sync.sync_now'), function() { if (editSync) editSync.flush({ force: true }); });
  }
  item(t('sync.copy_backup'), function() {
    var entries = collectSyncEntries((editSync && editSync.talkId) || '', localStorage);
    navigator.clipboard.writeText(JSON.stringify(entries, null, 2))
      .then(function() { showToast(t('sync.backup_copied')); })
      .catch(function() { showToast(t('error.clipboard')); });
  });
  dd.classList.add('open');
}

// ── Marker auto-sync (preview marker mode) — parallel to editSync, but the
// target is a GitHub issue (marker_sync.js). Only attaches in preview marker
// mode; the manual Create-issue/Copy-all buttons stay hidden signed-in.
function ensureMarkerSync() {
  var talkId = currentSyncTalkId();
  // Read-only sessions (ghWriteUser() === null) can't write the markers issue —
  // don't attach. updateAuthUI() re-runs this on the write-access transition.
  var user = ghWriteUser(), token = getAuthToken();
  var previewOpen = document.getElementById('view-preview').classList.contains('active');
  var active = talkId && user && token && typeof createMarkerSyncEngine !== 'undefined'
    && previewOpen && previewState && previewState.talkId === talkId
    && previewState.videoSlug && previewState.mode === 'marker';
  if (!active) { destroyMarkerSync(); return; }
  if (markerSync && markerSync.talkId === talkId && markerSync.videoSlug === previewState.videoSlug) return;
  destroyMarkerSync();
  var engine = createMarkerSyncEngine({
    api: API, owner: REPO.split('/')[0], repo: REPO, token: token, login: user.login,
    talkId: talkId, videoSlug: previewState.videoSlug,
    heading: (previewState.video ? previewState.video.title : previewState.videoSlug),
    getMarkers: function() { return previewState.markers || []; },
    setMarkers: function(m) { previewState.markers = m; savePreviewState(); renderMarkers(); updateClearBtn(); },
    storage: localStorage,
    gh: {
      createIssue: createIssue, getIssue: getIssue, updateIssue: updateIssue,
      setIssueState: setIssueState, listIssuesByLabel: listIssuesByLabel, ensureLabel: ensureLabel,
    },
    isOffline: isOfflineError,
    onStatus: onMarkerStatus,
  });
  markerSync = engine;
  engine.attach();
  renderMarkerStatus(engine.getInfo().status, engine.getInfo());
}

function destroyMarkerSync() {
  var stopped = Promise.resolve();
  if (markerSync) { stopped = markerSync.destroy() || stopped; markerSync = null; }
  renderMarkerStatus('idle', null);
  return stopped;
}

function onMarkerStatus(status, info) {
  if (status === 'error' && info && info.error && info.error.kind === 'auth') {
    destroyMarkerSync(); clearAuth(); updateAuthUI(); showToast(t('auth.expired'));
    return;
  }
  renderMarkerStatus(status, info);
}

function renderMarkerStatus(status, info) {
  paintSyncChip('marker', markerSync ? status : 'idle');
}

SPA.markerChipClick = function() {
  if (!markerSync) return;
  var dd = document.getElementById('marker-chip-dropdown');
  var inf = markerSync.getInfo();
  if (!dd) return;
  if (dd.classList.contains('open')) { dd.classList.remove('open'); return; }
  dd.innerHTML = '';
  function item(label, fn) {
    var d = document.createElement('div');
    label.paint(d); d.onclick = function() { dd.classList.remove('open'); fn(); };
    dd.appendChild(d);
  }
  if (inf.issueUrl) item(t('marker.open_issue'), function() { window.open(inf.issueUrl, '_blank', 'noopener'); });
  if (inf.status === 'pending' || inf.status === 'error' || inf.dirty) {
    item(t('sync.sync_now'), function() { if (markerSync) markerSync.flush({ force: true }); });
  }
  dd.classList.add('open');
};

// Push triggers beyond the engine's own 15s debounce: field blur (capture
// phase — blur does not bubble), tab hide/close (keepalive so the request
// survives teardown), connectivity return; pulls on tab focus/visibility.
document.addEventListener('blur', function(e) {
  if (!e.target) return;
  var el = e.target;
  var tag = el.tagName;
  if (markerListRebuilding) return;
  if (el.isContentEditable || tag === 'INPUT' || tag === 'TEXTAREA') {
    if (editSync) editSync.flushSoon();
    if (markerSync) markerSync.flushSoon();
    // By then the caret is in the field it has gone to.
    setTimeout(showMergeThatWaits);
  }
}, true);
window.addEventListener('online', function() { eachEditSync(function(e) { e.flush(); }); if (markerSync) markerSync.flush(); });
window.addEventListener('focus', function() { eachEditSync(function(e) { e.pull(); }); if (markerSync) markerSync.pull(); });
document.addEventListener('visibilitychange', function() {
  var hidden = document.visibilityState === 'hidden';
  eachEditSync(function(e) { if (hidden) e.flush({ keepalive: true }); else e.pull(); });
  if (markerSync) { if (hidden) markerSync.flush({ keepalive: true }); else markerSync.pull(); }
});
window.addEventListener('pagehide', function() {
  eachEditSync(function(e) { e.flush({ keepalive: true }); });
  if (markerSync) markerSync.flush({ keepalive: true });
});
// `storage` fires only in the OTHER tabs. A marker deleted there has to leave
// this tab now, not at its next sync: until then this tab shows it, and saves
// it back into the preview state both tabs load from. The tombstone key ONLY:
// the meta key holds each tab's own base, which the tabs never agree on.
window.addEventListener('storage', function(e) {
  if (markerSync && e.key === markerTombstoneKey(markerSync.talkId, markerSync.videoSlug)) markerSync.storageChanged();
});

// A view saves and sends every edit it holds: without those made in another
// tab since, it would take them back.
window.addEventListener('storage', function(e) {
  if (e.key && isSyncSpaceKey(e.key, currentSyncTalkId())) onSyncRemoteApplied();
});

// A revert/clear is a deliberate "undo", so sync it on the fast blur cadence
// (1.5s) instead of the 15s typing debounce — the PR (or, when the last edit
// is gone, its teardown) then follows promptly.
function syncRevertSoon() { if (editSync) editSync.flushSoon(); }
// A real SRT edit was made — nudge the edit engine (15s typing debounce). Kept
// separate from savePreviewState so marker changes / mode switches don't dirty
// the edit engine (see savePreviewState).
var _askAgainTimer = null;
function editNotify() {
  // The list may have failed to come, and nothing is sent without it. Asked for
  // again once the typing pauses, not at every key: it is the whole tree.
  clearTimeout(_askAgainTimer);
  if (isOnKeptList()) _askAgainTimer = setTimeout(function() { ensureManifest().catch(function() {}); }, 1000);
  if (editSync) editSync.notifyEdit();
}
// Storage changed with no edit behind it (landed edits were retired). Not
// notifyEdit: that is the user's word, and it lifts the hold an orphaned base
// keeps on pushing. A pull weighs local against base and remote, and arms a
// push only where one is due.
function editSyncReconcile() { if (editSync) editSync.pull(true); }

// A row SPA.addEdit opened and nobody typed into yet holds the block's own
// text, which reads exactly like a landed edit: its placeholder marker is what
// keeps it. A session on the legacy store (the migration failed, so storage is
// refusing writes) retires nothing — a marker may not have been written either.
function retireLandedPreviewEdits(s, lang) {
  if (s !== previewState || !s.edits || s._legacyEdits) return false;
  // An edit back to an old wording would read as landed in the old file.
  if (isOnKeptList()) return false;
  var swept = retireLandedEdits(s.edits[lang], s.subtitles,
    loadSrtPlaceholders(s.talkId, s.videoSlug, lang, localStorage));
  if (!Object.keys(swept.retired).length) return false;
  s.edits[lang] = swept.kept;
  savePreviewState();
  editSyncReconcile();
  updateClearBtn();
  return true;
}

function retireLandedReviewSrtEdits() {
  // A failed migration keeps the edits row-keyed in the legacy store, where
  // there is no block to compare them with.
  if (reviewState._legacyEdits) return;
  var talkId = reviewState.talkId, videoSlug = reviewState.videoSlug, lang = reviewState.srtRightLang;
  var swept = retireLandedEdits(loadSrtEdits(talkId, videoSlug, lang, localStorage), reviewState.ukBlocks,
    loadSrtPlaceholders(talkId, videoSlug, lang, localStorage));
  if (!Object.keys(swept.retired).length) return;
  saveSrtEdits(talkId, videoSlug, lang, swept.kept, localStorage);
  editSyncReconcile();
}
// Marker equivalents: a discrete add/remove/clear syncs on the fast cadence.
function markerNotify() { if (markerSync) markerSync.notifyEdit(); }
function markerNotifySoon() { if (markerSync) { markerSync.notifyEdit(); markerSync.flushSoon(); } }

// {title, body} of the review issue (the signed-out reporting flow).
function buildReviewIssueContent() {
  var gh = 'https://github.com/' + REPO;
  var talk = manifest ? manifest.talks.find(function(t) { return t.id === reviewState.talkId; }) : null;
  var title = talk ? talk.title : reviewState.talkId;
  var file = reviewFilePath();
  var isSrt = file.isSrt;
  var filePath = file.path;
  var fileLabel = file.label;
  var aligned = isSrt ? (reviewState.alignedRows || []) : null;

  function rowLabel(idx) {
    if (isSrt && aligned && aligned[idx]) {
      var blk = aligned[idx].uk || aligned[idx].en;
      if (blk) return msToTC(blk.startMs) + ' – ' + msToTC(blk.endMs);
    }
    return 'P' + (idx + 1);
  }

  var lines = [
    '## Translation review: ' + title, '',
    '| | |', '|---|---|',
    '| ' + fileLabel + ' | [`' + filePath + '`](' + gh + '/blob/main/' + filePath + ') |', ''
  ];
  var markIdxs = Object.keys(reviewState.marks).map(Number).sort(function(a,b){return a-b;});
  if (markIdxs.length) {
    lines.push('### Marked paragraphs', '', '| # | English | Ukrainian | Comment |', '|----|---------|-----------|---------|');
    markIdxs.forEach(function(idx) {
      lines.push('| ' + rowLabel(idx) + ' | ' + (reviewState.leftParas[idx]||'') + ' | ' + (reviewState.edits[idx]||reviewState.rightParas[idx]||'') + ' | ' + (reviewState.marks[idx]||'') + ' |');
    });
  }
  var editIdxs = Object.keys(reviewState.edits).map(Number).sort(function(a,b){return a-b;});
  if (editIdxs.length) {
    lines.push('', '### Suggested edits', '');
    editIdxs.forEach(function(idx) {
      lines.push('<details><summary><b>' + rowLabel(idx) + '</b></summary>', '', '**Before:**', '> ' + (reviewState.rightParas[idx]||''), '', '**After:**', '> ' + reviewState.edits[idx], '', '</details>', '');
    });
  }
  return { title: 'Translation review: ' + title, body: lines.join('\n') };
}

// Prefilled-URL issue flow with the ~8k URL-length clipboard fallback — the
// signed-OUT path.
function openIssuePage(issueTitle, issueBody) {
  var gh = 'https://github.com/' + REPO;
  var url = gh + '/issues/new?title=' + encodeURIComponent(issueTitle) + '&labels=review:pending&body=' + encodeURIComponent(issueBody);
  var shortUrl = gh + '/issues/new?title=' + encodeURIComponent(issueTitle) + '&labels=review:pending';
  // GitHub URL limit ~8192 chars — if too long, copy body to clipboard
  if (url.length > 8000) {
    navigator.clipboard.writeText(issueBody).then(function() {
      SPA.confirm({
        title: t('modal.copied_title_issue'),
        body: t('modal.copied_body_issue'),
        confirmLabel: t('modal.open_github'),
        singleButton: true
      }).then(function(ok) { if (ok) window.open(shortUrl, '_blank', 'noopener'); });
    }).catch(function() {
      window.open(shortUrl, '_blank', 'noopener');
    });
  } else {
    window.open(url, '_blank', 'noopener');
  }
}

SPA.createReviewIssue = function() {
  var content = buildReviewIssueContent();
  if (ghWriteUser() && getAuthToken()) {
    withBusyButton(document.getElementById('btn-create-review-issue'), 'review-issue',
      function(step) {
        step('issue');
        return submitIssueViaApi(content.title, content.body);
      });
    return;
  }
  openIssuePage(content.title, content.body);
};

// Through serializeTranscript, so that BOM, CRLF and the header's separator are the original's.
function editedTranscript(parsed, edits) {
  return serializeTranscript(parsed, parsed.paragraphs.map(function(text, i) {
    return edits[i] !== undefined ? edits[i] : text;
  }));
}

// Full new content of the review view's edited file: SRT rebuilt with original
// numbering/timecodes and edited text substituted; transcript re-serialized
// byte-exact (BOM/CRLF/header preserved). Callers ensure edits exist.
function buildReviewEditedContent() {
  var isSrt = reviewState.mode === 'srt';
  {
    var full;
    if (isSrt) {
      // Rebuild the SRT from the original parsed blocks with the FULL canonical
      // block map applied — the same builder (and same store) the preview uses,
      // so both views commit a byte-identical file. Merging (not just the
      // visible rows' split) keeps a preview edit on a block with no aligned
      // row here. In degraded legacy mode the canonical store isn't
      // authoritative, so fall back to the in-memory row edits.
      var canonical = reviewState._legacyEdits
        ? splitReviewRowEdits(reviewState.edits, reviewState.rowToBlock || []).canonical
        : mergeReviewEditsIntoCanonical(
            loadSrtEdits(reviewState.talkId, reviewState.videoSlug, reviewState.srtRightLang, localStorage),
            reviewState.edits, reviewState.rowToBlock || []);
      full = applyEditsToSrt(reviewState.ukBlocks || [], canonical);
    } else {
      full = editedTranscript(reviewState.rightParsed, reviewState.edits);
    }
    return full;
  }
}

SPA.openEditor = function() {
  var url = 'https://github.com/' + REPO + '/edit/main/' + reviewFilePath().path;
  if (Object.keys(reviewState.edits).length > 0) {
    navigator.clipboard.writeText(buildReviewEditedContent()).then(function() {
      SPA.confirm({
        title: t('modal.copied_title_srt'),
        body: t('modal.copied_body_srt'),
        confirmLabel: t('modal.open_github'),
        singleButton: true
      }).then(function(ok) { if (ok) window.open(url, '_blank', 'noopener'); });
    }).catch(function() {
      // Clipboard can reject (document not focused, permission denied) —
      // the edits are NOT exported then; say so instead of a dead button.
      showToast(t('error.clipboard'));
    });
  } else {
    window.open(url, '_blank', 'noopener');
  }
};

// === Helpers ===
// The index page this SPA is served from, without query or hash.
function spaIndexUrl() {
  return location.origin + location.pathname.replace(/\/[^/]*$/, '/');
}
// msg is a message, or text that has none (an API's own error).
function showToast(msg, ms) {
  var el = document.getElementById('toast');
  paintText(el, msg); el.classList.add('show');
  setTimeout(function() { el.classList.remove('show'); }, ms || 2000);
}
function fmtTime(sec) {
  return String(Math.floor(sec/3600)).padStart(2,'0') + ':' + String(Math.floor((sec%3600)/60)).padStart(2,'0') + ':' + String(Math.floor(sec%60)).padStart(2,'0');
}

// === GitHub sign-in (logic: js/github_auth.js, js/github_api.js) ===
// Effective user for write-gated UI: null while the no-write flag is set, so
// a signed-in user WITHOUT repo write access gets exactly the signed-out
// feature set (prefilled-issue / editor-buffer fallbacks) — only the avatar
// (grayscale + disconnect badge) betrays the session.
function ghWriteUser() {
  return hasNoWrite() ? null : getAuthUser();
}

// === Operator mode: stage chips + card actions for an operator (roles.yaml) ===
// The state is the Operator: issue's labels, read back through
// review-status.json (operator_stage / operator_issue).
// Kept between visits like the list it changes the look of: an operator would
// otherwise be shown the ordinary list first, on every visit.
var ROLES_CACHE_KEY = 'sy_roles__' + BRANCH;
var operatorRoles = (function() {   // parsed roles.yaml, null = nobody is operator
  try { return JSON.parse(localStorage.getItem(ROLES_CACHE_KEY)); } catch (e) { return null; }
})();
var operatorRolesPromise = null;
var operatorMailLinks = {};    // issue number → Gmail URL | null (none) | 'loading'
var operatorPollTimer = null;
var OPERATOR_POLL_MS = 30 * 1000;
var OPERATOR_WAIT_MAX_MS = 15 * 60 * 1000;
var OPERATOR_WAIT_KEY = 'sy_operator_waiting__' + BRANCH;
var operatorWaiting = (function() {   // talkId → { stage, since, issue }
  var stored = null;
  try { stored = JSON.parse(localStorage.getItem(OPERATOR_WAIT_KEY)); } catch (e) {}
  return restoreWaiting(stored, Date.now(), OPERATOR_WAIT_MAX_MS);
})();
if (Object.keys(operatorWaiting).length) operatorPollTimer = setInterval(pollOperatorStatus, OPERATOR_POLL_MS);

function saveOperatorWaiting() {
  try { localStorage.setItem(OPERATOR_WAIT_KEY, JSON.stringify(operatorWaiting)); } catch (e) {}
}
var OPERATOR_STAGE_CHIPS = [
  { filter: 'op-all', key: 'all', label: 'op.chip_all', cls: 'info' },
  { filter: 'op-new', key: 'new', label: 'op.chip_new', cls: 'info' },
  { filter: 'op-pipeline', key: 'pipeline', label: 'op.chip_pipeline', cls: 'info' },
  { filter: 'op-translator', key: 'translator', label: 'op.chip_translator', cls: 'info' },
  { filter: 'op-review', key: 'review', label: 'op.chip_review', cls: 'info' },
  { filter: 'op-qa', key: 'qa', label: 'op.chip_qa', cls: 'warn' },
  { filter: 'op-ready', key: 'ready', label: 'op.chip_ready', cls: 'warn' },
  { filter: 'op-delivered', key: 'delivered', label: 'op.chip_delivered', cls: 'good' },
  { filter: ATTENTION_FILTER, key: 'attention', label: 'op.chip_attention', cls: 'warn' },
];
var OPERATOR_BADGE_CLASS = {
  new: 'in-progress', pipeline: 'in-progress', translator: 'in-review',
  review: 'in-review', qa: 'ready-for-review', ready: 'ready-for-review', delivered: 'approved',
};

// A missing or broken roles.yaml must never stop the app booting. Fetched
// once per page, whichever view it opens on. Unread, it leaves the kept roles.
function loadOperatorRoles() {
  if (operatorRolesPromise) return operatorRolesPromise;
  return operatorRolesPromise = fetch(RAW + '/roles.yaml')
    .then(textOrNone)
    .then(function(text) {
      var roles = jsyaml.load(text) || null;
      if (sameData(roles, operatorRoles)) return;
      operatorRoles = roles;
      try { localStorage.setItem(ROLES_CACHE_KEY, JSON.stringify(roles)); } catch (e) {}
      if (getAuthUser()) applyOperatorMode();
    })
    .catch(function(err) { console.warn('[SPA] roles.yaml not loaded:', err); });
}

function viewerIsOperator() {
  var user = ghWriteUser();
  return !!user && isOperator(operatorRoles, user.id);
}

function operatorModeOn() {
  return viewerIsOperator() && readPref(localStorage, 'operator');
}

// Sessions saved before the id was stored have only login + avatar; one /user
// call fills it in, so an operator does not have to sign in again.
function hydrateViewerId() {
  var user = getAuthUser();
  var token = getAuthToken();
  if (!user || !token || typeof user.id === 'number') return;
  getViewer(token).then(function(viewer) {
    if (viewer.login !== user.login || getAuthToken() !== token) return;
    saveAuth(token, viewer);
    updateAuthUI();
  }).catch(function(err) { console.warn('[SPA] viewer id refresh failed:', err && err.status); });
}

// The chip sets are disjoint, so a filter from the other set would show an
// empty list; switch to the saved filter of the set now on screen.
function syncFilterToOperatorMode() {
  var isOpFilter = OPERATOR_FILTERS.indexOf(activeFilter) !== -1;
  if (operatorModeOn() && !isOpFilter) {
    activeFilter = localStorage.getItem('sy_filter_operator') || 'op-all';
    if (OPERATOR_FILTERS.indexOf(activeFilter) === -1) activeFilter = 'op-all';
  } else if (!operatorModeOn() && isOpFilter) {
    activeFilter = loadSavedFilter(expertMode);
  }
}

function applyOperatorMode() {
  var row = document.getElementById('prefs-operator-row');
  if (row) row.hidden = !viewerIsOperator();
  var box = document.getElementById('prefs-operator');
  if (box) box.checked = readPref(localStorage, 'operator');
  var flag = document.getElementById('operator-flag');
  if (flag) flag.hidden = !operatorModeOn();
  applyExpertMode();
  syncAddProgressRole();
  if (manifest && document.getElementById('index-content')) {
    renderStats();
    renderIndex(document.getElementById('index-content'));
    confirmShownSourceCheck();
  }
}

SPA.toggleOperator = function() {
  writePref(localStorage, 'operator', !readPref(localStorage, 'operator'));
  applyOperatorMode();
  syncIndexUrl();
};

function operatorStatCards(talks, statuses, find) {
  var all = [], shown = [], allChecks = [], shownChecks = [];
  talks.forEach(function(tk) {
    var st = statuses[tk.id] || null;
    var stages = getPipelineStages(tk, st, sourceCheckOf(sourceCheckRecord(sourceCheckIndex, tk.id), tk));
    var stage = operatorStep(st, stages);
    all.push(stage);
    allChecks.push(stages.sourceCheck);
    if (find(tk)) { shown.push(stage); shownChecks.push(stages.sourceCheck); }
  });
  var total = countOperatorStages(all, allChecks), filtered = countOperatorStages(shown, shownChecks);
  return OPERATOR_STAGE_CHIPS.map(function(c) {
    return { f: filtered[c.key], t: total[c.key], label: t(c.label), cls: c.cls, filter: c.filter };
  });
}

function operatorIssueUrl(st) {
  return st && st.operator_issue ? 'https://github.com/' + REPO + '/issues/' + st.operator_issue : '';
}

function renderOperatorBadge(stage, st) {
  var chip = OPERATOR_STAGE_CHIPS.filter(function(c) { return c.key === stage; })[0];
  var cls = 'review-badge ' + (OPERATOR_BADGE_CLASS[stage] || 'in-progress');
  if (!chip) return '<span class="' + cls + '"></span>';
  // Built here from the repo and the issue number, so there is no link to vet.
  var url = operatorIssueUrl(st);
  if (url) return t(chip.label).html('a', { href: url, target: '_blank', rel: 'noopener', class: cls });
  return t(chip.label).html('span', { class: cls });
}

function operatorFailed(err) {
  return t('op.failed', { err: (err && err.message) || String(err) });
}

function opButton(cls, variant, label) {
  var b = document.createElement('button');
  b.type = 'button';
  b.className = 'btn btn--sm ' + variant + ' ' + cls;
  paintText(b, label);
  return b;
}

// Card actions per stage. Every handler stops propagation: in expert mode a
// click on the card expands its pipeline detail.
function appendOperatorActions(div, tk, st, stage, stages) {
  if (stage === 'new' || stage === 'pipeline') { appendRunPipeline(div, tk, stages); return; }
  var issue = st && st.operator_issue;
  if (takeQaOffered(stage, st)) { appendTakeQa(div, tk, issue); return; }
  if (stage === 'delivered') { if (backToQaOffered(stage, st)) appendSentActions(div, tk, issue, stage); return; }
  if (!issue || (stage !== 'qa' && stage !== 'ready')) return;
  var row = document.createElement('div');
  row.className = 'op-actions';
  div.appendChild(row);
  if (operatorWaiting[tk.id]) {
    var w = document.createElement('span');
    w.className = 'op-waiting';
    t('op.waiting').paint(w);
    row.appendChild(w);
    return;
  }
  if (stage === 'qa') {
    var qa = opButton('op-qa-btn', 'btn--primary', t('op.qa_passed'));
    qa.addEventListener('click', function(e) {
      e.stopPropagation();
      qa.disabled = true;
      passQa(API, getAuthToken(), issue)
        .then(function() { markOperatorWaiting(tk.id, stage, issue); })
        .catch(function(err) { qa.disabled = false; showToast(operatorFailed(err), 4000); });
    });
    row.appendChild(qa);
    return;
  }
  (tk.packageFiles || []).forEach(function(name) {
    var fb = opButton('op-file-btn', 'btn--ghost', name);
    fb.addEventListener('click', function(e) { e.stopPropagation(); downloadPackageFile(tk.id, name); });
    row.appendChild(fb);
  });
  if ((tk.packageFiles || []).length > 1) {
    var allBtn = opButton('op-files-all-btn', 'btn--ghost', t('op.download_all'));
    allBtn.addEventListener('click', function(e) { e.stopPropagation(); downloadAllPackageFiles(tk.id, tk.packageFiles); });
    row.appendChild(allBtn);
  }
  row.appendChild(operatorMailLink(issue, st));
  var close = opButton('op-close-btn', 'btn--issue', t('op.sent_close'));
  close.addEventListener('click', function(e) {
    e.stopPropagation();
    SPA.confirm({
      title: t('op.close_title'),
      body: t('op.close_body', { title: tk.title || tk.id }),
      confirmLabel: t('op.close_confirm'),
    }).then(function(ok) {
      if (!ok) return;
      close.disabled = true;
      updateIssue(API, getAuthToken(), issue, { state: 'closed', state_reason: 'completed' })
        .then(function() { markOperatorWaiting(tk.id, stage, issue); })
        .catch(function(err) { close.disabled = false; showToast(operatorFailed(err), 4000); });
    });
  });
  row.appendChild(close);
  if (backToQaOffered(stage, st)) row.appendChild(backToQaButton(tk, issue, stage));
}

// A sent talk's card: only "Back to QA", or the wait on the bot after it.
function appendSentActions(div, tk, issue, stage) {
  var row = document.createElement('div');
  row.className = 'op-actions';
  div.appendChild(row);
  if (operatorWaiting[tk.id]) {
    var w = document.createElement('span');
    w.className = 'op-waiting';
    t('op.waiting').paint(w);
    row.appendChild(w);
    return;
  }
  row.appendChild(backToQaButton(tk, issue, stage));
}

// "Back to QA": a sent (or packaged) talk needs fixing and delivering again.
// The op:back-to-qa label asks the bot to reopen the issue at op:qa; it checks
// the sender against roles.yaml. The usual QA passed → e-mail → close cycle
// then rebuilds the package and records another delivery.
function backToQaButton(tk, issue, stage) {
  var b = opButton('op-back-qa-btn', 'btn--ghost', t('op.back_qa'));
  b.addEventListener('click', function(e) {
    e.stopPropagation();
    SPA.confirm({
      title: t('op.back_qa_title'),
      body: t('op.back_qa_body', { title: tk.title || tk.id }),
      confirmLabel: t('op.back_qa'),
    }).then(function(ok) {
      if (!ok) return;
      b.disabled = true;
      backToQa(API, getAuthToken(), issue)
        .then(function() { markOperatorWaiting(tk.id, stage, issue); })
        .catch(function(err) { b.disabled = false; showToast(operatorFailed(err), 4000); });
    });
  });
  return b;
}

// "Take to QA": the edits landed without a translator PR, so no sync-PR merge
// will move the talk. The op:take label asks the bot to; it checks the sender
// against roles.yaml and closes Review: itself.
function appendTakeQa(div, tk, issue) {
  var row = document.createElement('div');
  row.className = 'op-actions';
  div.appendChild(row);
  if (operatorWaiting[tk.id]) {
    var w = document.createElement('span');
    w.className = 'op-waiting';
    t('op.waiting').paint(w);
    row.appendChild(w);
    return;
  }
  var take = opButton('op-take-btn', 'btn--primary', t('op.take_qa'));
  take.addEventListener('click', function(e) {
    e.stopPropagation();
    SPA.confirm({
      title: t('op.take_title'),
      body: t('op.take_body', { title: tk.title || tk.id }),
      confirmLabel: t('op.take_confirm'),
    }).then(function(ok) {
      if (!ok) return;
      take.disabled = true;
      takeToQa(API, getAuthToken(), issue)
        .then(function() { markOperatorWaiting(tk.id, 'translator', issue); })
        .catch(function(err) { take.disabled = false; showToast(operatorFailed(err), 4000); });
    });
  });
  row.appendChild(take);
}

// The pipeline's own guard decides who may spend tokens; the button is only
// offered to whom roles.yaml would let through. Progress shows through the
// artifacts and the run chip; the button is busy only while a start asks GitHub.
function appendRunPipeline(div, tk, stages) {
  var user = ghWriteUser();
  if (!user || !maySpendLlm(operatorRoles, user.id)) return;
  var row = document.createElement('div');
  row.className = 'op-actions';
  var run = opButton('op-run-btn', 'btn--primary', t('op.run_pipeline'));
  markPipelineStart(run, tk.id, 'op');
  run.addEventListener('click', function(e) { e.stopPropagation(); openPipelineDialog(tk.id, stages, 'op'); });
  row.appendChild(run);
  div.appendChild(row);
}

// A real link, not window.open after a fetch: a popup opened once the click's
// user activation is spent is blocked. So the bot's comment is read when the
// card is drawn, and the link is in place by the time the operator clicks it.
function operatorMailLink(issue, st) {
  var url = operatorMailLinks[issue];
  var a = document.createElement('a');
  a.target = '_blank';
  a.rel = 'noopener';
  a.addEventListener('click', function(e) { e.stopPropagation(); });
  if (url === undefined) loadOperatorMailLink(issue);
  if (url && url !== 'loading') {
    a.className = 'btn btn--sm btn--primary op-mail-btn';
    a.href = url;
    t('op.open_mail').paint(a);
  } else if (url === null) {
    a.className = 'btn btn--sm btn--ghost op-mail-missing';
    a.href = safeHref(operatorIssueUrl(st));
    t('op.mail_missing').paint(a);
  } else {
    a.className = 'btn btn--sm btn--ghost op-mail-loading';
    a.setAttribute('aria-disabled', 'true');
    t('op.mail_loading').paint(a);
  }
  return a;
}

function loadOperatorMailLink(issue) {
  operatorMailLinks[issue] = 'loading';
  listIssueComments(API, getAuthToken(), issue)
    .then(function(comments) { operatorMailLinks[issue] = gmailLinkFromComments(comments); })
    .catch(function(err) {
      console.warn('[SPA] operator issue comments failed:', err && err.status);
      operatorMailLinks[issue] = null;
    })
    .then(function() { if (manifest) renderIndex(document.getElementById('index-content')); });
}

// Saved through a blob: the `download` attribute is ignored on a cross-origin
// link, which would open the text in the tab instead of saving the file.
function downloadPackageFile(talkId, name) {
  var url = RAW + '/talks/' + encodeURIComponent(talkId) + '/_for_Amruta/' + encodeURIComponent(name);
  return fetch(url)
    .then(function(r) { return r.ok ? r.blob() : Promise.reject(new Error('HTTP ' + r.status)); })
    .then(function(blob) {
      var href = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = href;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function() { URL.revokeObjectURL(href); }, 10000);
    })
    .catch(function(err) { showToast(t('op.failed', { err: name + ': ' + ((err && err.message) || String(err)) }), 4000); });
}

function downloadAllPackageFiles(talkId, names) {
  return names.reduce(function(p, name) {
    return p.then(function() { return downloadPackageFile(talkId, name); })
      .then(function() { return new Promise(function(res) { setTimeout(res, 300); }); });
  }, Promise.resolve());
}

function markOperatorWaiting(talkId, stage, issue) {
  operatorWaiting[talkId] = { stage: stage, since: Date.now(), issue: issue };
  saveOperatorWaiting();
  delete operatorMailLinks[issue];
  renderIndex(document.getElementById('index-content'));
  if (!operatorPollTimer) operatorPollTimer = setInterval(pollOperatorStatus, OPERATOR_POLL_MS);
}

// The bot needs from about a minute (close) to over ten (QA passed waits for
// its package PR to merge). Read through the API: raw.githubusercontent's CDN
// keys its cache on the path alone, so no query string busts it and the bot's
// status could stay invisible for up to five more minutes.
function fetchFreshReviewStatus() {
  var token = getAuthToken();
  if (!token) {
    return fetchReviewStatusFile({ stateUrl: stateStatusUrl(RAW_ROOT) });
  }
  // getFileContent answers null for a 404.
  return getFileContent(API, token, REVIEW_STATUS_PATH, STATE_BRANCH).then(function(file) {
    if (!file) throw new Error(REVIEW_STATUS_PATH + ' not found on ' + STATE_BRANCH);
    return JSON.parse(file.content);
  });
}

// The labels themselves when GitHub will show them — the bot's move is visible
// the moment it is made — and the file it eventually lands in otherwise.
function refreshStatusForOperatorPoll() {
  return refreshLiveReviewStatus().then(function(res) {
    if (res.ok) return;
    return fetchFreshReviewStatus().then(adoptReviewStatus);
  });
}

function pollOperatorStatus() {
  refreshStatusForOperatorPoll()
    .catch(function(err) { console.warn('[SPA] operator status poll failed:', err); })
    .then(function() {
      var talks = (reviewStatus && reviewStatus.talks) || {};
      var now = Date.now();
      var packaged = false;
      Object.keys(operatorWaiting).forEach(function(id) {
        var w = operatorWaiting[id];
        if (operatorStageOf(talks[id] || null) !== w.stage) {
          if (w.stage === 'qa') packaged = true;
          delete operatorWaiting[id];
        } else if (now - w.since > OPERATOR_WAIT_MAX_MS) {
          delete operatorWaiting[id];
          showToast(t('op.bot_slow', { n: w.issue }), 6000);
        }
      });
      saveOperatorWaiting();
      if (!Object.keys(operatorWaiting).length) { clearInterval(operatorPollTimer); operatorPollTimer = null; }
      // The package files are read from the tree, which predates the bot's
      // package commit; without a fresh one the card would offer the e-mail
      // with nothing to attach.
      var fresh = packaged
        ? loadManifest().then(useManifest).catch(function(err) { console.warn('[SPA] tree refresh failed:', err); })
        : Promise.resolve();
      return fresh.then(function() {
        renderStats();
        renderIndex(document.getElementById('index-content'));
      });
    });
}

// === "My work": the viewer's PRs/issues mapped onto talks (mine filter) ===
// One /issues?creator= query, classified by js/my_work.js. Normal mode counts
// open items only, expert mode all states — filtered at read time by
// myWorkItemsFor, so an expert toggle needs no refetch.
var myWork = null;         // { talkId: item[] } or null before first load
var myWorkPromise = null;  // in-flight dedup
var myWorkLogin = '';      // login the cache belongs to
var myWorkAt = 0;          // epoch ms of the last successful load
var MY_WORK_TTL_MS = 5 * 60 * 1000;

function loadMyWork() {
  var user = ghWriteUser();
  if (!user || !manifest) return Promise.resolve();
  var fresh = myWork && myWorkLogin === user.login && (Date.now() - myWorkAt) < MY_WORK_TTL_MS;
  if (fresh) return Promise.resolve();
  if (myWorkPromise) return myWorkPromise;
  myWorkPromise = listIssuesByCreator(API, getAuthToken(), user.login).then(function(rows) {
    var known = {};
    manifest.talks.forEach(function(t) { known[t.id] = true; });
    myWork = buildMyWork(rows, known);
    myWorkLogin = user.login; myWorkAt = Date.now(); myWorkPromise = null;
    // Same refresh idiom as updateAuthUI: the index DOM always exists.
    if (manifest && document.getElementById('index-content')) {
      renderStats();
      renderIndex(document.getElementById('index-content'));
    }
  }).catch(function(err) {
    // Silent fallback: assigned-only behaviour. A dead token is handled by the
    // checkWriteAccess/Trees 401 paths.
    myWorkPromise = null;
    console.warn('my-work load failed', err);
  });
  return myWorkPromise;
}

function updateAuthUI() {
  var loginBtn = document.getElementById('gh-login-btn');
  var avatar = document.getElementById('gh-avatar');
  if (!loginBtn || !avatar) return;
  var user = getAuthUser();
  var writeUser = ghWriteUser(); // null while read-only (no repo write access)
  loginBtn.style.display = (ghClientId() && !user) ? '' : 'none';
  var wrap = document.getElementById('gh-avatar-wrap');
  if (wrap) wrap.classList.toggle('gh-avatar--readonly', !!user && !writeUser);
  if (wrap) wrap.classList.toggle('gh-avatar--none', !user);
  // Enlightenment marks (avatar aura + dawn thread, pure CSS off this class)
  // — write sessions only; read-only keeps the grayscale degraded look.
  document.body.classList.toggle('gh-write', !!writeUser);
  if (user) {
    avatar.src = user.avatar_url;
    (writeUser
      ? t('auth.signed_in_as', { prefix: t('auth.signed_in'), login: user.login })
      : t('auth.signed_in_as_readonly', { prefix: t('auth.signed_in'), login: user.login, note: t('auth.readonly_title') })
    ).paintAttr(avatar, 'title');
    avatar.alt = user.login;
    avatar.style.display = '';
  } else {
    avatar.style.display = 'none';
  }
  // Signed-in-only controls (e.g. the review view's Create PR button) and
  // their signed-out twins (data-gh-hide, e.g. Open in GitHub Editor): the
  // API action REPLACES the manual flow — never both at once. Read-only
  // sessions count as signed out here (writeUser, not user).
  var ghOnly = document.querySelectorAll('[data-gh-only]');
  for (var i = 0; i < ghOnly.length; i++) ghOnly[i].style.display = writeUser ? '' : 'none';
  var ghHide = document.querySelectorAll('[data-gh-hide]');
  for (var j = 0; j < ghHide.length; j++) ghHide[j].style.display = writeUser ? 'none' : '';
  // The preview's pair also depends on the marker/edit mode — delegate.
  updatePreviewSubmitButtons();
  // Edit auto-sync lives only in a signed-in session on a talk view.
  ensureEditSync();
  ensureMarkerSync();
  // ghWriteUser() gates the whole export video item (videoItemState), and this
  // function is the one funnel every auth transition takes — sign-in, sign-out,
  // write granted or lost. ensureEditSync() repaints the control only on the
  // branches that touch the engine (its view-not-ready branch paints nothing),
  // so the transition is honoured here explicitly, AFTER the engine was
  // re-keyed so burnSourceRef() reads the new one.
  updateExportUi();
  applyOperatorMode();
  refreshAddAccess();
  // Index cards/chips render auth-dependent bits ("take for review", the
  // 'mine' chip, own-talk highlight) — refresh them on login/logout.
  if (manifest && document.getElementById('index-content')) {
    // A saved 'mine' filter is meaningless without write access — fall back.
    if (!writeUser && activeFilter === 'mine') activeFilter = 'all';
    if (!writeUser) { myWork = null; myWorkLogin = ''; myWorkAt = 0; }
    else loadMyWork();
    renderStats();
    renderIndex(document.getElementById('index-content'));
  }
}

// Probe the viewer's repo write right and keep the no-write flag + UI in
// sync. Only an authoritative 200 flips state — transient failures (network,
// rate limit) keep the current mode; a 401 means the token died (sign out).
function checkWriteAccess() {
  var token = getAuthToken();
  if (!token) return Promise.resolve();
  return getRepoPermissions(API, token).then(function(p) {
    recordRepoGrant(token, p.push);
    var had = hasNoWrite();
    if (p.push && had) {
      clearNoWrite();
      updateAuthUI();
      // The write-access rule has two halves, and only the stop half travels with a
      // paint (updateExportUi() drops the poll when the session can no longer call
      // the API). The start half belongs HERE, at the transition: a re-arm on every
      // paint fires where it must not (the dispatch window, before the run is
      // recorded; showBurnError()'s, before the error line is on screen). Without it
      // a surface left open over a run offers to render again, and the next click
      // dispatches a SECOND run. syncBurnFollowing() re-arms only while a surface is
      // open; opening one later picks the run up on its own.
      syncBurnFollowing();
      // And the section this access has just revealed: whatever the last look
      // left there is a read-only session's empty list. Only worth an API call
      // while the menu is actually open — the same condition every other
      // out-of-band refresh is made on.
      var menu = document.getElementById('export-menu');
      if (menu && !menu.hidden) refreshBurnHistory();
      showToast(t('auth.write_granted'));
    } else if (!p.push && !had) {
      saveNoWrite();
      updateAuthUI();
      showToast(t('auth.no_write'), 6000);
    }
  }).catch(function(err) {
    if (err && err.status === 401) {
      clearAuth();
      updateAuthUI();
      showToast(t('auth.expired'));
    }
  });
}
// While read-only, re-probe on this cadence so the UI upgrades itself soon
// after an admin adds the user — no re-login needed.
var WRITE_RECHECK_MS = 30 * 60 * 1000;

// "Take for review": assign the talk's review issue to the signed-in user,
// creating the issue first when none exists (title/label contract of
// .github/scripts/sync-review-status.py: "Review: <talk_id>" + talk-review).
// The UI updates optimistically so the badge doesn't lag behind the bot commit.
//
// A SECOND issue for a talk is never harmless: sync-review-status.py keeps one
// entry per talk, so the duplicate takes the talk's status over — or loses to
// the stale one and drops the reviewer. The cached review-status is only a
// fast path; without an issue number in it we ask GitHub (list API,
// immediately consistent) before creating anything.
//
// claimsInFlight: talkId → the promise of a claim not settled yet. The index
// is rebuilt under a claim (a live status answer, a filter click), so "busy"
// cannot live on the button: the rebuilt one would be clickable again, and a
// second create is a second `Review:` issue. renderIndex disables the button
// for these talks; a second call joins the first.
var claimsInFlight = {};
function setTakeButtonBusy(talkId, busy) {
  document.querySelectorAll('#index-content .talk-item').forEach(function(card) {
    if (card.dataset.talkId !== talkId) return;
    var btn = card.querySelector('.take-review-btn');
    if (btn) btn.disabled = busy;
  });
}
SPA.takeForReview = function(talkId) {
  if (claimsInFlight[talkId]) return claimsInFlight[talkId];
  var user = ghWriteUser(), token = getAuthToken();
  if (!user || !token) return Promise.resolve();
  // Success has already re-rendered the index without this button; after a
  // failure, freeing it makes the card claimable again.
  var release = function() {
    delete claimsInFlight[talkId];
    setTakeButtonBusy(talkId, false);
  };
  var attempt = sendReviewClaim(talkId, user, token);
  claimsInFlight[talkId] = attempt;
  setTakeButtonBusy(talkId, true);
  attempt.then(release, release);
  return attempt;
};
// window.__SY_CLAIM_TIMEOUT_MS shortens the deadline for the e2e suite only.
function claimTimeoutMs() {
  return window.__SY_CLAIM_TIMEOUT_MS || GH_REQUEST_TIMEOUT_MS;
}
// Resolves when the claim attempt is over, never rejects (errors are reported
// via ghWriteError, not rethrown).
//
// Each step runs against a deadline, because takeForReview keeps the button
// disabled until the attempt settles and a stalled connection never would.
// A step that times out may still have reached GitHub, so the attempt ends as
// "unknown", never as taken, and the retry is what makes that safe: it does
// not trust what this tab remembers. The issue number of a create that got no
// answer is recorded nowhere, so the retry lists the issues again and claims
// the one it finds; assigning the same reviewer twice changes nothing.
function sendReviewClaim(talkId, user, token) {
  var within = function(what, step) {
    return withDeadline(step, { timeoutMs: claimTimeoutMs(), what: what });
  };
  var failed = function(err) {
    if (err && err.name === 'TimeoutError') {
      console.warn('GitHub write failed:', err.message);
      showToast(t('review.take_timeout'), 8000);
      return;
    }
    ghWriteError(err);
  };
  var st = (reviewStatus && reviewStatus.talks && reviewStatus.talks[talkId]) || null;
  var done = function(issueNumber) {
    if (!reviewStatus) reviewStatus = { talks: {} };
    if (!reviewStatus.talks) reviewStatus.talks = {};
    reviewStatus.talks[talkId] = {
      status: 'in-progress',
      reviewer: user.login,
      issue_number: issueNumber,
      updated_at: new Date().toISOString()
    };
    reviewClaims[talkId] = { entry: Object.assign({}, reviewStatus.talks[talkId]), since: Date.now() };
    renderStats();
    renderIndex(document.getElementById('index-content'));
    showToast(t('review.taken'));
  };
  // GitHub answers 201 to an assignment it dropped; only the reviewer in the
  // returned assignees means the talk is theirs.
  var settle = function(issue, issueNumber) {
    if (issueHasAssignee(issue, user.login)) done(issueNumber);
    else showToast(t('review.take_ignored'), 8000);
  };
  var claim = function(issueNumber) {
    return within('assign reviewer', function(f) { return addAssignees(API, token, issueNumber, [user.login], f); })
      .then(function(issue) { settle(issue, issueNumber); });
  };
  if (st && st.issue_number) return claim(st.issue_number).catch(failed);
  return within('list review issues', function(f) {
    return listIssuesByLabel(API, token, REVIEW_ISSUE_LABEL, freshFetch(f));
  }).then(function(rows) {
    var existing = pickReviewIssue(rows, talkId);
    if (existing) return claim(existing.number);
    var talk = manifest ? manifest.talks.find(function(t) { return t.id === talkId; }) : null;
    var gh = 'https://github.com/' + REPO;
    var body = 'Review of [`' + talkId + '`](' + gh + '/tree/main/talks/' + talkId + ')'
      + '\n\nTaken via the SY Subtitles SPA'
      + (talk && talk.title ? ' — ' + talk.title : '') + '.';
    return within('create review issue', function(f) {
      return createIssue(API, token, {
        title: reviewIssueTitle(talkId),
        body: body,
        labels: [REVIEW_ISSUE_LABEL, 'review:in-progress'],
        assignees: [user.login]
      }, f);
    }).then(function(res) { settle(res, res.number); });
  }).catch(failed);
}

SPA.ghLogin = function() {
  var state = makeAuthState();
  var verifier = makeCodeVerifier();
  try {
    sessionStorage.setItem('sy_gh_state', state);
    sessionStorage.setItem('sy_gh_verifier', verifier);
    // App params can't ride in redirect_uri (exact-match rule) — they are
    // restored from here on the way back, before deriveRepo runs. The hash
    // route rides along too, so login returns to the page the user left.
    sessionStorage.setItem('sy_gh_return', location.search);
    sessionStorage.setItem('sy_gh_return_hash', location.hash);
  } catch (e) {}
  codeChallenge(verifier).then(function(challenge) {
    location.href = buildAuthorizeUrl(ghClientId(), state,
      buildRedirectUri(location.origin, location.pathname), challenge);
  }, function(err) {
    console.warn('GitHub sign-in could not start:', err);
    showToast(t('auth.error_exchange'));
  });
};

SPA.ghAccountMenu = function() {
  var user = getAuthUser() || {};
  SPA.confirm({
    title: t('auth.logout_confirm'),
    body: esc(user.login || '')
      + (hasNoWrite() ? '<br><br>' + t('gh.no_repo_access').html() : ''),
    confirmLabel: t('auth.logout')
  }).then(function(ok) {
    if (!ok) return;
    var token = getAuthToken();
    clearAuth();
    updateAuthUI();
    if (!token) return;
    // The token never expires: unless GitHub revokes it, it outlives the
    // sign-out wherever a copy of it went.
    revokeToken(revokeUrlFor(ghExchangeUrl()), token).then(function() {
      showToast(t('auth.signed_out'));
    }, function(err) {
      console.warn('GitHub token revoke failed:', err && err.status);
      showToast(t('auth.revoke_failed'));
    });
  });
};

// On boot: if the URL is an OAuth callback, validate the CSRF state, scrub the
// auth params from the URL (keeping ?repo/?branch), swap the code for a token
// and load the profile. Every failure path leaves the user signed out with the
// old flows fully working.
function handleAuthCallback() {
  var search = location.search;
  var params = parseAuthCallback(search);
  var errParam = null;
  try { errParam = new URLSearchParams(search).get('error'); } catch (e) {}
  if (!params && !errParam) return;
  var saved = null;
  var verifier = null;
  try {
    saved = sessionStorage.getItem('sy_gh_state');
    verifier = sessionStorage.getItem('sy_gh_verifier');
    sessionStorage.removeItem('sy_gh_state');
    sessionStorage.removeItem('sy_gh_verifier');
  } catch (e) {}
  history.replaceState(null, '', location.pathname + stripAuthParams(search) + location.hash);
  if (errParam) {
    // User cancelled on GitHub (?error=access_denied) or the App refused.
    showToast(t('auth.error_exchange'));
    return;
  }
  if (!isValidAuthCallback(params, saved)) {
    showToast(t('auth.error_state'));
    return;
  }
  exchangeCode(ghExchangeUrl(), params.code, null, verifier)
    .then(function(token) {
      return getViewer(token).then(function(user) {
        saveAuth(token, user);
        updateAuthUI();
        resumeAddProgressAfterSignIn();
        showToast(t('auth.signed_in_as', { prefix: t('auth.signed_in'), login: user.login }));
        checkWriteAccess();
      });
    })
    .catch(function(err) {
      console.warn('GitHub sign-in failed:', err && err.status);
      showToast(t('auth.error_exchange'));
    });
}

// === Transcript Language Selector ===
SPA.toggleTranscriptDropdown = function(side) {
  var dd = document.getElementById('transcript-dropdown-' + side);
  if (!dd) return;
  var wasOpen = dd.classList.contains('open');
  document.querySelectorAll('.transcript-dropdown.open').forEach(function(d) { d.classList.remove('open'); });
  if (wasOpen) return;
  var talk = reviewState.talk;

  if (reviewState.mode === 'srt') {
    // SRT mode: left shows the source languages (js/review_source_srt.js),
    // right shows final/ languages
    var langs = side === 'left'
      ? reviewSourceSrtLangs(talk, reviewState.videoSlug)
      : (talk && talk._srtLangs && talk._srtLangs[reviewState.videoSlug]) || ['uk'];
    if (langs.length <= 1) { return; }
    dd.innerHTML = '';
    var currentSrtLang = side === 'left' ? (reviewState.srtLeftLang) : (reviewState.srtRightLang);
    langs.sort().forEach(function(lang) {
      var d = document.createElement('div');
      d.textContent = langName(lang);
      if (lang === currentSrtLang) d.classList.add('active');
      d.onclick = function(e) { e.stopPropagation(); SPA.switchSrtLang(side, lang); };
      dd.appendChild(d);
    });
    dd.classList.add('open');
    return;
  }

  var langs = (talk && talk.transcripts) || [];
  if (!langs.length) { showToast(t('no_transcripts')); return; }
  var current = side === 'left' ? reviewState.leftLang : reviewState.rightLang;
  dd.innerHTML = '';
  langs.sort().forEach(function(lang) {
    var d = document.createElement('div');
    d.textContent = langName(lang);
    if (lang === current) d.classList.add('active');
    d.onclick = function(e) { e.stopPropagation(); SPA.switchTranscript(side, lang); };
    dd.appendChild(d);
  });
  dd.classList.add('open');
};

SPA.switchSrtLang = function(side, lang) {
  document.querySelectorAll('.transcript-dropdown.open').forEach(function(d) { d.classList.remove('open'); });
  var talkId = reviewState.talkId;
  var videoSlug = reviewState.videoSlug;
  var talk = talkInManifest(talkId);
  var statusEl = document.getElementById('review-status');
  showReviewLoading(statusEl);

  var leftLang = side === 'left' ? lang : (reviewState.srtLeftLang);
  var rightLang = side === 'right' ? lang : (reviewState.srtRightLang);
  var rightSha = (talk && talk._srtSha && talk._srtSha[videoSlug + '/' + rightLang]) || '';
  var ukUrl = rawPin('talks/' + talkId + '/' + videoSlug + '/final/' + rightLang + '.srt', rightSha);

  var loadToken = bumpLoadToken(reviewState);
  reviewState.rowsLoad = Promise.all([
    readReviewSourceSrt(talk, videoSlug, leftLang),
    fetchRepoRead(ukUrl).then(textOrNone)
  ]).then(function(texts) {
    if (!isCurrentLoad(reviewState, loadToken)) return;
    // Commit the language switch only now: reviewStorageKey() must keep
    // matching the rows/edits still on screen — the old grid stays editable
    // during the load (no skeleton here), so flipping the langs before the
    // fetch resolves would make one keystroke save the OLD pair's edit-set
    // under the NEW pair's key, clobbering it.
    reviewState.srtLeftLang = leftLang;
    reviewState.srtRightLang = rightLang;
    localStorage.setItem('sy_review_srt_left_' + talkId, leftLang);
    localStorage.setItem('sy_review_srt_right_' + talkId, rightLang);
    putReviewSubtitles(talk, texts);
    // Only the RIGHT (final) lang selects the sync target; re-key on change.
    ensureEditSync();
    updateColHeaders();
  }).catch(function(err) {
    if (!isCurrentLoad(reviewState, loadToken)) return;
    (isOfflineError(err, navigator.onLine)
      ? t('error.offline_content') : t('review.srt_load_error', { err: String(err) })).paint(statusEl);
    statusEl.classList.add('status-error');
  });
};

SPA.switchTranscript = function(side, lang) {
  var current = side === 'left' ? reviewState.leftLang : reviewState.rightLang;
  if (lang === current) { document.querySelectorAll('.transcript-dropdown.open').forEach(function(d) { d.classList.remove('open'); }); return; }

  // Each language keeps its own draft (transcriptReviewKey), so a switch leaves
  // the one on screen saved for when that language is opened again.
  document.querySelectorAll('.transcript-dropdown.open').forEach(function(d) { d.classList.remove('open'); });
  var left = side === 'left' ? lang : reviewState.leftLang;
  var right = side === 'right' ? lang : reviewState.rightLang;
  localStorage.setItem('sy_review_langs_' + reviewState.talkId, JSON.stringify({ left: left, right: right }));
  var base = '#/review/' + reviewState.talkId;
  if (left !== 'en' || right !== 'uk') base += '?left=' + left + '&right=' + right;
  location.hash = base;
};

document.addEventListener('click', function(e) {
  if (!e.target.closest('.col-header')) {
    document.querySelectorAll('.transcript-dropdown.open').forEach(function(d) { d.classList.remove('open'); });
  }
  if (!e.target.closest('.video-picker')) {
    var vd = document.getElementById('video-picker-dropdown');
    if (vd) vd.classList.remove('open');
  }
});

// === Branch Selector ===
(function() {
  var btn = document.getElementById('branch-btn');
  if (btn) {
    btn.textContent = BRANCH + ' ▾';
    if (BRANCH !== 'main') btn.classList.add('non-main');
  }
})();

// === Last-updated indicator + refresh ===
function updateLastModifiedUI() {
  var el = document.getElementById('last-updated');
  var btn = document.getElementById('refresh-btn');
  if (!el || !manifest) return;
  btn.style.display = 'inline-block';
  el.style.color = 'var(--fg6)';
  if (manifest.commitDate) {
    var d = new Date(manifest.commitDate);
    var now = new Date();
    var diffMs = now - d;
    var diffMin = Math.floor(diffMs / 60000);
    var label;
    if (diffMin < 1) label = t('freshness.just_now');
    else if (diffMin < 60) label = t('freshness.ago', { n: diffMin, unit: t('freshness.min_ago') });
    else if (diffMin < 1440) label = t('freshness.ago', { n: Math.floor(diffMin / 60), unit: t('freshness.hour_ago') });
    else label = i18n.date(d.getTime(), { day: 'numeric', month: 'short' });
    t('fmt.detail', { msg: t('freshness.updated'), detail: label }).paint(el);
    t('fmt.value', { v: i18n.date(d.getTime()) }).paintAttr(el, 'title');
  } else {
    paintText(el, '');
  }
  updateStaleIndicator();
}

// Persistent companion to the one-time stale toast: a pill in the freshness
// bar while the manifest is stale (offline / rate-limited), since a 2s toast
// is a weak signal for an outage that can last an hour. Dismissal hides it
// until the manifest goes fresh again.
var _staleDismissed = false;
function updateStaleIndicator() {
  var el = document.getElementById('stale-indicator');
  if (!el) return;
  var txt = el.querySelector('.stale-text');
  var x = el.querySelector('.stale-x');
  function show(isShown) {
    el.style.display = isShown ? 'inline-flex' : 'none';
    document.getElementById('freshness-bar').classList.toggle('freshness-bar--stale', isShown);
  }
  // Live device offline takes priority over manifest staleness and is NOT
  // dismissable — it is real connectivity state, refreshed by the online/offline
  // listeners below. Visible on every view (the freshness bar is sticky), so the
  // user always knows they are offline while they keep working with cached data.
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    // Same wording as the staleNotice offline branch below — one consistent
    // "offline, showing cache" message regardless of which path detected it.
    if (txt) t('stale.offline').paint(txt);
    // No dismiss × on a live offline state — it can't be dismissed; drop it and
    // keep the padding symmetric. The × stays for the dismissable stale notice.
    if (x) x.style.display = 'none';
    el.style.paddingRight = '8px';
    show(true);
    return;
  }
  if (x) x.style.display = '';
  el.style.paddingRight = '';
  var notice = staleNotice(manifest, Date.now());
  if (!notice) { _staleDismissed = false; show(false); return; }
  if (_staleDismissed) { show(false); return; }
  if (txt) t(notice.key, notice.min != null ? { min: notice.min } : null).paint(txt);
  show(true);
}

// Reflect real connectivity in the freshness-bar badge the moment it changes —
// not only when a manifest refresh happens to detect staleness.
window.addEventListener('online', updateStaleIndicator);
window.addEventListener('offline', updateStaleIndicator);
SPA.dismissStale = function() {
  _staleDismissed = true;
  updateStaleIndicator();
};

function fetchAnswered(url, init) {
  return fetchAnsweredWithin(function(u, i) { return fetch(u, i); }, url, init, FETCH_ANSWER_TIMEOUT_MS);
}

function runningShell() {
  return { shell: APP_SHELL_VERSION, at: Number(APP_DEPLOY_AT) || 0 };
}

function attemptedReload() {
  try { return reloadAttempt(sessionStorage.getItem('sy_reload_target')); } catch(e) { return null; }
}

function reloadTowardShell(deployed) {
  var decision = shellReloadDecision(runningShell(), deployed, attemptedReload(), Date.now());
  if (decision === 'attempted') {
    console.warn('SPA update to ' + deployed.shell + ' reloaded for a moment ago; not again until the old page has left the caches.');
  }
  if (decision !== 'reload') return;
  try { sessionStorage.setItem('sy_reload_target', storedReloadAttempt(deployed.shell, Date.now())); } catch(e) {}
  console.log('SPA update detected: ' + APP_SHELL_VERSION + ' → ' + deployed.shell);
  location.reload();
}

SPA.refreshManifest = function() {
  var el = document.getElementById('last-updated');
  var oldEtag = manifest ? manifest.etag : null;
  if (el) { t('freshness.refreshing').paint(el); el.style.color = 'var(--link)'; }
  // The ETag stays on the request. Without If-None-Match, Chromium and Firefox
  // answer from their HTTP cache for api.github.com's max-age=60, and the
  // refresh would call a minute-old tree up to date; with it they always ask.
  // A 304 also carries no body, where a full answer is the whole recursive tree.
  // Apart from the data, which a reload reads afresh anyway, and whose failure
  // must not keep a newer app from loading.
  deployedShellVersion(fetchAnswered).then(reloadTowardShell);
  // Statuses only after the new tree: the live overlay keys them by its talks,
  // and a talk added since the previous tree would get no live status.
  return loadManifest().then(function(m) {
    useManifest(m);
    return loadReviewStatus().then(refreshLiveReviewStatus).then(loadSourceCheck).then(loadSourceCheckRun).then(function() { return m; });
  }).then(function(m) {
    // A manual refresh is an explicit retry: if it came back stale (offline /
    // rate-limited) give feedback on EVERY click, not just the first. Re-arm the
    // one-time toast + un-dismiss the pill BEFORE route() (which runs the guarded
    // maybeStaleToast + updateStaleIndicator), so the signal fires once per click.
    if (m && m._stale) { _staleToastShown = false; _staleDismissed = false; }
    liveStatusJustRefreshed = true;
    try { route(); } finally { liveStatusJustRefreshed = false; }
    updateFooter();
    if (!m._stale) { setRefreshFresh(false); lastUpdateCheckAt = Date.now(); }
    if (el) {
      if (m && m._stale) {
        // loadManifest resolved with a stale cache, not fresh data — don't claim
        // "up to date". Same wording as the stale-indicator pill.
        t('stale.offline').paint(el);
        el.style.color = 'var(--accent-red)';
      } else {
        var changed = m.etag !== oldEtag;
        (changed ? t('freshness.refreshed') : t('freshness.up_to_date')).paint(el);
        el.style.color = 'var(--accent-green)';
      }
    }
    updateStaleIndicator();
    setTimeout(function() { updateLastModifiedUI(); }, 3000);
  }).catch(function(err) {
    if (el) { t('fmt.pair', { a: t('freshness.error'), b: String(err) }).paint(el); el.style.color = 'var(--accent-red)'; }
    setTimeout(function() { updateLastModifiedUI(); }, 5000);
    console.warn('Refresh failed:', err);
  });
};

// === Update hint on ↻ ===
// The refresh stays the user's to make; the check only says whether it would
// bring anything, on the button itself.
var lastUpdateCheckAt = Date.now();

function setRefreshFresh(fresh) {
  var btn = document.getElementById('refresh-btn');
  if (!btn) return;
  var title = fresh ? 'title.refresh_fresh' : 'title.refresh';
  // The name stays the action; the news rides along with it.
  var name = fresh ? 'aria.refresh_fresh' : 'title.refresh';
  btn.classList.toggle('refresh-btn--fresh', fresh);
  t(title).paintAttr(btn, 'title');
  t(name).paintAttr(btn, 'aria-label');
}

SPA.checkForUpdate = function() {
  lastUpdateCheckAt = Date.now();
  if (!manifest || manifest._stale) return Promise.resolve();
  var treeCommit = manifest.commitSha;
  return Promise.all([
    deployedShellVersion(fetchAnswered),
    headCommitSha(fetchAnswered, API, ShareLink.branchPath(BRANCH), getAuthToken()),
  ]).then(function(found) {
    // A refresh that landed meanwhile already holds what this check found.
    if (!manifest || manifest.commitSha !== treeCommit) return;
    var news = updateAvailable({
      running: runningShell(), deployed: found[0], attempted: attemptedReload(), now: Date.now(),
      treeCommit: treeCommit, headCommit: found[1],
    });
    if (news !== null) setRefreshFresh(news);
  });
};

setInterval(function() {
  if (updateCheckDue(lastUpdateCheckAt, Date.now(), document.visibilityState === 'visible')) SPA.checkForUpdate();
}, 60 * 1000);

SPA.toggleBranches = function() {
  var dd = document.getElementById('branch-dropdown');
  if (!dd) return;
  if (dd.classList.contains('open')) { dd.classList.remove('open'); return; }
  dd.innerHTML = '<div style="color:var(--fg4);padding:8px 12px">Loading...</div>';
  dd.classList.add('open');
  fetch(API + '/branches?per_page=100')
    .then(function(r) { return r.ok ? r.json() : Promise.reject('HTTP ' + r.status); })
    .then(function(data) {
      dd.innerHTML = '';
      data.forEach(function(b) {
        // The data branch holds no talks: as a view it is an empty index.
        if (b.name === STATE_BRANCH) return;
        var d = document.createElement('div');
        d.textContent = b.name;
        if (b.name === BRANCH) d.classList.add('active');
        d.onclick = function() { SPA.switchBranch(b.name); };
        dd.appendChild(d);
      });
    })
    .catch(function(err) {
      dd.innerHTML = '<div style="color:var(--danger-fg);padding:8px 12px">Error: ' + esc(String(err)) + '</div>';
    });
};

SPA.switchBranch = function(name) {
  var url = new URL(location.href);
  if (name === 'main') url.searchParams.delete('branch');
  else url.searchParams.set('branch', name);
  location.href = url.toString();
};

document.addEventListener('click', function(e) {
  if (!e.target.classList.contains('branch-btn')) {
    document.querySelectorAll('.branch-dropdown.open').forEach(function(dd) {
      if (!dd.contains(e.target)) dd.classList.remove('open');
    });
  }
});

// === Add Talk ===
(function() {
  var spaBase = spaIndexUrl();
  // The saved bookmark is a thin LOADER that injects the current scraper
  // (js/bookmarklet.js) from the deployed site at click time. Keeping the
  // scraping logic in that file (not baked into the saved bookmark) means a
  // fix + redeploy reaches every user without re-dragging the bookmarklet.
  // The ?t cache-buster fetches the freshest version past CDN/service-worker.
  var loader = "(function(){var s=document.createElement('script');"
    + "s.src='" + spaBase + "js/bookmarklet.js?t='+Date.now();"
    + "document.body.appendChild(s);})();";
  var el = document.getElementById('bookmarklet-link');
  if (el) el.href = 'javascript:' + loader;
})();

var addPageWriter = null;

function showAddAccess() {
  var signedOut = !getAuthUser();
  var hint = document.getElementById('add-access-hint');
  t(signedOut ? 'add.access_hint_signed_out' : 'add.access_hint_read_only').paint(hint);
  document.getElementById('add-access-sign-in').style.display = signedOut ? '' : 'none';
  document.getElementById('add-state-access').style.display = 'block';
}

// Only a change of access swaps the note and the form: rebuilt from the
// address on every auth repaint, the form would lose what was typed.
function refreshAddAccess() {
  var view = document.getElementById('view-add');
  if (!view || !view.classList.contains('active') || parseProgressHash(location.hash)) return;
  if (addPageWriter === !!ghWriteUser()) return;
  showAddTalk(location.hash);
}

function showAddTalk(hash) {
  i18n.setTitle(t('page.title_app', { title: t('add.title') }));
  translatePage();

  document.getElementById('add-state-setup').style.display = 'none';
  document.getElementById('add-state-access').style.display = 'none';
  document.getElementById('add-state-error').style.display = 'none';
  document.getElementById('add-state-parse-error').style.display = 'none';
  document.getElementById('add-form').style.display = 'none';

  var progress = parseProgressHash(hash);
  if (progress) { showAddProgress(progress, {}); return; }
  stopAddProgress();

  addPageWriter = !!ghWriteUser();
  if (!addPageWriter) { showAddAccess(); return; }

  var parsed = parseAddTalkHash(hash);
  if (parsed.state === 'setup') {
    document.getElementById('add-state-setup').style.display = 'block';
    return;
  }
  if (parsed.state === 'parse_error') {
    document.getElementById('add-state-parse-error').style.display = 'block';
    return;
  }
  if (parsed.state === 'wrong_site') {
    document.getElementById('add-state-error').style.display = 'block';
    return;
  }

  var data = parsed.data;
  addTalkFromLink = !isBookmarkHandOver(location.hash, openedWith);
  document.getElementById('add-form').style.display = 'block';
  if (data.t) document.getElementById('add-title').value = data.t;
  if (data.d) document.getElementById('add-date').value = data.d;
  if (data.u) document.getElementById('add-url').value = data.u;
  if (data.loc) document.getElementById('add-location').value = data.loc;
  if (data.tx) document.getElementById('add-transcript').value = data.tx;

  var container = document.getElementById('add-videos');
  container.innerHTML = '';
  if (data.v && data.v.length) {
    data.v.forEach(function(vid) {
      // Vimeo or YouTube (with its Drive mirrors) — js/add_talk_data.js.
      var row = videoFromPayload(vid);
      addVideoRowWithUrl(row.url, row.title, row.mediaUrls);
    });
  }
  if (!container.children.length) SPA.addVideoRow();
  applyDefaultSyncRoles();
  // The index is what knows which pages already have a talk: Create PR waits
  // for it. Unreadable, the form opens anyway — new-talk.yml refuses the
  // duplicate PR all the same.
  addTalkIndexPending = true;
  updateAddPreview();
  ensureManifest().then(null, function() {}).then(function() {
    addTalkIndexPending = false;
    updateAddPreview();
  });
  ['add-url','add-title','add-date','add-location','add-language','add-transcript'].forEach(function(id) {
    var el = document.getElementById(id);
    if (el) el.addEventListener('input', updateAddPreview);
  });
}

// mediaUrls: the Google Drive mirrors scraped along with videoUrl (a YouTube
// video's). The row remembers which link they came with — rowMediaUrls() drops
// them once the editor types a different one. A row added by hand has none.
function addVideoRowWithUrl(videoUrl, videoTitle, mediaUrls) {
  var container = document.getElementById('add-videos');
  var div = document.createElement('div');
  div._scrapedUrl = videoUrl || '';
  div._mediaUrls = mediaUrls || [];
  div.style.cssText = 'display:grid;grid-template-columns:1fr 1fr auto auto;gap:8px;margin-bottom:8px;align-items:end;';
  var opts = SYNC_ROLES.map(function(r) {
    return t('add.sync_' + r).html('option', { value: r });
  }).join('');
  var captionStyle = { style: 'color:var(--fg4);font-size:13px;' };
  div.innerHTML = '<label>' + t('add.video_title').html('span', captionStyle)
    + '<input class="add-video-title input compact" type="text" value="' + esc(videoTitle || '') + '" style="margin-top:4px"></label>'
    + '<label>' + t('add.video_url').html('span', captionStyle)
    + '<input class="add-video-url input compact" type="url" value="' + esc(videoUrl || '') + '" style="margin-top:4px"></label>'
    + '<label>' + t('add.sync_role').html('span', captionStyle)
    + '<select class="add-video-sync input compact" style="margin-top:4px">' + opts + '</select></label>'
    + '<button type="button" class="add-video-remove" style="padding:8px;background:var(--danger-bg);color:var(--danger-fg);border:1px solid var(--danger-border);border-radius:4px;cursor:pointer;">&times;</button>'
    // Shown by updateAddPreview while this row's link cannot be stored, or its
    // title names no video slug the workflows accept.
    + t('add.video_url_unsupported').html('div', { class: 'field-error add-video-url-error', role: 'alert', style: 'grid-column:1/-1' })
    + t('add.video_title_no_slug').html('div', { class: 'field-error add-video-title-error', role: 'alert', style: 'grid-column:1/-1' });
  // Hidden from here, not by an attribute in the string above: the row exists
  // only once the form is open, so the boot-time hiding guard
  // (tests/test_spa_hidden_surfaces.py) could not resolve it. That it really
  // stops rendering is asserted where the row exists — the add-form E2E.
  div.querySelectorAll('.field-error').forEach(function(el) { el.hidden = true; });
  container.appendChild(div);
  div.querySelectorAll('input').forEach(function(inp) {
    inp.addEventListener('input', function() { applyDefaultSyncRoles(); updateAddPreview(); });
  });
  div.querySelector('.add-video-remove').addEventListener('click', function() {
    div.remove();
    applyDefaultSyncRoles();
    updateAddPreview();
  });
  div.querySelector('.add-video-sync').addEventListener('change', function() {
    this.dataset.touched = '1';
    updateAddPreview();
  });
}

// Seed every untouched role select from the video NAMES — the only signal the
// form has: a talk has no subtitles yet when it is added. Rows the editor
// changed by hand are left alone.
function applyDefaultSyncRoles() {
  var rows = Array.prototype.slice.call(document.querySelectorAll('#add-videos > div'));
  // Decided over the rows that will actually be emitted, not over every row on
  // screen: a blank row taking the `primary` slot and then being dropped
  // leaves a meta.yaml with no primary, which cannot be synced or built.
  var roles = syncRolesForRows(rows.map(function(row) {
    return {
      title: row.querySelector('.add-video-title').value,
      url: row.querySelector('.add-video-url').value,
    };
  }));
  rows.forEach(function(row, i) {
    var sel = row.querySelector('.add-video-sync');
    if (!sel || sel.dataset.touched) return;
    if (roles[i]) sel.value = roles[i];
  });
  // A lone video needs no declaration at all — hide the control rather than
  // ask a question with one answer.
  var declaring = roles.filter(Boolean).length > 0;
  rows.forEach(function(row) {
    var label = row.querySelector('.add-video-sync').parentElement;
    label.style.display = declaring ? '' : 'none';
  });
}

SPA.addVideoRow = function() {
  addVideoRowWithUrl('');
  applyDefaultSyncRoles();
  updateAddPreview();
};

// slugify() is js/talk_slug.js, the twin of tools/talk_slug.py. Never re-inline
// it: a second copy lets the SPA and the downloader disagree on folder names.

function updateAddPreview() {
  var title = document.getElementById('add-title').value.trim();
  var date = document.getElementById('add-date').value;
  var location = document.getElementById('add-location').value.trim();
  var lang = document.getElementById('add-language').value;
  var url = document.getElementById('add-url').value.trim();

  var videos = [];
  var videoRows = []; // videoRows[i] is the form row videos[i] came from
  // How many videos this talk will actually declare — blank rows are not one.
  var rowCount = Array.prototype.slice
    .call(document.querySelectorAll('#add-videos > div'))
    .filter(function(row) {
      return row.querySelector('.add-video-title').value.trim() || row.querySelector('.add-video-url').value.trim();
    }).length;
  document.querySelectorAll('#add-videos > div').forEach(function(row) {
    var vTitle = row.querySelector('.add-video-title').value.trim();
    var vUrl = row.querySelector('.add-video-url').value.trim();
    var vSync = row.querySelector('.add-video-sync');
    if (vTitle || vUrl) {
      videoRows.push(row);
      videos.push({
        title: vTitle,
        url: vUrl,
        mediaUrls: rowMediaUrls(vUrl, row._scrapedUrl, row._mediaUrls),
        slug: slugify(vTitle || 'Video-' + (videos.length + 1)),
        // A single-video talk declares nothing: tools/video_roles.py resolves it.
        sync: rowCount > 1 && vSync ? vSync.value : '',
      });
    }
  });

  var transcript = document.getElementById('add-transcript').value.trim();
  // btoa is browser-only, so the base64 is encoded here and the pure
  // buildMetaYaml() (site/js/add_talk_data.js) does the YAML serialization —
  // including the quoting that keeps colons in titles/location valid.
  var transcriptBase64 = transcript ? btoa(unescape(encodeURIComponent(transcript))) : '';

  // buildMetaYamlChecked, not buildMetaYaml: a link that cannot be stored must
  // not throw out of this handler and leave the previous YAML standing.
  var built = buildMetaYamlChecked({
    title: title,
    date: date,
    location: location,
    amruta_url: url,
    language: lang,
    videos: videos,
    transcriptBase64: transcriptBase64,
  });

  document.querySelectorAll('#add-videos > div').forEach(function(row) {
    var i = videoRows.indexOf(row);
    markAddVideoField(row, '.add-video-url', '.add-video-url-error', built.badVideos.indexOf(i) !== -1);
    markAddVideoField(row, '.add-video-title', '.add-video-title-error', built.badSlugs.indexOf(i) !== -1);
  });
  // The YAML submit sends is this variable, never the preview's text: what is
  // on screen while a build has failed is a message, not a file.
  addTalkYaml = built.ok ? built.yaml : null;
  addTalkLinks = [url];
  videos.forEach(function(v) { addTalkLinks = addTalkLinks.concat(v.url || [], v.mediaUrls); });
  addTalkBlockedBy = built.ok ? null : t(built.badVideos.length ? 'add.video_url_unsupported' : 'add.video_title_no_slug');
  paintText(document.getElementById('add-preview'), built.ok ? built.yaml : t('add.preview_blocked'));
  addTalkDuplicate = manifest ? talkFromSameAmrutaPage(manifest.talks, url) : null;
  showAddTalkDuplicate(addTalkDuplicate);
  document.getElementById('add-submit').disabled = !built.ok || !!addTalkDuplicate || addTalkIndexPending;
}

function markAddVideoField(row, inputSel, errorSel, bad) {
  var input = row.querySelector(inputSel);
  if (bad) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
  row.querySelector(errorSel).hidden = !bad;
}

// Built from nodes: the title comes from a meta.yaml anyone can open a PR on.
// Rebuilt only when the talk changes: the box is an alert, and every keystroke
// in the form passes through here.
function showAddTalkDuplicate(talk) {
  var box = document.getElementById('add-duplicate');
  var input = document.getElementById('add-url');
  var shown = (talk && talk.id) || '';
  if (box.dataset.talk === shown) return;
  box.dataset.talk = shown;
  box.hidden = !talk;
  if (talk) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
  box.textContent = '';
  if (!talk) return;
  var href = new URL(location.href);
  href.hash = '';
  href.searchParams.set('q', talk.id);
  href.searchParams.set('f', 'all');
  var link = document.createElement('a');
  link.href = href.toString();
  link.textContent = talk.title || talk.id;
  box.append(t('add.duplicate_before').paint(document.createElement('span')), link,
    t('add.duplicate_after').paint(document.createElement('span')));
}

// meta.yaml of the add form as last built by updateAddPreview — null while a
// video link cannot be stored or a video slug would be refused, and then
// nothing may be submitted.
var addTalkYaml = null;
// Why addTalkYaml is null: what submit tells the editor.
var addTalkBlockedBy = null;
// The talk the form's amruta.org page already has, as last found by updateAddPreview.
var addTalkDuplicate = null;
var addTalkIndexPending = false;
// Whether something other than the bookmark filled the form: submit then asks first.
var addTalkFromLink = false;
// The page, videos and mirrors the form would add, readable: meta.yaml encodes them.
var addTalkLinks = [];

function confirmAddTalkFromLink() {
  return SPA.confirm({
    title: t('add.link_title'),
    body: t('add.link_body').html('p') + '<ul>' + addTalkLinks.filter(Boolean).map(function(link) {
      return '<li>' + esc(link) + '</li>';
    }).join('') + '</ul>',
    confirmLabel: t('add.submit'),
    armAfter: 1000,
  });
}

// === Add-talk progress (logic and view: js/add_progress.js) ===
// One talk at a time. When to ask GitHub, and what, is createProgressPoller's;
// here are only its effects: the requests, the DOM, the timers.
var addProgress = null;   // { talkId, pr, info, poller, ticker }

function addProgressEl() { return document.getElementById('add-progress'); }

// keepView: the PR was just created and the creating steps stay on screen
// until the first poll paints over them.
function stopAddProgress(keepView) {
  if (addProgress) {
    addProgress.poller.stop();
    clearInterval(addProgress.ticker);
  }
  addProgress = null;
  if (keepView) return;
  var el = addProgressEl();
  if (el) { el.hidden = true; el.innerHTML = ''; }
  var live = document.getElementById('add-progress-live');
  if (live) paintText(live, '');
}

// shown: { model, info, pr, talkId, updatedAt? }
// Drawn again only when what the view shows has changed: a redraw moves the
// focus and makes a screen reader say the control again. What changes every
// poll is set in place instead: the clocks tick on their own ([data-since]),
// and the stamp is written here. So the drawing is compared at a fixed time,
// and with no start under way: a start paints its button busy in place.
// The node that keeps it is the view's own, so anything else drawn into the
// element meanwhile (the loader, the sign-in prompt) is never taken for it.
// A control that had the focus gets it back by its data-focus-key.
function paintAddProgress(shown) {
  var el = addProgressEl();
  el.hidden = false;
  var view = Object.assign({ t: t, esc: esc, safeHref: safeHref, iconSrc: 'icon.png', prNumber: shown.pr,
    talkId: shown.talkId, starting: !!shown.talkId && startPipeline.inFlight(shown.talkId) }, shown.info);
  var updatedAt = shown.updatedAt || Date.now();
  var shape = renderProgress(shown.model, Object.assign({}, view, { now: 0, updatedAt: 0, starting: false }));
  var drawn = el.firstElementChild;
  if (drawn && drawn.__shape === shape) {
    var stamp = el.querySelector('.add-progress__stamp');
    if (stamp) t('add_progress.stamp', { t: new Date(updatedAt).toTimeString().slice(0, 8) }).paint(stamp);
  } else {
    var active = document.activeElement;
    var key = active && el.contains(active) ? active.getAttribute('data-focus-key') : null;
    el.innerHTML = renderProgress(shown.model, Object.assign({}, view, { now: Date.now(), updatedAt: updatedAt }));
    if (el.firstElementChild) el.firstElementChild.__shape = shape;
    var again = key && el.querySelector('[data-focus-key="' + CSS.escape(key) + '"]');
    if (again) again.focus({ preventScroll: true });
  }
  var live = document.getElementById('add-progress-live');
  var said = progressAnnouncement(shown.model, t);
  // i18n-plain: compared with what the live region already says, so the same news is not announced twice.
  if (live.textContent !== said.plainText()) said.paint(live);
  i18n.setTitle(t('page.title_app', { title: progressPageTitle(shown.model, shown.info.title || shown.talkId) }));
}

function repaintAddProgress(view) {
  var poller = view.poller;
  if (addProgress !== view || !poller.model) return;
  // Read each time: another tab on the same talk may have fired or changed it.
  var intent = storedAutoStart(view);
  view.info.autostart = intent ? { values: intent.values } : null;
  paintAddProgress({ model: poller.model, info: view.info, pr: view.pr, talkId: view.talkId, updatedAt: poller.updatedAt });
}

function tickAddProgress() {
  var now = Date.now();
  addProgressEl().querySelectorAll('[data-since]').forEach(function(span) {
    span.textContent = formatDuration(now - Number(span.getAttribute('data-since')));
  });
}

function startAddProgressTicker(view) {
  clearInterval(view.ticker);
  view.ticker = setInterval(function() { if (!document.hidden) tickAddProgress(); }, 1000);
}

// The pipeline stage goes to whom the talk card offers "Run pipeline"
// (appendRunPipeline): the same person gets the same start in both places.
function addProgressHasPipeline() {
  var user = ghWriteUser();
  return operatorModeOn() && !!user && maySpendLlm(operatorRoles, user.id);
}

// Before the PR exists there is nothing to ask GitHub: the steps come from the click.
function showAddCreating(info, step) {
  document.getElementById('add-form').style.display = 'none';
  paintAddProgress({ talkId: '', pr: 0, info: info,
    model: deriveStages(null, { creating: step, pipeline: addProgressHasPipeline() }) });
}

// Signed out there is no token to ask GitHub with; signing in from here
// starts the view (resumeAddProgressAfterSignIn, from the OAuth callback).
function showAddProgressSignedOut(ref) {
  var el = addProgressEl();
  el.hidden = false;
  var prHref = 'https://github.com/' + REPO + '/pull/' + ref.pr;
  el.innerHTML = '<section class="add-progress">' + t('add_progress.sign_in').html('p', { class: 'add-progress__note' })
    + '<p>' + t('add_progress.btn.pr', { n: ref.pr }).html('a', { class: 'btn btn--ghost', href: prHref, target: '_blank', rel: 'noopener' })
    + '</p></section>';
}

function showAddProgressLoader(caption) {
  var el = addProgressEl();
  el.hidden = false;
  el.innerHTML = '<div class="app-loader"><span class="app-loader__mark" aria-hidden="true">'
    + '<span class="app-loader__ring"></span><span class="app-loader__ring"></span><span class="app-loader__ring"></span>'
    + '<img class="app-loader__yantra" src="icon.png" alt="" width="96" height="96"></span>'
    + caption.html('p', { class: 'app-loader__caption' }) + '</div>';
}

function resumeAddProgressAfterSignIn() {
  var ref = parseProgressHash(location.hash);
  if (ref && getAuthToken() && !addProgress) showAddProgress(ref, {});
}

function showAddProgress(ref, info) {
  if (addProgress && addProgress.talkId === ref.talkId && addProgress.pr === ref.pr) return;
  stopAddProgress(!!info.title);
  if (!getAuthToken()) { showAddProgressSignedOut(ref); return; }
  var view = addProgress = {
    talkId: ref.talkId, pr: ref.pr, ticker: null, poller: null,
    info: { title: info.title || '', date: info.date || ref.talkId.slice(0, 10), location: info.location || '' },
  };
  view.poller = createProgressPoller({ talkId: ref.talkId, pr: ref.pr, autoMergeRefused: !!info.autoMergeRefused }, {
    fetchSnapshot: function(deps) {
      return fetchProgressSnapshot(API, getAuthToken(), ref.talkId, ref.pr, Object.assign({ parseYaml: jsyaml.load }, deps));
    },
    hasPipeline: addProgressHasPipeline,
    now: function() { return Date.now(); },
    hidden: function() { return document.hidden; },
    // Only a choice this page may fire: none while operator mode is off or the role lacks llm.
    asksWhileHidden: function() { return addProgressHasPipeline() && !!storedAutoStart(view); },
    setTimer: function(fn, ms) { return setTimeout(fn, ms); },
    clearTimer: function(timer) { clearTimeout(timer); },
    painted: function(poller) {
      var snap = poller.snap;
      if (!view.info.title) {
        view.info.title = (snap.talk && snap.talk.title) || (snap.pull && snap.pull.title.replace(/^Add /, '')) || view.talkId;
      }
      if (!view.info.location && snap.talk) view.info.location = snap.talk.location || '';
      repaintAddProgress(view);
      maybeAutoStart(view);
    },
    failed: function(e, poller) {
      if (e && e.status === 401) {
        addProgressSessionExpired(ref);
        return;
      }
      console.warn('Add-talk progress poll failed:', e && e.status, e && e.message);
      if (!poller.model) showAddProgressLoader(t('add_progress.poll_failed'));
    },
    broke: function(e) { console.error('Add-talk progress paint failed:', e); },
    woke: function() { startAddProgressTicker(view); },
    rested: function() { clearInterval(view.ticker); },
  });
  // A visit by address knows nothing until GitHub answers several requests.
  if (!info.title) showAddProgressLoader(t('index.loading'));
  startAddProgressTicker(view);
  view.poller.poll();
}

document.addEventListener('visibilitychange', function() {
  if (addProgress) addProgress.poller.shown();
});

function syncAddProgressRole() {
  if (addProgress) addProgress.poller.syncRole();
}

document.addEventListener('click', function(e) {
  var view = addProgress;
  var talk = view && view.poller.pipelineTalk();
  if (!talk || !e.target.closest || !e.target.closest('#add-progress [data-progress-run]')) return;
  if (startPipeline.inFlight(view.talkId)) return;
  startPipeline(view.talkId, {
    kind: 'progress',
    stages: function(f) {
      return fetchPipelineTalk(API, getAuthToken(), view.talkId, talk, { fetchImpl: f }).then(progressPipelineStages);
    },
    wanted: function() { return addProgress === view; },
  }).then(function(dispatched) {
    if (addProgress !== view) return;
    if (dispatched) view.info.autostartProblem = null;
    view.poller.started(dispatched);
  });
});

// === The operator's auto-start (logic: js/add_progress.js) ===
// Chosen on the progress page ahead of the EN verdict, fired by the page when
// the verdict is there: from the operator's own session, so the pipeline's
// guard on who may spend tokens is the same as for a start by hand.

function addProgressStorage() {
  try { return window.localStorage; } catch (e) { return null; }
}

// Whose choice the page reads and writes: the signed-in operator's.
function addProgressUserId() {
  var user = ghWriteUser();
  return user ? user.id : undefined;
}

function storedAutoStart(view) {
  return readAutoStart(addProgressStorage(), view.talkId, view.pr, addProgressUserId());
}

// After each paint: the model says whether a stored choice fires, waits, or is
// spent. Only an operator who may spend tokens has the pipeline stage it reads
// (addProgressHasPipeline), and a model drawn for another role is never
// painted: roles that land late wait for the poll after them.
// It fires once: taken out of storage before anything is sent, so another tab
// on the talk finds nothing, and through the starter, whose fresh read of the
// runs refuses a talk that has one going. A start that cannot run says so on
// the stage and leaves the start by hand; nothing is tried again.
function maybeAutoStart(view) {
  var model = view.poller.model;
  if (addProgress !== view || !model) return;
  var action = autoStartAction(model, storedAutoStart(view));
  if (action === 'drop') {
    dropAutoStart(addProgressStorage(), view.talkId, view.pr);
    // A choice made before the merge, for a PR that will not bring the talk
    // (closed without a merge, or not adding this talk): said, as the box it
    // was ticked in is gone. Spent rather than kept, as a PR merged or
    // reopened much later is a new decision to start the pipeline.
    var pull = view.poller.snap && view.poller.snap.pull;
    var merged = !!(pull && pull.merged);
    if (pull && pull.state === 'closed' && !merged) view.info.autostartProblem = { key: 'cancelled' };
    else if (model.terminal && !merged) view.info.autostartProblem = { key: 'not_added' };
    repaintAddProgress(view);
    return;
  }
  if (action !== 'fire' || !getAuthToken()) return;
  fireAutoStart(view);
}

// The choice is taken and the run sent inside one Web Lock named for it. The
// lock makes the read and the removal one step against another tab. What stops
// that tab from firing too is holding the lock until the dispatch is answered:
// a removal reaches another tab's process only some time after it is made, and
// the lock is held for longer than that (a round trip to GitHub at least). The
// starter's fresh read of the runs is no guard across tabs, as GitHub lists a
// new run only seconds later. The hold is bounded: no dialog on this path, and
// every read and the dispatch run under the starter's deadlines.
// Without the lock (no API, or a request that rejects) the take is two steps
// back to back and the window between tabs stays open; the start still goes,
// as the page promised it would. Trying again after a rejection that came once
// the lock was granted starts nothing twice: the choice taken then is gone.
function fireAutoStart(view) {
  var fire = function() {
    // A start by hand under way (its dialog open, say) keeps the choice: if it
    // ends without a run, the poll after it fires the choice. Asked here, in
    // the lock, as a start may have begun while the lock was awaited.
    if (addProgress !== view || startPipeline.inFlight(view.talkId)) return null;
    var intent = takeAutoStart(addProgressStorage(), view.talkId, view.pr, addProgressUserId());
    if (!intent) return null;
    var problem = function(p) { view.info.autostartProblem = p; };
    return startPipeline(view.talkId, {
      kind: 'progress',
      preset: intent.values,
      refused: function() { problem({ key: 'refused' }); },
      failed: function(e) { problem({ key: 'failed', reason: (e && e.message) || String(e) }); },
    }).then(function(dispatched) {
      if (addProgress !== view) return;
      repaintAddProgress(view);
      view.poller.started(dispatched);
    });
  };
  var locks = navigator.locks;
  var held = locks && locks.request ? locks.request(autoStartKey(view.talkId, view.pr), fire)
    : Promise.resolve().then(fire);
  held.catch(function(e) {
    console.warn('Auto-start lock:', e);
    return fire();
  }).catch(function(e) { console.warn('Auto-start did not run:', e); });
}

// The checkbox is checked only by a saved choice: ticking it opens the dialog,
// and only Save checks it. Unticking cancels at once.
document.addEventListener('change', function(e) {
  var box = e.target;
  var view = addProgress;
  if (!view || !box.matches || !box.matches('#add-progress [data-progress-autostart]')) return;
  if (!box.checked) {
    dropAutoStart(addProgressStorage(), view.talkId, view.pr);
    repaintAddProgress(view);
    return;
  }
  box.checked = false;
  chooseAutoStart(view);
});

// GitHub no longer takes the token: signed out, as everywhere, and the view
// becomes the prompt to sign in again.
function addProgressSessionExpired(ref) {
  stopAddProgress();
  clearAuth(); updateAuthUI(); showToast(t('auth.expired'));
  showAddProgressSignedOut(ref);
}

// The dialog's defaults are the talk card's, read from main once the talk is
// there; before the merge, from the PR's head, which is all there is yet.
function chooseAutoStart(view) {
  var snap = view.poller.snap;
  var pull = snap && snap.pull;
  var talk = view.poller.pipelineTalk();
  if (!pull || (pull.merged && !talk) || view.choosing) return;
  view.choosing = true;
  var pressed = document.activeElement;
  withDeadline(function(f) {
    var fresh = freshFetch(f);
    var readTalk = pull.merged
      ? fetchPipelineTalk(API, getAuthToken(), view.talkId, talk, { fetchImpl: fresh })
      : fetchHeadTalk(API, getAuthToken(), view.talkId, pull.head_sha, { fetchImpl: fresh, parseYaml: jsyaml.load });
    return Promise.all([loadPipelineInputs(pipelineRef(window), fresh), readTalk.then(progressPipelineStages)]);
  }, { what: 'Auto-start settings' }).then(function(read) {
    if (addProgress !== view) return;
    return pipelineDialogValues(view.talkId, read[0], read[1], 'add_progress.autostart.title',
      t('add_progress.autostart.save')).then(function(values) {
      giveAutoStartFocusBack(pressed);
      if (!values) return;
      buildPipelineInputs(read[0], values);
      if (!saveAutoStart(addProgressStorage(), view.talkId, view.pr, addProgressUserId(), values, Date.now())) {
        showToast(t('add_progress.autostart.unsaved'), 6000);
      }
    }).catch(function(e) { autoStartError('add_progress.autostart.not_saved', e); });
  }, function(e) {
    // Nothing is started here: the reads only fill in the dialog.
    if (e && e.status === 401) addProgressSessionExpired({ talkId: view.talkId, pr: view.pr });
    else autoStartError('add_progress.autostart.read_failed', e);
  }).then(function() {
    view.choosing = false;
    repaintAddProgress(view);
    // The verdict may have come while the dialog was open.
    maybeAutoStart(view);
  });
}

function autoStartError(key, e) {
  showToast(t('fmt.detail', { msg: t(key), detail: (e && e.message) || String(e) }), 6000);
}

// As for a start's dialog (giveStartFocusBack): only when a poll's redraw has
// replaced the checkbox under the dialog, and not over another dialog.
function giveAutoStartFocusBack(pressed) {
  if (!pressed || pressed.isConnected || !pressed.hasAttribute('data-progress-autostart')) return;
  if (document.querySelectorAll('.sy-modal-backdrop').length > 1) return;
  var again = document.querySelector('#add-progress [data-progress-autostart]');
  if (again) again.focus({ preventScroll: true });
}

// Another tab changed something this page reads: the choice (shown here), or
// what lets this page fire it (operator mode). A hidden tab held for being
// shown then goes on asking if it now has a choice it may fire; resume() asks
// that itself, so any key may call it.
window.addEventListener('storage', function(e) {
  var view = addProgress;
  if (!view) return;
  if (e.key === autoStartKey(view.talkId, view.pr)) repaintAddProgress(view);
  view.poller.resume();
});

SPA.submitAddTalk = function() {
  var user = ghWriteUser(), token = getAuthToken();
  if (!user || !token) return false;

  var title = document.getElementById('add-title').value.trim();
  var date = document.getElementById('add-date').value;
  var url = document.getElementById('add-url').value.trim();

  if (!title || !date) { alert('Title and date are required'); return false; }

  // A multi-video talk needs exactly one primary — or none, when it was
  // recorded as equal parts that are all independent. Anything else
  // tools/video_roles.py refuses outright, so the talk can be neither synced
  // nor built — and the editor only finds out from a red check well after
  // submitting.
  // Rebuilt here rather than trusted from the last input event, and refused
  // outright when it cannot be built — the disabled button is not the guard.
  updateAddPreview();
  var yaml = addTalkYaml;
  // i18n-plain: a native alert takes text only.
  if (yaml == null) { alert(addTalkBlockedBy.plainText()); return false; }
  if (addTalkDuplicate || addTalkIndexPending) { document.getElementById('add-url').focus(); return false; }

  var declared = (yaml.match(/^  sync: \w+$/gm) || []).map(function(l) { return l.trim().slice('sync: '.length); });
  if (!syncRolesAcceptable(declared)) {
    // i18n-plain: a native alert takes text only.
    alert(t('add.sync_needs_one_primary').plainText());
    return false;
  }

  var slug = slugify(title);
  var talkId = date + '_' + slug;
  var filename = 'talks/' + talkId + '/meta.yaml';

  // The PR merges by itself, so a link someone sent must not get there on one click.
  if (addTalkFromLink) {
    confirmAddTalkFromLink().then(function(ok) { if (ok) send(); });
  } else {
    send();
  }
  return false;

  // Branch + commit + PR in one click; new-talk.yml then picks the PR up
  // exactly as a hand-made one.
  function send() {
    var info = { title: title, date: date, location: document.getElementById('add-location').value.trim() };
    withBusyButton(document.getElementById('add-submit'), 'add-talk', function(step) {
      showAddCreating(info, 'branch');
      return submitFilesPr(API, token, {
        branch: makeBranchName('add-talk/' + talkId, user.login),
        base: BRANCH,
        files: [{ path: filename, content: yaml }],
        commitMessage: 'Add ' + title,
        prTitle: 'Add ' + title,
        prBody: addTalkPrBody(url, talkId, spaIndexUrl()),
        // Safe from the first second: the gate stays red until new-talk.yml
        // has set the talk up (the meta's new_talk_setup mark).
        autoMerge: 'SQUASH',
        onStep: function(name) { step(name); showAddCreating(info, name); }
      }).then(function(pr) {
        if (pr.autoMerge === false) console.warn('Auto-merge not enabled:', pr.autoMergeError);
        var hash = progressHash(talkId, pr.number);
        history.replaceState(null, '', hash);
        updatePullBody(API, token, pr.number, addTalkPrBody(url, talkId, spaIndexUrl(), spaIndexUrl() + hash))
          .catch(function(e) { console.warn('PR body not updated:', e && e.message); });
        showAddProgress({ talkId: talkId, pr: pr.number },
          Object.assign({ autoMergeRefused: pr.autoMerge === false }, info));
      }).catch(function(e) {
        stopAddProgress();
        document.getElementById('add-form').style.display = 'block';
        ghWriteError(e);
      });
    });
  }
};

// === Theme: auto / dark / light ===
(function() {
  // Apply what is already stored before anything renders: readPref turns an
  // unknown value into 'auto', so a stale key cannot leave data-theme pinned.
  var saved = readPref(localStorage, 'theme');
  if (saved !== 'auto') document.documentElement.setAttribute('data-theme', saved);

  // 'auto' is the ABSENCE of a choice: the attribute comes off and writePref
  // clears the key, so the page follows prefers-color-scheme again.
  SPA.setTheme = function(mode) {
    applyThemeAttr(mode);
    writePref(localStorage, 'theme', mode);
    renderPrefsMenu();
  };
})();

// === Preferences menu ===
// Rows are drawn from PREFS, the table js/preferences.js reads too, so the menu
// cannot offer a value the storage layer would reject.
// Buttons are created once and updated in place. Rebuilding them would detach
// the very button being clicked before the event bubbles to the document — the
// outside-click handler would then see no .prefs ancestor and close the menu
// on every choice — and drop keyboard focus with it.
function renderPrefsSeg(id, name, current, labelKey, onPick) {
  var host = document.getElementById(id);
  if (!host) return;
  if (!host.children.length) {
    PREFS[name].values.forEach(function(value) {
      var b = document.createElement('button');
      b.type = 'button';
      // Through the host, not the closure: the buttons outlive this call, and
      // a handler captured on the first render would go stale the moment a
      // later one passes a different one.
      b.onclick = function() { host._onPick(value); };
      host.appendChild(b);
    });
  }
  host._onPick = onPick;
  PREFS[name].values.forEach(function(value, i) {
    var b = host.children[i];
    t(labelKey + value).paint(b);
    b.setAttribute('aria-pressed', String(value === current));
  });
}

function renderPrefsMenu() {
  renderPrefsSeg('prefs-lang', 'lang', i18n.lang(), 'prefs.lang.', function(v) {
    if (v !== i18n.lang()) SPA.toggleLang();
  });
  renderPrefsSeg('prefs-theme', 'theme', readPref(localStorage, 'theme'), 'prefs.theme.', function(v) {
    SPA.setTheme(v);
  });
  // The expert switch is deliberately NOT painted here: applyExpertMode() is its
  // only painter, from the same `expertMode` variable that decides what the
  // index shows. A second painter reading storage let the switch and the flag
  // contradict each other after an out-of-band change, and the next click moved
  // expert mode the opposite way from what the switch showed.
  //
  // The typo switch has no such second painter: typoHintsOn() is its only source.
  var typo = document.getElementById('prefs-typo');
  if (typo) {
    typo.checked = typoHintsOn();
    // The browser has to be able to paint the hints at all. Saying so beats
    // offering a switch that silently does nothing.
    typo.disabled = !typoHintsSupported();
  }
}

SPA.togglePrefsMenu = function() {
  var menu = document.getElementById('prefs-menu');
  var btn = document.getElementById('prefs-btn');
  if (!menu) return;
  var open = !menu.classList.contains('open');
  menu.classList.toggle('open', open);
  if (btn) btn.setAttribute('aria-expanded', String(open));
  if (open) renderPrefsMenu();
};

function closePrefsMenu() {
  var menu = document.getElementById('prefs-menu');
  var btn = document.getElementById('prefs-btn');
  if (menu) menu.classList.remove('open');
  if (btn) btn.setAttribute('aria-expanded', 'false');
}

// === Video tutorials sheet ===
// The tutorials are listed by the help repository's catalog (help_videos.js),
// fetched on the first open after the passphrase gate. A failed fetch is not
// remembered: the next open tries again.
var helpCatalog = null;
function loadHelpCatalog(repo) {
  if (!helpCatalog) {
    helpCatalog = fetch(HelpVideos.catalogUrl(repo), { cache: 'no-cache' })
      .then(function(r) {
        if (!r.ok) throw new Error('catalog: HTTP ' + r.status);
        return r.json();
      });
    helpCatalog.catch(function() { helpCatalog = null; });
  }
  return helpCatalog;
}

// Built once per interface language: titles, notes and the subtitle choice
// all follow it.
function renderHelpBody(body) {
  var repo = HelpVideos.helpRepo(window);
  var lang = i18n.lang();
  body.dataset.lang = lang;
  body.textContent = '';
  body.appendChild(t('help.loading').paint(Object.assign(document.createElement('p'), { className: 'help-sheet__status' })));
  return loadHelpCatalog(repo).then(function(catalog) {
    if (body.dataset.lang === lang) HelpSheet.render(body, repo, catalog, lang, t('help.copyLink'));
  }, function() {
    if (body.dataset.lang !== lang) return;
    body.dataset.lang = '';
    body.textContent = '';
    body.appendChild(t('help.error').paint(Object.assign(document.createElement('p'), { className: 'help-sheet__status help-sheet__error' })));
  });
}

// Behind the same passphrase as the translation pages: a cancelled prompt
// opens nothing, and nothing is fetched before the phrase is right.
SPA.openHelp = function() {
  closePrefsMenu();
  ensureUnlocked().then(function(ok) { if (ok) showHelp(); });
};

// `file`: the video a shared link names (#/help/<file>), scrolled to and
// marked once the catalog is drawn.
function showHelp(file) {
  var sheet = document.getElementById('help-sheet');
  var body = document.getElementById('help-sheet-body');
  if (!sheet || !body) return;
  var drawn = (!helpAdmin.on && body.dataset.lang !== i18n.lang()) ? renderHelpBody(body) : Promise.resolve();
  checkHelpAdmin();
  sheet.hidden = false;
  // The page behind must not scroll under a finger that reached the sheet's end.
  document.documentElement.classList.add('help-sheet-open');
  document.getElementById('help-sheet-close').focus();
  if (file) drawn.then(function() { showLinkedHelpVideo(file); });
};

function showLinkedHelpVideo(file) {
  loadHelpCatalog(HelpVideos.helpRepo(window)).then(function(catalog) {
    var video = HelpVideos.findLinked(HelpVideos.orderedSections(catalog), file);
    var card = video && document.querySelector('#help-sheet .help-video[data-file="' + video.file + '"]');
    if (!card) { showToast(t('help.linkMissing'), 4000); return; }
    document.querySelectorAll('#help-sheet .help-video--linked').forEach(function(el) { el.classList.remove('help-video--linked'); });
    card.classList.add('help-video--linked');
    // The sheet's head is sticky: stop below it, not under it.
    var head = document.querySelector('#help-sheet .help-sheet__head');
    card.style.scrollMarginTop = ((head ? head.offsetHeight : 0) + 16) + 'px';
    card.scrollIntoView({ block: 'start' });
  }, function() {});
}

// A pasted link opens the index with the sheet on that video. The hash is
// dropped at once, so closing the sheet leaves a clean index and a reload
// does not reopen it; the gate asks first, as for any other deep link.
function openHelpLink(file) {
  history.replaceState(null, '', location.pathname + location.search);
  showIndex();
  ensureUnlocked().then(function(ok) { if (ok) showHelp(file); });
}

document.getElementById('help-sheet-body').addEventListener('click', function(e) {
  var btn = e.target && e.target.closest && e.target.closest('[data-help-link]');
  if (!btn) return;
  // The filter goes in even when it is this reader's saved default (which
  // the address leaves out): the one who opens the link may have another.
  var searchEl = document.getElementById('search-input');
  var search = buildIndexSearch(location.search, {
    query: searchEl ? (searchEl.value || '') : '',
    filter: activeFilter,
    defaultFilter: '',
  });
  var url = HelpVideos.shareUrl(location.origin, location.pathname, '?' + search, btn.getAttribute('data-help-link'), HelpVideos.helpRepo(window));
  var copied = navigator.clipboard && navigator.clipboard.writeText
    ? navigator.clipboard.writeText(url) : Promise.reject(new Error('no clipboard'));
  copied.then(function() { showToast(t('help.linkCopied')); }, function() { showToast(t('error.clipboard'), 4000); });
});

// ----- Help admin -----
// Edit mode of the sheet, offered to whoever can push to the help repository:
// GitHub decides, and a user without the right could not write anyway. The
// catalog being edited is read from the API (main as it is now), not from
// Pages, which trails a deploy behind.
var helpAdmin = { on: false, catalog: null, sha: null, released: [], dirty: false, saving: false, status: null, upload: null };

function helpApi() { return 'https://api.github.com/repos/' + HelpVideos.helpRepo(window); }

function checkHelpAdmin() {
  var btn = document.getElementById('help-sheet-edit');
  var token = getAuthToken();
  if (!btn) return;
  if (!token) { btn.hidden = true; return; }
  getRepoPermissions(helpApi(), token).then(function(p) { btn.hidden = !p.push; }, function() { btn.hidden = true; });
}

// Only the status line: a redraw of the form would take the caret and empty
// the add-video fields while someone is filling them in.
function helpAdminRenderStatus() {
  var line = document.querySelector('.help-admin__status');
  if (line) line.replaceWith(HelpAdminView.statusLine(helpAdmin, t));
}

// Names still held by recordings in the release, which a new upload must not
// take (a URL never changes content). Unknown names cost nothing but a -v2.
function helpLoadReleased() {
  return ghJson(helpApi() + '/releases/tags/media', getAuthToken(), { cache: 'no-store' }).then(function(r) {
    helpAdmin.released = (r.assets || []).map(function(a) { return a.name.replace(/\.bin$/, ''); });
  }, function() {});
}

function helpAdminRender() {
  var body = document.getElementById('help-sheet-body');
  body.dataset.lang = '';
  HelpAdminView.render(body, helpAdmin, helpAdminActions);
}

// The save bar follows typing without a redraw, which would take the caret.
function helpAdminMarkDirty() {
  helpAdmin.dirty = true;
  helpAdmin.status = null;
  document.querySelectorAll('.help-admin__save, .help-admin__discard').forEach(function(b) { b.disabled = false; });
  document.querySelectorAll('.help-admin__send').forEach(function(b) {
    b.disabled = true;
    t('help.admin.saveFirst').paintAttr(b, 'title');
  });
}

function helpAdminLoad(status) {
  helpLoadReleased();
  return HelpAdmin.loadCatalog(helpApi(), getAuthToken()).then(function(r) {
    helpAdmin.catalog = r.catalog;
    helpAdmin.sha = r.sha;
    helpAdmin.dirty = false;
    helpAdmin.status = status || null;
    if (helpAdmin.on) helpAdminRender();
  });
}

function helpAdminEdit(change) {
  try {
    helpAdmin.catalog = change(helpAdmin.catalog);
  } catch (e) {
    helpAdmin.status = { kind: 'error', text: e.message };
    helpAdminRender();
    return;
  }
  helpAdmin.dirty = true;
  helpAdmin.status = null;
  helpAdminRender();
}

function helpSectionOf(file) {
  return helpAdmin.catalog.sections.find(function(s) { return s.videos.some(function(v) { return v.file === file; }); });
}

var HELP_POLL_MS = 10000;
var HELP_POLL_GIVE_UP = 6;

function helpAdminFollowIngest(sent, failures) {
  var u = helpAdmin.upload;
  if (!u || u.branch !== sent.branch) return;
  HelpAdmin.ingestStatus(helpApi(), getAuthToken(), sent.branch, sent.sha).then(function(r) {
    u.url = r.url;
    if (r.state === 'done') {
      u.state = 'done';
      return helpAdminTakePublished(u.file);
    }
    u.state = r.state === 'failed' ? 'failed' : 'processing';
    helpAdminRenderStatus();
    if (u.state !== 'failed') setTimeout(function() { helpAdminFollowIngest(sent, 0); }, HELP_POLL_MS);
  }, function(e) {
    if ((failures || 0) + 1 >= HELP_POLL_GIVE_UP) {
      helpAdmin.status = { kind: 'error', text: t('fmt.pair', { a: t('help.admin.lostTrack'), b: e.message }) };
      return helpAdminRenderStatus();
    }
    setTimeout(function() { helpAdminFollowIngest(sent, (failures || 0) + 1); }, 2 * HELP_POLL_MS);
  });
}

// The published video joins the catalog being edited without dropping what
// was typed meanwhile.
function helpAdminTakePublished(file) {
  if (!helpAdmin.dirty) return helpAdminLoad();
  return HelpAdmin.loadCatalog(helpApi(), getAuthToken()).then(function(r) {
    helpAdmin.catalog = HelpAdmin.rebaseOnIngest(helpAdmin.catalog, r.catalog, file);
    helpAdmin.sha = r.sha;
    helpAdminRenderStatus();
  }, function() { helpAdminRenderStatus(); });
}

// Closing the tab mid-upload loses it; the browser asks first.
function helpUploadGuard(e) { e.preventDefault(); e.returnValue = ''; }

var helpAdminActions = {
  t: function(key, args) { return t(key, args); },
  edit: function(path, value) {
    helpAdmin.catalog = HelpAdmin.setText(helpAdmin.catalog, path, value);
    helpAdminMarkDirty();
  },
  move: function(file, delta) { helpAdminEdit(function(c) { return HelpAdmin.moveVideo(c, file, delta); }); },
  moveTo: function(file, id) { helpAdminEdit(function(c) { return HelpAdmin.moveToSection(c, file, id); }); },
  remove: function(file) { helpAdminEdit(function(c) { return HelpAdmin.removeVideo(c, file); }); },
  removeSection: function(id) { helpAdminEdit(function(c) { return HelpAdmin.removeSection(c, id); }); },
  addSection: function(spec) {
    helpAdminEdit(function(c) {
      var base = HelpAdmin.slugify(spec.title.en || spec.title.uk);
      var id = base, n = 2;
      while (c.sections.some(function(s) { return s.id === id; })) id = base + '-' + (n++);
      return HelpAdmin.addSection(c, { id: id, title: spec.title, order: spec.order });
    });
  },
  save: function() {
    helpAdmin.saving = true;
    helpAdminRender();
    HelpAdmin.saveCatalog(helpApi(), getAuthToken(), helpAdmin.catalog, helpAdmin.sha, 'Edit the tutorials from the portal')
      .then(function(sha) {
        helpAdmin.sha = sha;
        helpAdmin.dirty = false;
        helpAdmin.status = { kind: 'ok', text: t('help.admin.saved') };
        helpCatalog = null;
      }, function(e) {
        if (e.code === 'stale') return helpAdminLoad({ kind: 'error', text: t('help.admin.stale') });
        if (e.code === 'invalid') {
          helpAdmin.status = { kind: 'error', text: t('fmt.pair', { a: t('help.admin.invalid'), b: e.message }) };
          return;
        }
        helpAdmin.status = { kind: 'error', text: t('fmt.pair', { a: t('help.admin.saveFailed'), b: e.message }) };
      })
      .then(function() { helpAdmin.saving = false; helpAdminRender(); });
  },
  discard: function() { helpAdminLoad(); },
  upload: function(form) {
    var cat = helpAdmin.catalog;
    var entry;
    if (form.video) {
      entry = { section: helpSectionOf(form.video.file).id, file: HelpAdmin.nextFile(cat, null, form.video.file, helpAdmin.released), replaces: form.video.file };
    } else {
      var f = form.fields;
      var section = cat.sections.find(function(s) { return s.id === f.section; });
      if (!f.title.uk.trim() && !(section && section.order === 'chronological')) {
        helpAdmin.status = { kind: 'error', text: t('help.admin.needTitle') };
        return helpAdminRenderStatus();
      }
      if (section && section.order === 'chronological' && !f.date) {
        helpAdmin.status = { kind: 'error', text: t('help.admin.needDate') };
        return helpAdminRenderStatus();
      }
      var base = HelpAdmin.slugify(f.title.en || f.title.uk || ('update ' + f.date));
      entry = { section: f.section, file: HelpAdmin.nextFile(cat, base, null, helpAdmin.released), replaces: null,
        title: f.title, description: f.description, date: f.date || null, notes: { uk: [], en: [] } };
    }
    var file = form.file;
    if (file.size > HelpAdmin.MAX_UPLOAD_BYTES) {
      helpAdmin.status = { kind: 'error', text: t('help.admin.tooLarge') };
      return helpAdminRenderStatus();
    }
    helpAdmin.upload = { file: entry.file, branch: 'inbox/' + entry.file, state: 'sending', done: 0, total: file.size, url: null };
    helpAdmin.status = null;
    helpAdminRender();
    window.addEventListener('beforeunload', helpUploadGuard);
    HelpAdmin.uploadVideo(helpApi(), getAuthToken(), file, entry, function(done, total) {
      helpAdmin.upload.done = done;
      var bar = document.querySelector('.help-admin__progress');
      if (bar) bar.value = done;
      var label = document.querySelector('.help-admin__status span');
      if (label) {
        t('help.admin.uploadLine', { file: entry.file,
          text: t('help.admin.uploading', { p: Math.floor(100 * done / total) }) }).paint(label);
      }
    }).then(function(sent) {
      helpAdmin.upload.state = 'processing';
      helpAdminRenderStatus();
      helpAdminFollowIngest(sent, 0);
    }, function(e) {
      helpAdmin.upload.state = 'failed';
      helpAdmin.status = { kind: 'error', text: e.message };
      helpAdminRender();
    }).then(function() { window.removeEventListener('beforeunload', helpUploadGuard); });
  },
};

function setHelpEditLabel(btn, on) {
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  t(on ? 'help.admin.done' : 'help.admin.edit').paint(btn);
}

SPA.toggleHelpAdmin = function() {
  var btn = document.getElementById('help-sheet-edit');
  var body = document.getElementById('help-sheet-body');
  if (helpAdmin.on) {
    if (helpAdmin.dirty) {
      helpAdmin.status = { kind: 'error', text: t('help.admin.saveFirst') };
      return helpAdminRender();
    }
    helpAdmin.on = false;
    setHelpEditLabel(btn, false);
    // What was just saved, not what Pages still serves for another minute.
    var repo = HelpVideos.helpRepo(window);
    body.dataset.lang = i18n.lang();
    HelpSheet.render(body, repo, helpAdmin.catalog, i18n.lang(), t('help.copyLink'));
    return;
  }
  helpAdmin.on = true;
  setHelpEditLabel(btn, true);
  body.querySelectorAll('video').forEach(function(v) { v.pause(); });
  // In a child node, not on the body: the form drawn next must not inherit
  // the message's key.
  body.textContent = '';
  body.appendChild(t('help.loading').paint(document.createElement('span')));
  helpAdminLoad().catch(function(e) {
    helpAdmin.on = false;
    setHelpEditLabel(btn, false);
    body.textContent = '';
    body.appendChild(t('fmt.pair', { a: t('help.admin.loadFailed'), b: e.message }).paint(document.createElement('span')));
  });
};

// ----- Folded player -----
// A click beside the sheet folds it into a small player of the video last
// started (help_mini.js), so the steps it shows can be repeated in the app
// while it plays. With nothing started there is nothing to keep: it closes.
var helpMini = { remembered: null };

function helpActiveCard() { return document.querySelector('#help-sheet .help-video.is-active'); }

// play does not bubble; the capture phase still sees it.
document.addEventListener('play', function(e) {
  var card = e.target && e.target.closest && e.target.closest('#help-sheet .help-video');
  if (!card) return;
  document.querySelectorAll('#help-sheet .is-active').forEach(function(el) { el.classList.remove('is-active'); });
  card.classList.add('is-active');
  card.closest('.help-section').classList.add('is-active');
}, true);

function helpFolded() { return document.getElementById('help-sheet').classList.contains('help-sheet--mini'); }

function placeHelpMini(rect) {
  var panel = document.querySelector('#help-sheet .help-sheet__panel');
  helpMini.remembered = { left: rect.left, top: rect.top, width: rect.width };
  panel.style.left = rect.left + 'px';
  panel.style.top = rect.top + 'px';
  panel.style.width = rect.width + 'px';
}

SPA.bookmarkletOnPage = function(hintKey) {
  showToast(t(hintKey), 6000);
};

SPA.helpBesideSheet = function() {
  var card = helpActiveCard();
  if (!card || helpAdmin.on) return SPA.closeHelp();
  var sheet = document.getElementById('help-sheet');
  sheet.classList.add('help-sheet--mini');
  sheet.setAttribute('aria-modal', 'false');
  document.documentElement.classList.remove('help-sheet-open');
  document.getElementById('help-mini-title').textContent = card.querySelector('.help-video__title').textContent;
  placeHelpMini(HelpMini.miniRect(helpMini.remembered, window.innerWidth, window.innerHeight));
};

SPA.unfoldHelp = function() {
  var sheet = document.getElementById('help-sheet');
  if (!helpFolded()) return;
  sheet.classList.remove('help-sheet--mini');
  sheet.setAttribute('aria-modal', 'true');
  document.querySelector('#help-sheet .help-sheet__panel').removeAttribute('style');
  document.documentElement.classList.add('help-sheet-open');
  var card = helpActiveCard();
  if (card) card.scrollIntoView({ block: 'center' });
};

// The bar moves the player; a tap on it (no real movement) unfolds it. Every
// edge and the corner grip resize it.
function followHelpPointer(e, onMove, onEnd) {
  e.preventDefault();
  var x0 = e.clientX, y0 = e.clientY;
  var target = e.currentTarget;
  if (target.setPointerCapture) target.setPointerCapture(e.pointerId);
  function move(ev) { onMove(ev.clientX - x0, ev.clientY - y0); }
  function up(ev) {
    target.removeEventListener('pointermove', move);
    target.removeEventListener('pointerup', up);
    target.removeEventListener('pointercancel', up);
    onEnd(ev.clientX - x0, ev.clientY - y0);
  }
  target.addEventListener('pointermove', move);
  target.addEventListener('pointerup', up);
  target.addEventListener('pointercancel', up);
}

document.getElementById('help-mini-title').addEventListener('pointerdown', function(e) {
  var start = Object.assign({}, helpMini.remembered);
  followHelpPointer(e, function(dx, dy) {
    placeHelpMini(HelpMini.miniRect({ left: start.left + dx, top: start.top + dy, width: start.width },
      window.innerWidth, window.innerHeight));
  }, function(dx, dy) {
    if (HelpMini.isTap(dx, dy)) SPA.unfoldHelp();
  });
});
document.getElementById('help-mini-title').addEventListener('keydown', function(e) {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); SPA.unfoldHelp(); }
});
document.querySelectorAll('#help-sheet [data-edge]').forEach(function(handle) {
  handle.addEventListener('pointerdown', function(e) {
    var panel = document.querySelector('#help-sheet .help-sheet__panel');
    var start = { left: panel.offsetLeft, top: panel.offsetTop, width: panel.offsetWidth, height: panel.offsetHeight };
    var edge = handle.getAttribute('data-edge');
    followHelpPointer(e, function(dx, dy) {
      placeHelpMini(HelpMini.resizeFromEdge(start, edge, dx, dy, window.innerWidth, window.innerHeight));
    }, function() {});
  });
});
window.addEventListener('resize', function() {
  if (helpFolded()) placeHelpMini(HelpMini.miniRect(helpMini.remembered, window.innerWidth, window.innerHeight));
});

SPA.closeHelp = function() {
  var sheet = document.getElementById('help-sheet');
  if (!sheet || sheet.hidden) return;
  if (helpFolded()) {
    sheet.classList.remove('help-sheet--mini');
    sheet.setAttribute('aria-modal', 'true');
    document.querySelector('#help-sheet .help-sheet__panel').removeAttribute('style');
  }
  // A hidden <video> keeps playing; nothing on screen would say so.
  sheet.querySelectorAll('video').forEach(function(v) { v.pause(); });
  sheet.hidden = true;
  document.documentElement.classList.remove('help-sheet-open');
  var btn = document.getElementById('prefs-btn');
  if (btn) btn.focus();
};

document.addEventListener('keydown', function(e) {
  if (e.key !== 'Escape') return;
  var sheet = document.getElementById('help-sheet');
  if (sheet && !sheet.hidden) SPA.closeHelp();
});

// A menu that only closes by clicking its own trigger is a trap on touch, where
// there is no Escape key — so a tap anywhere outside dismisses it too.
document.addEventListener('click', function(e) {
  var el = e.target;
  if (!el || typeof el.closest !== 'function' || !el.closest('.prefs')) closePrefsMenu();
});
document.addEventListener('keydown', function(e) {
  if (e.key !== 'Escape') return;
  var menu = document.getElementById('prefs-menu');
  if (!menu || !menu.classList.contains('open')) return;
  // Focus comes back only if it was in the menu being closed. The menu closes
  // on an outside click but not on focus leaving it, so it can still be open
  // while the user is working elsewhere — and then Escape belongs to what they
  // are doing (leaving fullscreen, cancelling a dialog), not to dragging the
  // caret across the page to the gear.
  var wasInside = menu.contains(document.activeElement);
  closePrefsMenu();
  var btn = document.getElementById('prefs-btn');
  if (wasInside && btn) btn.focus();
});

// === Language toggle: uk ↔ en ===
// Every message on the page carries its key (js/i18n_msg.js), so the switch
// redraws text in place and re-runs no view.
SPA.toggleLang = function() {
  i18n.setLang(i18n.lang() === 'uk' ? 'en' : 'uk');
  writePref(localStorage, 'lang', i18n.lang());
  translatePage();
  // The pressed option is state, not text: the repaint above does not move it.
  renderPrefsMenu();
};

// Initial i18n setup. The menu is drawn here too — the panel is hidden until
// opened, but the switch's checked state and the pressed option must be right
// the first time it is.
(function() {
  translatePage();
  renderPrefsMenu();
})();

// === Footer ===
function updateFooter() {
  var el = document.getElementById('footer-version');
  if (!el) return;
  el.textContent = '';
  if (!APP_DEPLOY_COMMIT) { el.textContent = 'dev'; return; }
  if (APP_DEPLOY_DATE) el.appendChild(document.createTextNode(APP_DEPLOY_DATE + ' · '));
  var a = document.createElement('a');
  a.href = 'https://github.com/' + REPO + '/commit/' + APP_DEPLOY_COMMIT;
  a.target = '_blank';
  a.rel = 'noopener';
  a.title = APP_DEPLOY_COMMIT;
  a.textContent = APP_DEPLOY_COMMIT.slice(0, 7);
  el.appendChild(a);
}
updateFooter();

// === Expert mode (persisted in localStorage) ===
SPA.toggleExpert = function() {
  expertMode = !expertMode;
  writePref(localStorage, 'expert', expertMode);
  activeFilter = loadSavedFilter(expertMode);
  applyExpertMode();
  if (manifest) { renderStats(); renderIndex(document.getElementById('index-content')); confirmShownSourceCheck(); }
};

// === Speech map (js/speech_map.js), an experimental feature ===
// The recording a map is of, or '' for none. A viewer's page has no talk, and the
// review on its findings no video of its own. Where the subtitles could not be
// had, a strip left waiting for them would read as a recording nobody speaks in.
function mapped(talk, videoSlug, subtitles) {
  var isDrawable = talk && subtitles !== LOST_SUBTITLES && talk._whisperSlugs.indexOf(videoSlug) !== -1;
  return isDrawable ? talk.id + '/' + videoSlug : '';
}

// Where the transcript's paragraphs are in a recording, by its subtitles.
function readParagraphTimings(talk, lang, cues) {
  if (talk.transcripts.indexOf(lang) === -1) return Promise.resolve([]);
  return readTalkFile(talk, 'transcript_' + lang + '.txt', talk._transcriptSha[lang]).then(function(text) {
    return matchParagraphsToSrt(parseTranscript(text).paragraphs, cues);
  });
}

var previewMap = SpeechMap.create({
  host: document.getElementById('preview-speech-map'),
  window: window,
  t: t,
  recording: function() {
    var s = previewState;
    // The player outlives its screen, for a return to the same video.
    var isOnScreen = document.getElementById('view-preview').classList.contains('active');
    return experimentsOn() && isOnScreen && s.player ? mapped(s.talk, s.videoSlug, s.subtitles) : '';
  },
  heard: function() { return readWhisper(previewState.talk, previewState.videoSlug); },
  cues: function() {
    var s = previewState;
    // An empty list is an answer only of a video that has no subtitles.
    return s.subtitles.length || !s.talk._srtLangs[s.videoSlug] ? s.subtitles : null;
  },
  cueText: previewCueText,
  paragraphs: function(cues) { return readParagraphTimings(previewState.talk, previewState.srtLang, cues); },
  now: function() { return previewState.currentTime; },
  length: function() { return previewState._duration; },
  seek: SPA.seekTo,
});

// The subtitles of the video in the review's player, or null until they are here.
function reviewCues() { return reviewState.mode === 'srt' ? reviewState.ukBlocks : reviewState.videoCues; }

var reviewMap = SpeechMap.create({
  host: document.getElementById('review-speech-map'),
  window: window,
  t: t,
  recording: function() {
    return experimentsOn() && SyncPlayer.isOpen() ? mapped(reviewState.talk, reviewState.videoSlug, reviewCues()) : '';
  },
  heard: function() { return readWhisper(reviewState.talk, reviewState.videoSlug); },
  cues: reviewCues,
  cueText: function(i) {
    var row = reviewState.mode === 'srt' ? reviewState.rowToBlock.indexOf(i) : -1;
    return row !== -1 && reviewState.edits[row] !== undefined ? reviewState.edits[row] : reviewCues()[i].text;
  },
  paragraphs: function(cues) {
    return reviewState.mode === 'srt'
      ? readParagraphTimings(reviewState.talk, reviewState.srtRightLang, cues)
      : Promise.resolve(reviewState.paragraphTimings);
  },
  now: function() { return SyncPlayer.currentTimeMs() / 1000; },
  length: function() { return SyncPlayer.lengthMs() / 1000; },
  seek: function(sec) { SyncPlayer.seek(Math.round(sec * 1000)); },
});
// js/sync_player.js calls this too, whenever its player has something new to tell.
function refreshReviewMap() { reviewMap.refresh(); }

SPA.toggleExperiments = function() {
  experiments = !experiments;
  writePref(localStorage, 'experiments', experiments);
  applyExpertMode();
};

function applyExpertMode() {
  document.querySelectorAll('.expert-only').forEach(function(el) {
    el.style.display = expertOn() ? '' : 'none';
  });
  // The switch can be driven from elsewhere (SPA.toggleExpert, a page load with
  // the key already set), so it is painted here rather than assumed to match.
  // Under operator mode the switch is inactive and shows what is in effect:
  // operator mode includes expert mode. The stored choice comes back with it off.
  var box = document.getElementById('prefs-expert');
  if (box) { box.checked = expertOn(); box.disabled = operatorModeOn(); }
  var flag = document.getElementById('expert-flag');
  if (flag) flag.hidden = !expertMode || operatorModeOn();
  document.getElementById('prefs-experiments-row').hidden = !expertOn();
  document.getElementById('prefs-experiments').checked = experiments;
  previewMap.refresh();
  refreshReviewMap();
}
applyExpertMode();

startTypoHints();

// Reflect an offline-at-load state in the freshness bar immediately, before any
// manifest fetch resolves.
updateStaleIndicator();

// Service Worker registration. Skipped on localhost by default (so dev edits are
// never served from a stale SW cache), but ?sw=1 opts in locally to exercise the
// real offline / cache-first flow that only the SW provides. Browser auto-detects
// sw.js changes by comparing byte-for-byte.
(function() {
  if (!('serviceWorker' in navigator)) return;
  var isLocal = location.hostname === '127.0.0.1' || location.hostname === 'localhost';
  var swOptIn = /[?&]sw=1(&|$)/.test(location.search);
  if (!isLocal || swOptIn) {
    navigator.serviceWorker.register('sw.js').catch(function() {});
  }
})();
