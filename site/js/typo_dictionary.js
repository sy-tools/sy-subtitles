// The Ukrainian dictionary the typo hints ask, as one buffer that is walked
// where it lies: every word form hunspell accepts, already expanded. Expanding
// it in the page took seconds and hundreds of megabytes on every start, and
// tools/build_typo_dictionary.js does it once, ahead of time.
//
// The forms are a graph: a word is a walk from the first state, one edge a
// letter, and words share every beginning and every ending they have in common.
// Little-endian, like every platform a browser runs on:
//
//   u32          DICTIONARY_FORMAT
//   u32 L, u32 E how many letters, how many edges
//   u16 x L      the letters, ascending; zeros up to a multiple of 4 bytes
//   u32 x E      the edges, state by state, the first state's first. In a state
//                they ascend by letter; LAST_OF_STATE closes it. An edge has its
//                letter's number, from 1, in the low bits and where the state it
//                leads to begins from NEXT_STATE_SHIFT up; 0 there, where only
//                the first state begins, says no word goes on.
//
// The format's name carries its version: a page and a dictionary of different
// deploys must refuse each other, not misread.
var DICTIONARY_FORMAT = 0x31445953; // "SYD1"
var HEADER_BYTES = 12;
var LETTER = 0x7f;
var WORD_ENDS = 0x80;
var LAST_OF_STATE = 0x100;
var NEXT_STATE_SHIFT = 9;

function edgesOffset(letterCount) {
  return HEADER_BYTES + Math.ceil(letterCount / 2) * 4;
}

function openDictionary(buffer) {
  var header = buffer.byteLength < HEADER_BYTES ? [] : new Uint32Array(buffer, 0, 3);
  var letterCount = header[1], edgeCount = header[2];
  // An error page taken for a dictionary would hold no word, and every word on
  // screen would then be underlined: a confident, entirely wrong answer.
  if (header[0] !== DICTIONARY_FORMAT || buffer.byteLength !== edgesOffset(letterCount) + edgeCount * 4) {
    throw new Error('not a dictionary: ' + buffer.byteLength + ' bytes');
  }
  var edges = new Uint32Array(buffer, edgesOffset(letterCount), edgeCount);
  var letters = new Uint16Array(buffer, HEADER_BYTES, letterCount);
  var numberOf = new Uint8Array(letters[letterCount - 1] + 1);
  letters.forEach(function (code, i) { numberOf[code] = i + 1; });

  function holds(word) {
    var edge = 0;
    for (var i = 0; i < word.length; i++) {
      var letter = numberOf[word.charCodeAt(i)];
      var at = edge >>> NEXT_STATE_SHIFT;
      if (!letter || (i > 0 && !at)) return false;
      while (((edge = edges[at++]) & LETTER) !== letter) {
        if (edge & LAST_OF_STATE) return false;
      }
    }
    return (edge & WORD_ENDS) !== 0;
  }

  // What hunspell makes of a capital: it may open a sentence, and a word all in
  // capitals may be any word or name. A name in lowercase stays a mistake.
  function spells(word) {
    if (holds(word)) return true;
    if (word === word.toUpperCase()) {
      if (holds(word[0] + word.slice(1).toLowerCase()) || holds(word.toLowerCase())) return true;
    }
    return holds(word[0].toLowerCase() + word.slice(1));
  }

  return { holds: holds, spells: spells };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    openDictionary: openDictionary,
    edgesOffset: edgesOffset,
    DICTIONARY_FORMAT: DICTIONARY_FORMAT,
    HEADER_BYTES: HEADER_BYTES,
    LETTER: LETTER,
    WORD_ENDS: WORD_ENDS,
    LAST_OF_STATE: LAST_OF_STATE,
    NEXT_STATE_SHIFT: NEXT_STATE_SHIFT,
  };
}
