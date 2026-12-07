// The GitHub side of accepting source check findings
// (site/js/source_accept_pr.js): finding a talk's package PR, sending one,
// reading back which findings it carries, and withdrawing it.
const { describe, it } = require('node:test');
const assert = require('node:assert');

const {
  findSourceAcceptPrs,
  metaShaAt,
  inflightKeysFromPr,
  sendSourceAcceptPackage,
  cancelSourceAcceptPackage,
} = require('../site/js/source_accept_pr');
const { sourceFindingKey } = require('../site/js/source_accept_state');

const API = 'https://api.github.com/repos/sy-tools/sy-subtitles';
const TALK = '1986-07-12_Talk';
const META_PATH = '/contents/talks/' + TALK + '/meta.yaml';
const META = 'title: A talk\nvideos:\n- slug: Talk\n';
const USER = { login: 'tester', id: 42 };

function b64(text) { return Buffer.from(text, 'utf8').toString('base64'); }

function routerFetch(routes, calls) {
  return async (url, init) => {
    init = init || {};
    const method = init.method || 'GET';
    calls.push({ method, url, cache: init.cache, body: init.body ? JSON.parse(init.body) : null });
    for (const r of routes) {
      if (method === r.method && url.includes(r.match)) {
        return new Response(JSON.stringify(r.payload), { status: r.status || 200, headers: { 'Content-Type': 'application/json' } });
      }
    }
    throw new Error('unrouted: ' + method + ' ' + url);
  };
}

const REPO_NAME = 'sy-tools/sy-subtitles';

function pull(number, ref, over) {
  return Object.assign({ number, html_url: 'https://github.com/x/pull/' + number, state: 'open', merged_at: null,
    merge_commit_sha: null, head: { ref, repo: { full_name: REPO_NAME } }, base: { repo: { full_name: REPO_NAME } } }, over || {});
}

const NO_BRANCHES = { method: 'GET', match: '/git/matching-refs/heads/source-accept/', payload: [] };

function row(over) {
  return Object.assign({ kind: 'not_in_video', video: 'Talk', line: 6, lineEnd: null, text: 'Public Program, day 2, Munich',
    accepted: null, acceptedBy: null, acceptedDeclarations: [] }, over || {});
}

describe('findSourceAcceptPrs', () => {
  it('finds_only_this_talks_branches', async () => {
    const calls = [];
    const f = routerFetch([NO_BRANCHES, { method: 'GET', match: '/pulls?', payload: [
      pull(9, 'source-accept/' + TALK + 'x--tester--1'),
      pull(8, 'add-talk/' + TALK + '--tester--1'),
      pull(7, 'source-accept/' + TALK + '--tester--120000', { state: 'closed', merged_at: 't', merge_commit_sha: 'c7' }),
    ] }], calls);
    const found = await findSourceAcceptPrs(API, 'tok', TALK, f);
    assert.deepStrictEqual(found, { openPr: null, lastPr: {
      number: 7, html_url: 'https://github.com/x/pull/7', branch: 'source-accept/' + TALK + '--tester--120000',
      state: 'closed', merged: true, mergeCommitSha: 'c7' } });
    const list = calls.find((c) => c.url.includes('/pulls?'));
    assert.strictEqual(list.cache, 'no-store');
    assert.match(list.url, /state=all/);
  });

  it('an_open_package_older_than_the_window_still_locks', async () => {
    const calls = [];
    const branch = 'source-accept/' + TALK + '--a--1';
    const f = routerFetch([
      { method: 'GET', match: '/git/matching-refs/heads/source-accept/' + TALK + '--', payload: [{ ref: 'refs/heads/' + branch }] },
      { method: 'GET', match: '/pulls?state=open&head=' + encodeURIComponent('sy-tools:' + branch), payload: [pull(3, branch)] },
      { method: 'GET', match: '/pulls?', payload: [] },
    ], calls);
    const found = await findSourceAcceptPrs(API, 'tok', TALK, f);
    assert.strictEqual(found.openPr.number, 3);
    assert.strictEqual(found.lastPr.number, 3);
    assert.ok(calls.every((c) => c.cache === 'no-store'));
  });

  it('a_branch_without_an_open_pr_locks_nothing', async () => {
    const branch = 'source-accept/' + TALK + '--a--1';
    const f = routerFetch([
      { method: 'GET', match: '/git/matching-refs/', payload: [{ ref: 'refs/heads/' + branch }] },
      { method: 'GET', match: '/pulls?state=open&head=', payload: [] },
      { method: 'GET', match: '/pulls?', payload: [] },
    ], []);
    assert.deepStrictEqual(await findSourceAcceptPrs(API, 'tok', TALK, f), { openPr: null, lastPr: null });
  });

  it('a_fork_with_a_matching_branch_name_locks_nothing', async () => {
    const f = routerFetch([NO_BRANCHES, { method: 'GET', match: '/pulls?', payload: [
      pull(9, 'source-accept/' + TALK + '--a--2', { head: { ref: 'source-accept/' + TALK + '--a--2', repo: { full_name: 'someone/fork' } } }),
    ] }], []);
    assert.deepStrictEqual(await findSourceAcceptPrs(API, 'tok', TALK, f), { openPr: null, lastPr: null });
  });

  it('open_pr_wins_over_older_merged', async () => {
    const f = routerFetch([NO_BRANCHES, { method: 'GET', match: '/pulls?', payload: [
      pull(9, 'source-accept/' + TALK + '--a--2'),
      pull(7, 'source-accept/' + TALK + '--a--1', { state: 'closed', merged_at: 't', merge_commit_sha: 'c7' }),
    ] }], []);
    const found = await findSourceAcceptPrs(API, 'tok', TALK, f);
    assert.strictEqual(found.openPr.number, 9);
    assert.strictEqual(found.lastPr.number, 9);
  });
});

