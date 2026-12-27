// Milliseconds, not whole seconds: a fragment boundary a frame off shows in the
// render as a clipped word. parseClipTime(formatClipTime(ms)) is ms.
(function (root) {
  'use strict';

  function pad(n, width) {
    var s = String(n);
    while (s.length < width) s = '0' + s;
    return s;
  }

  // A non-number writes '' rather than 00:00: an empty field is refused on
  // read, whereas 00:00 would quietly render from the start of the talk.
  function formatClipTime(ms, opts) {
    if (typeof ms !== 'number' || !isFinite(ms)) return '';
    // Round before splitting into fields, or 59.9996 s prints as 00:59.1000.
    var total = Math.max(0, Math.round(ms));
    var frac = total % 1000;
    var seconds = Math.floor(total / 1000);
    var hours = Math.floor(seconds / 3600);
    var clock = (hours > 0 ? hours + ':' : '')
      + pad(Math.floor(seconds / 60) % 60, 2) + ':' + pad(seconds % 60, 2);
    if (opts && opts.trimZeroMs && frac === 0) return clock;
    return clock + '.' + pad(frac, 3);
  }

  // Later fields are exactly two digits, so "1:5" is refused rather than
  // guessed; the first is unbounded (90:00). A comma is the Ukrainian decimal
  // separator; the fraction is right-padded (".5" is half a second).
  var CLIP_TIME_RE = /^(\d+)((?::[0-5]\d){0,2})(?:[.,](\d{1,3}))?$/;

  function parseClipTime(text) {
    if (typeof text !== 'string') return null;
    var m = CLIP_TIME_RE.exec(text.trim());
    if (!m) return null;
    var fields = [m[1]].concat(m[2] ? m[2].slice(1).split(':') : []);
    var seconds = 0;
    for (var i = 0; i < fields.length; i++) seconds = seconds * 60 + Number(fields[i]);
    var ms = seconds * 1000 + (m[3] ? Number((m[3] + '00').slice(0, 3)) : 0);
    // Past 2^53 the sum is no longer an exact millisecond.
    return Number.isSafeInteger(ms) ? ms : null;
  }

  var api = {
    formatClipTime: formatClipTime,
    parseClipTime: parseClipTime
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else Object.keys(api).forEach(function (k) { root[k] = api[k]; });
})(typeof window !== 'undefined' ? window : this);
