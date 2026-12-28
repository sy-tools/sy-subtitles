// Transcript-mode video sync: where in the transcript each subtitle block is
// said, and so which stretch of the video each paragraph is spoken in.
//
// The subtitles are cut out of the transcript, so a block's text is a verbatim
// run of it — while a paragraph need not be in the subtitles at all (a title
// line, a remark, the puja after the talk, the part another video carries).
// So the block is what gets looked up, and a paragraph's time is read off the
// blocks that landed in it. Looking the paragraph up instead means guessing
// from its first and last words whether it is there, and one wrong guess moves
// every paragraph after it.
(function (root) {
  'use strict';

  function wordsOf(s) {
    return Array.from(String(s || '').matchAll(/[\p{L}\p{N}]+/gu));
  }

  function normalize(s) {
    return wordsOf(s).map(function(word) { return word[0].toLowerCase(); }).join(' ');
  }

  // The paragraphs as one string, every word fenced by single spaces — so a
  // text searched as ' text ' can only be found on whole words. `words` keeps
  // where each one starts in that string, and where it stands in its paragraph
  // as written.
  function flattenParagraphs(paragraphs) {
    var text = ' ';
    var words = [];
    paragraphs.forEach(function(paragraph, p) {
      wordsOf(paragraph).forEach(function(word) {
        words.push({ at: text.length, para: p, from: word.index, to: word.index + word[0].length });
        text += word[0].toLowerCase() + ' ';
      });
    });
    return { text: text, words: words };
  }

  // The index of the word that holds the character at `pos`.
  function wordAt(flat, pos) {
    var lo = 0, hi = flat.words.length - 1;
    while (lo < hi) {
      var mid = (lo + hi + 1) >> 1;
      if (flat.words[mid].at <= pos) lo = mid; else hi = mid - 1;
    }
    return lo;
  }

  function indexesOfLongestStrictlyIncreasingRun(values) {
    var tails = [];
    var before = [];
    for (var i = 0; i < values.length; i++) {
      var lo = 0, hi = tails.length;
      while (lo < hi) {
        var mid = (lo + hi) >> 1;
        if (values[tails[mid]] < values[i]) lo = mid + 1; else hi = mid;
      }
      before[i] = lo > 0 ? tails[lo - 1] : -1;
      tails[lo] = i;
    }
    var run = [];
    for (var k = tails.length ? tails[tails.length - 1] : -1; k !== -1; k = before[k]) run.push(k);
    return run.reverse();
  }

  // A text the transcript holds exactly once can only be there. Taken together
  // those must also run in the transcript's order: one that does not is a
  // stray, and the longest run that agrees is kept.
  function placeUniqueTexts(flat, texts, at) {
    var blocks = [];
    var positions = [];
    texts.forEach(function(text, b) {
      if (!text) return;
      var needle = ' ' + text + ' ';
      var first = flat.text.indexOf(needle);
      if (first === -1 || flat.text.indexOf(needle, first + 1) !== -1) return;
      blocks.push(b);
      positions.push(first + 1);
    });
    indexesOfLongestStrictlyIncreasingRun(positions).forEach(function(i) { at[blocks[i]] = positions[i]; });
  }

  // Stretches of blocks with no place yet, each with the room the transcript
  // has for it: `from` is where a text following the placed block before it
  // would start, `to` the space in front of the placed block after it.
  //
  // A run at either end of the subtitles has a placed block on one side only.
  // Its other side is open: the transcript goes on there through text this
  // video may not carry, so its first or last words are no place to look. Only
  // when nothing is placed at all do the transcript's own ends stand in.
  function unplacedRuns(flat, texts, at) {
    var runs = [];
    var b = 0;
    while (b < texts.length) {
      if (at[b] !== -1) { b++; continue; }
      var first = b;
      while (b < texts.length && at[b] === -1) b++;
      runs.push({
        first: first,
        last: b - 1,
        from: first > 0 ? at[first - 1] + texts[first - 1].length + 1 : 1,
        to: b < texts.length ? at[b] - 1 : flat.text.length - 1,
        closedBefore: first > 0 || b === texts.length,
        closedAfter: b < texts.length || first === 0,
      });
    }
    return runs;
  }

  // A text the transcript holds several times ("Yes.") says nothing by itself;
  // its place is next to a neighbour whose place is known. Each run is walked
  // inwards from its closed ends, and never past the block on the other side.
  function placeNextToPlaced(flat, texts, at) {
    unplacedRuns(flat, texts, at).forEach(function(run) {
      var from = run.from, to = run.to;
      var i = run.first;
      for (; run.closedBefore && i <= run.last; i++) {
        if (!texts[i]) continue;
        if (from + texts[i].length > to || !flat.text.startsWith(texts[i] + ' ', from)) break;
        at[i] = from;
        from += texts[i].length + 1;
      }
      for (var j = run.last; run.closedAfter && j >= i; j--) {
        if (!texts[j]) continue;
        var start = to - texts[j].length;
        if (start < from || !flat.text.startsWith(' ' + texts[j], start - 1)) break;
        at[j] = start;
        to = start - 1;
      }
    });
  }

  // For each word of `ours`, the index of the word of `theirs` it pairs with
  // in a longest common subsequence of the two, or -1. The heaviest one, where
  // `weigh` tells what a word weighs.
  function pairWords(theirs, ours, weigh) {
    var width = ours.length + 1;
    // The table is as large as the two lists multiplied, so a cell is as small as the sums let it be.
    var most = ours.reduce(function(sum, word) { return sum + (weigh ? weigh(word) : 1); }, 0);
    var longest = new (most > 0xFFFF ? Uint32Array : Uint16Array)((theirs.length + 1) * width);
    for (var i = 1; i <= theirs.length; i++) {
      for (var j = 1; j <= ours.length; j++) {
        longest[i * width + j] = theirs[i - 1] === ours[j - 1]
          ? longest[(i - 1) * width + j - 1] + (weigh ? weigh(ours[j - 1]) : 1)
          : Math.max(longest[(i - 1) * width + j], longest[i * width + j - 1]);
      }
    }
    var pairs = ours.map(function() { return -1; });
    i = theirs.length;
    j = ours.length;
    while (i > 0 && j > 0) {
      if (theirs[i - 1] === ours[j - 1]) { pairs[j - 1] = i - 1; i--; j--; }
      else if (longest[(i - 1) * width + j] >= longest[i * width + j - 1]) i--;
      else j--;
    }
    return pairs;
  }

  // How many transcript words a run of blocks may step over on its way to a
  // placed neighbour: a remark the subtitles leave out sits between two blocks
  // or inside one, and this is the longest such remark still looked past.
  var REMARK_WORDS = 20;
  // The alignment table is words x words; a run too long for this many cells
  // is subtitles that were never cut from this transcript, and stays untimed.
  var ALIGN_CELLS_MAX = 1000000;

  // The transcript words a run can belong to: up to `reach` of them inwards
  // from each closed end of its room.
  function wordsBesideNeighbours(flat, run, reach) {
    var words = [];
    var at = [];
    var pos = run.from;
    flat.text.slice(run.from, run.to).split(' ').forEach(function(word) {
      if (word) { words.push(word); at.push(pos); }
      pos += word.length + 1;
    });
    if (run.closedBefore && run.closedAfter && words.length <= 2 * reach) return { words: words, at: at };
    var keep = function(list) {
      return (run.closedBefore ? list.slice(0, reach) : [])
        .concat(run.closedAfter ? list.slice(-reach) : []);
    };
    return { words: keep(words), at: keep(at) };
  }

  // A block still unplaced was reworded, or has a remark the subtitles leave
  // out in the middle of it. It lies between its placed neighbours all the
  // same, so the run's words are paired with the transcript's words beside
  // them. Shared words alone prove nothing — any two stretches of a talk share
  // some — so a run counts only if most of its words pair up, and a block in
  // it only if most of its own do; the block then stands, in each paragraph
  // that holds any of those words, from the first of them to the last.
  function placeLeftovers(flat, texts, at, places) {
    unplacedRuns(flat, texts, at).forEach(function(run) {
      var ours = [];
      var owner = [];
      for (var b = run.first; b <= run.last; b++) {
        if (!texts[b]) continue;
        texts[b].split(' ').forEach(function(word) { ours.push(word); owner.push(b); });
      }
      var theirs = wordsBesideNeighbours(flat, run, ours.length + REMARK_WORDS);
      var cells = ours.length * theirs.words.length;
      if (!cells || cells > ALIGN_CELLS_MAX) return;

      var pairs = pairWords(theirs.words, ours);
      var paired = 0;
      var found = {};
      var total = {};
      owner.forEach(function(b, w) {
        total[b] = (total[b] || 0) + 1;
        if (pairs[w] === -1) return;
        found[b] = (found[b] || 0) + 1;
        paired++;
      });
      if (paired * 2 <= ours.length) return;
      owner.forEach(function(b, w) {
        if (pairs[w] !== -1 && found[b] * 2 > total[b]) reach(flat, places[b], wordAt(flat, theirs.at[pairs[w]]));
      });
    });
  }

  // A place is the stretch of words a block takes in each paragraph it has any
  // in: this extends it to the next one.
  function reach(flat, place, word) {
    var para = flat.words[word].para;
    var stretch = place[place.length - 1];
    if (stretch && stretch.para === para) stretch.last = word;
    else place.push({ para: para, first: word, last: word });
  }

  // For each block, its place, empty where it has none.
  function placeBlocks(flat, srtBlocks) {
    var texts = srtBlocks.map(function(block) { return normalize(block.text); });
    // Where each block's text starts in the flattened transcript, or -1.
    var at = texts.map(function() { return -1; });
    if (flat.words.length) {
      placeUniqueTexts(flat, texts, at);
      placeNextToPlaced(flat, texts, at);
    }
    var places = texts.map(function(text, b) {
      var place = [];
      if (at[b] === -1) return place;
      var last = wordAt(flat, at[b] + text.length - 1);
      for (var word = wordAt(flat, at[b]); word <= last; word++) reach(flat, place, word);
      return place;
    });
    if (flat.words.length) placeLeftovers(flat, texts, at, places);
    return places;
  }

  // Returns an array the same length as `paragraphs`: `{startMs, endMs}` — from
  // the start of the first block in the paragraph to the end of the last — or
  // `null` when no block landed in it (the paragraph stays click-inert). No
  // time is ever interpolated: a paragraph has the times of its own blocks or
  // none.
  function matchParagraphsToSrt(paragraphs, srtBlocks) {
    var flat = flattenParagraphs(paragraphs);
    var results = paragraphs.map(function() { return null; });
    placeBlocks(flat, srtBlocks).forEach(function(place, b) {
      var block = srtBlocks[b];
      place.forEach(function(stretch) {
        var p = stretch.para;
        var span = results[p] || (results[p] = { startMs: block.startMs, endMs: block.endMs });
        span.startMs = Math.min(span.startMs, block.startMs);
        span.endMs = Math.max(span.endMs, block.endMs);
      });
    });
    return results;
  }

  // A mark that stops short of a comma or a closing quote looks broken.
  var TOUCHING = /[^\s\p{L}\p{N}]/u;

  // For each block, the characters it is said at: `{para, from, to}`, one per
  // paragraph it runs through, none where it has no place.
  function placeSubtitles(paragraphs, srtBlocks) {
    var flat = flattenParagraphs(paragraphs);
    return placeBlocks(flat, srtBlocks).map(function(place) {
      return place.map(function(stretch) {
        var text = paragraphs[stretch.para];
        var from = flat.words[stretch.first].from, to = flat.words[stretch.last].to;
        while (from > 0 && TOUCHING.test(text[from - 1])) from--;
        while (to < text.length && TOUCHING.test(text[to])) to++;
        return { para: stretch.para, from: from, to: to };
      });
    });
  }

  // The last words often trail the subtitle off the screen, so a block is being
  // said for this long after it ends, unless the next has started. Past that
  // nobody is saying it, however long the music or the silence before the next.
  var TRAIL_MS = 2000;

  // Where the voice is at `ms`, by the places of placeSubtitles(): that of the
  // last block begun that has one, and whether the voice is saying it now.
  function voiceAt(srtBlocks, places, ms) {
    var next = srtBlocks.findIndex(function(block) { return block.startMs > ms; });
    var last = (next === -1 ? srtBlocks.length : next) - 1;
    var placed = last;
    while (placed >= 0 && !places[placed].length) placed--;
    if (placed < 0) return { place: [], speaking: false };
    return { place: places[placed], speaking: placed === last && ms < srtBlocks[last].endMs + TRAIL_MS };
  }

  // What whisper heard, cut into words the way the transcript is; each piece of
  // one it holds together ("that's") has the time of the whole.
  function heardWords(whisper) {
    var heard = [];
    whisper.segments.forEach(function(segment) {
      (segment.words || []).forEach(function(said) {
        wordsOf(said.word).forEach(function(word) {
          heard.push({
            word: word[0].toLowerCase(),
            startMs: Math.round(said.start * 1000),
            endMs: Math.round(said.end * 1000),
          });
        });
      });
    });
    return heard;
  }

  // Played from the very moment it starts, a word is heard with its start cut.
  var LEAD_IN_MS = 150;
  // How far around a word's own subtitle the text is paired with what whisper
  // heard. The subtitle alone is too short to tell its own "you" from the next
  // one's, and some videos' subtitles run seconds off the voice for minutes on
  // end. Further off, the same words are said again.
  var PAIRED_WITHIN_MS = 10000;

  // When to play from to hear the word at character `at` of paragraph `para`,
  // or null in a paragraph the video does not carry. `places` are
  // placeSubtitles' of the same paragraphs and blocks.
  //
  // Whisper hears some words otherwise than they are written, and a time guessed
  // from a word's place in its subtitle is off by a third of a second as a rule
  // and by two at times. So such a word is played from the nearest one before it
  // in its subtitle that both have, or else from the subtitle's start.
  function wordStartMs(paragraphs, srtBlocks, places, heard, para, at) {
    var own = -1;
    places.forEach(function(place, b) {
      place.forEach(function(span) {
        if (span.para === para && (own === -1 || span.from <= at)) own = b;
      });
    });
    if (own === -1) return null;

    var fromMs = srtBlocks[own].startMs - PAIRED_WITHIN_MS;
    var toMs = srtBlocks[own].endMs + PAIRED_WITHIN_MS;
    var isNear = function(said) { return said.endMs > fromMs && said.startMs < toMs; };
    var written = [];
    var ownFrom = 0, upTo = 0;
    srtBlocks.forEach(function(block, b) {
      if (!isNear(block)) return;
      if (b === own) ownFrom = upTo = written.length;
      places[b].forEach(function(span) {
        wordsOf(paragraphs[span.para].slice(span.from, span.to)).forEach(function(word) {
          written.push(word[0].toLowerCase());
          var reached = span.para < para || (span.para === para && span.from + word.index <= at);
          if (b === own && reached) upTo = written.length;
        });
      });
    });
    var near = heard.filter(isNear);
    var pairs = pairWords(near.map(function(word) { return word.word; }), written);
    while (upTo > ownFrom && pairs[upTo - 1] === -1) upTo--;
    return upTo > ownFrom ? Math.max(0, near[pairs[upTo - 1]].startMs - LEAD_IN_MS) : srtBlocks[own].startMs;
  }

  var api = {
    matchParagraphsToSrt: matchParagraphsToSrt,
    placeSubtitles: placeSubtitles,
    voiceAt: voiceAt,
    heardWords: heardWords,
    wordStartMs: wordStartMs,
    pairWords: pairWords,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else Object.keys(api).forEach(function (name) { root[name] = api[name]; });
})(typeof window !== 'undefined' ? window : this);