describe('metaShaAt', () => {
  it('merged_meta_sha_reads_at_commit', async () => {
    const calls = [];
    const f = routerFetch([{ method: 'GET', match: META_PATH + '?ref=c7', payload: { content: b64(META), sha: 'm7' } }], calls);
    assert.strictEqual(await metaShaAt(API, 'tok', TALK, 'c7', f), 'm7');
    assert.strictEqual(calls[0].cache, 'no-store');
  });

  it('a_missing_meta_is_null', async () => {
    const f = routerFetch([{ method: 'GET', match: META_PATH, status: 404, payload: {} }], []);
    assert.strictEqual(await metaShaAt(API, 'tok', TALK, 'main', f), null);
  });
});

describe('inflightKeysFromPr', () => {
  const hand = '  - kind: not_in_video\n    text: "end of side one"\n    reason: "tape"\n';
  const added = '  - kind: "not_in_video"\n    text: "day 2, Munich"\n    reason: "heading"\n';
  const mainMeta = META + 'source_check:\n  accept:\n' + hand;
  const branchMeta = META + 'source_check:\n  accept:\n' + added;

  it('inflight_findings_from_pr_meta', async () => {
    const open = row();
    const other = row({ line: 9, text: 'Something else entirely here' });
    const revoked = row({ line: 2, text: 'end of side one of tape', accepted: 'tape',
      acceptedDeclarations: [{ kind: 'not_in_video', video: null, text: 'end of side one' }] });
    const f = routerFetch([
      { method: 'GET', match: META_PATH + '?ref=source-accept', payload: { content: b64(branchMeta), sha: 'b' } },
      { method: 'GET', match: META_PATH + '?ref=main', payload: { content: b64(mainMeta), sha: 'm' } },
    ], []);
    const pr = { number: 9, branch: 'source-accept/' + TALK + '--a--2', state: 'open', merged: false };
    const keys = await inflightKeysFromPr(API, 'tok', TALK, pr, { open: [open, other], declared: [revoked] }, f);
    assert.deepStrictEqual(keys.sort(), [sourceFindingKey(open), sourceFindingKey(revoked)].sort());
  });

  it('a_merged_pr_is_read_against_its_parent', async () => {
    const calls = [];
    const f = routerFetch([
      { method: 'GET', match: '/commits/c7', payload: { parents: [{ sha: 'p7' }] } },
      { method: 'GET', match: META_PATH + '?ref=c7', payload: { content: b64(branchMeta), sha: 'b' } },
      { method: 'GET', match: META_PATH + '?ref=p7', payload: { content: b64(mainMeta), sha: 'm' } },
    ], calls);
    const pr = { number: 7, branch: 'gone', state: 'closed', merged: true, mergeCommitSha: 'c7' };
    const keys = await inflightKeysFromPr(API, 'tok', TALK, pr, { open: [row()], declared: [] }, f);
    assert.deepStrictEqual(keys, [sourceFindingKey(row())]);
  });

  it('an_unreadable_meta_names_no_findings', async () => {
    const f = routerFetch([{ method: 'GET', match: META_PATH, status: 404, payload: {} }], []);
    const pr = { number: 9, branch: 'b', state: 'open', merged: false };
    assert.deepStrictEqual(await inflightKeysFromPr(API, 'tok', TALK, pr, { open: [row()], declared: [] }, f), []);
  });
});

