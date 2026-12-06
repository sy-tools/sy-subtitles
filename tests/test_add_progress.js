const { describe, it } = require('node:test');
const assert = require('node:assert');
const yaml = require('../site/js/vendor/js-yaml.min.js');
const {
  parseProgressHash, progressHash, fetchProgressSnapshot, talkInputsFromTree,
} = require('../site/js/add_progress');
const { expectedInputs } = require('../site/js/source_check_view');

const API = 'https://api.github.com/repos/sy-tools/sy-subtitles';
const TALK = '2003-12-25_Christmas-Puja';

// An unrouted call throws: a request the test did not expect is a failure, not a 404.
function routerFetch(routes, calls) {
  return async (url, init) => {
    init = init || {};
    const method = init.method || 'GET';
    calls.push({ method, url: url.replace(API, ''), cache: init.cache });
    for (const r of routes) {
      if (method === (r.method || 'GET') && url.includes(r.match)) {
        return new Response(JSON.stringify(r.payload), {
          status: r.status || 200, headers: { 'Content-Type': 'application/json' },
        });
      }
    }
    throw new Error('unrouted: ' + method + ' ' + url);
  };
}

const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const META = "title: 'Christmas Puja'\ndate: '2003-12-25'\nlanguage: en\nvideos:\n- slug: Talk\n  title: 'Talk'\n";

function pull(over) {
  return Object.assign({
    number: 2107, html_url: 'https://github.com/sy-tools/sy-subtitles/pull/2107',
    state: 'open', merged: false, merged_at: null, merge_commit_sha: null,
    auto_merge: { merge_method: 'squash' }, mergeable_state: 'blocked',
    head: { ref: 'add-talk/' + TALK + '--tester--120000', sha: 'head2' },
    created_at: '2026-12-06T10:00:00Z',
  }, over);
}
const run = (over) => Object.assign({
  id: 1, html_url: 'https://github.com/x/actions/runs/1', status: 'in_progress', conclusion: null,
  created_at: '2026-12-06T10:00:05Z', updated_at: '2026-12-06T10:00:30Z', head_sha: 'raw1',
}, over);

describe('parseProgressHash / progressHash', () => {
  it('reads the talk and the PR from the address', () => {
    assert.deepStrictEqual(parseProgressHash('#/add/progress/' + TALK + '/2107'), { talkId: TALK, pr: 2107 });
    assert.deepStrictEqual(parseProgressHash('/add/progress/' + TALK + '/2107'), { talkId: TALK, pr: 2107 });
  });
  it('refuses anything else', () => {
    for (const h of ['/add/progress/x/1', '/add/progress/2003-12-25_A/abc', '/add?data={}', '/add/progress/' + TALK, '']) {
      assert.strictEqual(parseProgressHash(h), null, h);
    }
  });
  it('round-trips', () => {
    assert.deepStrictEqual(parseProgressHash(progressHash(TALK, 9)), { talkId: TALK, pr: 9 });
  });
});

describe('talkInputsFromTree', () => {
  it('gives the inputs the source check records, final/en.srt over source', () => {
    const entries = [
      { path: 'meta.yaml', sha: 'm1', type: 'blob' },
      { path: 'transcript_en.txt', sha: 't1', type: 'blob' },
      { path: 'Talk', sha: 'd1', type: 'tree' },
      { path: 'Talk/source/en.srt', sha: 's1', type: 'blob' },
      { path: 'Talk/final/en.srt', sha: 'f1', type: 'blob' },
      { path: 'Talk/source/whisper.json', sha: 'w1', type: 'blob' },
    ];
    const talk = talkInputsFromTree(TALK, entries, yaml.load(META));
    const base = 'talks/' + TALK + '/';
    assert.deepStrictEqual(expectedInputs(talk), {
      [base + 'meta.yaml']: 'm1',
      [base + 'transcript_en.txt']: 't1',
      [base + 'Talk/final/en.srt']: 'f1',
      [base + 'Talk/source/whisper.json']: 'w1',
    });
    assert.strictEqual(talk.title, 'Christmas Puja');
  });
});

