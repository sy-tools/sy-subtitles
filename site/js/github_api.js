// The token is sent to api.github.com, and once more at sign-out to the
// exchange Worker (workers/oauth-exchange), which revokes it: revoking needs
// the App's client_secret, which only the Worker holds.

function authHeaders(token) {
  return token ? { Authorization: 'Bearer ' + token } : {};
}

function revokeUrlFor(exchangeUrl) {
  return exchangeUrl.replace(/\/exchange$/, '/revoke');
}

function revokeToken(revokeUrl, token, fetchImpl) {
  var f = fetchImpl || fetch;
  return f(revokeUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: token }),
  }).then(function (r) {
    if (r.status === 204) return;
    var e = new Error('revoke failed: HTTP ' + r.status);
    e.status = r.status;
    throw e;
  });
}

function exchangeCode(exchangeUrl, code, fetchImpl, codeVerifier) {
  var f = fetchImpl || fetch;
  var body = { code: code };
  if (codeVerifier) body.code_verifier = codeVerifier;
  return f(exchangeUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).then(function (r) {
    return r.json().catch(function () { return {}; }).then(function (body) {
      if (!r.ok || !body.token) {
        var e = new Error('exchange failed: ' + (body.error || ('HTTP ' + r.status)));
        e.status = r.status;
        throw e;
      }
      return body.token;
    });
  });
}

// A 401 rejection means the token was revoked — callers should clear the
// session.
function getViewer(token, fetchImpl) {
  var f = fetchImpl || fetch;
  return f('https://api.github.com/user', { headers: authHeaders(token) })
    .then(function (r) {
      if (!r.ok) {
        var e = new Error('GET /user: HTTP ' + r.status);
        e.status = r.status;
        throw e;
      }
      return r.json();
    })
    .then(function (u) { return { login: u.login, avatar_url: u.avatar_url, id: u.id }; });
}

// `api` below is the repo API base (https://api.github.com/repos/<owner>/<name>):
// the module never guesses the repo.

// For a GET whose result is merged against a write this client may have just
// made. GitHub serves those with `Cache-Control: private, max-age=60`, so the
// browser may answer from its HTTP cache with the body from before the write.
var BYPASS_HTTP_CACHE = { cache: 'no-store' };

// A browser refuses a keepalive request with more body than this (Fetch standard),
// and most subtitle files are bigger. Without it the request is lost only if the
// page closes meanwhile.
var KEEPALIVE_MAX_BYTES = 64 * 1024;

function ghJson(url, token, opts, fetchImpl) {
  var f = fetchImpl || fetch;
  var init = { method: (opts && opts.method) || 'GET', headers: authHeaders(token) };
  if (opts && opts.body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(opts.body);
  }
  // keepalive lets a final sync flush survive the page being torn down
  // (pagehide) — the browser finishes the request after the document dies.
  if (opts && opts.keepalive && new TextEncoder().encode(init.body).length <= KEEPALIVE_MAX_BYTES) init.keepalive = true;
  if (opts && opts.cache) init.cache = opts.cache;
  return f(url, init).then(function (r) {
    return r.json().catch(function () { return {}; }).then(function (body) {
      if (!r.ok) {
        var e = new Error((body && body.message) || ('HTTP ' + r.status));
        e.status = r.status;
        throw e;
      }
      return body;
    });
  });
}

// GitHub ends a request it has spent 10 seconds on with an error of its own;
// past that plus slack for the network, no answer is coming.
var GH_REQUEST_TIMEOUT_MS = 15000;

// GitHub sends reads with `Cache-Control: private, max-age=60`, and a write to
// another URL does not invalidate them, so a read that decides whether to create
// something must skip the HTTP cache or it can miss what was just created.
function freshFetch(fetchImpl) {
  return function (url, init) {
    var f = fetchImpl || fetch;
    return f(url, Object.assign({}, init, { cache: 'no-store' }));
  };
}

