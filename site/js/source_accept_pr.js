// A talk's accept/revoke package as a pull request: one branch per package,
// named source-accept/{talk}--{login}--{time}, which is how a page that never
// sent it still finds the package and locks the talk while it is on its way.

var _sapNode = typeof module !== 'undefined' && module.exports;
var _sapGh = _sapNode ? require('./github_api') : {
  ghJson: ghJson, freshFetch: freshFetch, getFileContent: getFileContent, submitFilesPr: submitFilesPr,
  closePull: closePull, deleteRef: deleteRef, makeBranchName: makeBranchName,
};
var _sapYaml = _sapNode ? require('./source_accept_yaml') : { applySourceAcceptPackage: applySourceAcceptPackage };
var _sapState = _sapNode ? require('./source_accept_state')
  : { sourceTokens: sourceTokens, sourceFindingKey: sourceFindingKey };
var _sapJsyaml = _sapNode ? require('./vendor/js-yaml.min.js') : jsyaml;

function _branchPrefix(talkId) {
  return 'source-accept/' + talkId + '--';
}

function _metaPath(talkId) {
  return 'talks/' + talkId + '/meta.yaml';
}

function _pr(r) {
  return {
    number: r.number, html_url: r.html_url, branch: r.head.ref, state: r.state,
    merged: !!r.merged_at, mergeCommitSha: (r.merged_at && r.merge_commit_sha) || null,
  };
}

function _repoOf(api) {
  var m = /\/repos\/([^/]+)\/([^/]+)$/.exec(api);
  return m ? { owner: m[1], full: m[1] + '/' + m[2] } : { owner: '', full: '' };
}

// Only this repository's own branches: a fork can name a branch the same way.
function _ownPackage(r, prefix, repo) {
  return !!r && !!r.head && String(r.head.ref).indexOf(prefix) === 0
    && (r.head.repo && r.head.repo.full_name) === repo.full
    && (!r.base || !r.base.repo || r.base.repo.full_name === repo.full);
}

