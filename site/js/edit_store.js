// One per-block edit store shared by the preview and review-SRT views of a
// video+language, so the sync engine commits ONE file per video+lang.
//
// Canonical key: srt_edits_<talkId>_<videoSlug>_<lang> -> {blockIdx: text},
// blockIdx being the 0-based position in the parsed final/<lang>.srt.
//
// Migration from the legacy stores must stay LOSSLESS:
//   1. the legacy key's raw value is snapshotted to sy_backup_v1_<legacyKey>
//      on first touch and never auto-deleted;
//   2. copy -> verify -> delete: legacy edits are stripped only after the
//      canonical key has been re-read and every moved item confirmed present;
//   3. readers dual-read, so legacy leftovers (an aborted migration, or review
//      rows that map to no subtitle block) still show through;
//   4. on a review-vs-preview conflict the review value wins and the displaced
//      value is kept under sy_backup_v1_displaced_<canonKey>.

function srtEditsKey(talkId, videoSlug, lang) {
  return 'srt_edits_' + talkId + '_' + videoSlug + '_' + lang;
}

// A placeholder is an edit row opened with the block's own text, waiting for
// typing. It reads exactly like a landed edit, so it is marked — in a key of
// its own, leaving the edit store the bare map every reader expects. The
// marker carries the text it was made for and holds only while the edit still
// reads that way, so typing ends it with no cleanup having to run first.
function srtPlaceholdersKey(talkId, videoSlug, lang) {
  return 'srt_placeholders_' + talkId + '_' + videoSlug + '_' + lang;
}

function backupKeyFor(key) { return 'sy_backup_v1_' + key; }

function displacedKeyFor(canonicalKey) {
  return 'sy_backup_v1_displaced_' + canonicalKey;
}

function readJson(storage, key) {
  var raw = storage.getItem(key);
  if (raw == null) return null;
  try {
    var v = JSON.parse(raw);
    return v && typeof v === 'object' ? v : null;
  } catch (e) { return null; }
}

// Keep only {key: string} pairs — anything else is junk from older bugs.
function coerceEditMap(raw) {
  var out = {};
  if (!raw || typeof raw !== 'object') return out;
  Object.keys(raw).forEach(function (k) {
    if (typeof raw[k] === 'string') out[k] = raw[k];
  });
  return out;
}

function loadSrtEdits(talkId, videoSlug, lang, storage) {
  return coerceEditMap(readJson(storage, srtEditsKey(talkId, videoSlug, lang)));
}

function saveSrtEdits(talkId, videoSlug, lang, edits, storage) {
  var key = srtEditsKey(talkId, videoSlug, lang);
  if (!edits || !Object.keys(edits).length) storage.removeItem(key);
  else storage.setItem(key, JSON.stringify(edits));
  dropEndedPlaceholders(talkId, videoSlug, lang, edits || {}, storage);
}

function loadSrtPlaceholders(talkId, videoSlug, lang, storage) {
  return coerceEditMap(readJson(storage, srtPlaceholdersKey(talkId, videoSlug, lang)));
}

function isPlaceholder(edits, placeholders, idx) {
  return !!placeholders && typeof placeholders[idx] === 'string' && placeholders[idx] === edits[idx];
}

// Call AFTER the row's edit is saved: a save drops every marker whose edit is
// not there to match it.
function markSrtPlaceholder(talkId, videoSlug, lang, idx, text, storage) {
  var held = loadSrtPlaceholders(talkId, videoSlug, lang, storage);
  held[idx] = text;
  storage.setItem(srtPlaceholdersKey(talkId, videoSlug, lang), JSON.stringify(held));
}

function dropEndedPlaceholders(talkId, videoSlug, lang, edits, storage) {
  var key = srtPlaceholdersKey(talkId, videoSlug, lang);
  if (storage.getItem(key) == null) return;
  var held = loadSrtPlaceholders(talkId, videoSlug, lang, storage);
  var live = {};
  Object.keys(held).forEach(function (idx) {
    if (isPlaceholder(edits, held, idx)) live[idx] = held[idx];
  });
  if (!Object.keys(live).length) storage.removeItem(key);
  else if (Object.keys(live).length !== Object.keys(held).length) storage.setItem(key, JSON.stringify(live));
}

