// A talk's source_check declarations (tools/source_check.py _declarations),
// added and removed in its meta.yaml text. Only the top-level source_check
// block is rewritten: every other byte of the file is someone's hand edit and
// stays as it was.

var _jsyaml = typeof module !== 'undefined' && module.exports
  ? require('./vendor/js-yaml.min.js')
  : jsyaml;

var SOURCE_ACCEPT_KEYS = ['kind', 'video', 'text', 'reason', 'by', 'by_id'];

// A passage no video carries belongs to the talk: the video beside a
// not_in_video finding is only where it was looked for, and it moves when any
// video's sources change (tools/source_report.py _declaration).
function sourceAcceptDeclaration(row, comment, user) {
  var out = { kind: row.kind };
  if (row.video && row.kind !== 'not_in_video') out.video = row.video;
  out.text = row.text;
  out.reason = String(comment || '').trim();
  out.by = user.login;
  if (typeof user.id === 'number') out.by_id = user.id;
  return out;
}

function _refused(why) {
  var e = new Error('meta.yaml source_check block: ' + why);
  e.code = 'source_accept_yaml';
  return e;
}

function _isMapping(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

// [start, end) of the block's lines. Blank lines and column-0 comments before
// the next key stay outside it: they belong to that key, not to this block.
function _blockRange(lines) {
  var start = -1;
  for (var i = 0; i < lines.length; i++) {
    if (/^source_check:(\s|$)/.test(lines[i])) { start = i; break; }
  }
  if (start === -1) return null;
  var end = start + 1;
  while (end < lines.length && !/^[^\s#]/.test(lines[end])) end++;
  while (end > start + 1 && (lines[end - 1].trim() === '' || /^#/.test(lines[end - 1]))) end--;
  return [start, end];
}

function _entries(blockText) {
  var doc;
  try { doc = _jsyaml.load(blockText); } catch (e) { throw _refused('not YAML'); }
  var block = doc && doc.source_check;
  if (block == null) return [];
  if (!_isMapping(block)) throw _refused('not a mapping');
  var keys = Object.keys(block);
  if (keys.some(function (k) { return k !== 'accept'; })) throw _refused('holds more than accept');
  if (block.accept == null) return [];
  if (!Array.isArray(block.accept) || !block.accept.every(_isMapping)) throw _refused('accept is not a list of mappings');
  return block.accept;
}

// JSON is YAML, except for what PyYAML refuses to read (DEL, C1 controls,
// U+FFFE/FFFF) or folds (U+0085 into a space): those are written as \u
// escapes, which both parsers read back as the same character.
var _PYYAML_UNSAFE = /[\u007f-\u009f\ufffe-\uffff]/g;

function _quoted(v) {
  return JSON.stringify(v).replace(_PYYAML_UNSAFE, function (c) {
    return '\\u' + ('000' + c.charCodeAt(0).toString(16)).slice(-4);
  });
}

function _entryLines(entry) {
  var keys = SOURCE_ACCEPT_KEYS.filter(function (k) { return k in entry; })
    .concat(Object.keys(entry).filter(function (k) { return SOURCE_ACCEPT_KEYS.indexOf(k) === -1; }));
  return keys.map(function (k, i) {
    var v = entry[k];
    var value = typeof v === 'number' || typeof v === 'boolean' || v === null ? String(v) : _quoted(v);
    return (i === 0 ? '  - ' : '    ') + k + ': ' + value;
  });
}

function _sameDeclaration(entry, ref) {
  return entry.kind === ref.kind && (entry.video || null) === (ref.video || null) && entry.text === ref.text;
}

function applySourceAcceptPackage(metaText, pkg) {
  var lines = metaText.split('\n');
  var range = _blockRange(lines);
  var entries = range ? _entries(lines.slice(range[0], range[1]).join('\n')) : [];
  var kept = entries.filter(function (entry) {
    return !(pkg.revoke || []).some(function (ref) { return _sameDeclaration(entry, ref); });
  });
  var next = kept.concat(pkg.accept || []);
  if (range && kept.length === entries.length && next.length === entries.length) return metaText;
  var block = next.length
    ? next.reduce(function (out, entry) { return out.concat(_entryLines(entry)); }, ['source_check:', '  accept:'])
    : [];
  if (range) return lines.slice(0, range[0]).concat(block, lines.slice(range[1])).join('\n');
  if (!block.length) return metaText;
  var base = metaText === '' || metaText.slice(-1) === '\n' ? metaText : metaText + '\n';
  return base + block.join('\n') + '\n';
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    SOURCE_ACCEPT_KEYS: SOURCE_ACCEPT_KEYS,
    sourceAcceptDeclaration: sourceAcceptDeclaration,
    applySourceAcceptPackage: applySourceAcceptPackage,
  };
}
