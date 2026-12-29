// Mock YouTube IFrame API for tests: stands in for https://www.youtube.com/iframe_api
// (the E2E suites route that URL here) and for window.YT in the Node unit tests.
//
// It exposes the same TEST HANDLE as tests/fixtures/mock_vimeo_player.js —
// window._vimeoPlayer, window.__mockPlayers, _setTime, _setMediaDuration,
// _fire, _currentTime, _paused, play(), pause() — so an E2E suite drives
// either provider with the same calls. Like the real API, time does not flow
// by itself and nothing reports it: the SPA's adapter (site/js/video_player.js)
// polls getCurrentTime()/getDuration() and synthesises timeupdate, seeked and
// durationchange from what it reads.
(function (win) {
  var STATE = { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 };
  var later = win.setTimeout ? win.setTimeout.bind(win) : setTimeout;
  // The real widget posts a command to its iframe, which destroy() has
  // dropped: www-widgetapi.js sendMessage then reads null.src and throws.
  function alive(player) {
    if (player._destroyed) throw new TypeError("Cannot read properties of null (reading 'src')");
  }

  function Player(element, options) {
    if (win.__mockPlayerThrows) throw new Error('mock: the API could not build a player');
    this._events = (options && options.events) || {};
    this._currentTime = 0;
    // getDuration() before playback loads the media answers the metadata
    // length rounded to whole seconds, as the real one does (measured
    // 2026-11-23: 371, then 370.2654 once playing).
    this._duration = 3600;
    this._state = STATE.UNSTARTED;
    this._rate = 1;
    this._unloaded = [];
    this._muted = false;
    // Whether the sound was off at each start of playback, in order.
    this._startsMuted = [];
    this._destroyed = false;
    this._src = element && element.getAttribute ? element.getAttribute('src') : null;
    // What the page let the player do, read before the element is swapped out.
    this._allow = element && element.getAttribute ? element.getAttribute('allow') : null;
    this._allowFullscreen = element ? !!element.allowFullscreen : null;
    if (typeof document !== 'undefined' && element && element.parentNode) {
      var div = document.createElement('div');
      div.id = 'mock-player';
      div.style.cssText = 'width:100%;height:100%;min-height:40px;background:#222;display:flex;align-items:center;justify-content:center;color:#666;font-size:14px;';
      div.textContent = 'Mock YouTube Player';
      element.parentNode.replaceChild(div, element);
      this._el = div;
    }
    win._vimeoPlayer = this;
    (win.__mockPlayers = win.__mockPlayers || []).push(this);
    var self = this;
    if (!win.__mockReadyHeld) {
      later(function () { self._settleReady(!win.__mockReadyReject); }, 0);
    }
  }
  Player.prototype = {
    // A test holding ready (window.__mockReadyHeld) settles it itself.
    _settleReady: function (ok) {
      if (ok) { if (this._events.onReady) this._events.onReady({ target: this }); }
      else if (this._events.onError) this._events.onError({ target: this, data: 150 });
    },
    // Measured in the real embed (2026-12-05, Firefox, Chromium and WebKit),
    // where YouTube shows captions by default (window.__ccDefaultOn /
    // player.__ccDefaultOn): the captions module loads a moment into EVERY
    // start, showing what YouTube has stored for the viewer
    // (yt-player-caption-persistence, in the embed's own storage) or, with
    // nothing stored, the default. unloadModule made at a start keeps only
    // that start's load off and stores nothing; a start paused at once loads
    // nothing. Turning the track off (setOption track {}) or on (the CC
    // button: _toggleCaptions) is stored, and every later start follows it.
    // The store is the embed's, so every player of the page reads the same
    // one (window.__ccStored).
    _captionsOn: false,
    _toggleCaptions: function (on) {
      win.__ccStored = !!on;
      this._captionsOn = !!on;
    },
    _stateTo: function (s) {
      if (s === STATE.PLAYING && this._state !== STATE.PLAYING) {
        this._captionsSuppressed = false;
        var self = this;
        later(function () {
          if (self._destroyed || self._state !== STATE.PLAYING || self._captionsSuppressed) return;
          self._captionsOn = typeof win.__ccStored === 'boolean'
            ? win.__ccStored
            : !!(self.__ccDefaultOn || win.__ccDefaultOn);
        }, 0);
      }
      if (s === STATE.PLAYING && this._state !== STATE.PLAYING) this._startsMuted.push(this._muted);
      this._state = s;
      if (this._events.onStateChange) this._events.onStateChange({ target: this, data: s });
    },
    getCurrentTime: function () { return this._currentTime; },
    getDuration: function () { return this._duration; },
    getPlayerState: function () { return this._state; },
    getPlaybackRate: function () { return this._rate; },
    setPlaybackRate: function (r) {
      this._rate = r;
      if (this._events.onPlaybackRateChange) this._events.onPlaybackRateChange({ target: this, data: r });
    },
    // Measured in the real embed (2026-11-23): a seek from any state but
    // playing or paused STARTS playback — cued/unstarted -> buffering ->
    // playing about 0.6 s later, ended -> playing at once — where Vimeo's
    // setCurrentTime never does. A pauseVideo() issued before that start
    // cancels it. window.__seekNeverStarts / player.__seekNeverStarts stands
    // for a browser that blocks the start (autoplay policy).
    seekTo: function (sec) {
      alive(this);
      this._currentTime = sec;
      if (this._state === STATE.PLAYING || this._state === STATE.PAUSED) return;
      if (this.__seekNeverStarts || win.__seekNeverStarts) return;
      var self = this;
      this._seekStart = (this._seekStart || 0) + 1;
      var mine = this._seekStart;
      later(function () {
        if (self._destroyed || self._seekStart !== mine) return;
        if (self._state === STATE.PLAYING || self._state === STATE.PAUSED) return;
        self._stateTo(STATE.BUFFERING);
        self._stateTo(STATE.PLAYING);
      }, 0);
    },
    playVideo: function () {
      alive(this);
      this._seekStart = (this._seekStart || 0) + 1;
      if (this._state !== STATE.PLAYING) this._stateTo(STATE.PLAYING);
    },
    pauseVideo: function () {
      alive(this);
      this._seekStart = (this._seekStart || 0) + 1;
      if (this._state === STATE.PLAYING) this._stateTo(STATE.PAUSED);
    },
    isMuted: function () { return this._muted; },
    mute: function () { alive(this); this._muted = true; },
    unMute: function () { alive(this); this._muted = false; },
    unloadModule: function (name) {
      this._unloaded.push(name);
      if (name === 'captions') { this._captionsSuppressed = true; this._captionsOn = false; }
    },
    setOption: function (module, option, value) {
      alive(this);
      if (module === 'captions' && option === 'track') this._toggleCaptions(!!(value && value.languageCode));
    },
    getIframe: function () { return this._el || null; },
    destroy: function () { this._destroyed = true; },
    // --- test handle, shared with the Vimeo mock ---
    play: function () { this.playVideo(); },
    pause: function () { this.pauseVideo(); },
    get _paused() { return this._state !== STATE.PLAYING; },
    set _paused(v) { this._state = v ? STATE.PAUSED : STATE.PLAYING; },
    _setTime: function (seconds) { this._currentTime = seconds; },
    _setMediaDuration: function (seconds) { this._duration = seconds; },
    _fire: function (event, data) {
      if (event === 'play') this._stateTo(STATE.PLAYING);
      else if (event === 'pause') this._stateTo(STATE.PAUSED);
      else if (event === 'ended') this._stateTo(STATE.ENDED);
      else if (event === 'playbackratechange') this.setPlaybackRate((data && data.playbackRate) || 1);
      else if (event === 'durationchange') this._duration = data.duration;
      else if (event === 'timeupdate') this._currentTime = data.seconds;
    },
  };

  win.YT = { Player: Player, PlayerState: STATE };
  // The real script calls this once the API is ready.
  if (typeof win.onYouTubeIframeAPIReady === 'function') {
    later(function () { win.onYouTubeIframeAPIReady(); }, 0);
  }
})(typeof window !== 'undefined' ? window : globalThis);
