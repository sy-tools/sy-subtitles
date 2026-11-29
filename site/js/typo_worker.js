// The dictionary lives here, off the main thread.
//
// Parsing the Ukrainian hunspell dictionary costs ~4 seconds and ~290 MB —
// four seconds of frozen editor on the main thread. The main thread terminates
// the worker when the hints preference goes off; that gives the memory back.
//
// Protocol:
//   in   { seq, texts }       every visible field, in order
//   out  { ready: true }      the dictionary is loaded; hints start now
//   out  { seq, spans }       per field, the spans of words neither source knows
//   out  { failed: reason }   the dictionary could not be loaded
//
// A whole talk is judged at once rather than a cell at a time: lookups are
// sub-microsecond, and it spares the main thread from tracking which cell
// changed across re-renders.
//
// `seq` is echoed back so the main thread can drop a reply that arrives after
// the user has typed on — its offsets would no longer describe the screen.

importScripts('vendor/typo.js', 'typo_hints.js');

var dictionary = null;
// Built by tools/build_wordlist.py.
var ownWords = null;

var isKnown = null;

self.onmessage = function (e) {
  var msg = e.data || {};
  if (!isKnown) return;
  self.postMessage({
    seq: msg.seq,
    spans: (msg.texts || []).map(function (text) { return findUnknownWords(text, isKnown); }),
  });
};

// A failed request must not be read as text: an error page parses into a
// dictionary that knows nothing, and every Cyrillic word in the talk would then
// be underlined — a confident, entirely wrong answer, which is worse than none.
function fetchText(url, init) {
  return fetch(url, init).then(function (r) {
    if (!r.ok) throw new Error(r.status + ' ' + url);
    return r.text();
  });
}

Promise.all([
  // The dictionary never changes, so let the HTTP cache hold it: re-parsing is
  // the expensive part, re-downloading 9 MB on every session would be worse.
  fetchText('../dict/uk_UA.aff'),
  fetchText('../dict/uk_UA.dic'),
  // The wordlist grows with every talk added, and it is small — always
  // revalidate so a translator is not underlined for vocabulary the project
  // has already accepted.
  fetchText('../dict/words_uk.txt', { cache: 'no-cache' }),
])
  .then(function (parts) {
    dictionary = new Typo('uk_UA', parts[0], parts[1], {});
    ownWords = new Set(parts[2].split('\n').filter(Boolean));
    isKnown = isKnownWith(ownWords, function (w) { return dictionary.check(w); });
    self.postMessage({ ready: true });
  })
  .catch(function (err) {
    // The main thread turns the hints off rather than leave the user waiting
    // for underlines that will never come.
    self.postMessage({ failed: String((err && err.message) || err) });
  });