// An edit is a full replacement text for one block, so once the file itself
// reads that way the edit has landed. Nothing else ever removes it (the store
// is per device; a merge on GitHub does not reach into it), and left alone it
// would ride along in the next sync PR and overwrite whatever that block has
// become by then. A placeholder never proposed anything, so it is kept.
// Both texts are compared as a sync push writes them (invisible characters
// stripped), so an edit differing only by an NBSP or zero-width character
// proposes nothing.
function retireLandedEdits(edits, blocks, placeholders) {
  var kept = {}, retired = {};
  var asPushed = typeof sanitizeInvisible === 'function'
    ? sanitizeInvisible : require('./text_sanitize').sanitizeInvisible;
  Object.keys(edits || {}).forEach(function (idx) {
    var block = blocks && blocks[idx];
    var landed = block && typeof block.text === 'string' && typeof edits[idx] === 'string'
      && asPushed(block.text) === asPushed(edits[idx]) && !isPlaceholder(edits, placeholders, idx);
    if (landed) retired[idx] = edits[idx];
    else kept[idx] = edits[idx];
  });
  return { kept: kept, retired: retired };
}

// Blocks visible as rows in this view are authoritative (absent from rowEdits
// means reverted -> removed); canonical blocks with NO row here are kept.
// Replacing the whole store instead would silently drop an edit on a block
// alignSubtitlesByTime couldn't pair to a row (overlapping/duplicate timecodes).
function mergeReviewEditsIntoCanonical(existing, rowEdits, rowToBlock) {
  var split = splitReviewRowEdits(rowEdits, rowToBlock);
  var visible = {};
  (rowToBlock || []).forEach(function (b) { if (b >= 0) visible[b] = true; });
  var out = {};
  Object.keys(existing || {}).forEach(function (b) {
    if (!visible[b]) out[b] = existing[b];
  });
  Object.keys(split.canonical).forEach(function (b) { out[b] = split.canonical[b]; });
  return out;
}

// alignedRows reference the parsed uk block OBJECTS, so the position is
// recovered by identity.
function mapRowsToBlockIdx(alignedRows, ukBlocks) {
  var pos = new Map();
  (ukBlocks || []).forEach(function (b, i) { pos.set(b, i); });
  return (alignedRows || []).map(function (row) {
    var idx = row && row.uk ? pos.get(row.uk) : undefined;
    return idx === undefined ? -1 : idx;
  });
}

// Two rows can span one block — the first row wins, matching how the edited
// SRT is rebuilt.
function splitReviewRowEdits(rowEdits, rowToBlock) {
  var canonical = {}, legacy = {};
  Object.keys(rowEdits || {}).map(Number).sort(function (a, b) { return a - b; })
    .forEach(function (rowIdx) {
      var blockIdx = rowToBlock && rowToBlock[rowIdx] !== undefined ? rowToBlock[rowIdx] : -1;
      var value = rowEdits[rowIdx];
      if (blockIdx < 0) legacy[rowIdx] = value;
      else if (canonical[blockIdx] === undefined) canonical[blockIdx] = value;
    });
  return { canonical: canonical, legacy: legacy };
}

function legacyPreviewLangEdits(talkId, videoSlug, lang, storage) {
  var state = readJson(storage, 'preview_' + talkId + '_' + videoSlug);
  return coerceEditMap(state && state.edits && state.edits[lang]);
}

function loadPreviewLangEdits(talkId, videoSlug, lang, storage) {
  var out = legacyPreviewLangEdits(talkId, videoSlug, lang, storage);
  var canonical = loadSrtEdits(talkId, videoSlug, lang, storage);
  Object.keys(canonical).forEach(function (k) { out[k] = canonical[k]; });
  return out;
}

function loadReviewRowEdits(talkId, videoSlug, leftLang, rightLang, rowToBlock, storage) {
  var canonical = loadSrtEdits(talkId, videoSlug, rightLang, storage);
  var legacyState = readJson(storage, 'review_srt_' + talkId + '_' + videoSlug + '_' + leftLang + '_' + rightLang);
  var legacy = coerceEditMap(legacyState && legacyState.edits);
  var out = {};
  Object.keys(legacy).forEach(function (rowIdx) { out[rowIdx] = legacy[rowIdx]; });
  // Only the first row of a block has a cell. A copy on another row would outlive
  // the edit taken back in that cell, and be saved in its place.
  Object.keys(canonical).forEach(function (blockIdx) {
    var rowIdx = (rowToBlock || []).indexOf(Number(blockIdx));
    if (rowIdx !== -1) out[rowIdx] = canonical[blockIdx];
  });
  return out;
}

function backupOnce(storage, legacyKey) {
  var bk = backupKeyFor(legacyKey);
  if (storage.getItem(bk) == null) storage.setItem(bk, storage.getItem(legacyKey));
}

function verifyCanonical(talkId, videoSlug, lang, expected, storage) {
  var canonical = loadSrtEdits(talkId, videoSlug, lang, storage);
  return Object.keys(expected).every(function (k) { return canonical[k] !== undefined; });
}

