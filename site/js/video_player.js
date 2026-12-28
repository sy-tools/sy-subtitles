// One player interface over the Vimeo SDK and the YouTube IFrame API, for the
// preview and the sync player.
//
// A video is a source from js/vimeo_codec.js decodeVideoSource:
// {provider: 'vimeo' | 'yt' | 'gd' | 'bn', id, watchUrl}. Drive ('gd') and
// Bunny ('bn') are downloads for CI, never something the page plays.
//
// Player: {provider, ready(), getCurrentTime(), setCurrentTime(s),
//          getDuration(), getPaused(), getAspect(), play(), pause(),
//          on(event, fn), destroy()} — every getter answers a Promise, as the
// Vimeo SDK's do. Events: play | pause | ended | seeked | timeupdate |
// durationchange | playbackratechange, with Vimeo's payload shapes; and,
// YouTube only, frame: a seek made while stopped has put that second's frame
// on screen (see YT_SEEK_HOLD_MS).

var VIMEO_SDK_URL = 'https://player.vimeo.com/api/player.js';
var YT_API_URL = 'https://www.youtube.com/iframe_api';
var YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;

// The YouTube API reports nothing on its own while playing: timeupdate, seeked
// and durationchange come from reading the player on this period — Vimeo's
// own timeupdate rate.
var YT_POLL_MS = 250;
// A position this far from where playback would have carried it since the
// last reading is a seek, made in YouTube's own controls.
var YT_SEEK_JUMP_SEC = 1;
var YT_PLAYING = 1;
var YT_PAUSED = 2;
var YT_ENDED = 0;
var YT_BUFFERING = 3;
// seekTo starts playback from any state but playing or paused (cued,
// unstarted, ended): cued -> buffering -> playing about 0.6 s after the
// call. Vimeo's setCurrentTime never plays, and the SPA seeks
// a stopped player (resume on open, a click on a row). So a start that comes
// this soon after such a seek is the seek's, and is paused; buffering renews
// the wait. A browser that blocks the start leaves nothing to pause, and past
// this the next play is the viewer's own.
// The pause lands only after YouTube reports the start, so the start is muted:
// heard, it was a blip of the talk on every switch from the preview, which
// hands its position over. It is kept rather than avoided (cueVideoById never
// starts) because only a start puts that second's frame on screen; a cued
// player shows YouTube's title card.
var YT_SEEK_HOLD_MS = 2000;
var DEFAULT_ASPECT = '16 / 9';
// A YouTube player that has neither answered ready nor reported an error by
// then is not coming: its API loaded, the widget did not. The real one is
// ready in well under a second.
var YT_READY_TIMEOUT_MS = 15000;
// The preview's own chrome: no Vimeo captions under the SPA's overlay, and no
// Transcript panel — in fullscreen it would open over the video, under the
// cursor shield. The sync player keeps Vimeo's bare embed, captions included.
var VIMEO_PREVIEW_PARAMS = 'texttrack=false&transcript=0';

// The permissions every player's iframe gets — no fullscreen (see embedUrl).
var PLAYER_ALLOW = 'autoplay';

var addQueryParam = typeof withQueryParam === 'function' ? withQueryParam : require('./load_token').withQueryParam;

function isPlayableSource(source) {
  return !!source && (source.provider === 'vimeo' || source.provider === 'yt');
}

function vimeoEmbed(url) {
  // Anything that is not a recognised Vimeo URL yields '' rather than the raw
  // input, which would reach iframe.src (a javascript:/data:/protocol-relative
  // link from meta.yaml would load/run in the iframe).
  if (!url || typeof url !== 'string') return '';
  var m = url.match(/vimeo\.com\/(\d+)\/([a-f0-9]+)/);
  if (m) return 'https://player.vimeo.com/video/' + m[1] + '?h=' + m[2];
  m = url.match(/vimeo\.com\/(\d+)(?![\/\w])/);
  if (m) return 'https://player.vimeo.com/video/' + m[1];
  return '';
}