// A connection that stalls never settles on its own, and neither does whatever
// waits on it. run(fetchWithSignal) may make any number of requests; the
// deadline covers ALL of it (headers and bodies).
// A timed-out write is not a failed write: GitHub may have applied it.
// opts: { timeoutMs, what, fetchImpl } — `what` names the work in the message.
function withDeadline(run, opts) {
  opts = opts || {};
  var timeoutMs = opts.timeoutMs != null ? opts.timeoutMs : GH_REQUEST_TIMEOUT_MS;
  var controller = typeof AbortController === 'function' ? new AbortController() : null;
  var fetchWithSignal = function (url, init) {
    var withSignal = Object.assign({}, init);
    if (controller) withSignal.signal = controller.signal;
    return (opts.fetchImpl || fetch)(url, withSignal);
  };
  var timer = null;
  // The race, not the abort, is what rejects: an abort only reaches a request
  // whose fetch honours the signal.
  var timedOut = new Promise(function (resolve, reject) {
    timer = setTimeout(function () {
      var e = new Error((opts.what || 'GitHub') + ': no answer in ' + timeoutMs + ' ms');
      e.name = 'TimeoutError';
      reject(e);
      if (controller) controller.abort();
    }, timeoutMs);
  });
  var stopTimer = function () { clearTimeout(timer); };
  var work = new Promise(function (resolve) { resolve(run(fetchWithSignal)); });
  var raced = Promise.race([work, timedOut]);
  raced.then(stopTimer, stopTimer);
  return raced;
}

// With a user-to-server token, permissions reflects the USER — push=false
// means "not added to the repo" (read-only mode), regardless of the App's own
// installation.
function getRepoPermissions(api, token, fetchImpl) {
  return ghJson(api, token, null, fetchImpl).then(function (r) {
    return { push: !!(r.permissions && r.permissions.push) };
  });
}

// A 403 "Resource not accessible by integration" means the GitHub App is not
// installed on the repository (or lacks a permission) — admin-fixable, so the
// UI names it instead of echoing the opaque API message.
function isIntegrationAccessError(err) {
  return !!(err && err.status === 403 && /integration/i.test(err.message || ''));
}

// btoa alone breaks on non-Latin-1.
function utf8ToBase64(s) {
  return btoa(unescape(encodeURIComponent(s)));
}

// GitHub wraps content payloads with newlines.
function base64ToUtf8(b64) {
  return decodeURIComponent(escape(atob(String(b64).replace(/\s+/g, ''))));
}

// The timestamp suffix makes retries collision-free.
function makeBranchName(prefix, login, now) {
  var d = now || new Date();
  var stamp = String(d.getUTCHours()).padStart(2, '0')
    + String(d.getUTCMinutes()).padStart(2, '0')
    + String(d.getUTCSeconds()).padStart(2, '0');
  return (prefix + '--' + login + '--' + stamp)
    .replace(/[ ~^:?*[\]\\]/g, '-')
    .replace(/\.\.+/g, '.');
}

// Deterministic (NO timestamp) on purpose: the edit auto-sync branch must be
// re-findable when the page is reopened on any device.
function makeSyncBranchName(login, talkId, target) {
  return ('sync/' + login + '/' + talkId + (target ? '--' + target : ''))
    .replace(/[ ~^:?*[\]\\]/g, '-')
    .replace(/\.\.+/g, '.');
}

function createIssue(api, token, fields, fetchImpl) {
  return ghJson(api + '/issues', token, { method: 'POST', body: fields }, fetchImpl)
    .then(function (r) { return { number: r.number, html_url: r.html_url, node_id: r.node_id, assignees: r.assignees || [] }; });
}

function getIssue(api, token, number, fetchImpl) {
  return ghJson(api + '/issues/' + number, token, BYPASS_HTTP_CACHE, fetchImpl).then(function (r) {
    return { number: r.number, state: r.state, body: r.body || '', node_id: r.node_id };
  });
}

function updateIssue(api, token, number, fields, fetchImpl) {
  return ghJson(api + '/issues/' + number, token, { method: 'PATCH', body: fields }, fetchImpl);
}

function setIssueState(api, token, number, state, fetchImpl) {
  return ghJson(api + '/issues/' + number, token, { method: 'PATCH', body: { state: state } }, fetchImpl)
    .catch(function (e) { if (e && e.status === 404) return null; throw e; });
}

