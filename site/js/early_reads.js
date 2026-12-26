// The two files a first visit's list is drawn from, asked for by one of the
// page's first scripts. js/app.js, which draws the list, is the last of them: by
// the time it runs the answers are here, or nearly, and it takes them over
// through fetch() below.

// Owner/repo come from the Pages host (<owner>.github.io/<repo>/), so a repo
// transfer needs no code change; the lowercase host owner works because GitHub
// owners are case-insensitive. Off Pages there is no host, so ?repo=owner/name
// or window.__SY_REPO is required. Never hardcode an owner: an unresolvable host
// is a loud error. Arguments default to the live `location`; tests pass them.
function deriveRepo(hostname, pathname, search) {
  hostname = hostname != null ? hostname : location.hostname;
  pathname = pathname != null ? pathname : location.pathname;
  search = search != null ? search : location.search;
  var m = hostname.match(/^([^.]+)\.github\.io$/);
  if (m) {
    var owner = m[1];
    var seg = pathname.split('/').filter(Boolean)[0];
    // Project page: owner.github.io/<repo>/. User/org page: repo is owner.github.io.
    return seg ? owner + '/' + seg : owner + '/' + owner + '.github.io';
  }
  var param = new URLSearchParams(search).get('repo');
  if (param) return param;
  if (typeof window !== 'undefined' && window.__SY_REPO) return window.__SY_REPO;
  throw new Error('Cannot determine GitHub repo: serve from <owner>.github.io '
    + 'or pass ?repo=owner/name (host was "' + hostname + '").');
}

var statusesUrl = typeof stateStatusUrl === 'function' ? stateStatusUrl : require('./review_status_source').stateStatusUrl;

function createEarlyReads(win) {
  var reads = {};

  function read(url, init) {
    reads[url] = win.fetch(url, init);
    // A failure is for whoever takes it over. Nobody has yet.
    reads[url].catch(function() {});
  }

  function keepsList() {
    try { return !!win.localStorage.getItem('sy_tree_cache__main'); } catch (e) { return false; }
  }

  function begin() {
    var at = win.location;
    var isDeployed = win.document.querySelector('meta[name="sy-deploy-commit"]').content !== '';
    var isList = at.hash === '' || at.hash === '#/';
    if (!isDeployed || !isList || new URLSearchParams(at.search).has('branch') || keepsList()) return;
    read('repo/list.json', { cache: 'no-cache' });
    read(statusesUrl('https://raw.githubusercontent.com/' + deriveRepo(at.hostname, at.pathname, at.search)), { cache: 'no-store' });
    // What the first screen had no use for is old by the time another asks.
    win.addEventListener('load', function() { reads = {}; });
  }

  return {
    begin: begin,
    // Handed over once: whoever asks again wants a newer answer.
    fetch: function(url, init) {
      var begun = reads[url];
      delete reads[url];
      return begun || win.fetch(url, init);
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { deriveRepo: deriveRepo, createEarlyReads: createEarlyReads };
} else {
  var EarlyReads = createEarlyReads(window);
  EarlyReads.begin();
}
