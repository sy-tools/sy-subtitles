// Following a talk's EN check from the findings pane. The pane opens on what
// the page had at hand: a folder listing as old as its last refresh, and the
// raw CDN's copy of the report, up to five minutes behind a push. Here GitHub
// is asked what the branch holds now and which report stands for it, so that
// a check being computed again is seen to be, and its findings arrive without
// a reload.

var _scf = typeof module !== 'undefined' && module.exports
  ? (function () {
    var gh = require('./github_api');
    var sc = require('./source_check_view');
    var sf = require('./source_check_findings');
    return {
      ghJson: gh.ghJson, base64ToUtf8: gh.base64ToUtf8, withDeadline: gh.withDeadline,
      sourceCheckState: sc.sourceCheckState, sourceCheckJsonApiUrl: sc.sourceCheckJsonApiUrl,
      isSourceReport: sf.isSourceReport, fetchSourceCheckReport: sf.fetchSourceCheckReport,
      talkInputsFromTree: require('./add_progress').talkInputsFromTree,
    };
  })()
  : {
    ghJson: ghJson, base64ToUtf8: base64ToUtf8, withDeadline: withDeadline,
    sourceCheckState: sourceCheckState, sourceCheckJsonApiUrl: sourceCheckJsonApiUrl,
    isSourceReport: isSourceReport, fetchSourceCheckReport: fetchSourceCheckReport,
    talkInputsFromTree: talkInputsFromTree,
  };

var FOLLOW_MS = 30 * 1000;

// GitHub lets a browser reuse an answer for a minute. This asks whether it
// changed, and an answer that did not costs a signed-in session none of its
// hourly requests.
var _ASK_AGAIN = { cache: 'no-cache' };

// `meta` is {sha, doc} of the meta.yaml read before, or null. meta.yaml says
// which videos count, and is read as the folder lists it, never "at the
// branch": the branch may move between the two answers.
// Answers {talk, meta}, or null for a talk the branch does not hold.
function fetchTalkNow(api, token, talkId, branchPath, meta, deps) {
  var url = api + '/git/trees/' + branchPath + ':talks/' + encodeURIComponent(talkId) + '?recursive=1';
  return _scf.ghJson(url, token, _ASK_AGAIN, deps.fetchImpl).then(function (folder) {
    var listed = (folder.tree || []).filter(function (e) { return e.path === 'meta.yaml'; })[0];
    if (!listed || !listed.sha) return null;
    var read = meta && meta.sha === listed.sha
      ? Promise.resolve(meta)
      : _scf.ghJson(api + '/git/blobs/' + listed.sha, token, null, deps.fetchImpl).then(function (blob) {
        return { sha: listed.sha, doc: deps.parseYaml(_scf.base64ToUtf8(blob.content || '')) };
      });
    return read.then(function (m) {
      var talk = _scf.talkInputsFromTree(talkId, folder.tree, m.doc);
      // As the page names it (js/meta_batch.js): a talk with no title would
      // otherwise read as one whose meta.yaml is still to be read.
      if (!talk.title) talk.title = talkId;
      return { talk: talk, meta: m };
    });
  }, function (e) {
    if (e && e.status === 404) return null;
    throw e;
  });
}

// Never rejects: whoever asks keeps the report it has.
function fetchReportNow(api, token, talkId, deps) {
  return Promise.resolve()
    .then(function () { return _scf.ghJson(_scf.sourceCheckJsonApiUrl(api, talkId), token, _ASK_AGAIN, deps.fetchImpl); })
    .then(function (file) { return JSON.parse(_scf.base64ToUtf8(file.content || '')); })
    .catch(function () { return null; });
}

// The API's when there is a token and it answers, the raw CDN's copy
// otherwise. Never rejects.
function fetchFreshestReport(api, token, talkId, rawReportUrl, deps) {
  var asked = token ? fetchReportNow(api, token, talkId, deps) : Promise.resolve(null);
  return asked.then(function (report) {
    return report || _scf.fetchSourceCheckReport(rawReportUrl, deps.fetchImpl);
  });
}

function _stands(report, tk) {
  var state = _scf.sourceCheckState(report, tk);
  return !!state && state !== 'pending';
}

// A report of the files the talk has now is never given up for one that is
// not: the raw CDN's copy can be minutes older than the one the API gave.
function reportToHold(held, read, tk) {
  if (!_scf.isSourceReport(read)) return held;
  return _stands(held, tk) && !_stands(read, tk) ? held : read;
}

// One look. s: {api, token, talkId, branchPath, rawReportUrl, talk, meta,
// report, parseYaml, fetchImpl, timeoutMs}; answers {talk, meta, report} as
// they are after it, with `unauthorized` when GitHub no longer knows the
// token. Never rejects, and a refusal says nothing of what the branch holds:
// the talk stays as it was held, and the report is still read, since a
// signed-out page in the same state would be shown it.
// Without a token the API is asked nothing: an address that has not signed in
// gets 60 answers an hour for the whole page, and the raw CDN counts none.
function lookAtSourceCheck(s) {
  var held = { talk: s.talk, meta: s.meta, report: s.report };
  return _scf.withDeadline(function (f) {
    var deps = { fetchImpl: f, parseYaml: s.parseYaml };
    var refused = null;
    var folder = s.token
      ? fetchTalkNow(s.api, s.token, s.talkId, s.branchPath, s.meta, deps).catch(function (e) { refused = e || {}; return null; })
      : Promise.resolve(null);
    return folder.then(function (now) {
      var seen = now ? { talk: now.talk, meta: now.meta, report: s.report } : { talk: s.talk, meta: s.meta, report: s.report };
      if (refused && refused.status === 401) seen.unauthorized = true;
      if (_stands(seen.report, seen.talk)) return seen;
      return fetchFreshestReport(s.api, refused ? '' : s.token, s.talkId, s.rawReportUrl, deps).then(function (report) {
        seen.report = reportToHold(seen.report, report, seen.talk);
        return seen;
      });
    });
  }, { timeoutMs: s.timeoutMs, what: 'EN check', fetchImpl: s.fetchImpl }).catch(function () { return held; });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    FOLLOW_MS: FOLLOW_MS,
    fetchTalkNow: fetchTalkNow,
    fetchReportNow: fetchReportNow,
    fetchFreshestReport: fetchFreshestReport,
    reportToHold: reportToHold,
    lookAtSourceCheck: lookAtSourceCheck,
  };
}
