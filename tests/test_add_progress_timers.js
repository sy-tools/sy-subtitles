const { describe, it } = require('node:test');
const assert = require('node:assert');
const { deriveStages, renderProgress, progressTimes, formatDuration, PROGRESS_FIXTURES } = require('../site/js/add_progress');
const { I18N } = require('../site/js/i18n_strings');
const { esc, safeHref } = require('../site/js/html_escape');

const fx = (name) => PROGRESS_FIXTURES[name];
const at = (iso) => Date.parse('2026-12-06T' + iso + 'Z');
const model = (name, snapshot, opts) => deriveStages(snapshot || fx(name).snapshot, Object.assign({}, fx(name).opts, opts));
const times = (name, snapshot, opts) => progressTimes(model(name, snapshot, opts));
const t = (lang) => (k) => (I18N[lang][k] !== undefined ? I18N[lang][k] : k);
const render = (name, over, lang) => renderProgress(model(name), Object.assign({ t: t(lang || 'uk'), esc, safeHref,
  now: fx(name).opts.now, updatedAt: fx(name).opts.now, iconSrc: 'icon.png', talkId: fx(name).snapshot.talkId },
fx(name).view, over));
const stops = (h) => h.match(/<li class="add-thread__stop[^"]*"[^>]*>.*?<\/li>/g);
const totals = (h) => (/<p class="add-progress__totals">(.*?)<\/p>/.exec(h) || [])[1] || null;

const PR_AT = at('09:59:59');
const EN_END = at('10:29:00');

describe('progressTimes: the time to add the talk', () => {
  it('runs from the PR\'s creation while the EN check has no verdict', () => {
    assert.deepStrictEqual(times('whisper').total, { since: PR_AT });
    assert.deepStrictEqual(times('stage2').total, { since: PR_AT });
  });

  it('stops at the EN verdict', () => {
    assert.deepStrictEqual(times('attention').total, { ms: EN_END - PR_AT });
    assert.deepStrictEqual(times('pipeline_offer').total, { ms: EN_END - PR_AT });
  });

  it('stops at a verdict of nothing to check too', () => {
    const s = fx('attention').snapshot;
    const nothing = Object.assign({}, s, { talk: Object.assign({}, s.talk, { videos: [] }) });
    const m = model('attention', nothing);
    assert.strictEqual(m.stages[3].textKey, 'add_progress.en.nothing');
    assert.strictEqual(m.stages[3].endedAt, EN_END);
    assert.deepStrictEqual(progressTimes(m).total, { ms: EN_END - PR_AT });
  });

  it('is not there before the PR exists, nor where the view ended without a verdict', () => {
    assert.strictEqual(progressTimes(deriveStages(null, { creating: 'branch' })).total, null);
    const closed = Object.assign({}, fx('failed').snapshot, {
      pull: Object.assign({}, fx('failed').snapshot.pull, { state: 'closed' }) });
    const m = model('failed', closed);
    assert.strictEqual(m.terminal, true);
    assert.strictEqual(progressTimes(m).total, null);
  });

  it('keeps running past a setup that failed and may still be fixed', () => {
    assert.deepStrictEqual(times('failed').total, { since: PR_AT });
  });
});