// opts: {origin, preview}. origin defaults to the page's: the YouTube player
// only talks to the page it was told about. preview: the preview player's
// embed (VIMEO_PREVIEW_PARAMS) rather than the sync player's.
//
// No player has a fullscreen of its own (fs=0 here, PLAYER_ALLOW on the
// iframe): it shows the video alone, without our subtitles. Vimeo has no
// such parameter; its button goes with the iframe's fullscreen permission.
function embedUrl(source, opts) {
  opts = opts || {};
  var origin = opts.origin;
  if (!source) return '';
  if (source.provider === 'vimeo') {
    var src = vimeoEmbed(source.watchUrl);
    return src && opts.preview ? addQueryParam(src, VIMEO_PREVIEW_PARAMS) : src;
  }
  if (source.provider === 'yt' && YT_ID_RE.test(source.id || '')) {
    if (origin === undefined) origin = typeof location !== 'undefined' ? location.origin : '';
    return 'https://www.youtube.com/embed/' + source.id
      + '?enablejsapi=1&cc_load_policy=0&rel=0&iv_load_policy=3&playsinline=1'
      + '&fs=0'
      + '&origin=' + encodeURIComponent(origin);
  }
  return '';
}

// "W / H" -> [W, H], or null when it is not a usable shape.
function parseAspect(aspect) {
  var m = /^\s*([\d.]+)\s*\/\s*([\d.]+)\s*$/.exec(aspect || '');
  return m && +m[1] > 0 && +m[2] > 0 ? [+m[1], +m[2]] : null;
}

var ytApiPromise = null;
var vimeoApiPromise = null;

// No player could be built — the provider API did not load, or refused —
// told apart from a built player that failed: the sync player gives up on
// the first, and leaves Vimeo's own error message on screen for the second.
function noPlayer(err) {
  var e = err instanceof Error ? err : new Error(String(err));
  e.noPlayer = true;
  return e;
}

// Each provider's API is a third-party script that runs with the signed-in
// user's token in reach, so it is injected only when a video of that provider
// is opened, once; a failed load is tried again on the next video.
function loadProviderApi(provider) {
  var g = typeof window !== 'undefined' ? window : {};
  if (provider === 'vimeo') {
    if (g.Vimeo && g.Vimeo.Player) return Promise.resolve(g.Vimeo);
    if (!vimeoApiPromise) {
      vimeoApiPromise = new Promise(function (resolve, reject) {
        var s = document.createElement('script');
        s.src = VIMEO_SDK_URL;
        s.async = true;
        s.onload = function () {
          if (g.Vimeo && g.Vimeo.Player) { resolve(g.Vimeo); return; }
          vimeoApiPromise = null;
          reject(noPlayer(new Error('Vimeo SDK unavailable')));
        };
        s.onerror = function () {
          vimeoApiPromise = null;
          reject(noPlayer(new Error('Vimeo SDK unavailable')));
        };
        document.head.appendChild(s);
      });
    }
    return vimeoApiPromise;
  }
  if (provider !== 'yt') return Promise.reject(new Error('no player for provider ' + provider));
  if (g.YT && g.YT.Player) return Promise.resolve(g.YT);
  if (!ytApiPromise) {
    ytApiPromise = new Promise(function (resolve, reject) {
      var previous = g.onYouTubeIframeAPIReady;
      g.onYouTubeIframeAPIReady = function () {
        if (typeof previous === 'function') previous();
        resolve(g.YT);
      };
      var s = document.createElement('script');
      s.src = YT_API_URL;
      s.async = true;
      s.onerror = function () {
        ytApiPromise = null;
        reject(noPlayer(new Error('YouTube API unavailable')));
      };
      document.head.appendChild(s);
    });
  }
  return ytApiPromise;
}

function createEmitter() {
  var handlers = {};
  return {
    on: function (event, fn) { (handlers[event] = handlers[event] || []).push(fn); },
    emit: function (event, data) {
      (handlers[event] || []).slice().forEach(function (fn) {
        try { fn(data); } catch (e) { if (typeof console !== 'undefined') console.warn('[video_player] ' + event + ' handler:', e); }
      });
    },
  };
}