describe('fetchProgressSnapshot', () => {
  const deps = (f) => ({ fetchImpl: f, parseYaml: yaml.load });

  it('asks only what can exist yet: an open PR whose setup is running', async () => {
    const calls = [];
    const f = routerFetch([
      { match: '/pulls/2107/commits', payload: [{ sha: 'raw1' }] },
      { match: '/pulls/2107', payload: pull() },
      { match: '/actions/workflows/new-talk.yml/runs', payload: { workflow_runs: [run({ id: 7, head_sha: 'raw1' })] } },
    ], calls);
    const snap = await fetchProgressSnapshot(API, 'gho_x', TALK, 2107, deps(f));
    assert.deepStrictEqual(calls.map((c) => c.url.split('?')[0]), [
      '/pulls/2107', '/pulls/2107/commits', '/actions/workflows/new-talk.yml/runs',
    ]);
    assert.ok(calls[2].url.includes('branch=' + encodeURIComponent('add-talk/' + TALK + '--tester--120000')));
    assert.ok(calls.every((c) => c.cache === 'no-store'), 'a cached run list would freeze the view');
    assert.strictEqual(snap.setupRun.id, 7);
    assert.deepStrictEqual(snap.commits, ['raw1']);
    for (const k of ['ciRun', 'checkRun', 'checkJobs', 'record', 'talk', 'setupFailedStep']) {
      assert.strictEqual(snap[k], null, k);
    }
    assert.strictEqual(snap.pull.head_ref, 'add-talk/' + TALK + '--tester--120000');
  });

  it('names the step a failed setup stopped on', async () => {
    const f = routerFetch([
      { match: '/pulls/2107/commits', payload: [{ sha: 'raw1' }] },
      { match: '/pulls/2107', payload: pull() },
      { match: '/actions/workflows/new-talk.yml/runs', payload: { workflow_runs: [
        run({ id: 7, head_sha: 'raw1', status: 'completed', conclusion: 'failure' })] } },
      { match: '/actions/runs/7/jobs', payload: { jobs: [{ name: 'setup', steps: [
        { name: 'Install dependencies', conclusion: 'success' },
        { name: 'Detect new talks', conclusion: 'failure' },
        { name: 'Commit', conclusion: 'skipped' }] }] } },
    ], []);
    const snap = await fetchProgressSnapshot(API, 'gho_x', TALK, 2107, deps(f));
    assert.strictEqual(snap.setupFailedStep, 'Detect new talks');
  });

  it('reads the CI run on the setup commit, never on the raw one', async () => {
    const calls = [];
    const f = routerFetch([
      { match: '/pulls/2107/commits', payload: [{ sha: 'raw1' }, { sha: 'head2' }] },
      { match: '/pulls/2107', payload: pull() },
      { match: '/actions/workflows/new-talk.yml/runs', payload: { workflow_runs: [
        run({ id: 7, head_sha: 'raw1', status: 'completed', conclusion: 'success' })] } },
      { match: '/actions/workflows/ci.yml/runs', payload: { workflow_runs: [run({ id: 8, head_sha: 'head2' })] } },
    ], calls);
    const snap = await fetchProgressSnapshot(API, 'gho_x', TALK, 2107, deps(f));
    const ci = calls.find((c) => c.url.startsWith('/actions/workflows/ci.yml/runs'));
    assert.ok(ci.url.includes('head_sha=head2') && ci.url.includes('event=workflow_dispatch'), ci.url);
    assert.strictEqual(snap.ciRun.id, 8);
  });

  it('after the merge, reads the EN check, its record and the talk on main', async () => {
    const f = routerFetch([
      { match: '/pulls/2107/commits', payload: [{ sha: 'raw1' }, { sha: 'head2' }] },
      { match: '/pulls/2107', payload: pull({ state: 'closed', merged: true, merged_at: '2026-12-06T10:08:00Z', merge_commit_sha: 'merge3' }) },
      { match: '/actions/workflows/new-talk.yml/runs', payload: { workflow_runs: [
        run({ id: 7, head_sha: 'raw1', status: 'completed', conclusion: 'success' })] } },
      { match: '/actions/workflows/ci.yml/runs', payload: { workflow_runs: [
        run({ id: 8, head_sha: 'head2', status: 'completed', conclusion: 'success' })] } },
      { match: '/actions/workflows/source-check.yml/runs', payload: { workflow_runs: [run({ id: 9, head_sha: 'merge3' })] } },
      { match: '/actions/runs/9/jobs', payload: { jobs: [{ name: 'discover', status: 'completed', conclusion: 'success', started_at: 'x' }] } },
      { match: '/contents/source-check/' + TALK + '.json', payload: { content: b64(JSON.stringify({ verdict: 'clean', inputs: {} })) } },
      { match: '/git/trees/main:talks/' + TALK, payload: { tree: [{ path: 'meta.yaml', sha: 'm1', type: 'blob' }] } },
      { match: '/contents/talks/' + TALK + '/meta.yaml', payload: { content: b64(META) } },
    ], []);
    const snap = await fetchProgressSnapshot(API, 'gho_x', TALK, 2107, deps(f));
    assert.strictEqual(snap.checkRun.id, 9);
    assert.strictEqual(snap.checkJobs[0].name, 'discover');
    assert.strictEqual(snap.record.verdict, 'clean');
    assert.strictEqual(snap.talk.videos[0].slug, 'Talk');
    assert.strictEqual(snap.talk._metaBlobSha, 'm1');
  });

  it('a record not published yet is null, not an error', async () => {
    const f = routerFetch([
      { match: '/pulls/2107/commits', payload: [{ sha: 'raw1' }, { sha: 'head2' }] },
      { match: '/pulls/2107', payload: pull({ merged: true, merged_at: '2026-12-06T10:08:00Z', merge_commit_sha: 'merge3' }) },
      { match: '/actions/workflows/new-talk.yml/runs', payload: { workflow_runs: [] } },
      { match: '/actions/workflows/ci.yml/runs', payload: { workflow_runs: [] } },
      { match: '/actions/workflows/source-check.yml/runs', payload: { workflow_runs: [] } },
      { match: '/contents/source-check/', status: 404, payload: { message: 'Not Found' } },
      { match: '/git/trees/', payload: { tree: [] } },
      { match: '/contents/talks/', payload: { content: b64(META) } },
    ], []);
    const snap = await fetchProgressSnapshot(API, 'gho_x', TALK, 2107, deps(f));
    assert.strictEqual(snap.record, null);
    assert.strictEqual(snap.checkRun, null);
  });

  it('a failed request rejects with .status', async () => {
    const f = routerFetch([{ match: '/pulls/2107', status: 500, payload: { message: 'boom' } }], []);
    await assert.rejects(fetchProgressSnapshot(API, 'gho_x', TALK, 2107, deps(f)), (e) => e.status === 500);
  });
});