// An existing canonical value wins: it is the same or newer (a review
// migration or a live edit).
function migratePreviewEdits(talkId, videoSlug, storage) {
  var previewKey = 'preview_' + talkId + '_' + videoSlug;
  try {
    var state = readJson(storage, previewKey);
    var edits = state && state.edits && typeof state.edits === 'object' ? state.edits : {};
    var langs = Object.keys(edits).filter(function (lang) {
      return Object.keys(coerceEditMap(edits[lang])).length > 0;
    });
    if (!langs.length) return { migrated: false };

    backupOnce(storage, previewKey);
    var verified = true;
    langs.forEach(function (lang) {
      var incoming = coerceEditMap(edits[lang]);
      var canonKey = srtEditsKey(talkId, videoSlug, lang);
      var canonical = loadSrtEdits(talkId, videoSlug, lang, storage);
      var displaced = coerceEditMap(readJson(storage, displacedKeyFor(canonKey)));
      var displacedNew = false;
      Object.keys(incoming).forEach(function (idx) {
        if (canonical[idx] === undefined) {
          canonical[idx] = incoming[idx];
        } else if (canonical[idx] !== incoming[idx]) {
          // Keep the superseded preview value too, so the displaced-value
          // guarantee holds regardless of migration order.
          displaced[idx] = incoming[idx];
          displacedNew = true;
        }
      });
      if (displacedNew) storage.setItem(displacedKeyFor(canonKey), JSON.stringify(displaced));
      saveSrtEdits(talkId, videoSlug, lang, canonical, storage);
      // Presence, not equality: an incoming value that lost was recorded as
      // displaced, so its index being present is enough to strip the legacy.
      if (!verifyCanonical(talkId, videoSlug, lang, incoming, storage)) verified = false;
    });
    if (!verified) return { migrated: false, error: 'verification failed' };

    state.edits = {};
    storage.setItem(previewKey, JSON.stringify(state));
    return { migrated: true, langs: langs };
  } catch (e) {
    return { migrated: false, error: (e && e.message) || String(e) };
  }
}

// Lazy: needs the row->block map of the freshly aligned view, so it runs at
// view load. Marks and unmappable row edits stay in the legacy key.
function migrateReviewSrtEdits(talkId, videoSlug, leftLang, rightLang, rowToBlock, storage) {
  var legacyKey = 'review_srt_' + talkId + '_' + videoSlug + '_' + leftLang + '_' + rightLang;
  try {
    var state = readJson(storage, legacyKey);
    var rowEdits = coerceEditMap(state && state.edits);
    if (!Object.keys(rowEdits).length) return { migrated: false };

    var split = splitReviewRowEdits(rowEdits, rowToBlock);
    var moved = Object.keys(split.canonical);
    if (!moved.length) return { migrated: false };

    backupOnce(storage, legacyKey);

    var canonKey = srtEditsKey(talkId, videoSlug, rightLang);
    var canonical = loadSrtEdits(talkId, videoSlug, rightLang, storage);
    var displaced = coerceEditMap(readJson(storage, displacedKeyFor(canonKey)));
    var displacedNew = false;
    moved.forEach(function (blockIdx) {
      if (canonical[blockIdx] !== undefined && canonical[blockIdx] !== split.canonical[blockIdx]) {
        displaced[blockIdx] = canonical[blockIdx];
        displacedNew = true;
      }
      canonical[blockIdx] = split.canonical[blockIdx];
    });
    if (displacedNew) storage.setItem(displacedKeyFor(canonKey), JSON.stringify(displaced));
    saveSrtEdits(talkId, videoSlug, rightLang, canonical, storage);
    if (!verifyCanonical(talkId, videoSlug, rightLang, split.canonical, storage)) {
      return { migrated: false, error: 'verification failed' };
    }

    var marks = (state && state.marks && typeof state.marks === 'object') ? state.marks : {};
    if (Object.keys(split.legacy).length || Object.keys(marks).length) {
      storage.setItem(legacyKey, JSON.stringify({ marks: marks, edits: split.legacy }));
    } else {
      storage.removeItem(legacyKey);
    }
    return {
      migrated: true,
      moved: moved.length,
      unmappable: Object.keys(split.legacy).length,
    };
  } catch (e) {
    return { migrated: false, error: (e && e.message) || String(e) };
  }
}

// Paragraph N of one language's transcript is not paragraph N of another's,
// so the key names the language: a draft read against another transcript
// would be shown, and synced, as an edit to it.
function transcriptReviewKey(talkId, lang) {
  return 'review_transcript_' + talkId + '_' + lang;
}

// A language code as a transcript file and its draft key name it. The review
// route takes the pair from its URL, and the code ends up in a file path sent
// to GitHub with the reviewer's token, so nothing else may pass for one.
function isReviewLang(lang) {
  return typeof lang === 'string' && /^[a-z]{2,3}$/.test(lang);
}

// Shared by every language; its {marks, edits} names none.
function legacyTranscriptReviewKey(talkId) {
  return 'review_' + talkId;
}

