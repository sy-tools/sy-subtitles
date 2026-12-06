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

// ── deriveStages ───────────────────────────────────────────────────────────
const { deriveStages } = require('../site/js/add_progress');

const NOW = Date.parse('2026-12-06T10:30:00Z');
const t = (iso) => '2026-12-06T' + iso + 'Z';
const done = (over) => run(Object.assign({ status: 'completed', conclusion: 'success' }, over));
const META_TALK = {
  id: TALK, title: 'Christmas Puja', language: 'en',
  videos: [{ slug: 'A' }, { slug: 'B' }],
  _metaBlobSha: 'm1', _transcriptSha: { en: 't1' }, _srtSha: {}, _srcSrtSha: { 'A/en': 'a1', 'B/en': 'b1' }, _whisperSha: {},
};
const inputsOf = (talk) => expectedInputs(talk);

function snap(over) {
  return Object.assign({
    talkId: TALK, pr: 2107, pull: Object.assign(pull(), { head_ref: 'add-talk/' + TALK + '--tester--120000', head_sha: 'head2' }),
    commits: ['raw1'], setupRun: null, setupFailedStep: null, ciRun: null,
    checkRun: null, checkJobs: null, record: null, talk: null, fetchedAt: NOW,
  }, over);
}
const states = (m) => m.stages.map((s) => s.state);
const SET_UP = { commits: ['raw1', 'head2'], setupRun: done({ head_sha: 'raw1', updated_at: t('10:01:00') }) };
const merged = (over) => snap(Object.assign({}, SET_UP, {
  pull: Object.assign(pull({ state: 'closed', merged: true, merged_at: t('10:08:00'), merge_commit_sha: 'merge3' }),
    { head_ref: 'add-talk/' + TALK + '--tester--120000', head_sha: 'head2', merged: true, merged_at: t('10:08:00'), merge_commit_sha: 'merge3' }),
  ciRun: done({ id: 8, head_sha: 'head2' }),
}, over));
const whisperJobs = (aDone, bDone) => [
  { name: 'discover', status: 'completed', conclusion: 'success', started_at: t('10:08:10') },
  { name: 'whisper (' + TALK + ') / whisper (' + TALK + ', A)', status: aDone ? 'completed' : 'in_progress', conclusion: aDone ? 'success' : null, started_at: t('10:09:00') },
  { name: 'whisper (' + TALK + ') / whisper (' + TALK + ', B)', status: bDone ? 'completed' : 'in_progress', conclusion: bDone ? 'success' : null, started_at: t('10:09:00') },
];