function createVimeoPlayer(iframe, source, env) {
  var given = 'Vimeo' in env ? env.Vimeo : (typeof window !== 'undefined' ? window.Vimeo : undefined);
  var destroyed = false;
  // Handlers given before the SDK arrives are attached to the player it builds.
  var pending = [];
  var p = null;
  var built;
  if (given && given.Player) {
    // Already on the page: built now, and a refusal throws to the caller.
    p = new given.Player(iframe);
    pending = null;
    built = Promise.resolve(p);
  } else {
    var sdk = env.loadVimeoApi ? env.loadVimeoApi() : loadProviderApi('vimeo');
    built = sdk.then(function (Vimeo) {
      if (destroyed) throw new Error('Vimeo player destroyed before it was built');
      try { p = new Vimeo.Player(iframe); } catch (e) { throw noPlayer(e); }
      pending.forEach(function (h) { p.on(h[0], h[1]); });
      pending = null;
      return p;
    }, function (e) { throw noPlayer(e); });
  }
  // A rejection nobody asked about yet must not surface as unhandled.
  built.catch(function () {});

  function call(fn) { return built.then(fn); }

  return {
    provider: 'vimeo',
    ready: function () { return call(function (v) { return v.ready(); }); },
    getCurrentTime: function () { return call(function (v) { return v.getCurrentTime(); }); },
    setCurrentTime: function (s) { return call(function (v) { return v.setCurrentTime(s); }); },
    getDuration: function () { return call(function (v) { return v.getDuration(); }); },
    getPaused: function () { return call(function (v) { return v.getPaused(); }); },
    getAspect: function () {
      return call(function (v) {
        return Promise.all([v.getVideoWidth(), v.getVideoHeight()]);
      }).then(function (wh) {
        return wh[0] > 0 && wh[1] > 0 ? wh[0] + ' / ' + wh[1] : null;
      });
    },
    play: function () { return call(function (v) { return v.play(); }); },
    pause: function () { return call(function (v) { return v.pause(); }); },
    on: function (event, fn) {
      if (p) p.on(event, fn);
      else if (pending) pending.push([event, fn]);
    },
    destroy: function () {
      destroyed = true;
      return p ? p.destroy() : Promise.resolve();
    },
  };
}

// What the page's YouTube players share: whether YouTube's default captions
// have been taken off yet (see unloadCaptions).
var YT_PAGE = {};

