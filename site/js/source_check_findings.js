// The findings mode of the review screen: a talk's EN source check report
// (state/source-check/{talk_id}.json, written by tools/source_report.py
// report_json) as a read-only list, each finding located by transcript line
// and by video and time. Grouped as the Markdown report groups them, and
// inside a group by video where the findings name more than one.

var _scv = typeof module !== 'undefined' && module.exports
  ? require('./source_check_view')
  : { sourceCheckState: sourceCheckState, renderSourceCheckMark: renderSourceCheckMark,
      sourceCheckReportUrl: sourceCheckReportUrl };

var _sas = typeof module !== 'undefined' && module.exports
  ? require('./source_accept_state')
  : { canAccept: canAccept, canRevoke: canRevoke, sourceFindingKey: sourceFindingKey };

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

function isSourceReport(data) {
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

function _namedVideo(f) {
  return typeof f.video === 'string' && f.video ? f.video : null;
}

// The place of each video the findings name: the report's order, then any it
// does not list. No prototype, so a video may be called anything.
function _videoPlaces(report, findings) {
  var places = Object.create(null), n = 0;
  (Array.isArray(report.videos) ? report.videos : []).map(function (v) { return v && v.slug; })
    .concat(findings.map(_namedVideo))
    .forEach(function (slug) { if (typeof slug === 'string' && slug && !(slug in places)) places[slug] = n++; });
  return places;
}

// A finding no video carries goes after every video's.
function _byVideoThenLine(places) {
  function place(row) { return row.video === null ? Infinity : places[row.video]; }
  return function (a, b) { return place(a) - place(b) || _byTranscriptLine(a, b); };
}

function _rows(findings, keep, playable, order) {
  return findings.filter(keep).map(function (f) { return _findingRow(f, playable); }).sort(order);
}

// The report's own inputs decide whether it is current, not the index's: the
// raw CDN serves the two files with separate caches, so either may lag.
// `playable(slug)` says whether the page can play that video.
function sourceFindingsView(report, tk, playable) {
  if (!isSourceReport(report)) return { status: 'error' };
  var state = _scv.sourceCheckState(report, tk);
  if (!state || state === 'pending') return { status: 'pending' };
  var reasons = Array.isArray(report.reasons) ? report.reasons : [];
  var noSrt = (Array.isArray(report.videos) ? report.videos : [])
    .filter(function (v) { return v && v.srt == null; })
    .map(function (v) { return v.slug; });
  if (state === 'failed') return { status: 'failed', reasons: reasons, noSrt: noSrt };
  var findings = report.findings.filter(function (f) { return f && typeof f === 'object'; });
  function deciding(f) { return SOURCE_FINDING_DECIDING.indexOf(f.kind) !== -1; }
  // A finding is listened to in its video, and each change of video loads
  // another player: where the findings name more than one, a video's stand
  // together. One video's list stays as it was, by transcript line alone.
  var places = _videoPlaces(report, findings);
  var byVideo = Object.keys(places).filter(function (slug) {
    return findings.some(function (f) { return _namedVideo(f) === slug; });
  }).length > 1;
  var order = byVideo ? _byVideoThenLine(places) : _byTranscriptLine;
  return {
    status: state,
    byVideo: byVideo,
    open: _rows(findings, function (f) { return f.accepted == null && deciding(f); }, playable, order),
    declared: _rows(findings, function (f) { return f.accepted != null; }, playable, order),
    wording: _rows(findings, function (f) { return f.accepted == null && !deciding(f); }, playable, order),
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

// Every piece of text here is an i18n message (o.t), written with its key on
// the node, so a language switch redraws the pane in place: nothing is
// rendered again, and a comment being typed keeps its caret.

function _lineLabel(row, t) {
  if (row.line === null) return t('src_findings.line_unknown');
  if (row.lineEnd !== null) return t('src_findings.lines', { a: row.line, b: row.lineEnd });
  return t(row.kind === 'not_in_transcript' ? 'src_findings.near_line' : 'src_findings.line', { n: row.line });
}

// For a passage no video carries, the time is where it was looked for.
function _timeHtml(row, o) {
  var cls = { class: 'src-finding__time' };
  if (row.atMs === null || row.video === null) return o.t('src_findings.no_time').html('span', cls);
  var at = row.video + ' · ' + row.clock;
  if (row.kind === 'not_in_video') return o.t('src_findings.expected_at', { at: at }).html('span', cls);
  return '<span class="src-finding__time">' + o.esc(at) + '</span>';
}

function _acceptedByHtml(row, o) {
  var login = row.acceptedBy && row.acceptedBy.login;
  return login ? ' · ' + o.t('src_accept.by', { login: login }).html() : '';
}

function _findingInnerHtml(row, o) {
  var t = o.t, esc = o.esc;
  var witnessKey = SOURCE_FINDING_WITNESS_KEYS[row.witness];
  var witness = witnessKey ? t(witnessKey) : String(row.witness || '');
  var inner = '<span class="src-finding__meta">'
    + t('src_findings.kind_' + row.kind).html('span', { class: 'src-finding__kind src-finding__kind--' + row.kind })
    + _lineLabel(row, t).html('span', { class: 'src-finding__line' })
    + _timeHtml(row, o)
    + '</span>'
    + '<span class="src-finding__quote">' + esc(row.text) + '</span>'
    + '<span class="src-finding__witness">' + t('src_findings.witness', { w: witness }).html()
    + (row.accepted !== null ? ' · ' + t('src_findings.declared_as', { r: row.accepted }).html() + _acceptedByHtml(row, o) : '')
    + '</span>';
  if (!row.seekable) return '<div class="src-finding">' + inner + '</div>';
  // data-player-keys: Enter presses the row, Space plays (js/sync_player.js).
  return '<button type="button" class="src-finding src-finding--seek" data-seek-video="' + esc(row.video)
    + '" data-seek-ms="' + row.atMs + '"' + t('src_findings.seek_title').attr('title') + ' data-player-keys>' + inner + '</button>';
}

// The package's PR as a message: a link where GitHub gave an address that may
// be one, its number alone otherwise. '' while there is no PR.
function _prMsg(pr, o) {
  if (!pr) return '';
  var url = pr.html_url || '';
  return o.safeHref(url)
    ? o.t('src_accept.pr_link', { href: url, n: pr.number })
    : o.t('src_accept.pr', { n: pr.number });
}

// The offer a writer gets on a row: accept an open finding, revoke an
// accepted one; null for a kind that cannot be declared away.
function _offer(row) {
  var s = _sas;
  if (row.accepted !== null) return s.canRevoke(row) ? { action: 'revoke', ok: true, why: null } : null;
  var can = s.canAccept(row);
  return can.why === 'kind' ? null : { action: 'accept', ok: can.ok, why: can.why };
}

// The pick and the comment sit beside the seek button, never inside it: a
// control inside a <button> is invalid HTML, and its clicks would seek.
function _acceptItemHtml(row, o) {
  var a = o.accept, t = o.t, esc = o.esc;
  var inner = _findingInnerHtml(row, o);
  var offer = _offer(row);
  if (!offer) return '<li class="src-finding-item">' + inner + '</li>';
  var key = _sas.sourceFindingKey(row);
  var locked = a.lockedKeys.indexOf(key) !== -1;
  var draft = a.drafts.get(key);
  var checked = !locked && draft.selected && draft.action === offer.action;
  var pick = '<label class="src-finding__pick"><input type="checkbox" data-accept-key="' + esc(key)
    + '" data-accept-action="' + offer.action + '"' + (checked ? ' checked' : '') + (locked || !offer.ok ? ' disabled' : '')
    + (offer.why ? t('src_accept.why_' + offer.why).attr('title') : '') + '> '
    + t('src_accept.pick_' + offer.action).html('span') + '</label>';
  var comment = checked && offer.action === 'accept'
    ? '<textarea class="src-finding__comment" rows="2" data-comment-key="' + esc(key) + '"'
      + t('src_accept.comment_placeholder').attr('placeholder') + '>' + esc(draft.comment) + '</textarea>'
    : '';
  var inflight = locked && a.lock.pr
    ? t('src_accept.inflight', { pr: t('src_accept.pr', { n: a.lock.pr.number }) }).html('span', { class: 'src-finding__inflight' })
    : '';
  return '<li class="src-finding-item' + (locked ? ' is-locked' : '') + '">' + pick + inner + comment + inflight + '</li>';
}

function _findingHtml(row, o) {
  return o.accept ? _acceptItemHtml(row, o) : '<li>' + _findingInnerHtml(row, o) + '</li>';
}

// 'unknown': GitHub has not said yet whether a package is on its way, or could
// not be read. Sending then could open a second package for the talk.
var _LOCKING = ['unknown', 'open', 'merged_waiting'];

// One flex item for the sentence: the card's gap would otherwise open between
// a link and the full stop after it.
var _LOCK_TEXT = { class: 'src-accept-lock__text' };

// The three things a package waits on, in order; each state says how far it got.
var _STEPS = ['src_accept.step_pr', 'src_accept.step_merge', 'src_accept.step_check'];
var _STEP_MARKS = {
  sending: ['running', '', ''],
  open: ['done', 'running', ''],
  merged_waiting: ['done', 'done', 'running'],
  check_fell: ['done', 'done', 'failed'],
  closed: ['done', 'failed', ''],
};
var _BUSY = ['sending', 'open', 'merged_waiting'];

function _stepsHtml(state, o) {
  return '<ol class="src-accept-steps">' + _STEPS.map(function (key, i) {
    var mark = _STEP_MARKS[state][i];
    return o.t(key).html('li', { class: 'src-accept-step' + (mark ? ' is-' + mark : '') });
  }).join('') + '</ol>';
}

// A package changes the talk's meta.yaml and takes minutes: it is announced
// above the findings, moving while it moves, not as a line under the list.
function renderSourceAcceptStatus(view, o) {
  var a = o.accept;
  if (!a) return '';
  var t = o.t, esc = o.esc, lock = a.lock || { state: 'free' };
  var state = a.sending ? 'sending' : lock.state;
  var pr = { pr: _prMsg(lock.pr, o) };
  var head;
  if (state === 'sending') {
    head = t('src_accept.sending_title').html('span', _LOCK_TEXT);
  } else if (state === 'open') {
    head = t('src_accept.lock_open', pr).html('span', _LOCK_TEXT) + ' '
      + t(a.cancelArmed ? 'src_accept.cancel_confirm' : 'src_accept.cancel')
        .html('button', { type: 'button', class: 'btn btn--ghost btn--sm', 'data-accept-cancel': true });
  } else if (state === 'merged_waiting') {
    head = t('src_accept.lock_merged', pr).html('span', _LOCK_TEXT);
  } else if (state === 'check_fell') {
    var runUrl = (lock.run && lock.run.href) || '';
    head = '<span class="src-accept-lock__text">' + t('src_accept.lock_fell').html()
      + (o.safeHref(runUrl)
        ? ' ' + t('src_accept.lock_fell_run').html('a', { href: runUrl, target: '_blank', rel: 'noopener' }) : '')
      + '</span>';
  } else if (state === 'closed' && a.showClosed) {
    head = t('src_accept.lock_closed', pr).html('span', _LOCK_TEXT);
  } else {
    return '';
  }
  var busy = _BUSY.indexOf(state) !== -1;
  return '<div class="src-accept-lock src-accept-lock--' + esc(state) + (busy ? ' is-busy' : '') + '" role="status">'
    + '<div class="src-accept-lock__head">' + head + '</div>' + _stepsHtml(state, o)
    + (busy ? t('src_accept.affects').html('p', { class: 'src-accept-lock__note' }) : '') + '</div>';
}

function _sendHtml(a, o) {
  var cls = 'btn btn--primary btn--sm';
  if (a.sending) {
    return o.t(a.sending).html('button', { type: 'button', class: cls + ' btn--busy', 'data-accept-send': true,
      'aria-disabled': 'true', 'aria-busy': 'true' });
  }
  var pkg = a.pkg;
  var blocked = !pkg.keys.length || pkg.missingComment.length || _LOCKING.indexOf((a.lock || {}).state) !== -1;
  return o.t('src_accept.send', { n: pkg.keys.length })
    .html('button', { type: 'button', class: cls, 'data-accept-send': true, disabled: !!blocked });
}

// What went wrong with a package: a message of the page's, or GitHub's own
// words, which have no key.
function _errorHtml(error, o) {
  var attrs = { class: 'src-accept-bar__note src-accept-bar__error', role: 'alert' };
  if (typeof error.html === 'function') return error.html('p', attrs);
  return '<p class="' + attrs.class + '" role="alert">' + o.esc(error) + '</p>';
}

// The bar stands on its own so the page can repaint it alone: repainting the
// list would take the caret out of the comment being typed.
function renderSourceAcceptBar(view, o) {
  var a = o.accept;
  if (!a) return '';
  var t = o.t, esc = o.esc, pkg = a.pkg;
  var picked = pkg.keys.length + pkg.missingComment.length;
  if (!picked && !a.error) return '';
  var html = '<div class="src-accept-bar">';
  if (a.error) html += _errorHtml(a.error, o);
  if (picked) {
    html += '<div class="src-accept-bar__row">'
      + '<input type="text" class="src-accept-bar__fill" data-accept-fill value="' + esc(a.fillText || '') + '"'
      + t('src_accept.fill_placeholder').attr('placeholder') + '>'
      + t('src_accept.fill_apply').html('button', { type: 'button', class: 'btn btn--ghost btn--sm', 'data-accept-fill-apply': true })
      + _sendHtml(a, o) + '</div>';
    if (pkg.missingComment.length) {
      html += t('src_accept.missing', { n: pkg.missingComment.length }).html('p', { class: 'src-accept-bar__note' });
    }
    if (pkg.reopens.length) {
      html += '<div class="src-accept-bar__note">' + t('src_accept.reopens').html() + '<ul>'
        + pkg.reopens.map(function (r) { return '<li>' + _lineLabel(r, t).html() + ' · ' + esc(r.text) + '</li>'; }).join('')
        + '</ul></div>';
    }
  }
  return html + '</div>';
}

function _listHtml(rows, o) {
  return '<ol class="src-findings__list">' + rows.map(function (r) { return _findingHtml(r, o); }).join('') + '</ol>';
}

// The name is the report's own, not words of the page: only the heading of
// the findings no video carries has a key.
function _videoHeadHtml(video, n, o) {
  var cls = { class: 'src-findings__video' };
  if (video === null) return o.t('src_findings.no_video_group', { n: n }).html('h4', cls);
  return '<h4 class="src-findings__video">' + o.esc(video) + ' (' + n + ')</h4>';
}

// The rows come in the order of their videos (sourceFindingsView).
function _listsHtml(rows, view, o) {
  if (!view.byVideo) return _listHtml(rows, o);
  var html = '', start = 0;
  for (var i = 1; i <= rows.length; i++) {
    if (i < rows.length && rows[i].video === rows[start].video) continue;
    html += _videoHeadHtml(rows[start].video, i - start, o) + _listHtml(rows.slice(start, i), o);
    start = i;
  }
  return html;
}

function _noteHtml(message) {
  return message.html('p', { class: 'src-findings__note' });
}

function _bulletsHtml(items, esc) {
  return '<ul class="src-findings__notes">' + items.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul>';
}

function _bodyHtml(view, o) {
  var t = o.t, esc = o.esc;
  var section = { class: 'src-findings__section' };
  if (view.status === 'loading') return _noteHtml(t('src_findings.loading'));
  if (view.status === 'error') return _noteHtml(t('src_findings.load_error'));
  if (view.status === 'pending') {
    var fell = o.run && (o.run.state === 'failed' || o.run.state === 'cancelled');
    return _noteHtml(t(fell ? 'src_findings.run_' + o.run.state : 'src_findings.pending'));
  }
  if (view.status === 'failed') return _noteHtml(t('src_findings.failed')) + _bulletsHtml(view.reasons, esc);
  var html = view.open.length
    ? _noteHtml(t('src_findings.open', { n: view.open.length })) + _listsHtml(view.open, view, o)
    : _noteHtml(t('src_findings.clean'));
  if (view.notes.length) {
    html += t('src_findings.notes').html('h3', section) + _bulletsHtml(view.notes, esc);
  }
  if (view.declared.length) {
    html += t('src_findings.declared', { n: view.declared.length }).html('h3', section) + _listsHtml(view.declared, view, o);
  }
  if (view.wording.length) {
    html += '<details class="src-findings__wording">' + t('src_findings.wording', { n: view.wording.length }).html('summary')
      + _listsHtml(view.wording, view, o) + '</details>';
  }
  return html;
}

var SOURCE_FINDING_MARKED = ['clean', 'attention', 'failed', 'pending'];

// o: {t, esc, safeHref, repo, talkId, run, accept}; t(key, args) is the i18n
// message, and accept.error is one too, or GitHub's own words as a string.
// The verdict mark is plain here: on the card face it links to this very
// pane. A pending one links the run behind it (js/source_check_view.js
// sourceCheckRun).
function renderSourceFindings(view, o) {
  var head = '';
  if (SOURCE_FINDING_MARKED.indexOf(view.status) !== -1) {
    head += _scv.renderSourceCheckMark(o.talkId, view.status, view.noSrt, o.t, o.esc, o.safeHref, false, o.run);
  }
  var reportUrl = view.status === 'pending' || view.status === 'loading'
    ? '' : _scv.sourceCheckReportUrl(o.repo, o.talkId);
  if (o.safeHref(reportUrl)) {
    head += o.t('src_findings.report')
      .html('a', { class: 'src-findings__report', href: reportUrl, target: '_blank', rel: 'noopener' });
  }
  var body = _bodyHtml(view, o);
  var status = '';
  if (o.accept && view.status !== 'loading' && view.status !== 'error') {
    status = '<div class="src-accept-status-slot">' + renderSourceAcceptStatus(view, o) + '</div>';
    body += '<div class="src-accept-slot">' + renderSourceAcceptBar(view, o) + '</div>';
  }
  return '<div class="src-findings__head">' + head + '</div>' + status + body;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    findingClock: findingClock,
    sourceFindingsOffered: sourceFindingsOffered,
    isSourceReport: isSourceReport,
    sourceFindingsView: sourceFindingsView,
    fetchSourceCheckReport: fetchSourceCheckReport,
    renderSourceFindings: renderSourceFindings,
    renderSourceAcceptBar: renderSourceAcceptBar,
    renderSourceAcceptStatus: renderSourceAcceptStatus,
  };
}