// The LIST API is immediately consistent (a just-created issue is present at
// once), unlike the search index — marker-sync re-attaches by title through it.
// Teardown CLOSES (not deletes) issues, so the labelled set grows unbounded;
// page through so an older talk's issue past the first 100 is still found
// (else re-attach would create a duplicate). MAX_PAGES is a runaway backstop.
function listIssuesByLabel(api, token, label, fetchImpl) {
  var PER_PAGE = 100, MAX_PAGES = 20;
  var base = api + '/issues?labels=' + encodeURIComponent(label) + '&state=all&per_page=' + PER_PAGE;
  function mapRow(r) {
    return { number: r.number, title: r.title, state: r.state, node_id: r.node_id,
      // Same title can legitimately appear twice (a talk claimed while an older
      // review issue is still open); updated_at breaks that tie (pickReviewIssue).
      html_url: r.html_url, body: r.body || '', updated_at: r.updated_at || '' };
  }
  function fetchPage(page, acc) {
    return ghJson(base + '&page=' + page, token, null, fetchImpl).then(function (list) {
      var rows = list || [];
      acc = acc.concat(rows.map(mapRow));
      if (rows.length === PER_PAGE && page < MAX_PAGES) return fetchPage(page + 1, acc);
      return acc;
    });
  }
  return fetchPage(1, []);
}

// For a caller that asks again and again: every page is a conditional request,
// and GitHub does not count a 304 against the rate limit.
// opts.cached is the `{ pages }` a previous call resolved with; opts.mapRow
// trims a row so the cache never holds issue bodies.
// ETags are per page, hence a cache per page — under the default
// newest-created-first order a change to an old issue leaves page 1's ETag as
// it was. Link-header URLs may be phrased as /repositories/<id>/…; a link is
// followed only within the API origin, because the token travels with it.
// Rejects with Error{status, headerGet} — headerGet feeds rateLimitInfo
// (js/manifest_fetch.js).
function listIssuesByLabelConditional(api, token, label, opts, fetchImpl) {
  var f = fetchImpl || fetch;
  var PER_PAGE = 100, MAX_PAGES = 20;
  var mapRow = (opts && opts.mapRow) || function (r) { return r; };
  var cachedPages = (opts && opts.cached && Array.isArray(opts.cached.pages)) ? opts.cached.pages : [];
  var origin = api.split('/').slice(0, 3).join('/') + '/';
  function nextLink(header) {
    var m = /<([^>]+)>\s*;\s*rel="next"/.exec(header || '');
    return m && m[1].indexOf(origin) === 0 ? m[1] : null;
  }
  function fetchPage(url, pages) {
    var known = cachedPages[pages.length];
    if (!known || known.url !== url || !known.etag || !Array.isArray(known.rows)) known = null;
    var headers = authHeaders(token);
    if (known) headers['If-None-Match'] = known.etag;
    return f(url, { headers: headers }).then(function (r) {
      if (r.status === 304 && known) return known;
      if (!r.ok) {
        return r.json().catch(function () { return {}; }).then(function (body) {
          var e = new Error((body && body.message) || ('HTTP ' + r.status));
          e.status = r.status;
          e.headerGet = function (name) { return r.headers.get(name); };
          throw e;
        });
      }
      return r.json().then(function (list) {
        var rows = (Array.isArray(list) ? list : [])
          // The Issues list API returns pull requests too.
          .filter(function (row) { return !row.pull_request; })
          .map(mapRow);
        return { url: url, etag: r.headers.get('ETag') || '', rows: rows,
          next: nextLink(r.headers.get('Link')) };
      });
    }).then(function (page) {
      pages.push(page);
      if (page.next && pages.length < MAX_PAGES) return fetchPage(page.next, pages);
      return pages;
    });
  }
  var first = api + '/issues?labels=' + encodeURIComponent(label) + '&state=all&per_page=' + PER_PAGE;
  return fetchPage(first, []).then(function (pages) {
    var rows = [];
    pages.forEach(function (p) { rows = rows.concat(p.rows); });
    return { rows: rows, pages: pages };
  });
}

