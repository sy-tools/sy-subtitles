// The app-shell version is computed once, at deploy (tools/compute_shell_version.sh),
// stamped into the page with the deploy's time and published beside it as
// version.json. A running page compares its stamp with what the site serves
// NOW, never with the repo tree: the tree changes at the merge, minutes before
// Pages serves it, and a reload toward a version not yet served lands on the
// old page.
//
// Pages' CDN keeps each file for max-age=600 per cache node and ignores the
// query string, so for those ten minutes after a deploy version.json and the
// page can each be answered old or new, independently. Hence the deploy time:
// a page only ever reloads toward a NEWER deploy, never back to an older one.

var DEPLOYED_SHELL = /^[0-9a-f]{12}$/;

// The longest a cached copy of the old page can outlive a deploy (max-age=600).
var RELOAD_RETRY_MS = 10 * 60 * 1000;

// { shell, at } or null when there is nothing to compare (no file off a deploy,
// offline, garbage). no-store keeps the browser's own cache out of it.
function deployedShellVersion(fetchFn) {
  return Promise.resolve()
    .then(function () { return fetchFn('version.json', { cache: 'no-store' }); })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (v) {
      if (!v || !DEPLOYED_SHELL.test(v.shell) || typeof v.at !== 'number') return null;
      return { shell: v.shell, at: v.at };
    })
    .catch(function () { return null; });
}

// running: { shell, at } of this page; deployed: deployedShellVersion's answer;
// attempted: the reload this session last went for, { shell, when }. A reload
// can land on a cached copy of the old page; going for the same deploy again
// at once would loop, and never again would keep the tab old for the session,
// so it is tried again once every such copy has expired.
function shellReloadDecision(running, deployed, attempted, now) {
  if (!running.shell || !deployed || running.shell === deployed.shell) return 'current';
  if (deployed.at <= running.at) return 'current';
  if (attempted && attempted.shell === deployed.shell && now - attempted.when < RELOAD_RETRY_MS) return 'attempted';
  return 'reload';
}

function storedReloadAttempt(shell, when) {
  return JSON.stringify({ shell: shell, when: when });
}

function reloadAttempt(stored) {
  try {
    var a = JSON.parse(stored);
    return a && typeof a.shell === 'string' && typeof a.when === 'number' ? a : null;
  } catch (e) {
    return null;
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    RELOAD_RETRY_MS: RELOAD_RETRY_MS,
    deployedShellVersion: deployedShellVersion,
    shellReloadDecision: shellReloadDecision,
    storedReloadAttempt: storedReloadAttempt,
    reloadAttempt: reloadAttempt,
  };
}
