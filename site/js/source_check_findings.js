// The findings mode of the review screen: a talk's EN source check report
// (state/source-check/{talk_id}.json, written by tools/source_report.py
// report_json) as a read-only list, each finding located by transcript line
// and by video and time. Grouped as the Markdown report groups them.

var _scv = typeof module !== 'undefined' && module.exports
  ? require('./source_check_view')
  : { sourceCheckState: sourceCheckState, renderSourceCheckMark: renderSourceCheckMark,
      sourceCheckReportUrl: sourceCheckReportUrl };

// tools/source_check.py DECIDING; anything else a report lists is wording.
var SOURCE_FINDING_DECIDING = ['not_in_video', 'not_in_transcript', 'order', 'not_in_subtitles'];
var SOURCE_FINDING_WITNESS_KEYS = {
  'srt+whisper': 'src_findings.witness_srt_whisper',
  srt: 'src_findings.witness_srt',
  whisper: 'src_findings.witness_whisper',
};

// tools/source_report.py _clock.
function findingClock(ms) {
  var s = Math.floor(ms / 1000);
  var h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, sec = s % 60;
  var ss = (sec < 10 ? '0' : '') + sec;
  if (!h) return m + ':' + ss;
  return h + ':' + (m < 10 ? '0' : '') + m + ':' + ss;
}

// A stale record still offers the mode: it then says the check is being
// recomputed, rather than the mode vanishing while the workflow runs.
function sourceFindingsOffered(record, tk) {
  return !!record && _scv.sourceCheckState(record, tk) !== null;
}

function _isSourceReport(data) {
  return !!data && typeof data === 'object' && !Array.isArray(data)
    && typeof data.verdict === 'string' && Array.isArray(data.findings)
    && !!data.inputs && typeof data.inputs === 'object';
}

function _findingRow(f, playable) {
  var atMs = typeof f.at_ms === 'number' && f.at_ms >= 0 ? f.at_ms : null;
  var video = typeof f.video === 'string' && f.video ? f.video : null;
  return {
    kind: f.kind,
    line: typeof f.line === 'number' ? f.line : null,
    lineEnd: typeof f.line_end === 'number' ? f.line_end : null,
    text: typeof f.text === 'string' ? f.text : '',
    video: video,
    atMs: atMs,
    clock: atMs === null ? '' : findingClock(atMs),
    witness: f.witness,
    accepted: f.accepted == null ? null : f.accepted,
    acceptedBy: f.accepted_by && typeof f.accepted_by === 'object' ? f.accepted_by : null,
    acceptedDeclarations: Array.isArray(f.accepted_declarations) ? f.accepted_declarations : [],
    seekable: video !== null && atMs !== null && (!playable || !!playable(video)),
  };
}

// A finding without a line goes last: it cannot be found in the transcript.
function _byTranscriptLine(a, b) {
  if (a.line === null || b.line === null) return (a.line === null) - (b.line === null);
  return a.line - b.line;
}

function _rows(findings, keep, playable) {
  return findings.filter(keep).map(function (f) { return _findingRow(f, playable); }).sort(_byTranscriptLine);
}

// The report's own inputs decide whether it is current, not the index's: the
// raw CDN serves the two files with separate caches, so either may lag.
// `playable(slug)` says whether the page can play that video.
function sourceFindingsView(report, tk, playable) {
  if (!_isSourceReport(report)) return { status: 'error' };
  var state = _scv.sourceCheckState(report, tk);
  if (!state || state === 'pending') return { status: 'pending' };
  var reasons = Array.isArray(report.reasons) ? report.reasons : [];
  var noSrt = (Array.isArray(report.videos) ? report.videos : [])
    .filter(function (v) { return v && v.srt == null; })
    .map(function (v) { return v.slug; });
  if (state === 'failed') return { status: 'failed', reasons: reasons, noSrt: noSrt };
  var findings = report.findings.filter(function (f) { return f && typeof f === 'object'; });
  function deciding(f) { return SOURCE_FINDING_DECIDING.indexOf(f.kind) !== -1; }
  return {
    status: state,
    open: _rows(findings, function (f) { return f.accepted == null && deciding(f); }, playable),
    declared: _rows(findings, function (f) { return f.accepted != null; }, playable),
    wording: _rows(findings, function (f) { return f.accepted == null && !deciding(f); }, playable),
    notes: reasons,
    noSrt: noSrt,
  };
}

// Never rejects: the pane shows a message instead. No cache-busting query —
// raw.githubusercontent.com ignores it, so a copy up to five minutes old is
// what any URL gets.
function fetchSourceCheckReport(url, fetchImpl) {
  var f = fetchImpl || fetch;
  return Promise.resolve()
    .then(function () { return f(url, { cache: 'no-store' }); })
    .then(function (r) { return r.ok ? r.json() : null; })
    .catch(function () { return null; });
}

function _lineLabel(row, t) {
  if (row.line === null) return t('src_findings.line_unknown');
  if (row.lineEnd !== null) return t('src_findings.lines').replace('{a}', row.line).replace('{b}', row.lineEnd);
  return t(row.kind === 'not_in_transcript' ? 'src_findings.near_line' : 'src_findings.line').replace('{n}', row.line);
}

