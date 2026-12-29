// The EN source check's verdict as the SPA shows it. The check itself runs in
// source-check.yml (tools/source_check.py) and publishes one index to the
// `state` branch; this reads it and decides, per talk, whether the record on
// it still describes the files the tree lists now.

var SOURCE_CHECK_DIR = 'source-check';
var SOURCE_CHECK_VERDICTS = ['clean', 'attention', 'failed'];

var _stateBranch = typeof module !== 'undefined' && module.exports
  ? require('./review_status_source').STATE_BRANCH
  : STATE_BRANCH;

var _countedVideos = typeof module !== 'undefined' && module.exports
  ? require('./pipeline_stages').countedVideos
  : countedVideos;

// By branch name, as review-status.json is read (js/review_status_source.js):
// raw costs no API request, at the price of a copy up to five minutes old.
function sourceCheckUrl(rawRoot) {
  return rawRoot + '/' + _stateBranch + '/' + SOURCE_CHECK_DIR + '/index.json';
}

function sourceCheckJsonUrl(rawRoot, talkId) {
  return rawRoot + '/' + _stateBranch + '/' + SOURCE_CHECK_DIR + '/' + encodeURIComponent(talkId) + '.json';
}

// The same file as GitHub's API has it, with no CDN between.
function sourceCheckJsonApiUrl(api, talkId) {
  return api + '/contents/' + SOURCE_CHECK_DIR + '/' + encodeURIComponent(talkId) + '.json?ref=' + _stateBranch;
}

function sourceCheckReportUrl(repo, talkId) {
  return 'https://github.com/' + repo + '/blob/' + _stateBranch + '/' + SOURCE_CHECK_DIR + '/' + talkId + '.md';
}

