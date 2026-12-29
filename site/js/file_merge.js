// The page makes the corrected file anew at every push, out of its own rows. What somebody has changed in that
// file by a commit of their own is not in them, and is put in here.
(function (root) {
  var isNode = typeof module !== 'undefined' && module.exports;
  var lib = isNode ? require('./paragraph_timing') : root;

  // The stretches of `base` that `other` has something else in place of. Where as many items stand there, each
  // is a change of its own, and so is each `unit` of what is taken away: a correction in the middle of a long
  // stretch does not bring all of it back.
  function changesIn(base, other, unit) {
    var changes = [], b = 0, o = 0;
    pairsOf(other, base).concat(other.length).forEach(function (at, i) {
      if (at === -1) return;
      var toB = i, toO = at;
      while (b < toB && o < toO && base[toB - 1] === other[toO - 1]) { toB--; toO--; }
      while (b < toB && o < toO && base[b] === other[o]) { b++; o++; }
      var isOneForOne = toB - b === toO - o, isTakenAway = o === toO;
      var step = isOneForOne ? 1 : isTakenAway ? unit : toB - b;
      while (b < toB || o < toO) {
        var next = isOneForOne ? o + 1 : toO;
        if (!isOneForOne || base[b] !== other[o]) changes.push({ from: b, to: Math.min(b + step, toB), items: other.slice(o, next) });
        b += step;
        o = next;
      }
      b = i + 1;
      o = at + 1;
    });
    return changes;
  }

  // Which block it is, its text tells better than its time, and a long one better than a short one: in a file
  // that was timed anew, a text can have the time that its neighbour had.
  function weigh(item) {
    return item.indexOf('-->') === -1 ? item.split(' ').length : 1;
  }

  // Where each item of `base` stands in `other`, or -1. No space is paired: it is as good as any other, and
  // would weigh as much as the sentence beside it.
  function pairsOf(other, base) {
    function sentencesIn(items) {
      return items.map(function (_, i) { return i; }).filter(function (i) { return items[i].trim(); });
    }
    var at = sentencesIn(other), of = sentencesIn(base), pairs = base.map(function () { return -1; });
    lib.pairWords(at.map(function (i) { return other[i]; }), of.map(function (i) { return base[i]; }), weigh).forEach(function (k, i) {
      if (k !== -1) pairs[of[i]] = at[k];
    });
    return pairs;
  }

  function holds(items, part) {
    return ('\0' + items.join('\0') + '\0').indexOf('\0' + part.join('\0') + '\0') !== -1;
  }

  // Has the page changed the same place, or got already what was put in there?
  function isTaken(own, change) {
    if (own.from < change.to && change.from < own.to) return true;
    var isTouching = own.from <= change.to && change.from <= own.to;
    return isTouching && change.from === change.to && holds(own.items, change.items);
  }

  function mergeLists(base, ours, theirs, unit) {
    var own = changesIn(base, ours, unit);
    var byHand = changesIn(base, theirs, unit).filter(function (change) {
      return !own.some(function (one) { return isTaken(one, change); });
    });
    var merged = [], b = 0;
    own.concat(byHand).sort(function (x, y) { return x.from - y.from || x.to - y.to; }).forEach(function (change) {
      merged = merged.concat(base.slice(b, change.from), change.items);
      b = change.to;
    });
    return merged.concat(base.slice(b));
  }

  // A block's time and its text, each to itself: one is changed without the other. Both as they stand in the
  // file: parseSRT passes over a block with a mistake in it, and here that would take the block away.
  function linesOfSrt(text) {
    return text.replace(/\r/g, '').split(/(?:^|\n)\s*(?:\d+[ \t]*\n)?(\d[^\n]*-->[^\n]*)/).slice(1)
      .map(function (line) { return line.trim(); });
  }

  function srtOfLines(lines) {
    return lines.map(function (line, i) { return i % 2 ? line + '\n\n' : (i / 2 + 1) + '\n' + line + '\n'; }).join('');
  }

  // By sentence: a paragraph can hold dozens of them, and a repair would go with any other correction in it.
  // The space after one is no part of it: a remark can be put in there, or the end of the paragraph.
  function sentencesOf(text) {
    return text.match(/\s+|[^\n]*?(?:[.!?…]+[»”"')\]]*(?=\s|$)|(?=\n|$))/g).filter(Boolean);
  }

  // `before` and `after` are the file on both sides of a commit made by hand, `made` the one this page has
  // made. Where both have changed one sentence, or one block's text, the page's stays: it is what the
  // translator sees. Where both have added some at one place, both stay: a doubling can be seen, a loss cannot.
  function mergeByHand(fileKind, before, made, after) {
    if (fileKind === 'srt') return srtOfLines(mergeLists(linesOfSrt(before), linesOfSrt(made), linesOfSrt(after), 2));
    return mergeLists(sentencesOf(before), sentencesOf(made), sentencesOf(after), 2).join('');
  }

  if (isNode) module.exports = { mergeByHand: mergeByHand };
  else root.mergeByHand = mergeByHand;
})(typeof window !== 'undefined' ? window : this);