// The Issues LIST API returns both issues and PRs (PR rows carry a
// pull_request key, merged_at when merged); both are kept.
function listIssuesByCreator(api, token, creator, fetchImpl) {
  var PER_PAGE = 100, MAX_PAGES = 20;
  var base = api + '/issues?creator=' + encodeURIComponent(creator)
    + '&state=all&per_page=' + PER_PAGE;
  function mapRow(r) {
    return { number: r.number, title: r.title, state: r.state, html_url: r.html_url,
      draft: !!r.draft,
      // 'completed' | 'not_planned' | 'reopened' | null — tells a done issue
      // from a dropped one.
      state_reason: r.state_reason || null,
      pull_request: r.pull_request ? { merged_at: r.pull_request.merged_at || null } : null };
  }
  function fetchPage(page, acc) {
    return ghJson(base + '&page=' + page, token, null, fetchImpl).then(function (list) {
      var rows = list || [];
      acc = acc.concat(rows.map(mapRow));
      if (rows.length === PER_PAGE && page < MAX_PAGES) return fetchPage(page + 1, acc);
      return acc;
    });
  }
  return fetchPage(1, []);
}

// A 422 "already exists" is success.
function ensureLabel(api, token, name, fetchImpl) {
  return ghJson(api + '/labels', token, { method: 'POST', body: { name: name } }, fetchImpl)
    .then(function () { return null; })
    .catch(function (e) { if (e && e.status === 422) return null; throw e; });
}

function listIssueComments(api, token, number, fetchImpl) {
  var MAX_PAGES = 10;
  function fetchPage(page, acc) {
    var url = api + '/issues/' + number + '/comments?per_page=100&page=' + page;
    return ghJson(url, token, null, fetchImpl).then(function (rows) {
      var list = Array.isArray(rows) ? rows : [];
      list.forEach(function (c) {
        acc.push({ user: { login: (c.user && c.user.login) || '' }, body: c.body || '' });
      });
      return list.length < 100 || page >= MAX_PAGES ? acc : fetchPage(page + 1, acc);
    });
  }
  return fetchPage(1, []);
}

// Adding a label the issue already carries fires no `labeled` event, and a
// failed bot run can leave it in place, so a retry takes it off first or
// talk-operator.yml never hears of it.
function retriggerLabel(api, token, number, label, fetchImpl) {
  var issueUrl = api + '/issues/' + number;
  return ghJson(issueUrl, token, null, fetchImpl).then(function (issue) {
    var has = (issue.labels || []).some(function (l) { return (l && l.name) === label; });
    var cleared = has
      ? ghJson(issueUrl + '/labels/' + encodeURIComponent(label), token, { method: 'DELETE' }, fetchImpl)
      : Promise.resolve();
    return cleared.then(function () {
      return ghJson(issueUrl + '/labels', token, { method: 'POST', body: { labels: [label] } }, fetchImpl);
    });
  });
}

function passQa(api, token, number, fetchImpl) {
  return retriggerLabel(api, token, number, 'op:qa-passed', fetchImpl);
}

function takeToQa(api, token, number, fetchImpl) {
  return retriggerLabel(api, token, number, 'op:take', fetchImpl);
}

function backToQa(api, token, number, fetchImpl) {
  return retriggerLabel(api, token, number, 'op:back-to-qa', fetchImpl);
}

function addAssignees(api, token, issueNumber, logins, fetchImpl) {
  return ghJson(api + '/issues/' + issueNumber + '/assignees', token,
    { method: 'POST', body: { assignees: logins } }, fetchImpl);
}

function issueHasAssignee(issue, login) {
  return ((issue && issue.assignees) || []).some(function (a) { return a && a.login === login; });
}

// Read past the HTTP cache, for every caller: a cached answer keeps a deleted
// branch alive for a minute, long enough to push to it or to take a merged PR
// for a live one. Never asked in a loop, so the cost is nil.
function getBranchHeadSha(api, token, branch, fetchImpl) {
  return ghJson(api + '/git/ref/heads/' + branch.split('/').map(encodeURIComponent).join('/'), token, BYPASS_HTTP_CACHE, fetchImpl)
    .then(function (r) { return r.object.sha; });
}

// The newest commit of a branch and the file it wrote, null when it wrote none.
// One file is asked for because putFile writes one a commit, while a merge of main
// lists hundreds, a megabyte of them. Past the HTTP cache, like the branch's head above.
function getLastCommit(api, token, branch, fetchImpl) {
  return ghJson(api + '/commits/' + encodeURIComponent(branch) + '?per_page=1', token, BYPASS_HTTP_CACHE, fetchImpl)
    .then(function (r) {
      var file = r.files[0];
      return { sha: r.sha, path: file && file.status !== 'removed' ? file.filename : null };
    });
}