describe('progressTimes: with the pipeline', () => {
  it('is not there until a run exists', () => {
    assert.strictEqual(times('pipeline_offer').withPipeline, null);
    assert.strictEqual(times('pipeline_early').withPipeline, null);
    assert.strictEqual(times('whisper').withPipeline, null);
  });

  it('adds the run\'s own time to the time up to the verdict, leaving the wait between them out', () => {
    const run = at('11:31:00') - at('10:40:00');
    assert.deepStrictEqual(times('pipeline_done').withPipeline, { ms: (EN_END - PR_AT) + run });
  });

  it('runs while the run goes, from a start shifted by the time up to the verdict', () => {
    const w = times('pipeline_running').withPipeline;
    assert.deepStrictEqual(w, { since: at('10:40:00') - (EN_END - PR_AT) });
    assert.strictEqual(fx('pipeline_running').opts.now - w.since, (EN_END - PR_AT) + (at('11:02:00') - at('10:40:00')));
  });

  it('a run begun before the verdict counts the wall clock from the PR, nothing twice', () => {
    assert.deepStrictEqual(times('pipeline_overlap').withPipeline, { ms: at('11:00:00') - PR_AT });
  });

  it('a run going while the EN check has no verdict yet leaves only the time to add the talk', () => {
    const s = Object.assign({}, fx('pipeline_early').snapshot, {
      pipelineRun: Object.assign({}, fx('pipeline_running').snapshot.pipelineRun, { created_at: '2026-12-06T10:20:00Z' }) });
    const m = model('pipeline_early', s);
    assert.strictEqual(m.stages[4].state, 'running');
    const r = progressTimes(m);
    assert.deepStrictEqual(r.total, { since: PR_AT });
    assert.strictEqual(r.withPipeline, null);
  });

  it('a run this tab just started counts from the moment it was sent', () => {
    const since = at('10:31:00');
    const m = model('pipeline_offer', null, { now: at('10:31:30'), dispatched: { since, after: 0,
      run: { id: 0, status: 'queued', conclusion: null, html_url: '' } } });
    assert.strictEqual(m.stages[4].state, 'running');
    assert.deepStrictEqual(progressTimes(m).withPipeline, { since: since - (EN_END - PR_AT) });
  });
});

describe('progressTimes: the wait between the verdict and the run', () => {
  it('is the time from the verdict to a start made by hand', () => {
    assert.deepStrictEqual(times('pipeline_running').gap, { ms: at('10:40:00') - EN_END });
    assert.deepStrictEqual(times('pipeline_done').gap, { ms: at('10:40:00') - EN_END });
  });

  it('runs from the verdict while the start is on offer', () => {
    assert.deepStrictEqual(times('pipeline_offer').gap, { since: EN_END });
  });

  it('is not there for a start within the page\'s own lag after the verdict', () => {
    assert.strictEqual(times('pipeline_auto_fired').gap, null);
  });

  it('is not there for a run begun before the verdict, nor before there is one', () => {
    assert.strictEqual(times('pipeline_overlap').gap, null);
    assert.strictEqual(times('pipeline_early').gap, null);
    assert.strictEqual(times('pipeline_autostart').gap, null);
  });

  it('is not there without a pipeline stage', () => {
    assert.strictEqual(times('attention').gap, null);
  });
});

describe('renderProgress: the totals line', () => {
  it('sits right under the thread and ticks from the PR while the check runs', () => {
    const h = render('whisper');
    assert.match(h, /<\/ol><p class="add-progress__totals">/);
    const line = totals(h);
    assert.ok(line.includes(I18N.uk['add_progress.total.label']), line);
    assert.ok(line.includes('data-since="' + PR_AT + '"'), line);
    assert.ok(line.includes('>' + formatDuration(fx('whisper').opts.now - PR_AT) + '<'), line);
    assert.ok(!line.includes(I18N.uk['add_progress.total.with_pipeline']), line);
  });

  it('stands still at the verdict', () => {
    const line = totals(render('attention'));
    assert.ok(!line.includes('data-since'), line);
    assert.ok(line.includes('>' + formatDuration(EN_END - PR_AT) + '<'), line);
  });

  it('says the time with the pipeline once a run exists, ticking while it goes', () => {
    const line = totals(render('pipeline_running'));
    assert.ok(line.includes(I18N.uk['add_progress.total.with_pipeline']), line);
    assert.strictEqual((line.match(/data-since=/g) || []).length, 1, line);
    const done = totals(render('pipeline_done'));
    assert.ok(done.includes('>' + formatDuration((EN_END - PR_AT) + (at('11:31:00') - at('10:40:00'))) + '<'), done);
  });

  it('is not drawn where there is nothing to count', () => {
    const creating = renderProgress(deriveStages(null, { creating: 'pr' }), { t: t('uk'), esc, safeHref, now: 0,
      updatedAt: 0, iconSrc: 'icon.png' });
    assert.strictEqual(totals(creating), null);
  });

  it('replaces the footer\'s "it all took": the same time is not said twice', () => {
    const h = render('attention');
    assert.ok(!/<p class="add-progress__note">[^<]*29:01/.test(h), h);
  });

  it('draws the same at any time once the clocks are set aside: a poll that changes nothing redraws nothing', () => {
    for (const name of ['whisper', 'pipeline_offer', 'pipeline_running']) {
      assert.strictEqual(render(name, { now: 0, updatedAt: 0 }), render(name, { now: 0, updatedAt: 0 }), name);
      const a = render(name, { now: 0, updatedAt: 0 });
      const b = render(name, { now: fx(name).opts.now + 61000, updatedAt: 0 });
      assert.strictEqual(a.replace(/>[\d:]+</g, '><'), b.replace(/>[\d:]+</g, '><'), name);
    }
  });

  it('reads in English too', () => {
    const line = totals(render('pipeline_done', {}, 'en'));
    assert.ok(line.includes(I18N.en['add_progress.total.label']) && line.includes(I18N.en['add_progress.total.with_pipeline']), line);
  });
});

