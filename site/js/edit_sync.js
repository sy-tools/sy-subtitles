// Edit auto-sync: replicates a talk's edit-bearing localStorage entries to a
// state file on a deterministic GitHub branch (draft PR), so signed-in users
// get background persistence and cross-device continuation.
//
// Model: the "sync document" is {version, revision, updatedAt, client, talkId,
// entries} where entries maps the exact localStorage keys (review_<talk>,
// review_srt_<talk>_*, preview_<talk>_*) to their parsed values. Safety comes
// from a per-item three-way merge against the last-synced base plus the
// Contents-API sha acting as compare-and-swap (409 on a concurrent writer).

// State file lives OUTSIDE talks/ on purpose: sync-subtitles.yml and
// deploy-pages.yml do not fire on .review-sync/**, and ci.yml's `changes`
// job counts it as neither code nor talk data, so the state file adds no
// test lane to a pull request's run. A `target` scopes the sync to one
// edited file: each target gets its own branch/state file/PR, so
// unrelated work products (a transcript vs a video's SRT) never share a PR.
function syncFilePath(talkId, target) {
  return target ? '.review-sync/' + talkId + '/' + target + '.json'
    : '.review-sync/' + talkId + '.json';
}

// localStorage key of the sync base: the last successfully synced doc + its
// blob sha (the CAS token) + the attached PR coordinates. Target-scoped keys
// use `__` (the target slug already contains single hyphens).
function syncBaseKey(talkId, target) {
  return target ? 'sy_sync_base_' + talkId + '__' + target : 'sy_sync_base_' + talkId;
}

// A target names ONE edited file within a talk and the localStorage keys that
// build it. The video-SRT target is SHARED by the preview and the review-SRT
// views of the same video+final-lang (both write the same canonical block
// store), so those two modes converge on one PR instead of fighting over the
// file. Markers/preview-mode carry no committed file and stay out of the
// file-scoped sync (still local + in "Copy backup").
function srtSyncTarget(talkId, videoSlug, lang) {
  var canon = 'srt_edits_' + talkId + '_' + videoSlug + '_' + lang;
  var held = placeholderKeyOf(canon);
  var legacyPrefix = 'review_srt_' + talkId + '_' + videoSlug + '_';
  var suffix = '_' + lang;
  return {
    slug: videoSlug + '-' + lang,
    filePath: 'talks/' + talkId + '/' + videoSlug + '/final/' + lang + '.srt',
    // The one entry keyed by the file's own block index. The legacy
    // review_srt_* leftovers are keyed by aligned ROW.
    editsKey: canon,
    fileKind: 'srt',
    // Its blob in the list `talk` is of.
    shaIn: function (talk) { return ((talk && talk._srtSha) || {})[videoSlug + '/' + lang]; },
    filter: function (key) {
      if (key === canon || key === held) return true;
      return key.indexOf(legacyPrefix) === 0 && key.slice(-suffix.length) === suffix;
    },
  };
}

function editStore() {
  return typeof transcriptReviewKey === 'function'
    ? { transcriptReviewKey: transcriptReviewKey, isReviewLang: isReviewLang, legacyTranscriptReviewKey: legacyTranscriptReviewKey,
      migrateLegacyTranscriptDraft: migrateLegacyTranscriptDraft, draftLanguage: draftLanguage }
    : require('./edit_store');
}

function transcriptSyncTarget(talkId, lang) {
  var store = editStore();
  var reviewKey = store.transcriptReviewKey(talkId, lang);
  return {
    slug: 'transcript-' + lang,
    filePath: 'talks/' + talkId + '/transcript_' + lang + '.txt',
    editsKey: reviewKey,
    editsLang: lang,
    // A state file written before drafts were keyed by language holds its
    // draft under the shared key; the file is this language's, so is the draft.
    legacyEditsKeys: [store.legacyTranscriptReviewKey(talkId)],
    fileKind: 'transcript',
    shaIn: function (talk) { return ((talk && talk._transcriptSha) || {})[lang]; },
    filter: function (key) { return key === reviewKey; },
  };
}

function isTranscriptReviewKey(key, talkId) {
  var store = editStore();
  var prefix = store.transcriptReviewKey(talkId, '');
  return key.indexOf(prefix) === 0 && store.isReviewLang(key.slice(prefix.length));
}

// What `editsKey` already holds wins over the folded-in entry, item by item.
// An entry whose text is written in another language than `lang` is left where
// it is: the shared key let one language's draft reach another's file, and
// folding it would keep it there.
function foldLegacyEntries(entries, legacyKeys, editsKey, lang) {
  var draftLanguage = editStore().draftLanguage;
  var present = (legacyKeys || []).filter(function (k) {
    if (!entries || !entries[k]) return false;
    var written = draftLanguage(entries[k].edits);
    return !written || !lang || written === lang;
  });
  if (!editsKey || !present.length) return entries;
  var out = Object.assign({}, entries);
  present.forEach(function (legacyKey) {
    var legacy = out[legacyKey], current = out[editsKey] || {};
    out[editsKey] = {
      marks: Object.assign({}, legacy.marks || {}, current.marks || {}),
      edits: Object.assign({}, legacy.edits || {}, current.edits || {}),
    };
    delete out[legacyKey];
  });
  return out;
}

// Move a talk's transcript drafts off the key every language shared: the
// device's own draft by its text (edit_store.js), then each sync base's copy
// by the transcript the base was synced to. The device's draft for that
// language must hold the base's copy too: absent there, the next sync reads the
// absence as a deletion and takes the edits out of the open pull request. The
// device's draft goes first so that the base never stands in for it.
function migrateLegacyTranscriptDrafts(talkId, storage) {
  var store = editStore();
  var result = store.migrateLegacyTranscriptDraft(talkId, storage);
  var legacyKey = store.legacyTranscriptReviewKey(talkId);
  var prefix = syncBaseKey(talkId, 'transcript-');
  var baseKeys = [];
  for (var i = 0; i < storage.length; i++) {
    var k = storage.key(i);
    if (k && k.indexOf(prefix) === 0) baseKeys.push(k);
  }
  baseKeys.forEach(function (baseKey) {
    try {
      var meta = JSON.parse(storage.getItem(baseKey));
      if (!meta || !meta.doc || !meta.doc[legacyKey]) return;
      var lang = baseKey.slice(prefix.length);
      var key = store.transcriptReviewKey(talkId, lang);
      meta.doc = foldLegacyEntries(meta.doc, [legacyKey], key, lang);
      if (!meta.doc[key]) return;
      if (storage.getItem(key) == null) storage.setItem(key, JSON.stringify(meta.doc[key]));
      storage.setItem(baseKey, JSON.stringify(meta));
    } catch (e) { /* this base stays as it was; the next open retries it */ }
  });
  return result;
}

// The sync-space predicate: ONLY the edit-bearing keys. UI-state keys
// (sy_review_*, sy.preview_pos.*, sy.sync_player.*) never sync. The shared
// pre-language transcript key stays in it so "Copy backup" still carries it.
function isSyncSpaceKey(key, talkId) {
  return key === 'review_' + talkId
    || isTranscriptReviewKey(key, talkId)
    || key.indexOf('review_srt_' + talkId + '_') === 0
    || key.indexOf('preview_' + talkId + '_') === 0
    || key.indexOf('srt_edits_' + talkId + '_') === 0
    || key.indexOf('srt_placeholders_' + talkId + '_') === 0;
}

// Canonical per-block stores (js/edit_store.js) are a bare {blockIdx: text}
// map, unlike the {marks/markers/edits} wrappers of the other entries.
function isCanonicalKey(key) { return String(key).indexOf('srt_edits_') === 0; }

// The placeholder markers of a canonical store (js/edit_store.js) have the
// same bare shape and sync as its sibling entry. They have to travel: a device
// that adopted a captured row without its marker would see an edit equal to
// the file, retire it, and push the removal back to the device that made it.
function isPlaceholderKey(key) { return String(key).indexOf('srt_placeholders_') === 0; }
function placeholderKeyOf(canonicalKey) {
  return 'srt_placeholders_' + String(canonicalKey).slice('srt_edits_'.length);
}
function isBlockMapKey(key) { return isCanonicalKey(key) || isPlaceholderKey(key); }

// A marker holds only while its edit reads the same (edit_store.js). One that
// outlived that is noise, and would keep an otherwise empty doc — and so its
// PR — alive.
function withoutEndedPlaceholders(entries) {
  Object.keys(entries).filter(isPlaceholderKey).forEach(function (heldKey) {
    var edits = entries['srt_edits_' + heldKey.slice('srt_placeholders_'.length)] || {};
    var held = entries[heldKey], live = {};
    Object.keys(held).forEach(function (idx) {
      if (held[idx] === edits[idx]) live[idx] = held[idx];
    });
    if (Object.keys(live).length) entries[heldKey] = live;
    else delete entries[heldKey];
  });
  return entries;
}

// An empty entry (e.g. everything was reverted) is treated as absent.
function entryIsEmpty(entry, key) {
  if (!entry) return true;
  if (isBlockMapKey(key)) return !Object.keys(entry).length;
  if (Object.keys(entry.marks || {}).length) return false;
  if ((entry.markers || []).length) return false;
  var edits = entry.edits || {};
  var keys = Object.keys(edits);
  for (var i = 0; i < keys.length; i++) {
    var v = edits[keys[i]];
    if (typeof v === 'string') return false;               // review: {idx: text}
    if (v && Object.keys(v).length) return false;          // preview: {lang: {idx: text}}
  }
  return true;
}

// Without `keyFilter` every sync-space key is collected — the "Copy backup"
// action backs up the whole talk.
function collectSyncEntries(talkId, storage, keyFilter) {
  var entries = {};
  for (var i = 0; i < storage.length; i++) {
    var key = storage.key(i);
    if (!key || !isSyncSpaceKey(key, talkId)) continue;
    if (keyFilter && !keyFilter(key)) continue;
    var parsed;
    try { parsed = JSON.parse(storage.getItem(key)); } catch (e) { continue; }
    if (entryIsEmpty(parsed, key)) continue;
    entries[key] = parsed;
  }
  return withoutEndedPlaceholders(entries);
}