// A path segment after the talk, not a query: route() and every reader of a
// review hash take the talk from the third segment, and a `?` would make
// parseReviewLangs skip the talk's saved column languages.
var FINDINGS_SEGMENT = '/findings';
var _REVIEW_HASH = /^(#?\/review\/[^/?]+)(\/findings)?(\?.*)?$/;

function sourceCheckFindingsHref(talkId) {
  return '#/review/' + talkId + FINDINGS_SEGMENT;
}

function reviewHashWantsFindings(hash) {
  var m = _REVIEW_HASH.exec(hash || '');
  return !!(m && m[2]);
}

// `hash` with the findings segment put in or taken out; any other hash as it is.
function reviewHashInMode(hash, findings) {
  var m = _REVIEW_HASH.exec(hash || '');
  if (!m) return hash;
  return m[1] + (findings ? FINDINGS_SEGMENT : '') + (m[3] || '');
}

function _has(obj, key) {
  return !!obj && Object.prototype.hasOwnProperty.call(obj, key);
}

// The inputs tools/source_check.py records for this talk, as {repo path: blob
// sha} from the tree listing: what it would read if it ran now. Its rules,
// mirrored: every video not declared `sync: ignored`; final/en.srt before
// source/en.srt (tools/srt_utils.py timing_en_srt); whisper only for a talk
// spoken in English; a file that does not exist is not an input.
function expectedInputs(tk) {
  var base = 'talks/' + tk.id + '/';
  var out = {};
  out[base + 'meta.yaml'] = tk._metaBlobSha || '';
  if (_has(tk._transcriptSha, 'en')) out[base + 'transcript_en.txt'] = tk._transcriptSha.en;
  var spokenInEnglish = (tk.language || 'en') === 'en';
  _countedVideos(tk).forEach(function (v) {
    if (!v.slug) return;
    var key = v.slug + '/en';
    if (_has(tk._srtSha, key)) out[base + v.slug + '/final/en.srt'] = tk._srtSha[key];
    else if (_has(tk._srcSrtSha, key)) out[base + v.slug + '/source/en.srt'] = tk._srcSrtSha[key];
    if (spokenInEnglish && _has(tk._whisperSha, v.slug)) out[base + v.slug + '/source/whisper.json'] = tk._whisperSha[v.slug];
  });
  return out;
}

function _sameInputs(a, b) {
  var keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every(function (k) { return _has(b, k) && a[k] === b[k]; });
}

// null: the talk has no counted video, so there is nothing to check and no
// node to draw. 'pending': no record, or one computed from other inputs than
// the tree lists now — a stale verdict must never look current. Until its
// meta.yaml is read a talk's videos are unknown, so it is pending too.
function sourceCheckState(record, tk) {
  if (!tk) return null;
  if (!tk.title) return 'pending';
  if (_countedVideos(tk).length === 0) return null;
  if (!record || !record.inputs || typeof record.inputs !== 'object') return 'pending';
  if (!_sameInputs(record.inputs, expectedInputs(tk))) return 'pending';
  return sourceCheckVerdict(record) || 'pending';
}

// The verdict a record holds about the inputs it names, whether or not those
// are the tree's now; null when it holds none. Whoever shows it for a talk
// goes through sourceCheckState, or says of which inputs it speaks.
function sourceCheckVerdict(record) {
  return record && SOURCE_CHECK_VERDICTS.indexOf(record.verdict) !== -1 ? record.verdict : null;
}

function sourceCheckNoSrt(record) {
  return record && Array.isArray(record.no_srt) ? record.no_srt : [];
}

// What a talk's pipeline stages carry (js/pipeline_stages.js). Which videos
// lacked subtitles is the record's word, true only of the inputs it was
// computed from, so a stale record says nothing of them. A stale record still
// has a report to open: its findings pane says it is being recomputed.
// `run` (sourceCheckRun) is kept only while the check is pending: a current
// verdict waits on no run.
function sourceCheckOf(record, tk, run) {
  var state = sourceCheckState(record, tk);
  return {
    state: state,
    noSrt: state && state !== 'pending' ? sourceCheckNoSrt(record) : [],
    hasRecord: !!state && !!record,
    run: state === 'pending' ? (run || null) : null,
  };
}

function sourceCheckRecord(index, talkId) {
  return (index && _has(index.talks, talkId) && index.talks[talkId]) || null;
}

function _isIndex(data) {
  return !!data && typeof data === 'object' && !Array.isArray(data)
    && !!data.talks && typeof data.talks === 'object' && !Array.isArray(data.talks);
}

// Never rejects: an index that cannot be read leaves every node pending, and
// says nothing to the viewer — the check informs, it gates nothing.
function fetchSourceCheckIndex(url, fetchImpl) {
  var f = fetchImpl || fetch;
  return Promise.resolve()
    .then(function () { return f(url, { cache: 'no-store' }); })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (data) { return _isIndex(data) ? data : null; })
    .catch(function () { return null; });
}

// The run behind a pending check, as {href, state}. Every run's publish
// rechecks every talk (--all, source-check.yml), so no run is tied to the
// talk: the workflow's newest run still going is the one that will publish
// (the job's concurrency queue lets the newest land last). Pending only says
// the record was made from other files, so with none going it is a run only
// if the newest one fell, and nothing else is coming to recompute the talk.
// A newest run that succeeded is no link: the verdict is on its way, or no
// run was started at all. `runs` as the API lists them, newest first.
var SOURCE_CHECK_WORKFLOW = 'source-check.yml';
var RUN_FELL = { failure: 'failed', timed_out: 'failed', startup_failure: 'failed', cancelled: 'cancelled' };

function sourceCheckRun(runs) {
  var list = Array.isArray(runs) ? runs : [];
  var going = list.filter(function (r) { return r && r.status !== 'completed'; })[0];
  var run = going || list[0];
  if (!run || typeof run.html_url !== 'string' || !run.html_url) return null;
  if (going) return { href: run.html_url, state: 'running' };
  return _has(RUN_FELL, run.conclusion) ? { href: run.html_url, state: RUN_FELL[run.conclusion] } : null;
}

// Never rejects: without the run the pending mark stays plain text, as it was.
function fetchSourceCheckRun(api, token, fetchImpl) {
  var f = fetchImpl || fetch;
  var url = api + '/actions/workflows/' + SOURCE_CHECK_WORKFLOW + '/runs?per_page=10';
  var headers = token ? { Authorization: 'Bearer ' + token } : {};
  return Promise.resolve()
    .then(function () { return f(url, { cache: 'no-store', headers: headers }); })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (data) { return sourceCheckRun(data && data.workflow_runs); })
    .catch(function () { return null; });
}