describe('sendSourceAcceptPackage', () => {
  const PKG = { accept: [{ kind: 'not_in_video', text: 'Public Program, day 2', reason: 'heading', by: 'tester', by_id: 42 }], revoke: [] };
  const SUMMARY = [{ action: 'accept', kind: 'not_in_video', line: 6, text: 'Public Program, day 2', comment: 'heading' }];

  function routes(over) {
    return Object.values(Object.assign({
      meta: { method: 'GET', match: META_PATH + '?ref=main', payload: { content: b64(META), sha: 'm1' } },
      ref: { method: 'GET', match: '/git/ref/heads/main', payload: { object: { sha: 'base1' } } },
      newRef: { method: 'POST', match: '/git/refs', status: 201, payload: {} },
      put: { method: 'PUT', match: META_PATH, status: 201, payload: { content: {} } },
      pull: { method: 'POST', match: '/pulls', status: 201, payload: { number: 11, html_url: 'https://github.com/x/pull/11', node_id: 'PR_11' } },
      gql: { method: 'POST', match: '/graphql', payload: { data: {} } },
    }, over || {}));
  }

  it('send_reads_main_then_opens_auto_merge_pr', async () => {
    const calls = [];
    const res = await sendSourceAcceptPackage(API, 'tok', { talkId: TALK, base: 'main', pkg: PKG, user: USER, summary: SUMMARY },
      routerFetch(routes(), calls));
    assert.deepStrictEqual([res.number, res.autoMerge], [11, true]);
    assert.match(res.branch, new RegExp('^source-accept/' + TALK + '--tester--\\d{6}$'));
    const put = calls.find((c) => c.method === 'PUT');
    const written = Buffer.from(put.body.content, 'base64').toString('utf8');
    assert.ok(written.startsWith(META + 'source_check:\n  accept:\n  - kind: "not_in_video"\n'));
    const pr = calls.find((c) => c.method === 'POST' && c.url.endsWith('/pulls'));
    assert.strictEqual(pr.body.title, 'Source check: accept 1 in ' + TALK);
    assert.match(pr.body.body, /@tester/);
    assert.match(pr.body.body, /line 6 · not_in_video · "Public Program, day 2" — heading/);
    assert.deepStrictEqual(calls.at(-1).body.variables, { id: 'PR_11', method: 'SQUASH' });
  });

  it('send_names_both_counts_in_the_title', async () => {
    const calls = [];
    const pkg = { accept: PKG.accept, revoke: [{ kind: 'not_in_video', video: null, text: 'x y z' }] };
    await sendSourceAcceptPackage(API, 'tok', { talkId: TALK, base: 'main', pkg, user: USER, summary: SUMMARY }, routerFetch(routes(), calls));
    assert.strictEqual(calls.find((c) => c.url.endsWith('/pulls')).body.title, 'Source check: accept 1, revoke 1 in ' + TALK);
  });

  it('send_refuses_when_yaml_cannot_be_edited', async () => {
    const calls = [];
    const broken = META + 'source_check: []\n';
    await assert.rejects(sendSourceAcceptPackage(API, 'tok', { talkId: TALK, base: 'main', pkg: PKG, user: USER, summary: SUMMARY },
      routerFetch(routes({ meta: { method: 'GET', match: META_PATH, payload: { content: b64(broken), sha: 'm1' } } }), calls)),
    (e) => e.code === 'source_accept_yaml');
    assert.ok(!calls.some((c) => c.method === 'POST'));
  });

  it('send_refuses_a_package_that_changes_nothing', async () => {
    const calls = [];
    const pkg = { accept: [], revoke: [{ kind: 'not_in_video', video: null, text: 'not there at all' }] };
    await assert.rejects(sendSourceAcceptPackage(API, 'tok', { talkId: TALK, base: 'main', pkg, user: USER, summary: [] }, routerFetch(routes(), calls)),
      (e) => e.code === 'source_accept_noop');
    assert.ok(!calls.some((c) => c.method === 'POST'));
  });
});

describe('cancelSourceAcceptPackage', () => {
  it('cancel_closes_then_deletes_branch', async () => {
    const calls = [];
    const f = routerFetch([
      { method: 'PATCH', match: '/pulls/9', payload: {} },
      { method: 'DELETE', match: '/git/refs/heads/source-accept/', payload: {} },
    ], calls);
    await cancelSourceAcceptPackage(API, 'tok', { number: 9, branch: 'source-accept/' + TALK + '--a--2' }, f);
    assert.deepStrictEqual(calls.map((c) => c.method + ' ' + c.url.replace(API, '')),
      ['PATCH /pulls/9', 'DELETE /git/refs/heads/source-accept/' + TALK + '--a--2']);
  });
});