describe('renderProgress: the wait above the connector into the pipeline', () => {
  const gapOf = (h) => (/<span class="add-thread__gap">(.*?)<\/span><\/span>/.exec(stops(h)[4]) || [])[0] || null;

  it('says a start by hand\'s wait in the pipeline stop', () => {
    const g = gapOf(render('pipeline_running'));
    assert.ok(g && g.includes(I18N.uk['add_progress.gap']), g);
    assert.ok(g.includes('>' + formatDuration(at('10:40:00') - EN_END) + '<'), g);
    assert.ok(!g.includes('data-since'), g);
  });

  it('ticks from the verdict while the start waits', () => {
    const g = gapOf(render('pipeline_offer'));
    assert.ok(g && g.includes('data-since="' + EN_END + '"'), g);
  });

  it('is not drawn for an auto-start the open page fired at the verdict', () => {
    assert.strictEqual(gapOf(render('pipeline_auto_fired')), null);
  });

  it('ticks on while a stored choice waits to fire: a page reopened long after the verdict was a wait', () => {
    const intent = { autostart: { values: { talk_id: fx('pipeline_offer').snapshot.talkId, model: 'm' } } };
    const g = gapOf(render('pipeline_offer', intent));
    assert.ok(g && g.includes('data-since="' + EN_END + '"'), g);
  });

  it('only one stop carries it', () => {
    assert.strictEqual((render('pipeline_running').match(/class="add-thread__gap"/g) || []).length, 1);
  });
});

describe('renderProgress: a planned start draws its connector solid', () => {
  const planned = (h) => stops(h)[4].includes('add-thread__stop--planned');

  it('while the EN check runs, in the neutral colour (not lit)', () => {
    const stop = stops(render('pipeline_autostart'))[4];
    assert.ok(stop.includes('add-thread__stop--planned'), stop);
    assert.ok(!stop.includes('add-thread__stop--lit'), stop);
  });

  it('from the setup on, while the stage waits for the merge', () => {
    assert.ok(planned(render('pipeline_autostart_setup')));
  });

  it('lit as usual once the verdict is there and the stored start is about to fire', () => {
    const intent = { autostart: { values: { talk_id: fx('pipeline_offer').snapshot.talkId, model: 'm' } } };
    const stop = stops(render('pipeline_offer', intent))[4];
    assert.ok(stop.includes('add-thread__stop--planned') && stop.includes('add-thread__stop--lit'), stop);
  });

  it('not without a choice, nor once the run exists', () => {
    assert.ok(!planned(render('pipeline_early')));
    assert.ok(!planned(render('pipeline_offer')));
    assert.ok(!planned(render('pipeline_running', { autostart: { values: { model: 'm' } } })));
  });
});

// ── Review round 1 ─────────────────────────────────────────────────────────
const { fetchProgressSnapshot } = require('../site/js/add_progress');
const yaml = require('../site/js/vendor/js-yaml.min.js');

const iso = (hm) => '2026-12-06T' + hm + 'Z';
const pipeRun = (id, over) => Object.assign({ id, html_url: 'https://github.com/x/actions/runs/' + id, status: 'completed',
  conclusion: 'success', created_at: iso('10:40:00'), updated_at: iso('10:50:00'), head_sha: 'main4' }, over);