// A pending check whose run fell is named by that: it is not being computed.
function _stateWord(state, runState, t) {
  var fell = state === 'pending' && (runState === 'failed' || runState === 'cancelled');
  return t(fell ? 'src_check.run_' + runState : 'src_check.' + state);
}

// The label as the mark shows it: the verdict, then the note, each a message.
function _labelParts(state, noSrt, t, runState) {
  var parts = [t('src_check.label', { name: t('pipe.src_check'), state: _stateWord(state, runState, t) })];
  if (noSrt && noSrt.length) parts.push(t('src_check.note_part', { note: t('src_check.no_srt') }));
  return parts;
}

// The whole label as one message, for a tooltip.
function sourceCheckLabel(state, noSrt, t, runState) {
  var args = { name: t('pipe.src_check'), state: _stateWord(state, runState, t) };
  if (!noSrt || !noSrt.length) return t('src_check.label', args);
  args.note = t('src_check.no_srt');
  return t('src_check.label_no_srt', args);
}

// The words of sourceCheckLabel without its ": " and " · ", one message per
// line of a node that stacks them (the pipeline row, js/pipeline_view.js).
function sourceCheckLabelLines(state, noSrt, t, runState) {
  var lines = [t('pipe.src_check'), _stateWord(state, runState, t)];
  if (noSrt && noSrt.length) lines.push(t('src_check.no_srt'));
  return lines;
}

// On a phone the card face is narrower than verdict and note together: the
// mark may break between them, never inside either. `linked`: the talk has a
// record, and the mark is not already on its findings pane. `run`
// (sourceCheckRun): the run behind a pending check, which says more than
// findings not there yet.
function renderSourceCheckMark(talkId, state, noSrt, t, esc, safeHref, linked, run) {
  if (!state) return '';
  var runState = state === 'pending' && run ? run.state : '';
  var label = _labelParts(state, noSrt, t, runState).map(function (part) {
    return part.html('span', { class: 'src-check__part' });
  }).join(' ');
  var cls = 'class="src-check src-check--' + state + '" data-src-check="' + esc(state) + '"';
  var runHref = runState ? safeHref(run.href || '') : '';
  if (runHref) {
    return '<a href="' + runHref + '" target="_blank" rel="noopener" ' + cls
      + t('src_check.run_' + runState + '_title').attr('title') + '>' + label + '</a>';
  }
  var href = linked ? safeHref(sourceCheckFindingsHref(talkId)) : '';
  if (href) return '<a href="' + href + '" ' + cls + t('src_check.findings_title').attr('title') + '>' + label + '</a>';
  var title = state === 'pending' ? t('src_check.pending_title').attr('title') : '';
  return '<span ' + cls + title + '>' + label + '</span>';
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    sourceCheckLabel: sourceCheckLabel,
    sourceCheckLabelLines: sourceCheckLabelLines,
    renderSourceCheckMark: renderSourceCheckMark,
    sourceCheckUrl: sourceCheckUrl,
    sourceCheckReportUrl: sourceCheckReportUrl,
    sourceCheckJsonUrl: sourceCheckJsonUrl,
    sourceCheckJsonApiUrl: sourceCheckJsonApiUrl,
    sourceCheckFindingsHref: sourceCheckFindingsHref,
    reviewHashWantsFindings: reviewHashWantsFindings,
    reviewHashInMode: reviewHashInMode,
    expectedInputs: expectedInputs,
    sourceCheckState: sourceCheckState,
    sourceCheckVerdict: sourceCheckVerdict,
    sourceCheckNoSrt: sourceCheckNoSrt,
    sourceCheckRecord: sourceCheckRecord,
    sourceCheckOf: sourceCheckOf,
    fetchSourceCheckIndex: fetchSourceCheckIndex,
    sourceCheckRun: sourceCheckRun,
    fetchSourceCheckRun: fetchSourceCheckRun,
  };
}