describe('deriveStages', () => {
  const derive = (s, o) => deriveStages(s, Object.assign({ now: NOW }, o));

  it('stage 1 running while creating', () => {
    const m = derive(null, { creating: 'commit' });
    assert.deepStrictEqual(states(m), ['running', 'waiting', 'waiting', 'waiting']);
    assert.strictEqual(m.current, 0);
    assert.strictEqual(m.stages[0].textKey, 'add_progress.pr.commit');
    assert.strictEqual(m.terminal, false);
  });

  it('setup queued is waiting', () => {
    const m = derive(snap({ setupRun: run({ status: 'queued' }) }));
    assert.deepStrictEqual(states(m), ['done', 'waiting', 'waiting', 'waiting']);
    assert.strictEqual(m.current, 1);
    assert.strictEqual(m.overall, 'running');
  });

  it('setup running', () => {
    const m = derive(snap({ setupRun: run({ status: 'in_progress' }) }));
    assert.deepStrictEqual(states(m), ['done', 'running', 'waiting', 'waiting']);
    assert.strictEqual(m.stages[1].startedAt, Date.parse(run().created_at));
  });

  it('setup done after the setup commit', () => {
    const m = derive(snap(SET_UP));
    assert.deepStrictEqual(states(m), ['done', 'done', 'running', 'waiting']);
    assert.deepStrictEqual(m.stages[1].links.map((l) => l.kind), ['setup_commit']);
    assert.strictEqual(m.current, 2);
  });

  it('setup failed names its step', () => {
    const m = derive(snap({ setupRun: done({ conclusion: 'failure' }), setupFailedStep: 'Detect new talks' }));
    assert.strictEqual(m.stages[1].state, 'failed');
    assert.strictEqual(m.stages[1].params.step, 'Detect new talks');
    assert.deepStrictEqual(m.stages[1].links.map((l) => l.kind), ['run']);
    assert.strictEqual(m.overall, 'failed');
  });

  it('a successful setup that committed nothing is not an add-talk PR', () => {
    const m = derive(snap({ setupRun: done({}) }));
    assert.strictEqual(m.stages[1].state, 'failed');
    assert.strictEqual(m.stages[1].textKey, 'add_progress.setup.not_add_talk');
    assert.strictEqual(m.terminal, true);
  });

  it('ignores a red CI run on the raw commit', () => {
    const m = derive(snap(Object.assign({}, SET_UP, { ciRun: done({ conclusion: 'failure', head_sha: 'raw1' }) })));
    assert.strictEqual(m.stages[2].state, 'running');
  });

  it('merge running before the dispatched run', () => {
    const m = derive(snap(SET_UP));
    assert.strictEqual(m.stages[2].state, 'running');
    assert.strictEqual(m.homeHref, null);
  });

  it('merge failed on a red dispatched run is not terminal', () => {
    const m = derive(snap(Object.assign({}, SET_UP, { ciRun: done({ conclusion: 'failure', head_sha: 'head2' }) })));
    assert.strictEqual(m.stages[2].state, 'failed');
    assert.deepStrictEqual(m.stages[2].links.map((l) => l.kind), ['run']);
    assert.strictEqual(m.terminal, false);
  });

  it('merge needs a person when auto-merge is off', () => {
    const s = snap(Object.assign({}, SET_UP, { ciRun: done({ head_sha: 'head2' }) }));
    s.pull.auto_merge = null;
    const m = derive(s);
    assert.strictEqual(m.stages[2].state, 'action');
    assert.deepStrictEqual(m.stages[2].links.map((l) => l.kind), ['merge']);
    assert.strictEqual(m.overall, 'action');
  });

  it('merge needs a person when GitHub refused auto-merge at creation', () => {
    const m = derive(snap(Object.assign({}, SET_UP, { ciRun: done({ head_sha: 'head2' }) })), { autoMergeRefused: true });
    assert.strictEqual(m.stages[2].state, 'action');
  });

  it('auto-merge that has not merged two minutes after green names the PR state', () => {
    const s = snap(Object.assign({}, SET_UP, { ciRun: done({ head_sha: 'head2', updated_at: t('10:20:00') }) }));
    s.pull.mergeable_state = 'dirty';
    const m = derive(s);
    assert.strictEqual(m.stages[2].state, 'action');
    assert.strictEqual(m.stages[2].params.state, 'dirty');
  });

  it('merged → home link appears', () => {
    const m = derive(merged());
    assert.deepStrictEqual(states(m).slice(0, 3), ['done', 'done', 'done']);
    assert.strictEqual(m.homeHref, '?q=' + TALK + '&f=all');
    assert.strictEqual(m.current, 3);
  });

  it('refuses a PR that adds another talk', () => {
    const s = snap();
    s.pull.head_ref = 'add-talk/2001-01-01_Other--tester--120000';
    const m = derive(s);
    assert.strictEqual(m.overall, 'mismatch');
    assert.strictEqual(m.terminal, true);
  });

  it('a closed unmerged PR is terminal', () => {
    const s = snap(SET_UP);
    s.pull.state = 'closed';
    const m = derive(s);
    assert.deepStrictEqual(states(m), ['done', 'done', 'failed', 'skipped']);
    assert.strictEqual(m.stages[2].textKey, 'add_progress.pr_closed');
    assert.strictEqual(m.terminal, true);
  });

  it('whisper progress counts its jobs', () => {
    const m = derive(merged({ checkRun: run({ id: 9, head_sha: 'merge3', created_at: t('10:08:03') }), checkJobs: whisperJobs(true, false), talk: META_TALK }));
    assert.strictEqual(m.stages[3].state, 'running');
    assert.deepStrictEqual(m.whisper, { done: 1, total: 2 });
    assert.strictEqual(m.stages[3].textKey, 'add_progress.en.whisper');
    assert.deepStrictEqual(m.stages[3].params, { done: 1, total: 2 });
  });

  it('holds the verdict while whisper is landing', () => {
    const record = { verdict: 'failed', inputs: inputsOf(META_TALK) };
    const m = derive(merged({ checkRun: done({ id: 9, head_sha: 'merge3' }), checkJobs: whisperJobs(true, true), record, talk: META_TALK }));
    assert.strictEqual(m.stages[3].state, 'running');
    assert.strictEqual(m.stages[3].textKey, 'add_progress.en.landing');
    assert.strictEqual(m.terminal, false);
  });

  it('attention verdict means added, needs a look', () => {
    const talk = Object.assign({}, META_TALK, { _whisperSha: { A: 'wa', B: 'wb' } });
    const record = { verdict: 'attention', inputs: inputsOf(talk) };
    const m = derive(merged({ checkRun: done({ id: 9, head_sha: 'merge3' }), checkJobs: whisperJobs(true, true), record, talk }));
    assert.strictEqual(m.stages[3].state, 'done');
    assert.strictEqual(m.overall, 'attention');
    assert.ok(m.stages[3].links.some((l) => l.kind === 'findings' && l.href === '#/review/' + TALK + '/findings'));
    assert.strictEqual(m.terminal, true);
  });

  it('a clean verdict is done', () => {
    const record = { verdict: 'clean', inputs: inputsOf(META_TALK) };
    const m = derive(merged({ checkRun: done({ id: 9, head_sha: 'merge3' }), checkJobs: [], record, talk: META_TALK }));
    assert.strictEqual(m.overall, 'done');
    assert.strictEqual(m.terminal, true);
  });

  it('stale record keeps polling', () => {
    const record = { verdict: 'clean', inputs: { 'talks/x/meta.yaml': 'old' } };
    const m = derive(merged({ checkRun: run({ id: 9, head_sha: 'merge3' }), checkJobs: [], record, talk: META_TALK }));
    assert.strictEqual(m.stages[3].state, 'running');
    assert.strictEqual(m.terminal, false);
  });

  it('cancelled check run while record stale is not a failure', () => {
    const m = derive(merged({ checkRun: done({ id: 9, head_sha: 'merge3', conclusion: 'cancelled' }), checkJobs: [], record: null, talk: META_TALK }));
    assert.strictEqual(m.stages[3].state, 'running');
  });

  it('no run two minutes after the merge says the check did not start', () => {
    const m = derive(merged({ talk: META_TALK }));
    assert.strictEqual(m.stages[3].state, 'failed');
    assert.strictEqual(m.stages[3].textKey, 'add_progress.en.not_started');
    assert.strictEqual(m.stages[3].links[0].href, 'https://github.com/sy-tools/sy-subtitles/actions/workflows/source-check.yml');
  });

  it('no counted video is a neutral done', () => {
    const talk = Object.assign({}, META_TALK, { videos: [] });
    const m = derive(merged({ checkRun: done({ id: 9, head_sha: 'merge3' }), checkJobs: [], talk }));
    assert.strictEqual(m.stages[3].state, 'done');
    assert.strictEqual(m.stages[3].textKey, 'add_progress.en.nothing');
    assert.strictEqual(m.overall, 'done');
  });
});

