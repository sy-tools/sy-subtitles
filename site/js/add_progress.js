// A talk's way from "Create PR" on the Add Talk page to the EN check's verdict,
// rebuilt from GitHub alone so the address survives a reload or a phone.
//
// Reads stay within the GitHub App's permissions (pull requests, actions,
// contents): `gate` is a commit status, which the App may not read, so the CI
// run that posts it stands in for it.

var _ap = typeof module !== 'undefined' && module.exports
  ? (function () {
    var gh = require('./github_api');
    var sc = require('./source_check_view');
    return {
      ghJson: gh.ghJson, freshFetch: gh.freshFetch, base64ToUtf8: gh.base64ToUtf8,
      sourceCheckState: sc.sourceCheckState, findingsHref: sc.sourceCheckFindingsHref,
    };
  })()
  : {
    ghJson: ghJson, freshFetch: freshFetch, base64ToUtf8: base64ToUtf8,
    sourceCheckState: sourceCheckState, findingsHref: sourceCheckFindingsHref,
  };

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

// ── The four stages ─────────────────────────────────────────────────────────

var STAGE_KEYS = ['pr', 'setup', 'merge', 'en'];
// A green CI run is followed by the merge within seconds; past this the
// auto-merge is waiting on something a person has to see.
var STUCK_MERGE_MS = 2 * 60 * 1000;
// A merge starts the EN check within seconds; none by then means the merge
// was made by a token that starts no workflow.
var CHECK_START_MS = 2 * 60 * 1000;
var LONG_WHISPER_MS = 35 * 60 * 1000;
var QUEUED = { queued: 1, requested: 1, waiting: 1, pending: 1 };
var PER_VIDEO_WHISPER_JOB = /^whisper \(.*\) \/ whisper \(.*, .*\)$/;

function _ms(iso) { return iso ? Date.parse(iso) : null; }

function _stage(key) {
  return { key: key, state: 'waiting', startedAt: null, endedAt: null,
    textKey: 'add_progress.' + key + '.waiting', params: {}, links: [] };
}

function _set(stage, state, textKey, extra) {
  stage.state = state;
  stage.textKey = 'add_progress.' + textKey;
  if (extra) Object.keys(extra).forEach(function (k) { stage[k] = extra[k]; });
  return stage;
}

function _repoUrl(pull) {
  return pull.html_url.replace(/\/pull\/\d+$/, '');
}

function _model(stages, overall, terminal, extra) {
  var current = 0;
  for (var i = 0; i < stages.length; i++) {
    if (stages[i].state !== 'done') { current = i; break; }
    current = i;
  }
  return Object.assign({ overall: overall, current: current, stages: stages,
    homeHref: null, terminal: terminal, whisper: null }, extra || {});
}

// opts: { now, autoMergeRefused?, creating? ('branch' | 'commit' | 'pr') }
function deriveStages(snap, opts) {
  var o = opts || {};
  var now = o.now != null ? o.now : Date.now();
  var st = STAGE_KEYS.map(_stage);
  var pr = st[0];

  if (o.creating) {
    _set(pr, 'running', 'pr.' + o.creating);
    return _model(st, 'running', false);
  }

  var pull = snap.pull;
  var prLink = { kind: 'pr', href: pull.html_url };
  _set(pr, 'done', 'pr.done', { startedAt: _ms(pull.created_at), links: [prLink] });

  if (pull.head_ref.indexOf('add-talk/' + snap.talkId + '--') !== 0) {
    _set(pr, 'failed', 'mismatch');
    return _model(st, 'mismatch', true);
  }

  var model = _setupAndMerge(snap, st, now, !!o.autoMergeRefused, prLink);
  if (model) return model;
  return _enCheck(snap, st, now);
}