// An open package is found by its branch, which lives until the PR merges or
// is withdrawn, however many PRs were opened since. The recent list only has
// to tell what became of the newest package, and a merged one stops locking
// within minutes of its merge.
function findSourceAcceptPrs(api, token, talkId, fetchImpl) {
  var prefix = _branchPrefix(talkId);
  var repo = _repoOf(api);
  var fresh = _sapGh.freshFetch(fetchImpl);
  var branches = _sapGh.ghJson(api + '/git/matching-refs/heads/' + prefix.split('/').map(encodeURIComponent).join('/'),
    token, null, fresh).then(function (refs) {
    return Promise.all((refs || []).map(function (r) {
      var branch = String(r.ref).replace(/^refs\/heads\//, '');
      return _sapGh.ghJson(api + '/pulls?state=open&head=' + encodeURIComponent(repo.owner + ':' + branch), token, null, fresh);
    }));
  });
  var recent = _sapGh.ghJson(api + '/pulls?state=all&sort=created&direction=desc&per_page=50', token, null, fresh);
  return Promise.all([branches, recent]).then(function (got) {
    var mine = (got[1] || []).filter(function (r) { return _ownPackage(r, prefix, repo); }).map(_pr);
    var open = [].concat.apply([], got[0]).filter(function (r) { return _ownPackage(r, prefix, repo) && r.state === 'open'; })
      .map(_pr).concat(mine.filter(function (p) { return p.state === 'open'; }))
      .sort(function (a, b) { return b.number - a.number; });
    var openPr = open[0] || null;
    var last = mine[0] || null;
    if (openPr && (!last || openPr.number >= last.number)) last = openPr;
    return { openPr: openPr, lastPr: last };
  });
}

function metaShaAt(api, token, talkId, ref, fetchImpl) {
  return _sapGh.getFileContent(api, token, _metaPath(talkId), ref, fetchImpl)
    .then(function (file) { return file ? file.sha : null; });
}

function _accepted(text) {
  var doc;
  try { doc = _sapJsyaml.load(text || ''); } catch (e) { return []; }
  var list = doc && doc.source_check && doc.source_check.accept;
  return Array.isArray(list) ? list.filter(function (e) { return e && typeof e === 'object'; }) : [];
}

function _declKey(d) {
  return [d.kind, d.video || '', d.text].join('|');
}

// tools/source_check.py _Declaration.accepts: the declaration's words, in
// order, among the finding's.
function _accepts(decl, row) {
  if (decl.kind !== row.kind || (decl.video && decl.video !== row.video)) return false;
  var named = ' ' + _sapState.sourceTokens(decl.text).join(' ') + ' ';
  var found = ' ' + _sapState.sourceTokens(row.text).join(' ') + ' ';
  return named.trim() !== '' && found.indexOf(named) !== -1;
}

function _sides(api, token, talkId, pr, fetchImpl) {
  if (!pr.merged) return Promise.resolve([pr.branch, 'main']);
  return _sapGh.ghJson(api + '/commits/' + pr.mergeCommitSha, token, null, fetchImpl)
    .then(function (c) { return [pr.mergeCommitSha, c.parents[0].sha]; });
}

// Which findings a package carries, read from the PR itself: another device,
// or this one after its local record was lost, still marks them as on their way.
function inflightKeysFromPr(api, token, talkId, pr, view, fetchImpl) {
  return _sides(api, token, talkId, pr, fetchImpl)
    .then(function (refs) {
      return Promise.all(refs.map(function (ref) {
        return _sapGh.getFileContent(api, token, _metaPath(talkId), ref, fetchImpl)
          .then(function (file) { return file ? file.content : null; });
      }));
    })
    .then(function (texts) {
      if (texts[0] == null || texts[1] == null) return [];
      var after = _accepted(texts[0]), before = _accepted(texts[1]);
      var beforeKeys = before.map(_declKey), afterKeys = after.map(_declKey);
      var added = after.filter(function (d) { return beforeKeys.indexOf(_declKey(d)) === -1; });
      var removed = before.filter(function (d) { return afterKeys.indexOf(_declKey(d)) === -1; }).map(_declKey);
      var keys = [];
      (view.open || []).forEach(function (row) {
        if (added.some(function (d) { return _accepts(d, row); })) keys.push(_sapState.sourceFindingKey(row));
      });
      (view.declared || []).forEach(function (row) {
        var decls = row.acceptedDeclarations || [];
        if (decls.some(function (d) { return removed.indexOf(_declKey(d)) !== -1; })) keys.push(_sapState.sourceFindingKey(row));
      });
      return keys;
    })
    .catch(function () { return []; });
}

function _sapRefused(code, message) {
  var e = new Error(message);
  e.code = code;
  return e;
}

function _withoutSourceCheck(doc) {
  var out = Object.assign({}, doc || {});
  delete out.source_check;
  return out;
}

function _title(pkg, talkId) {
  var parts = [];
  if (pkg.accept.length) parts.push('accept ' + pkg.accept.length);
  if (pkg.revoke.length) parts.push('revoke ' + pkg.revoke.length);
  return 'Source check: ' + parts.join(', ') + ' in ' + talkId;
}

function _body(talkId, user, summary) {
  function lines(action) {
    return summary.filter(function (s) { return s.action === action; }).map(function (s) {
      return '- line ' + (s.line == null ? '?' : s.line) + ' · ' + s.kind + ' · ' + JSON.stringify(s.text)
        + (s.comment ? ' — ' + s.comment : '');
    });
  }
  var accepted = lines('accept'), revoked = lines('revoke');
  return 'EN source check findings of `' + talkId + '`, sent from the findings pane by @' + user.login + '.\n'
    + (accepted.length ? '\nAccepted:\n' + accepted.join('\n') + '\n' : '')
    + (revoked.length ? '\nRevoked:\n' + revoked.join('\n') + '\n' : '');
}

// The rewrite is checked against the file it came from before anything is
// pushed: outside source_check the parsed document must not change at all.
function sendSourceAcceptPackage(api, token, opts, fetchImpl) {
  var path = _metaPath(opts.talkId);
  var base = opts.base || 'main';
  return _sapGh.getFileContent(api, token, path, base, fetchImpl).then(function (file) {
    if (!file) throw _sapRefused('source_accept_yaml', path + ' not found on ' + base);
    var next = _sapYaml.applySourceAcceptPackage(file.content, opts.pkg);
    if (next === file.content) throw _sapRefused('source_accept_noop', 'the package changes nothing in ' + path);
    var before, after;
    try { before = _sapJsyaml.load(file.content); after = _sapJsyaml.load(next); } catch (e) {
      throw _sapRefused('source_accept_yaml', path + ' does not parse after the edit');
    }
    if (JSON.stringify(_withoutSourceCheck(before)) !== JSON.stringify(_withoutSourceCheck(after))) {
      throw _sapRefused('source_accept_yaml', 'the edit changed more of ' + path + ' than source_check');
    }
    var title = _title(opts.pkg, opts.talkId);
    return _sapGh.submitFilesPr(api, token, {
      branch: _sapGh.makeBranchName(_branchPrefix(opts.talkId).slice(0, -2), opts.user.login),
      base: base,
      files: [{ path: path, content: next, baseSha: file.sha }],
      commitMessage: title,
      prTitle: title,
      prBody: _body(opts.talkId, opts.user, opts.summary || []),
      autoMerge: 'SQUASH',
      onStep: opts.onStep,
    }, fetchImpl);
  });
}

function cancelSourceAcceptPackage(api, token, pr, fetchImpl) {
  return _sapGh.closePull(api, token, pr.number, fetchImpl)
    .then(function () { return _sapGh.deleteRef(api, token, pr.branch, fetchImpl); })
    .then(function () { return undefined; });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    findSourceAcceptPrs: findSourceAcceptPrs,
    metaShaAt: metaShaAt,
    inflightKeysFromPr: inflightKeysFromPr,
    sendSourceAcceptPackage: sendSourceAcceptPackage,
    cancelSourceAcceptPackage: cancelSourceAcceptPackage,
  };
}