function createRef(api, token, branchName, sha, fetchImpl) {
  return ghJson(api + '/git/refs', token,
    { method: 'POST', body: { ref: 'refs/heads/' + branchName, sha: sha } }, fetchImpl);
}

// Every segment is encoded on its own, so a "?" or "#" stays part of a file
// name; a dot segment is refused, not encoded, because %2e%2e may still be
// resolved as "..". Either would let a path that carries outside input (the
// review language from the URL) leave /contents/ with the user's token.
function contentsUrl(api, path, ref) {
  var segments = String(path).split('/');
  segments.forEach(function (s) {
    if (s === '.' || s === '..') throw new Error('Refusing a "' + s + '" segment in a repository path: ' + path);
  });
  return api + '/contents/' + segments.map(encodeURIComponent).join('/')
    + (ref == null ? '' : '?ref=' + encodeURIComponent(ref));
}

function contentsJson(api, token, path, ref, opts, fetchImpl) {
  var url;
  try { url = contentsUrl(api, path, ref); } catch (e) { return Promise.reject(e); }
  return ghJson(url, token, opts, fetchImpl);
}

function getFileSha(api, token, path, ref, fetchImpl) {
  return contentsJson(api, token, path, ref, BYPASS_HTTP_CACHE, fetchImpl)
    .then(function (r) { return r.sha; })
    .catch(function (e) {
      if (e.status === 404) return null;
      throw e;
    });
}

function putFile(api, token, opts, fetchImpl) {
  var body = {
    message: opts.message,
    branch: opts.branch,
    content: utf8ToBase64(opts.content),
  };
  if (opts.sha) body.sha = opts.sha;
  // A write over a version of a file that has been taken away is not refused: the file is made anew,
  // and only the HTTP status says so.
  var isNew = false;
  function noteStatus(url, init) {
    return (fetchImpl || fetch)(url, init).then(function (r) { isNew = r.status === 201; return r; });
  }
  return contentsJson(api, token, opts.path, null,
    { method: 'PUT', body: body, keepalive: opts.keepalive }, noteStatus)
    .then(function (r) { return Object.assign({ isNew: isNew }, r); });
}

// null on 404: for the sync branch that means "no sync yet".
function getFileContent(api, token, path, ref, fetchImpl) {
  return contentsJson(api, token, path, ref, BYPASS_HTTP_CACHE, fetchImpl)
    .then(function (r) { return { content: base64ToUtf8(r.content), sha: r.sha }; })
    .catch(function (e) {
      if (e.status === 404) return null;
      throw e;
    });
}

// The newest commits of a branch that have changed a file, the newest first. None for a file that never
// was there, and for a branch that is gone.
function listFileCommits(api, token, path, branch, count, page, fetchImpl) {
  var url = api + '/commits?sha=' + encodeURIComponent(branch) + '&path=' + encodeURIComponent(path) + '&per_page=' + count;
  return ghJson(page ? url + '&page=' + page : url, token, BYPASS_HTTP_CACHE, fetchImpl).catch(function (e) {
    if (e.status === 404) return [];
    throw e;
  });
}

// What a file held after each of those: null after one that took it away.
function getFileVersions(api, token, path, branch, count, fetchImpl) {
  return listFileCommits(api, token, path, branch, count, null, fetchImpl).then(function (commits) {
    return Promise.all(commits.map(function (commit) { return getFileContent(api, token, path, commit.sha, fetchImpl); }));
  });
}

// All of them, each with the commit it was made on top of.
function getFileCommits(api, token, path, branch, fetchImpl) {
  function readFrom(page) {
    return listFileCommits(api, token, path, branch, 100, page, fetchImpl).then(function (commits) {
      var read = commits.map(function (c) {
        return { sha: c.sha, parent: c.parents.length ? c.parents[0].sha : null, message: c.commit.message };
      });
      return commits.length < 100 ? read : readFrom(page + 1).then(function (older) { return read.concat(older); });
    });
  }
  return readFrom(1);
}