const operatorWith = (over) => Object.assign({}, fx('pipeline_offer').snapshot, over);

describe('the EN verdict\'s time', () => {
  // Every publish of the check rewrites the record from main as it is then:
  // an edit to any EN input, made any time later, is a write too.
  const noWhisper = (over) => Object.assign({}, fx('attention').snapshot, { checkJobs: [] }, over);
  const verdictAt = (name, s, opts) => model(name, s, opts).stages[3].endedAt;

  it('is the first write since the merge: a talk opened again long after, its sources edited since', () => {
    const s = noWhisper({ recordWrites: ['2026-12-09T12:30:00Z', iso('11:00:00'), iso('10:20:00')] });
    assert.strictEqual(verdictAt('attention', s, { now: Date.parse('2026-12-09T13:00:00Z') }), at('10:20:00'));
    const m = model('attention', s, { now: Date.parse('2026-12-09T13:00:00Z') });
    assert.deepStrictEqual(progressTimes(m).total, { ms: at('10:20:00') - PR_AT });
  });

  it('is the same before and after the EN sources were fixed following an "attention" verdict', () => {
    const op = (over) => operatorWith(Object.assign({ checkJobs: [] }, over));
    const live = model('pipeline_offer', op({ recordWrites: [iso('10:29:30')],
      record: Object.assign({}, fx('pipeline_offer').snapshot.record, { verdict: 'attention' }) }));
    const reloaded = model('pipeline_offer', op({ recordWrites: [iso('11:15:00'), iso('10:29:30')] }),
      { now: at('11:20:00') });
    assert.strictEqual(live.stages[3].endedAt, at('10:29:30'));
    assert.strictEqual(reloaded.stages[3].endedAt, at('10:29:30'));
    assert.deepStrictEqual(progressTimes(reloaded), progressTimes(live));
  });

  // A whisper talk (the merge's run had its whisper jobs; the fixture's ends at
  // 10:29:00): the verdict is the first write once the whisper was on main.
  const whisperTalk = (over) => Object.assign({}, fx('attention').snapshot, over);
  const DELIVERED = '2026-12-20T09:00:00Z';

  describe('with the bot token: the whisper merges while the run waits, the run\'s own last write has it', () => {
    const live = whisperTalk({ whisperLanded: iso('10:25:00'), recordWrites: [iso('10:28:30'), iso('10:15:00')] });
    const reloaded = whisperTalk({ whisperLanded: iso('10:25:00'),
      recordWrites: [DELIVERED, iso('10:28:30'), iso('10:15:00')] });

    it('is that write, not the delivery noted in meta.yaml weeks later', () => {
      assert.strictEqual(verdictAt('attention', live), at('10:28:30'));
      assert.strictEqual(verdictAt('attention', reloaded, { now: Date.parse('2026-12-20T10:00:00Z') }), at('10:28:30'));
    });

    it('is the same live and on a reload', () => {
      assert.deepStrictEqual(progressTimes(model('attention', reloaded, { now: Date.parse('2026-12-20T10:00:00Z') })),
        progressTimes(model('attention', live)));
    });
  });

  describe('without it: the whisper PR waits for a person and merges after the run', () => {
    const live = whisperTalk({ whisperLanded: iso('10:45:00'),
      recordWrites: [iso('10:50:00'), iso('10:28:30'), iso('10:15:00')] });
    const reloaded = whisperTalk({ whisperLanded: iso('10:45:00'),
      recordWrites: [DELIVERED, iso('10:50:00'), iso('10:28:30'), iso('10:15:00')] });

    it('is the write the merge brought, not the run\'s "no whisper" before it nor the delivery after', () => {
      assert.strictEqual(verdictAt('attention', live, { now: at('10:55:00') }), at('10:50:00'));
      assert.strictEqual(verdictAt('attention', reloaded, { now: Date.parse('2026-12-20T10:00:00Z') }), at('10:50:00'));
    });

    it('is the same live and on a reload', () => {
      assert.deepStrictEqual(progressTimes(model('attention', reloaded, { now: Date.parse('2026-12-20T10:00:00Z') })),
        progressTimes(model('attention', live, { now: at('10:55:00') })));
    });
  });

  it('a write in the second the whisper landed already has it', () => {
    const s = whisperTalk({ whisperLanded: iso('10:40:00'), recordWrites: [iso('10:41:00'), iso('10:40:00'), iso('10:20:00')] });
    assert.strictEqual(verdictAt('attention', s, { now: at('10:50:00') }), at('10:40:00'));
  });

  it('a pipeline started early changes nothing: an interim write before the whisper landed is not the verdict', () => {
    const s = operatorWith({ whisperLanded: iso('10:38:00'),
      pipelineRun: pipeRun(14, { conclusion: 'failure', created_at: iso('10:10:00'), updated_at: iso('10:35:00') }),
      recordWrites: [iso('12:00:00'), iso('10:40:00'), iso('10:29:00'), iso('10:15:00')] });
    const m = model('pipeline_offer', s, { now: at('10:45:00') });
    assert.strictEqual(m.stages[3].endedAt, at('10:40:00'));
  });

  it('is the check run\'s end while when the whisper landed is unknown, or no write came after it', () => {
    assert.strictEqual(verdictAt('attention', whisperTalk({ recordWrites: [iso('10:40:00'), iso('10:20:00')] })), EN_END);
    assert.strictEqual(verdictAt('attention', whisperTalk({ whisperLanded: iso('10:45:00'),
      recordWrites: [iso('10:40:00'), iso('10:20:00')] })), EN_END);
  });

  it('is the check run\'s end when no write is known', () => {
    assert.strictEqual(verdictAt('attention', fx('attention').snapshot), EN_END);
    assert.strictEqual(verdictAt('attention', Object.assign({}, fx('attention').snapshot, { recordWrites: [] })), EN_END);
  });

  it('is the first write when no check run was found', () => {
    const s = operatorWith({ checkRun: null, recordWrites: [iso('12:00:00'), iso('10:29:30')] });
    const m = model('pipeline_offer', s);
    assert.strictEqual(m.verdict, 'clean');
    assert.deepStrictEqual(progressTimes(m).total, { ms: at('10:29:30') - PR_AT });
  });

  it('unknown, with no check run and no write: the time to add the talk is not drawn, nor left ticking', () => {
    const m = model('pipeline_offer', operatorWith({ checkRun: null }));
    assert.strictEqual(m.verdict, 'clean');
    assert.strictEqual(progressTimes(m).total, null);
  });
});

