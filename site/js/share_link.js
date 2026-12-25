// A share link: one video of a talk, its subtitles in one language from one
// branch, at a size and optionally a moment — opened by anyone who has the
// link, fullscreen and nothing else (js/app.js showShare).
//
// The link is the static page tools/share_pages.py writes for the video,
// s/<token>/, because a messenger's crawler reads Open Graph tags from the
// page a URL names and never runs the app. The page shows the app's
// #/s/<token> route inside itself, with the choices it was given, so the
// address in the browser stays the one with the card.
//
// The token is the first TOKEN_LEN hex digits of SHA-256("<talk>/<video>"),
// computed the same way by the Python twin (tests/fixtures/
// share_token_vectors.json). A hash, not an encoding: the link stays short,
// and the app finds the video by hashing the ones the branch's tree lists.
//
// Choices travel as short query keys, a default never written: b (branch,
// masked), l (language), z (subtitle scale), t (start, whole seconds), u
// (subtitles under the video), c (theme: d dark, l light — the sender's
// portal choice; auto follows the viewer's device). Masking the branch is obfuscation, not
// secrecy — this file ships in the public app.
(function (root) {
  'use strict';

  var TOKEN_LEN = 10;
  var TOKEN_RE = /^[0-9a-f]{10}$/;
  var SHARE_HASH_RE = /^#\/s\/([^/?#]*)(?:\?(.*))?$/;
  var LANG_RE = /^[a-z]{2}$/;
  // What git allows in a branch name, less what no branch of this repo uses.
  var BRANCH_RE = /^[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/;
  // GitHub resolves a commit sha (also abbreviated) or a ref outside
  // refs/heads in the same URL position as a branch, and through this
  // repository's own URLs it reaches commits of any fork in its network.
  var NOT_A_BRANCH_HEAD_RE = /^(?:[0-9a-fA-F]{4,}|refs|pull)$/;
  var KEY = 'sahaja-yoga-subtitles';
  var DEFAULTS = { branch: 'main', lang: 'uk', scale: 1, time: null, layout: 'overlay', theme: 'auto' };
  var THEME_CODES = { dark: 'd', light: 'l' };
  // Both fullscreen layouts' own limits lie inside this; past it a value was
  // not written by shareUrl.
  var SCALE_MIN = 0.25;
  var SCALE_MAX = 4;

  function utf8(text) {
    return new TextEncoder().encode(text);
  }

  function shareToken(talkId, videoSlug, subtle) {
    return subtle.digest('SHA-256', utf8(talkId + '/' + videoSlug)).then(function (buf) {
      var bytes = new Uint8Array(buf);
      var hex = '';
      for (var i = 0; i < bytes.length; i++) hex += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16);
      return hex.slice(0, TOKEN_LEN);
    });
  }

  function xorReverse(bytes) {
    var out = [];
    for (var i = 0; i < bytes.length; i++) out.push(bytes[i] ^ (KEY.charCodeAt(i % KEY.length) & 0xff));
    return out;
  }

  function toB64url(bytes) {
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function fromB64url(text) {
    var b64 = text.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    var bin = atob(b64);
    var bytes = [];
    for (var i = 0; i < bin.length; i++) bytes.push(bin.charCodeAt(i));
    return bytes;
  }

  function encodeBranch(name) {
    return toB64url(xorReverse(Array.prototype.slice.call(utf8(String(name)))).reverse());
  }

  // A segment starting with a dot (git refuses one in a branch name) would be
  // resolved by the browser as . or .. and walk the URL out of the repository.
  function isOrdinaryBranch(name) {
    if (typeof name !== 'string' || !BRANCH_RE.test(name)) return false;
    var segments = name.split('/');
    if (NOT_A_BRANCH_HEAD_RE.test(segments[0])) return false;
    return segments.every(function (s) { return s.charAt(0) !== '.'; });
  }

  function safeBranch(name) {
    return isOrdinaryBranch(name) ? name : DEFAULTS.branch;
  }

  function branchPath(name) {
    return String(name).split('/').map(encodeURIComponent).join('/');
  }

  function decodeBranch(text) {
    if (!text || !/^[A-Za-z0-9_-]+$/.test(text)) return null;
    var name;
    try {
      name = new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(xorReverse(fromB64url(text).reverse())));
    } catch (e) {
      return null;
    }
    return isOrdinaryBranch(name) ? name : null;
  }

  function shareQuery(opts) {
    var o = opts || {};
    var q = [];
    if (o.branch && o.branch !== DEFAULTS.branch) q.push('b=' + encodeBranch(o.branch));
    if (o.lang && o.lang !== DEFAULTS.lang) q.push('l=' + encodeURIComponent(o.lang));
    if (typeof o.scale === 'number' && isFinite(o.scale)) {
      var z = Math.round(o.scale * 100) / 100;
      if (z !== DEFAULTS.scale) q.push('z=' + z);
    }
    if (typeof o.time === 'number' && isFinite(o.time) && Math.floor(o.time) > 0) q.push('t=' + Math.floor(o.time));
    if (o.layout === 'below') q.push('u=1');
    if (THEME_CODES[o.theme]) q.push('c=' + THEME_CODES[o.theme]);
    return q.join('&');
  }

  // pageBase: the app's own URL up to and including its trailing slash.
  // repo: set only off GitHub Pages, where the app cannot tell its repository
  // from the host; the static page hands it on.
  function shareUrl(pageBase, token, opts, repo) {
    var query = shareQuery(opts);
    if (repo) query = 'repo=' + encodeURIComponent(repo) + (query ? '&' + query : '');
    return pageBase + 's/' + token + '/' + (query ? '?' + query : '');
  }

  function isShareHash(hash) {
    return SHARE_HASH_RE.test(hash || '');
  }

  function parseShareHash(hash) {
    var m = SHARE_HASH_RE.exec(hash || '');
    if (!m || !TOKEN_RE.test(m[1])) return null;
    var p = new URLSearchParams(m[2] || '');
    var out = {
      token: m[1],
      branch: DEFAULTS.branch,
      lang: DEFAULTS.lang,
      scale: DEFAULTS.scale,
      time: DEFAULTS.time,
      layout: DEFAULTS.layout,
      theme: DEFAULTS.theme,
    };
    var branch = decodeBranch(p.get('b'));
    if (branch) out.branch = branch;
    if (LANG_RE.test(p.get('l') || '')) out.lang = p.get('l');
    var z = parseFloat(p.get('z'));
    if (isFinite(z) && z >= SCALE_MIN && z <= SCALE_MAX) out.scale = z;
    var t = /^\d+$/.test(p.get('t') || '') ? parseInt(p.get('t'), 10) : NaN;
    if (isFinite(t) && t > 0) out.time = t;
    if (p.get('u') === '1') out.layout = 'below';
    Object.keys(THEME_CODES).forEach(function (name) {
      if (p.get('c') === THEME_CODES[name]) out.theme = name;
    });
    return out;
  }

  // The ref whose files the link shows: the edits' sync branch once they are
  // on it, else the branch on screen. null while the screen shows edits that
  // no branch has yet — the link would show the text from before them.
  // sync: the edit-sync engine's {branch, status} for the language on screen,
  // or null where this session cannot sync (signed out, no write access).
  function shareRef(s) {
    var sync = s.sync;
    if (!sync) return s.branch;
    if (sync.branch && (sync.status === 'synced' || sync.status === 'ready')) return sync.branch;
    return s.pendingEdits ? null : s.branch;
  }

  var FINAL_SRT_RE = /^talks\/([^/]+)\/([^/]+)\/final\/[a-z]{2}\.srt$/;

  function shareCandidates(tree) {
    var seen = {};
    var out = [];
    (tree || []).forEach(function (entry) {
      var m = FINAL_SRT_RE.exec(entry.path || '');
      if (!m || seen[m[1] + '/' + m[2]]) return;
      seen[m[1] + '/' + m[2]] = true;
      out.push({ talkId: m[1], videoSlug: m[2] });
    });
    return out;
  }

  function findShareTarget(tree, token, subtle) {
    var list = shareCandidates(tree);
    return Promise.all(list.map(function (c) { return shareToken(c.talkId, c.videoSlug, subtle); }))
      .then(function (tokens) {
        var i = tokens.indexOf(token);
        return i === -1 ? null : list[i];
      });
  }

  // Where the deploy leaves a copy of what the link shows (tools/share_pages.py),
  // relative to the app, or null for a link it has none for: it knows main alone.
  function shareCopyPath(link) {
    return link.branch === DEFAULTS.branch ? 'shared/' + link.token + '.' + link.lang + '.json' : null;
  }

  function treeUrl(api, ref) {
    return api + '/git/trees/' + branchPath(ref) + '?recursive=1';
  }

  // The shared branch's tree, or main's once that branch is gone: a branch is
  // shared to show work not merged yet, and after the merge (which deletes
  // it) the same work is on main. GitHub answers a missing ref with 404 or,
  // for some names, 422. Any other refusal is not a missing branch and is
  // passed on — a rate limit must not quietly show main's text instead.
  // A sign-in GitHub no longer accepts (401) is dropped and the read made
  // again without it — the tree is public — with droppedAuth set so the page
  // can sign the viewer out.
  // opts: {fetch, api, branch, headers}
  function loadShareTree(opts) {
    var headers = opts.headers || {};
    var droppedAuth = false;
    function read(ref) {
      return opts.fetch(treeUrl(opts.api, ref), { headers: headers }).then(function (r) {
        if (r.status === 401 && headers.Authorization) {
          headers = Object.assign({}, headers);
          delete headers.Authorization;
          droppedAuth = true;
          return read(ref);
        }
        if (r.ok) {
          return r.json().then(function (data) {
            return {
              ref: ref, commitSha: data.sha || '', tree: data.tree || [],
              fellBack: ref !== opts.branch, droppedAuth: droppedAuth,
            };
          });
        }
        var err = new Error('tree ' + ref + ': HTTP ' + r.status);
        err.status = r.status;
        err.response = r;
        throw err;
      });
    }
    return read(opts.branch).catch(function (err) {
      var missing = err && (err.status === 404 || err.status === 422);
      if (!missing || opts.branch === DEFAULTS.branch) throw err;
      return read(DEFAULTS.branch);
    });
  }

  // The three linked nodes of "share": not an arrow out of a box, which next
  // to the download button would read as its opposite.
  function shareIconSvg() {
    return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none"'
      + ' stroke="currentColor" stroke-width="1.7" stroke-linecap="round"'
      + ' stroke-linejoin="round" aria-hidden="true" focusable="false">'
      + '<circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/>'
      + '<line x1="8.2" y1="10.8" x2="15.8" y2="6.7"/><line x1="8.2" y1="13.2" x2="15.8" y2="17.3"/>'
      + '</svg>';
  }

  // Safari's own buttons, as they look on the phone, so the tip's sentences
  // point at what is there to be found: the menu left of the address, its
  // "Hide Toolbar" item and the Share box with an arrow out of it (not the
  // app's linked nodes above).
  var TIP_GLYPHS = {
    menu: '<line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="20" y2="12"/>'
      + '<line x1="4" y1="17" x2="14" y2="17"/>',
    hide: '<polyline points="9 4 4 4 4 9"/><polyline points="15 20 20 20 20 15"/>'
      + '<line x1="4" y1="4" x2="10" y2="10"/><line x1="20" y1="20" x2="14" y2="14"/>',
    share: '<path d="M8.5 9.5H6.5a1.5 1.5 0 0 0-1.5 1.5v8.5a1.5 1.5 0 0 0 1.5 1.5h11a1.5 1.5 0 0 0'
      + ' 1.5-1.5V11a1.5 1.5 0 0 0-1.5-1.5h-2"/><polyline points="8.5 6 12 2.5 15.5 6"/>'
      + '<line x1="12" y1="2.5" x2="12" y2="14.5"/>',
  };

  function tipGlyphSvg(name) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"'
      + ' stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'
      + TIP_GLYPHS[name] + '</svg>';
  }

  // Each glyph carries the word after it: painted as one unbreakable run, so
  // a glyph is never left at the end of a line pointing at nothing (a no-break
  // space does not hold it there: a line may break after an inline box).
  function glyphParts(text) {
    var parts = [];
    var re = /\{(\w+)\}/g;
    var last = 0;
    var m;
    function pushText(s) {
      if (!s) return;
      var prev = parts[parts.length - 1];
      if (prev && 'text' in prev) prev.text += s;
      else parts.push({ text: s });
    }
    while ((m = re.exec(text)) !== null) {
      if (!Object.prototype.hasOwnProperty.call(TIP_GLYPHS, m[1])) continue;
      pushText(text.slice(last, m.index));
      var word = /^ ?[^\s{]*/.exec(text.slice(re.lastIndex))[0];
      parts.push({ glyph: m[1], word: word });
      last = re.lastIndex + word.length;
      re.lastIndex = last;
    }
    pushText(text.slice(last));
    return parts;
  }

  // The text goes in as text nodes, never as markup: it comes from the string
  // tables, and only the glyphs' own SVG, written here, is markup.
  function paintGlyphs(el, text) {
    var doc = el.ownerDocument;
    while (el.firstChild) el.removeChild(el.firstChild);
    glyphParts(text).forEach(function (part) {
      if ('text' in part) {
        el.appendChild(doc.createTextNode(part.text));
        return;
      }
      var run = doc.createElement('span');
      run.className = 'share-tip__glyph-run';
      var chip = doc.createElement('span');
      chip.className = 'share-tip__glyph';
      chip.setAttribute('aria-hidden', 'true');
      chip.innerHTML = tipGlyphSvg(part.glyph);
      run.appendChild(chip);
      if (part.word) run.appendChild(doc.createTextNode(part.word));
      el.appendChild(run);
    });
  }

  // What the corner of a share link's page offers: the browser's fullscreen
  // ('off'), the way back from it ('on'), a tip on how to fill the screen
  // without one ('tip': an iPhone's browsers have no Fullscreen API for a
  // page), or nothing ('none': a Home Screen app already has the screen).
  function shareCorner(o) {
    if (o.fullscreen) return o.on ? 'on' : 'off';
    return o.homeScreen ? 'none' : 'tip';
  }

  // Safari's Hide Toolbar gives the page back the bars' height at the same
  // width. A turn of the phone changes the width; the bars coming back make
  // the page shorter. Sizes are the settled ones: mid-turn the page passes
  // through sizes that are neither the old nor the new one.
  function barsWentAway(before, after) {
    return after.w === before.w && after.h > before.h;
  }

  function ownsTheScreen(w) {
    if (w.navigator && w.navigator.standalone === true) return true;
    if (typeof w.matchMedia !== 'function') return false;
    return w.matchMedia('(display-mode: standalone)').matches
      || w.matchMedia('(display-mode: fullscreen)').matches;
  }

  // The app runs inside the share page's frame, and it is the share page that
  // was added, so the page around the frame is asked as well: same origin, so
  // readable; anything else throws and counts as a browser tab.
  function runsAsHomeScreenApp(win) {
    if (ownsTheScreen(win)) return true;
    try {
      return !!win.top && win.top !== win && ownsTheScreen(win.top);
    } catch (e) {
      return false;
    }
  }

  var api = {
    shareCorner: shareCorner,
    barsWentAway: barsWentAway,
    runsAsHomeScreenApp: runsAsHomeScreenApp,
    shareIconSvg: shareIconSvg,
    tipGlyphSvg: tipGlyphSvg,
    glyphParts: glyphParts,
    paintGlyphs: paintGlyphs,
    TOKEN_LEN: TOKEN_LEN,
    DEFAULTS: DEFAULTS,
    shareToken: shareToken,
    encodeBranch: encodeBranch,
    decodeBranch: decodeBranch,
    isOrdinaryBranch: isOrdinaryBranch,
    safeBranch: safeBranch,
    branchPath: branchPath,
    shareUrl: shareUrl,
    isShareHash: isShareHash,
    parseShareHash: parseShareHash,
    shareRef: shareRef,
    shareCandidates: shareCandidates,
    findShareTarget: findShareTarget,
    shareCopyPath: shareCopyPath,
    loadShareTree: loadShareTree,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ShareLink = api;
})(typeof window !== 'undefined' ? window : this);
