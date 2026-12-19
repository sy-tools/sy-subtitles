// In the browser shell_version.js is a global and must be loaded before this file.
var _shellVersion =
  typeof require !== 'undefined' && typeof module !== 'undefined'
    ? require('./shell_version')
    : typeof globalThis !== 'undefined'
      ? globalThis
      : this;

var UPDATE_CHECK_MS = 15 * 60 * 1000;

// A hidden page is not checked at all: nobody would see the hint, and an
// anonymous session's every API call, a 304 too, counts against its 60/h.
function updateCheckDue(lastAt, now, visible) {
  return visible && now - lastAt >= UPDATE_CHECK_MS;
}

var COMMIT_SHA = /^[0-9a-f]{40}$/;

// The bare-sha media type answers with 40 characters instead of the commit.
// no-cache, because api.github.com's max-age=60 would otherwise let the
// browser answer from its HTTP cache.
function headCommitSha(fetchFn, api, branchPath, token) {
  var headers = { Accept: 'application/vnd.github.sha' };
  if (token) headers.Authorization = 'Bearer ' + token;
  return Promise.resolve()
    .then(function () { return fetchFn(api + '/commits/' + branchPath, { cache: 'no-cache', headers: headers }); })
    .then(function (r) { return r.ok ? r.text() : ''; })
    .then(function (text) { var sha = String(text).trim(); return COMMIT_SHA.test(sha) ? sha : ''; })
    .catch(function () { return ''; });
}

// Exactly what a click on ↻ would bring: a newer commit on the branch is new
// data, a newer deploy the click would reload toward is a new app. null when a
// side could not be read and the other has no news: a rate limit or a dropped
// request says nothing about what is there, so it must not take a mark away.
function updateAvailable(s) {
  var dataKnown = !!(s.treeCommit && s.headCommit);
  var appKnown = !!(s.deployed && s.running.shell);
  var newData = dataKnown && s.treeCommit !== s.headCommit;
  var newApp = appKnown && _shellVersion.shellReloadDecision(s.running, s.deployed, s.attempted, s.now) === 'reload';
  if (newData || newApp) return true;
  return dataKnown && appKnown ? false : null;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    UPDATE_CHECK_MS: UPDATE_CHECK_MS,
    updateCheckDue: updateCheckDue,
    headCommitSha: headCommitSha,
    updateAvailable: updateAvailable,
  };
}