function createYouTubePlayer(iframe, source, env) {
  var g = typeof window !== 'undefined' ? window : {};
  var page = env.ytPage || YT_PAGE;
  var now = env.now || function () { return Date.now(); };
  var setIntervalFn = env.setInterval || function (fn, ms) { return setInterval(fn, ms); };
  var clearIntervalFn = env.clearInterval || function (id) { clearInterval(id); };
  var fetchFn = env.fetch || (typeof fetch === 'function' ? fetch : null);
  var emitter = createEmitter();
  var yt = null;
  var destroyed = false;
  var pollId = null;
  // Playing as the viewer sees it: a buffering stall inside playback is no
  // new 'play', and only a real start after a stop is.
  var playing = false;
  // Since when the start now coming has been buffering, 0 with none coming. A
  // press on play is answered by that at once, and by playing up to 1.5 s later.
  var bufferingSince = 0;
  var last = null; // {t, at, d, playing}
  // Not last.t, which a seek made here has moved already: the page is still to
  // be told of it, and a paused video gives no other occasion.
  var toldTime = null;
  // Until when a start of playback belongs to a seek made while stopped
  // (YT_SEEK_HOLD_MS); 0 when no such seek is pending.
  var seekHoldUntil = 0;
  // The hold turned the sound off, and gives it back when it ends.
  var holdMuted = false;
  // A start the browser blocks never comes to end the hold: the sound goes
  // back when the hold lapses, before the viewer's own play.
  var holdTimer = null;

  var setTimeoutFn = env.setTimeout || function (fn, ms) { return setTimeout(fn, ms); };
  var clearTimeoutFn = env.clearTimeout || function (id) { clearTimeout(id); };
  var api = env.YT ? Promise.resolve(env.YT)
    : (env.loadYouTubeApi ? env.loadYouTubeApi() : loadProviderApi('yt'));
  var readyPromise = api.then(function (YT) {
    if (destroyed) throw new Error('YouTube player destroyed before it was built');
    return new Promise(function (resolve, reject) {
      var isReady = false;
      var timer = setTimeoutFn(function () {
        timer = null;
        if (!isReady) reject(new Error('YouTube player did not become ready'));
      }, YT_READY_TIMEOUT_MS);
      function settle() {
        if (timer !== null) { clearTimeoutFn(timer); timer = null; }
      }
      yt = new YT.Player(iframe, {
        events: {
          onReady: function () {
            isReady = true;
            settle();
            if (!destroyed) pollId = setIntervalFn(poll, YT_POLL_MS);
            resolve();
          },
          onError: function (e) {
            if (isReady) return;
            settle();
            reject(new Error('YouTube player error ' + (e && e.data)));
          },
          onStateChange: function (e) { onState(e && e.data); },
          onPlaybackRateChange: function (e) {
            emitter.emit('playbackratechange', { playbackRate: e && e.data });
          },
        },
      });
    });
  });
  // A rejection nobody asked about yet must not surface as unhandled.
  readyPromise.catch(function () {});

  // cc_load_policy=0 does not keep YouTube's own captions off: the captions
  // module loads a moment into every start, showing what YouTube has stored
  // for the viewer, or its default. Unloading the module keeps only the start
  // it is made in clear; turning the track off is stored, as the CC button's
  // off is, so the starts after it stay clear too. Done when the viewer's
  // playback first starts, and only then: off is the default, not a rule — a
  // viewer who turns them on (YouTube's English beside our Ukrainian) keeps
  // them through pause and play. A stopped seek's start, paused at once,
  // loads no module: it does not settle the default, which YouTube would
  // otherwise turn on with the viewer's first play.
  // Once for the page, not for each player: YouTube stores the choice for
  // every embed, so taking the default off again in a player made later (a
  // finding on another video, the switch between preview and review) would
  // take off what the viewer has turned on since.
  function dropCaptions() {
    try { yt.setOption('captions', 'track', {}); } catch (e) { /* no captions module */ }
    try { yt.unloadModule('captions'); } catch (e) { /* no captions module */ }
  }
  function unloadCaptions() {
    if (page.captionsDefaulted) return;
    page.captionsDefaulted = true;
    dropCaptions();
  }

  function armHold() {
    seekHoldUntil = now() + YT_SEEK_HOLD_MS;
    if (holdTimer !== null) clearTimeoutFn(holdTimer);
    holdTimer = setTimeoutFn(function () {
      holdTimer = null;
      if (seekHoldUntil && now() >= seekHoldUntil) endHold();
    }, YT_SEEK_HOLD_MS + 1);
  }

  function endHold() {
    seekHoldUntil = 0;
    if (holdTimer !== null) { clearTimeoutFn(holdTimer); holdTimer = null; }
    if (holdMuted) {
      holdMuted = false;
      try { yt.unMute(); } catch (e) { /* torn down */ }
    }
  }

  function onState(state) {
    if (seekHoldUntil && now() > seekHoldUntil) endHold();
    if (seekHoldUntil) {
      if (state === YT_BUFFERING) { armHold(); return; }
      if (state === YT_PLAYING) {
        // The seek's start, not the viewer's: back to stopped, unannounced
        // as play; what it leaves is a frame of the video, no longer the
        // start. Even this much playback may load the captions module:
        // with the default settled, what it shows is the viewer's choice.
        if (!page.captionsDefaulted) dropCaptions();
        yt.pauseVideo();
        endHold();
        emitter.emit('frame', { seconds: yt.getCurrentTime() });
        return;
      }
      if (state === YT_PAUSED) endHold();
    }
    if (state === YT_PLAYING) {
      unloadCaptions();
      if (!playing) {
        playing = true;
        emitter.emit('play', { seconds: yt.getCurrentTime(), waitedMs: bufferingSince ? now() - bufferingSince : 0 });
      }
    } else if (state === YT_PAUSED) {
      if (playing) { playing = false; emitter.emit('pause', { seconds: yt.getCurrentTime() }); }
    } else if (state === YT_ENDED) {
      playing = false;
      emitter.emit('ended', { seconds: yt.getCurrentTime() });
    }
    bufferingSince = state === YT_BUFFERING ? now() : 0;
  }

  function stopPolling() {
    if (pollId !== null) { clearIntervalFn(pollId); pollId = null; }
  }

  function poll() {
    if (destroyed || !yt) return;
    // The preview swaps the iframe out on a video switch without destroying
    // the player; a poll left running would read a dead player forever.
    var frame = yt.getIframe ? yt.getIframe() : null;
    if (frame && frame.isConnected === false) { stopPolling(); return; }
    var t = yt.getCurrentTime();
    var d = yt.getDuration();
    var at = now();
    var isPlaying = yt.getPlayerState() === YT_PLAYING;
    if (d > 0 && (!last || d !== last.d)) emitter.emit('durationchange', { duration: d });
    if (last) {
      var rate = (yt.getPlaybackRate && yt.getPlaybackRate()) || 1;
      var expected = last.t + (last.playing ? (at - last.at) / 1000 * rate : 0);
      if (Math.abs(t - expected) > YT_SEEK_JUMP_SEC) emitter.emit('seeked', { seconds: t, duration: d });
    }
    if (t !== toldTime) {
      toldTime = t;
      emitter.emit('timeupdate', { seconds: t, duration: d });
    }
    last = { t: t, at: at, d: d > 0 ? d : (last ? last.d : 0), playing: isPlaying };
  }

  var aspectPromise = null;
  function askAspect() {
    if (!fetchFn) return Promise.resolve(DEFAULT_ASPECT);
    // maxwidth/maxheight: the default answer is a 200px-wide thumbnail size,
    // whose rounded height (113 for 16:9) is not the video's ratio.
    var url = 'https://www.youtube.com/oembed?format=json&maxwidth=1920&maxheight=1080&url='
      + encodeURIComponent(source.watchUrl);
    return Promise.resolve()
      .then(function () { return fetchFn(url); })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        return j && j.width > 0 && j.height > 0 ? j.width + ' / ' + j.height : DEFAULT_ASPECT;
      }, function () { return DEFAULT_ASPECT; });
  }

  // A call made just before destroy() reaches the player after it (the sync
  // player pauses, then destroys): a torn-down YouTube player throws from its
  // own postMessage, so the call is dropped instead.
  function whenReady(fn) {
    return readyPromise.then(function () { return destroyed ? undefined : fn(yt); });
  }

  return {
    provider: 'yt',
    ready: function () { return readyPromise; },
    getCurrentTime: function () { return whenReady(function (p) { return p.getCurrentTime(); }); },
    setCurrentTime: function (s) {
      return whenReady(function (p) {
        var state = p.getPlayerState();
        var stopped = !playing && state !== YT_PLAYING && state !== YT_PAUSED;
        if (stopped) {
          if (!seekHoldUntil && !p.isMuted()) { p.mute(); holdMuted = true; }
          armHold();
        }
        p.seekTo(s, true);
        if (last) last = { t: s, at: now(), d: last.d, playing: last.playing };
        emitter.emit('seeked', { seconds: s, duration: p.getDuration() });
        return s;
      });
    },
    getDuration: function () { return whenReady(function (p) { return p.getDuration(); }); },
    getPaused: function () { return whenReady(function (p) { return p.getPlayerState() !== YT_PLAYING; }); },
    // Asked once per player: the preview and the poster both want it.
    getAspect: function () {
      if (aspectPromise) return aspectPromise;
      aspectPromise = askAspect();
      return aspectPromise;
    },

    play: function () {
      return whenReady(function (p) {
        // A video buffering already, as after a seek, does not tell of it again.
        if (p.getPlayerState() === YT_BUFFERING) bufferingSince = now();
        endHold();
        p.playVideo();
      });
    },
    pause: function () { return whenReady(function (p) { p.pauseVideo(); }); },
    on: emitter.on,
    destroy: function () {
      destroyed = true;
      stopPolling();
      if (holdTimer !== null) { clearTimeoutFn(holdTimer); holdTimer = null; }
      if (yt) { try { yt.destroy(); } catch (e) { /* already gone */ } }
      return Promise.resolve();
    },
  };
}