// ── renderProgress ────────────────────────────────────────────────────────
const { renderProgress, PROGRESS_FIXTURES, PROGRESS_STRING_KEYS } = require('../site/js/add_progress');
const { I18N } = require('../site/js/i18n_strings');
const { esc, safeHref } = require('../site/js/html_escape');

function view(fixture, lang) {
  return Object.assign({
    t: (k) => (I18N[lang || 'uk'][k] !== undefined ? I18N[lang || 'uk'][k] : k),
    esc, safeHref, updatedAt: fixture.opts.now, iconSrc: 'icon.png',
  }, fixture.view);
}
const html = (name, lang) => {
  const fx = PROGRESS_FIXTURES[name];
  return renderProgress(deriveStages(fx.snapshot, fx.opts), Object.assign(view(fx, lang), { now: fx.opts.now }));
};

describe('renderProgress', () => {
  it('the whisper state: four stops, the count, the run and the way home', () => {
    const h = html('whisper');
    for (const k of ['pr', 'setup', 'merge', 'en']) assert.ok(h.includes(I18N.uk['add_progress.short.' + k]), k);
    assert.ok(h.includes('1 з 2'), 'whisper count');
    assert.ok(h.includes('href="https://github.com/sy-tools/sy-subtitles/actions/runs/'), 'run link');
    assert.ok(h.includes('href="?q=' + PROGRESS_FIXTURES.whisper.snapshot.talkId + '&amp;f=all"'), 'home link');
    assert.ok(!h.includes('role="status"'), 'the page owns the live region: a re-render must not re-announce');
    assert.match(h, /<span class="add-focus__elapsed" data-since="\d+">/, 'the clock can tick between polls');
    assert.ok(h.includes('class="app-loader__yantra"'), 'the working mark');
    assert.ok(h.includes('>Запуск EN-перевірки<'), 'a button label starts with a capital');
  });

  it('the action state offers to merge the PR on GitHub', () => {
    const h = html('action');
    assert.ok(h.includes(I18N.uk['add_progress.btn.merge']));
    assert.ok(h.includes('href="' + PROGRESS_FIXTURES.action.snapshot.pull.html_url + '"'));
  });

  it('a failed stage names the step it stopped on', () => {
    assert.ok(html('failed').includes('Detect new talks'));
  });

  it('the attention verdict reads as added, with the findings', () => {
    const h = html('attention');
    assert.ok(h.includes(I18N.uk['add_progress.eyebrow.attention']));
    assert.ok(h.includes('href="#/review/' + PROGRESS_FIXTURES.attention.snapshot.talkId + '/findings"'));
  });

  it('a finished stage with no known end shows no time, not the time since it began', () => {
    const times = html('whisper').match(/<span class="add-thread__time">([^<]*)<\/span>/g);
    assert.strictEqual(times[0], '<span class="add-thread__time"></span>');
  });

  it('offers no "add another"', () => {
    for (const name of Object.keys(PROGRESS_FIXTURES)) {
      const h = html(name);
      assert.ok(!h.includes('Додати ще одну') && !h.includes('Add another'), name);
    }
  });

  it('external links open in a new tab without an opener', () => {
    const h = html('whisper');
    for (const a of h.match(/<a [^>]*href="https:[^>]*>/g)) assert.ok(a.includes('target="_blank"') && a.includes('rel="noopener"'), a);
  });

  it('every string it asks for exists in both languages', () => {
    for (const k of PROGRESS_STRING_KEYS) {
      assert.ok(I18N.uk[k] !== undefined, 'uk ' + k);
      assert.ok(I18N.en[k] !== undefined, 'en ' + k);
    }
    for (const name of Object.keys(PROGRESS_FIXTURES)) {
      for (const lang of ['uk', 'en']) assert.ok(!/add_progress\./.test(html(name, lang)), name + ' ' + lang + ' shows a raw key');
    }
  });
});

// ── nextPollMs ────────────────────────────────────────────────────────────
const { nextPollMs } = require('../site/js/add_progress');

describe('nextPollMs', () => {
  const at = (name, over) => deriveStages(PROGRESS_FIXTURES[name].snapshot, Object.assign({}, PROGRESS_FIXTURES[name].opts, over));
  const ctx = (sinceStartMs, errors) => ({ sinceStartMs, errors: errors || 0 });

  it('5 s in the first two minutes of setup and merge, then 10 s', () => {
    assert.strictEqual(nextPollMs(at('stage2'), ctx(30000)), 5000);
    assert.strictEqual(nextPollMs(at('stage2'), ctx(130000)), 10000);
  });
  it('30 s while whisper jobs run', () => {
    assert.strictEqual(nextPollMs(at('whisper'), ctx(30000)), 30000);
  });
  it('10 s in the EN check otherwise', () => {
    const fx = PROGRESS_FIXTURES.whisper;
    const snap = Object.assign({}, fx.snapshot, { checkJobs: [] });
    assert.strictEqual(nextPollMs(deriveStages(snap, fx.opts), ctx(30000)), 10000);
  });
  it('60 s when a person has to act or a stage failed', () => {
    assert.strictEqual(nextPollMs(at('action'), ctx(30000)), 60000);
    assert.strictEqual(nextPollMs(at('failed'), ctx(30000)), 60000);
  });
  it('stops at a terminal model', () => {
    assert.strictEqual(nextPollMs(at('attention'), ctx(30000)), null);
  });
  it('backs off to 60 s after an error', () => {
    assert.strictEqual(nextPollMs(at('stage2'), ctx(30000, 1)), 10000);
    assert.strictEqual(nextPollMs(at('stage2'), ctx(30000, 2)), 20000);
    assert.strictEqual(nextPollMs(at('stage2'), ctx(30000, 9)), 60000);
  });
  it('polls a model it could not derive yet at the slowest error pace', () => {
    assert.strictEqual(nextPollMs(null, ctx(0, 3)), 40000);
  });
});

// ── page title and live region ────────────────────────────────────────────
const { progressPageTitle, progressAnnouncement } = require('../site/js/add_progress');

describe('progressPageTitle / progressAnnouncement', () => {
  const model = (name) => deriveStages(PROGRESS_FIXTURES[name].snapshot, PROGRESS_FIXTURES[name].opts);
  const uk = (k) => I18N.uk[k];

  it('the tab says how it is going', () => {
    assert.strictEqual(progressPageTitle(model('whisper'), 'T'), '… T');
    assert.strictEqual(progressPageTitle(model('attention'), 'T'), '✓ T');
    assert.strictEqual(progressPageTitle(model('action'), 'T'), '! T');
    assert.strictEqual(progressPageTitle(null, 'T'), '… T');
  });
  it('the live region says the focus sentence with its numbers', () => {
    assert.strictEqual(progressAnnouncement(model('whisper'), uk),
      uk('add_progress.en.whisper.head') + '. ' + uk('add_progress.en.whisper').replace('{done}', '1').replace('{total}', '2'));
  });
});

// ── final review fixes ─────────────────────────────────────────────────────
describe('final review: the verdict waits for this talk', () => {
  const derive = (s) => deriveStages(s, { now: NOW });
  const freshFailed = { verdict: 'failed', inputs: inputsOf(META_TALK) };

  it('a fresh "no whisper" record does not end the view while one whisper job runs', () => {
    const jobs = [whisperJobs(false, false)[0], whisperJobs(false, false)[1]];
    const m = derive(merged({ checkRun: run({ id: 9, head_sha: 'merge3' }), checkJobs: jobs, record: freshFailed, talk: META_TALK }));
    assert.strictEqual(m.terminal, false);
    assert.strictEqual(m.stages[3].state, 'running');
  });

  it('a fresh record does not end the view while this talk\'s own run is going', () => {
    const m = derive(merged({ checkRun: run({ id: 9, head_sha: 'merge3' }), checkJobs: [], record: freshFailed, talk: META_TALK }));
    assert.strictEqual(m.terminal, false);
  });

  it('counts only this talk\'s whisper jobs', () => {
    const other = { name: 'whisper (2001-01-01_Other) / whisper (2001-01-01_Other, X)', status: 'in_progress', conclusion: null, started_at: t('10:09:00') };
    const m = derive(merged({ checkRun: run({ id: 9, head_sha: 'merge3' }), checkJobs: whisperJobs(true, false).concat([other]), talk: META_TALK }));
    assert.deepStrictEqual(m.whisper, { done: 1, total: 2 });
  });
});

describe('final review: a merged PR is past setup and merge', () => {
  it('reaches the EN check even with no setup or CI run on record', () => {
    const s = merged({ setupRun: null, ciRun: null, commits: [], checkRun: run({ id: 9, head_sha: 'merge3' }), checkJobs: [], talk: META_TALK });
    const m = deriveStages(s, { now: NOW });
    assert.deepStrictEqual(m.stages.slice(1, 3).map((x) => x.state), ['done', 'done']);
    assert.strictEqual(m.current, 3);
  });

  it('a talk missing from main after the merge ends the view with that said', () => {
    const m = deriveStages(merged({ checkRun: done({ id: 9, head_sha: 'merge3' }), checkJobs: [], talk: null, talkMissing: true }), { now: NOW });
    assert.strictEqual(m.stages[3].textKey, 'add_progress.en.not_on_main');
    assert.strictEqual(m.terminal, true);
  });

  it('polls once a minute when the EN check has no run going', () => {
    const stale = { verdict: 'clean', inputs: { 'talks/x/meta.yaml': 'old' } };
    const m = deriveStages(merged({ checkRun: done({ id: 9, head_sha: 'merge3' }), checkJobs: [], record: stale, talk: META_TALK }), { now: NOW });
    assert.strictEqual(nextPollMs(m, { sinceStartMs: 600000, errors: 0 }), 60000);
  });

  it('a PR that does not exist is a terminal wrong address', () => {
    const m = deriveStages({ talkId: TALK, pr: 999999, pull: null, missing: true }, { now: NOW });
    assert.strictEqual(m.overall, 'mismatch');
    assert.strictEqual(m.terminal, true);
  });
});

describe('final review: fetchProgressSnapshot', () => {
  const deps = (f, extra) => Object.assign({ fetchImpl: f, parseYaml: yaml.load }, extra);
  const mergedPull = pull({ state: 'closed', merged: true, merged_at: '2026-12-06T10:08:00Z', merge_commit_sha: 'merge3' });

  it('after a merged snapshot it asks only about the EN check', async () => {
    const calls = [];
    const f = routerFetch([
      { match: '/actions/workflows/source-check.yml/runs', payload: { workflow_runs: [] } },
      { match: '/contents/source-check/', status: 404, payload: {} },
      { match: '/git/trees/', payload: { tree: [] } },
      { match: '/contents/talks/', payload: { content: b64(META) } },
    ], calls);
    const previous = { pull: Object.assign({}, mergedPull, { head_ref: 'add-talk/x', head_sha: 'head2', merged: true, merge_commit_sha: 'merge3' }),
      commits: ['raw1', 'head2'], setupRun: run({ id: 7 }), setupFailedStep: null, ciRun: run({ id: 8 }) };
    const snap = await fetchProgressSnapshot(API, 'gho_x', TALK, 2107, deps(f, { previous }));
    assert.ok(calls.every((c) => !/\/pulls\/|new-talk|ci\.yml/.test(c.url)), calls.map((c) => c.url).join('\n'));
    assert.strictEqual(snap.setupRun.id, 7);
  });

  it('a PR that does not exist is reported, not thrown', async () => {
    const f = routerFetch([{ match: '/pulls/2107', status: 404, payload: { message: 'Not Found' } }], []);
    const snap = await fetchProgressSnapshot(API, 'gho_x', TALK, 2107, deps(f));
    assert.strictEqual(snap.missing, true);
  });

  it('a talk missing on main after the merge is reported', async () => {
    const f = routerFetch([
      { match: '/pulls/2107/commits', payload: [{ sha: 'raw1' }, { sha: 'head2' }] },
      { match: '/pulls/2107', payload: mergedPull },
      { match: '/actions/workflows/', payload: { workflow_runs: [] } },
      { match: '/contents/source-check/', status: 404, payload: {} },
      { match: '/git/trees/', status: 404, payload: {} },
      { match: '/contents/talks/', status: 404, payload: {} },
    ], []);
    const snap = await fetchProgressSnapshot(API, 'gho_x', TALK, 2107, deps(f));
    assert.strictEqual(snap.talkMissing, true);
  });

  it('a request that never answers fails the poll after the deadline', { timeout: 3000 }, async () => {
    const hang = (url, init) => new Promise((resolve, reject) => {
      if (init && init.signal) init.signal.addEventListener('abort', () => reject(new Error('aborted')));
    });
    await assert.rejects(fetchProgressSnapshot(API, 'gho_x', TALK, 2107, deps(hang, { timeoutMs: 50 })));
  });
});
