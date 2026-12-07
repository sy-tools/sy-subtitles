// A talk's way from "Create PR" on the Add Talk page to the EN check's verdict
// and, for an operator, on through the pipeline run that follows it — rebuilt
// from GitHub alone so the address survives a reload or a phone.
//
// Reads stay within the GitHub App's permissions (pull requests, actions,
// contents): `gate` is a commit status, which the App may not read, so the CI
// run that posts it stands in for it.

var _ap = typeof module !== 'undefined' && module.exports
  ? (function () {
    var gh = require('./github_api');
    var sc = require('./source_check_view');
    var pd = require('./pipeline_dispatch');
    return {
      ghJson: gh.ghJson, freshFetch: gh.freshFetch, base64ToUtf8: gh.base64ToUtf8, withDeadline: gh.withDeadline,
      sourceCheckState: sc.sourceCheckState, findingsHref: sc.sourceCheckFindingsHref,
      expectedInputs: sc.expectedInputs, sourceCheckVerdict: sc.sourceCheckVerdict,
      getPipelineStages: require('./pipeline_stages').getPipelineStages,
      PIPELINE_WORKFLOW: pd.PIPELINE_WORKFLOW, latestRunsByTalk: pd.latestRunsByTalk, runState: pd.runState,
      withDispatchedRuns: pd.withDispatchedRuns, initialValues: pd.initialValues, buildPipelineInputs: pd.buildPipelineInputs,
    };
  })()
  : {
    ghJson: ghJson, freshFetch: freshFetch, base64ToUtf8: base64ToUtf8, withDeadline: withDeadline,
    sourceCheckState: sourceCheckState, findingsHref: sourceCheckFindingsHref,
    expectedInputs: expectedInputs, sourceCheckVerdict: sourceCheckVerdict,
    getPipelineStages: getPipelineStages,
    PIPELINE_WORKFLOW: PIPELINE_WORKFLOW, latestRunsByTalk: latestRunsByTalk, runState: runState,
    withDispatchedRuns: withDispatchedRuns, initialValues: initialValues, buildPipelineInputs: buildPipelineInputs,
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
    id: talkId, title: m.title || '', location: m.location || '', language: m.language || 'en',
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

// A stalled request (a phone on LTE) never settles on its own, and the next
// poll is only scheduled once this one does.
var SNAPSHOT_TIMEOUT_MS = 30000;

// deps.previous: the last snapshot. Once it saw the merge, the PR, its commits
// and its runs cannot change any more, and only the EN check is asked again.
// deps.pipeline: the viewer has the operator's pipeline stage. A function is
// called only when the snapshot gets to the runs: on a visit by address
// roles.yaml is still loading when the first poll starts.
// deps.enSettled: the EN check has its verdict, so `previous` keeps it. Asked
// again it would go back to pending the moment the pipeline lands its files.
// The talk that verdict was reached on is kept with it (`talk`). While no run
// is listed, the talk as main has it now is read beside it (`talkNow`): whether
// a translation is already there is about main, not about the check.
function fetchProgressSnapshot(api, token, talkId, pr, deps) {
  var d = deps || {};
  return _ap.withDeadline(function (fetchWithSignal) {
    return _snapshot(api, token, talkId, pr, d, _ap.freshFetch(fetchWithSignal));
  }, { timeoutMs: d.timeoutMs != null ? d.timeoutMs : SNAPSHOT_TIMEOUT_MS, what: 'Add-talk progress',
    fetchImpl: d.fetchImpl });
}

function _snapshot(api, token, talkId, pr, d, f) {
  var get = function (path) { return _ap.ghJson(api + path, token, null, f); };
  var snap = {
    talkId: talkId, pr: pr, pull: null, commits: [],
    setupRun: null, setupFailedStep: null, ciRun: null,
    checkRun: null, checkJobs: null, record: null, recordWrites: null, whisperLanded: null, talk: null,
    fetchedAt: Date.now(),
  };
  var prev = d.previous;
  if (prev && prev.pull && prev.pull.merged) {
    ['pull', 'commits', 'setupRun', 'setupFailedStep', 'ciRun'].forEach(function (k) { snap[k] = prev[k]; });
    return _afterMerge(get, talkId, snap, d).then(function () { return snap; });
  }
  return get('/pulls/' + pr)
    .then(function (p) {
      snap.pull = {
        number: p.number, html_url: p.html_url, state: p.state, merged: !!p.merged,
        merged_at: p.merged_at || null, merge_commit_sha: p.merged ? p.merge_commit_sha : null,
        auto_merge: p.auto_merge || null, mergeable_state: p.mergeable_state || null,
        head_ref: (p.head && p.head.ref) || '', head_sha: (p.head && p.head.sha) || '',
        created_at: p.created_at || null, title: p.title || '',
      };
      return get('/pulls/' + pr + '/commits?per_page=100')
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
              return (job.steps || []).some(function (st) {
                if (st.conclusion === 'failure') { snap.setupFailedStep = st.name; return true; }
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
          if (snap.pull.merged) return _afterMerge(get, talkId, snap, d);
          snap.pipeline = _hasPipelineStage(d);
          return null;
        })
        .then(function () { return snap; });
    }, function (e) {
      if (!e || e.status !== 404) throw e;
      snap.missing = true;
      snap.pipeline = _hasPipelineStage(d);
      return snap;
    });
}

var EN_CHECK_KEYS = ['checkRun', 'checkJobs', 'record', 'recordWrites', 'whisperLanded', 'verdictTimesOwed', 'talk',
  'talkMissing'];

function _hasPipelineStage(d) {
  return !!(typeof d.pipeline === 'function' ? d.pipeline() : d.pipeline);
}

function _afterMerge(get, talkId, snap, d) {
  var prev = d.previous;
  var kept = !!prev && !!d.enSettled;
  var enCheck;
  if (kept) {
    EN_CHECK_KEYS.forEach(function (k) { if (k in prev) snap[k] = prev[k]; });
    enCheck = prev.verdictTimesOwed ? _fetchVerdictTimes(get, talkId, snap) : Promise.resolve();
  } else {
    enCheck = _fetchEnCheck(get, talkId, snap, d.parseYaml);
  }
  return enCheck.then(function () {
    snap.pipeline = _hasPipelineStage(d);
    if (!snap.pipeline) return null;
    return _fetchPipelineRun(get, talkId, snap).then(function () {
      snap.talkNow = kept ? (prev.talkNow || prev.talk) : snap.talk;
      // A listed run tells the stage everything; main is only asked where no run is.
      if (!kept || !snap.talkNow || snap.pipelineRun) return null;
      return _orNullOn404(get(_talkTreePath(talkId))).then(function (tree) {
        // The videos come from meta.yaml, which the pipeline does not write.
        if (tree) snap.talkNow = talkInputsFromTree(talkId, tree.tree, snap.talkNow);
      });
    });
  });
}

function _talkTreePath(talkId) {
  return '/git/trees/main:talks/' + encodeURIComponent(talkId) + '?recursive=1';
}

// The talk a start from the view takes its defaults from, as main has it at the
// click: the talk card reads main too, and a failed run's bot PR lands its files
// (whisper, captions) after the view has stopped asking. `base` is the talk the
// view last read; it gives the videos, which come from meta.yaml.
function fetchPipelineTalk(api, token, talkId, base, deps) {
  var d = deps || {};
  return _ap.withDeadline(function (fetchWithSignal) {
    var f = _ap.freshFetch(fetchWithSignal);
    return _orNullOn404(_ap.ghJson(api + _talkTreePath(talkId), token, null, f)).then(function (tree) {
      return tree ? talkInputsFromTree(talkId, tree.tree, base) : base;
    });
  }, { timeoutMs: d.timeoutMs != null ? d.timeoutMs : SNAPSHOT_TIMEOUT_MS, what: 'Pipeline defaults',
    fetchImpl: d.fetchImpl });
}

// The talk as the PR's head commit has it: before the merge there is none on
// main, and the dialog draws its defaults from what the PR brings (a head
// without the talk yet is a talk with nothing in it: the workflow's defaults).
function fetchHeadTalk(api, token, talkId, headSha, deps) {
  var d = deps || {};
  var at = encodeURIComponent(headSha);
  return _ap.withDeadline(function (fetchWithSignal) {
    var get = function (path) { return _orNullOn404(_ap.ghJson(api + path, token, null, _ap.freshFetch(fetchWithSignal))); };
    return Promise.all([
      get('/git/trees/' + at + ':talks/' + encodeURIComponent(talkId) + '?recursive=1'),
      get('/contents/talks/' + encodeURIComponent(talkId) + '/meta.yaml?ref=' + at),
    ]).then(function (read) {
      var meta = read[1] && read[1].content ? d.parseYaml(_ap.base64ToUtf8(read[1].content)) : null;
      return talkInputsFromTree(talkId, read[0] ? read[0].tree : [], meta);
    });
  }, { timeoutMs: d.timeoutMs != null ? d.timeoutMs : SNAPSHOT_TIMEOUT_MS, what: 'Pipeline defaults',
    fetchImpl: d.fetchImpl });
}

// Only runs dispatched since the merge: the talk did not exist before it, and
// an unbounded list would lose this talk's run behind a batch of later ones.
function _fetchPipelineRun(get, talkId, snap) {
  return get('/actions/workflows/' + _ap.PIPELINE_WORKFLOW + '/runs?event=workflow_dispatch&per_page=100&created='
    + encodeURIComponent('>=' + snap.pull.merged_at))
    .then(function (runs) {
      snap.pipelineRun = _runOf(_ap.latestRunsByTalk((runs && runs.workflow_runs) || [])[talkId]);
    });
}

var COMMITS_PAGE = 100;
var COMMITS_PAGES = 10;

// The dates of the commits a list names, newest first, read on past a full
// page: GitHub lists the newest first, and the oldest are the ones that tell.
// A list that is not there is empty; a page past the first that is not there
// is a list that changed under the reading, and fails it.
function _commitDates(get, path) {
  var dates = [];
  var page = function (n) {
    var asked = get(path + '&per_page=' + COMMITS_PAGE + '&page=' + n);
    return (n === 1 ? _orNullOn404(asked) : asked).then(function (commits) {
      (commits || []).forEach(function (c) { dates.push(c.commit.committer.date); });
      return commits && commits.length === COMMITS_PAGE && n < COMMITS_PAGES ? page(n + 1) : dates;
    });
  };
  return page(1);
}

// The slugs of this talk's videos the merge's check run listened to.
function _whisperSlugs(jobs, talkId) {
  var own = 'whisper (' + talkId + ') / whisper (' + talkId + ', ';
  return (jobs || []).filter(function (j) { return j.name.indexOf(own) === 0; })
    .map(function (j) { return j.name.slice(own.length).replace(/\)$/, ''); });
}