describe('progressTimes: the run the pipeline stop shows', () => {
  const TO_VERDICT = EN_END - PR_AT;
  const withRuns = (runs, over) => operatorWith(Object.assign({ pipelineRun: runs[0] }, over));

  it('a run that began and ended before the verdict adds nothing: never less than the time to add the talk', () => {
    const early = pipeRun(14, { conclusion: 'failure', created_at: iso('10:10:00'), updated_at: iso('10:20:00') });
    const r = progressTimes(model('pipeline_offer', withRuns([early])));
    assert.deepStrictEqual(r.withPipeline, { ms: TO_VERDICT });
    assert.strictEqual(r.gap, null);
  });

  it('a run going since before the verdict counts the wall clock from the PR', () => {
    const going = pipeRun(14, { status: 'in_progress', conclusion: null, created_at: iso('10:20:00') });
    assert.deepStrictEqual(progressTimes(model('pipeline_offer', withRuns([going]))).withPipeline, { since: PR_AT });
  });

  it('started again, only the latest run counts: the one before it falls inside the wait', () => {
    const first = pipeRun(14, { conclusion: 'failure' });
    const again = pipeRun(15, { created_at: iso('11:40:00'), updated_at: iso('11:50:00') });
    const r = progressTimes(model('pipeline_offer', withRuns([again, first])));
    assert.deepStrictEqual(r.gap, { ms: at('11:40:00') - EN_END });
    assert.deepStrictEqual(r.withPipeline, { ms: TO_VERDICT + 10 * 60000 });
  });

  it('a run going after a failed one ticks from its own start', () => {
    const first = pipeRun(14, { conclusion: 'failure' });
    const again = pipeRun(15, { status: 'in_progress', conclusion: null, created_at: iso('11:40:00') });
    const r = progressTimes(model('pipeline_offer', withRuns([again, first]), { now: at('11:45:00') }));
    assert.deepStrictEqual(r.withPipeline, { since: at('11:40:00') - TO_VERDICT });
  });

  it('a run this tab just sent counts from the moment it was sent, before GitHub lists it', () => {
    const first = pipeRun(14, { conclusion: 'failure' });
    const sent = { since: at('11:00:00'), after: 14, run: { id: 0, status: 'queued', conclusion: null, html_url: '' } };
    const r = progressTimes(model('pipeline_offer', withRuns([first]), { now: at('11:00:30'), dispatched: sent }));
    assert.deepStrictEqual(r.withPipeline, { since: at('11:00:00') - TO_VERDICT });
    assert.deepStrictEqual(r.gap, { ms: at('11:00:00') - EN_END });
  });

  it('a talk whose results are on main with no run listed waits on no one', () => {
    const talk = Object.assign({}, fx('pipeline_offer').snapshot.talk, { _transcriptSha: { en: 't1', uk: 'u1' } });
    const m = model('pipeline_offer', operatorWith({ talk, talkNow: talk }));
    assert.strictEqual(m.stages[4].textKey, 'add_progress.pipeline.present');
    assert.strictEqual(progressTimes(m).gap, null);
    assert.strictEqual(progressTimes(m).withPipeline, null);
  });
});

