// The signed-in user's PRs/issues (from one /issues?creator= query), mapped
// onto talks.

// Titles come from edit_sync.js, takeForReview and marker_sync.js; the
// date-slug fallback is for manual items. buildMyWork checks ids against the
// manifest, so a false fallback match is harmless.
function parseTalkIdFromTitle(title) {
  if (!title) return null;
  var m = /^Edit sync: (\S+) \(/.exec(title)
    || /^Review: (\S+)\s*$/.exec(title)
    || /^Markers: (\S+) \/ /.exec(title)
    || /(\d{4}-\d{2}-\d{2}_\S+)/.exec(title);
  return m ? m[1] : null;
}

function classifyWorkRow(row) {
  // A "Review:" issue's creator may not be its reviewer: the review belongs to
  // the assignee, already "mine" via the review-status reviewer field.
  if (row && /^Review: /.test(row.title || '')) return null;
  // "Operator:" issues exist for every talk, all created by the operator.
  if (row && /^Operator: /.test(row.title || '')) return null;
  var talkId = parseTalkIdFromTitle(row && row.title);
  if (!talkId) return null;
  var isPr = !!(row.pull_request);
  var state;
  if (isPr) {
    // A closed unmerged PR is noise (mostly sync PRs closed by edit-sync
    // teardown after a revert).
    if (row.pull_request.merged_at) state = 'merged';
    else if (row.state !== 'open') return null;
    else state = row.draft ? 'draft' : 'open';
  } else if (row.state === 'open') {
    state = 'open';
  } else {
    // "not_planned" is dropped work; "completed" and a null reason (closed
    // before state_reason existed) are done.
    state = row.state_reason === 'not_planned' ? 'dropped' : 'closed';
  }
  return { talkId: talkId, kind: isPr ? 'pr' : 'issue', state: state,
    number: row.number, url: row.html_url };
}

function buildMyWork(rows, knownIds) {
  var map = {};
  (rows || []).forEach(function (row) {
    var item = classifyWorkRow(row);
    if (!item || !knownIds[item.talkId]) return;
    (map[item.talkId] = map[item.talkId] || []).push(item);
  });
  Object.keys(map).forEach(function (id) {
    map[id].sort(function (a, b) { return a.number - b.number; });
  });
  return map;
}

// Normal mode counts only active items (open, draft); expert mode counts all.
function myWorkItemsFor(workMap, talkId, expertMode) {
  var items = (workMap && workMap[talkId]) || [];
  if (expertMode) return items;
  return items.filter(function (i) { return i.state === 'open' || i.state === 'draft'; });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    parseTalkIdFromTitle: parseTalkIdFromTitle,
    classifyWorkRow: classifyWorkRow,
    buildMyWork: buildMyWork,
    myWorkItemsFor: myWorkItemsFor,
  };
}