function deleteFile(api, token, opts, fetchImpl) {
  return contentsJson(api, token, opts.path, null, {
    method: 'DELETE',
    body: { message: opts.message, branch: opts.branch, sha: opts.sha },
  }, fetchImpl);
}

function createPull(api, token, opts, fetchImpl) {
  var body = { head: opts.head, base: opts.base, title: opts.title, body: opts.body };
  if (opts.draft !== undefined) body.draft = opts.draft;
  return ghJson(api + '/pulls', token, {
    method: 'POST',
    body: body,
  }, fetchImpl).then(function (r) {
    return { number: r.number, html_url: r.html_url, node_id: r.node_id, draft: r.draft };
  });
}

function findOpenPrByHead(api, token, owner, branch, fetchImpl) {
  return ghJson(api + '/pulls?head=' + encodeURIComponent(owner + ':' + branch)
    + '&state=open', token, null, fetchImpl)
    .then(function (list) {
      if (!list || !list.length) return null;
      var r = list[0];
      return { number: r.number, html_url: r.html_url, node_id: r.node_id, draft: r.draft };
    });
}

// The sync branch name is deterministic, so one name carries each generation
// of the PR. Read past the HTTP cache: a list cached from before the merge
// would say "not merged". `merge_commit_sha` of a merged PR is the commit the
// base branch was moved to — merge, squash or rebase alike — so a file read at
// it is the file as it merged. A PR that never merged names a commit there too
// (GitHub's test merge, which is on no branch), so it is reported as null.
function listPrsByHead(api, token, owner, branch, fetchImpl) {
  return ghJson(api + '/pulls?head=' + encodeURIComponent(owner + ':' + branch)
    + '&state=all&sort=created&direction=desc', token, null, freshFetch(fetchImpl))
    .then(function (list) {
      return (list || []).map(function (r) {
        return { number: r.number, state: r.state, merged: !!r.merged_at,
          mergeCommitSha: (r.merged_at && r.merge_commit_sha) || null, html_url: r.html_url };
      });
    });
}

// GraphQL replies with HTTP 200 even when it carries errors.
function ghGraphql(token, query, variables, fetchImpl) {
  return ghJson('https://api.github.com/graphql', token, {
    method: 'POST',
    body: { query: query, variables: variables },
  }, fetchImpl).then(function (r) {
    if (r && r.errors && r.errors.length) {
      throw new Error(r.errors[0].message || 'GraphQL error');
    }
    return r;
  });
}

// Draft <-> ready transitions are GraphQL-only (REST has no endpoint).
function markPullReady(token, nodeId, fetchImpl) {
  return ghGraphql(token,
    'mutation($id:ID!){markPullRequestReadyForReview(input:{pullRequestId:$id}){pullRequest{isDraft}}}',
    { id: nodeId }, fetchImpl);
}

function updatePullBody(api, token, number, body, fetchImpl) {
  return ghJson(api + '/pulls/' + number, token, { method: 'PATCH', body: { body: body } }, fetchImpl);
}

// GitHub merges the PR itself once its required checks pass. Enabled with the
// signed-in user's token, not the workflow's: a merge made with GITHUB_TOKEN
// starts no push workflow, and the talk's EN source check is one.
function enablePullAutoMerge(token, nodeId, method, fetchImpl) {
  return ghGraphql(token,
    'mutation($id:ID!,$method:PullRequestMergeMethod){enablePullRequestAutoMerge('
      + 'input:{pullRequestId:$id,mergeMethod:$method}){pullRequest{autoMergeRequest{mergeMethod}}}}',
    { id: nodeId, method: method }, fetchImpl);
}

function convertPullToDraft(token, nodeId, fetchImpl) {
  return ghGraphql(token,
    'mutation($id:ID!){convertPullRequestToDraft(input:{pullRequestId:$id}){pullRequest{isDraft}}}',
    { id: nodeId }, fetchImpl);
}

// A 404 resolves as success so a teardown retry does not get wedged; closing
// an already-closed PR returns 200.
function closePull(api, token, prNumber, fetchImpl) {
  return ghJson(api + '/pulls/' + prNumber, token,
    { method: 'PATCH', body: { state: 'closed' } }, fetchImpl)
    .catch(function (e) {
      if (e && e.status === 404) return null;
      throw e;
    });
}