describe('the wait before an auto-start', () => {
  const autoAfter = (ms) => operatorWith({ pipelineRun: pipeRun(14, { status: 'in_progress', conclusion: null,
    created_at: new Date(EN_END + ms).toISOString() }) });

  it('none for a run 30 s after the verdict: the open page\'s own lag', () => {
    assert.strictEqual(progressTimes(model('pipeline_offer', autoAfter(30000), { now: EN_END + 60000 })).gap, null);
  });

  it('none for a run a minute and a half after it: a poll a minute apart, a throttled tab, the dispatch', () => {
    assert.strictEqual(progressTimes(model('pipeline_offer', autoAfter(90000), { now: EN_END + 120000 })).gap, null);
  });

  it('25:00 for one fired when the page was reopened 25 minutes later: whoever started it, that was a wait', () => {
    const m = model('pipeline_offer', autoAfter(25 * 60000), { now: EN_END + 26 * 60000 });
    assert.deepStrictEqual(progressTimes(m).gap, { ms: 25 * 60000 });
  });
});

describe('fetchProgressSnapshot: when the verdict was written', () => {
  const API = 'https://api.github.com/repos/sy-tools/sy-subtitles';
  const TALK_ID = '2003-12-25_Christmas-Puja';
  const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
  const META = "title: 'Christmas Puja'\ndate: '2003-12-25'\nlanguage: en\nvideos:\n- slug: Talk\n  title: 'Talk'\n";
  const write = (hm) => ({ commit: { committer: { date: iso(hm) } } });
  const PULL = { number: 2107, html_url: 'https://github.com/sy-tools/sy-subtitles/pull/2107',
    state: 'closed', merged: true, merged_at: iso('10:08:00'), merge_commit_sha: 'merge3',
    head: { ref: 'add-talk/' + TALK_ID + '--t--1', sha: 'head2' }, created_at: iso('10:00:00') };
  const whisperJob = (slug) => ({ name: 'whisper (' + TALK_ID + ') / whisper (' + TALK_ID + ', ' + slug + ')',
    status: 'completed', conclusion: 'success', started_at: iso('10:09:00') });
  const landedAt = { A: [write('12:00:00'), write('10:25:00')], B: [write('10:31:00')] };
  const mainCommits = (url) => landedAt[/source%2Fwhisper|source\/whisper/.test(url)
    && decodeURIComponent(url).match(/\/([^/]+)\/source\/whisper\.json/)[1]] || [];
  const routes = (checkStatus, record, writes, jobs) => [
    { match: '/pulls/2107/commits', payload: [{ sha: 'raw1' }, { sha: 'head2' }] },
    { match: '/pulls/2107', payload: PULL },
    { match: '/actions/workflows/new-talk.yml/runs', payload: { workflow_runs: [] } },
    { match: '/actions/workflows/ci.yml/runs', payload: { workflow_runs: [] } },
    { match: '/actions/workflows/source-check.yml/runs', payload: { workflow_runs: [
      pipeRun(9, { head_sha: 'merge3', status: checkStatus, conclusion: checkStatus === 'completed' ? 'success' : null })] } },
    { match: '/actions/runs/9/jobs', payload: { jobs: jobs || [] } },
    { match: '/contents/source-check/', payload: { content: b64(JSON.stringify(record)) } },
    { match: '/commits?sha=state', payload: writes || [write('10:52:00'), write('10:20:00')] },
    { match: '/commits?sha=main', payload: mainCommits },
    { match: '/git/trees/', payload: { tree: [{ path: 'meta.yaml', sha: 'm1', type: 'blob' }] } },
    { match: '/contents/talks/', payload: { content: b64(META) } },
    { match: '/actions/workflows/subtitle-pipeline.yml/runs', payload: { workflow_runs: [] } },
  ];
  const fetchWith = (list, calls) => async (url) => {
    calls.push(url.replace(API, ''));
    const r = list.find((x) => url.includes(x.match));
    if (!r) throw new Error('unrouted: ' + url);
    const payload = typeof r.payload === 'function' ? r.payload(url) : r.payload;
    return new Response(JSON.stringify(payload), { status: r.status || 200, headers: { 'Content-Type': 'application/json' } });
  };
  const read = (list, calls, deps) => fetchProgressSnapshot(API, 'gho_x', TALK_ID, 2107,
    Object.assign({ fetchImpl: fetchWith(list, calls), parseYaml: yaml.load, pipeline: true }, deps));
  const CLEAN = { verdict: 'clean', inputs: {} };
  const asked = (calls) => calls.filter((u) => u.startsWith('/commits?'));

  it('asks the state branch when the record was written, since the merge, once the check run is over', async () => {
    const calls = [];
    const snap = await read(routes('completed', CLEAN), calls);
    const url = asked(calls)[0];
    assert.ok(url && url.includes('sha=state') && url.includes('path=' + encodeURIComponent('source-check/' + TALK_ID + '.json'))
      && url.includes('since=' + encodeURIComponent(iso('10:08:00'))), url);
    assert.deepStrictEqual(snap.recordWrites, [iso('10:52:00'), iso('10:20:00')]);
  });

  it('does not ask while the check run goes, nor for a record with no verdict', async () => {
    for (const [status, record] of [['in_progress', CLEAN], ['completed', { inputs: {} }]]) {
      const calls = [];
      const snap = await read(routes(status, record), calls);
      assert.deepStrictEqual(asked(calls), [], status);
      assert.strictEqual(snap.recordWrites, null, status);
    }
  });

  it('reads on to the oldest writes when a page comes back full: the first write is on the last page', async () => {
    const calls = [];
    const full = Array.from({ length: 100 }, () => write('11:00:00'));
    const pages = (url) => (/[?&]page=2(&|$)/.test(url) ? [write('10:30:00'), write('10:20:00')] : full);
    const snap = await read(routes('completed', CLEAN, pages), calls);
    assert.strictEqual(asked(calls).length, 2);
    assert.strictEqual(snap.recordWrites.length, 102);
    assert.strictEqual(snap.recordWrites[101], iso('10:20:00'));
  });

  it('a failed ask does not fail the poll, and is asked once more at the next one', async () => {
    const failing = routes('completed', CLEAN).map((r) => (r.match === '/commits?sha=state'
      ? { match: r.match, status: 502, payload: { message: 'Bad gateway' } } : r));
    const calls = [];
    const snap = await read(failing, calls);
    assert.strictEqual(snap.recordWrites, null);
    assert.strictEqual(snap.verdictTimesOwed, true);

    const again = [];
    const next = await read(routes('completed', CLEAN), again, { previous: snap, enSettled: true });
    assert.strictEqual(asked(again).length, 1, 'one ask in the poll, none of the rest of the EN check');
    assert.ok(!again.some((u) => u.startsWith('/actions/workflows/source-check.yml')), again.join('\n'));
    assert.deepStrictEqual(next.recordWrites, [iso('10:52:00'), iso('10:20:00')]);
    assert.ok(!next.verdictTimesOwed);

    const settled = [];
    await read(routes('completed', CLEAN), settled, { previous: next, enSettled: true });
    assert.deepStrictEqual(asked(settled), [], 'once known, not asked again');
  });

  const landing = (calls) => calls.filter((u) => u.startsWith('/commits?sha=main'));

  it('for a whisper talk, asks main when each video\'s whisper landed, and keeps the latest landing', async () => {
    const calls = [];
    const snap = await read(routes('completed', CLEAN, null, [whisperJob('A'), whisperJob('B')]), calls);
    const urls = landing(calls).map(decodeURIComponent);
    assert.deepStrictEqual(urls.map((u) => u.match(/path=([^&]+)/)[1]).sort(),
      ['talks/' + TALK_ID + '/A/source/whisper.json', 'talks/' + TALK_ID + '/B/source/whisper.json']);
    assert.ok(urls.every((u) => u.includes('since=' + iso('10:08:00'))), urls.join('\n'));
    assert.strictEqual(snap.whisperLanded, iso('10:31:00'), 'A first landed at 10:25, B at 10:31');
  });

  it('a video whose whisper has not landed yet leaves the landing unknown', async () => {
    const snap = await read(routes('completed', CLEAN, null, [whisperJob('A'), whisperJob('C')]), []);
    assert.strictEqual(snap.whisperLanded, null);
    assert.ok(!snap.verdictTimesOwed, 'known to be not yet, not a failure');
  });

  it('asks main nothing for a talk that needed no whisper', async () => {
    const calls = [];
    const snap = await read(routes('completed', CLEAN), calls);
    assert.deepStrictEqual(landing(calls), []);
    assert.strictEqual(snap.whisperLanded, null);
  });

  it('a failed ask of the landing is owed like the writes\'', async () => {
    const list = routes('completed', CLEAN, null, [whisperJob('A')]).map((r) => (r.match === '/commits?sha=main'
      ? { match: r.match, status: 503, payload: {} } : r));
    const snap = await read(list, []);
    assert.strictEqual(snap.verdictTimesOwed, true);
    assert.strictEqual(snap.recordWrites, null);
    assert.strictEqual(snap.whisperLanded, null);
  });

  it('reads at most ten pages', async () => {
    const calls = [];
    const full = Array.from({ length: 100 }, () => write('11:00:00'));
    const snap = await read(routes('completed', CLEAN, () => full), calls);
    assert.strictEqual(asked(calls).length, 10);
    assert.strictEqual(snap.recordWrites.length, 1000);
    assert.ok(!snap.verdictTimesOwed);
  });

  it('a page past the first that is not found is a failure, not the end of the list', async () => {
    const full = Array.from({ length: 100 }, () => write('11:00:00'));
    const list = routes('completed', CLEAN, () => full);
    const f = async (url) => (url.includes('/commits?sha=state') && /[?&]page=2(&|$)/.test(url)
      ? new Response('{}', { status: 404, headers: { 'Content-Type': 'application/json' } })
      : fetchWith(list, [])(url));
    const snap = await fetchProgressSnapshot(API, 'gho_x', TALK_ID, 2107, { fetchImpl: f, parseYaml: yaml.load, pipeline: true });
    assert.strictEqual(snap.recordWrites, null);
    assert.strictEqual(snap.verdictTimesOwed, true);
  });

  it('a session that has ended fails the poll as anywhere else', async () => {
    const expired = routes('completed', CLEAN).map((r) => (r.match === '/commits?sha=state'
      ? { match: r.match, status: 401, payload: { message: 'Bad credentials' } } : r));
    await assert.rejects(read(expired, []), (e) => e.status === 401);
  });
});