var TRANSCRIPT_SCRIPTS = [
  { lang: 'uk', letters: /[Ѐ-ӿ]/g },
  { lang: 'hi', letters: /[ऀ-ॿ]/g },
  { lang: 'en', letters: /[A-Za-zÀ-ɏ]/g },
];

// null on a tie.
function textLanguage(text) {
  var best = null, most = 0, tied = false;
  TRANSCRIPT_SCRIPTS.forEach(function (script) {
    var n = (String(text).match(script.letters) || []).length;
    if (n > most) { best = script.lang; most = n; tied = false; }
    else if (n > 0 && n === most) tied = true;
  });
  return tied ? null : best;
}

// By majority of letters, so a short quote ("OK") in another script does not
// decide it. null when the edits hold no letters.
function draftLanguage(edits) {
  var map = coerceEditMap(edits);
  return textLanguage(Object.keys(map).map(function (idx) { return map[idx]; }).join('\n'));
}

// The language the review screen last edited for the talk, which is where a
// draft that names none was most likely made.
function reviewedLanguage(talkId, storage) {
  var langs = readJson(storage, 'sy_review_langs_' + talkId);
  return (langs && typeof langs.right === 'string' && langs.right) || 'uk';
}

function objectOr(value) {
  return value && typeof value === 'object' ? value : {};
}

// What is already on the language's key wins; a displaced edit is kept under
// the displaced-backup key.
function moveLegacyTranscriptDraft(talkId, state, lang, storage) {
  var legacyKey = legacyTranscriptReviewKey(talkId);
  var key = transcriptReviewKey(talkId, lang);
  backupOnce(storage, legacyKey);
  var current = readJson(storage, key) || {};
  var legacyEdits = coerceEditMap(state.edits);
  var currentEdits = coerceEditMap(current.edits);
  var displaced = coerceEditMap(readJson(storage, displacedKeyFor(key)));
  var displacedNew = false;
  Object.keys(legacyEdits).forEach(function (idx) {
    if (currentEdits[idx] !== undefined && currentEdits[idx] !== legacyEdits[idx]) {
      displaced[idx] = legacyEdits[idx];
      displacedNew = true;
    }
  });
  if (displacedNew) storage.setItem(displacedKeyFor(key), JSON.stringify(displaced));
  var marks = Object.assign({}, objectOr(state.marks), objectOr(current.marks));
  var edits = Object.assign({}, legacyEdits, currentEdits);
  storage.setItem(key, JSON.stringify({ marks: marks, edits: edits }));
  var written = readJson(storage, key) || {};
  var complete = Object.keys(edits).every(function (idx) { return objectOr(written.edits)[idx] !== undefined; })
    && Object.keys(marks).every(function (idx) { return objectOr(written.marks)[idx] !== undefined; });
  if (!complete) return false;
  storage.removeItem(legacyKey);
  return true;
}

// The old value records no language, so it is read from the text. A draft
// with no letters (marks only, say) still moves, to the language last
// reviewed: the screen reads only per-language keys, so a draft left on the
// old key would never be seen again.
function migrateLegacyTranscriptDraft(talkId, storage) {
  try {
    var state = readJson(storage, legacyTranscriptReviewKey(talkId));
    if (!state) return { migrated: false };
    var lang = draftLanguage(state.edits) || reviewedLanguage(talkId, storage);
    if (!moveLegacyTranscriptDraft(talkId, state, lang, storage)) {
      return { migrated: false, error: 'verification failed' };
    }
    return { migrated: true, lang: lang };
  } catch (e) {
    return { migrated: false, error: (e && e.message) || String(e) };
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    transcriptReviewKey: transcriptReviewKey,
    isReviewLang: isReviewLang,
    legacyTranscriptReviewKey: legacyTranscriptReviewKey,
    draftLanguage: draftLanguage,
    migrateLegacyTranscriptDraft: migrateLegacyTranscriptDraft,
    srtEditsKey: srtEditsKey,
    backupKeyFor: backupKeyFor,
    displacedKeyFor: displacedKeyFor,
    loadSrtEdits: loadSrtEdits,
    saveSrtEdits: saveSrtEdits,
    srtPlaceholdersKey: srtPlaceholdersKey,
    loadSrtPlaceholders: loadSrtPlaceholders,
    markSrtPlaceholder: markSrtPlaceholder,
    retireLandedEdits: retireLandedEdits,
    mapRowsToBlockIdx: mapRowsToBlockIdx,
    splitReviewRowEdits: splitReviewRowEdits,
    mergeReviewEditsIntoCanonical: mergeReviewEditsIntoCanonical,
    loadPreviewLangEdits: loadPreviewLangEdits,
    loadReviewRowEdits: loadReviewRowEdits,
    migratePreviewEdits: migratePreviewEdits,
    migrateReviewSrtEdits: migrateReviewSrtEdits,
  };
}