// For a passage no video carries, the time is where it was looked for.
function _timeLabel(row, t) {
  if (row.atMs === null || row.video === null) return t('src_findings.no_time');
  var at = row.video + ' · ' + row.clock;
  return row.kind === 'not_in_video' ? t('src_findings.expected_at') + ' ' + at : at;
}

function _findingHtml(row, o) {
  var t = o.t, esc = o.esc;
  var witnessKey = SOURCE_FINDING_WITNESS_KEYS[row.witness];
  var witness = witnessKey ? t(witnessKey) : String(row.witness || '');
  var inner = '<span class="src-finding__meta">'
    + '<span class="src-finding__kind src-finding__kind--' + esc(row.kind) + '">' + esc(t('src_findings.kind_' + row.kind)) + '</span>'
    + '<span class="src-finding__line">' + esc(_lineLabel(row, t)) + '</span>'
    + '<span class="src-finding__time">' + esc(_timeLabel(row, t)) + '</span>'
    + '</span>'
    + '<span class="src-finding__quote">' + esc(row.text) + '</span>'
    + '<span class="src-finding__witness">' + esc(t('src_findings.witness').replace('{w}', witness))
    + (row.accepted !== null ? ' · ' + esc(t('src_findings.declared_as').replace('{r}', row.accepted)) : '')
    + '</span>';
  if (!row.seekable) return '<li><div class="src-finding">' + inner + '</div></li>';
  return '<li><button type="button" class="src-finding src-finding--seek" data-seek-video="' + esc(row.video)
    + '" data-seek-ms="' + row.atMs + '" title="' + esc(t('src_findings.seek_title')) + '">' + inner + '</button></li>';
}

function _listHtml(rows, o) {
  return '<ol class="src-findings__list">' + rows.map(function (r) { return _findingHtml(r, o); }).join('') + '</ol>';
}

function _noteHtml(text, esc) {
  return '<p class="src-findings__note">' + esc(text) + '</p>';
}

function _bulletsHtml(items, esc) {
  return '<ul class="src-findings__notes">' + items.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul>';
}

function _bodyHtml(view, o) {
  var t = o.t, esc = o.esc;
  if (view.status === 'loading') return _noteHtml(t('src_findings.loading'), esc);
  if (view.status === 'error') return _noteHtml(t('src_findings.load_error'), esc);
  if (view.status === 'pending') {
    var fell = o.run && (o.run.state === 'failed' || o.run.state === 'cancelled');
    return _noteHtml(t(fell ? 'src_findings.run_' + o.run.state : 'src_findings.pending'), esc);
  }
  if (view.status === 'failed') return _noteHtml(t('src_findings.failed'), esc) + _bulletsHtml(view.reasons, esc);
  var html = view.open.length
    ? _noteHtml(t('src_findings.open').replace('{n}', view.open.length), esc) + _listHtml(view.open, o)
    : _noteHtml(t('src_findings.clean'), esc);
  if (view.notes.length) {
    html += '<h3 class="src-findings__section">' + esc(t('src_findings.notes')) + '</h3>' + _bulletsHtml(view.notes, esc);
  }
  if (view.declared.length) {
    html += '<h3 class="src-findings__section">' + esc(t('src_findings.declared').replace('{n}', view.declared.length))
      + '</h3>' + _listHtml(view.declared, o);
  }
  if (view.wording.length) {
    html += '<details class="src-findings__wording"><summary>' + esc(t('src_findings.wording').replace('{n}', view.wording.length))
      + '</summary>' + _listHtml(view.wording, o) + '</details>';
  }
  return html;
}

var SOURCE_FINDING_MARKED = ['clean', 'attention', 'failed', 'pending'];

// o: {t, esc, safeHref, repo, talkId, run}. The verdict mark is plain here:
// on the card face it links to this very pane. A pending one links the run
// behind it (js/source_check_view.js sourceCheckRun).
function renderSourceFindings(view, o) {
  var head = '';
  if (SOURCE_FINDING_MARKED.indexOf(view.status) !== -1) {
    head += _scv.renderSourceCheckMark(o.talkId, view.status, view.noSrt, o.t, o.esc, o.safeHref, false, o.run);
  }
  var href = view.status === 'pending' || view.status === 'loading'
    ? '' : o.safeHref(_scv.sourceCheckReportUrl(o.repo, o.talkId));
  if (href) {
    head += '<a class="src-findings__report" href="' + href + '" target="_blank" rel="noopener">'
      + o.esc(o.t('src_findings.report')) + '</a>';
  }
  return '<div class="src-findings__head">' + head + '</div>' + _bodyHtml(view, o);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    findingClock: findingClock,
    sourceFindingsOffered: sourceFindingsOffered,
    sourceFindingsView: sourceFindingsView,
    fetchSourceCheckReport: fetchSourceCheckReport,
    renderSourceFindings: renderSourceFindings,
  };
}
