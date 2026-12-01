// Watch any YouTube video with the caption track the viewer chose on YouTube,
// drawn as the preview draws ours (both fullscreen layouts included).
//
// The track's text cannot be fetched from this origin: YouTube's timedtext
// endpoint does answer it under CORS, but with an empty body unless the URL
// carries the token YouTube's own player mints. Minting one elsewhere means
// impersonating that player, so the text is taken where the player has just
// loaded it: a bookmarklet on youtube.com re-selects the track, reads the URL
// the player fetched from the resource timings, fetches it same-origin, and
// hands the cues to the watch page in the URL fragment (never sent to a
// server). The page keeps the last few videos' tracks, so a reload or a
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
  // track. The track is unset and set again so the player fetches it anew:
  // the resource-timing buffer of a long-watched page may be full, or the
  // fetch long gone from it. A video not yet played (cued, as a shared link
  // opens) loads no track at all, so it is started muted and paused again
  // once the track is in. The tab is opened before any wait, while the click
  // still counts as the viewer's, or the popup blocker takes it.
  function ytGrab(base, msg, g) {
    g = g || window;
    var p = g.document.getElementById('movie_player');
    if (!p || !p.getPlayerResponse || !p.getVideoData) { g.alert(msg.noPlayer); return; }
    var pr = p.getPlayerResponse() || {};
    var tracks = ((pr.captions || {}).playerCaptionsTracklistRenderer || {}).captionTracks || [];
    if (!tracks.length) { g.alert(msg.noTracks); return; }
    var win = g.open('about:blank', '_blank');
    if (!win) { g.alert(msg.blocked); return; }
    var video = p.getVideoData() || {};
    var state = p.getPlayerState ? p.getPlayerState() : 1;
    var started = state === 1 || state === 2 || state === 3;
    var wasMuted = p.isMuted ? p.isMuted() : true;
    var restore = function () {
      if (started) return;
      p.pauseVideo();
      if (!wasMuted) p.unMute();
    };
    var fail = function () { restore(); win.close(); g.alert(msg.failed); };
    var tries = 0;
    var poll = function () {
      var list = g.performance.getEntriesByType('resource');
      var url = '';
      for (var i = list.length - 1; i >= 0 && !url; i--) if (list[i].name.indexOf('/api/timedtext') >= 0) url = list[i].name;
      if (!url) { if (++tries > 40) fail(); else g.setTimeout(poll, 200); return; }
      var u = new g.URL(url);
      u.searchParams.set('fmt', 'json3');
      g.fetch(u.toString(), { credentials: 'include' }).then(function (r) { return r.json(); }).then(function (j) {
        var rows = [];
        (j.events || []).forEach(function (ev) {
          if (!ev.segs) return;
          var text = '';
          ev.segs.forEach(function (s) { text += s.utf8 || ''; });
          rows.push([ev.tStartMs || 0, ev.dDurationMs || 0, text]);
        });
        var data = { title: video.title || '', lang: u.searchParams.get('lang') || '', tlang: u.searchParams.get('tlang') || '', rows: rows };
        restore();
        win.location = base + '#/watch/' + video.video_id + '&s=' + encodeURIComponent(JSON.stringify(data));
      }).catch(fail);
    };
    var select = function () {
      try { p.loadModule('captions'); } catch (e) { /* already loaded */ }
      var want = p.getOption('captions', 'track') || {};
      if (!want.languageCode) {
        var find = function (ok) { for (var i = 0; i < tracks.length; i++) if (ok(tracks[i])) return tracks[i]; return null; };
        var uk = find(function (t) { return /^uk/.test(t.languageCode); });
        var src = find(function (t) { return t.languageCode === 'en' && t.kind !== 'asr'; })
          || find(function (t) { return t.languageCode === 'en'; })
          || find(function (t) { return t.kind !== 'asr'; }) || tracks[0];
        want = uk ? { languageCode: uk.languageCode, kind: uk.kind || '' }
          : { languageCode: src.languageCode, kind: src.kind || '', translationLanguage: { languageCode: 'uk' } };
      }
      g.performance.clearResourceTimings();
      p.setOption('captions', 'track', {});
      p.setOption('captions', 'track', want);
      poll();
    };
    if (started) { select(); return; }
    var waits = 0;
    var awaitStart = function () {
      if (p.getPlayerState() === 1) select();
      else if (++waits > 50) fail();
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