// The record carries no time of its own, and the merge's check run is not
// always the one that wrote the verdict. Its commits on `state` say when each
// version was written; for a talk that needed whisper, main's commits say when
// each video's whisper.json landed, which the verdict cannot precede (see
// _verdictAt). Asked only for a verdict the merge's run has finished with, so a
// poll while the check runs costs nothing more. A failure other than the
// session's leaves the time to the check run's end; the view's next poll asks
// again (verdictTimesOwed), if it polls on: one that has ended does not.
function _fetchVerdictTimes(get, talkId, snap) {
  var run = snap.checkRun;
  if (!_ap.sourceCheckVerdict(snap.record) || (run && run.status !== 'completed')) return null;
  var since = '&since=' + encodeURIComponent(snap.pull.merged_at);
  var writes = _commitDates(get, '/commits?sha=state&path=' + encodeURIComponent('source-check/' + talkId + '.json') + since);
  var landings = _whisperSlugs(snap.checkJobs, talkId).map(function (slug) {
    return _commitDates(get, '/commits?sha=main&path='
      + encodeURIComponent('talks/' + talkId + '/' + slug + '/source/whisper.json') + since);
  });
  return Promise.all([writes].concat(landings)).then(function (read) {
    // Each video's first landing; the whisper is on main once the last of them is.
    var firsts = read.slice(1).map(function (dates) { return dates.length ? dates[dates.length - 1] : null; });
    snap.recordWrites = read[0];
    snap.whisperLanded = firsts.length && firsts.every(Boolean)
      ? firsts.reduce(function (a, b) { return _ms(b) > _ms(a) ? b : a; }) : null;
    snap.verdictTimesOwed = false;
  }, function (e) {
    if (e && e.status === 401) throw e;
    snap.recordWrites = null;
    snap.whisperLanded = null;
    snap.verdictTimesOwed = true;
  });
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
      return _fetchVerdictTimes(get, talkId, snap);
    })
    .then(function () {
      return Promise.all([
        _orNullOn404(get(_talkTreePath(talkId))),
        _orNullOn404(get('/contents/talks/' + encodeURIComponent(talkId) + '/meta.yaml?ref=main')),
      ]);
    })
    .then(function (both) {
      var tree = both[0], meta = both[1];
      if (!tree || !meta) { snap.talkMissing = true; return; }
      snap.talk = talkInputsFromTree(talkId, tree.tree, parseYaml(_ap.base64ToUtf8(meta.content || '')));
    });
}

// ── The four stages, and the operator's fifth ───────────────────────────────

var STAGE_KEYS = ['pr', 'setup', 'merge', 'en'];
var PIPELINE_STAGE = 'pipeline';
// A green CI run is followed by the merge within seconds; past this the
// auto-merge is waiting on something a person has to see.
var STUCK_MERGE_MS = 2 * 60 * 1000;
// A merge starts the EN check within seconds; none by then means the merge
// was made by a token that starts no workflow.
var CHECK_START_MS = 2 * 60 * 1000;
var LONG_WHISPER_MS = 35 * 60 * 1000;
var QUEUED = { queued: 1, requested: 1, waiting: 1, pending: 1 };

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
    homeHref: null, terminal: terminal, whisper: null, verdict: null }, extra || {});
}

