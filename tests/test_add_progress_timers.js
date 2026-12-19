const { describe, it } = require('node:test');
const assert = require('node:assert');
const { deriveStages, renderProgress, progressTimes, formatDuration, PROGRESS_FIXTURES } = require('../site/js/add_progress');
const { I18N } = require('../site/js/i18n_strings');
const { esc, safeHref } = require('../site/js/html_escape');

const fx = (name) => PROGRESS_FIXTURES[name];
const at = (iso) => Date.parse('2026-12-06T' + iso + 'Z');
const model = (name, snapshot, opts) => deriveStages(snapshot || fx(name).snapshot, Object.assign({}, fx(name).opts, opts));
const times = (name, snapshot, opts) => progressTimes(model(name, snapshot, opts));
const { create: createI18n } = require('../site/js/i18n_msg');
const { PLURALS } = require('../site/js/i18n_strings');
// The real message layer, strict: a message used as a string throws.
const realT = (lang) => createI18n({ dict: I18N, plurals: PLURALS, lang: lang || 'uk', strict: true }).t;
const t = realT;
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

// ── The verdict's time, and the run the pipeline total counts ──────────────
const { fetchProgressSnapshot } = require('../site/js/add_progress');
const yaml = require('../site/js/vendor/js-yaml.min.js');

const iso = (hm) => '2026-12-06T' + hm + 'Z';
const pipeRun = (id, over) => Object.assign({ id, html_url: 'https://github.com/x/actions/runs/' + id, status: 'completed',
  conclusion: 'success', created_at: iso('10:40:00'), updated_at: iso('10:50:00'), head_sha: 'main4' }, over);
const operatorWith = (over) => Object.assign({}, fx('pipeline_offer').snapshot, over);

describe('the EN verdict\'s time', () => {
  it('is the merge\'s check run\'s end', () => {
    assert.strictEqual(model('attention').stages[3].endedAt, EN_END);
  });

  it('unknown, with no check run: the time to add the talk is not drawn, nor left ticking', () => {
    const m = model('pipeline_offer', operatorWith({ checkRun: null }));
    assert.strictEqual(m.verdict, 'clean');
    assert.strictEqual(progressTimes(m).total, null);
  });

  it('a settled operator page for a whisper talk keeps its clocks from poll to poll: nothing to redraw', async () => {
    const API = 'https://api.github.com/repos/sy-tools/sy-subtitles';
    const first = fx('pipeline_offer').snapshot;
    const calls = [];
    const tree = { tree: [['meta.yaml', 'm1'], ['transcript_en.txt', 't1'], ['Talk/source/en.srt', 'a1'],
      ['Puja/source/en.srt', 'b1'], ['Talk/source/whisper.json', 'wa'], ['Puja/source/whisper.json', 'wb']]
      .map(([path, sha]) => ({ path, sha, type: 'blob' })) };
    const f = async (url) => {
      calls.push(url.replace(API, ''));
      const body = url.includes('/git/trees/main:talks/') ? tree : { workflow_runs: [] };
      return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
    const polls = [first];
    for (let i = 0; i < 2; i++) {
      polls.push(await fetchProgressSnapshot(API, 'gho_x', first.talkId, 2107,
        { fetchImpl: f, parseYaml: yaml.load, previous: Object.assign({ talkNow: first.talk }, polls[i]),
          pipeline: true, enSettled: true }));
    }
    assert.ok(calls.every((u) => /^\/(actions\/workflows\/subtitle-pipeline\.yml\/runs|git\/trees\/main:talks\/)/.test(u)),
      'a settled EN check is not asked again: ' + calls.join('\n'));
    const drawn = polls.map((snap, i) => {
      const m = deriveStages(snap, { now: at('10:30:00') + i * 60000 });
      return { times: progressTimes(m), html: renderProgress(m, Object.assign({ t: t('uk'), esc, safeHref, iconSrc: 'icon.png',
        talkId: first.talkId, now: 0, updatedAt: 0 }, fx('pipeline_offer').view)) };
    });
    assert.deepStrictEqual(drawn[0].times, { total: { ms: EN_END - PR_AT }, withPipeline: null, gap: { since: EN_END } });
    assert.ok(first.checkJobs.some((j) => j.name.indexOf('whisper (') === 0), 'a whisper talk');
    for (const d of drawn.slice(1)) {
      assert.deepStrictEqual(d.times, drawn[0].times);
      assert.strictEqual(d.html, drawn[0].html);
    }
  });
});

describe('progressTimes: the run the pipeline stop shows', () => {
  const TO_VERDICT = EN_END - PR_AT;
  const withRun = (run, over) => operatorWith(Object.assign({ pipelineRun: run }, over));

  it('a run that began and ended before the verdict adds nothing: never less than the time to add the talk', () => {
    const early = pipeRun(14, { conclusion: 'failure', created_at: iso('10:10:00'), updated_at: iso('10:20:00') });
    const r = progressTimes(model('pipeline_offer', withRun(early)));
    assert.deepStrictEqual(r.withPipeline, { ms: TO_VERDICT });
    assert.strictEqual(r.gap, null);
  });

  it('a run going since before the verdict counts the wall clock from the PR', () => {
    const going = pipeRun(14, { status: 'in_progress', conclusion: null, created_at: iso('10:20:00') });
    assert.deepStrictEqual(progressTimes(model('pipeline_offer', withRun(going))).withPipeline, { since: PR_AT });
  });

  it('started again, only the latest run counts (owner\'s call): the time before it, an earlier run included, is the wait', () => {
    const again = pipeRun(15, { created_at: iso('11:40:00'), updated_at: iso('11:50:00') });
    const r = progressTimes(model('pipeline_offer', withRun(again)));
    assert.deepStrictEqual(r.gap, { ms: at('11:40:00') - EN_END });
    assert.deepStrictEqual(r.withPipeline, { ms: TO_VERDICT + 10 * 60000 });
  });

  it('a run going after a failed one ticks from its own start', () => {
    const again = pipeRun(15, { status: 'in_progress', conclusion: null, created_at: iso('11:40:00') });
    const r = progressTimes(model('pipeline_offer', withRun(again), { now: at('11:45:00') }));
    assert.deepStrictEqual(r.withPipeline, { since: at('11:40:00') - TO_VERDICT });
  });

  it('a run this tab just sent counts from the moment it was sent, before GitHub lists it', () => {
    const first = pipeRun(14, { conclusion: 'failure' });
    const sent = { since: at('11:00:00'), after: 14, run: { id: 0, status: 'queued', conclusion: null, html_url: '' } };
    const r = progressTimes(model('pipeline_offer', withRun(first), { now: at('11:00:30'), dispatched: sent }));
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