// Sync-space keys absent from the doc are removed (a delete that won the
// merge). Returns the keys whose stored value changed, so the caller
// re-renders only then. `keyFilter` scopes BOTH the write set and the
// stale-deletion scan, so a target-scoped engine never deletes a sibling
// target's local edits.
function applySyncEntries(talkId, entries, storage, keyFilter) {
  var changed = [];
  var present = {};
  var stale = [];
  for (var i = 0; i < storage.length; i++) {
    var key = storage.key(i);
    if (key && isSyncSpaceKey(key, talkId) && (!keyFilter || keyFilter(key))) {
      present[key] = true; if (!(key in entries)) stale.push(key);
    }
  }
  Object.keys(entries).forEach(function (key) {
    var next = JSON.stringify(entries[key]);
    if (storage.getItem(key) !== next) {
      storage.setItem(key, next);
      changed.push(key);
    }
  });
  stale.forEach(function (key) {
    storage.removeItem(key);
    changed.push(key);
  });
  return changed;
}

// Flat key = JSON array [entryKey, ...path] (JSON so arbitrary text in marker
// identities cannot collide with a separator). Leaf value = JSON string.
// Items: marks.<idx>, edits.<idx> (review), edits.<lang>.<idx> (preview),
// mode, markers keyed by identity time|text (whole marker object as value).

function markerIdentity(m) { return String(m && m.time) + '|' + String((m && m.text) || ''); }

function flattenDoc(entries) {
  var flat = {};
  Object.keys(entries || {}).forEach(function (entryKey) {
    var e = entries[entryKey] || {};
    if (isBlockMapKey(entryKey)) {
      var kind = isPlaceholderKey(entryKey) ? 'placeholders' : 'blocks';
      Object.keys(e).forEach(function (idx) {
        flat[JSON.stringify([entryKey, kind, idx])] = JSON.stringify(e[idx]);
      });
      return;
    }
    var marks = e.marks || {};
    Object.keys(marks).forEach(function (idx) {
      flat[JSON.stringify([entryKey, 'marks', idx])] = JSON.stringify(marks[idx]);
    });
    var edits = e.edits || {};
    Object.keys(edits).forEach(function (k) {
      var v = edits[k];
      if (v !== null && typeof v === 'object') {
        Object.keys(v).forEach(function (idx) {
          flat[JSON.stringify([entryKey, 'edits', k, idx])] = JSON.stringify(v[idx]);
        });
      } else {
        flat[JSON.stringify([entryKey, 'edits', k])] = JSON.stringify(v);
      }
    });
    if (e.mode !== undefined) {
      flat[JSON.stringify([entryKey, 'mode'])] = JSON.stringify(e.mode);
    }
    (e.markers || []).forEach(function (m) {
      flat[JSON.stringify([entryKey, 'markers', markerIdentity(m)])] = JSON.stringify(m);
    });
  });
  return flat;
}

function unflattenDoc(flat) {
  var entries = {};
  Object.keys(flat).forEach(function (flatKey) {
    var path = JSON.parse(flatKey);
    var entryKey = path[0], kind = path[1];
    var e = entries[entryKey];
    if (!e) e = entries[entryKey] = { marks: {}, edits: {}, markers: [], blocks: {} };
    var value = JSON.parse(flat[flatKey]);
    if (kind === 'blocks' || kind === 'placeholders') {
      e.blocks[path[2]] = value;
    } else if (kind === 'marks') {
      e.marks[path[2]] = value;
    } else if (kind === 'edits') {
      if (path.length === 4) {
        if (!e.edits[path[2]]) e.edits[path[2]] = {};
        e.edits[path[2]][path[3]] = value;
      } else {
        e.edits[path[2]] = value;
      }
    } else if (kind === 'mode') {
      e.mode = value;
    } else if (kind === 'markers') {
      e.markers.push(value);
    }
  });
  Object.keys(entries).forEach(function (entryKey) {
    var e = entries[entryKey];
    e.markers.sort(function (a, b) { return (a.time || 0) - (b.time || 0); });
    // Normalize to the EXACT shape (fields and order) the app itself stores
    // (savePreviewState: {mode, markers, edits}; saveReview: {marks, edits})
    // — the "unchanged" fast path and change detection compare JSON strings,
    // so a byte-different equal doc would cause pointless pushes/re-renders.
    // A merge can leave an entry with no items (every edit deleted) — drop it.
    var isPreview = entryKey.indexOf('preview_') === 0;
    var norm = isBlockMapKey(entryKey) ? e.blocks
      : isPreview
        ? { mode: e.mode === undefined ? 'marker' : e.mode, markers: e.markers, edits: e.edits }
        : { marks: e.marks, edits: e.edits };
    if (entryIsEmpty(norm, entryKey)) delete entries[entryKey];
    else entries[entryKey] = norm;
  });
  return entries;
}

// Per-item three-way merge. For each leaf item:
//   local == remote            -> either (agreement, incl. both absent)
//   local == base              -> remote's version (only remote changed)
//   otherwise                  -> local's version (local changed; on a true
//                                 conflict local wins and the re-push carries
//                                 it to the other device)
// Deletions are just absence — no tombstones needed with a base snapshot.
// That reading of absence holds only for a remote that started from the base.
// `remoteNeverSawBase` is for one that did not: what it lacks it never held,
// so nothing was deleted there and the local item stays.
function mergeSyncDocs(baseEntries, localEntries, remoteEntries, opts) {
  var remoteNeverSawBase = !!(opts && opts.remoteNeverSawBase);
  var bf = flattenDoc(baseEntries || {});
  var lf = flattenDoc(localEntries || {});
  var rf = flattenDoc(remoteEntries || {});
  var keys = {};
  [bf, lf, rf].forEach(function (m) { Object.keys(m).forEach(function (k) { keys[k] = true; }); });
  var out = {};
  Object.keys(keys).forEach(function (k) {
    var b = bf[k], l = lf[k], r = rf[k];
    var v;
    if (l === r) v = l;
    else if (r === undefined && remoteNeverSawBase) v = l;
    else if (l === b) v = r;
    else v = l;
    if (v !== undefined) out[k] = v;
  });
  function differs(m) {
    var ka = Object.keys(out), kb = Object.keys(m);
    if (ka.length !== kb.length) return true;
    for (var i = 0; i < ka.length; i++) { if (m[ka[i]] !== out[ka[i]]) return true; }
    return false;
  }
  return {
    entries: unflattenDoc(out),
    changedVsLocal: differs(lf),
    changedVsRemote: differs(rf),
  };
}

// What is left of the local entries once the sync PR has MERGED, given what
// the merged file reads: `texts[i]` is its text at the index the edits of
// `editsKey` are keyed by. An edit is dropped only where the file reads exactly
// as the edit does — a fact about the file, whatever this device believed it
// had pushed. Everything else stays: an edit the merge did not carry, a mark
// (a note for the reviewer, never file content), and a placeholder, which
// proposed nothing.
// `sanitize` is what the push passes the whole file through. Two texts it
// makes equal produce the same pushed file, so an edit differing from the
// file only by what it strips (NBSP, zero-width) proposes nothing either.
function dropEditsInFile(localEntries, editsKey, texts, sanitize) {
  var entries = Object.assign({}, localEntries || {});
  var entry = editsKey && entries[editsKey];
  if (!entry || !texts) return entries;
  var canonical = isCanonicalKey(editsKey);
  var edits = canonical ? entry : (entry.edits || {});
  var held = canonical ? (entries[placeholderKeyOf(editsKey)] || {}) : {};
  var kept = {};
  function asPushed(text) { return sanitize ? sanitize(text) : text; }
  Object.keys(edits).forEach(function (idx) {
    var inFile = typeof edits[idx] === 'string' && typeof texts[idx] === 'string'
      && asPushed(texts[idx]) === asPushed(edits[idx]);
    if (!inFile || held[idx] === edits[idx]) kept[idx] = edits[idx];
  });
  var left = canonical ? kept : Object.assign({}, entry, { edits: kept });
  if (entryIsEmpty(left, editsKey)) delete entries[editsKey];
  else entries[editsKey] = left;
  return withoutEndedPlaceholders(entries);
}

function makeSyncDoc(talkId, entries, revision, client, nowIso) {
  return {
    version: 1,
    revision: revision,
    updatedAt: nowIso,
    client: client,
    talkId: talkId,
    entries: entries,
  };
}