// null when the PR is merged and the EN check decides.
function _setupAndMerge(snap, st, now, autoMergeRefused, prLink) {
  var pull = snap.pull, setup = st[1], merge = st[2];
  var closed = pull.state === 'closed' && !pull.merged;
  var r = snap.setupRun;

  if (r && r.status === 'completed' && r.conclusion === 'success') {
    if (snap.commits.length < 2) {
      _set(setup, 'failed', 'setup.not_add_talk', { links: [prLink] });
      return _model(st, 'failed', true);
    }
    _set(setup, 'done', 'setup.done', { startedAt: _ms(r.created_at), endedAt: _ms(r.updated_at),
      links: [{ kind: 'setup_commit', href: pull.html_url + '/commits/' + snap.commits[1] }] });
  } else if (r && r.status === 'completed') {
    _set(setup, 'failed', 'setup.failed', { startedAt: _ms(r.created_at),
      params: { step: snap.setupFailedStep || '' }, links: [{ kind: 'run', href: r.html_url }] });
    return closed ? _closed(st) : _model(st, 'failed', false);
  } else if (r && !QUEUED[r.status]) {
    _set(setup, 'running', 'setup.running', { startedAt: _ms(r.created_at), links: [prLink] });
  } else {
    _set(setup, 'waiting', 'setup.queued', { links: [prLink] });
  }
  if (setup.state !== 'done') return closed ? _closed(st) : _model(st, 'running', false);

  var ci = snap.ciRun && snap.ciRun.head_sha === pull.head_sha ? snap.ciRun : null;
  if (pull.merged) {
    _set(merge, 'done', 'merge.done', { startedAt: setup.endedAt, endedAt: _ms(pull.merged_at), links: [prLink] });
    return null;
  }
  if (closed) return _closed(st);
  merge.startedAt = setup.endedAt;
  if (!ci || ci.status !== 'completed') {
    _set(merge, 'running', pull.auto_merge && !autoMergeRefused ? 'merge.running' : 'merge.running_manual',
      { links: [prLink].concat(ci ? [{ kind: 'run', href: ci.html_url }] : []) });
    return _model(st, 'running', false);
  }
  if (ci.conclusion !== 'success') {
    _set(merge, 'failed', 'merge.failed', { links: [{ kind: 'run', href: ci.html_url }] });
    return _model(st, 'failed', false);
  }
  if (!pull.auto_merge || autoMergeRefused) {
    _set(merge, 'action', 'merge.manual', { links: [{ kind: 'merge', href: pull.html_url }] });
    return _model(st, 'action', false);
  }
  if (now - _ms(ci.updated_at) > STUCK_MERGE_MS) {
    _set(merge, 'action', 'merge.stuck', { params: { state: pull.mergeable_state || '' },
      links: [{ kind: 'merge', href: pull.html_url }] });
    return _model(st, 'action', false);
  }
  _set(merge, 'running', 'merge.running', { links: [prLink] });
  return _model(st, 'running', false);
}

function _closed(st) {
  var at = 0;
  while (at < st.length && st[at].state === 'done') at++;
  _set(st[at], 'failed', 'pr_closed');
  for (var i = at + 1; i < st.length; i++) _set(st[i], 'skipped', st[i].key + '.skipped');
  return _model(st, 'failed', true);
}

function _whisperOf(jobs) {
  var per = (jobs || []).filter(function (j) { return PER_VIDEO_WHISPER_JOB.test(j.name); });
  if (!per.length) return null;
  var finished = per.filter(function (j) { return j.status === 'completed' && j.conclusion === 'success'; });
  var started = per.map(function (j) { return _ms(j.started_at); }).filter(Boolean);
  return { done: finished.length, total: per.length,
    startedAt: started.length ? Math.min.apply(null, started) : null };
}

function _enCheck(snap, st, now) {
  var pull = snap.pull, en = st[3];
  var run = snap.checkRun;
  var talk = snap.talk;
  var whisper = _whisperOf(snap.checkJobs);
  var extra = { homeHref: '?q=' + snap.talkId + '&f=all',
    whisper: whisper ? { done: whisper.done, total: whisper.total } : null };
  var runLink = run ? [{ kind: 'run', href: run.html_url }] : [];
  en.startedAt = _ms(pull.merged_at);

  var state = talk ? _ap.sourceCheckState(snap.record, talk) : 'pending';
  // A run whose whisper finished has a bot PR still to merge; until then the
  // record is computed without it and may say "no whisper".
  var landing = !!whisper && whisper.done > 0 && talk && !Object.keys(talk._whisperSha || {}).length;

  if (state === null) {
    _set(en, 'done', 'en.nothing', { links: runLink });
    return _model(st, 'done', true, extra);
  }
  if (state !== 'pending' && !landing) {
    var verdictLinks = state === 'clean' ? runLink
      : [{ kind: 'findings', href: _ap.findingsHref(snap.talkId) }].concat(runLink);
    _set(en, 'done', 'en.' + state, { params: { verdict: state }, links: verdictLinks,
      endedAt: run ? _ms(run.updated_at) : null });
    return _model(st, state === 'clean' ? 'done' : 'attention', true, extra);
  }
  if (!run && now - _ms(pull.merged_at) > CHECK_START_MS) {
    _set(en, 'failed', 'en.not_started',
      { links: [{ kind: 'run', href: _repoUrl(pull) + '/actions/workflows/source-check.yml' }] });
    return _model(st, 'failed', false, extra);
  }
  if (whisper && whisper.done < whisper.total) {
    var long = whisper.startedAt && now - whisper.startedAt > LONG_WHISPER_MS;
    _set(en, 'running', long ? 'en.whisper_long' : 'en.whisper',
      { params: { done: whisper.done, total: whisper.total }, links: runLink });
  } else if (landing) {
    _set(en, 'running', 'en.landing', { links: runLink });
  } else {
    _set(en, 'running', run ? 'en.running' : 'en.waiting', { links: runLink });
  }
  return _model(st, 'running', false, extra);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    parseProgressHash: parseProgressHash,
    progressHash: progressHash,
    talkInputsFromTree: talkInputsFromTree,
    fetchProgressSnapshot: fetchProgressSnapshot,
    deriveStages: deriveStages,
  };
}