// The repo's delete-on-merge only fires on merge, so a plain close leaves the
// branch. 404/422 (already gone) resolve as success so teardown stays
// idempotent. Slashes in the branch are kept: they are the git ref path.
function deleteRef(api, token, branchName, fetchImpl) {
  return ghJson(api + '/git/refs/heads/' + branchName, token,
    { method: 'DELETE' }, fetchImpl)
    .catch(function (e) {
      if (e && (e.status === 404 || e.status === 422)) return null;
      throw e;
    });
}

// Files are PUT sequentially to keep commit order. A failure after the branch
// exists carries e.branch so the UI can link to the orphan branch.
// opts.onStep is called with 'branch' | 'commit' | 'pr' as each phase BEGINS —
// the busy button reads its label off it, so the name has to land before the
// wait it describes.
// A file content built from a read of the base (file.baseSha) would silently
// undo whatever landed on the base since; refused before any branch exists.
function _checkBaseShas(api, token, opts, fetchImpl) {
  var chain = Promise.resolve();
  opts.files.forEach(function (file) {
    if (!file.baseSha) return;
    chain = chain.then(function () {
      return getFileSha(api, token, file.path, opts.base, fetchImpl);
    }).then(function (sha) {
      if (sha === file.baseSha) return;
      var e = new Error(file.path + ' changed on ' + opts.base + ' since it was read');
      e.code = 'stale_base';
      throw e;
    });
  });
  return chain;
}

function submitFilesPr(api, token, opts, fetchImpl) {
  var branchCreated = false;
  var step = opts.onStep || function () {};
  // Inside the chain, not before it: a throwing callback would otherwise escape
  // synchronously and break the always-returns-a-promise contract.
  return Promise.resolve()
    .then(function () { return _checkBaseShas(api, token, opts, fetchImpl); })
    .then(function () {
      step('branch');
      return getBranchHeadSha(api, token, opts.base, fetchImpl);
    })
    .then(function (sha) { return createRef(api, token, opts.branch, sha, fetchImpl); })
    .then(function () {
      branchCreated = true;
      step('commit');
      var chain = Promise.resolve();
      opts.files.forEach(function (file) {
        chain = chain.then(function () {
          return getFileSha(api, token, file.path, opts.base, fetchImpl);
        }).then(function (sha) {
          return putFile(api, token, {
            path: file.path,
            branch: opts.branch,
            message: opts.commitMessage,
            content: file.content,
            sha: sha,
          }, fetchImpl);
        });
      });
      return chain;
    })
    .then(function () {
      step('pr');
      return createPull(api, token, {
        head: opts.branch, base: opts.base, title: opts.prTitle, body: opts.prBody,
      }, fetchImpl);
    })
    .then(function (pr) {
      var res = { number: pr.number, html_url: pr.html_url, branch: opts.branch };
      if (!opts.autoMerge) return res;
      // Refused (no merge rights, auto-merge off for the repo) the PR still
      // stands, so it resolves: the caller says the merge is someone's to do.
      return enablePullAutoMerge(token, pr.node_id, opts.autoMerge, fetchImpl)
        .then(function () { res.autoMerge = true; return res; },
          function (e) { res.autoMerge = false; res.autoMergeError = (e && e.message) || String(e); return res; });
    })
    .catch(function (e) {
      if (branchCreated) e.branch = opts.branch;
      throw e;
    });
}

// The Actions calls need the App's `actions` permission — a 403 here usually
// means the token predates that grant.

function dispatchWorkflow(api, token, workflowFile, ref, inputs, fetchImpl) {
  return ghJson(
    api + '/actions/workflows/' + encodeURIComponent(workflowFile) + '/dispatches',
    token, { method: 'POST', body: { ref: ref, inputs: inputs } }, fetchImpl
  );
}

function getWorkflowFile(api, token, workflowFile, ref, fetchImpl) {
  return ghJson(
    api + '/contents/.github/workflows/' + encodeURIComponent(workflowFile)
      + '?ref=' + encodeURIComponent(ref),
    token, null, fetchImpl
  ).then(function (r) { return base64ToUtf8(r.content || ''); });
}