// env (tests): {Vimeo, loadVimeoApi, YT, loadYouTubeApi, fetch, now,
// setInterval, clearInterval, setTimeout, clearTimeout, ytPage}; the page's
// globals otherwise. Throws for a source that has no player, and — as
// `new Vimeo.Player` does — when the Vimeo SDK, already there, refuses. An
// API that fails to load rejects ready() instead, marked noPlayer.
function createVideoPlayer(iframe, source, env) {
  env = env || {};
  if (!isPlayableSource(source)) throw new Error('no player for this video');
  return source.provider === 'yt'
    ? createYouTubePlayer(iframe, source, env)
    : createVimeoPlayer(iframe, source, env);
}

// The still over a YouTube player before it first plays: YouTube's own
// unstarted embed puts the title, the channel and a large play button across
// the middle of the picture, and none of it can be moved; this shows the still
// with a small play button bottom-left, as amruta.org does. The player under it is live from the start, so seeking and the sync
// bar work before playback as they do without the poster.
// A mobile browser may refuse playback the page starts (the YouTube API says
// playVideo() does not work in every mobile environment): if the player has
// not started this long after the click, the poster steps aside and the
// viewer's next tap lands on YouTube's own button.
var POSTER_FALLBACK_MS = 1500;
// A cellular link drops or stalls the still's download midway, and the browser
// paints whatever rows of the JPEG have arrived: a band of picture over black.
// So the still shows only once it has loaded and decoded whole, and a failed
// or stalled download is asked for again. A retry carries a fresh query: the
// same address would join the stalled request rather than start a new one.
// Out of tries, the poster keeps its play mark on the bare letterbox.
// Firefox alone fires load, not error, for a body cut short, so there a
// dropped download still shows its band; an <img> cannot tell it apart.
var POSTER_STILL_TRIES = 3;
var POSTER_STILL_RETRY_MS = 1000;
var POSTER_STILL_STALL_MS = 8000;
var POSTER_PLAY_SVG = '<svg viewBox="0 0 68 48" aria-hidden="true" focusable="false">'
  + '<path class="video-poster__play-bg" d="M66.5 7.7a8.5 8.5 0 0 0-6-6C55.3.3 34 .3 34 .3s-21.3 0-26.5 1.4a8.5 8.5 0 0 0-6 6C.1 12.9.1 24 .1 24s0 11.1 1.4 16.3a8.5 8.5 0 0 0 6 6C12.7 47.7 34 47.7 34 47.7s21.3 0 26.5-1.4a8.5 8.5 0 0 0 6-6c1.4-5.2 1.4-16.3 1.4-16.3s0-11.1-1.4-16.3z"/>'
  + '<path class="video-poster__play-mark" d="M45 24 27 14v20z"/></svg>';