// opts: { now, autoMergeRefused?, creating? ('branch' | 'commit' | 'pr'),
//   pipeline? (the viewer has the pipeline stage; read only while creating —
//   afterwards the snapshot says whether it looked for the runs),
//   dispatched? (dispatchedRun: a run this tab started, as createPipelineStarter hands it over) }
function deriveStages(snap, opts) {
  var o = opts || {};
  var now = o.now != null ? o.now : Date.now();
  var withPipeline = snap ? !!snap.pipeline : !!o.pipeline;
  var st = (withPipeline ? STAGE_KEYS.concat([PIPELINE_STAGE]) : STAGE_KEYS).map(_stage);
  var pr = st[0];

  if (o.creating) {
    _set(pr, 'running', 'pr.' + o.creating);
    return _model(st, 'running', false);
  }

  if (snap.missing) {
    _set(pr, 'failed', 'mismatch');
    return _model(st, 'mismatch', true);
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
  model = _enCheck(snap, st, now);
  return withPipeline ? _pipeline(snap, model, now, o.dispatched || null) : model;
}

// null when the PR is merged and the EN check decides.
function _setupAndMerge(snap, st, now, autoMergeRefused, prLink) {
  var pull = snap.pull, setup = st[1], merge = st[2];
  var closed = pull.state === 'closed' && !pull.merged;
  var r = snap.setupRun;

  if (pull.merged && !(r && r.conclusion === 'success' && snap.commits.length >= 2)) {
    _set(setup, 'done', 'setup.done', { links: [prLink] });
  } else if (r && r.status === 'completed' && r.conclusion === 'success') {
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

// A run publishes with --all, but whisper runs only for the talks it names;
// jobs of other talks say nothing about this one.
function _whisperOf(jobs, talkId) {
  var own = 'whisper (' + talkId + ') / whisper (' + talkId + ', ';
  var per = (jobs || []).filter(function (j) { return j.name.indexOf(own) === 0; });
  if (!per.length) return null;
  var finished = per.filter(function (j) { return j.status === 'completed' && j.conclusion === 'success'; });
  var started = per.map(function (j) { return _ms(j.started_at); }).filter(Boolean);
  return { done: finished.length, total: per.length,
    startedAt: started.length ? Math.min.apply(null, started) : null };
}

// After a pipeline run, the source-check record can name the files from before
// it until the check republishes. Its verdict, the check's last one, stands only
// while the difference is captions the run fetched for a video that had none (a
// new source/en.srt; one already there is never replaced). Not whisper: a run
// never replaces a whisper.json (it skips every video that has one), and a record
// from before the talk had whisper at all never held the check's verdict (see
// `landing`). Any other difference is a change the check has yet to judge.
var PIPELINE_ADDS = /\/source\/en\.srt$/;

function _verdictBeforePipeline(snap, talk) {
  var record = snap.record, verdict = _ap.sourceCheckVerdict(record);
  if (!snap.pipelineRun || !verdict || !record.inputs || typeof record.inputs !== 'object') return null;
  var was = record.inputs, now = _ap.expectedInputs(talk);
  var keys = Object.keys(was).concat(Object.keys(now).filter(function (k) { return !(k in was); }));
  var byPipeline = keys.every(function (k) {
    return was[k] === now[k] || (!(k in was) && PIPELINE_ADDS.test(k));
  });
  return byPipeline ? verdict : null;
}

// The verdicts the page shows in a colour of their own (renderProgress).
var VERDICT_TONE = { attention: 'attention', failed: 'failed' };

// Every publish of the check rewrites the record from main as it is then, so
// any later edit to the talk's EN inputs (a delivery noted in meta.yaml, a
// fixed transcript) is a write too: the verdict is the first write that had
// it. For a talk that needed whisper, that is the first write once the
// whisper was on main: with the bot token the merge's run waits for the
// whisper PR and its last publish has it; without, a person merges the PR
// later and the run that merge starts has it. Unknown, the check run's end.
function _verdictAt(snap) {
  var end = snap.checkRun ? _ms(snap.checkRun.updated_at) : null;
  var writes = (snap.recordWrites || []).map(_ms).sort(function (a, b) { return a - b; });
  if (!writes.length) return end;
  if (!snap.checkRun || !_whisperOf(snap.checkJobs, snap.talkId)) return writes[0];
  var landed = _ms(snap.whisperLanded);
  var after = landed == null ? [] : writes.filter(function (w) { return w >= landed; });
  return after.length ? after[0] : end;
}

function _enCheck(snap, st, now) {
  var pull = snap.pull, en = st[3];
  var run = snap.checkRun;
  var talk = snap.talk;
  var whisper = _whisperOf(snap.checkJobs, snap.talkId);
  var extra = { homeHref: '?q=' + snap.talkId + '&f=all',
    whisper: whisper ? { done: whisper.done, total: whisper.total } : null,
    checkIdle: !!run && run.status === 'completed' };
  var runLink = run ? [{ kind: 'run', href: run.html_url }] : [];
  en.startedAt = _ms(pull.merged_at);

  var state = talk ? _ap.sourceCheckState(snap.record, talk) : 'pending';
  if (state === 'pending' && talk) state = _verdictBeforePipeline(snap, talk) || 'pending';
  // A run whose whisper finished has a bot PR still to merge; until then the
  // record is computed without it and may say "no whisper".
  var landing = !!whisper && whisper.done > 0 && talk && !Object.keys(talk._whisperSha || {}).length;
  // Another run's publish can write a fresh "no whisper" for this talk while
  // its own run is still listening: no verdict before that run is over.
  var ownRunGoing = !!run && run.status !== 'completed';
  var whisperGoing = !!whisper && whisper.done < whisper.total;
  var hold = landing || ownRunGoing || whisperGoing;

  if (snap.talkMissing) {
    _set(en, 'failed', 'en.not_on_main', { links: [{ kind: 'pr', href: pull.html_url }] });
    return _model(st, 'failed', true, extra);
  }
  if (state === null && !hold) {
    _set(en, 'done', 'en.nothing', { links: runLink, endedAt: _verdictAt(snap) });
    return _model(st, 'done', true, Object.assign({ verdict: 'nothing' }, extra));
  }
  if (state !== 'pending' && state !== null && !hold) {
    var verdictLinks = state === 'clean' ? runLink
      : [{ kind: 'findings', href: _ap.findingsHref(snap.talkId) }].concat(runLink);
    _set(en, 'done', 'en.' + state, { params: { verdict: state }, links: verdictLinks,
      endedAt: _verdictAt(snap), tone: VERDICT_TONE[state] || null });
    return _model(st, state === 'clean' ? 'done' : 'attention', true, Object.assign({ verdict: state }, extra));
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

function _hasPipelineResults(talk) {
  return !!talk && ('uk' in (talk._transcriptSha || {})
    || Object.keys(talk._srtSha || {}).some(function (k) { return /\/uk$/.test(k); }));
}

var OFFER_TEXT = { attention: 'pipeline.offer_attention', failed: 'pipeline.offer_failed' };

// en: the model the first four stages came to. The start is the operator's own
// decision at every point of the EN check: the check informs it and gates
// nothing. So the start is there from the merge on, and the view stays open
// past the EN verdict until a run has ended.
function _pipeline(snap, en, now, dispatched) {
  var st = en.stages, stage = st[st.length - 1];
  var finish = function (overall, terminal, extra) {
    return _model(st, overall, terminal, Object.assign({ homeHref: en.homeHref, whisper: en.whisper,
      checkIdle: en.checkIdle, verdict: en.verdict }, extra));
  };
  if (snap.talkMissing) {
    _set(stage, 'skipped', 'pipeline.skipped');
    return finish(en.overall, en.terminal);
  }

  var id = snap.talkId, listed = {}, mine = {};
  if (snap.pipelineRun) listed[id] = snap.pipelineRun;
  if (dispatched) mine[id] = dispatched;
  var run = _ap.withDispatchedRuns(listed, mine, now).runs[id] || null;
  if (run) {
    var state = _ap.runState(run);
    var going = state === 'queued' || state === 'running';
    var runLink = run.html_url ? [{ kind: 'run', href: run.html_url }] : [];
    var times = { startedAt: _ms(run.created_at) || (dispatched ? dispatched.since : null),
      endedAt: going ? null : _ms(run.updated_at) };
    if (going) _set(stage, 'running', 'pipeline.' + state, Object.assign({ links: runLink }, times));
    else if (state === 'success') _set(stage, 'done', 'pipeline.done', Object.assign({ links: runLink }, times));
    else {
      _set(stage, 'failed', state === 'cancelled' ? 'pipeline.cancelled' : 'pipeline.failed',
        Object.assign({ links: runLink.concat([{ kind: 'start' }]) }, times));
    }
    // A run can be ahead of the EN check; the page stays the check's until it has its verdict.
    if (!en.verdict) return finish(en.overall, false);
    if (going) return finish('running', false, { eyebrow: 'pipeline' });
    return state === 'success' ? finish('done', true, { eyebrow: 'pipeline_done' }) : finish('failed', true);
  }
  // The list goes back a hundred runs. Past that, what a run left on main is the only sign there was one.
  if (_hasPipelineResults(snap.talkNow || snap.talk)) {
    _set(stage, 'done', 'pipeline.present');
    return finish(en.overall, en.terminal);
  }
  var findings = OFFER_TEXT[en.verdict] ? [{ kind: 'findings', href: _ap.findingsHref(id) }] : [];
  _set(stage, 'offer', OFFER_TEXT[en.verdict] || 'pipeline.offer', { links: [{ kind: 'start' }].concat(findings) });
  return en.verdict ? finish('offer', false, { eyebrow: 'done' }) : finish(en.overall, false);
}

// The stages the talk card hands its pipeline dialog (its defaults read them),
// from the snapshot's subtree instead of the index's manifest.
function progressPipelineStages(talk) {
  var srt = talk._srtSha || {};
  return _ap.getPipelineStages(Object.assign({}, talk, {
    _whisperSlugs: Object.keys(talk._whisperSha || {}),
    hasUk: 'uk' in (talk._transcriptSha || {}),
    videos: (talk.videos || []).map(function (v) { return Object.assign({}, v, { hasSrt: (v.slug + '/uk') in srt }); }),
  }), null);
}

// ── The operator's auto-start ───────────────────────────────────────────────
//
// A start chosen ahead, for when the EN check has its verdict. It is fired by
// this page in the operator's own session (the pipeline's guard on who may
// spend tokens sees the operator, as for any start), so it lives in this
// browser: one per talk and PR, in localStorage.

// The model's word on a stored auto-start: 'fire', 'drop', or null (wait).
// It waits until the operator's stage is live (after the merge, roles read):
// the stage still waiting, or a view without it, decides nothing, unless the
// view has ended there (a PR that does not add the talk, another talk's PR, no
// such PR): the talk will not reach main through it, and the choice is spent,
// lest a PR merged one day anyway fire it unseen. It fires on any verdict, as
// asked. Anything but the offer of a start means a run exists or has left its
// results (or the talk is gone, or the PR was closed): the choice is spent.
function autoStartAction(model, intent) {
  if (!intent || !model) return null;
  var stage = model.stages[model.stages.length - 1];
  if (stage.key !== PIPELINE_STAGE) return null;
  if (stage.state === 'waiting') return model.terminal ? 'drop' : null;
  if (stage.state !== 'offer') return 'drop';
  return model.verdict ? 'fire' : null;
}

// Whether the page offers the auto-start: from the first view that has the
// PR (the choice is kept by its number) until the EN check has its verdict,
// when the start itself is the next step. Before the merge the pipeline stage
// waits: offered while the PR may still bring the talk to main (a failed setup
// can be fixed by a new commit), not once it cannot (closed unmerged, not an
// add-talk PR, another talk's PR: the view has ended). After the merge it is
// offered while the start is (no run, no results yet).
function autoStartOffered(model) {
  var stage = model.stages[model.stages.length - 1];
  if (stage.key !== PIPELINE_STAGE || model.verdict) return false;
  if (stage.state === 'offer') return true;
  return stage.state === 'waiting' && model.stages[0].state === 'done' && !model.terminal;
}

function autoStartKey(talkId, pr) {
  return 'sy_autostart__' + talkId + '__' + pr;
}

// Storage that is missing or throws (a private window, blocked site data)
// holds no choice. A choice is the operator's who made it (user: the numeric
// GitHub id): in a browser others sign in to as well, it is no one else's to
// see, fire or spend, so for them it is not there.
function readAutoStart(storage, talkId, pr, userId) {
  try {
    var intent = JSON.parse(storage.getItem(autoStartKey(talkId, pr)));
    var valid = intent && intent.values && typeof intent.values === 'object';
    return valid && userId != null && intent.user === userId ? intent : null;
  } catch (e) {
    return null;
  }
}

function saveAutoStart(storage, talkId, pr, userId, values, now) {
  try {
    storage.setItem(autoStartKey(talkId, pr), JSON.stringify({ values: values, savedAt: now, user: userId }));
    return true;
  } catch (e) {
    return false;
  }
}

function dropAutoStart(storage, talkId, pr) {
  try { storage.removeItem(autoStartKey(talkId, pr)); } catch (e) { /* nothing was stored */ }
}

// Read and removed before anything is sent: localStorage is the same for every
// tab of the site, so of two tabs open on the talk only the first to take it
// fires. The page takes it under a Web Lock held until the run is sent
// (fireAutoStart in index.html): the two steps alone are not one across tabs.
function takeAutoStart(storage, talkId, pr, userId) {
  var intent = readAutoStart(storage, talkId, pr, userId);
  if (intent) dropAutoStart(storage, talkId, pr);
  return intent;
}

// The stored choice checked against the workflow's inputs as they are read when
// it fires (the page reads them afresh for it): the workflow may have changed since. A value it no longer takes is refused, never replaced by
// another; an input added since gets the workflow's own default, as the dialog
// would have shown it.
function autoStartPayload(inputs, values, talkId) {
  var names = inputs.map(function (input) { return input.name; });
  var gone = Object.keys(values).filter(function (name) { return names.indexOf(name) === -1; });
  if (gone.length) throw new Error(gone.join(', ') + ': not an input of the workflow any more');
  if (values.talk_id !== talkId) throw new Error('talk_id: chosen for ' + values.talk_id);
  return _ap.buildPipelineInputs(inputs, Object.assign(_ap.initialValues(inputs, talkId, null), values));
}

// The steps, in the order the run's name gives them (run-name in subtitle-pipeline.yml).
var AUTOSTART_STEPS = ['whisper', 'translate', 'review', 'build'];

// A cancelled choice is said where the view ended: the pipeline stage skipped
// with a PR closed unmerged, still waiting in a view that has ended when the
// PR does not add the talk.
var PROBLEM_STAGE = { cancelled: 'skipped', not_added: 'waiting' };
var PROBLEM_ENDED = { not_added: true };

function autoStartSummary(values) {
  return { model: String(values.model || ''),
    steps: AUTOSTART_STEPS.filter(function (step) { return values[step] === true; }) };
}

// ── How often to ask ────────────────────────────────────────────────────────

var POLL_FAST_MS = 5000;
var POLL_MS = 10000;
var POLL_WHISPER_MS = 30000;
var POLL_PIPELINE_MS = 30000;
var POLL_SLOW_MS = 60000;
// Setup and the checks finish in seconds to minutes; whisper and the pipeline
// take tens of minutes; a stage waiting on a person can still resolve on GitHub.
var FAST_WINDOW_MS = 2 * 60 * 1000;

var WAITS_ON_A_PERSON = { failed: 1, action: 1, offer: 1 };

// ctx: { sinceStartMs, errors } — errors in a row since the last good poll.
function nextPollMs(model, ctx) {
  if (model && model.terminal) return null;
  var base;
  if (!model) base = POLL_FAST_MS;
  else if (WAITS_ON_A_PERSON[model.overall]) base = POLL_SLOW_MS;
  else if (model.stages[model.current].key === PIPELINE_STAGE) base = POLL_PIPELINE_MS;
  else if (model.stages[model.current].key === 'en') {
    base = model.whisper && model.whisper.done < model.whisper.total ? POLL_WHISPER_MS
      : model.checkIdle ? POLL_SLOW_MS : POLL_MS;
  } else base = ctx.sinceStartMs < FAST_WINDOW_MS ? POLL_FAST_MS : POLL_MS;
  // A pipeline run under an EN check that is idle or never started would
  // otherwise be asked about at that check's once a minute.
  var last = model && model.stages[model.stages.length - 1];
  if (last && last.key === PIPELINE_STAGE && last.state === 'running') base = Math.min(base, POLL_PIPELINE_MS);
  return Math.min(POLL_SLOW_MS, base * Math.pow(2, ctx.errors || 0));
}

// ── The view ────────────────────────────────────────────────────────────────

var FOCUS_TEXT_KEYS = [
  'pr.branch', 'pr.commit', 'pr.pr', 'setup.queued', 'setup.running', 'setup.failed', 'setup.not_add_talk',
  'merge.running', 'merge.running_manual', 'merge.failed', 'merge.manual', 'merge.stuck',
  'en.waiting', 'en.running', 'en.whisper', 'en.whisper_long', 'en.landing', 'en.not_started',
  'en.clean', 'en.attention', 'en.failed', 'en.nothing', 'en.not_on_main', 'pr_closed', 'mismatch',
  'pipeline.offer', 'pipeline.offer_attention', 'pipeline.offer_failed', 'pipeline.queued', 'pipeline.running',
  'pipeline.done', 'pipeline.failed', 'pipeline.cancelled', 'pipeline.present',
];
// The start is the talk card's own action, so it goes under the card's own name.
var START_LABEL_KEY = 'op.run_pipeline';
var ALL_STAGE_KEYS = STAGE_KEYS.concat([PIPELINE_STAGE]);
var PROGRESS_STRING_KEYS = [].concat(
  ALL_STAGE_KEYS.map(function (k) { return 'add_progress.name.' + k; }),
  ALL_STAGE_KEYS.map(function (k) { return 'add_progress.short.' + k; }),
  ['running', 'done', 'attention', 'action', 'failed', 'mismatch', 'pipeline', 'pipeline_done']
    .map(function (k) { return 'add_progress.eyebrow.' + k; }),
  FOCUS_TEXT_KEYS.map(function (k) { return 'add_progress.' + k; }),
  FOCUS_TEXT_KEYS.map(function (k) { return 'add_progress.' + k + '.head'; }),
  ['setup', 'merge', 'en', 'whisper', 'pipeline'].map(function (k) { return 'add_progress.typ.' + k; }),
  ['btn.home', 'btn.pr', 'btn.merge', 'btn.findings', 'btn.run_again', 'link.pr', 'link.setup_commit', 'link.run.setup',
    'link.run.merge', 'link.run.en', 'link.run.pipeline', 'link.findings', 'note.not_yet', 'note.listed', 'note.leave',
    'total.label', 'total.with_pipeline', 'gap', 'note.pipeline_offer', 'note.pipeline_early', 'note.autostart',
    'note.autostart_stalled', 'stamp',
    'trail.title', 'step_of', 'autostart.label', 'autostart.chosen', 'autostart.failed', 'autostart.refused',
    'autostart.title', 'autostart.save', 'autostart.unsaved', 'autostart.cancelled', 'autostart.not_added']
    .map(function (k) { return 'add_progress.' + k; }),
  [START_LABEL_KEY]
);

var ICON_PATHS = {
  check: '<path d="M4.5 10.5l3.5 3.5 7.5-8"/>',
  cross: '<path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/>',
  ext: '<path d="M8.5 5H5v10h10v-3.5M11.5 5H15v3.5M15 5l-6 6"/>',
  alert: '<path d="M10 3.5l7 12.5H3z"/><path d="M10 8.5v3.5M10 14.4v.2"/>',
  merge: '<circle cx="6" cy="5" r="1.8"/><circle cx="6" cy="15" r="1.8"/><circle cx="14" cy="10.5" r="1.8"/>'
    + '<path d="M6 6.8v6.4M6 7c0 2.6 2.4 3.5 6.2 3.5"/>',
  dash: '<path d="M6.5 10h7"/>',
  list: '<path d="M7.5 5.5h8M7.5 10h8M7.5 14.5h8M4.3 5.5h.2M4.3 10h.2M4.3 14.5h.2"/>',
  play: '<path d="M7.5 5.5v9l7-4.5z"/>',
};
// `action` is a stage stuck until a person steps in; `offer` is a next step
// that is ready and may wait as long as its operator likes. Only the first
// is a warning, in its icon, its colour and the tab's mark.
var NODE_ICON = { done: 'check', failed: 'cross', action: 'alert', offer: 'play', skipped: 'dash' };
var FOCUS_TONE = { running: 'running', done: 'done', attention: 'done', failed: 'failed', mismatch: 'failed',
  action: 'action', offer: 'offer' };
var FOCUS_ICON = { done: 'check', action: 'alert', offer: 'play', failed: 'cross' };
// A finished stage that ended in a verdict to heed (the EN check's findings, or
// its failure) keeps its place as done, so the stop after it reads as reached,
// and shows that verdict in the colours the talk card gives it: findings in the
// issue colours with the alert mark, a failure in the danger ones with a cross.
var VERDICT_ICON = { attention: 'alert', failed: 'cross' };
var VERDICT_FOCUS = { attention: 'action', failed: 'failed' };

function _icon(name, size) {
  return '<svg viewBox="0 0 20 20" width="' + size + '" height="' + size + '" fill="none" stroke="currentColor"'
    + ' stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON_PATHS[name] + '</svg>';
}

function formatDuration(ms) {
  var sec = Math.max(0, Math.round(ms / 1000));
  var h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = sec % 60;
  var pad = function (n) { return (n < 10 ? '0' : '') + n; };
  return h ? h + ':' + pad(m) + ':' + pad(s) : m + ':' + pad(s);
}

function _finished(model) {
  return model.terminal && (model.overall === 'done' || model.overall === 'attention');
}

// What the page says now: the stage in progress, or, once all is over, the
// last one that reached its end.
function _focusStage(model) {
  if (!_finished(model)) return model.stages[model.current];
  var i = model.stages.length - 1;
  while (i > 0 && model.stages[i].state !== 'done') i--;
  return model.stages[i];
}

// A done stage whose end is unknown (the PR's creation, seen from a later
// visit) has no duration to show; only an open stage's clock runs.
var TICKING = { running: 1, action: 1, failed: 1 };

// The page ticks every [data-since] clock between polls.
function _since(stage) {
  return stage.startedAt && !stage.endedAt && TICKING[stage.state] ? ' data-since="' + stage.startedAt + '"' : '';
}

function _stageTime(stage, now) {
  if (stage.startedAt && stage.endedAt) return formatDuration(stage.endedAt - stage.startedAt);
  if (stage.startedAt && TICKING[stage.state]) return formatDuration(now - stage.startedAt);
  return '';
}

// The page's own lag in starting a run it was open for at the verdict: it
// learns of the verdict at its next poll (once a minute while the check is
// idle, and later in a background tab the browser throttles), then the
// dispatch, then GitHub creating the run. A wait shorter than that is the
// page's, not anyone's; one that is longer is shown whoever started the run.
var GAP_SHOWN_MS = 2 * 60 * 1000;

// The clocks the page keeps beside the stages': the time to add the talk (the
// PR's creation to the EN verdict), that time with the pipeline run's own, and
// the wait from the verdict to that run. Each is null, or { ms } once it has
// ended, or { since } while it runs: the page ticks now − since, so a running
// sum is a start shifted back by what it adds.
// The run is the one the pipeline stop shows, the latest: the owner's choice.
// A run before it (one that failed, then started again) is no part of the time
// with the pipeline and falls inside the wait.
function progressTimes(model) {
  var start = model.stages[0].startedAt;
  var times = { total: null, withPipeline: null, gap: null };
  if (!start) return times;
  var enEnd = model.verdict ? model.stages[3].endedAt : null;
  // A view that ended without a verdict, or a verdict of unknown time, has no end to stop at.
  if (enEnd) times.total = { ms: enEnd - start };
  else if (!model.verdict && !model.terminal) times.total = { since: start };

  var last = model.stages[model.stages.length - 1];
  if (last.key !== PIPELINE_STAGE || !enEnd) return times;
  if (!last.startedAt) {
    if (last.state === 'offer') times.gap = { since: enEnd };
    return times;
  }
  // What the run spent before the verdict is in the time to it already: it
  // counts from the verdict on, so nothing is counted twice and the sum is
  // never less than the time to add the talk.
  var counted = enEnd - start;
  var from = Math.max(last.startedAt, enEnd);
  times.withPipeline = last.endedAt ? { ms: counted + Math.max(0, last.endedAt - from) } : { since: from - counted };
  var gap = last.startedAt - enEnd;
  if (gap >= GAP_SHOWN_MS) times.gap = { ms: gap };
  return times;
}

function _clock(cls, time, now) {
  var ticking = time.since != null;
  return '<span class="' + cls + '"' + (ticking ? ' data-since="' + time.since + '"' : '') + '>'
    + formatDuration(ticking ? now - time.since : time.ms) + '</span>';
}

// view: { t, esc, safeHref, title, date, location, prNumber, now, updatedAt, iconSrc,
//   talkId, starting: a start of this talk's pipeline is asking GitHub }
function renderProgress(model, view) {
  var v = view;
  var say = function (key, params) {
    var text = v.t(key);
    Object.keys(params || {}).forEach(function (k) { text = text.split('{' + k + '}').join(String(params[k])); });
    return v.esc(text);
  };
  var finished = _finished(model);
  var focusStage = _focusStage(model);
  var onPipeline = focusStage.key === PIPELINE_STAGE;

  function href(h) {
    return /^[?#]/.test(h) ? v.esc(h) : v.safeHref(h);
  }
  // key: what a redraw finds the control by to give it its focus back. Never
  // the address: the trail and the card can show the same one twice.
  function anchor(cls, h, label, lead, key) {
    var external = /^https?:/.test(h);
    return '<a class="' + cls + '" href="' + href(h) + '" data-focus-key="' + v.esc(key) + '"'
      + (external ? ' target="_blank" rel="noopener"' : '') + '>'
      + (lead ? _icon(lead, 16) : '') + label + (external ? _icon('ext', 14) : '') + '</a>';
  }
  // Inline link labels are lower case; the same words on a button start a sentence.
  var capital = function (text, asButton) { return asButton ? text.charAt(0).toUpperCase() + text.slice(1) : text; };
  function linkLabel(link, stageKey, asButton) {
    if (link.kind === 'pr') return say(asButton ? 'add_progress.btn.pr' : 'add_progress.link.pr', { n: v.prNumber });
    if (link.kind === 'run') return capital(say('add_progress.link.run.' + stageKey), asButton);
    if (link.kind === 'setup_commit') return capital(say('add_progress.link.setup_commit'), asButton);
    if (link.kind === 'findings') return say(asButton ? 'add_progress.btn.findings' : 'add_progress.link.findings');
    return say('add_progress.btn.merge');
  }

  var lastStage = model.stages[model.stages.length - 1];
  var pipelineStage = lastStage.key === PIPELINE_STAGE ? lastStage : null;
  // Offered in the card of whichever stage the page is on, until the EN check
  // has its verdict: the start itself is the next step then (autoStartOffered).
  var autoStartable = autoStartOffered(model);
  var intended = !!(v.autostart && v.autostart.values);
  var autoStartOn = autoStartable && intended;
  // A choice still stored at the verdict is about to fire: the start is as planned.
  var firing = intended && !!pipelineStage && pipelineStage.state === 'offer' && !!model.verdict;
  var planned = autoStartOn || firing;
  var times = progressTimes(model);
  var gap = times.gap
    ? '<span class="add-thread__gap">' + say('add_progress.gap') + ' ' + _clock('add-thread__gap-time', times.gap, v.now) + '</span>'
    : '';

  var stops = model.stages.map(function (stage, i) {
    var lit = i > 0 && model.stages[i - 1].state === 'done';
    var isPipeline = stage === pipelineStage;
    var node = stage.state === 'running' ? '<span class="add-thread__pulse"></span>'
      : stage.tone ? _icon(VERDICT_ICON[stage.tone], 16)
        : stage.state === 'done' && stage.key === 'merge' ? _icon('merge', 16)
          : NODE_ICON[stage.state] ? _icon(NODE_ICON[stage.state], 16) : '';
    return '<li class="add-thread__stop add-thread__stop--' + stage.state
      + (stage.tone ? ' add-thread__stop--verdict-' + stage.tone : '') + (lit ? ' add-thread__stop--lit' : '')
      + (isPipeline && planned ? ' add-thread__stop--planned' : '') + '"'
      + (i === model.current && !finished ? ' aria-current="step"' : '') + '>'
      + '<span class="add-thread__node" aria-hidden="true">' + node + '</span>'
      + '<span class="add-thread__name add-thread__name--full">' + say('add_progress.name.' + stage.key) + '</span>'
      + '<span class="add-thread__name add-thread__name--short">' + say('add_progress.short.' + stage.key) + '</span>'
      + '<span class="add-thread__time"' + _since(stage) + '>' + v.esc(_stageTime(stage, v.now)) + '</span>'
      + (isPipeline ? gap : '') + '</li>';
  }).join('');
  var totals = times.total ? '<p class="add-progress__totals"><span class="add-progress__total">'
    + say('add_progress.total.label') + ' ' + _clock('add-progress__total-time', times.total, v.now) + '</span>'
    + (times.withPipeline ? '<span class="add-progress__total">' + say('add_progress.total.with_pipeline') + ' '
      + _clock('add-progress__total-time', times.withPipeline, v.now) + '</span>' : '') + '</p>' : '';

  var tone = focusStage.tone ? VERDICT_FOCUS[focusStage.tone] : FOCUS_TONE[model.overall];
  var mark = tone === 'running'
    ? '<span class="app-loader__ring"></span><span class="app-loader__ring"></span><span class="app-loader__ring"></span>'
      + '<img class="app-loader__yantra" src="' + v.esc(v.iconSrc) + '" alt="">'
    : _icon(FOCUS_ICON[tone], 28);
  var kicker = finished ? say('add_progress.name.' + focusStage.key)
    : say('add_progress.step_of', { n: model.current + 1, total: model.stages.length })
      + ' · ' + say('add_progress.name.' + focusStage.key);
  var clock = '';
  if (tone === 'running' && focusStage.startedAt) {
    var typ = focusStage.key === 'en' ? (model.whisper ? 'whisper' : 'en') : focusStage.key;
    clock = '<p class="add-focus__clock"><span class="add-focus__elapsed" data-since="' + focusStage.startedAt + '">'
      + v.esc(formatDuration(v.now - focusStage.startedAt))
      + '</span>' + (focusStage.key === 'pr' ? '' : '<span class="add-focus__typ">' + say('add_progress.typ.' + typ) + '</span>') + '</p>';
  }
  // The start opens a dialog on this page, so it is a button the page listens
  // for, not a link. It is the one primary action only once the pipeline is
  // what the page is about. Beside an EN check still going it is a second
  // action: the card stays the check's, and waiting for its verdict stays the
  // default. After a failed run it stands next to that run's log.
  var startLeads = onPipeline && focusStage.state === 'offer';
  var actionsOf = function (stage) {
    return stage.links.map(function (link) {
      if (link.kind === 'start') {
        return '<button type="button" class="btn ' + (startLeads ? 'btn--primary' : 'btn--ghost')
          + (v.starting ? ' btn--busy' : '') + '" data-progress-run data-focus-key="' + stage.key + ':start"'
          + ' data-pipe-start="' + v.esc(v.talkId || '') + '" data-pipe-kind="progress"'
          + (v.starting ? ' aria-disabled="true" aria-busy="true"' : '') + '>'
          + (stage.state === 'offer' ? _icon('play', 16) + say(START_LABEL_KEY) : say('add_progress.btn.run_again'))
          + '</button>';
      }
      return anchor(link.kind === 'merge' ? 'btn btn--issue' : 'btn btn--ghost', link.href, linkLabel(link, stage.key, true),
        null, stage.key + ':' + link.kind);
    });
  };
  // A done pipeline already has its row in the trail below.
  var pipelineAside = !onPipeline && pipelineStage && pipelineStage.state !== 'done' ? pipelineStage : null;
  var home = model.homeHref
    ? [anchor(startLeads ? 'btn btn--ghost' : 'btn btn--primary', model.homeHref, say('add_progress.btn.home'), 'list', 'home')]
    : [];
  var own = actionsOf(focusStage);
  // A leading start is its stage's first link, and goes before the way home.
  var actions = startLeads ? own.slice(0, 1).concat(home, own.slice(1))
    : home.concat(pipelineAside ? actionsOf(pipelineAside) : [], own);
  var autoStart = '';
  if (autoStartable) {
    var chosen = autoStartOn ? autoStartSummary(v.autostart.values) : null;
    autoStart = '<div class="add-autostart"><label class="add-autostart__toggle">'
      + '<input type="checkbox" data-progress-autostart data-focus-key="pipeline:autostart"' + (autoStartOn ? ' checked' : '') + '>'
      + '<span>' + say('add_progress.autostart.label') + '</span></label>'
      + (chosen ? '<p class="add-autostart__chosen">' + say('add_progress.autostart.chosen',
        { model: chosen.model, steps: chosen.steps.join(', ') || '—' }) + '</p>' : '') + '</div>';
  }
  // Said only while the stage is as the problem found it: a start that could
  // not run, while the start is still on offer (a run that came after all, a
  // dispatch that timed out yet started one, a start from the card, answers
  // it); a choice cancelled with the PR, while the stage is skipped.
  var problem = v.autostartProblem && pipelineStage
    && pipelineStage.state === (PROBLEM_STAGE[v.autostartProblem.key] || 'offer')
    && (!PROBLEM_ENDED[v.autostartProblem.key] || model.terminal)
    ? '<p class="add-autostart__problem">' + say('add_progress.autostart.' + v.autostartProblem.key,
      { reason: v.autostartProblem.reason || '' }) + '</p>' : '';
  var focus = '<div class="add-focus add-focus--' + tone + '">'
    + '<span class="add-focus__mark" aria-hidden="true">' + mark + '</span><div>'
    + '<p class="add-focus__kicker">' + kicker + '</p>'
    + '<h3 class="add-focus__say">' + say(focusStage.textKey + '.head') + '</h3>'
    + '<p class="add-focus__detail">' + say(focusStage.textKey, focusStage.params) + '</p>' + clock + problem
    + (actions.length ? '<div class="add-focus__actions">' + actions.join('') + '</div>' : '') + autoStart + '</div></div>';

  var rows = model.stages.filter(function (stage) {
    return stage.state === 'done' && (finished || stage !== focusStage);
  }).map(function (stage) {
    var link = stage.links[0];
    return '<li class="add-trail__row' + (stage.tone ? ' add-trail__row--' + stage.tone : '') + '">'
      + '<span class="add-trail__mark">' + _icon(stage.tone ? VERDICT_ICON[stage.tone] : 'check', 16) + '</span>'
      + '<span>' + say('add_progress.name.' + stage.key) + '</span>'
      + (link ? anchor('add-trail__link', link.href, linkLabel(link, stage.key, false), null, 'trail:' + stage.key)
        : '<span></span>')
      + '<span class="add-trail__time">' + v.esc(_stageTime(stage, v.now)) + '</span></li>';
  }).join('');
  var trail = rows ? '<div><p class="add-trail__title">' + say('add_progress.trail.title') + '</p>'
    + '<ul class="add-trail__list">' + rows + '</ul></div>' : '';

  var startAside = !!pipelineAside && pipelineAside.state === 'offer';
  var note = model.terminal ? ''
    : onPipeline ? say(focusStage.state === 'offer' ? 'add_progress.note.pipeline_offer' : 'add_progress.note.leave')
      : autoStartOn ? say(model.stages[3].textKey === 'add_progress.en.not_started'
        ? 'add_progress.note.autostart_stalled' : 'add_progress.note.autostart')
        : say(startAside ? 'add_progress.note.pipeline_early' : model.homeHref ? 'add_progress.note.listed' : 'add_progress.note.not_yet')
          + ' ' + say('add_progress.note.leave');
  var stamp = new Date(v.updatedAt).toTimeString().slice(0, 8);
  var meta = [v.date, v.location].filter(Boolean).join(' · ');

  return '<section class="add-progress add-progress--' + model.overall + '">'
    + '<header><p class="add-progress__eyebrow">' + say('add_progress.eyebrow.' + (model.eyebrow || model.overall)) + '</p>'
    + '<h2 class="add-progress__title">' + v.esc(v.title || '') + '</h2>'
    + (meta ? '<p class="add-progress__meta">' + v.esc(meta) + '</p>' : '') + '</header>'
    + '<div class="add-progress__route"><ol class="add-thread">' + stops + '</ol>' + totals + '</div>' + focus + trail
    + '<footer>' + (note ? '<p class="add-progress__note">' + note + '</p>' : '')
    + '<p class="add-progress__stamp">' + say('add_progress.stamp', { t: stamp }) + '</p></footer></section>';
}

var TITLE_MARK = { running: '… ', done: '✓ ', attention: '✓ ', offer: '✓ ', action: '! ', failed: '! ', mismatch: '! ' };

function progressPageTitle(model, talkTitle) {
  if (!model) return '… ' + talkTitle;
  return (_focusStage(model).tone ? '! ' : TITLE_MARK[model.overall]) + talkTitle;
}

// What the page's live region says: only the focus sentence, so a poll that
// changes nothing announces nothing.
function progressAnnouncement(model, t) {
  var stage = _focusStage(model);
  var text = t(stage.textKey);
  Object.keys(stage.params || {}).forEach(function (k) { text = text.split('{' + k + '}').join(String(stage.params[k])); });
  return t(stage.textKey + '.head') + '. ' + text;
}

// ── The view between polls ──────────────────────────────────────────────────

// One progress view's polling: which poll is owed, what the next one asks,
// when it comes. Every effect is the caller's, so node can turn the world by
// hand.
//
// view: { talkId, pr, autoMergeRefused }
// io: { fetchSnapshot(deps) → Promise (fetchProgressSnapshot's deps: previous, pipeline, enSettled),
//   hasPipeline() → the viewer has the pipeline stage, now() → ms, hidden() → the tab is hidden,
//   asksWhileHidden()? → the page has to act on an answer even unseen (a stored auto-start fires
//   at the EN verdict): a hidden tab then goes on asking, at the pace the browser allows it,
//   setTimer(fn, ms) → timer, clearTimer(timer),
//   painted(poller): poller.model is new; failed(error, poller): a poll failed, and may stop the poller;
//   broke(error, poller): painted or failed threw;
//   woke(poller): polling goes on again after a rest; rested(poller): the model has ended }
function createProgressPoller(view, io) {
  var p = {
    talkId: view.talkId, pr: view.pr, autoMergeRefused: !!view.autoMergeRefused,
    startedAt: io.now(), errors: 0, snap: null, model: null, updatedAt: null,
    // dispatched: the pipeline run this view started, until GitHub lists it.
    // owed: a poll was asked for that no finished poll has answered yet.
    dispatched: null, polling: false, owed: false, timer: null, waitingVisible: false, stopped: false,
  };

  function mayAsk() {
    return !io.hidden() || !!(io.asksWhileHidden && io.asksWhileHidden());
  }

  function derive() {
    p.model = deriveStages(p.snap, { now: io.now(), autoMergeRefused: p.autoMergeRefused, dispatched: p.dispatched });
    io.painted(p);
  }

  function schedule() {
    // An owed poll is retried even from a model that has ended: what it was
    // asked for (a run just started, the operator's stage) is not in that model.
    var ms = nextPollMs(p.owed ? null : p.model, { sinceStartMs: io.now() - p.startedAt, errors: p.errors });
    if (ms == null) { io.rested(p); return; }
    p.timer = io.setTimer(function () {
      if (!mayAsk()) { p.waitingVisible = true; return; }
      p.poll();
    }, ms);
  }

  p.poll = function () {
    if (p.stopped) return;
    // One poll at a time, and none left waiting behind it: each ends by
    // booking the next, so a second chain would double every poll from then on.
    if (p.polling) { p.owed = true; return; }
    io.clearTimer(p.timer);
    p.waitingVisible = false;
    p.polling = true;
    var owedBefore = p.owed, answered = false;
    p.owed = false;
    io.fetchSnapshot({ previous: p.snap, pipeline: io.hasPipeline, enSettled: !!(p.model && p.model.verdict) })
      .then(function (snap) {
        if (p.stopped) return;
        answered = true;
        p.errors = 0;
        p.updatedAt = io.now();
        p.snap = snap;
        // roles.yaml landed, or operator mode was switched, after the snapshot
        // had decided whose view it is: ask again rather than paint the other one.
        if (!!snap.pipeline !== io.hasPipeline()) { p.owed = true; return; }
        derive();
      }, function (error) {
        if (p.stopped) return;
        p.errors++;
        p.owed = p.owed || owedBefore;
        io.failed(error, p);
      })
      // A callback that throws must not leave `polling` set for good.
      .catch(function (error) { io.broke(error, p); })
      .then(function () {
        p.polling = false;
        if (p.stopped) return;
        if (answered && p.owed) p.poll();
        else schedule();
      });
  };

  // A model that has ended has stopped the caller's clocks along with the polling.
  p.repoll = function () {
    if (p.stopped) return;
    p.owed = true;
    io.woke(p);
    p.poll();
  };

  // A poll held for the tab to be shown goes as soon as it may: the tab is
  // shown, or the page has come to have something to do at the next answer
  // (a choice stored in another tab while this one was hidden).
  p.resume = function () {
    if (p.waitingVisible && mayAsk()) p.poll();
  };
  p.shown = p.resume;

  p.syncRole = function () {
    if (p.snap && !!p.snap.pipeline !== io.hasPipeline()) p.repoll();
  };

  // dispatched: what the start resolved with; nothing when it started no run.
  // A refusal means the talk has a run on that this view may not have seen, and
  // a dispatch that timed out may have started one, so GitHub is asked either way.
  p.started = function (dispatched) {
    if (p.stopped) return;
    if (dispatched) {
      var shown = p.snap && p.snap.pipelineRun;
      // The dialog's `after` comes from the cards' list of runs; this view has
      // its own, and the run it was showing is not the new one either.
      p.dispatched = Object.assign({}, dispatched, { after: Math.max(dispatched.after || 0, (shown && shown.id) || 0) });
      derive();
    }
    p.repoll();
  };

  // The talk the view last read: what fetchPipelineTalk reads main again from.
  p.pipelineTalk = function () {
    return (p.snap && (p.snap.talkNow || p.snap.talk)) || null;
  };

  p.stop = function () {
    p.stopped = true;
    io.clearTimer(p.timer);
  };

  return p;
}

// ── Fixtures: the styleguide's live examples, and the renderer's tests ───────

var _FX_NOW = Date.parse('2026-12-06T10:30:00Z');
var _FX_REPO = 'https://github.com/sy-tools/sy-subtitles';
var _FX_TALK = '2003-12-25_Christmas-Puja';

function _fxRun(id, sha, over) {
  return Object.assign({ id: id, html_url: _FX_REPO + '/actions/runs/' + id, status: 'completed', conclusion: 'success',
    created_at: '2026-12-06T10:00:05Z', updated_at: '2026-12-06T10:00:57Z', head_sha: sha }, over || {});
}

function _fxSnapshot(over) {
  return Object.assign({
    talkId: _FX_TALK, pr: 2107,
    pull: { number: 2107, html_url: _FX_REPO + '/pull/2107', state: 'open', merged: false, merged_at: null,
      merge_commit_sha: null, auto_merge: { merge_method: 'squash' }, mergeable_state: 'blocked',
      head_ref: 'add-talk/' + _FX_TALK + '--tester--100000', head_sha: 'head2', created_at: '2026-12-06T09:59:59Z' },
    commits: ['raw1', 'head2'], setupRun: _fxRun(11, 'raw1'), setupFailedStep: null, ciRun: null,
    checkRun: null, checkJobs: null, record: null, talk: null, fetchedAt: _FX_NOW,
  }, over || {});
}

function _fxMerged(over) {
  var snap = _fxSnapshot(over);
  snap.pull = Object.assign({}, snap.pull, { state: 'closed', merged: true, merged_at: '2026-12-06T10:06:10Z',
    merge_commit_sha: 'merge3' });
  snap.ciRun = _fxRun(12, 'head2', { created_at: '2026-12-06T10:01:00Z', updated_at: '2026-12-06T10:06:05Z' });
  return snap;
}

var _FX_VIEW = { title: 'Christmas Puja', date: '2003-12-25', location: 'Ganapatipule', prNumber: 2107 };
var _FX_TALK_FILES = {
  id: _FX_TALK, title: 'Christmas Puja', language: 'en', videos: [{ slug: 'Talk' }, { slug: 'Puja' }],
  _metaBlobSha: 'm1', _transcriptSha: { en: 't1' }, _srtSha: {}, _srcSrtSha: { 'Talk/en': 'a1', 'Puja/en': 'b1' },
  _whisperSha: { Talk: 'wa', Puja: 'wb' },
};

function _fxWhisperJobs(bothDone) {
  var job = function (slug, finishedJob) {
    return { name: 'whisper (' + _FX_TALK + ') / whisper (' + _FX_TALK + ', ' + slug + ')',
      status: finishedJob ? 'completed' : 'in_progress', conclusion: finishedJob ? 'success' : null,
      started_at: '2026-12-06T10:07:00Z' };
  };
  return [{ name: 'discover', status: 'completed', conclusion: 'success', started_at: '2026-12-06T10:06:20Z' },
    job('Talk', true), job('Puja', bothDone)];
}

function _fxOperator(pipelineRun) {
  return _fxMerged({ checkRun: _fxRun(13, 'merge3', { updated_at: '2026-12-06T10:29:00Z' }),
    checkJobs: _fxWhisperJobs(true), talk: _FX_TALK_FILES,
    record: { verdict: 'clean', inputs: _ap.expectedInputs(_FX_TALK_FILES) }, pipeline: true,
    pipelineRun: pipelineRun && _fxRun(14, 'main4', Object.assign({ created_at: '2026-12-06T10:40:00Z' }, pipelineRun)) });
}

var PROGRESS_FIXTURES = {
  stage2: { snapshot: _fxSnapshot({ commits: ['raw1'], setupRun: _fxRun(11, 'raw1', { status: 'in_progress', conclusion: null }) }),
    opts: { now: Date.parse('2026-12-06T10:00:43Z') }, view: _FX_VIEW },
  whisper: { snapshot: _fxMerged({ checkRun: _fxRun(13, 'merge3', { status: 'in_progress', conclusion: null }),
    checkJobs: _fxWhisperJobs(false), talk: Object.assign({}, _FX_TALK_FILES, { _whisperSha: {} }) }),
  opts: { now: _FX_NOW }, view: _FX_VIEW },
  attention: { snapshot: _fxMerged({ checkRun: _fxRun(13, 'merge3', { updated_at: '2026-12-06T10:29:00Z' }),
    checkJobs: _fxWhisperJobs(true), talk: _FX_TALK_FILES,
    record: { verdict: 'attention', inputs: _ap.expectedInputs(_FX_TALK_FILES) } }),
  opts: { now: _FX_NOW }, view: _FX_VIEW },
  en_failed: { snapshot: _fxMerged({ checkRun: _fxRun(13, 'merge3', { updated_at: '2026-12-06T10:29:00Z' }),
    checkJobs: _fxWhisperJobs(true), talk: _FX_TALK_FILES,
    record: { verdict: 'failed', inputs: _ap.expectedInputs(_FX_TALK_FILES) } }),
  opts: { now: _FX_NOW }, view: _FX_VIEW },
  failed: { snapshot: _fxSnapshot({ commits: ['raw1'], setupRun: _fxRun(11, 'raw1', { conclusion: 'failure' }),
    setupFailedStep: 'Detect new talks' }), opts: { now: Date.parse('2026-12-06T10:02:00Z') }, view: _FX_VIEW },
  action: { snapshot: (function () {
    var snap = _fxSnapshot({ ciRun: _fxRun(12, 'head2', { created_at: '2026-12-06T10:01:00Z', updated_at: '2026-12-06T10:06:05Z' }) });
    snap.pull = Object.assign({}, snap.pull, { auto_merge: null });
    return snap;
  })(), opts: { now: Date.parse('2026-12-06T10:08:00Z') }, view: _FX_VIEW },
  pipeline_early: { snapshot: _fxMerged({ checkRun: _fxRun(13, 'merge3', { status: 'in_progress', conclusion: null }),
    checkJobs: _fxWhisperJobs(false), talk: Object.assign({}, _FX_TALK_FILES, { _whisperSha: {} }),
    pipeline: true, pipelineRun: null }), opts: { now: _FX_NOW }, view: _FX_VIEW },
  pipeline_offer: { snapshot: _fxOperator(null), opts: { now: _FX_NOW }, view: _FX_VIEW },
  pipeline_autostart: { snapshot: _fxMerged({ checkRun: _fxRun(13, 'merge3', { status: 'in_progress', conclusion: null }),
    checkJobs: _fxWhisperJobs(false), talk: Object.assign({}, _FX_TALK_FILES, { _whisperSha: {} }),
    pipeline: true, pipelineRun: null }), opts: { now: _FX_NOW },
  view: Object.assign({ autostart: { values: { talk_id: _FX_TALK, whisper: true, translate: true, review: false, build: true,
    model: 'claude-fable-5-2' } } }, _FX_VIEW) },
  pipeline_autostart_setup: { snapshot: _fxSnapshot({ commits: ['raw1'],
    setupRun: _fxRun(11, 'raw1', { status: 'in_progress', conclusion: null }), pipeline: true }),
  opts: { now: Date.parse('2026-12-06T10:00:43Z') },
  view: Object.assign({ autostart: { values: { talk_id: _FX_TALK, whisper: true, translate: true, review: true, build: true,
    model: 'claude-opus-5-5' } } }, _FX_VIEW) },
  pipeline_autostart_failed: { snapshot: _fxOperator(null), opts: { now: _FX_NOW },
    view: Object.assign({ autostartProblem: { key: 'failed', reason: 'model: claude-retired-1 is not one of the workflow options' } },
      _FX_VIEW) },
  pipeline_running: { snapshot: _fxOperator({ status: 'in_progress', conclusion: null }),
    opts: { now: Date.parse('2026-12-06T11:02:00Z') }, view: _FX_VIEW },
  pipeline_done: { snapshot: _fxOperator({ updated_at: '2026-12-06T11:31:00Z' }),
    opts: { now: Date.parse('2026-12-06T11:32:00Z') }, view: _FX_VIEW },
  pipeline_auto_fired: { snapshot: _fxOperator({ status: 'in_progress', conclusion: null, created_at: '2026-12-06T10:29:05Z' }),
    opts: { now: Date.parse('2026-12-06T10:45:00Z') }, view: _FX_VIEW },
  pipeline_overlap: { snapshot: _fxOperator({ created_at: '2026-12-06T10:20:00Z', updated_at: '2026-12-06T11:00:00Z' }),
    opts: { now: Date.parse('2026-12-06T11:01:00Z') }, view: _FX_VIEW },
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    parseProgressHash: parseProgressHash,
    progressHash: progressHash,
    talkInputsFromTree: talkInputsFromTree,
    fetchProgressSnapshot: fetchProgressSnapshot,
    deriveStages: deriveStages,
    progressPipelineStages: progressPipelineStages,
    renderProgress: renderProgress,
    progressTimes: progressTimes,
    formatDuration: formatDuration,
    progressPageTitle: progressPageTitle,
    progressAnnouncement: progressAnnouncement,
    nextPollMs: nextPollMs,
    createProgressPoller: createProgressPoller,
    fetchPipelineTalk: fetchPipelineTalk,
    fetchHeadTalk: fetchHeadTalk,
    autoStartOffered: autoStartOffered,
    autoStartAction: autoStartAction,
    autoStartKey: autoStartKey,
    readAutoStart: readAutoStart,
    saveAutoStart: saveAutoStart,
    dropAutoStart: dropAutoStart,
    takeAutoStart: takeAutoStart,
    autoStartPayload: autoStartPayload,
    autoStartSummary: autoStartSummary,
    PROGRESS_FIXTURES: PROGRESS_FIXTURES,
    PROGRESS_STRING_KEYS: PROGRESS_STRING_KEYS,
  };
}
