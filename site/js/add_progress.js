// A talk's way from "Create PR" on the Add Talk page to the EN check's verdict,
// rebuilt from GitHub alone so the address survives a reload or a phone.
//
// Reads stay within the GitHub App's permissions (pull requests, actions,
// contents): `gate` is a commit status, which the App may not read, so the CI
// run that posts it stands in for it.

var _ap = typeof module !== 'undefined' && module.exports
  ? (function () {
    var gh = require('./github_api');
    return { ghJson: gh.ghJson, freshFetch: gh.freshFetch, base64ToUtf8: gh.base64ToUtf8 };
  })()
  : { ghJson: ghJson, freshFetch: freshFetch, base64ToUtf8: base64ToUtf8 };

// Mirrors TALK_ID_RE in tools/workflow_validation.py.
var PROGRESS_TALK_ID_RE = /^\d{4}-\d{2}-\d{2}_[A-Za-z0-9_.-]{1,108}$/;
var PROGRESS_HASH_RE = /^#?\/add\/progress\/([^/?#]+)\/(\d{1,9})$/;

function parseProgressHash(hash) {
  var m = PROGRESS_HASH_RE.exec(hash || '');
  if (!m || !PROGRESS_TALK_ID_RE.test(m[1])) return null;
  return { talkId: m[1], pr: Number(m[2]) };
}

function progressHash(talkId, pr) {
  return '#/add/progress/' + talkId + '/' + pr;
}

// The fields source_check_view.js expectedInputs() reads, from the talk's own
// subtree. Path rules mirror buildManifest() in index.html.
function talkInputsFromTree(talkId, entries, meta) {
  var m = meta || {};
  var talk = {
    id: talkId, title: m.title || '', language: m.language || 'en',
    videos: Array.isArray(m.videos) ? m.videos : [],
    _metaBlobSha: '', _transcriptSha: {}, _srtSha: {}, _srcSrtSha: {}, _whisperSha: {},
  };
  (entries || []).forEach(function (e) {
    if (e.type && e.type !== 'blob') return;
    var p = e.path, sha = e.sha || '', r;
    if (p === 'meta.yaml') talk._metaBlobSha = sha;
    else if ((r = /^transcript_([a-z][a-z_]*)\.txt$/.exec(p))) talk._transcriptSha[r[1]] = sha;
    else if ((r = /^([^/]+)\/source\/whisper\.json$/.exec(p))) talk._whisperSha[r[1]] = sha;
    else if ((r = /^([^/]+)\/final\/([a-z]{2})\.srt$/.exec(p))) talk._srtSha[r[1] + '/' + r[2]] = sha;
    else if ((r = /^([^/]+)\/source\/([a-z]{2})\.srt$/.exec(p))) talk._srcSrtSha[r[1] + '/' + r[2]] = sha;
  });
  return talk;
}

function _runOf(r) {
  return r ? {
    id: r.id, html_url: r.html_url, status: r.status, conclusion: r.conclusion,
    created_at: r.created_at, updated_at: r.updated_at, head_sha: r.head_sha,
  } : null;
}

function _newest(runs, headSha) {
  var list = (runs && runs.workflow_runs) || [];
  for (var i = 0; i < list.length; i++) {
    if (!headSha || list[i].head_sha === headSha) return _runOf(list[i]);
  }
  return null;
}

function _orNullOn404(promise) {
  return promise.catch(function (e) {
    if (e && e.status === 404) return null;
    throw e;
  });
}

function fetchProgressSnapshot(api, token, talkId, pr, deps) {
  var d = deps || {};
  var f = _ap.freshFetch(d.fetchImpl);
  var get = function (path) { return _ap.ghJson(api + path, token, null, f); };
  var snap = {
    talkId: talkId, pr: pr, pull: null, commits: [],
    setupRun: null, setupFailedStep: null, ciRun: null,
    checkRun: null, checkJobs: null, record: null, talk: null, fetchedAt: Date.now(),
  };
  return get('/pulls/' + pr)
    .then(function (p) {
      snap.pull = {
        number: p.number, html_url: p.html_url, state: p.state, merged: !!p.merged,
        merged_at: p.merged_at || null, merge_commit_sha: p.merged ? p.merge_commit_sha : null,
        auto_merge: p.auto_merge || null, mergeable_state: p.mergeable_state || null,
        head_ref: (p.head && p.head.ref) || '', head_sha: (p.head && p.head.sha) || '',
        created_at: p.created_at || null,
      };
      return get('/pulls/' + pr + '/commits?per_page=100');
    })
    .then(function (commits) {
      snap.commits = (commits || []).map(function (c) { return c.sha; });
      return get('/actions/workflows/new-talk.yml/runs?event=pull_request&per_page=20&branch='
        + encodeURIComponent(snap.pull.head_ref));
    })
    .then(function (runs) {
      snap.setupRun = _newest(runs, snap.commits[0]);
      var r = snap.setupRun;
      if (!r || r.status !== 'completed' || r.conclusion === 'success') return null;
      return get('/actions/runs/' + r.id + '/jobs').then(function (body) {
        (body.jobs || []).some(function (job) {
          return (job.steps || []).some(function (s) {
            if (s.conclusion === 'failure') { snap.setupFailedStep = s.name; return true; }
            return false;
          });
        });
      });
    })
    .then(function () {
      if (snap.commits.length < 2) return null;
      return get('/actions/workflows/ci.yml/runs?event=workflow_dispatch&per_page=5&head_sha='
        + encodeURIComponent(snap.pull.head_sha))
        .then(function (runs) { snap.ciRun = _newest(runs, snap.pull.head_sha); });
    })
    .then(function () {
      if (!snap.pull.merged) return null;
      return _fetchEnCheck(get, talkId, snap, d.parseYaml);
    })
    .then(function () { return snap; });
}

function _fetchEnCheck(get, talkId, snap, parseYaml) {
  var sha = snap.pull.merge_commit_sha;
  return get('/actions/workflows/source-check.yml/runs?per_page=5&head_sha=' + encodeURIComponent(sha))
    .then(function (runs) {
      snap.checkRun = _newest(runs, sha);
      if (!snap.checkRun) return null;
      return get('/actions/runs/' + snap.checkRun.id + '/jobs?per_page=100').then(function (body) {
        snap.checkJobs = (body.jobs || []).map(function (j) {
          return { name: j.name, status: j.status, conclusion: j.conclusion, started_at: j.started_at };
        });
      });
    })
    .then(function () {
      return _orNullOn404(get('/contents/source-check/' + encodeURIComponent(talkId) + '.json?ref=state'));
    })
    .then(function (file) {
      snap.record = file && file.content ? JSON.parse(_ap.base64ToUtf8(file.content)) : null;
      return Promise.all([
        _orNullOn404(get('/git/trees/main:talks/' + encodeURIComponent(talkId) + '?recursive=1')),
        _orNullOn404(get('/contents/talks/' + encodeURIComponent(talkId) + '/meta.yaml?ref=main')),
      ]);
    })
    .then(function (both) {
      var tree = both[0], meta = both[1];
      if (!tree || !meta) return;
      snap.talk = talkInputsFromTree(talkId, tree.tree, parseYaml(_ap.base64ToUtf8(meta.content || '')));
    });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    parseProgressHash: parseProgressHash,
    progressHash: progressHash,
    talkInputsFromTree: talkInputsFromTree,
    fetchProgressSnapshot: fetchProgressSnapshot,
  };
}
