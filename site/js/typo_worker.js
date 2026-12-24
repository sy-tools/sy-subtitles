// The dictionary lives here, off the main thread, and so does the judging: a
// whole talk at a time, while the user types.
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

importScripts('typo_dictionary.js', 'typo_hints.js');

var isKnown = null;

self.onmessage = function (e) {
  var msg = e.data || {};
  if (!isKnown) return;
  self.postMessage({
    seq: msg.seq,
    spans: (msg.texts || []).map(function (text) { return findUnknownWords(text, isKnown); }),
  });
};

// An error page read as the wordlist would know nothing, and the project's own
// vocabulary would then be underlined all over the talk.
function fetchOk(url, init) {
  return fetch(url, init).then(function (r) {
    if (!r.ok) throw new Error(r.status + ' ' + url);
    return r;
  });
}

Promise.all([
  // The service worker keeps the first copy it is given, so that one must not be
  // the last deploy's, which Pages lets the browser hold for ten minutes.
  fetchOk('../dict/uk_UA.dawg', { cache: 'no-cache' }).then(function (r) { return r.arrayBuffer(); }),
  // The wordlist grows with every talk added, and it is small — always
  // revalidate so a translator is not underlined for vocabulary the project
  // has already accepted. Built by tools/build_wordlist.py.
  fetchOk('../dict/words_uk.txt', { cache: 'no-cache' }).then(function (r) { return r.text(); }),
])
  .then(function (parts) {
    var ownWords = new Set(parts[1].split('\n').filter(Boolean));
    isKnown = isKnownWith(ownWords, openDictionary(parts[0]).spells);
    self.postMessage({ ready: true });
  })
  .catch(function (err) {
    // The main thread turns the hints off rather than leave the user waiting
    // for underlines that will never come.
    self.postMessage({ failed: String((err && err.message) || err) });
  });
