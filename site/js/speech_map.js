// The speech map: a recording from end to end in one strip under its player.
// The upper band is where whisper heard speech, the line below it where a
// subtitle is on screen, the ticks where the transcript's paragraphs begin.
//
// It draws what is there and marks nothing as missing: most speech without a
// subtitle is a puja's singing and ceremony around the subtitled talk.
var SpeechMap = (function() {
  var lib = typeof module !== 'undefined' && module.exports
    ? Object.assign({}, require('./preview_srt_parser'), require('./clip_time'))
    : window;

  // Whisper holds a word through the music after it, for half a minute at worst.
  var LONGEST_WORD_S = 2;
  // At two seconds a recording fell into 130 runs, too many to tell apart on
  // a phone; at four, into 46.
  var PAUSE_S = 4;
  var CUE_GAP_MS = 250;
  // Words in a second below which a run is drawn as sparse, and from which as
  // dense. A run counts as two seconds at least, or a lone word is the densest.
  var SPARSE_BELOW = 1;
  var DENSE_FROM = 1.5;
  var SHORTEST_RUN_S = 2;

  var STEP_S = 5;
  var PAGE_S = 60;
  var SEEK_LANDS_WITHIN_S = 1.5;
  var SEEK_LANDS_IN_MS = 2000;

  // A finger that rests this long, or slides this far, is looking for a place.
  // One that leaves sooner taps or scrolls the page, and the readout would only
  // flash under it.
  var HOLD_MS = 250;
  var SLIDE_PX = 6;

  // Rows of the drawing, 16 in all. The playhead takes every one of them; the
  // rest leave it two clear above and below to stand out in.
  var ROWS = 16;
  var SPEECH_ROWS = [2, 8];
  var CUE_ROWS = [9, 12];
  var TICK_ROWS = [12, 14];
  var DRAWING = '<svg class="speech-map__drawing" preserveAspectRatio="none" aria-hidden="true" focusable="false">'
    + '<path class="speech-map__speech" data-weight="sparse"/>'
    + '<path class="speech-map__speech" data-weight="medium"/>'
    + '<path class="speech-map__speech" data-weight="dense"/>'
    + '<path class="speech-map__subs"/>'
    + '<path class="speech-map__ticks"/>'
    + '</svg>'
    + '<span class="speech-map__pointer"></span>'
    + '<span class="speech-map__head"></span>'
    + '<div class="speech-map__tip"><span class="speech-map__time"></span><span class="speech-map__cue"></span></div>';

  function speechRuns(whisper) {
    var runs = [];
    var run = null;
    whisper.segments.forEach(function(segment) {
      (segment.words || []).forEach(function(word) {
        var end = Math.min(word.end, word.start + LONGEST_WORD_S);
        if (!run || word.start - run.end > PAUSE_S) {
          run = { start: word.start, end: end, words: 0 };
          runs.push(run);
        }
        run.end = Math.max(run.end, end);
        run.words++;
      });
    });
    return runs;
  }

  function cueSpans(cues) {
    var spans = [];
    var lastEndMs = -Infinity;
    cues.forEach(function(cue) {
      if (cue.startMs - lastEndMs > CUE_GAP_MS) spans.push({ start: cue.startMs / 1000 });
      lastEndMs = Math.max(lastEndMs, cue.endMs);
      spans[spans.length - 1].end = lastEndMs / 1000;
    });
    return spans;
  }

  function bandPath(spans, top, bottom) {
    return spans.map(function(span) {
      return 'M' + span.start + ' ' + top + 'H' + span.end + 'V' + bottom + 'H' + span.start + 'Z';
    }).join('');
  }

  function weightOf(run) {
    var density = run.words / Math.max(SHORTEST_RUN_S, run.end - run.start);
    return density < SPARSE_BELOW ? 'sparse' : density < DENSE_FROM ? 'medium' : 'dense';
  }

  function speechBands(runs, top, bottom) {
    var bands = {};
    ['sparse', 'medium', 'dense'].forEach(function(weight) {
      bands[weight] = bandPath(runs.filter(function(run) { return weightOf(run) === weight; }), top, bottom);
    });
    return bands;
  }

  function tickPath(timings, top, bottom) {
    return timings.filter(Boolean).map(function(timing) {
      return 'M' + timing.startMs / 1000 + ' ' + top + 'V' + bottom;
    }).join('');
  }

  function extent(playerLength, runs, spans) {
    if (playerLength > 0) return playerLength;
    return runs.concat(spans).reduce(function(longest, span) { return Math.max(longest, span.end); }, 0);
  }

  function clamp(value, max) { return Math.max(0, Math.min(max, value)); }

  function timeAtX(x, box, length) {
    return clamp((x - box.left) / box.width * length, length);
  }

  // Where a key moves the playhead to, or null for a key that is not the map's.
  function keyTarget(key, from, length) {
    var targets = {
      ArrowRight: from + STEP_S, ArrowUp: from + STEP_S,
      ArrowLeft: from - STEP_S, ArrowDown: from - STEP_S,
      PageUp: from + PAGE_S, PageDown: from - PAGE_S,
      Home: 0, End: length,
    };
    return targets.hasOwnProperty(key) ? clamp(targets[key], length) : null;
  }

  // The player goes on telling the old time until a seek has landed; followed
  // then, the playhead would jump back and forth. sent: {to, at}, or null.
  function heldTime(told, sent, now) {
    if (!sent || now - sent.at > SEEK_LANDS_IN_MS) return told;
    return Math.abs(told - sent.to) <= SEEK_LANDS_WITHIN_S ? told : sent.to;
  }

  function clock(sec) {
    return lib.formatClipTime(Math.floor(sec) * 1000, { trimZeroMs: true });
  }

  // deps:
  //   host — the map's element in the page: a slider, `hidden` until there is a
  //     recording to show.
  //   window — setTimeout, clearTimeout, performance.now().
  //   t(key, args) — the i18n message for a key.
  //   recording() — a name for the recording to show, or '' for none.
  //   heard() — a promise of what whisper heard in it, its whisper.json.
  //   cues() — its subtitles, or null while they are not known.
  //   cueText(i) — the text of one as the page shows it.
  //   paragraphs(cues) — a promise of the paragraphs' timings by those cues.
  //   now(), length() — where the player is and how long the recording is, in
  //     seconds; no length until the player has one.
  //   seek(sec) — takes the player there.
  // The page calls refresh() whenever any of these may have changed, up to every
  // frame, and giveUp() where it could not get the subtitles.
  function create(deps) {
    var host = deps.host;
    var win = deps.window;
    host.innerHTML = DRAWING;
    function part(name) { return host.querySelector('.speech-map__' + name); }
    var drawing = part('drawing');
    var speech = {
      sparse: part('speech[data-weight="sparse"]'),
      medium: part('speech[data-weight="medium"]'),
      dense: part('speech[data-weight="dense"]'),
    };
    var subs = part('subs');
    var ticks = part('ticks');
    var pointer = part('pointer');
    var head = part('head');
    var tip = part('tip');

    var shown = null;
    var press = null;

    function draw(cues, runs) {
      var bands = speechBands(runs, SPEECH_ROWS[0], SPEECH_ROWS[1]);
      Object.keys(bands).forEach(function(weight) { speech[weight].setAttribute('d', bands[weight]); });
      subs.setAttribute('d', bandPath(cueSpans(cues), CUE_ROWS[0], CUE_ROWS[1]));
      ticks.setAttribute('d', '');
    }

    function open(name) {
      var mine = shown = { name: name, runs: null, cues: null, spans: [], length: 0, sent: null, place: '', said: '' };
      draw([], []);
      host.hidden = false;
      deps.heard().then(function(whisper) {
        if (shown !== mine) return;
        mine.runs = speechRuns(whisper);
        refresh();
      }).catch(function(err) {
        console.warn('no speech map without what whisper heard:', err);
        if (shown === mine) giveUp();
      });
    }

    // Something it draws from could not be had, and an empty band would say that
    // nobody speaks. The map is back once it can be drawn, or is opened anew.
    function giveUp() {
      drop();
      host.hidden = true;
    }

    function close() {
      giveUp();
      shown = null;
    }

    function drawKnown() {
      var mine = shown;
      var cues = deps.cues();
      // Until both are known: speech alone would read as speech without subtitles.
      if (!mine.runs || !cues || cues === mine.cues) return;
      mine.cues = cues;
      mine.spans = cueSpans(cues);
      draw(cues, mine.runs);
      host.hidden = false;
      deps.paragraphs(cues).then(function(timings) {
        if (shown === mine && mine.cues === cues) ticks.setAttribute('d', tickPath(timings, TICK_ROWS[0], TICK_ROWS[1]));
      }).catch(function(err) { console.warn('the speech map goes without the paragraphs:', err); });
    }

    function measure() {
      var length = extent(deps.length(), shown.runs || [], shown.spans);
      if (length === shown.length) return;
      shown.length = length;
      drawing.setAttribute('viewBox', '0 0 ' + length + ' ' + ROWS);
    }

    function percent(sec) {
      return (shown.length ? sec / shown.length * 100 : 0).toFixed(2) + '%';
    }

    function playedTo() {
      var told = deps.now();
      var at = heldTime(told, shown.sent, win.performance.now());
      if (at === told) shown.sent = null;
      return clamp(at, shown.length);
    }

    function moveHead(at) {
      var place = percent(at);
      if (place === shown.place) return;
      shown.place = place;
      head.style.setProperty('--at', place);
    }

    function say(at) {
      var second = Math.floor(at);
      var total = Math.round(shown.length);
      var said = second + '/' + total;
      if (said === shown.said) return;
      shown.said = said;
      host.setAttribute('aria-valuemax', total);
      host.setAttribute('aria-valuenow', second);
      deps.t('speech_map.value', { now: clock(at), total: clock(total) }).paintAttr(host, 'aria-valuetext');
    }

    function refresh() {
      var name = deps.recording();
      if (name !== (shown ? shown.name : '')) {
        if (shown) close();
        if (name) open(name);
      }
      if (!shown) return;
      drawKnown();
      if (host.hidden) return;
      measure();
      var at = playedTo();
      moveHead(at);
      say(at);
    }

    function read(x) {
      if (!shown || !shown.length) return;
      var box = host.getBoundingClientRect();
      var at = timeAtX(x, box, shown.length);
      var i = lib.findActiveSubtitleIdx(shown.cues || [], Math.round(at * 1000));
      pointer.style.setProperty('--at', percent(at));
      pointer.hidden = false;
      part('time').textContent = clock(at);
      part('cue').textContent = i === -1 ? '' : deps.cueText(i);
      tip.hidden = false;
      var half = tip.offsetWidth / 2;
      tip.style.left = Math.max(half, Math.min(box.width - half, x - box.left)) + 'px';
    }

    function unread() {
      pointer.hidden = true;
      tip.hidden = true;
    }

    function seek(to) {
      shown.sent = { to: to, at: win.performance.now() };
      deps.seek(to);
      refresh();
    }

    // Ends the press, if there is one, with nothing chosen.
    function drop() {
      unread();
      if (!press) return;
      win.clearTimeout(press.timer);
      if (host.hasPointerCapture(press.id)) host.releasePointerCapture(press.id);
      press = null;
    }

    function keep(e) {
      e.preventDefault();
      e.stopPropagation();
    }

    host.addEventListener('pointerdown', function(e) {
      if (e.button !== 0 || press || !shown || !shown.length) return;
      press = { id: e.pointerId, isTouch: e.pointerType === 'touch', from: e.clientX, x: e.clientX };
      press.isReading = !press.isTouch;
      host.setPointerCapture(e.pointerId);
      if (press.isReading) { read(e.clientX); return; }
      press.timer = win.setTimeout(function() {
        press.isReading = true;
        read(press.x);
      }, HOLD_MS);
    });
    host.addEventListener('pointermove', function(e) {
      if (!press) {
        if (e.pointerType !== 'touch') read(e.clientX);
        return;
      }
      if (e.pointerId !== press.id) return;
      press.x = e.clientX;
      if (Math.abs(e.clientX - press.from) > SLIDE_PX) press.isReading = true;
      if (press.isReading) read(e.clientX);
    });
    host.addEventListener('pointerup', function(e) {
      if (!press || e.pointerId !== press.id) return;
      var isTouch = press.isTouch;
      drop();
      seek(timeAtX(e.clientX, host.getBoundingClientRect(), shown.length));
      if (!isTouch) read(e.clientX);
    });
    // The browser took the touch for a scroll, or the pointer is gone: the place
    // under it was never chosen.
    ['pointercancel', 'lostpointercapture'].forEach(function(type) {
      host.addEventListener(type, function(e) { if (press && e.pointerId === press.id) drop(); });
    });
    host.addEventListener('pointerleave', function() { if (!press) unread(); });
    // The keys are the page's again once a press is over: PageDown is how one
    // reads on. Focus the keyboard brought stays, and the browser tells the two
    // apart. A click is the last a press sends, a tap's focus coming after it.
    host.addEventListener('click', function() { if (!host.matches(':focus-visible')) host.blur(); });
    // A long press is how a finger reads the map, and Android answers one with a menu.
    host.addEventListener('contextmenu', function(e) { if (press && press.isTouch) e.preventDefault(); });
    host.addEventListener('keydown', function(e) {
      if (e.ctrlKey || e.metaKey || e.altKey || !shown || !shown.length) return;
      if (e.key === 'Escape' && press) { keep(e); drop(); return; }
      var to = keyTarget(e.key, playedTo(), shown.length);
      if (to === null) return;
      // The page steps the player on the same arrows: one press would seek twice.
      keep(e);
      seek(to);
    });

    unread();
    return { refresh: refresh, giveUp: giveUp };
  }

  return {
    create: create,
    speechRuns: speechRuns,
    cueSpans: cueSpans,
    bandPath: bandPath,
    speechBands: speechBands,
    tickPath: tickPath,
    extent: extent,
    timeAtX: timeAtX,
    keyTarget: keyTarget,
    heldTime: heldTime,
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = SpeechMap;
}
