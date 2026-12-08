// Which words in a piece of Ukrainian subtitle text look wrong.
//
// This decides WHERE the hints go, never WHETHER a word is a word: the caller
// passes an oracle, which in the app is "hunspell spells it, or the project's
// own wordlist carries it". Keeping the two apart lets the dictionary live in
// a worker (js/typo_worker.js imports this file).

// An apostrophe belongs to a word only BETWEEN letters. `п'ять` is one word, so
// splitting there would put a hint under a fragment that is not a word at all —
// but a word quoted as ’слово’ is not two characters longer, and `туру ’89`
// holds no word for a hint to land on.
//
// Combining marks (U+0300-U+036F) are part of a word wherever they fall: a
// stray acute in `потрі́бно` must not split it into `потрі` and `бно`.
//
// Latin letters are part of a word run too, though nothing Latin is ever
// judged, so a word wearing a Latin lookalike (`Mати`, `iндивідуально`)
// arrives WHOLE instead of as `ати`, which would hide the cause.
//
// Kept in step with tools/build_wordlist.py, which reads the corpus this way.
var WORD_RE = /[Ѐ-ӿ̀-ͯA-Za-z]+(?:['’ʼ][Ѐ-ӿ̀-ͯA-Za-z]+)*/g;
var CYRILLIC_RE = /[Ѐ-ӿ]/;
var LATIN_RE = /[A-Za-z]/;

// The Latin letters that can pass for a Ukrainian one, and what was meant.
// Letters outside this map are still reported, but with no suggestion:
// inventing one would be worse than admitting there is none.
var LOOKALIKES = {
  A: 'А', B: 'В', C: 'С', E: 'Е', H: 'Н', I: 'І', K: 'К', M: 'М',
  O: 'О', P: 'Р', T: 'Т', X: 'Х', Y: 'У',
  a: 'а', c: 'с', e: 'е', i: 'і', o: 'о', p: 'р', x: 'х', y: 'у',
};

// The word reads as correct, so an underline alone tells the writer nothing
// they can act on — they need the letter named.
function latinLettersIn(word) {
  var found = [];
  for (var i = 0; i < word.length; i++) {
    if (LATIN_RE.test(word[i])) {
      found.push({ char: word[i], at: i, cyrillic: LOOKALIKES[word[i]] || null });
    }
  }
  return found;
}

// The form a word is JUDGED in — the twin of tools/build_wordlist.py, which
// folds the shipped list the same way. Lowercase because a sentence-initial
// capital is not a mistake, and one apostrophe shape because an editor may
// produce ' or ʼ where the project writes ’. Divergence here would underline
// correct words, so keep the two in step.
function normalizeWord(word) {
  return word.toLowerCase().replace(/['ʼ]/g, '’');
}

// The same word as the hunspell dictionary spells it: the vendored uk_UA
// dictionary keys its apostrophe entries with the straight apostrophe only.
function dictionaryForm(word) {
  // Every shape normalizeWord folds, U+02BC included: the builder asks through
  // the aff file's `ICONV ʼ '`, so it counts such a word spelled and keeps it
  // out of the list.
  return word.replace(/[’ʼ]/g, "'");
}

// Composes the two sources into the single question findUnknownWords asks.
//
// Each is consulted in ITS OWN convention, and the word arrives here exactly as
// written. Folding the case first is wrong: hunspell holds Індія, Христос,
// Крішна only as capitalised entries, so a lowercased query is refused, and the
// shipped list does not carry them since the builder counted them as spelled.
// Asking as written also keeps lowercase `індія` a mistake.
function isKnownWith(ownWords, check) {
  return function (word) {
    return ownWords.has(normalizeWord(word)) || check(dictionaryForm(word));
  };
}

// The sentence shown for a mixed-script word, as one i18n message: every
// offending letter, in the order it appears, and no invented replacement for
// one that has no Cyrillic twin. `t` is the page's translator.
//
// A message has a fixed set of values and the letters are a list of any
// length, so the list is a chain: each link is a clause and the rest of the list.
function mixedScriptMessage(latin, t) {
  var clauses = latin.map(function (l) {
    return l.cyrillic
      ? t('typo.mixed.instead', { lat: l.char, cyr: l.cyrillic })
      : t('typo.mixed.stray', { lat: l.char });
  });
  var list = clauses.reduceRight(function (tail, clause) {
    return tail === null ? clause : t('typo.mixed.list', { head: clause, tail: tail });
  }, null);
  return t('typo.mixed.message', { title: t('typo.mixed.title'), clauses: list });
}

// Spans of the words `isKnown` rejects, as offsets into `text`.
function findUnknownWords(text, isKnown) {
  var hits = [];
  var m;
  // A module-level /g regex carries lastIndex between calls: without this, the
  // second call would start mid-text and hints would vanish from the beginning
  // of a cell as the user typed.
  WORD_RE.lastIndex = 0;
  while ((m = WORD_RE.exec(String(text == null ? '' : text)))) {
    // A lone letter is an initial (`Ч. П. Шрівастава`) or a stray keystroke —
    // never a correction anyone can act on.
    if (m[0].length < 2) continue;
    var hasCyrillic = CYRILLIC_RE.test(m[0]);
    // A name or a code in Latin. The oracle only knows Ukrainian, so judging
    // these would underline every one of them.
    if (!hasCyrillic) continue;
    // Two scripts glued together with no separator: `Mати`, `iндивідуально`.
    // It is wrong however its pieces are judged, so it is never put to the
    // oracle, whose answer about a fragment would hide the defect.
    var hit = { start: m.index, end: m.index + m[0].length, word: m[0] };
    if (LATIN_RE.test(m[0])) {
      // The only hit that carries a diagnosis. An unknown word gets none: all
      // that is known about it is that neither source has it.
      hit.latin = latinLettersIn(m[0]);
    } else {
      // As written: normalising is the oracle's job, and it differs per source.
      if (isKnown(m[0])) continue;
    }
    hits.push(hit);
  }
  return hits;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    findUnknownWords: findUnknownWords,
    normalizeWord: normalizeWord,
    dictionaryForm: dictionaryForm,
    isKnownWith: isKnownWith,
    mixedScriptMessage: mixedScriptMessage,
  };
}