function listWorkflowRuns(api, token, workflowFile, fetchImpl) {
  return ghJson(
    api + '/actions/workflows/' + encodeURIComponent(workflowFile)
      + '/runs?event=workflow_dispatch&per_page=20',
    token, null, fetchImpl
  ).then(function (r) { return (r && r.workflow_runs) || []; });
}

function getRunJobs(api, token, runId, fetchImpl) {
  return ghJson(api + '/actions/runs/' + runId + '/jobs', token, null, fetchImpl)
    .then(function (r) { return (r && r.jobs) || []; });
}

function listRunArtifacts(api, token, runId, fetchImpl) {
  return ghJson(api + '/actions/runs/' + runId + '/artifacts', token, null, fetchImpl)
    .then(function (r) { return (r && r.artifacts) || []; });
}

// Every successful burn since `sinceIso`, by every author and for every talk;
// the run name carries every field the list shows, so no per-run jobs or
// artifacts lookup is needed. A busy week can pass a hundred renders, so pages
// are followed while total_count says more exist. Ten pages is where the API
// itself stops — at most 1,000 results for a search filtered by `created` or
// `status`.
function listBurnRuns(api, token, workflowFile, sinceIso, fetchImpl) {
  var PER_PAGE = 100, MAX_PAGES = 10;
  var first = api + '/actions/workflows/' + encodeURIComponent(workflowFile)
    + '/runs?status=success&created=' + encodeURIComponent('>=' + sinceIso)
    + '&per_page=' + PER_PAGE;
  function fetchPage(page, acc) {
    var url = page === 1 ? first : first + '&page=' + page;
    return ghJson(url, token, null, fetchImpl).then(function (r) {
      var rows = (r && r.workflow_runs) || [];
      acc = acc.concat(rows);
      if (rows.length === PER_PAGE && Number(r.total_count) > acc.length
          && page < MAX_PAGES) {
        return fetchPage(page + 1, acc);
      }
      return acc;
    });
  }
  return fetchPage(1, []);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    authHeaders: authHeaders,
    ghJson: ghJson,
    exchangeCode: exchangeCode,
    revokeToken: revokeToken,
    revokeUrlFor: revokeUrlFor,
    getViewer: getViewer,
    listIssueComments: listIssueComments,
    passQa: passQa,
    takeToQa: takeToQa,
    backToQa: backToQa,
    getRepoPermissions: getRepoPermissions,
    withDeadline: withDeadline,
    freshFetch: freshFetch,
    GH_REQUEST_TIMEOUT_MS: GH_REQUEST_TIMEOUT_MS,
    isIntegrationAccessError: isIntegrationAccessError,
    utf8ToBase64: utf8ToBase64,
    base64ToUtf8: base64ToUtf8,
    makeBranchName: makeBranchName,
    makeSyncBranchName: makeSyncBranchName,
    createIssue: createIssue,
    getIssue: getIssue,
    updateIssue: updateIssue,
    setIssueState: setIssueState,
    listIssuesByLabel: listIssuesByLabel,
    listIssuesByLabelConditional: listIssuesByLabelConditional,
    listIssuesByCreator: listIssuesByCreator,
    ensureLabel: ensureLabel,
    addAssignees: addAssignees,
    issueHasAssignee: issueHasAssignee,
    getBranchHeadSha: getBranchHeadSha,
    getLastCommit: getLastCommit,
    createRef: createRef,
    getFileSha: getFileSha,
    getFileContent: getFileContent,
    getFileVersions: getFileVersions,
    getFileCommits: getFileCommits,
    deleteFile: deleteFile,
    putFile: putFile,
    createPull: createPull,
    findOpenPrByHead: findOpenPrByHead,
    listPrsByHead: listPrsByHead,
    markPullReady: markPullReady,
    enablePullAutoMerge: enablePullAutoMerge,
    updatePullBody: updatePullBody,
    convertPullToDraft: convertPullToDraft,
    closePull: closePull,
    deleteRef: deleteRef,
    submitFilesPr: submitFilesPr,
    dispatchWorkflow: dispatchWorkflow,
    listWorkflowRuns: listWorkflowRuns,
    getRunJobs: getRunJobs,
    getWorkflowFile: getWorkflowFile,
    listRunArtifacts: listRunArtifacts,
    listBurnRuns: listBurnRuns,
  };
}
