// The findings pane's accept/revoke selection: which findings can be picked,
// the comments typed for them (kept per talk in localStorage so a reload or a
// failed PR loses nothing), the package they make, and whether a package
// still on its way locks the talk.

var _declarationOf = typeof module !== 'undefined' && module.exports
  ? require('./source_accept_yaml').sourceAcceptDeclaration
  : sourceAcceptDeclaration;

// tools/source_check.py DECIDING without `order`: an order finding is a
// transcript to put right, and its text starts with line numbers that the
// first edit above it would make stale.
var SOURCE_ACCEPT_KINDS = ['not_in_video', 'not_in_transcript', 'not_in_subtitles'];
// tools/source_check.py MIN_DECLARED_WORDS.
var SOURCE_ACCEPT_MIN_WORDS = 3;

// The twin of _MARKUP in tools/source_align.py.
var _MARKUP = /<[^<>]*>|\{\\[^{}]*\}/g;
var _WORD = /(?:[\p{L}\p{N}]\p{M}*)+(?:['’](?:[\p{L}\p{N}]\p{M}*)+)*/gu;

// tools/source_align.py tokens: a declaration names fewer than three words
// exactly when the checker counts fewer.
function sourceTokens(text) {
  var plain = String(text || '').replace(_MARKUP, function (m) { return new Array(m.length + 1).join(' '); });
  return (plain.match(_WORD) || []).map(function (word) {
    return word.replace(/’/g, "'").normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
  }).filter(Boolean);
}

function sourceFindingKey(row) {
  return [row.kind, row.video || '', row.line == null ? '' : row.line, row.text].join('|');
}

function canAccept(row) {
  if (row.accepted != null || SOURCE_ACCEPT_KINDS.indexOf(row.kind) === -1) return { ok: false, why: 'kind' };
  if (sourceTokens(row.text).length < SOURCE_ACCEPT_MIN_WORDS) return { ok: false, why: 'short' };
  return { ok: true, why: null };
}

function canRevoke(row) {
  return row.accepted != null && Array.isArray(row.acceptedDeclarations) && row.acceptedDeclarations.length > 0;
}

var _EMPTY_DRAFT = { selected: false, action: null, comment: '' };

function createAcceptDrafts(storage, talkId) {
  var storageKey = 'sy_source_accept_' + talkId;
  var state = { drafts: {}, sent: null };
  try {
    var stored = JSON.parse(storage.getItem(storageKey));
    if (stored && typeof stored === 'object') {
      state.drafts = stored.drafts && typeof stored.drafts === 'object' ? stored.drafts : {};
      state.sent = stored.sent || null;
    }
  } catch (e) { /* a broken value is an empty one */ }

  function save() {
    if (!Object.keys(state.drafts).length && !state.sent) storage.removeItem(storageKey);
    else storage.setItem(storageKey, JSON.stringify(state));
  }

  function get(key) {
    return Object.assign({}, _EMPTY_DRAFT, state.drafts[key] || {});
  }

  function put(key, draft) {
    if (!draft.selected && !String(draft.comment || '').trim()) delete state.drafts[key];
    else state.drafts[key] = draft;
  }

  return {
    get: get,
    set: function (key, patch) { put(key, Object.assign(get(key), patch)); save(); },
    fillEmpty: function (keys, comment) {
      var filled = 0;
      keys.forEach(function (key) {
        var draft = get(key);
        if (draft.action !== 'accept' || String(draft.comment).trim()) return;
        draft.comment = comment;
        put(key, draft);
        filled++;
      });
      save();
      return filled;
    },
    // A draft outlives its finding only as long as the action it holds still
    // applies: an acceptance to an open finding, a revocation to an accepted one.
    prune: function (view) {
      var open = (view.open || []).map(sourceFindingKey);
      var declared = (view.declared || []).map(sourceFindingKey);
      Object.keys(state.drafts).forEach(function (key) {
        var action = state.drafts[key].action;
        var live = action === 'revoke' ? declared : open;
        if (live.indexOf(key) === -1) delete state.drafts[key];
      });
      save();
    },
    all: function () { return JSON.parse(JSON.stringify(state.drafts)); },
    sent: function () { return state.sent; },
    setSent: function (record) { state.sent = record || null; save(); },
  };
}

function _declarationKey(d) {
  return [d.kind, d.video || '', d.text].join('|');
}

function buildAcceptPackage(view, drafts, user, lockedKeys) {
  var locked = lockedKeys || [];
  var pkg = { accept: [], revoke: [], keys: [], missingComment: [], reopens: [] };
  function picked(row, action) {
    var key = sourceFindingKey(row);
    var draft = drafts.get(key);
    return draft.selected && draft.action === action && locked.indexOf(key) === -1 ? draft : null;
  }
  (view.open || []).forEach(function (row) {
    var draft = picked(row, 'accept');
    if (!draft || !canAccept(row).ok) return;
    var key = sourceFindingKey(row);
    if (!String(draft.comment).trim()) { pkg.missingComment.push(key); return; }
    pkg.accept.push(_declarationOf(row, draft.comment, user));
    pkg.keys.push(key);
  });
  var removed = {};
  var revoked = [];
  (view.declared || []).forEach(function (row) {
    if (!picked(row, 'revoke') || !canRevoke(row)) return;
    revoked.push(row);
    pkg.keys.push(sourceFindingKey(row));
    row.acceptedDeclarations.forEach(function (d) {
      var key = _declarationKey(d);
      if (removed[key]) return;
      removed[key] = true;
      pkg.revoke.push({ kind: d.kind, video: d.video == null ? null : d.video, text: d.text });
    });
  });
  // A finding reopens only when every declaration that accepts it goes.
  pkg.reopens = (view.declared || []).filter(function (row) {
    return revoked.indexOf(row) === -1 && canRevoke(row)
      && row.acceptedDeclarations.every(function (d) { return removed[_declarationKey(d)]; });
  });
  return pkg;
}

var _RUN_FELL = ['failed', 'cancelled'];

// A merged package is done once the published report was computed from its
// meta.yaml or from a later one; the tree listing is not asked, as it can lag
// behind the merge. A check run that fell will not publish that report, so it
// must not keep the talk locked.
function acceptLockState(input) {
  var i = input || {};
  if (i.openPr) return { state: 'open', pr: i.openPr };
  var last = i.lastPr;
  if (!last) return { state: 'free' };
  if (!last.merged) return { state: 'closed', pr: last };
  var report = i.reportMetaSha;
  if (report && (report === i.mergedMetaSha || report === i.mainMetaSha)) return { state: 'free' };
  if (i.run && _RUN_FELL.indexOf(i.run.state) !== -1) return { state: 'check_fell', pr: last, run: i.run };
  return { state: 'merged_waiting', pr: last };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    SOURCE_ACCEPT_KINDS: SOURCE_ACCEPT_KINDS,
    sourceTokens: sourceTokens,
    sourceFindingKey: sourceFindingKey,
    canAccept: canAccept,
    canRevoke: canRevoke,
    createAcceptDrafts: createAcceptDrafts,
    buildAcceptPackage: buildAcceptPackage,
    acceptLockState: acceptLockState,
  };
}
