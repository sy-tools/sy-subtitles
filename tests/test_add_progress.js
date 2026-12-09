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
const { create: createI18n } = require('../site/js/i18n_msg');
const { PLURALS } = require('../site/js/i18n_strings');
// The real message layer, strict: a message used as a string throws.
const realT = (lang) => createI18n({ dict: I18N, plurals: PLURALS, lang: lang || 'uk', strict: true }).t;
// What the reader sees: the markup without its tags. A key the dictionary
// lacks is shown as the key itself, so that is where a missing one surfaces.
const { visibleText } = require('./visible_text');
const shown = visibleText;

function view(fixture, lang) {
  return Object.assign({
    t: realT(lang),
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

  it('the words of a link start a sentence when they stand on a button, in both languages', () => {
    for (const k of ['setup_commit', 'run.setup', 'run.merge', 'run.en', 'run.pipeline']) {
      for (const lang of ['uk', 'en']) {
        const inline = I18N[lang]['add_progress.link.' + k];
        assert.strictEqual(I18N[lang]['add_progress.btn.' + k], inline.charAt(0).toUpperCase() + inline.slice(1), lang + ' ' + k);
      }
    }
    const h = html('whisper');
    assert.match(h, /<a class="btn [^>]*><span data-i18n="add_progress\.btn\.run\.en">Запуск EN-перевірки<\/span>/);
  });

  it('every text of the view carries its key, so a language switch redraws it without a new render', () => {
    const l = createI18n({ dict: I18N, plurals: PLURALS, lang: 'uk', strict: true });
    const fx = PROGRESS_FIXTURES.whisper;
    const h = renderProgress(deriveStages(fx.snapshot, fx.opts),
      Object.assign(view(fx), { t: l.t, now: fx.opts.now }));
    l.setLang('en');
    const redrawn = [...h.matchAll(/ data-i18n="([^"]+)"(?: data-i18n-args="([^"]*)")?/g)]
      .map((m) => l.fromStamp(m[1], m[2] ? m[2].replace(/&quot;/g, '"') : null).plainText());
    for (const key of ['add_progress.eyebrow.running', 'add_progress.name.en', 'add_progress.en.whisper.head',
      'add_progress.trail.title', 'add_progress.note.leave']) {
      assert.ok(redrawn.includes(I18N.en[key]), key + ': ' + redrawn.join(' | '));
    }
    assert.ok(redrawn.includes('Step 4/4 · ' + I18N.en['add_progress.name.en']), redrawn.join(' | '));
    assert.ok(redrawn.includes(I18N.en['add_progress.en.whisper'].replace('{done}', '1').replace('{total}', '2')), redrawn.join(' | '));
  });

  it('every string it asks for exists in both languages', () => {
    for (const k of PROGRESS_STRING_KEYS) {
      assert.ok(I18N.uk[k] !== undefined, 'uk ' + k);
      assert.ok(I18N.en[k] !== undefined, 'en ' + k);
    }
    for (const name of Object.keys(PROGRESS_FIXTURES)) {
      for (const lang of ['uk', 'en']) assert.ok(!/add_progress\./.test(shown(html(name, lang))), name + ' ' + lang + ' shows a raw key');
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
    assert.strictEqual(progressPageTitle(model('attention'), 'T'), '! T', 'findings to look at: in the verdict\'s own colour');
    assert.strictEqual(progressPageTitle(model('action'), 'T'), '! T');
    assert.strictEqual(progressPageTitle(null, 'T'), '… T');
  });
  it('the live region says the focus sentence with its numbers', () => {
    assert.strictEqual(progressAnnouncement(model('whisper'), realT('uk')).plainText(),
      uk('add_progress.en.whisper.head') + '. ' + uk('add_progress.en.whisper').replace('{done}', '1').replace('{total}', '2'));
  });
  it('the live region gets one message, which reads in the language it is resolved in', () => {
    const l = createI18n({ dict: I18N, plurals: PLURALS, lang: 'uk', strict: true });
    const said = progressAnnouncement(model('whisper'), l.t);
    assert.strictEqual(said.key, 'add_progress.announce');
    l.setLang('en');
    assert.strictEqual(said.plainText(), I18N.en['add_progress.en.whisper.head'] + '. '
      + I18N.en['add_progress.en.whisper'].replace('{done}', '1').replace('{total}', '2'));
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

describe('whisper jobs whose names GitHub cut', () => {
  const derive = (s) => deriveStages(s, { now: NOW });
  const cutLikeGitHub = (segment) => (segment.length > 100 ? segment.slice(0, 97) + '...' : segment);
  const job = (talkId, slug, finished) => ({
    name: cutLikeGitHub('whisper (' + talkId + ')') + ' / ' + cutLikeGitHub('whisper (' + talkId + ', ' + slug + ')'),
    status: finished ? 'completed' : 'in_progress', conclusion: finished ? 'success' : null, started_at: t('10:09:00'),
  });
  const mergedTalk = (talkId, over) => {
    const s = merged(Object.assign({ talkId, checkRun: run({ id: 9, head_sha: 'merge3' }), talk: META_TALK }, over));
    s.pull.head_ref = 'add-talk/' + talkId + '--tester--120000';
    return s;
  };
  const whisperOf = (talkId, jobs) => derive(mergedTalk(talkId, {
    checkJobs: [{ name: 'discover', status: 'completed', conclusion: 'success', started_at: t('10:08:10') }].concat(jobs),
  })).whisper;

  it('finds a talk whose id the cut reaches', () => {
    const id = '1987-11-06_Shri-Ganesha-Puja-spread-love-all-over-and-remove-the-people-from-the-shackles';
    const jobs = [job(id, 'Ganesha-Puja-Talk', true), job(id, 'Ganesha-Puja', false)];
    assert.ok(jobs[0].name.endsWith('-from-the-shackle...'), jobs[0].name);
    assert.deepStrictEqual(whisperOf(id, jobs), { done: 1, total: 2 });
  });

  it('finds a talk whose cut falls between its id and the slug', () => {
    const id = '1998-05-10_Sahasrara-Puja-Blessing-of-Divine-Pours-Only-If-Sahasrara-is-Completely-Open';
    const jobs = [job(id, 'Sahasrara-Puja-Talk', false)];
    assert.ok(jobs[0].name.endsWith('-Completely-Open,...'), jobs[0].name);
    assert.deepStrictEqual(whisperOf(id, jobs), { done: 0, total: 1 });
  });

  it('the cut reaching the id keeps the verdict on hold while that whisper runs', () => {
    const id = '1987-11-06_Shri-Ganesha-Puja-spread-love-all-over-and-remove-the-people-from-the-shackles';
    const m = derive(mergedTalk(id, { checkRun: done({ id: 9, head_sha: 'merge3' }),
      checkJobs: [job(id, 'Ganesha-Puja-Talk', false)], record: { verdict: 'failed', inputs: inputsOf(META_TALK) } }));
    assert.strictEqual(m.terminal, false);
    assert.strictEqual(m.stages[3].textKey, 'add_progress.en.whisper');
  });

  it('finds a talk whose video slug is cut', () => {
    const id = '1991-12-06_Shri-Raja-Rajeshwari-Puja-The-Queen-of-all-the-Queens';
    const jobs = [job(id, 'Raja-Rajeshwarai-Puja-Talk-Delhi', false)];
    assert.ok(jobs[0].name.endsWith(', Raja-Rajeshwarai-Puja-...'), jobs[0].name);
    assert.deepStrictEqual(whisperOf(id, jobs), { done: 0, total: 1 });
  });

  it('counts two videos whose cut names read the same', () => {
    const id = '2001-06-03_Adi-Shakti-Puja-Humanity-has-to-be-saved-through-you-and-nobody-else';
    const jobs = [job(id, 'Adi-Shakti-Puja-Talk', true), job(id, 'Adi-Shakti-Puja-Full', false)];
    assert.strictEqual(jobs[0].name, jobs[1].name, 'both cut to the same text');
    assert.deepStrictEqual(whisperOf(id, jobs), { done: 1, total: 2 });
  });

  it('finds a talk whose caller part is cut too', () => {
    const id = '2026-01-01_' + 'Word-'.repeat(21) + 'End';
    const jobs = [job(id, 'Talk', false)];
    assert.ok(jobs[0].name.split(' / ')[0].endsWith('...'), jobs[0].name);
    assert.deepStrictEqual(whisperOf(id, jobs), { done: 0, total: 1 });
  });

  it('does not take another talk\'s cut jobs, nor a talk whose id this one\'s begins with', () => {
    const id = '1988-12-11_Adi-Shakti-Puja-The-steadiness-of-the-mind-is-very-important-for-the-marriages';
    const other = '1987-11-06_Shri-Ganesha-Puja-spread-love-all-over-and-remove-the-people-from-the-shackles';
    const jobs = [job(id, 'Adi-Shakti-Puja-Talk', false), job(other, 'Ganesha-Puja-Talk', false),
      job('1988-12-11_Adi-Shakti-Puja', 'Talk', false)];
    assert.deepStrictEqual(whisperOf(id, jobs), { done: 0, total: 1 });
    assert.deepStrictEqual(whisperOf('1988-12-11_Adi-Shakti-Puja', jobs), { done: 0, total: 1 });
  });

  it('tells apart two talks whose ids differ only past their 88th character', () => {
    const shared = '1990-01-01_' + 'Shri-Puja-'.repeat(7) + 'Shri-Pu';
    const a = shared + 'a', b = shared + 'bc';
    assert.deepStrictEqual([shared.length, a.length, b.length], [88, 89, 90]);
    const jobs = [job(a, 'Talk', true), job(b, 'Talk', false)];
    assert.strictEqual(jobs[0].name.split(' / ')[1], jobs[1].name.split(' / ')[1], 'the called parts read the same');
    assert.ok(!jobs[0].name.split(' / ')[0].endsWith('...') && !jobs[1].name.split(' / ')[0].endsWith('...'));
    assert.deepStrictEqual(whisperOf(a, jobs), { done: 1, total: 1 });
    assert.deepStrictEqual(whisperOf(b, jobs), { done: 0, total: 1 });
  });

  it('counts only the per-video jobs of the called workflow', () => {
    const id = '1987-11-06_Shri-Ganesha-Puja-spread-love-all-over-and-remove-the-people-from-the-shackles';
    const caller = 'whisper (' + id + ')';
    const other = (called) => ({ name: caller + ' / ' + called, status: 'completed', conclusion: 'success',
      started_at: t('10:09:00') });
    const jobs = [other('discover'), other('commit'), other('whisper'), job(id, 'Ganesha-Puja-Talk', false),
      other('whisper (' + id + ', Ganesha-Puja-Talk) / nested')];
    assert.deepStrictEqual(whisperOf(id, jobs), { done: 0, total: 1 });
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

// ── the operator's fifth stage: the pipeline ───────────────────────────────
const { progressPipelineStages } = require('../site/js/add_progress');
const fs = require('node:fs');
const path = require('node:path');

const pipeRun = (over) => Object.assign({
  id: 21, html_url: 'https://github.com/sy-tools/sy-subtitles/actions/runs/21', status: 'in_progress', conclusion: null,
  created_at: t('10:40:00'), updated_at: t('10:41:00'), head_sha: 'main9',
  display_title: TALK + ' | translate review build',
}, over);

describe('fetchProgressSnapshot: the pipeline runs', () => {
  const deps = (f, extra) => Object.assign({ fetchImpl: f, parseYaml: yaml.load }, extra);
  const mergedPull = pull({ state: 'closed', merged: true, merged_at: '2026-12-06T10:08:00Z', merge_commit_sha: 'merge3' });
  const afterMerge = [
    { match: '/pulls/2107/commits', payload: [{ sha: 'raw1' }, { sha: 'head2' }] },
    { match: '/pulls/2107', payload: mergedPull },
    { match: '/actions/workflows/new-talk.yml/runs', payload: { workflow_runs: [] } },
    { match: '/actions/workflows/ci.yml/runs', payload: { workflow_runs: [] } },
    { match: '/actions/workflows/source-check.yml/runs', payload: { workflow_runs: [] } },
    { match: '/contents/source-check/', status: 404, payload: {} },
    { match: '/git/trees/', payload: { tree: [{ path: 'meta.yaml', sha: 'm1', type: 'blob' }] } },
    { match: '/contents/talks/', payload: { content: b64(META) } },
  ];
  const pipelineRuns = { match: '/actions/workflows/subtitle-pipeline.yml/runs', payload: { workflow_runs: [
    pipeRun({ id: 30, display_title: '2001-01-01_Other | build' }),
    pipeRun({ id: 22, status: 'queued' }),
    pipeRun({ id: 21, status: 'completed', conclusion: 'failure' }),
  ] } };

  it('asks for this talk\'s newest run dispatched since the merge', async () => {
    const calls = [];
    const snap = await fetchProgressSnapshot(API, 'gho_x', TALK, 2107,
      deps(routerFetch(afterMerge.concat([pipelineRuns]), calls), { pipeline: true }));
    const asked = calls.find((c) => c.url.startsWith('/actions/workflows/subtitle-pipeline.yml/runs'));
    assert.ok(asked.url.includes('event=workflow_dispatch'), asked.url);
    assert.ok(asked.url.includes('created=' + encodeURIComponent('>=2026-12-06T10:08:00Z')), asked.url);
    assert.strictEqual(snap.pipeline, true);
    assert.strictEqual(snap.pipelineRun.id, 22);
    assert.strictEqual(snap.pipelineRun.status, 'queued');
  });

  it('no run for this talk is null', async () => {
    const none = { match: '/actions/workflows/subtitle-pipeline.yml/runs', payload: { workflow_runs: [
      pipeRun({ id: 30, display_title: '2001-01-01_Other | build' })] } };
    const snap = await fetchProgressSnapshot(API, 'gho_x', TALK, 2107,
      deps(routerFetch(afterMerge.concat([none]), []), { pipeline: true }));
    assert.strictEqual(snap.pipelineRun, null);
  });

  it('a viewer without the stage never asks', async () => {
    const calls = [];
    const snap = await fetchProgressSnapshot(API, 'gho_x', TALK, 2107, deps(routerFetch(afterMerge.concat([pipelineRuns]), calls)));
    assert.ok(calls.every((c) => !c.url.includes('subtitle-pipeline.yml')), calls.map((c) => c.url).join('\n'));
    assert.strictEqual(snap.pipeline, false);
    assert.strictEqual(snap.pipelineRun, undefined);
  });

  it('decides who the viewer is only when it gets there: roles.yaml may land while the PR is being read', async () => {
    let operator = false;
    const f = routerFetch(afterMerge.concat([pipelineRuns]), []);
    const late = async (url, init) => { if (url.includes('/pulls/2107/commits')) operator = true; return f(url, init); };
    const snap = await fetchProgressSnapshot(API, 'gho_x', TALK, 2107, deps(late, { pipeline: () => operator }));
    assert.strictEqual(snap.pipeline, true);
    assert.strictEqual(snap.pipelineRun.id, 22);
  });

  it('before the merge there is no run to ask about', async () => {
    const f = routerFetch([
      { match: '/pulls/2107/commits', payload: [{ sha: 'raw1' }] },
      { match: '/pulls/2107', payload: pull() },
      { match: '/actions/workflows/new-talk.yml/runs', payload: { workflow_runs: [] } },
    ], []);
    const snap = await fetchProgressSnapshot(API, 'gho_x', TALK, 2107, deps(f, { pipeline: true }));
    assert.strictEqual(snap.pipeline, true);
    assert.strictEqual(snap.pipelineRun, undefined);
  });

  it('a PR that does not exist still says whose view it is', async () => {
    const f = routerFetch([{ match: '/pulls/2107', status: 404, payload: { message: 'Not Found' } }], []);
    const snap = await fetchProgressSnapshot(API, 'gho_x', TALK, 2107, deps(f, { pipeline: true }));
    assert.strictEqual(snap.missing, true);
    assert.strictEqual(snap.pipeline, true);
  });

  const settled = () => Object.assign(merged({ checkRun: done({ id: 9, head_sha: 'merge3' }), checkJobs: [],
    record: { verdict: 'clean', inputs: inputsOf(META_TALK) }, talk: META_TALK }),
  { pipeline: true, pipelineRun: null, talkNow: META_TALK });

  it('once the EN check has its verdict and a run is going, only the pipeline runs are asked again', async () => {
    const calls = [];
    const previous = settled();
    const snap = await fetchProgressSnapshot(API, 'gho_x', TALK, 2107,
      deps(routerFetch([pipelineRuns], calls), { previous, pipeline: true, enSettled: true }));
    assert.deepStrictEqual(calls.map((c) => c.url.split('?')[0]), ['/actions/workflows/subtitle-pipeline.yml/runs']);
    assert.strictEqual(snap.record.verdict, 'clean');
    assert.strictEqual(snap.talk, META_TALK);
    assert.strictEqual(snap.talkNow, META_TALK);
    assert.strictEqual(snap.checkRun.id, 9);
    assert.strictEqual(snap.pipelineRun.id, 22);
  });

  const noRun = { match: '/actions/workflows/subtitle-pipeline.yml/runs', payload: { workflow_runs: [] } };

  it('with no run listed, main is read again: a translation may be there that no listed run made', async () => {
    const calls = [];
    const mainNow = { match: '/git/trees/main:talks/' + TALK, payload: { tree: [
      { path: 'meta.yaml', sha: 'm1', type: 'blob' },
      { path: 'A/source/whisper.json', sha: 'wa', type: 'blob' },
      { path: 'B/source/whisper.json', sha: 'wb', type: 'blob' },
      { path: 'transcript_uk.txt', sha: 'u1', type: 'blob' }] } };
    const snap = await fetchProgressSnapshot(API, 'gho_x', TALK, 2107,
      deps(routerFetch([noRun, mainNow], calls), { previous: settled(), pipeline: true, enSettled: true }));
    assert.deepStrictEqual(calls.map((c) => c.url.split('?')[0]),
      ['/actions/workflows/subtitle-pipeline.yml/runs', '/git/trees/main:talks/' + TALK]);
    assert.strictEqual(snap.talk, META_TALK, 'the EN check keeps the talk it read');
    assert.deepStrictEqual(snap.talkNow._whisperSha, { A: 'wa', B: 'wb' });
    assert.deepStrictEqual(snap.talkNow.videos, META_TALK.videos);
    assert.deepStrictEqual(snap.talkNow._transcriptSha, { uk: 'u1' });
  });

  it('with a run listed, the run says what there is: main is not read', async () => {
    const calls = [];
    const failedRun = { match: '/actions/workflows/subtitle-pipeline.yml/runs', payload: { workflow_runs: [
      pipeRun({ id: 21, status: 'completed', conclusion: 'failure' })] } };
    const snap = await fetchProgressSnapshot(API, 'gho_x', TALK, 2107,
      deps(routerFetch([failedRun], calls), { previous: settled(), pipeline: true, enSettled: true }));
    assert.deepStrictEqual(calls.map((c) => c.url.split('?')[0]), ['/actions/workflows/subtitle-pipeline.yml/runs']);
    assert.strictEqual(snap.talkNow, META_TALK);
  });

  it('a talk gone from main keeps the last one read', async () => {
    const gone = { match: '/git/trees/', status: 404, payload: {} };
    const snap = await fetchProgressSnapshot(API, 'gho_x', TALK, 2107,
      deps(routerFetch([noRun, gone], []), { previous: settled(), pipeline: true, enSettled: true }));
    assert.strictEqual(snap.talkNow, META_TALK);
  });

  it('while the EN check is still being read, the talk it reads is the talk on main', async () => {
    const snap = await fetchProgressSnapshot(API, 'gho_x', TALK, 2107,
      deps(routerFetch(afterMerge.concat([pipelineRuns]), []), { pipeline: true }));
    assert.strictEqual(snap.talkNow, snap.talk);
  });
});

describe('fetchPipelineTalk: the talk a start takes its defaults from', () => {
  const { fetchPipelineTalk } = require('../site/js/add_progress');
  const tree = (entries) => ({ match: '/git/trees/main:talks/' + TALK, payload: { tree: entries } });

  it('is main as it is at the click: a failed run\'s whisper lands after the view stopped asking', async () => {
    const calls = [];
    const now = await fetchPipelineTalk(API, 'gho_x', TALK, META_TALK, { fetchImpl: routerFetch([tree([
      { path: 'meta.yaml', sha: 'm1', type: 'blob' },
      { path: 'A/source/whisper.json', sha: 'wa', type: 'blob' },
      { path: 'B/source/whisper.json', sha: 'wb', type: 'blob' }])], calls) });
    assert.deepStrictEqual(calls.map((c) => [c.method, c.url, c.cache]),
      [['GET', '/git/trees/main:talks/' + TALK + '?recursive=1', 'no-store']]);
    assert.deepStrictEqual(now._whisperSha, { A: 'wa', B: 'wb' });
    assert.deepStrictEqual(now.videos, META_TALK.videos, 'the videos are meta.yaml\'s, which a run does not write');
    assert.strictEqual(progressPipelineStages(now).whisper, true);
  });

  it('a talk gone from main is the one the view last read', async () => {
    const gone = { match: '/git/trees/', status: 404, payload: {} };
    assert.strictEqual(await fetchPipelineTalk(API, 'gho_x', TALK, META_TALK, { fetchImpl: routerFetch([gone], []) }),
      META_TALK);
  });

  it('any other failure is the caller\'s to report', async () => {
    const down = { match: '/git/trees/', status: 502, payload: { message: 'Bad gateway' } };
    await assert.rejects(fetchPipelineTalk(API, 'gho_x', TALK, META_TALK, { fetchImpl: routerFetch([down], []) }),
      (e) => e.status === 502);
  });
});

describe('deriveStages: the pipeline stage', () => {
  const derive = (s, o) => deriveStages(s, Object.assign({ now: NOW, pipeline: true }, o));
  const verdictSnap = (verdict, over) => merged(Object.assign({
    checkRun: done({ id: 9, head_sha: 'merge3', updated_at: t('10:20:00') }), checkJobs: [],
    record: { verdict, inputs: inputsOf(META_TALK) }, talk: META_TALK, pipeline: true, pipelineRun: null,
  }, over));
  const keys = (m) => m.stages.map((s) => s.key);

  it('exists only in a snapshot that looked for the runs, whatever the caller says', () => {
    assert.deepStrictEqual(keys(deriveStages(verdictSnap('clean'), { now: NOW })), ['pr', 'setup', 'merge', 'en', 'pipeline']);
    const unasked = verdictSnap('clean', { pipeline: false });
    delete unasked.pipelineRun;
    const m = derive(unasked);
    assert.deepStrictEqual(keys(m), ['pr', 'setup', 'merge', 'en']);
    assert.strictEqual(m.terminal, true);
  });

  it('while the PR is being created there is no snapshot, and the caller says who is looking', () => {
    assert.deepStrictEqual(states(derive(null, { creating: 'branch' })), ['running', 'waiting', 'waiting', 'waiting', 'waiting']);
    assert.strictEqual(deriveStages(null, { creating: 'branch' }).stages.length, 4);
  });

  it('waits until the talk is merged', () => {
    const m = derive(snap(Object.assign({ pipeline: true }, SET_UP)));
    assert.strictEqual(m.stages[4].state, 'waiting');
    assert.deepStrictEqual(m.stages[4].links, []);
  });

  describe('from the merge on, the start is there whatever the EN check is doing', () => {
    const going = (over) => merged(Object.assign({ talk: META_TALK, pipeline: true, pipelineRun: null }, over));
    const justMerged = (over) => {
      const s = going(over);
      s.pull = Object.assign({}, s.pull, { merged_at: new Date(NOW - 30000).toISOString() });
      return s;
    };
    const enStates = {
      'en.waiting': justMerged({}),
      'en.running': going({ checkRun: run({ id: 9, head_sha: 'merge3' }), checkJobs: [] }),
      'en.whisper': going({ checkRun: run({ id: 9, head_sha: 'merge3' }), checkJobs: whisperJobs(true, false) }),
      'en.landing': going({ checkRun: done({ id: 9, head_sha: 'merge3' }), checkJobs: whisperJobs(true, true) }),
      'en.not_started': going({}),
    };

    for (const [enText, s] of Object.entries(enStates)) {
      it(enText + ' keeps the EN check current and offers the start beside it', () => {
        const m = derive(s);
        assert.strictEqual(m.stages[3].textKey, 'add_progress.' + enText);
        assert.strictEqual(m.current, 3);
        assert.strictEqual(m.stages[4].state, 'offer');
        assert.deepStrictEqual(m.stages[4].links, [{ kind: 'start' }]);
        assert.strictEqual(m.terminal, false);
        assert.strictEqual(m.overall, enText === 'en.not_started' ? 'failed' : 'running');
        assert.strictEqual(m.eyebrow, undefined);
      });
    }

    it('polls at the EN check\'s own pace: an unused start changes nothing', () => {
      const ctx = { sinceStartMs: 600000, errors: 0 };
      assert.strictEqual(nextPollMs(derive(enStates['en.running']), ctx), 10000);
      assert.strictEqual(nextPollMs(derive(enStates['en.whisper']), ctx), 30000);
      assert.strictEqual(nextPollMs(derive(enStates['en.landing']), ctx), 60000);
      assert.strictEqual(nextPollMs(derive(enStates['en.not_started']), ctx), 60000);
    });

    it('a run started then shows from the click, with the EN check still current', () => {
      const dispatched = { since: NOW - 5000, run: { id: 40, status: 'queued', conclusion: null, html_url: 'https://github.com/x/actions/runs/40' } };
      const m = derive(enStates['en.whisper'], { dispatched });
      assert.deepStrictEqual(states(m).slice(3), ['running', 'running']);
      assert.strictEqual(m.stages[4].textKey, 'add_progress.pipeline.queued');
      assert.strictEqual(m.current, 3);
    });

    it('a failed run offers another start without waiting for the verdict', () => {
      const m = derive(going({ checkRun: run({ id: 9, head_sha: 'merge3' }), checkJobs: [],
        pipelineRun: pipeRun({ status: 'completed', conclusion: 'failure' }) }));
      assert.deepStrictEqual(states(m).slice(3), ['running', 'failed']);
      assert.deepStrictEqual(m.stages[4].links.map((l) => l.kind), ['run', 'start']);
      assert.strictEqual(m.terminal, false);
      assert.strictEqual(m.overall, 'running');
    });

    it('a translation already on main is no offer, and the EN check still ends the view', () => {
      const talk = Object.assign({}, META_TALK, { _transcriptSha: { en: 't1', uk: 'u1' } });
      const m = derive(going({ checkRun: run({ id: 9, head_sha: 'merge3' }), checkJobs: [], talk }));
      assert.strictEqual(m.stages[4].state, 'done');
      assert.strictEqual(m.stages[4].textKey, 'add_progress.pipeline.present');
      assert.strictEqual(m.terminal, false);
      assert.strictEqual(m.current, 3);
    });
  });

  it('a clean verdict hands the start to the operator and keeps the view open', () => {
    const m = derive(verdictSnap('clean'));
    assert.deepStrictEqual(states(m), ['done', 'done', 'done', 'done', 'offer']);
    assert.strictEqual(m.current, 4);
    assert.strictEqual(m.overall, 'offer');
    assert.strictEqual(m.terminal, false);
    assert.strictEqual(m.stages[4].textKey, 'add_progress.pipeline.offer');
    assert.deepStrictEqual(m.stages[4].links.map((l) => l.kind), ['start']);
    assert.strictEqual(m.eyebrow, 'done');
  });

  it('an attention verdict still offers the run, with the findings next to it', () => {
    const m = derive(verdictSnap('attention'));
    assert.strictEqual(m.stages[4].state, 'offer');
    assert.strictEqual(m.stages[4].textKey, 'add_progress.pipeline.offer_attention');
    assert.deepStrictEqual(m.stages[4].links.map((l) => l.kind), ['start', 'findings']);
  });

  it('a talk with nothing to check is offered the run too', () => {
    const talk = Object.assign({}, META_TALK, { videos: [] });
    const m = derive(verdictSnap('clean', { talk, record: null }));
    assert.strictEqual(m.stages[3].textKey, 'add_progress.en.nothing');
    assert.strictEqual(m.stages[4].state, 'offer');
    assert.strictEqual(m.stages[4].textKey, 'add_progress.pipeline.offer');
  });

  it('a failed verdict offers the run as attention does, saying what the check could not do', () => {
    const m = derive(verdictSnap('failed'));
    assert.deepStrictEqual(states(m), ['done', 'done', 'done', 'done', 'offer']);
    assert.strictEqual(m.stages[4].textKey, 'add_progress.pipeline.offer_failed');
    assert.deepStrictEqual(m.stages[4].links, [{ kind: 'start' }, { kind: 'findings', href: '#/review/' + TALK + '/findings' }]);
    assert.strictEqual(m.overall, 'offer');
    assert.strictEqual(m.terminal, false);
    assert.strictEqual(m.current, 4);
  });

  it('follows a queued and a running run, with its link', () => {
    for (const [status, key] of [['queued', 'queued'], ['in_progress', 'running']]) {
      const m = derive(verdictSnap('clean', { pipelineRun: pipeRun({ status }) }));
      assert.strictEqual(m.stages[4].state, 'running', status);
      assert.strictEqual(m.stages[4].textKey, 'add_progress.pipeline.' + key);
      assert.deepStrictEqual(m.stages[4].links, [{ kind: 'run', href: pipeRun().html_url }]);
      assert.strictEqual(m.stages[4].startedAt, Date.parse(t('10:40:00')));
      assert.strictEqual(m.overall, 'running');
      assert.strictEqual(m.terminal, false);
      assert.strictEqual(m.eyebrow, 'pipeline');
    }
  });

  it('a successful run ends the view', () => {
    const m = derive(verdictSnap('attention', { pipelineRun: pipeRun({ status: 'completed', conclusion: 'success', updated_at: t('11:25:00') }) }));
    assert.strictEqual(m.stages[4].state, 'done');
    assert.strictEqual(m.stages[4].textKey, 'add_progress.pipeline.done');
    assert.strictEqual(m.stages[4].endedAt, Date.parse(t('11:25:00')));
    assert.strictEqual(m.overall, 'done');
    assert.strictEqual(m.terminal, true);
    assert.strictEqual(m.eyebrow, 'pipeline_done');
  });

  it('a failed or cancelled run ends the view and offers another start', () => {
    for (const [conclusion, key] of [['failure', 'failed'], ['timed_out', 'failed'], ['cancelled', 'cancelled']]) {
      const m = derive(verdictSnap('clean', { pipelineRun: pipeRun({ status: 'completed', conclusion }) }));
      assert.strictEqual(m.stages[4].state, 'failed', conclusion);
      assert.strictEqual(m.stages[4].textKey, 'add_progress.pipeline.' + key);
      assert.deepStrictEqual(m.stages[4].links.map((l) => l.kind), ['run', 'start']);
      assert.strictEqual(m.overall, 'failed');
      assert.strictEqual(m.terminal, true);
    }
  });

  it('a run started elsewhere shows while the EN check is still going', () => {
    const m = derive(merged({ checkRun: run({ id: 9, head_sha: 'merge3' }), checkJobs: whisperJobs(true, false), talk: META_TALK,
      pipeline: true, pipelineRun: pipeRun() }));
    assert.deepStrictEqual(states(m).slice(3), ['running', 'running']);
    assert.strictEqual(m.current, 3);
    assert.strictEqual(m.terminal, false);
    assert.strictEqual(m.eyebrow, undefined);
    assert.deepStrictEqual(m.whisper, { done: 1, total: 2 });
  });

  it('a finished run does not end the view before the EN check has its verdict', () => {
    const m = derive(merged({ checkRun: run({ id: 9, head_sha: 'merge3' }), checkJobs: [], talk: META_TALK,
      pipeline: true, pipelineRun: pipeRun({ status: 'completed', conclusion: 'success' }) }));
    assert.deepStrictEqual(states(m).slice(3), ['running', 'done']);
    assert.strictEqual(m.terminal, false);
    assert.strictEqual(m.overall, 'running');
  });

  describe('a run this tab dispatched that GitHub does not list yet', () => {
    const since = NOW - 5000;
    const dispatched = { since, run: { id: 40, status: 'queued', conclusion: null, html_url: 'https://github.com/x/actions/runs/40' } };

    it('shows as queued from the click', () => {
      const m = derive(verdictSnap('clean'), { dispatched });
      assert.strictEqual(m.stages[4].state, 'running');
      assert.strictEqual(m.stages[4].textKey, 'add_progress.pipeline.queued');
      assert.strictEqual(m.stages[4].startedAt, since);
      assert.deepStrictEqual(m.stages[4].links, [{ kind: 'run', href: 'https://github.com/x/actions/runs/40' }]);
    });
    it('outranks the talk\'s previous run until GitHub lists the new one', () => {
      const old = pipeRun({ id: 21, status: 'completed', conclusion: 'failure' });
      assert.strictEqual(derive(verdictSnap('clean', { pipelineRun: old }), { dispatched }).stages[4].state, 'running');
      const listed = pipeRun({ id: 40, status: 'in_progress' });
      assert.strictEqual(derive(verdictSnap('clean', { pipelineRun: listed }), { dispatched }).stages[4].textKey, 'add_progress.pipeline.running');
    });
    it('is dropped when GitHub plainly never listed it', () => {
      const m = derive(verdictSnap('clean'), { dispatched: Object.assign({}, dispatched, { since: NOW - 3 * 60 * 1000 }) });
      assert.strictEqual(m.stages[4].state, 'offer');
    });
    it('with no link while GitHub returned none', () => {
      const bare = { since, run: { id: 0, status: 'queued', conclusion: null, html_url: '' } };
      assert.deepStrictEqual(derive(verdictSnap('clean'), { dispatched: bare }).stages[4].links, []);
    });
  });

  it('results already on main with no run in the list read as done, not as an offer', () => {
    for (const talk of [
      Object.assign({}, META_TALK, { _transcriptSha: { en: 't1', uk: 'u1' } }),
      Object.assign({}, META_TALK, { _srtSha: { 'A/uk': 's1' } }),
    ]) {
      const m = derive(verdictSnap('clean', { talk, record: { verdict: 'clean', inputs: inputsOf(talk) } }));
      assert.strictEqual(m.stages[4].state, 'done');
      assert.strictEqual(m.stages[4].textKey, 'add_progress.pipeline.present');
      assert.strictEqual(m.terminal, true);
      assert.strictEqual(m.overall, 'done');
    }
  });

  it('a closed PR or a talk missing from main skips it', () => {
    const closed = snap(Object.assign({ pipeline: true }, SET_UP));
    closed.pull.state = 'closed';
    assert.deepStrictEqual(states(derive(closed)), ['done', 'done', 'failed', 'skipped', 'skipped']);
    const gone = derive(merged({ checkRun: done({ id: 9, head_sha: 'merge3' }), checkJobs: [], talk: null, talkMissing: true,
      pipeline: true, pipelineRun: null }));
    assert.strictEqual(gone.stages[4].state, 'skipped');
    assert.strictEqual(gone.terminal, true);
    assert.strictEqual(gone.overall, 'failed');
  });

  it('says which verdict the EN check reached, so a settled check is not asked again', () => {
    assert.strictEqual(derive(verdictSnap('clean')).verdict, 'clean');
    assert.strictEqual(deriveStages(verdictSnap('attention'), { now: NOW }).verdict, 'attention');
    assert.strictEqual(derive(merged({ checkRun: run({ id: 9, head_sha: 'merge3' }), checkJobs: [], talk: META_TALK })).verdict, null);
  });

  describe('a start sent again seconds after a failed run, when the dispatch named no run', () => {
    const failedJustNow = pipeRun({ id: 21, status: 'completed', conclusion: 'failure', created_at: new Date(NOW - 30000).toISOString() });
    const sent = (over) => Object.assign({ since: NOW - 5000, after: 21, run: { id: 0, status: 'queued', conclusion: null, html_url: '' } }, over);

    it('the failed run the view was showing is not the new one: the view goes live', () => {
      const m = derive(verdictSnap('clean', { pipelineRun: failedJustNow }), { dispatched: sent() });
      assert.strictEqual(m.stages[4].textKey, 'add_progress.pipeline.queued');
      assert.strictEqual(m.terminal, false);
      assert.strictEqual(nextPollMs(m, { sinceStartMs: 600000, errors: 0 }), 30000);
    });
    it('a run listed after it takes over', () => {
      const m = derive(verdictSnap('clean', { pipelineRun: pipeRun({ id: 22 }) }), { dispatched: sent() });
      assert.strictEqual(m.stages[4].textKey, 'add_progress.pipeline.running');
    });
    it('the failed run is back once the new one plainly never came', () => {
      const m = derive(verdictSnap('clean', { pipelineRun: failedJustNow }), { dispatched: sent({ since: NOW - 3 * 60 * 1000 }) });
      assert.strictEqual(m.stages[4].state, 'failed');
      assert.strictEqual(m.terminal, true);
    });
  });

  describe('main moved on under a check that had its verdict', () => {
    const withWhisper = Object.assign({}, META_TALK, { _whisperSha: { A: 'wa', B: 'wb' } });
    const noCaptionsForA = Object.assign({}, withWhisper, { _srcSrtSha: { 'B/en': 'b1' } });
    const finishedRun = pipeRun({ status: 'completed', conclusion: 'success' });
    const reloaded = (over) => merged(Object.assign({
      checkRun: done({ id: 9, head_sha: 'merge3', updated_at: t('10:20:00') }), checkJobs: whisperJobs(true, true),
      record: { verdict: 'attention', inputs: inputsOf(noCaptionsForA) }, talk: withWhisper,
      pipeline: true, pipelineRun: finishedRun,
    }, over));
    const drifted = (talk) => derive(reloaded({ talk: talk }));

    it('with a pipeline run on record and its captions landed, the verdict the record holds stands', () => {
      const m = derive(reloaded());
      assert.deepStrictEqual(states(m).slice(3), ['done', 'done']);
      assert.strictEqual(m.stages[3].textKey, 'add_progress.en.attention');
      assert.strictEqual(m.verdict, 'attention');
      assert.strictEqual(m.terminal, true);
    });
    it('a running pipeline has the page, not a check that is only being recomputed', () => {
      const m = derive(reloaded({ pipelineRun: pipeRun() }));
      assert.strictEqual(m.current, 4);
      assert.strictEqual(m.eyebrow, 'pipeline');
    });
    it('with no pipeline run the check is simply not done yet', () => {
      const m = derive(reloaded({ pipelineRun: null }));
      assert.deepStrictEqual(states(m).slice(3), ['running', 'offer']);
      assert.strictEqual(m.verdict, null);
    });
    it('a record computed before this talk\'s whisper landed holds no verdict to keep', () => {
      const m = derive(reloaded({ record: { verdict: 'failed', inputs: inputsOf(META_TALK) }, talk: withWhisper }));
      assert.strictEqual(m.stages[3].state, 'running');
      assert.strictEqual(m.verdict, null);
      assert.strictEqual(m.terminal, false);
    });
    it('the check\'s own run still going holds the verdict back as ever', () => {
      const m = derive(reloaded({ checkRun: run({ id: 9, head_sha: 'merge3' }) }));
      assert.strictEqual(m.stages[3].state, 'running');
    });
    it('a record with no verdict in it is nothing to keep', () => {
      const m = derive(reloaded({ record: { verdict: 'unheard-of', inputs: inputsOf(withWhisper) } }));
      assert.strictEqual(m.stages[3].state, 'running');
    });
    describe('a change no pipeline makes is the check\'s to judge again', () => {
      const cases = {
        'a whisper heard again (a run skips a video that has one)': { _whisperSha: { A: 'wa2', B: 'wb' } },
        'captions taken away': { _srcSrtSha: {} },
        'the EN transcript': { _transcriptSha: { en: 't2' } },
        'meta.yaml': { _metaBlobSha: 'm2' },
        'captions that were already there': { _srcSrtSha: { 'A/en': 'a1', 'B/en': 'b2' } },
        'a corrected final EN SRT': { _srtSha: { 'B/en': 'f1' } },
      };
      Object.keys(cases).forEach((what) => it(what, () => {
        const m = drifted(Object.assign({}, withWhisper, cases[what]));
        assert.strictEqual(m.stages[3].state, 'running');
        assert.strictEqual(m.verdict, null);
      }));
    });
  });

  it('what is on main now, not what the EN check read, says whether a translation is there', () => {
    const translated = Object.assign({}, META_TALK, { _transcriptSha: { en: 't1', uk: 'u1' } });
    const m = derive(verdictSnap('clean', { talkNow: translated }));
    assert.strictEqual(m.stages[4].textKey, 'add_progress.pipeline.present');
    assert.strictEqual(m.stages[3].textKey, 'add_progress.en.clean', 'the EN check keeps the talk it read');
  });

  describe('the offer is an invitation, not an alarm', () => {
    it('has its own state, on the stop and on the page', () => {
      const m = derive(verdictSnap('clean'));
      assert.strictEqual(m.stages[4].state, 'offer');
      assert.strictEqual(m.overall, 'offer');
      assert.strictEqual(progressPageTitle(m, 'T'), '✓ T');
    });
    it('a stage that waits on a person because something is stuck keeps its warning', () => {
      const stuck = snap(Object.assign({ pipeline: true }, SET_UP, { ciRun: done({ head_sha: 'head2' }) }));
      stuck.pull.auto_merge = null;
      const m = derive(stuck);
      assert.strictEqual(m.stages[2].state, 'action');
      assert.strictEqual(m.overall, 'action');
      assert.strictEqual(progressPageTitle(m, 'T'), '! T');
    });
  });

  describe('nextPollMs', () => {
    const ctx = { sinceStartMs: 600000, errors: 0 };
    it('once a minute while the start waits on the operator', () => {
      assert.strictEqual(nextPollMs(derive(verdictSnap('clean')), ctx), 60000);
    });
    it('every 30 s while the pipeline runs', () => {
      assert.strictEqual(nextPollMs(derive(verdictSnap('clean', { pipelineRun: pipeRun() })), ctx), 30000);
    });
    it('stops at a finished or failed pipeline', () => {
      assert.strictEqual(nextPollMs(derive(verdictSnap('clean', { pipelineRun: pipeRun({ status: 'completed', conclusion: 'success' }) })), ctx), null);
      assert.strictEqual(nextPollMs(derive(verdictSnap('clean', { pipelineRun: pipeRun({ status: 'completed', conclusion: 'failure' }) })), ctx), null);
    });
    it('once a minute for every verdict the start waits behind', () => {
      for (const verdict of ['attention', 'failed']) assert.strictEqual(nextPollMs(derive(verdictSnap(verdict)), ctx), 60000, verdict);
    });

    describe('with both stages going, at the faster of the two paces', () => {
      const enGoing = (over) => merged(Object.assign({ talk: META_TALK, pipeline: true, pipelineRun: pipeRun() }, over));
      it('30 s under an EN check that has no run going and would be asked once a minute', () => {
        const idle = enGoing({ checkRun: done({ id: 9, head_sha: 'merge3' }), checkJobs: whisperJobs(true, true) });
        assert.strictEqual(nextPollMs(derive(idle), ctx), 30000);
        assert.strictEqual(nextPollMs(derive(enGoing({})), ctx), 30000, 'the EN check never started');
      });
      it('10 s while the EN check compares, 30 s while whisper listens', () => {
        assert.strictEqual(nextPollMs(derive(enGoing({ checkRun: run({ id: 9, head_sha: 'merge3' }), checkJobs: [] })), ctx), 10000);
        assert.strictEqual(nextPollMs(derive(enGoing({ checkRun: run({ id: 9, head_sha: 'merge3' }), checkJobs: whisperJobs(true, false) })), ctx), 30000);
      });
      it('back at the EN check\'s pace once the pipeline run is over', () => {
        const over = enGoing({ checkRun: done({ id: 9, head_sha: 'merge3' }), checkJobs: whisperJobs(true, true),
          pipelineRun: pipeRun({ status: 'completed', conclusion: 'success' }) });
        assert.strictEqual(nextPollMs(derive(over), ctx), 60000);
      });
    });
  });
});

describe('progressPipelineStages: what the talk card would hand the pipeline dialog', () => {
  it('whisper counts as done only when every counted video has it', () => {
    const talk = Object.assign({}, META_TALK, { videos: [{ slug: 'A' }, { slug: 'B' }, { slug: 'C', sync: 'ignored' }] });
    assert.strictEqual(progressPipelineStages(Object.assign({}, talk, { _whisperSha: { A: 'wa' } })).whisper, false);
    assert.strictEqual(progressPipelineStages(Object.assign({}, talk, { _whisperSha: { A: 'wa', B: 'wb' } })).whisper, true);
  });
});

describe('renderProgress: the pipeline stage', () => {
  const uk = (k) => I18N.uk[k];
  const render = (snapshot, opts, lang) => {
    const o = Object.assign({ now: NOW, pipeline: true }, opts);
    return renderProgress(deriveStages(snapshot, o), Object.assign(view({ opts: o, view: { title: 'Christmas Puja', prNumber: 2107 } }, lang), { now: NOW }));
  };
  const stops = (h) => (h.match(/class="add-thread__stop /g) || []).length;
  const fx = (name) => PROGRESS_FIXTURES[name];

  it('everyone else keeps the four stops and "step n of 4"', () => {
    assert.strictEqual(stops(html('stage2')), 4);
    assert.ok(html('stage2').includes('Крок 2/4'), html('stage2'));
    assert.ok(html('stage2', 'en').includes('Step 2/4'));
    assert.ok(!html('attention').includes('data-progress-run'));
  });

  it('the offer: five stops, step 5 of 5, and a button that is not a link', () => {
    const h = html('pipeline_offer');
    assert.strictEqual(stops(h), 5);
    assert.ok(h.includes('Крок 5/5'), h);
    assert.match(h, /<button type="button" class="btn btn--primary" data-progress-run data-focus-key="[^"]*" data-pipe-start="[^"]*" data-pipe-kind="progress">(<svg.*?<\/svg>)?<span data-i18n="op\.run_pipeline">Запустити пайплайн<\/span><\/button>/);
    assert.ok(h.includes(uk('add_progress.pipeline.offer.head')));
    assert.ok(h.includes(uk('add_progress.note.pipeline_offer')));
    assert.ok(h.includes(uk('add_progress.eyebrow.done')), 'the talk is added whatever the operator does next');
    assert.strictEqual((h.match(/btn--primary/g) || []).length, 1, 'one primary action');
    assert.ok(h.indexOf('data-progress-run') < h.indexOf(uk('add_progress.btn.home')), 'the start comes first');
  });

  it('every control of every state has a key of its own, which a redraw finds it again by', () => {
    for (const name of Object.keys(PROGRESS_FIXTURES)) {
      const h = html(name);
      const controls = h.match(/<(a|button)\b[^>]*>/g) || [];
      const keys = controls.map((tag) => (/ data-focus-key="([^"]+)"/.exec(tag) || [])[1]);
      assert.ok(keys.every(Boolean), name + ': ' + controls.filter((c, i) => !keys[i]).join(' '));
      assert.strictEqual(new Set(keys).size, keys.length, name + ': ' + keys.join(' '));
    }
  });

  it('a start says which button it is, so focus can go back to that one', () => {
    assert.ok(html('pipeline_offer').includes(' data-pipe-kind="progress"'));
  });

  it('while a start is asking GitHub, its button is busy and keeps its focus and its ink', () => {
    const fx = PROGRESS_FIXTURES.pipeline_offer;
    const talkId = fx.snapshot.talkId;
    const render = (starting) => renderProgress(deriveStages(fx.snapshot, fx.opts),
      Object.assign(view(fx), { now: fx.opts.now, starting, talkId }));
    const busy = render(true), idle = render(false);
    const attrs = ' data-progress-run data-focus-key="pipeline:start" data-pipe-start="' + talkId + '" data-pipe-kind="progress"';
    assert.ok(busy.includes('<button type="button" class="btn btn--primary btn--busy"' + attrs
      + ' aria-disabled="true" aria-busy="true">'), busy);
    assert.ok(idle.includes('<button type="button" class="btn btn--primary"' + attrs + '>'), idle);
    assert.ok(!busy.includes(' disabled'), 'the busy pattern, not the disabled one');
  });

  it('the offer has its own calm tone; a stuck merge keeps the warning one', () => {
    const offer = html('pipeline_offer');
    assert.ok(offer.includes('class="add-focus add-focus--offer"'));
    assert.ok(offer.includes('add-thread__stop--offer'));
    assert.ok(!offer.includes('--action'), 'nothing on the page borrows the warning look');
    const stuck = html('action');
    assert.ok(stuck.includes('class="add-focus add-focus--action"'));
    assert.ok(stuck.includes('add-thread__stop--action'));
  });

  it('the running pipeline: its run, its clock and its usual time', () => {
    const h = html('pipeline_running');
    assert.ok(h.includes('href="' + fx('pipeline_running').snapshot.pipelineRun.html_url + '"'));
    assert.ok(h.includes('>Запуск пайплайна<'), 'the run link as a button');
    assert.ok(h.includes(uk('add_progress.typ.pipeline')));
    assert.ok(h.includes(uk('add_progress.eyebrow.pipeline')));
    assert.ok(!h.includes(uk('add_progress.note.listed')), 'the EN check is long over');
    assert.ok(h.includes(uk('add_progress.note.leave')));
  });

  it('the finished pipeline says where the results go, and adds up no total', () => {
    const h = html('pipeline_done');
    assert.ok(h.includes(uk('add_progress.pipeline.done.head')));
    assert.ok(h.includes('<p data-i18n="add_progress.name.pipeline" class="add-focus__kicker">' + uk('add_progress.name.pipeline') + '</p>'));
    assert.ok(!h.includes('add-progress__note'), h);
    assert.ok(!h.includes('aria-current'));
  });

  it('a failed run offers another start next to its log', () => {
    const s = fx('pipeline_running').snapshot;
    const h = render(Object.assign({}, s, { pipelineRun: Object.assign({}, s.pipelineRun, { status: 'completed', conclusion: 'failure' }) }));
    assert.match(h, /<button type="button" class="btn btn--ghost" data-progress-run data-focus-key="[^"]*" data-pipe-start="[^"]*" data-pipe-kind="progress"><span data-i18n="add_progress\.btn\.run_again">Запустити ще раз<\/span><\/button>/);
    assert.ok(h.includes(uk('add_progress.pipeline.failed.head')));
    assert.ok(h.includes('add-thread__stop--failed'));
  });

  it('a failed verdict: the start leads, next to the findings and the reason to read them first', () => {
    const s = fx('attention').snapshot;
    const h = render(Object.assign({}, s, { record: Object.assign({}, s.record, { verdict: 'failed' }), pipeline: true, pipelineRun: null }));
    assert.strictEqual(stops(h), 5);
    assert.match(h, /class="btn btn--primary" data-progress-run data-focus-key="[^"]*" data-pipe-start="[^"]*" data-pipe-kind="progress">/);
    assert.ok(h.includes(uk('add_progress.pipeline.offer_failed')));
    assert.ok(h.includes('href="#/review/' + s.talkId + '/findings"'));
    assert.strictEqual((h.match(/btn--primary/g) || []).length, 1);
    assert.ok(!h.includes('add-thread__stop--skipped'));
  });

  describe('while the EN check is still the page\'s subject', () => {
    const START = /<button type="button" class="btn btn--ghost" data-progress-run data-focus-key="[^"]*" data-pipe-start="[^"]*" data-pipe-kind="progress">(<svg.*?<\/svg>)<span data-i18n="op\.run_pipeline">Запустити пайплайн<\/span><\/button>/;

    it('the start is a second action in its card: the way home stays the one primary', () => {
      const h = html('pipeline_early');
      assert.strictEqual(stops(h), 5);
      assert.ok(h.includes('Крок 4/5'), 'the EN check is the current step');
      assert.ok(h.includes(uk('add_progress.en.whisper.head')));
      assert.match(h, START);
      assert.strictEqual((h.match(/btn--primary/g) || []).length, 1);
      assert.ok(h.indexOf(uk('add_progress.btn.home')) < h.indexOf('data-progress-run'), 'after the primary action');
      assert.ok(h.indexOf('data-progress-run') < h.indexOf('>Запуск EN-перевірки<'), 'before the EN check\'s own links');
      assert.match(h, /add-thread__stop--running[^>]*aria-current="step"/);
      assert.ok(h.includes('add-thread__stop--offer'), 'the pipeline stop shows it can be started');
    });

    it('says the check is still comparing what the pipeline would build from', () => {
      const h = html('pipeline_early');
      assert.ok(h.includes(uk('add_progress.note.pipeline_early')));
      assert.ok(h.includes(uk('add_progress.note.leave')));
    });

    it('a pipeline run already going is linked from the same card', () => {
      const s = fx('pipeline_early').snapshot;
      const h = render(Object.assign({}, s, { pipelineRun: pipeRun() }));
      assert.ok(h.includes('href="' + pipeRun().html_url + '"'));
      assert.ok(h.includes('>Запуск пайплайна<'));
      assert.ok(!h.includes('data-progress-run'));
      assert.ok(!h.includes(uk('add_progress.note.pipeline_early')));
    });

    it('a failed pipeline run brings its log and another start', () => {
      const s = fx('pipeline_early').snapshot;
      const h = render(Object.assign({}, s, { pipelineRun: pipeRun({ status: 'completed', conclusion: 'failure' }) }));
      assert.ok(h.includes('href="' + pipeRun().html_url + '"'));
      assert.match(h, /class="btn btn--ghost" data-progress-run data-focus-key="[^"]*" data-pipe-start="[^"]*" data-pipe-kind="progress"><span data-i18n="add_progress\.btn\.run_again">Запустити ще раз<\/span><\/button>/);
    });

    it('everyone else sees the same card without it', () => {
      const h = html('whisper');
      assert.ok(!h.includes('data-progress-run'));
      assert.ok(h.includes(uk('add_progress.note.listed')));
    });
  });

  it('the live region and the tab follow the pipeline', () => {
    const model = (name) => deriveStages(fx(name).snapshot, fx(name).opts);
    assert.strictEqual(progressAnnouncement(model('pipeline_done'), realT('uk')).plainText(),
      uk('add_progress.pipeline.done.head') + '. ' + uk('add_progress.pipeline.done'));
    assert.strictEqual(progressAnnouncement(model('pipeline_offer'), realT('uk')).plainText(),
      uk('add_progress.pipeline.offer.head') + '. ' + uk('add_progress.pipeline.offer'));
    assert.strictEqual(progressPageTitle(model('pipeline_running'), 'T'), '… T');
    assert.strictEqual(progressPageTitle(model('pipeline_done'), 'T'), '✓ T');
  });

  it('every text a pipeline state can show exists in both languages', () => {
    const s = fx('pipeline_running').snapshot;
    const withSrt = Object.assign({}, s.talk, { _srtSha: { 'Talk/uk': 's1' } });
    const variants = [
      { pipelineRun: Object.assign({}, s.pipelineRun, { status: 'queued' }) },
      { pipelineRun: Object.assign({}, s.pipelineRun, { status: 'completed', conclusion: 'failure' }) },
      { pipelineRun: Object.assign({}, s.pipelineRun, { status: 'completed', conclusion: 'cancelled' }) },
      { pipelineRun: null, talk: withSrt, record: { verdict: 'clean', inputs: expectedInputs(withSrt) } },
      { pipelineRun: null, record: Object.assign({}, s.record, { verdict: 'attention' }) },
      { pipelineRun: null, record: Object.assign({}, s.record, { verdict: 'failed' }) },
      { pipelineRun: null, record: null, checkRun: Object.assign({}, s.checkRun, { status: 'in_progress', conclusion: null }) },
      { pipelineRun: null, record: null, checkRun: null },
    ];
    for (const over of variants) {
      for (const lang of ['uk', 'en']) {
        const h = render(Object.assign({}, s, over), {}, lang);
        assert.ok(!/add_progress\.|op\.run_pipeline/.test(shown(h)), lang + ' shows a raw key: ' + (shown(h).match(/(add_progress|op)\.[a-z_.]+/) || [])[0]);
      }
    }
  });
});

describe('the pages load what the progress view reads', () => {
  // add_progress.js takes its helpers from the globals at load, so a helper's file has to come first.
  for (const page of ['index.html', 'styleguide.html']) {
    it(page + ' loads pipeline_dispatch.js and pipeline_stages.js before add_progress.js', () => {
      const text = fs.readFileSync(path.join(__dirname, '..', 'site', page), 'utf8');
      const at = (name) => text.indexOf('<script src="js/' + name + '"');
      assert.ok(at('add_progress.js') > 0);
      for (const dep of ['pipeline_dispatch.js', 'pipeline_stages.js']) {
        assert.ok(at(dep) > 0 && at(dep) < at('add_progress.js'), dep);
      }
    });
  }
});
