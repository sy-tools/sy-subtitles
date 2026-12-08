// The app-shell version is computed once, at deploy (tools/compute_shell_version.sh),
// stamped into the page and published beside it as version.json. A running page
// compares its stamp with what the site serves NOW, never with the repo tree:
// the tree changes at the merge, minutes before Pages serves it, and a reload
// toward a version not yet served lands on the old page.

var DEPLOYED_SHELL = /^[0-9a-f]{12}$/;

// '' when there is nothing to compare (no file off a deploy, offline, garbage).
// The query gives every read a URL no CDN copy can answer; no-store keeps the
// browser's own cache out of it.
function deployedShellVersion(fetchFn, now) {
  return Promise.resolve()
    .then(function () { return fetchFn('version.json?t=' + now, { cache: 'no-store' }); })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (v) { return v && DEPLOYED_SHELL.test(v.shell) ? v.shell : ''; })
    .catch(function () { return ''; });
}

// `attempted` is the version a reload this session already went for. A page
// cache can keep answering the reload with the old page; going for the same
// version again would loop, so each version is gone for once.
function shellReloadDecision(running, deployed, attempted) {
  if (!running || !deployed || running === deployed) return 'current';
  return attempted === deployed ? 'attempted' : 'reload';
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { deployedShellVersion: deployedShellVersion, shellReloadDecision: shellReloadDecision };
}
