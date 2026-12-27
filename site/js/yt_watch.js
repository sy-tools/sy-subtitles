// Watch any YouTube video with the caption track the viewer chose on YouTube,
// drawn as the preview draws ours (both fullscreen layouts included).
//
// The track's text cannot be fetched from this origin: YouTube's timedtext
// endpoint does answer it under CORS, but with an empty body unless the URL
// carries the token YouTube's own player mints. Minting one elsewhere means
// impersonating that player, so the text is taken where the player has just
// loaded it: a bookmarklet on youtube.com re-selects the track, reads the
// player's own answer for it, and hands the cues to the watch page in the
// URL fragment (never sent to a server). The page keeps the last few videos' tracks, so a reload or a
// return through history plays with its captions.
//
// The bookmarklet is the source of ytGrab itself, and must stay
// self-contained ES5: YouTube's Trusted Types policy refuses a script loaded
// from our origin, so a thin loader (as js/bookmarklet.js uses on amruta.org)
// cannot work there, and a saved bookmark only changes when re-dragged.
(function (root) {
  'use strict';

  var YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;
  var WATCH_ROUTE = '/watch';
  var PAYLOAD_SEP = '&s=';
  var WATCH_CACHE_KEY = 'sy.yt_watch_subs';
  // An hour's auto-translated track is ~60 KB of rows; localStorage is
  // shared with the edit store, which must never be crowded out.
  var WATCH_CACHE_MAX = 5;

  function isRow(r) {
    return Array.isArray(r) && r.length >= 3 && typeof r[0] === 'number' && typeof r[1] === 'number'
      && typeof r[2] === 'string' && isFinite(r[0]) && isFinite(r[1]) && r[0] >= 0 && r[1] >= 0;
  }

  // One cue at a time on screen, and on one line: the preview's findActive
  // takes the first cue covering the moment, and YouTube's auto-generated
  // tracks overlap each cue with the next.
  function cuesFromRows(rows) {
    if (!Array.isArray(rows)) return [];
    var cues = rows.filter(isRow).map(function (r) {
      return { startMs: r[0], endMs: r[0] + r[1], text: r[2].replace(/\s+/g, ' ').trim() };
    }).filter(function (c) { return c.text; });
    cues.sort(function (a, b) { return a.startMs - b.startMs; });
    for (var i = 0; i + 1 < cues.length; i++) {
      if (cues[i].endMs > cues[i + 1].startMs) cues[i].endMs = cues[i + 1].startMs;
    }
    return cues;
  }

  function normalizeData(d) {
    if (!d || typeof d !== 'object' || !Array.isArray(d.rows)) return null;
    return {
      title: typeof d.title === 'string' ? d.title : '',
      lang: typeof d.lang === 'string' ? d.lang : '',
      tlang: typeof d.tlang === 'string' ? d.tlang : '',
      refusedTlang: typeof d.refusedTlang === 'string' ? d.refusedTlang : '',
      t: typeof d.t === 'number' && isFinite(d.t) && d.t >= 0 ? d.t : 0,
      rows: d.rows.filter(isRow),
    };
  }

  function watchHash(id, data) {
    return '#' + WATCH_ROUTE + '/' + id + PAYLOAD_SEP + encodeURIComponent(JSON.stringify(data));
  }

  function parseWatchHash(hash) {
    var h = String(hash || '').replace(/^#/, '');
    var none = { id: '', data: null };
    if (h.indexOf(WATCH_ROUTE) !== 0) return none;
    var rest = h.slice(WATCH_ROUTE.length);
    if (rest.charAt(0) !== '/') return none;
    rest = rest.slice(1);
    var sep = rest.indexOf(PAYLOAD_SEP);
    var id = sep < 0 ? rest : rest.slice(0, sep);
    if (!YT_ID_RE.test(id)) return none;
    var data = null;
    if (sep >= 0) {
      try { data = normalizeData(JSON.parse(decodeURIComponent(rest.slice(sep + PAYLOAD_SEP.length)))); }
      catch (e) { data = null; }
    }
    return { id: id, data: data };
  }

  function readCache(store) {
    try {
      var all = JSON.parse(store.getItem(WATCH_CACHE_KEY) || '{}');
      return all && typeof all === 'object' && !Array.isArray(all) ? all : {};
    } catch (e) {
      return {};
    }
  }

  function loadWatchSubs(store, id) {
    var entry = readCache(store)[id];
    return entry ? normalizeData(entry.data) : null;
  }

  function saveWatchSubs(store, id, data, now) {
    var all = readCache(store);
    all[id] = { at: now, data: data };
    var ids = Object.keys(all).sort(function (a, b) { return (all[b].at || 0) - (all[a].at || 0); });
    var kept = {};
    ids.slice(0, WATCH_CACHE_MAX).forEach(function (k) { kept[k] = all[k]; });
    try { store.setItem(WATCH_CACHE_KEY, JSON.stringify(kept)); } catch (e) { /* full store: plays without the cache */ }
  }

  function trackLabel(d) {
    if (!d || !d.lang) return '';
    var lang = d.lang.toUpperCase();
    return d.tlang ? lang + ' → ' + d.tlang.toUpperCase() : lang;
  }

  // Runs on youtube.com as the bookmark. Captions off: a Ukrainian track if
  // the video has one, else YouTube's translation of the English (or first)
  // track. The track is unset and set again so the player fetches it anew,
  // and the player's own answer is read on its way in (the page's XHR and
  // fetch, put back afterwards): YouTube refuses a second request for the
  // same track with 429, and a browser may keep no resource timings
  // (Firefox's fingerprinting protection). Only an answer that could not be
  // read is asked for again, by the URL the patch or the timings saw.
  // Captions it turned on are turned off again: the viewer's YouTube keeps
  // the viewer's own setting. Whether they were on is read before loading
  // the module, which turns YouTube's remembered track on by itself. The moment the viewer was at goes along. A
  // translation the player itself is refused (YouTube's auto-translate
  // answers 429 in some browsers, Firefox among them, where the original
  // track still loads) falls back to the original, and the page says so.
  // A video not yet played (cued, as a shared link opens) loads no track,
  // so it is started muted and paused again once the track is in. The tab
  // is opened before any wait, while the click still counts as the
  // viewer's, or the popup blocker takes it. A failure says which step
  // failed, in brackets, for whoever is asked about it.
  function ytGrab(base, msg, g) {
    g = g || window;
    var p = g.document.getElementById('movie_player');
    if (!p || !p.getPlayerResponse || !p.getVideoData) { g.alert(msg.noPlayer); return; }
    var pr = p.getPlayerResponse() || {};
    var tracks = ((pr.captions || {}).playerCaptionsTracklistRenderer || {}).captionTracks || [];
    if (!tracks.length) { g.alert(msg.noTracks); return; }
    var win = g.open('about:blank', '_blank');
    if (!win) { g.alert(msg.blocked); return; }
    win.opener = null;
    var video = p.getVideoData() || {};
    var state = p.getPlayerState ? p.getPlayerState() : 1;
    var started = state === 1 || state === 2 || state === 3;
    var wasMuted = p.isMuted ? p.isMuted() : true;
    var at = p.getCurrentTime ? Math.floor((p.getCurrentTime() || 0) * 10) / 10 : 0;
    var turnedOn = false;
    var MARK = '/api/timedtext';
    var seen = '';
    var answer = null;
    var refused = 0;
    var take = function (status, read) {
      if (status !== 200) { refused = status; return; }
      try {
        var v = read();
        answer = typeof v === 'string' ? JSON.parse(v) : v;
      } catch (e) { /* unreadable: asked again below */ }
    };
    var urlOf = function (u) { return typeof u === 'string' ? u : (u && u.url) || ''; };
    var realFetch = g.fetch;
    var Xhr = g.XMLHttpRequest;
    var realOpen = Xhr && Xhr.prototype.open;
    g.fetch = function (input) {
      var out = realFetch.apply(this, arguments);
      if (urlOf(input).indexOf(MARK) >= 0) {
        seen = urlOf(input);
        out.then(function (r) {
          if (r.status !== 200) { refused = r.status; return null; }
          return r.clone().text().then(function (t) { take(200, function () { return t; }); });
        }).catch(function () { /* the player's own failure is the player's */ });
      }
      return out;
    };
    if (realOpen) {
      Xhr.prototype.open = function (m, u) {
        var x = this;
        if (String(u).indexOf(MARK) >= 0) {
          seen = String(u);
          x.addEventListener('load', function () {
            take(x.status, function () {
              if (x.responseType === 'json') return x.response;
              if (x.responseType === 'arraybuffer') return new g.TextDecoder().decode(x.response);
              return x.responseText;
            });
          });
        }
        return realOpen.apply(this, arguments);
      };
    }
    var unpatch = function () {
      g.fetch = realFetch;
      if (realOpen) Xhr.prototype.open = realOpen;
    };
    var finish = function () {
      unpatch();
      if (turnedOn) { try { p.unloadModule('captions'); } catch (e) { /* torn down */ } }
      if (started) return;
      p.pauseVideo();
      if (!wasMuted) p.unMute();
    };
    var fail = function (why) { finish(); win.close(); g.alert(msg.failed + ' [' + why + ']'); };
    var deliver = function (j, url) {
      var rows = [];
      (j && j.events || []).forEach(function (ev) {
        if (!ev.segs) return;
        var text = '';
        ev.segs.forEach(function (s) { text += s.utf8 || ''; });
        rows.push([ev.tStartMs || 0, ev.dDurationMs || 0, text]);
      });
      if (!rows.length) { fail('empty'); return; }
      var u = new g.URL(url, g.location.href);
      var data = { title: video.title || '', lang: u.searchParams.get('lang') || '', tlang: u.searchParams.get('tlang') || '', refusedTlang: refusedTlang, t: at, rows: rows };
      finish();
      win.location = base + '#/watch/' + video.video_id + '&s=' + encodeURIComponent(JSON.stringify(data));
    };
    var askAgain = function (url) {
      var u = new g.URL(url, g.location.href);
      u.searchParams.set('fmt', 'json3');
      realFetch.call(g, u.toString(), { credentials: 'include' }).then(function (r) {
        if (!r.ok) throw new Error('http ' + r.status);
        return r.json().catch(function () { throw new Error('empty'); });
      }).then(function (j) { deliver(j, url); }).catch(function (e) { fail(e && e.message || 'fetch'); });
    };
    var tries = 0;
    var waited = 0;
    var current = {};
    var refusedTlang = '';
    var request = function (want) {
      current = want;
      answer = null;
      refused = 0;
      seen = '';
      tries = 0;
      waited = 0;
      if (g.performance.clearResourceTimings) g.performance.clearResourceTimings();
      p.setOption('captions', 'track', {});
      p.setOption('captions', 'track', want);
      poll();
    };
    var poll = function () {
      if (answer) { deliver(answer, seen); return; }
      if (refused && current.translationLanguage && !refusedTlang) {
        refusedTlang = current.translationLanguage.languageCode;
        request({ languageCode: current.languageCode, kind: current.kind || '' });
        return;
      }
      if (refused) { fail('player http ' + refused); return; }
      if (seen && ++waited <= 15) { g.setTimeout(poll, 200); return; }
      var url = seen;
      if (!url && g.performance.getEntriesByType) {
        var list = g.performance.getEntriesByType('resource');
        for (var i = list.length - 1; i >= 0 && !url; i--) if (list[i].name.indexOf(MARK) >= 0) url = list[i].name;
      }
      if (url) { askAgain(url); return; }
      if (++tries > 40) fail('track');
      else g.setTimeout(poll, 200);
    };
    var select = function () {
      turnedOn = !(p.getOption('captions', 'track') || {}).languageCode;
      try { p.loadModule('captions'); } catch (e) { /* already loaded */ }
      var want = turnedOn ? {} : p.getOption('captions', 'track') || {};
      if (!want.languageCode) {
        var find = function (ok) { for (var i = 0; i < tracks.length; i++) if (ok(tracks[i])) return tracks[i]; return null; };
        var uk = find(function (t) { return /^uk/.test(t.languageCode); });
        var src = find(function (t) { return t.languageCode === 'en' && t.kind !== 'asr'; })
          || find(function (t) { return t.languageCode === 'en'; })
          || find(function (t) { return t.kind !== 'asr'; }) || tracks[0];
        want = uk ? { languageCode: uk.languageCode, kind: uk.kind || '' }
          : { languageCode: src.languageCode, kind: src.kind || '', translationLanguage: { languageCode: 'uk' } };
      }
      request(want);
    };
    if (started) { select(); return; }
    var waits = 0;
    var awaitStart = function () {
      if (p.getPlayerState() === 1) select();
      else if (++waits > 50) fail('start');
      else g.setTimeout(awaitStart, 200);
    };
    p.mute();
    p.playVideo();
    awaitStart();
  }

  function bookmarkletHref(base, msg) {
    var code = 'void (' + ytGrab.toString() + ')(' + JSON.stringify(base) + ',' + JSON.stringify(msg) + ')';
    return 'javascript:' + encodeURIComponent(code);
  }

  var api = {
    WATCH_CACHE_KEY: WATCH_CACHE_KEY,
    WATCH_CACHE_MAX: WATCH_CACHE_MAX,
    cuesFromRows: cuesFromRows,
    watchHash: watchHash,
    parseWatchHash: parseWatchHash,
    loadWatchSubs: loadWatchSubs,
    saveWatchSubs: saveWatchSubs,
    trackLabel: trackLabel,
    ytGrab: ytGrab,
    bookmarkletHref: bookmarkletHref,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.YtWatch = api;
})(typeof window !== 'undefined' ? window : this);