function posterImageUrl(source) {
  if (!source || source.provider !== 'yt' || !YT_ID_RE.test(source.id || '')) return '';
  return 'https://i.ytimg.com/vi/' + source.id + '/hqdefault.jpg';
}

// env: {document, label, setTimeout, clearTimeout}; the page's globals
// otherwise. `label` is the button's name: an i18n message, painted with its
// key so a language switch redraws it, or plain text. Returns {el, remove} or
// null (no poster for this source).
function attachPoster(container, player, source, env) {
  env = env || {};
  var still = posterImageUrl(source);
  if (!still || !container || !player) return null;
  var doc = env.document || document;
  var setTimeoutFn = env.setTimeout || function (fn, ms) { return setTimeout(fn, ms); };
  var clearTimeoutFn = env.clearTimeout || function (id) { clearTimeout(id); };

  var el = doc.createElement('button');
  el.type = 'button';
  el.className = 'video-poster';
  if (env.label && typeof env.label.paintAttr === 'function') env.label.paintAttr(el, 'aria-label');
  else el.setAttribute('aria-label', env.label || 'Play video');
  var img = doc.createElement('img');
  img.alt = '';
  el.appendChild(img);
  var mark = doc.createElement('span');
  mark.className = 'video-poster__play';
  mark.innerHTML = POSTER_PLAY_SVG;
  el.appendChild(mark);
  container.appendChild(el);

  // The box takes the video's shape only once the player reports it; the
  // still and its button show from then, where they stay (components.css).
  function shaped() { el.setAttribute('data-shaped', ''); }
  try {
    var a = player.getAspect ? player.getAspect() : null;
    if (a && typeof a.then === 'function') a.then(shaped, shaped);
    else shaped();
  } catch (err) { shaped(); }

  var gone = false;
  var starting = false;
  var timer = null;
  var tries = 0;
  var stillShown = false;
  var stillTimer = null;
  function waitThenAskAgain(ms) {
    if (stillTimer !== null) clearTimeoutFn(stillTimer);
    stillTimer = setTimeoutFn(askAgain, ms);
  }
  function askForStill() {
    tries += 1;
    img.src = tries > 1 ? still + '?retry=' + (tries - 1) : still;
    waitThenAskAgain(POSTER_STILL_STALL_MS);
  }
  function askAgain() {
    stillTimer = null;
    if (gone || stillShown || tries >= POSTER_STILL_TRIES) return;
    askForStill();
  }
  function stillFailed() {
    if (gone || stillShown) return;
    if (tries >= POSTER_STILL_TRIES) {
      if (stillTimer !== null) { clearTimeoutFn(stillTimer); stillTimer = null; }
      return;
    }
    waitThenAskAgain(POSTER_STILL_RETRY_MS);
  }
  img.addEventListener('load', function () {
    var asked = tries;
    var decoded;
    try { decoded = img.decode ? img.decode() : null; } catch (err) { decoded = Promise.reject(err); }
    Promise.resolve(decoded).then(function () {
      if (gone || stillShown || asked !== tries) return;
      stillShown = true;
      if (stillTimer !== null) { clearTimeoutFn(stillTimer); stillTimer = null; }
      el.setAttribute('data-still', '');
    }, function () {
      if (asked === tries) stillFailed();
    });
  });
  img.addEventListener('error', stillFailed);
  askForStill();

  function remove() {
    if (gone) return;
    gone = true;
    if (timer !== null) { clearTimeoutFn(timer); timer = null; }
    if (stillTimer !== null) { clearTimeoutFn(stillTimer); stillTimer = null; }
    if (el.parentNode) el.parentNode.removeChild(el);
  }
  player.on('play', remove);
  // The still is the video's start; a frame from elsewhere in it is not.
  player.on('frame', remove);
  el.addEventListener('click', function (e) {
    if (e) { e.preventDefault(); e.stopPropagation(); }
    if (gone || starting) return;
    starting = true;
    el.setAttribute('data-state', 'starting');
    timer = setTimeoutFn(remove, POSTER_FALLBACK_MS);
    var r;
    try { r = player.play(); } catch (err) { remove(); return; }
    if (r && typeof r.then === 'function') r.then(null, remove);
  });
  return { el: el, remove: remove };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    VIMEO_SDK_URL: VIMEO_SDK_URL,
    YT_API_URL: YT_API_URL,
    YT_POLL_MS: YT_POLL_MS,
    YT_SEEK_JUMP_SEC: YT_SEEK_JUMP_SEC,
    YT_READY_TIMEOUT_MS: YT_READY_TIMEOUT_MS,
    YT_SEEK_HOLD_MS: YT_SEEK_HOLD_MS,
    VIMEO_PREVIEW_PARAMS: VIMEO_PREVIEW_PARAMS,
    PLAYER_ALLOW: PLAYER_ALLOW,
    isPlayableSource: isPlayableSource,
    vimeoEmbed: vimeoEmbed,
    embedUrl: embedUrl,
    parseAspect: parseAspect,
    loadProviderApi: loadProviderApi,
    createVideoPlayer: createVideoPlayer,
    POSTER_FALLBACK_MS: POSTER_FALLBACK_MS,
    POSTER_STILL_TRIES: POSTER_STILL_TRIES,
    POSTER_STILL_RETRY_MS: POSTER_STILL_RETRY_MS,
    POSTER_STILL_STALL_MS: POSTER_STILL_STALL_MS,
    posterImageUrl: posterImageUrl,
    attachPoster: attachPoster,
  };
}
