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
// vocabulary would then be underlined all over the talk. A proxy's or a
// sign-in's page is sent as a good answer.
function fetchOk(url, init) {
  return fetch(url, init).then(function (r) {
    if (!r.ok || /^text\/html/.test(r.headers.get('content-type'))) throw new Error(r.status + ' ' + url);
    return r;
  });
}

// The version is the file's own (tools/build_typo_dictionary.js writes it here),
// so a dictionary built anew is another address, and not the one kept.
var DICTIONARY = '../dict/uk_UA.dawg?v=dbf51cae24ad';

// Kept here, past the service worker (bypassesWorker, js/sw_routing.js). Firefox
// stops that one 30 s into an answer, and the download it hands over with it: on
// a slow link the dictionary would never come.
var KEPT_IN = 'sy-typo-dictionary';

function keptDictionary() {
  return caches.open(KEPT_IN)
    .then(function (cache) { return cache.match(DICTIONARY); })
    .then(function (kept) { return kept.arrayBuffer(); })
    .then(openDictionary);
}

function fetchedDictionary() {
  // Asked only when none is kept. A page that came in its place may have allowed
  // the browser to hold it, and would be given again.
  return fetchOk(DICTIONARY, { cache: 'no-cache' }).then(function (r) { return r.arrayBuffer(); }).then(function (bytes) {
    var dictionary = openDictionary(bytes);
    keepDictionary(bytes);
    return dictionary;
  });
}

// Nobody waits for it, and where the browser will not keep it (a private window,
// a full disk) the hints work all the same.
function keepDictionary(bytes) {
  Promise.resolve()
    .then(function () { return caches.delete(KEPT_IN); })
    .then(function () { return caches.open(KEPT_IN); })
    .then(function (cache) { return cache.put(DICTIONARY, new Response(bytes)); })
    .catch(function () {});
}

Promise.all([
  // None kept, one of a format before, or no such storage at all: fetch it.
  Promise.resolve().then(keptDictionary).catch(fetchedDictionary),
  // The wordlist grows with every talk added, and it is small — always
  // revalidate so a translator is not underlined for vocabulary the project
  // has already accepted. Built by tools/build_wordlist.py.
  fetchOk('../dict/words_uk.txt', { cache: 'no-cache' }).then(function (r) { return r.text(); }),
])
  .then(function (parts) {
    var ownWords = new Set(parts[1].split('\n').filter(Boolean));
    isKnown = isKnownWith(ownWords, parts[0].spells);
    self.postMessage({ ready: true });
  })
  .catch(function (err) {
    // The main thread turns the hints off rather than leave the user waiting
    // for underlines that will never come.
    self.postMessage({ failed: String((err && err.message) || err) });
  });
