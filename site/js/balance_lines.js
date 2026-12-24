// Where a subtitle's lines break: as many lines as the layout made, the breaks
// moved so the lines come out even and fall where the sentence allows.
//
// The page and the burned video must choose the same breaks, so one module
// chooses for both: tools/balance_lines.py runs this very file under node.
// For the same reason no width is measured to choose them. Widths are whole
// font units from subtitle_advances.js, and all a layout hands over is where
// its lines break and how wide a line may be.
(function (root) {
  'use strict';

  var ADVANCES = (typeof require !== 'undefined' && typeof module !== 'undefined')
    ? require('./subtitle_advances')
    : SUBTITLE_ADVANCES;

  // Ukrainian typography's say in the choice.
  //   weakEnd  words that belong to what follows: a line should not end on one
  //   noStart  tokens that belong to what came before: a line should not begin
  //            with one (the dash, and the particles that lean back)
  // The *Em numbers say what a break is worth, as the unevenness it may cost
  // or save: lines of widths a and b cost a*a + b*b, so two layouts whose
  // lines differ by d in length differ by d*d/2. A line ends on a weakEnd word
  // only where avoiding it would leave the lines more than weakEm apart. A
  // break after a comma, a colon or a dash is taken while it leaves them less
  // than clauseEm apart; one after the end of a sentence, less than
  // sentenceEm. The widest line of a default-size subtitle is about 21 em.
  var RULES = {
    weakEnd: ['а', 'або', 'але', 'без', 'біля', 'бо', 'в', 'від', 'для', 'до', 'з', 'за', 'зі', 'із',
      'і', 'й', 'коли', 'крім', 'між', 'на', 'над', 'не', 'ні', 'о', 'об', 'перед', 'під', 'по', 'при',
      'про', 'серед', 'та', 'у', 'хай', 'нехай', 'хоч', 'через', 'чи', 'що', 'щоб', 'щодо', 'як', 'якщо',
      'шрі'],
    noStart: ['–', '—', '-', 'ж', 'же', 'б', 'би'],
    weakEm: 6,
    clauseEm: 13,
    sentenceEm: 15,
  };

  function worth(em) {
    var apart = em * ADVANCES.unitsPerEm;
    return apart * apart / 2;
  }
  var WEAK = worth(RULES.weakEm);
  var CLAUSE = worth(RULES.clauseEm);
  var SENTENCE = worth(RULES.sentenceEm);
  // More than any layout of a subtitle costs, so a break that should never be
  // made is still made where there is no other.
  var NEVER = 1e11;

  var OPENING = /^[«„“"'(\[]+/;
  var CLOSING = /[»”"')\]]+$/;
  var HAS_LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

  function wordWidth(word) {
    var width = 0;
    for (var ch of word) {
      // Drawn from another font, at a width the table cannot know.
      if (!(ch in ADVANCES.glyphs)) return NaN;
      width += ADVANCES.glyphs[ch];
    }
    return width;
  }

  function textWidth(text) {
    var words = text.split(' ');
    return words.map(wordWidth).reduce(function (a, b) { return a + b; }, 0) + ADVANCES.space * (words.length - 1);
  }

  // What starting a line with words[at] costs, or earns when negative.
  function breakCost(words, at) {
    var next = words[at];
    if (RULES.noStart.indexOf(next.toLowerCase()) !== -1 || !HAS_LETTER_OR_DIGIT.test(next)) return NEVER;
    var prev = words[at - 1];
    if (RULES.weakEnd.indexOf(prev.replace(OPENING, '').toLowerCase()) !== -1) return WEAK;
    if (prev === '–' || prev === '—') return -CLAUSE;
    var last = prev.replace(CLOSING, '').slice(-1);
    if (last && '.!?…'.indexOf(last) !== -1) return -SENTENCE;
    if (last && ',;:'.indexOf(last) !== -1) return -CLAUSE;
    return 0;
  }

  function earlier(a, b) {
    for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i];
    return false;
  }

  // `starts` is the index of the first word of each line a layout made, and
  // `limit` how wide a line may be, in font units. The answer has as many
  // lines; among equally good ones the shorter line goes on top.
  //
  // No line of the answer is wider than the limit by the table. The table
  // counts no kerning, so a line can really take a hair more or less than it
  // says, which is why both layouts then break at these breaks alone and
  // never wrap again (.fs-text--set on the page, \N in the burn), and why the
  // limit they hand over stops short of the text's margin. Where the table
  // can vouch for no layout (the one given is over the limit by it and no
  // other fits, or a character is not the face's), the lines stay where the
  // layout put them.
  function balanceStarts(words, starts, limit) {
    var lines = starts.length, count = words.length;
    var asGiven = starts.slice();
    if (lines < 2 || count <= lines || !(limit > 0) || !isFinite(limit)) return asGiven;
    var widths = words.map(wordWidth);
    if (widths.some(function (width) { return isNaN(width); })) return asGiven;

    var costs = [0];
    for (var at = 1; at < count; at++) costs.push(breakCost(words, at));
    // A comma earns nothing for a break that leaves a word alone on a line:
    // such a line gives back what the breaks on either side of it earned.
    var givenBack = function (at) { return at > 0 && at < count && costs[at] === -CLAUSE ? CLAUSE : 0; };

    // best[k][j]: the cheapest way to set words 0..j-1 in k lines.
    var best = [];
    for (var k = 0; k <= lines; k++) best.push(new Array(count + 1).fill(null));
    best[0][0] = { cost: 0, starts: [] };
    for (k = 1; k <= lines; k++) {
      // Every line still to come needs a word.
      for (var j = k; j <= count - (lines - k); j++) {
        for (var i = k - 1; i < j; i++) {
          var before = best[k - 1][i];
          if (!before) continue;
          var width = ADVANCES.space * (j - i - 1);
          for (var w = i; w < j; w++) width += widths[w];
          // A word wider than the line has a line of its own wherever it goes.
          if (width > limit && j - i > 1) continue;
          var cost = before.cost + width * width + (i > 0 ? costs[i] : 0)
            + (j - i === 1 ? givenBack(i) + givenBack(j) : 0);
          var kept = best[k][j];
          if (kept && kept.cost < cost) continue;
          var candidate = before.starts.concat(i);
          if (!kept || cost < kept.cost || earlier(candidate, kept.starts)) best[k][j] = { cost: cost, starts: candidate };
        }
      }
    }
    return best[lines][count] ? best[lines][count].starts : asGiven;
  }

  // Rounded, not cut: the default layout's limit is a whole number of units,
  // and a quotient a hair under it must not lose one.
  function limitUnits(textWidth, fontPx) {
    return Math.floor(textWidth / fontPx * ADVANCES.unitsPerEm + 0.5);
  }

  function balanceLines(lines, limit) {
    var words = [], starts = [];
    lines.forEach(function (line) {
      starts.push(words.length);
      line.split(' ').forEach(function (word) { if (word) words.push(word); });
    });
    var even = balanceStarts(words, starts, limit);
    return even.map(function (start, k) {
      return words.slice(start, k + 1 < even.length ? even[k + 1] : words.length).join(' ');
    });
  }

  function laidOutStarts(boxes) {
    var starts = [0];
    var above = boxes[0].getBoundingClientRect();
    for (var i = 1; i < boxes.length; i++) {
      var box = boxes[i].getBoundingClientRect();
      // Of the two the one that is a row tall: a word wider than the line
      // breaks inside its box outside fullscreen, and is several.
      var row = Math.min(above.height, box.height);
      if (box.top - above.top > row / 2) { starts.push(i); above = box; }
    }
    return starts;
  }

  function runsOut(el, boxes) {
    var edge = el.getBoundingClientRect().right;
    return boxes.some(function (box) { return box.getBoundingClientRect().right > edge; });
  }

  // `el` as fillFullscreenSubtitle (js/burn_video.js) leaves it, once the
  // browser has laid it out. True when a break moved.
  function balanceSubtitle(el) {
    var line = el.firstElementChild;
    var boxes = line ? Array.prototype.filter.call(line.children, function (node) {
      return node.className === 'fs-word';
    }) : [];
    if (boxes.length < 3) return false;
    var starts = laidOutStarts(boxes);
    var style = el.ownerDocument.defaultView.getComputedStyle(el);
    // The unrounded width: clientWidth can round up past the text box.
    var width = el.getBoundingClientRect().width
      - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
      - parseFloat(style.borderLeftWidth) - parseFloat(style.borderRightWidth);
    var words = boxes.map(function (box) { return box.textContent; });
    var even = balanceStarts(words, starts, limitUnits(width, parseFloat(style.fontSize)));
    if (even.join() === starts.join()) return false;
    // After the space, not in place of it: the block still reads as the cue.
    var breaks = even.slice(1).map(function (start) {
      return line.insertBefore(el.ownerDocument.createElement('br'), boxes[start]);
    });
    // The breaks are set now, as the burn's are: the browser must not add one
    // where a line comes out a hair wider than the table counted.
    var unset = line.className;
    line.className += ' fs-text--set';
    // The table is the subtitle face's. Before the face lands, or for good
    // where its fetch fails, the letters are a fallback's: Android's serif
    // runs 8% wider, which takes a full line out of the block.
    if (!runsOut(el, boxes)) return true;
    breaks.forEach(function (node) { line.removeChild(node); });
    line.className = unset;
    return false;
  }

  var api = {
    RULES: RULES,
    textWidth: textWidth,
    limitUnits: limitUnits,
    balanceStarts: balanceStarts,
    balanceLines: balanceLines,
    balanceSubtitle: balanceSubtitle,
  };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
    // The burn's side of the one implementation (tools/balance_lines.py):
    // {textWidth, fontPx, cues: [[line, ...], ...]} on stdin, each cue's lines
    // set even on stdout.
    if (require.main === module) {
      var job = JSON.parse(require('fs').readFileSync(0, 'utf8'));
      var limit = limitUnits(job.textWidth, job.fontPx);
      process.stdout.write(JSON.stringify(job.cues.map(function (lines) { return balanceLines(lines, limit); })));
    }
  } else {
    root.BalanceLines = api;
  }
})(typeof window !== 'undefined' ? window : this);
