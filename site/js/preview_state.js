// Pure helpers for preview-page marker/edit state.

function defaultPreviewState() {
  return { mode: 'edit', markers: [], edits: {} };
}

function newKeyFor(talkId, videoSlug) {
  return 'preview_' + talkId + '_' + videoSlug;
}

function legacyKeyFor(talkId, videoSlug) {
  return 'markers_preview_' + talkId + '_' + videoSlug;
}

function coerceState(raw) {
  var out = defaultPreviewState();
  if (!raw || typeof raw !== 'object') return out;
  if (raw.mode === 'edit' || raw.mode === 'marker') out.mode = raw.mode;
  if (Array.isArray(raw.markers)) out.markers = raw.markers;
  if (raw.edits && typeof raw.edits === 'object' && !Array.isArray(raw.edits)) {
    out.edits = raw.edits;
  }
  return out;
}

// Legacy markers_preview_* key is migrated on first read and then
// removed unconditionally once the new key exists.
function loadPreviewState(talkId, videoSlug, storage) {
  var newKey = newKeyFor(talkId, videoSlug);
  var legacyKey = legacyKeyFor(talkId, videoSlug);
  var rawNew = storage.getItem(newKey);

  if (rawNew != null) {
    var parsed;
    try {
      parsed = JSON.parse(rawNew);
    } catch (_) {
      parsed = null;
    }
    if (storage.getItem(legacyKey) != null) storage.removeItem(legacyKey);
    return coerceState(parsed);
  }

  var rawLegacy = storage.getItem(legacyKey);
  if (rawLegacy != null) {
    var legacyMarkers;
    try {
      legacyMarkers = JSON.parse(rawLegacy);
    } catch (_) {
      legacyMarkers = [];
    }
    if (!Array.isArray(legacyMarkers)) legacyMarkers = [];
    var migrated = defaultPreviewState();
    // Legacy storage only ever held markers, so land the migrated state in
    // marker mode — don't hide those markers behind the new edit default.
    migrated.mode = 'marker';
    migrated.markers = legacyMarkers;
    storage.setItem(newKey, JSON.stringify(migrated));
    storage.removeItem(legacyKey);
    return migrated;
  }

  return defaultPreviewState();
}

function msToSrtTime(ms) {
  var h = Math.floor(ms / 3600000);
  var m = Math.floor((ms % 3600000) / 60000);
  var s = Math.floor((ms % 60000) / 1000);
  var mmm = ms % 1000;
  return (
    String(h).padStart(2, '0') +
    ':' +
    String(m).padStart(2, '0') +
    ':' +
    String(s).padStart(2, '0') +
    ',' +
    String(mmm).padStart(3, '0')
  );
}

function applyEditsToSrt(blocks, edits) {
  if (!blocks || !blocks.length) return '';
  var e = edits || {};
  var out = '';
  var number = 0;
  for (var i = 0; i < blocks.length; i++) {
    var b = blocks[i];
    var text = Object.prototype.hasOwnProperty.call(e, i) ? e[i] : b.text;
    // A block with no text is no subtitle: whoever reads the file passes over it, and finds the rest misnumbered.
    if (!text.trim()) continue;
    // Byte-for-byte the pipeline's writer (tools/srt_utils.py write_srt): a
    // blank line after EVERY block, INCLUDING the last, so a no-op edit
    // reproduces the file exactly instead of a one-newline diff in the PR.
    out += (number += 1) + '\n'
      + msToSrtTime(b.startMs) + ' --> ' + msToSrtTime(b.endMs) + '\n'
      + text + '\n\n';
  }
  return out;
}

// True when showPreview is re-entered for the video that is already loaded
// (e.g. a manifest refresh that re-runs route()), so the live Vimeo player and
// its playback position can be kept instead of rebuilding the iframe.
// `hasIframe` is the DOM check (passed in to keep this pure). `src` is where the
// video is now, '' when that is not known: a talk's video can be moved.
function canReusePreviewPlayer(prev, talkId, videoSlug, hasIframe, src) {
  return !!(prev && prev.player && hasIframe
    && prev.talkId === talkId && prev.videoSlug === videoSlug
    && (!src || prev.playerSrc === src));
}

// Playback position, in SECONDS, under its OWN key rather than inside the
// marker/edit payload: the frequent position writes from the overlay loop must
// not clobber the marker/edit blob.
var RESUME_THRESHOLD_SEC = 3;

function previewPosKey(talkId, videoSlug) {
  return 'sy.preview_pos.' + talkId + '.' + videoSlug;
}

function loadPreviewPos(talkId, videoSlug, storage) {
  try {
    var raw = storage.getItem(previewPosKey(talkId, videoSlug));
    if (raw == null) return 0;
    var v = parseFloat(raw);
    if (!isFinite(v) || v < 0) return 0;
    return v;
  } catch (_) {
    return 0;
  }
}

function savePreviewPos(talkId, videoSlug, storage, seconds) {
  if (typeof seconds !== 'number' || !isFinite(seconds)) return;
  var v = seconds < 0 ? 0 : seconds;
  try {
    storage.setItem(previewPosKey(talkId, videoSlug), String(v));
  } catch (_) {
    /* quota / private mode — ignore */
  }
}

function shouldResumePreviewPos(seconds) {
  return typeof seconds === 'number' && isFinite(seconds) && seconds > RESUME_THRESHOLD_SEC;
}

// The live position to persist, or null to skip. Two values must never be
// written: the fresh-entry 0 (the resume seek hasn't landed yet — it would
// wipe a saved point) and the end-of-video time (a clean restart is wanted;
// the 'ended' handler stores 0 directly). Persisting only resumable positions
// covers the first for free.
function previewPosToPersist(state) {
  if (!state || !state.talkId) return null;
  if (state._ended) return null;
  return shouldResumePreviewPos(state.currentTime) ? state.currentTime : null;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    defaultPreviewState: defaultPreviewState,
    loadPreviewState: loadPreviewState,
    applyEditsToSrt: applyEditsToSrt,
    msToSrtTime: msToSrtTime,
    canReusePreviewPlayer: canReusePreviewPlayer,
    previewPosKey: previewPosKey,
    loadPreviewPos: loadPreviewPos,
    savePreviewPos: savePreviewPos,
    shouldResumePreviewPos: shouldResumePreviewPos,
    previewPosToPersist: previewPosToPersist,
  };
}