// Everything injectable (gh client object, storage, timers, clock) so the
// Node suite drives it without HTTP or real time.
function createSyncEngine(opts) {
  var api = opts.api, token = opts.token, talkId = opts.talkId;
  var storage = opts.storage, fetchImpl = opts.fetchImpl;
  var setT = opts.setTimeoutFn || setTimeout;
  var clearT = opts.clearTimeoutFn || clearTimeout;
  var now = opts.now || function () { return Date.now(); };
  var isOffline = opts.isOffline || function () { return false; };
  var onStatus = opts.onStatus || function () {};
  var onRemoteApplied = opts.onRemoteApplied || function () {};
  var branch = opts.branch;
  var baseBranch = opts.base || 'main';
  var owner = opts.owner;
  var login = opts.login;
  var target = opts.target || null;               // null = whole talk
  var entryFilter = opts.entryFilter || null;
  var path = syncFilePath(talkId, target);
  function collect() { return collectSyncEntries(talkId, storage, entryFilter); }
  function apply(entries) {
    var changedKeys = applySyncEntries(talkId, entries, storage, entryFilter);
    keepTypedOver();
    return changedKeys;
  }
  function hasEdits() { return Object.keys(collect()).length > 0; }

  var DEBOUNCE_MS = 15000;   // push this long after the LAST edit
  var COALESCE_MS = 1500;    // push shortly after a field blur
  var PULL_THROTTLE_MS = 60000;
  var MAX_PUT_ATTEMPTS = 3;
  // How long a torn-down state file is refused after the teardown. It has to
  // outlast every layer that can still serve the deleted file: GitHub sends
  // the Contents API with `max-age=60`, and its read replicas trail a write by
  // seconds. Five times the longest of those — and no longer, because inside
  // this window a doc another device writes with a clock running behind ours
  // is refused too (see isTornDown).
  var TOMBSTONE_TTL_MS = 5 * 60 * 1000;
  // How long a PR answer that contradicts itself (mergedSyncPr) is asked again
  // before it is taken for "not merged". Such an answer is a stale read, so
  // the same layers bound it.
  var UNSETTLED_WAIT_MS = TOMBSTONE_TTL_MS;

  // Base meta = last synced doc + CAS sha + PR coordinates; survives reloads.
  var meta = null;
  function loadMeta() {
    try { meta = JSON.parse(storage.getItem(syncBaseKey(talkId, target))); } catch (e) { /* corrupted -> fresh */ }
    if (!meta || meta.branch !== branch) {
      meta = { doc: {}, sha: null, revision: 0, prNumber: null, prUrl: null, nodeId: null,
        prDraft: null, branch: branch };
    }
    if (!meta.onBranch) meta.onBranch = {};
  }
  loadMeta();
  // The base goes with the edits it is saved beside. While a request is out, another tab or a view
  // that was left can move both, so the base is read again with every answer.
  var gh = {};
  Object.keys(opts.gh).forEach(function (name) {
    gh[name] = function () {
      return opts.gh[name].apply(opts.gh, arguments).finally(loadMeta);
    };
  });
  // Rebuilds the real edited file (wiring provides it); its commits make the
  // draft PR diff human-readable.
  var buildFiles = opts.buildFiles || function () { return []; };
  // The one file this engine's target commits, and so the file its PR merges.
  var filePath = opts.filePath || null;
  // Never to be changed: on every sync branch there is, the page knows its own commits by it (changesOfOthers).
  var FILE_MESSAGE = 'sync: ' + talkId + ' edits';
  // Puts what a commit made by hand has changed in that file into the one made here.
  var mergeFile = opts.mergeFile;
  // How that file is read back once the PR has merged (see filesOfMerged):
  // the entry whose edits are keyed by the file's own index, and the parser
  // giving the file's text at each index.
  var editsKey = opts.editsKey || null;
  var parseFile = opts.parseFile || null;
  var canReadBack = !!(filePath && editsKey && parseFile);
  var legacyEditsKeys = opts.legacyEditsKeys || null;
  var editsLang = opts.editsLang || null;

  // Last gate before rebuilt file bytes reach GitHub. Not redundant with the
  // SPA's edit handlers: older localStorage edits can still contain NBSP. The
  // typeof guard keeps this module loadable where the twin is not present.
  var sanitize = opts.sanitize
    || (typeof sanitizeInvisible === 'function' ? sanitizeInvisible : null);

  var clientId = opts.clientId || (function () {
    var c = storage.getItem('sy_sync_client');
    if (!c) { c = Math.random().toString(36).slice(2, 8); storage.setItem('sy_sync_client', c); }
    return c;
  })();

  var status = 'idle';
  var lastError = null;
  var dirty = false;
  var editSeq = 0;
  var debounceId = null, coalesceId = null;
  var lastPullAt = 0;
  var inflight = null;
  var disposed = false;
  // Set for the whole of finalize(). It owns the chip's tone while it runs, so
  // a pull() landing in the middle (focus / visibilitychange fire one, and
  // tabbing away to GitHub during a finalize is the likeliest thing a user
  // does here) must not paint 'synced' over the progress — nor over a finalize
  // that is about to fail.
  var finalizing = false;

  function info() {
    return { status: status, prUrl: meta.prUrl, prNumber: meta.prNumber, nodeId: meta.nodeId,
      prDraft: meta.prDraft, isSubmitted: isSubmitted(), branch: branch, dirty: dirty, error: lastError };
  }
  function setStatus(s, err) { status = s; lastError = err || null; onStatus(s, info()); }
  function saveMeta() {
    // `orphaned` and `unfiled` describe edits with no base; any base that is saved ends them.
    if (meta.sha !== null) { delete meta.orphaned; delete meta.unfiled; }
    storage.setItem(syncBaseKey(talkId, target), JSON.stringify(meta));
  }

  function parseRemote(file) {
    var doc = null;
    try { doc = JSON.parse(file.content); } catch (e) { /* treat as empty */ }
    return {
      entries: foldLegacyEntries((doc && doc.entries) || {}, legacyEditsKeys, editsKey, editsLang),
      revision: (doc && doc.revision) || 0,
      writtenAt: Date.parse(doc && doc.updatedAt),
      client: doc && doc.client,
      sha: file.sha,
    };
  }

  // Was this state file written on top of the one our base is? A push lands
  // only over the file it was merged with (the blob sha is the lock) and gives
  // it a higher revision, so a file whose revision is not above our base's was
  // created anew — after a merge or a teardown deleted the branch, or a
  // finalize removed the file — by a device that never held what this base
  // holds. Its PR number would say the same and costs a request; this is in
  // the file already.
  // `baseRevision` is the revision of the very file the base is. `revision` is
  // this device's counter, which runs ahead of it once a re-created file has
  // been adopted; it stands in only for a base saved before the former existed.
  function builtOnOurBase(remote) {
    var baseRevision = meta.baseRevision !== undefined ? meta.baseRevision : (meta.revision || 0);
    return remote.sha === meta.sha || remote.revision > baseRevision;
  }

  // Another device's push on top of the state file our base is.
  function isNewer(remote) { return remote.sha !== meta.sha && builtOnOurBase(remote); }

  function isOwnUnanswered(remote) { return remote.client === clientId && remote.revision === meta.unanswered; }

  // Fold a fetched state file into local state: merge, write remote-won items
  // into storage, advance the base to the remote. The caller saves the base.
  function integrate(remote) {
    // The file our base is has nothing to add, and may lack a part of the base (lacksSubmitted).
    if (remote.sha === meta.sha) {
      if (remote.isSubmitted) { meta.sha = null; meta.prDraft = false; }
      return mergeSyncDocs(meta.doc, collect(), meta.doc);
    }
    // Our push has landed where a submission had taken the file away. All it holds was here, so only
    // what was submitted is new; the base is the two together, and the file has ours until the next push.
    var submitted = remote.submitted, news = submitted || remote;
    var held = submitted ? mergeSyncDocs(meta.doc, remote.entries, submitted.entries).entries : remote.entries;
    // What our own unanswered push holds was all here: whatever is missing now was taken back since.
    var base = isOwnUnanswered(news) ? news.entries : meta.doc || {};
    var neverSawBase = !builtOnOurBase(news);
    var merged = mergeSyncDocs(base, collect(), news.entries, { remoteNeverSawBase: neverSawBase });
    var changedKeys = apply(merged.entries);
    if (changedKeys.length) onRemoteApplied(changedKeys);
    // A base that names no file has known of the submission, or has just asked for the PR.
    if (meta.sha !== null && news.isSubmitted) meta.prDraft = false;
    // A newer file of another device says nothing of a push of ours still on its way. An older one, from
    // a read that lags, brings older texts in, and beside that push they would read as typed here.
    if (neverSawBase || isOwnUnanswered(remote)) delete meta.unanswered;
    baseMoved(held, remote.isSubmitted ? null : remote.sha, remote.revision, remote.client);
    if (submitted) meta.lacksSubmitted = true;
    meta.revision = Math.max(meta.revision || 0, remote.revision || 0, submitted ? submitted.revision : 0);
    merged.remoteNeverSawBase = neverSawBase;
    return merged;
  }

  // Has anything been typed over what the base holds? One only taken back does not count: that is
  // no reason to put a state file where there is none.
  function isTypedOverBase() { return mergeSyncDocs(meta.doc || {}, collect(), {}).changedVsRemote; }

  // The base is now this state file: one fetched and merged, or one just pushed.
  function baseMoved(entries, sha, fileRevision, client) {
    meta.doc = entries;
    meta.sha = sha;
    meta.baseRevision = fileRevision;
    meta.client = client;
    delete meta.lacksSubmitted;
    isStateGone = false;
    delete meta.unsettledSince;
  }

  // Has this browser written a corrected file made from the very state file our base is?
  function isFileSent() { return !opts.buildFiles || meta.madeFrom === meta.sha; }
  // The state file that this browser wrote and has made no file of: what it names went out in no file from here.
  // Corrections held back keep it (`unfiled`): their base is gone by the time GitHub tells of the merge.
  function unfiledState() { return meta.unfiled || (meta.client === clientId && !isFileSent() ? meta.sha : null); }
  // A push writes the state file and then the corrected file, opens the PR, and can stop between them.
  // Whoever wrote the state file last owes the rest.
  function isOwing() { return meta.client === clientId && meta.sha !== null && !isStateGone; }
  function isFileDue() { return isOwing() && !isFileSent(); }
  function isPrDue() { return isOwing() && !meta.prNumber; }
  // Submitting a PR takes the state file away, and sends the corrected one first.
  var isStateGone = false;
  function isToSend() { return dirty || isFileDue(); }
  // With a state file on the branch somebody goes on correcting, whatever was known of the PR before.
  function isSubmitted() { return (meta.sha === null || isStateGone) && meta.prDraft === false; }

  // The PR coordinates of a base are those of the branch its state file was
  // on. Once a file created anew is adopted they name the PR of the branch
  // that was, and everything addressed to "the PR" — the chip's link, a
  // re-draft, a finalize, the merged-PR check — would go to that one. A lookup
  // that fails or finds no open PR leaves them as they were. So does one that
  // names an earlier PR: numbers only grow, so the PR of a branch created anew
  // is above the one cached, and a lower number is a read of an earlier moment
  // (the lookup is cacheable, and a replica can trail even a fresh request).
  function refreshSyncPr() {
    // With no PR cached there is nothing stale: attach() and the push look it up.
    if (disposed || !meta.prNumber) return Promise.resolve();
    var shaAtAsk = meta.sha;
    return gh.findOpenPrByHead(api, token, owner, branch, fetchImpl).then(function (pr) {
      if (disposed || meta.sha !== shaAtAsk || !pr || !(pr.number > meta.prNumber)) return;
      meta.prNumber = pr.number; meta.prUrl = pr.html_url; meta.nodeId = pr.node_id;
      meta.prDraft = pr.draft !== false;
      saveMeta();
      onStatus(status, info());
    }, function () {});
  }

  // The tombstone a teardown left, while it is still in force. A timestamp
  // from the future (the clock was set back since) is as unusable as an old
  // one: honouring it would keep the guard up for an unbounded time.
  function liveTombstone() {
    var t = meta.tombstone;
    if (!t) return null;
    var age = now() - t.at;
    if (age >= 0 && age < TOMBSTONE_TTL_MS) return t;
    delete meta.tombstone;
    saveMeta();
    return null;
  }

  // Is this the state file our own teardown deleted, served again by a cache
  // or a replica that has not caught up? The exact sha is the certain case.
  // An OLDER push of the same file carries another sha, so it is recognised by
  // revision — but revision alone would also refuse a device that re-created
  // the branch from scratch, since that restarts at 1. What separates the two
  // is when the doc was written: before the teardown, or after it.
  function isTornDown(remote) {
    var t = liveTombstone();
    if (!t) return false;
    if (remote.sha === t.sha) return true;
    return remote.revision <= t.revision && !(remote.writtenAt > t.at);
  }

  var TORN_DOWN = {};

  // The sha alone comes back to null with every submission.
  function whichBase() { return meta.sha + ' ' + meta.revision; }

  // Every read that would ADOPT the remote state goes through one of these
  // two, so no path can merge a torn-down file back in.
  function readRemoteOrTornDown() {
    var baseAtRequest = whichBase();
    return gh.getFileContent(api, token, path, branch, fetchImpl).then(function (file) {
      // A push (or a teardown, or a read in another view) moved the base while
      // this GET was out, so the response cannot be ordered against it: it may
      // be the file from BEFORE our own write, and merging that against the new
      // base reads as "the remote reverted everything we just pushed".
      if (whichBase() !== baseAtRequest) return readRemoteOrTornDown();
      isStateGone = !file;
      if (!file) return null;
      var remote = parseRemote(file);
      // The file we are based on is never a ghost, whatever the tombstone says.
      if (remote.sha !== meta.sha && isTornDown(remote)) return TORN_DOWN;
      if (meta.sha === null || !isOwnUnanswered(remote)) return remote;
      return readSubmittedBefore(remote).then(function (submitted) {
        if (whichBase() !== baseAtRequest) return readRemoteOrTornDown();
        remote.submitted = submitted;
        return remote;
      });
    });
  }

  // For a caller about to write: a torn-down file is simply no file.
  function readRemote() {
    return readRemoteOrTornDown().then(function (remote) {
      return remote === TORN_DOWN ? null : remote;
    });
  }

  function readRemoteOrSubmitted(isAgain) {
    return readRemote().then(function (remote) { return remote || readSubmitted(isAgain); });
  }

  // Submitting a PR takes its state file away. What it held last is then only in the history of the
  // branch, and a push made without it takes it out of the corrected file.
  function readSubmitted(isAgain) {
    var baseAtRequest = whichBase();
    return gh.getFileVersions(api, token, path, branch, 2, fetchImpl).then(function (versions) {
      if (whichBase() !== baseAtRequest) return readRemoteOrSubmitted();
      // There was no file a moment ago: this one was written since, or its removal is not told yet.
      if (versions[0] && !isAgain) return readRemoteOrSubmitted(true);
      return lastSubmitted(versions);
    });
  }

  // The same for a push of ours that has landed: was there no file under it?
  function readSubmittedBefore(own) {
    return gh.getFileVersions(api, token, path, branch, 3, fetchImpl).then(function (versions) {
      if (versions[0] && versions[0].sha === own.sha) versions = versions.slice(1);
      return versions[0] ? null : lastSubmitted(versions);
    });
  }

  function lastSubmitted(versions) {
    var last = versions.filter(Boolean)[0];
    if (!last) return null;
    var submitted = parseRemote(last);
    submitted.isSubmitted = true;
    return isTornDown(submitted) ? null : submitted;
  }

  function armDebounce() {
    if (debounceId !== null) clearT(debounceId);
    debounceId = setT(function () { debounceId = null; flush(); }, DEBOUNCE_MS);
  }

  function notifyEdit() {
    if (disposed) return;
    loadMeta();
    // A real edit ends the wait an orphaned base imposes (markOrphanedIfBranchGone) —
    // in storage too, so that a page closed before the push still pushes it.
    if (meta.orphaned) { delete meta.orphaned; saveMeta(); }
    keepTypedOver();
    dirty = true;
    editSeq += 1;
    armPush();
  }

  function armPush() {
    armDebounce();
    if (status === 'synced' || status === 'idle' || status === 'ready') setStatus('pending');
  }

  function flushSoon() {
    if (disposed || !dirty) return;
    if (coalesceId !== null) clearT(coalesceId);
    coalesceId = setT(function () { coalesceId = null; flush(); }, COALESCE_MS);
  }

  // Never rejects: resolves to the error that stopped the push, if one did.
  function flush(fopts) {
    // force bypasses the dirty gate: the recovery path ("Retry now") must be
    // able to re-run the PR-creation tail even after the state itself pushed.
    if (disposed || !(isToSend() || isPrDue() || (fopts && fopts.force))) return Promise.resolve();
    if (inflight) return inflight.then(function () { return flush(fopts); });
    function settled(stoppedBy) { inflight = null; return stoppedBy; }
    inflight = doFlush(fopts).then(settled, settled);
    return inflight;
  }

  function clearDirty() {
    dirty = false;
    if (debounceId !== null) { clearT(debounceId); debounceId = null; }
  }

  // Reset to a pristine, un-synced base — a later edit lazily re-creates the
  // branch/PR from scratch. Reassigns the closure's meta so every reader sees it.
  function resetBase() {
    var kept = { tombstone: meta.tombstone, typedOver: meta.typedOver };
    meta = Object.assign({ doc: {}, sha: null, revision: 0, prNumber: null, prUrl: null, nodeId: null,
      prDraft: null, onBranch: {}, branch: branch }, kept);
    saveMeta();
  }

  // What is known of the corrected file on the branch, all of it as of one commit there (`at`): the `sha` a push
  // replaces it over, the version it has from main (`ofMain`), what others have changed in it by commits of their
  // own (`byHand`), the oldest first, and the commit whose version was the first to be changed there (`began`).
  function readOnBranch(ref) {
    return Promise.all([
      gh.getFileCommits(api, token, filePath, ref, fetchImpl),
      gh.getFileCommits(api, token, filePath, baseBranch, fetchImpl),
      gh.getMergeBase(api, token, baseBranch, ref, fetchImpl),
    ]).then(function (read) {
      var ofMain = read[1].map(function (c) { return c.sha; }), base = read[2];
      var since = read[0].filter(function (c) { return ofMain.indexOf(c.sha) === -1; });
      return Promise.all([readFileAt(since.length ? since[0].sha : base), readFileAt(base)]).then(function (files) {
        meta.onBranch = {
          at: ref, sha: files[0] && files[0].sha,
          ofMain: files[1] && { commit: base, sha: files[1].sha },
          began: since.length ? since[since.length - 1].parent : base, byHand: changesOfOthers(since),
        };
        saveMeta();
      });
    });
  }

  // As of now. GitHub names a branch that is gone only where it is written to: here it is just not found.
  function readOnBranchNow() {
    return readOnBranch(branch).catch(function (e) { throw e && e.status === 404 ? branchGone() : e; });
  }

  // It goes on holding under a commit of our own right on top of that one. Under any other there may be more to know,
  // even with the file the same: a branch made anew after a merge begins with the very file the last one ended with.
  function stillKnown(known, res) {
    var commit = (res && res.commit) || {}, under = (commit.parents || [])[0];
    return Object.assign({}, known, { at: under && under.sha === known.at ? commit.sha : null });
  }

  function isOwn(commit) { return commit.message === FILE_MESSAGE; }

  // From the newest commit to the oldest, as git lists them; the changes the other way round.
  function changesOfOthers(commits) {
    return commits.filter(function (c) { return !isOwn(c); }).reverse().map(function (c) {
      return { before: c.parent, after: c.sha };
    });
  }

  // The corrected file as it stood after a commit, null where there was none.
  var fileAt = {};
  function readFileAt(commit) {
    if (!fileAt[commit]) {
      fileAt[commit] = readFile(commit);
      fileAt[commit].catch(function () { delete fileAt[commit]; });
    }
    return fileAt[commit];
  }

  function readFile(ref) {
    return gh.getFileContent(api, token, filePath, ref, fetchImpl).then(function (file) {
      return file && { sha: file.sha, content: sanitize ? sanitize(file.content) : file.content };
    });
  }

  function filesToSend() {
    // Invisible characters ONLY: `content` is a whole rebuilt file, and the
    // field-level rule would collapse its newlines and destroy the SRT.
    return (buildFiles() || []).filter(function (f) {
      return !filePath || f.path === filePath;
    }).map(function (f) {
      return sanitize ? Object.assign({}, f, { content: sanitize(f.content), asRead: sanitize(f.asRead || '') }) : f;
    });
  }

  function withChanges(content, changes) {
    return changes.reduce(function (made, change) {
      return Promise.all([readFileAt(change.before), made, readFileAt(change.after)]).then(function (files) {
        return files[0] && files[2] ? mergeFile(files[0].content, files[1], files[2].content) : files[1];
      });
    }, Promise.resolve(content));
  }

  // Our file is made of the version the page has read. The branch may have another one from main, older or newer.
  function onTopOfMain(file, main) {
    return main ? mergeFile(file.asRead, file.content, main) : file.content;
  }

  // The version our edits go into: main's as of the merge base, without what others have committed to the branch.
  // Their changes go in over our edits, each once: left in here as well, what one commit had put in and a later one
  // changed stood in the file twice. A merge commit that changed the file is one of theirs: what it brought from main
  // is taken out with it and comes in with it again, and only what it left out of main's stays here. Where others and
  // main have changed the same, this is as it was when the branch began: there the branch keeps its own, whoever
  // took main in has left it so, or has said otherwise in the commit that did it.
  function withoutEdits(known) {
    var began = known.byHand.length ? readFileAt(known.began) : null;
    return Promise.all([readFileAt(known.ofMain.commit), began]).then(function (mains) {
      if (!mains[1]) return mains[0].content;
      return withChanges(mains[1].content, known.byHand).then(function (made) {
        return mergeFile(made, mergeFile(mains[1].content, made, mains[0].content), mains[1].content);
      });
    });
  }

  function besidesOurs(file, known) {
    var ofMain = known.ofMain, byHand = known.byHand || [];
    var isAsRead = !ofMain || !file.asRead || (!byHand.length && ofMain.sha === file.sha && !meta.typedOver);
    return Promise.resolve(isAsRead ? null : withoutEdits(known)).then(function (main) {
      return withChanges(onTopOfMain(file, main), byHand);
    });
  }

  // Would the PR hold anything without our edits? A change made by hand may have been taken back by hand
  // too, have been made in an edit that is taken back now, or have come from main.
  function holdsMoreThanEdits() {
    var known = meta.onBranch, file = filesToSend()[0];
    if (!known.byHand.length) return Promise.resolve(false);
    if (!file) return Promise.resolve(true);
    var ofMain = known.ofMain && file.asRead && readFileAt(known.ofMain.commit);
    return Promise.all([besidesOurs(file, known), ofMain, readFile(baseBranch)]).then(function (files) {
      return files[0] !== onTopOfMain(file, files[1] && files[1].content) && files[0] !== (files[2] && files[2].content);
    });
  }

  // Everything was reverted locally. Before destroying the shared branch, pull
  // its current state and three-way merge: a concurrent device may have synced
  // edits we never pulled. If the merged result is still empty, close the PR +
  // delete the branch and go idle (the chip hides); if it carries edits, keep
  // the PR and re-arm a normal flush to push the merged doc back. A PR with
  // changes made by hand in it stays too, without our edits. seqAtStart
  // guards a re-edit that lands mid-teardown (undo -> redo): it must re-create
  // from the pristine base, never be dropped under a lying 'idle'. Idempotent:
  // closePull swallows an already-gone PR, deleteRef an already-gone branch.
  function teardown(seqAtStart) {
    setStatus('syncing');
    function fail(e) {
      if (disposed) return e;
      var msg = e && e.message;
      var st = e && e.status;
      if (isOffline(e)) setStatus('pending', { kind: 'offline', message: msg });
      else setStatus('error', { kind: 'sync', message: msg || String(e), httpStatus: st });
      return e;
    }
    return readRemoteOrSubmitted().then(function (remote) {
      if (disposed) return;
      if (remote) { integrate(remote); saveMeta(); }
      return readOnBranchNow().then(holdsMoreThanEdits, function (e) {
        if (!isBranchGone(e)) throw e;
        return false;
      });
    }).then(function (isToStay) {
      if (disposed) return;
      if (isToStay) return doFlush({ isToStay: true });
      if (hasEdits()) {
        dirty = true;
        editSeq += 1;
        armDebounce();
        setStatus('pending');
        return;
      }
      var prNumber = meta.prNumber;
      var chain = prNumber
        ? gh.closePull(api, token, prNumber, fetchImpl)
        : Promise.resolve();
      return chain
        .then(function () { return gh.deleteRef(api, token, branch, fetchImpl); })
        .then(function () {
          if (disposed) return;
          if (meta.sha !== null) {
            meta.tombstone = { sha: meta.sha, revision: meta.revision || 0, at: now() };
          }
          resetBase();
          if (editSeq === seqAtStart) {
            clearDirty();
            setStatus('idle');
          } else {
            // A re-edit landed mid-teardown; its armed debounce re-creates
            // from the pristine base.
            setStatus('pending');
          }
        });
    }).catch(fail);
  }

  // GitHub reports a PUT/GET against a deleted branch as 404 "Branch <name> not
  // found". It means the sync branch was removed out from under us — a manual PR
  // close + branch delete on github.com, or a teardown on another device (a
  // closed PR's branch is gone). The cached prNumber/sha are stale; the cure is
  // to wipe the branch-dependent state and re-create from scratch.
  function isBranchGone(e) {
    return !!(e && e.status === 404 && /branch .*not found/i.test(e.message || ''));
  }

  function branchGone() { return Object.assign(new Error('Branch ' + branch + ' not found'), { status: 404 }); }

  function doFlush(fopts, healed) {
    var keepalive = fopts && fopts.keepalive;
    var seqSent = editSeq;
    loadMeta();
    var synced = meta.doc || {};
    var isSynced = meta.prNumber || meta.sha !== null;
    // Another tab may have torn it down since this one found that it is to stay.
    if (!hasEdits() && !(isSynced && fopts && fopts.isToStay)) {
      // Everything was reverted. If a PR/state was already synced, tear it
      // down ("no edits = no PR"); otherwise just stay idle without a request —
      // attach() covers remote adoption and a mode toggle must not cost one.
      if (isSynced) return teardown(seqSent);
      clearDirty();
      if (status !== 'idle') setStatus('idle');
      return Promise.resolve();
    }
    // Another tab has found the PR closed, and this one has not been looked at since.
    if (meta.orphaned && !(fopts && fopts.force)) {
      clearDirty();
      setStatus('pending');
      return Promise.resolve();
    }
    setStatus('syncing');
    var attempt = 0;
    var isFileAlone = false;
    var stateCommit = null;
    // The corrected file is made together with the state file, of the same edits: what is typed as they go out waits
    // for the next push. A PR can merge before that, and then only a state file tells what its file was made of.
    var files = [], madeFrom = null;

    var prMayBeStale = false;
    function integrateRemote(remote) {
      if (integrate(remote).remoteNeverSawBase) prMayBeStale = true;
      saveMeta();
    }
    function refreshPrIfStale() {
      if (!prMayBeStale) return Promise.resolve();
      prMayBeStale = false;
      return refreshSyncPr();
    }

    // First push of this session (or right after a finalize): adopt whatever
    // the sync branch already holds, re-attach its PR, or create the branch.
    function ensureRemoteBase() {
      if (meta.sha !== null && !isStateGone) return Promise.resolve();
      return readRemote().then(function (remote) {
        if (remote) return remote;
        return ensureBranch().then(function (isMadeAnew) { return isMadeAnew ? null : readSubmitted(); });
      }).then(function (remote) { if (remote) integrateRemote(remote); });
    }

    // Resolves to true for a branch that was not there before.
    function ensureBranch() {
      // A known PR with no state file is a finalized one — as long as its
      // branch is still there, and then the push below simply recreates
      // the file. A finalized PR is also the kind that gets merged, which
      // deletes the branch: say so in the words the self-heal reads.
      if (meta.prNumber) {
        return gh.getBranchHeadSha(api, token, branch, fetchImpl).then(function () { return false; }, function (e) {
          throw e && e.status === 404 ? branchGone() : e;
        });
      }
      return gh.findOpenPrByHead(api, token, owner, branch, fetchImpl).then(function (pr) {
        if (pr) {
          // existing PR on the deterministic branch (finalized on another
          // device, or the state file was lost) — reuse it
          meta.prNumber = pr.number; meta.prUrl = pr.html_url; meta.nodeId = pr.node_id;
          meta.prDraft = pr.draft !== false;
          saveMeta();
          return false;
        }
        return gh.getBranchHeadSha(api, token, baseBranch, fetchImpl).then(function (sha) {
          return gh.createRef(api, token, branch, sha, fetchImpl).then(function () { return true; }, function (e) {
            if (e && e.status === 422) return false; // branch already exists — fine
            throw e;
          });
        });
      });
    }

    // A submitted (ready) PR silently returns to draft when editing resumes —
    // new commits must never land on a PR that looks review-ready.
    // With no state file to go by it may have been submitted since it was heard of as a draft. One that
    // is a draft still, GitHub leaves as it is.
    // GitHub refuses the conversion for a PR that is merged or closed, and
    // this is the first request of the push to go out: left as a plain error
    // it would stop every push short of the request that finds the branch
    // gone, for as long as the base says "submitted". What the refusal says
    // is not parsed; the PR list is asked what became of the PR.
    function ensureDraft() {
      if (disposed || !meta.prNumber || (meta.sha !== null && meta.prDraft !== false)) return Promise.resolve();
      return gh.convertPullToDraft(token, meta.nodeId, fetchImpl).then(function () {
        meta.prDraft = true;
        saveMeta();
      }, function (refusal) {
        return syncPrIsClosed().then(function (closed) {
          if (!closed) throw refusal;
          var e = new Error((refusal && refusal.message) || 'The sync PR is closed');
          e.syncPrClosed = true;
          throw e;
        }, function () { throw refusal; });
      });
    }

    // Commit the rebuilt real file (the target's transcript/SRT) so the PR diff
    // stays human-readable.
    function pushFiles() {
      if (disposed) return Promise.resolve();
      var chain = Promise.resolve();
      files.forEach(function (file) {
        chain = chain.then(function () {
          var tries = 0;
          function put() {
            var known = meta.onBranch;
            tries += 1;
            return besidesOurs(file, known).then(function (content) {
              return gh.putFile(api, token, {
                path: file.path, branch: branch,
                message: FILE_MESSAGE,
                content: content, sha: known.sha || undefined,
                keepalive: keepalive,
              }, fetchImpl);
            }).then(function (res) {
              // Another tab may have asked again meanwhile, about a version that this one did not replace.
              meta.onBranch = Object.assign(stillKnown(known, res), { sha: (res && res.content && res.content.sha) || null });
              meta.fileCommit = (res && res.commit && res.commit.sha) || null;
              meta.madeFrom = madeFrom;
              saveMeta();
            }, function (e) {
              if (!e || (e.status !== 409 && e.status !== 422) || tries === MAX_PUT_ATTEMPTS) throw e;
              return askAgain();
            });
          }
          // Somebody else may have written the file. It is the older one only while the state file is
          // still the one ours was made from.
          function askAgain() {
            return readOnBranchNow().then(readRemoteOrTornDown).then(function (remote) {
              if (remote && remote.sha === madeFrom) return put();
              if (remote && isNewer(remote)) integrateRemote(remote);
            });
          }
          if (!filePath) return put();
          if (!stateCommit) return askAgain();
          // As of our state file: one that another device writes after it is newer than ours, and must stop it (409).
          return meta.onBranch.at ? put() : readOnBranch(stateCommit).then(put);
        });
      });
      return chain;
    }

    function push() {
      if (disposed) return Promise.resolve();
      attempt += 1;
      // Not what the push began with: a pull may have landed since and moved the base.
      var local = collect(), shaAtPut = meta.sha;
      files = filesToSend();
      seqSent = editSeq;
      var revision = (meta.revision || 0) + 1;
      meta.unanswered = revision;
      saveMeta();
      var doc = makeSyncDoc(talkId, local, revision, clientId, new Date(now()).toISOString());
      return gh.putFile(api, token, {
        path: path,
        branch: branch,
        message: 'sync: edit state for ' + talkId,
        content: JSON.stringify(doc, null, 2) + '\n',
        sha: meta.sha || undefined,
        keepalive: keepalive,
      }, fetchImpl).then(function (res) {
        isStateGone = false;
        meta.onBranch = stillKnown(meta.onBranch, res);
        stateCommit = (res && res.commit && res.commit.sha) || null;
        madeFrom = (res && res.content && res.content.sha) || null;
        saveMeta();
        // GitHub does not refuse a write over a file that has been taken away: submitted since our base,
        // it may have held more than ours.
        if (shaAtPut && res && res.isNew) throw Object.assign(new Error('The state file was submitted'), { status: 409 });
        // Unless a read has moved the base meanwhile: it may hold more than this push.
        if (meta.sha !== shaAtPut) return;
        delete meta.unanswered;
        baseMoved(local, madeFrom, revision, clientId);
        meta.revision = revision;
        saveMeta();
      }).catch(function (e) {
        // CAS: someone else wrote the file since our base sha. Refresh, merge,
        // retry — the sha is the lock, the merge preserves both sides.
        if (e && e.status === 409 && attempt < MAX_PUT_ATTEMPTS) {
          return readRemoteOrSubmitted().then(function (remote) {
            if (!remote) { meta.sha = null; return push(); }
            integrateRemote(remote);
            return ensureDraft().then(push);
          });
        }
        throw e;
      });
    }

    function ensurePr() {
      if (disposed || meta.prNumber) return Promise.resolve();
      var title = 'Edit sync: ' + talkId + ' (' + login + ')';
      var body = 'Automated **draft** PR carrying in-progress review/preview edits from the SPA.\n\n'
        + '- State file: `' + path + '`\n'
        + '- Branch: `' + branch + '`\n\n'
        + 'It is updated in the background while the user edits, and is flipped to '
        + 'ready-for-review (real files committed, state file removed) when the user '
        + 'finalizes from the app. Do not merge while draft.';
      function adopt(pr) {
        meta.prNumber = pr.number; meta.prUrl = pr.html_url; meta.nodeId = pr.node_id;
        meta.prDraft = pr.draft !== false;
        saveMeta();
      }
      return gh.createPull(api, token,
        { head: branch, base: baseBranch, title: title, body: body, draft: true }, fetchImpl)
        .then(adopt, function (e) {
          if (e && e.status === 422 && /draft/i.test(e.message || '')) {
            return gh.createPull(api, token,
              { head: branch, base: baseBranch, title: title, body: body }, fetchImpl).then(adopt);
          }
          if (e && e.status === 422 && /already exists/i.test(e.message || '')) {
            return gh.findOpenPrByHead(api, token, owner, branch, fetchImpl)
              .then(function (pr) { if (pr) adopt(pr); });
          }
          throw e;
        });
    }

    return ensureRemoteBase().then(refreshPrIfStale).then(function () {
      if (disposed) return;
      // Same doc as the last push (e.g. an edit typed and reverted): no PUT,
      // but still make sure the PR exists (its creation may have failed).
      var unchanged = (meta.sha !== null || isSubmitted()) && !meta.lacksSubmitted
        && JSON.stringify(collect()) === JSON.stringify(meta.doc || {});
      isFileAlone = unchanged && isFileDue();
      if (isFileAlone) { files = filesToSend(); madeFrom = meta.sha; }
      var step = isFileAlone ? ensureDraft().then(pushFiles)
        : unchanged ? Promise.resolve()
        : ensureDraft().then(push).then(pushFiles);
      return step.then(refreshPrIfStale).then(ensurePr).then(function () {
        if (disposed || meta.sha === null || meta.prDraft !== false) return;
        // Last heard of as submitted, or found only now. While its state file is there somebody goes on
        // correcting it; without one it was submitted together with this push.
        return readRemote().then(function (remote) { return remote && ensureDraft(); });
      }).then(function () {
        if (disposed) return;
        if (editSeq === seqSent) clearDirty();
        // The state file of another tab has gone out since ours. That tab may be closed by now, without its file.
        if (files.length && isFileDue()) armDebounce();
        // A finalize that pre-flushed owns the chip until it is done: 'synced'
        // here would flash a green "done" three requests too early.
        if (!finalizing) setStatus(isToSend() ? 'pending' : isSubmitted() ? 'ready' : 'synced');
      });
    }).catch(function (e) {
      if (disposed) return;
      // Self-heal a branch deleted out from under us (closed PR + deleted branch,
      // externally or on another device): wipe the stale branch/PR coordinates
      // and re-create the branch, state file and a fresh draft PR. One retry only
      // — `healed` guards against a loop if the re-create somehow 404s again.
      // A branch gone because its PR MERGED landed some of these edits: they
      // are dropped first, so the fresh PR proposes only what is new. A lookup
      // or a read that fails rejects into the handler below — pushing on a
      // guess would propose the landed edits again.
      // A PR found merged by the re-draft (ensureDraft) is the same news.
      // One found closed without a merge is, unless its branch outlived it:
      // then the state file is still the one this base was pushed to, and
      // only the PR is forgotten. Wiping the base there would turn an edit
      // removed here since the last push into one the remote "added".
      var prClosed = !!(e && e.syncPrClosed);
      if ((isBranchGone(e) || prClosed) && isFileAlone) {
        // A PR somebody has closed is opened again by an edit, not by a file left unsent.
        setStatus('pending');
        return pull(true).then(function () { return e; });
      }
      if ((isBranchGone(e) || prClosed) && !healed) {
        return mergedSyncPr().then(function (mergedPr) {
          var branchOutlivedPr = !mergedPr && prClosed ? syncBranchExists() : Promise.resolve(false);
          return branchOutlivedPr.then(function (outlived) {
            if (disposed) return;
            if (outlived) { forgetSyncPr(); return doFlush(fopts, true); }
            return filesOfMerged(mergedPr).then(function (files) {
              if (disposed) return;
              dropDecided(files, synced);
              resetBase();
              return doFlush(fopts, true);
            });
          });
        });
      }
      throw e;
    }).catch(function (e) {
      if (disposed) return e;
      // A rejected promise can carry a falsy reason, so read through e defensively.
      var msg = e && e.message;
      var status = e && e.status;
      if (isOffline(e)) setStatus('pending', { kind: 'offline', message: msg });
      else if (status === 401) setStatus('error', { kind: 'auth', message: msg });
      else setStatus('error', { kind: 'sync', message: msg || String(e), httpStatus: status });
      return e;
    });
  }

  // The base says these local edits are synced, yet the state file is not
  // there. Two things look like that and they call for opposite answers, so
  // ask which one it is:
  //  - the branch still exists: a finalize on another device removed the state
  //    file and left the PR submitted. Pushing now would drag it back to draft;
  //  - the branch is gone (PR closed + branch deleted, here or elsewhere). The
  //    edits are then on no branch at all, and the merge in pull() would read
  //    "base == local, remote absent" as nothing to do — leaving edits on
  //    screen under a hidden chip. So the base is wiped and the chip says "not
  //    synced". But nothing is pushed for it: a maintainer may have closed the
  //    PR, and opening a page must not reopen it. `orphaned` holds the push
  //    back, across reloads, until the user edits (notifyEdit) or asks for a
  //    sync (a forced flush).
  //    A MERGED PR is the third case, and its files are what tells it apart
  //    per edit: one it has decided on is dropped here, on the device, so
  //    that it is never proposed a second time — by then over whatever the
  //    block has become. Every other edit stays held.
  function markOrphanedIfBranchGone() {
    var shaAtProbe = meta.sha;
    return gh.getBranchHeadSha(api, token, branch, fetchImpl).then(function () {
      if (disposed) return;
      // A branch in place has no PR answer outstanding. A stamp left standing
      // would let a merge long after give up on its first stale read.
      if (meta.unsettledSince !== undefined) { delete meta.unsettledSince; saveMeta(); }
      if (status === 'pending' || (status === 'synced' && isSubmitted())) setStatus(restingStatus());
    }, function (e) {
      if (!e || e.status !== 404) throw e;
      function holdBack(left, isJudged) {
        // One typed while we were asking, in this tab or another, opens the PR again, as any other does.
        var isTypedSince = isTypedOverBase(), unfiled = unfiledState();
        resetBase();
        if (!Object.keys(left).length) { clearDirty(); setStatus('idle'); return; }
        if (!isTypedSince) {
          clearDirty();
          Object.assign(meta, { orphaned: true, judged: isJudged, unfiled: unfiled });
          saveMeta();
        }
        setStatus('pending');
      }
      return mergedSyncPr().then(filesOfMerged).then(function (files) {
        // A push re-created the branch while we were asking: its base stands.
        if (disposed || meta.sha !== shaAtProbe) return;
        holdBack(dropDecided(files, meta.doc || {}), files.isOfMerged);
      }, function (lookupError) {
        if (lookupError && lookupError.status === 401) throw lookupError;
        if (disposed || meta.sha !== shaAtProbe) return;
        // An answer GitHub never settles is, past the wait, "not merged":
        // every edit is kept and held back.
        if (lookupError && lookupError.unsettled && unsettledForTooLong()) { holdBack(collect()); return; }
        // Unknown is not "closed": the base holds the PR number, and without
        // it nothing can find the merge once the answer does come. Keep it,
        // so the next pull asks again — but the edits are on no branch
        // meanwhile, and the chip has to say so.
        setStatus('pending');
      });
    });
  }

  function syncBranchExists() {
    return gh.getBranchHeadSha(api, token, branch, fetchImpl).then(function () { return true; }, function (e) {
      if (e && e.status === 404) return false;
      throw e;
    });
  }

  // The PR is closed and its branch lives on: the base stays, a push opens a
  // new PR from the branch.
  function forgetSyncPr() {
    meta.prNumber = null; meta.prUrl = null; meta.nodeId = null; meta.prDraft = null;
    delete meta.unsettledSince;
    saveMeta();
  }

  // Has the PR of this base gone unsettled (see mergedSyncPr) for longer than
  // a stale read can explain? The first such answer starts the clock, in the
  // base, so that reloads do not restart it; a base that moves on (baseMoved),
  // a branch found in place and an answer that settles end it. A stamp from
  // the future (the clock was set back since) starts it over, as for the
  // tombstone.
  function unsettledForTooLong() {
    var age = meta.unsettledSince === undefined ? -1 : now() - meta.unsettledSince;
    if (age < 0) {
      meta.unsettledSince = now();
      saveMeta();
      return false;
    }
    return age >= UNSETTLED_WAIT_MS;
  }

  // Is the PR this base names no longer open? One head holds one open PR at a
  // time, so a later PR of the branch says so as surely as the PR's own state.
  // False when it cannot be asked.
  function syncPrIsClosed() {
    var known = meta.prNumber;
    if (!gh.listPrsByHead || !known) return Promise.resolve(false);
    return gh.listPrsByHead(api, token, owner, branch, fetchImpl).then(function (prs) {
      return (prs || []).some(function (pr) {
        return pr.number > known || (pr.number === known && (pr.merged || pr.state !== 'open'));
      });
    });
  }

  function editsOf(entries) {
    var entry = entries[editsKey] || {};
    return isCanonicalKey(editsKey) ? entry : entry.edits || {};
  }

  function withoutDecided(files) {
    return files.reduce(function (left, texts) { return dropEditsInFile(left, editsKey, texts, sanitize); }, collect());
  }

  // `synced` are the edits as of the last sync. One typed since was in no file the page had sent, though its wording
  // may have been, as an earlier one or as the original: only the merged file tells of it.
  function dropDecided(files, synced) {
    // The last state file of the PR, where it is newer than that. By now another tab may have the base of the next PR.
    var last = files.lastState && files.prNumber === meta.prNumber && isNewer(files.lastState) ? files.lastState : null;
    // A push of our own whose answer never came was the last sync all the same.
    var before = editsOf(last && isOwnUnanswered(last) ? last.entries : synced), after = last ? editsOf(last.entries) : before;
    var edits = editsOf(collect()), typedSince = {}, changedSince = {}, wentOut = {};
    Object.keys(edits).forEach(function (i) {
      if (edits[i] !== before[i]) typedSince[i] = null;
      // Another device has reworded it or taken it back. That is the one to have it: from here it would go out as it was.
      else if (after[i] !== before[i]) changedSince[i] = edits[i];
    });
    var sent = files.sent.map(function (texts) { return Object.assign({}, texts, typedSince); });
    var left = withoutDecided([files.merged, changedSince].concat(sent));
    Object.keys(edits).forEach(function (i) { if (!(i in editsOf(left))) stillShown[i] = edits[i]; });
    files.sent.slice().reverse().forEach(function (texts) { Object.assign(wentOut, texts); });
    // What was typed here meanwhile is over the wording that this page has shown, and not over that device's.
    Object.keys(typedSince).filter(function (i) { return after[i] !== before[i]; }).forEach(function (i) {
      if (i in before) wentOut[i] = before[i]; else delete wentOut[i];
    });
    var changedKeys = apply(left);
    keepTypedOver(wentOut);
    if (changedKeys.length) onRemoteApplied(changedKeys, true);
    return left;
  }

  // An edit typed over one that has merged is a change of what main has by now, and not of what the page has read. So
  // the wording it was typed over is kept beside it: that is what it and main have in common, whatever others have
  // made of it there. One let go of can be typed over too, until the page has drawn its rows anew.
  var stillShown = {};
  function keepTypedOver(wentOut) {
    var known = Object.assign({}, stillShown, meta.typedOver, wentOut), kept = {};
    if (!Object.keys(known).length) return;
    var edits = editsOf(collect());
    Object.keys(known).forEach(function (i) { if (i in edits) kept[i] = known[i]; });
    if (Object.keys(kept).length) meta.typedOver = kept; else delete meta.typedOver;
    saveMeta();
  }

  function typedOver() { return meta.typedOver || {}; }

  function notifyRedraw() { stillShown = {}; }

  // The PR this base was synced with, if it merged — null if it did not, or
  // if the cached number cannot be trusted to be that PR.
  // The deterministic branch name is shared by every PR generation, and the
  // cached number can be an earlier generation's: a pull adopts the state file
  // another device pushed for its own, newer PR, and the number stays. The
  // state this base holds was on the branch that is now gone, so its PR is
  // the newest one opened from it; an older number says nothing about these
  // edits. Without a number, or wired without the lookup, nothing is known
  // either. "Not merged" keeps every edit, held back.
  // Rejects when the answers cannot both be true: GitHub closes a PR as its
  // head branch is deleted, so "open" beside a branch that is gone — or a
  // list that does not reach our PR yet — is a read of an earlier moment,
  // not a closed PR. The caller treats it as a lookup that failed.
  function mergedSyncPr() {
    var known = meta.prNumber;
    if (!gh.listPrsByHead || !known) return Promise.resolve(null);
    return newestSyncPr().then(function (newest) {
      if (newest && newest.number > known) return null;
      var settled = newest && newest.number === known && (newest.merged || newest.state !== 'open');
      if (!settled) {
        var e = new Error('GitHub has not settled what became of sync PR #' + known);
        e.unsettled = true;
        throw e;
      }
      return newest.merged ? newest : null;
    });
  }

  function newestSyncPr() {
    return gh.listPrsByHead(api, token, owner, branch, fetchImpl).then(function (prs) {
      return (prs || []).reduce(function (a, pr) { return !a || pr.number > a.number ? pr : a; }, null);
    });
  }

  // The files that tell which edits a merged PR has decided on: the `merged`
  // one and the last that the page had `sent`, each as its texts by the index
  // the edits are keyed with. Null for one there is nothing to compare with (no
  // merge, no such file, an unreadable one).
  // The merged file tells of most. One it reads otherwise was changed on the
  // branch by somebody else, or stands there under another index; it is
  // decided on as well, if the last file the page had sent held it. Kept, it
  // would go out again with the next edit, over what it was changed to.
  // Where the base does not know the PR, the last one of the branch may be of
  // a later round than these edits: its merged file says nothing of them, but
  // the last file sent to it does.
  // Files, and not this device's record of its pushes: a state file can be on
  // the branch with no file behind it. The record only tells what a file that
  // is there was made of.
  // A failed request rejects. It is not "nothing landed" — the caller must
  // neither clear on it nor forget the PR that finds the merge.
  function filesOfMerged(pr) {
    if (!canReadBack) return Promise.resolve({ merged: null, sent: [] });
    // As it is now: a push that ends before GitHub has answered saves another base.
    var unfiled = unfiledState();
    if (!pr || !pr.mergeCommitSha) {
      return newestSyncPr().then(function (newest) {
        var isMerged = !!(newest && newest.merged);
        return Promise.resolve(isMerged ? sentTo(newest, unfiled) : NOTHING_SENT).then(function (found) {
          return { merged: null, sent: found.edits, isOfMerged: isMerged };
        });
      });
    }
    return readFile(pr.mergeCommitSha).then(function (file) {
      var merged = textsOf(file);
      var isAll = !Object.keys(editsOf(withoutDecided([merged]))).length;
      return Promise.resolve(isAll ? NOTHING_SENT : sentTo(pr, unfiled)).then(function (found) {
        return { merged: merged, sent: found.edits, lastState: found.lastState, prNumber: pr.number, isOfMerged: true };
      });
    });
  }

  function textsOf(file) {
    try { return parseFile(file.content); } catch (e) { return null; }
  }

  // The last state file of the PR, and the `edits` that its last corrected file from the page had, in two lists. Those
  // that the state file beside that one names, where they stand in it: by then under whatever index, for others may
  // have moved them. And those of the last state file, which can be newer. An earlier file says nothing: what it held
  // may have been reworded, and then typed again and never sent.
  var NOTHING_SENT = { edits: [], lastState: null };
  function sentTo(pr, unfiled) {
    return Promise.all([
      gh.getFileCommits(api, token, filePath, pr.headSha, fetchImpl),
      gh.getFileVersions(api, token, path, pr.headSha, 2, fetchImpl),
    ]).then(function (read) {
      // Submitting the PR has taken the state file away.
      var commits = read[0], own = commits.map(isOwn).indexOf(true), version = read[1].filter(Boolean)[0];
      var lastState = version ? parseRemote(version) : null;
      if (own === -1) return { edits: [], lastState: lastState };
      var sha = commits[own].sha;
      return Promise.all([readFileAt(sha), gh.getFileContent(api, token, path, sha, fetchImpl)]).then(function (at) {
        var file = at[0], beside = at[1] && parseRemote(at[1]);
        // A state file goes up before the file that is made of it, and another device's file can land between them.
        var isAnothers = beside && beside.sha === unfiled;
        return Promise.all([
          file && lastState ? editsOfLast(lastState, file) : {},
          // Without the oldest commit, which has made the file.
          file && beside && !isAnothers ? editsIn(file.content, editsOf(beside.entries), changesOfOthers(commits.slice(own, -1))) : {},
        ]);
      }).then(function (edits) { return { edits: edits, lastState: lastState }; });
    });
  }

  // An older page put what was typed as a state file went out into the corrected file at once, and only the next state
  // file names it. The last one can also be there with no file behind it. So its edits count where the file has them
  // under their own index, and all of them where this browser has made the file of it, however others have changed them.
  function editsOfLast(state, file) {
    var asPushed = sanitize || String, edits = editsOf(state.entries), texts = textsOf(file) || {}, found = {};
    var isMadeHere = state.sha === meta.madeFrom && file.sha === meta.onBranch.sha;
    Object.keys(edits).forEach(function (i) {
      var isIn = isMadeHere ? !edits[i] || i in texts : i in texts && asPushed(texts[i]) === asPushed(edits[i]);
      if (isIn) found[i] = edits[i];
    });
    return found;
  }

  // An edit was made over the rows the page had read, and those lack what others had changed by then, on the branch or
  // on main. So one that is not in the file as it was sent is looked for in it without their last change, and so on.
  function editsIn(content, edits, changes) {
    var asPushed = sanitize || String, found = {}, left = {};
    var all = Object.values(textsOf({ content: content }) || {}).map(asPushed);
    Object.keys(edits).forEach(function (i) {
      // One that was emptied is in no file.
      (!edits[i] || all.indexOf(asPushed(edits[i])) !== -1 ? found : left)[i] = edits[i];
    });
    var last = changes[changes.length - 1];
    if (!last || !Object.keys(left).length) return Promise.resolve(found);
    return withChanges(content, [{ before: last.after, after: last.before }]).then(function (made) {
      return editsIn(made, left, changes.slice(0, -1));
    }).then(function (more) { return Object.assign(found, more); });
  }

  // The page used to go by the merged file alone, so a browser may hold edits back that were decided on. The files
  // of a merged PR are asked about them once (`judged`): they tell no more the next time, and the base that told
  // which state file this browser had made no file of is gone by then.
  var isHoldChecked = false;
  function letGoOfDecided() {
    if (isHoldChecked || meta.judged) return Promise.resolve();
    var held = collect();
    return filesOfMerged(null).then(function (files) {
      isHoldChecked = true;
      if (disposed) return;
      dropDecided(files, held);
      if (files.isOfMerged) { meta.judged = true; saveMeta(); }
      endHoldOfNothing();
    });
  }

  // The edits an orphaned base held back can all go without a push — retired
  // once the file caught up with them, or decided on. Nothing is un-synced then.
  function endHoldOfNothing() {
    if (!meta.orphaned || dirty || Object.keys(collect()).length) return;
    delete meta.orphaned;
    saveMeta();
    setStatus('idle');
  }

  function pull(force) {
    if (disposed) return Promise.resolve();
    var t = now();
    var isTooSoon = !force && t - lastPullAt < PULL_THROTTLE_MS;
    if (!isTooSoon) lastPullAt = t;
    return (isTooSoon ? Promise.resolve() : takeRemoteIn()).then(sendWhatIsLeft);
  }

  // What an earlier push did not get through goes out by itself, once the page is looked at again.
  function sendWhatIsLeft() {
    if (disposed || debounceId !== null || inflight) return;
    if (isToSend()) armPush();
    else if (isPrDue()) armDebounce();
  }

  function takeRemoteIn() {
    return readRemoteOrTornDown().then(function (remote) {
      if (remote === TORN_DOWN) {
        // With no base it is plainly "no file". With a base — the branch was
        // re-created after the teardown — the stale read says nothing about
        // the file we now hold, absence included: acting on it would probe for
        // a deleted branch and could reset a base that is perfectly alive.
        if (meta.sha !== null) return;
        remote = null;
      }
      if (!remote) {
        // Un-synced edits from a previous session fire no notifyEdit(), so a
        // push is armed here rather than waiting for a fresh edit.
        var isUnsent = isTypedOverBase();
        if (isUnsent && meta.orphaned) {
          clearDirty();
          setStatus('pending');
          return letGoOfDecided();
        }
        if (isUnsent) {
          dirty = true;
          editSeq += 1;
          armDebounce();
          setStatus('pending');
          return;
        }
        // A base that names a state file (sha) or a PR claims a branch. With
        // no state file on it, check the branch is still there — whether or
        // not edits remain: a base left pointing at a dead PR keeps the chip
        // on it and sends the next edit to a branch that does not exist.
        if (meta.sha !== null || meta.prNumber) return markOrphanedIfBranchGone();
        endHoldOfNothing();
        return;
      }
      if (remote.sha === meta.sha) {
        if (isToSend() || finalizing) return;
        // Storage can move away from the base with no notifyEdit behind it —
        // the SPA retires an edit once the loaded file already has its text.
        // Nobody would push that, and the PR would go on proposing it.
        if (mergeSyncDocs(meta.doc || {}, collect(), remote.entries).changedVsRemote) {
          dirty = true;
          editSeq += 1;
          armDebounce();
          setStatus('pending');
          return;
        }
        if (status !== 'synced') setStatus('synced');
        return;
      }
      var merged = integrate(remote);
      saveMeta();
      if (merged.changedVsRemote) {
        dirty = true;
        editSeq += 1;
        armDebounce();
        setStatus('pending');
      } else if (!isToSend() && !finalizing) {
        setStatus('synced');
      }
      if (merged.remoteNeverSawBase) return refreshSyncPr();
    }).catch(function (e) {
      // A rejected promise can carry a falsy reason, so read status defensively.
      var status = e && e.status;
      if (status === 401) { setStatus('error', { kind: 'auth', message: e && e.message }); return; }
      // Offline / transient pull failures are silent: the next focus retries.
    });
  }

  // On talk open: adopt the remote state and re-attach the PR coordinates
  // (cached in the base meta, else looked up by the deterministic head —
  // a finalized-on-another-device PR surfaces here as the 'ready' state).
  function attach() {
    if (disposed) return Promise.resolve();
    return pull(true).then(function () {
      if (meta.prNumber) {
        // Only over a pull that had nothing to say: 'pending' is its "these
        // edits are on no branch" and 'error' its revoked token, and a cached
        // PR answers neither.
        var quiet = status === 'idle' || status === 'synced';
        if (isSubmitted() && !dirty && quiet) setStatus('ready');
        return;
      }
      return gh.findOpenPrByHead(api, token, owner, branch, fetchImpl).then(function (pr) {
        if (!pr && isPrDue() && !isToSend()) return flush();
        if (!pr) return;
        meta.prNumber = pr.number; meta.prUrl = pr.html_url; meta.nodeId = pr.node_id;
        meta.prDraft = pr.draft !== false;
        saveMeta();
        if (isSubmitted() && !dirty) setStatus('ready');
        else onStatus(status, info());
      }).catch(function () { /* PR lookup is cosmetic — never fail attach */ });
    });
  }

  // The resting tone this engine should be wearing, computed from what is
  // actually true right now. A finalize that fails cannot replay a status it
  // snapshotted on the way in: its own pre-flush may have pushed everything
  // (so 'pending' would be a lie no debounce ever clears) or may have been
  // mid-flight (so the snapshot is a transient 'syncing' and the chip spins
  // forever). An error already on the chip is a diagnosis — never overwrite it.
  function restingStatus() {
    if (status === 'error') return null;
    if (isToSend()) return 'pending';
    return isSubmitted() ? 'ready' : 'synced';
  }

  // Resolves to the sha of the state file (null with none) once the corrected file holds all of it.
  // Submitting deletes it, and with it the only other copy of what was not sent.
  function sendAll() {
    return (isToSend() ? flush({ force: true }) : inflight || Promise.resolve()).then(function (stoppedBy) {
      if (stoppedBy) throw stoppedBy;
      if (isFileDue()) throw Object.assign(new Error('The corrected file could not be made'), { isFileDue: true });
      if (disposed && dirty) throw new Error('The last correction was not sent');
      return readRemoteOrTornDown();
    }).then(function (remote) {
      if (remote && isNewer(remote)) { integrate(remote); saveMeta(); }
      if (!remote || isFileSent()) return remote;
      // Another device wrote this state file. It may not have come to the corrected one, or ours,
      // made from the state file before, may have got in ahead of it.
      return gh.getFileCommits(api, token, filePath, branch, fetchImpl).then(function (commits) {
        var last = commits.filter(isOwn)[0];
        return last && last.sha !== meta.fileCommit ? gh.getFileContent(api, token, path, last.sha, fetchImpl) : null;
      }).then(function (besideIt) {
        if (!besideIt || besideIt.sha !== remote.sha) { meta.client = clientId; saveMeta(); }
        return remote;
      });
    }).then(function (remote) {
      return isToSend() ? sendAll() : remote && meta.sha;
    });
  }

  // Fully reversible: the next edit re-drafts the PR and recreates the state
  // file (see ensureDraft).
  function finalize() {
    if (disposed || !meta.prNumber) return Promise.reject(new Error('no sync PR to finalize'));
    // The UI lock should prevent this, but the engine holds its own invariant:
    // two overlapping runs would have the first's tail clear `finalizing` while
    // the second is still working.
    if (finalizing) return Promise.reject(new Error('already finalizing'));
    // The chip is the only feedback this action has — it is fired from a
    // dropdown item that closes itself — so claim the progress tone BEFORE the
    // first call goes out. The claim is a flag, not the status string: pull()
    // and the pre-flush both write that string, and a guard keyed on it would
    // be skipped, leaving the chip claiming "synced" for a PR nobody finalized.
    finalizing = true;
    setStatus('syncing');
    return sendAll().then(function (stateSha) {
      if (!stateSha) return;
      return gh.deleteFile(api, token, {
        path: path, branch: branch,
        message: 'sync: finalize ' + talkId, sha: stateSha,
      }, fetchImpl);
    }).then(function () {
      return gh.markPullReady(token, meta.nodeId, fetchImpl);
    }).then(function () {
      meta.prDraft = false;
      meta.sha = null; // the state file is gone; the next push recreates it
      saveMeta();
      finalizing = false;
      // Guarded like every other tail: once destroyed this chip belongs to
      // whatever talk the user opened instead.
      if (!disposed) setStatus('ready');
      return { number: meta.prNumber, html_url: meta.prUrl };
    }).catch(function (e) {
      finalizing = false;
      if (!disposed) {
        var back = restingStatus();
        if (back) setStatus(back);
      }
      throw e;
    });
  }

  // Resolves once any in-flight flush settles.
  function destroy() {
    disposed = true;
    if (debounceId !== null) { clearT(debounceId); debounceId = null; }
    if (coalesceId !== null) { clearT(coalesceId); coalesceId = null; }
    return inflight || Promise.resolve();
  }

  return {
    notifyEdit: notifyEdit,
    flushSoon: flushSoon,
    flush: flush,
    pull: pull,
    attach: attach,
    finalize: finalize,
    destroy: destroy,
    getInfo: info,
    isToSend: isToSend,
    typedOver: typedOver,
    notifyRedraw: notifyRedraw,
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    syncFilePath: syncFilePath,
    syncBaseKey: syncBaseKey,
    srtSyncTarget: srtSyncTarget,
    transcriptSyncTarget: transcriptSyncTarget,
    isSyncSpaceKey: isSyncSpaceKey,
    foldLegacyEntries: foldLegacyEntries,
    migrateLegacyTranscriptDrafts: migrateLegacyTranscriptDrafts,
    entryIsEmpty: entryIsEmpty,
    collectSyncEntries: collectSyncEntries,
    applySyncEntries: applySyncEntries,
    markerIdentity: markerIdentity,
    flattenDoc: flattenDoc,
    unflattenDoc: unflattenDoc,
    mergeSyncDocs: mergeSyncDocs,
    dropEditsInFile: dropEditsInFile,
    makeSyncDoc: makeSyncDoc,
    createSyncEngine: createSyncEngine,
  };
}
