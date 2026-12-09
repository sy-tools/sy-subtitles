const { describe, it } = require('node:test');
const assert = require('node:assert');
const {
  PIPELINE_WORKFLOW,
  pipelineRef,
  dispatchInputsFromDoc,
  initialValues,
  buildPipelineInputs,
  runTalkId,
  latestRunsByTalk,
  runState,
  isRunActive,
  runIdFromDispatch,
} = require('../site/js/pipeline_dispatch');

function pipelineDocAsJsYamlLoadsIt() {
  return {
    name: 'Subtitle Pipeline',
    on: {
      push: { branches: ['main'] },
      workflow_dispatch: {
        inputs: {
          talk_id: { description: 'Talk directory name', required: true, type: 'string' },
          whisper: { description: 'Run whisper step', type: 'boolean', default: true },
          translate: { description: 'Run translate step', type: 'boolean', default: true },
          dry_run: { description: 'Replay snapshots', type: 'boolean', default: false },
          model: {
            description: 'Claude model',
            type: 'choice',
            options: ['claude-opus-5-5', 'claude-fable-5-1'],
            default: 'claude-opus-5-5',
          },
        },
      },
      workflow_call: { inputs: { talk_id: { type: 'string', required: true } } },
    },
  };
}

describe('pipeline workflow identity', () => {
  it('targets subtitle-pipeline.yml', () => {
    assert.strictEqual(PIPELINE_WORKFLOW, 'subtitle-pipeline.yml');
  });

  it('dispatches on main unless a local stand points elsewhere', () => {
    assert.strictEqual(pipelineRef({}), 'main');
    assert.strictEqual(pipelineRef({ __SY_PIPELINE_REF: 'feat/x' }), 'feat/x');
    assert.strictEqual(pipelineRef({ __SY_PIPELINE_REF: '' }), 'main');
  });
});

describe('dispatchInputsFromDoc', () => {
  it('lists the dispatch inputs in file order with their declared shape', () => {
    const inputs = dispatchInputsFromDoc(pipelineDocAsJsYamlLoadsIt());
    assert.deepStrictEqual(inputs.map((i) => i.name),
      ['talk_id', 'whisper', 'translate', 'dry_run', 'model']);
    assert.deepStrictEqual(inputs[4], {
      name: 'model', type: 'choice', description: 'Claude model',
      required: false, default: 'claude-opus-5-5',
      options: ['claude-opus-5-5', 'claude-fable-5-1'],
    });
    assert.strictEqual(inputs[0].required, true);
    assert.strictEqual(inputs[1].default, true);
  });

  it('reads workflow_call inputs never — only what the form can dispatch', () => {
    const doc = pipelineDocAsJsYamlLoadsIt();
    doc.on.workflow_dispatch.inputs = { talk_id: { type: 'string', required: true } };
    assert.deepStrictEqual(dispatchInputsFromDoc(doc).map((i) => i.name), ['talk_id']);
  });

  it('accepts a YAML 1.1 load, where `on` became the key true', () => {
    const doc = pipelineDocAsJsYamlLoadsIt();
    doc[true] = doc.on;
    delete doc.on;
    assert.strictEqual(dispatchInputsFromDoc(doc).length, 5);
  });

  it('defaults an untyped input to string, as GitHub does', () => {
    const doc = pipelineDocAsJsYamlLoadsIt();
    doc.on.workflow_dispatch.inputs = { talk_id: { required: true } };
    assert.strictEqual(dispatchInputsFromDoc(doc)[0].type, 'string');
  });

  it('refuses a file without workflow_dispatch inputs rather than draw half a form', () => {
    assert.throws(() => dispatchInputsFromDoc({ on: { push: {} } }), /workflow_dispatch/);
    assert.throws(() => dispatchInputsFromDoc(null), /workflow_dispatch/);
  });

  it('refuses an input type the form cannot draw', () => {
    const doc = pipelineDocAsJsYamlLoadsIt();
    doc.on.workflow_dispatch.inputs.env = { type: 'environment' };
    assert.throws(() => dispatchInputsFromDoc(doc), /environment/);
  });

  it('refuses a dispatch form that cannot name the talk', () => {
    const doc = pipelineDocAsJsYamlLoadsIt();
    delete doc.on.workflow_dispatch.inputs.talk_id;
    assert.throws(() => dispatchInputsFromDoc(doc), /talk_id/);
  });
});

describe('initialValues', () => {
  const inputs = dispatchInputsFromDoc(pipelineDocAsJsYamlLoadsIt());

  it('starts from the workflow defaults with the card talk filled in', () => {
    assert.deepStrictEqual(initialValues(inputs, '2001-01-01_X', {}), {
      talk_id: '2001-01-01_X', whisper: true, translate: true, dry_run: false,
      model: 'claude-opus-5-5',
    });
  });

  it('skips whisper when every video already has it', () => {
    assert.strictEqual(initialValues(inputs, '2001-01-01_X', { whisper: true }).whisper, false);
  });

  it('falls back to the first option for a choice without a default', () => {
    const doc = pipelineDocAsJsYamlLoadsIt();
    delete doc.on.workflow_dispatch.inputs.model.default;
    const vals = initialValues(dispatchInputsFromDoc(doc), '2001-01-01_X', {});
    assert.strictEqual(vals.model, 'claude-opus-5-5');
  });
});

describe('buildPipelineInputs', () => {
  const inputs = dispatchInputsFromDoc(pipelineDocAsJsYamlLoadsIt());
  const values = () => initialValues(inputs, '2001-01-01_X', {});

  it('sends every input as a string, booleans spelled the way Actions reads them', () => {
    assert.deepStrictEqual(buildPipelineInputs(inputs, values()), {
      talk_id: '2001-01-01_X', whisper: 'true', translate: 'true', dry_run: 'false',
      model: 'claude-opus-5-5',
    });
  });

  it('rejects a choice the workflow does not offer', () => {
    const v = values();
    v.model = 'gpt';
    assert.throws(() => buildPipelineInputs(inputs, v), /model/);
  });

  it('rejects a talk id the workflow would refuse', () => {
    const v = values();
    v.talk_id = '../etc';
    assert.throws(() => buildPipelineInputs(inputs, v), /talk_id/);
  });

  it('rejects an empty required input', () => {
    const doc = pipelineDocAsJsYamlLoadsIt();
    doc.on.workflow_dispatch.inputs.note = { type: 'string', required: true };
    const ins = dispatchInputsFromDoc(doc);
    const v = initialValues(ins, '2001-01-01_X', {});
    assert.throws(() => buildPipelineInputs(ins, v), /note/);
  });

  it('leaves an empty optional string out, so the workflow default applies', () => {
    const doc = pipelineDocAsJsYamlLoadsIt();
    doc.on.workflow_dispatch.inputs.note = { type: 'string' };
    const ins = dispatchInputsFromDoc(doc);
    const out = buildPipelineInputs(ins, initialValues(ins, '2001-01-01_X', {}));
    assert.ok(!('note' in out));
  });
});

describe('runs', () => {
  const run = (id, title, status, conclusion) => ({
    id, display_title: title, status, conclusion: conclusion || null,
    html_url: 'https://github.com/r/actions/runs/' + id,
  });

  it('reads the talk from the run name', () => {
    assert.strictEqual(runTalkId('2001-01-01_X | whisper translate'), '2001-01-01_X');
    assert.strictEqual(runTalkId('2001-01-01_X |  build'), '2001-01-01_X');
    assert.strictEqual(runTalkId('Subtitle Pipeline'), null);
    assert.strictEqual(runTalkId('auto | whisper'), null);
    assert.strictEqual(runTalkId(null), null);
  });

  it('keeps the newest run per talk (the API lists newest first)', () => {
    const runs = [
      run(3, '2001-01-01_X | build', 'in_progress'),
      run(2, '2002-02-02_Y | whisper', 'completed', 'success'),
      run(1, '2001-01-01_X | whisper', 'completed', 'failure'),
    ];
    const m = latestRunsByTalk(runs);
    assert.strictEqual(m['2001-01-01_X'].id, 3);
    assert.strictEqual(m['2002-02-02_Y'].id, 2);
    assert.strictEqual(Object.keys(m).length, 2);
  });

  it('names the state a person cares about', () => {
    assert.strictEqual(runState(run(1, 'a', 'queued')), 'queued');
    assert.strictEqual(runState(run(1, 'a', 'waiting')), 'queued');
    assert.strictEqual(runState(run(1, 'a', 'pending')), 'queued');
    assert.strictEqual(runState(run(1, 'a', 'in_progress')), 'running');
    assert.strictEqual(runState(run(1, 'a', 'completed', 'success')), 'success');
    assert.strictEqual(runState(run(1, 'a', 'completed', 'cancelled')), 'cancelled');
    assert.strictEqual(runState(run(1, 'a', 'completed', 'skipped')), 'cancelled');
    assert.strictEqual(runState(run(1, 'a', 'completed', 'failure')), 'failure');
    assert.strictEqual(runState(run(1, 'a', 'completed', 'timed_out')), 'failure');
  });

  it('counts queued and running as active, nothing else', () => {
    assert.strictEqual(isRunActive(run(1, 'a', 'queued')), true);
    assert.strictEqual(isRunActive(run(1, 'a', 'in_progress')), true);
    assert.strictEqual(isRunActive(run(1, 'a', 'completed', 'success')), false);
    assert.strictEqual(isRunActive(null), false);
  });

  it('takes the run id from the dispatch response, 0 when it has none', () => {
    assert.strictEqual(runIdFromDispatch({ workflow_run_id: 42, html_url: 'u' }), 42);
    assert.strictEqual(runIdFromDispatch({}), 0);
    assert.strictEqual(runIdFromDispatch(undefined), 0);
  });
});

const { pipelineFormHtml, readPipelineForm } = require('../site/js/pipeline_dispatch');

describe('pipeline form', () => {
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const inputs = dispatchInputsFromDoc(pipelineDocAsJsYamlLoadsIt());
  const values = { ...initialValues(inputs, '2001-01-01_X', { whisper: true }) };

  it('draws one control per input except the talk, which the card already fixes', () => {
    const html = pipelineFormHtml(inputs, values, esc);
    assert.deepStrictEqual([...html.matchAll(/data-pipe-input="([a-z_]+)"/g)].map((m) => m[1]),
      ['whisper', 'translate', 'dry_run', 'model']);
  });

  it('draws booleans as checkboxes holding their current value', () => {
    const html = pipelineFormHtml(inputs, values, esc);
    assert.match(html, /<input type="checkbox" data-pipe-input="translate" checked>/);
    assert.match(html, /<input type="checkbox" data-pipe-input="whisper">/);
  });

  it('draws a choice as a select with the current option selected', () => {
    const html = pipelineFormHtml(inputs, { ...values, model: 'claude-fable-5-1' }, esc);
    assert.match(html, /<option value="claude-fable-5-1" selected>/);
    assert.doesNotMatch(html, /<option value="claude-opus-5-5" selected>/);
  });

  it('escapes the workflow text it shows', () => {
    const doc = pipelineDocAsJsYamlLoadsIt();
    doc.on.workflow_dispatch.inputs.note = { type: 'string', description: '<b>x</b>', default: '"q"' };
    const ins = dispatchInputsFromDoc(doc);
    const html = pipelineFormHtml(ins, initialValues(ins, '2001-01-01_X', {}), esc);
    assert.ok(!html.includes('<b>x</b>'));
    assert.match(html, /value="&quot;q&quot;"/);
  });

  it('reads the controls back into values, keeping the card talk', () => {
    const controls = {
      whisper: { checked: true }, translate: { checked: false }, dry_run: { checked: false },
      model: { value: 'claude-fable-5-1' },
    };
    assert.deepStrictEqual(readPipelineForm(inputs, '2001-01-01_X', (n) => controls[n]), {
      talk_id: '2001-01-01_X', whisper: true, translate: false, dry_run: false,
      model: 'claude-fable-5-1',
    });
  });
});

const { runChipHtml } = require('../site/js/pipeline_dispatch');

describe('runChipHtml', () => {
  const { create } = require('../site/js/i18n_msg');
  const { I18N, PLURALS } = require('../site/js/i18n_strings');
  const i18n = create({ dict: I18N, plurals: PLURALS, lang: 'en', strict: true });
  const label = (state) => i18n.t('pipeline.state.' + state);
  const safe = (u) => (/^https:\/\//.test(u) ? u : '');

  it('links the run and names its state, under the key a language switch redraws it by', () => {
    const html = runChipHtml({ id: 1, status: 'in_progress', html_url: 'https://github.com/r/1' }, label, safe);
    assert.strictEqual(html,
      '<a data-i18n="pipeline.state.running" class="pipe-run pipe-run--running" target="_blank" rel="noopener" href="https://github.com/r/1">running</a>');
  });

  it('draws nothing for a talk with no run', () => {
    assert.strictEqual(runChipHtml(null, label, safe), '');
  });

  it('still names the state when the run link is unusable', () => {
    assert.strictEqual(runChipHtml({ status: 'completed', conclusion: 'failure', html_url: 'javascript:x' },
      label, safe), '<span data-i18n="pipeline.state.failure" class="pipe-run pipe-run--failure">failed</span>');
  });
});

const { withDispatchedRuns, dispatchedRun, DISPATCH_VISIBLE_WITHIN_MS } = require('../site/js/pipeline_dispatch');

describe('withDispatchedRuns', () => {
  const T0 = Date.parse('2026-11-10T10:00:00Z');
  const listedRun = (id, createdAt, status) => ({
    id, status: status || 'in_progress', created_at: createdAt, display_title: '2001-01-01_X | build',
  });
  const dispatched = (id) => ({ '2001-01-01_X': { since: T0, run: { id, status: 'queued', html_url: '' } } });

  it('shows the dispatched run while the list does not have it yet', () => {
    const old = listedRun(5, '2026-11-09T10:00:00Z', 'completed');
    const r = withDispatchedRuns({ '2001-01-01_X': old }, dispatched(9), T0 + 15000);
    assert.strictEqual(r.runs['2001-01-01_X'].id, 9);
    assert.ok(r.dispatched['2001-01-01_X']);
  });

  it('hands over to the listed run once the list catches up', () => {
    const r = withDispatchedRuns({ '2001-01-01_X': listedRun(9, '2026-11-10T10:00:01Z') }, dispatched(9), T0 + 15000);
    assert.strictEqual(r.runs['2001-01-01_X'].status, 'in_progress');
    assert.deepStrictEqual(r.dispatched, {});
  });

  it('without a run id, recognises the run by when it was created', () => {
    const r = withDispatchedRuns({ '2001-01-01_X': listedRun(11, '2026-11-10T10:00:02Z') }, dispatched(0), T0 + 5000);
    assert.strictEqual(r.runs['2001-01-01_X'].id, 11);
    assert.deepStrictEqual(r.dispatched, {});
  });

  it('gives up on a run the list never shows', () => {
    const r = withDispatchedRuns({}, dispatched(0), T0 + DISPATCH_VISIBLE_WITHIN_MS + 1);
    assert.strictEqual(r.runs['2001-01-01_X'], undefined);
    assert.deepStrictEqual(r.dispatched, {});
  });

  it('leaves the other talks as listed', () => {
    const y = { ...listedRun(3, '2026-11-10T09:00:00Z'), display_title: '2002-02-02_Y | build' };
    const r = withDispatchedRuns({ '2002-02-02_Y': y }, dispatched(9), T0 + 1000);
    assert.strictEqual(r.runs['2002-02-02_Y'], y);
  });

  describe('a start sent seconds after the talk\'s previous run, with no run id in the answer', () => {
    const previous = listedRun(5, '2026-11-10T09:59:30Z', 'completed');
    const sent = { '2001-01-01_X': dispatchedRun(null, previous, T0) };

    it('remembers the run that was already listed', () => {
      assert.deepStrictEqual(sent['2001-01-01_X'], {
        since: T0, after: 5, run: { id: 0, status: 'queued', conclusion: null, html_url: '' },
      });
    });
    it('does not take that run for the new one, young as it is', () => {
      const r = withDispatchedRuns({ '2001-01-01_X': previous }, sent, T0 + 5000);
      assert.strictEqual(r.runs['2001-01-01_X'].status, 'queued');
      assert.ok(r.dispatched['2001-01-01_X']);
    });
    it('hands over to any run listed after it', () => {
      const r = withDispatchedRuns({ '2001-01-01_X': listedRun(6, '2026-11-10T10:00:03Z') }, sent, T0 + 5000);
      assert.strictEqual(r.runs['2001-01-01_X'].id, 6);
      assert.deepStrictEqual(r.dispatched, {});
    });
    it('falls back to the listed run once the new one plainly never came', () => {
      const r = withDispatchedRuns({ '2001-01-01_X': previous }, sent, T0 + DISPATCH_VISIBLE_WITHIN_MS + 1);
      assert.strictEqual(r.runs['2001-01-01_X'], previous);
    });
  });

  it('dispatchedRun keeps the id and the link GitHub answered with', () => {
    const d = dispatchedRun({ workflow_run_id: 9, html_url: 'https://github.com/x/actions/runs/9' }, null, T0);
    assert.deepStrictEqual(d, { since: T0, after: 0,
      run: { id: 9, status: 'queued', conclusion: null, html_url: 'https://github.com/x/actions/runs/9' } });
  });
});

describe('createPipelineStarter', () => {
  const { createPipelineStarter } = require('../site/js/pipeline_dispatch');
  const TALK = '2001-01-01_X';
  const T0 = Date.parse('2026-11-10T10:00:00Z');
  const INPUTS = [{ name: 'talk_id', type: 'string' }];
  const failedRun = { id: 5, status: 'completed', conclusion: 'failure' };
  const settle = () => new Promise((resolve) => setImmediate(resolve));

  // runs: what each read of the run list answers, in turn.
  function world(over) {
    const w = Object.assign({ runs: [{}, {}], payload: { talk_id: TALK }, body: null, wanted: true,
      log: [], fetched: [], asked: [], busy: [] }, over);
    let reads = 0;
    const read = (f, what) => f('https://api.github.com/' + what).then(() => w.log.push(what));
    w.io = {
      fetchImpl: (url, init) => {
        w.fetched.push({ url, cache: init && init.cache });
        return w.stall ? new Promise(() => {}) : Promise.resolve({});
      },
      timeoutMs: 50,
      now: () => T0,
      readRuns: (f) => read(f, 'runs').then(() => w.runs[Math.min(reads++, w.runs.length - 1)]),
      readInputs: (f, opts) => { w.inputsFor = opts; return read(f, 'inputs').then(() => INPUTS); },
      ask: (talkId, inputs, stages, opts) => { w.asked.push({ talkId, inputs, stages, opts }); return Promise.resolve(w.payload); },
      dispatch: (payload, f) => read(f, 'dispatch').then(() => w.body),
      refused: (talkId) => w.log.push('refused ' + talkId),
      sent: (talkId, sent) => w.log.push(['sent', talkId, sent]),
      failed: (e) => w.log.push(['failed', e]),
      busy: (talkId, on) => { assert.strictEqual(talkId, TALK); w.busy.push(on); },
    };
    w.start = createPipelineStarter(w.io);
    w.opts = {
      stages: (f) => read(f, 'stages').then(() => ({ whisper: true })),
      wanted: () => w.wanted,
    };
    return w;
  }

  it('every read, before the dialog and after it, goes past the HTTP cache', async () => {
    const w = world();
    await w.start(TALK, w.opts);
    assert.deepStrictEqual(w.fetched.map((f) => f.url.split('/').pop()), ['runs', 'inputs', 'stages', 'runs', 'dispatch']);
    assert.ok(w.fetched.every((f) => f.cache === 'no-store'), JSON.stringify(w.fetched));
  });

  it('opens the dialog with the stages read for this start, and dispatches what it returns', async () => {
    const w = world();
    const sent = await w.start(TALK, w.opts);
    assert.deepStrictEqual(w.asked, [{ talkId: TALK, inputs: INPUTS, stages: { whisper: true }, opts: w.opts }],
      'the dialog is told which start it is (the button pressed gets the focus back from it)');
    assert.deepStrictEqual(w.log.at(-1), ['sent', TALK, sent]);
    assert.deepStrictEqual(w.busy, [true, false]);
  });

  it('a 204 remembers the run the read after the dialog listed for the talk', async () => {
    const w = world({ runs: [{}, { [TALK]: failedRun }] });
    const sent = await w.start(TALK, w.opts);
    assert.deepStrictEqual(sent, { since: T0, after: 5, run: { id: 0, status: 'queued', conclusion: null, html_url: '' } });
  });

  it('a run going for the talk refuses the start before the dialog', async () => {
    const w = world({ runs: [{ [TALK]: { id: 6, status: 'in_progress' } }] });
    assert.strictEqual(await w.start(TALK, w.opts), undefined);
    assert.deepStrictEqual(w.asked, []);
    assert.ok(w.log.includes('refused ' + TALK));
    assert.deepStrictEqual(w.busy, [true, false]);
  });

  it('reads the inputs for the start it is (an auto-start reads them afresh, a dialog may use the page\'s copy)', async () => {
    const w = world();
    await w.start(TALK, w.opts);
    assert.strictEqual(w.inputsFor, w.opts);
  });

  it('a start that is refused or fails also tells the caller that began it, besides the page', async () => {
    const refused = world({ runs: [{ [TALK]: { id: 6, status: 'in_progress' } }] });
    const said = [];
    await refused.start(TALK, Object.assign({}, refused.opts, { refused: () => said.push('refused') }));
    assert.deepStrictEqual(said, ['refused']);
    assert.ok(refused.log.includes('refused ' + TALK), 'the page is told as ever');
    const stalled = world({ stall: true });
    await stalled.start(TALK, Object.assign({}, stalled.opts, { failed: (e) => said.push(e.name) }));
    assert.deepStrictEqual(said, ['refused', 'TimeoutError']);
    assert.strictEqual(stalled.log.at(-1)[0], 'failed');
  });

  it('a run started while the dialog was open refuses the dispatch', async () => {
    const w = world({ runs: [{ [TALK]: failedRun }, { [TALK]: { id: 6, status: 'queued' } }] });
    assert.strictEqual(await w.start(TALK, w.opts), undefined);
    assert.ok(!w.log.includes('dispatch'));
    assert.ok(w.log.includes('refused ' + TALK));
  });

  it('a dismissed dialog dispatches nothing', async () => {
    const w = world({ payload: null });
    assert.strictEqual(await w.start(TALK, w.opts), undefined);
    assert.deepStrictEqual(w.log, ['runs', 'inputs', 'stages']);
  });

  it('no dialog once the start is no longer wanted (the view was left while GitHub answered)', async () => {
    const w = world({ wanted: false });
    assert.strictEqual(await w.start(TALK, w.opts), undefined);
    assert.deepStrictEqual(w.asked, []);
    assert.deepStrictEqual(w.busy, [true, false]);
  });

  it('one start per talk at a time: a second click while the first is under way does nothing', async () => {
    const w = world();
    const first = w.start(TALK, w.opts);
    assert.strictEqual(await w.start(TALK, w.opts), undefined);
    await first;
    assert.strictEqual(w.asked.length, 1);
    assert.deepStrictEqual(w.busy, [true, false]);
  });

  it('a stalled read fails the start at the deadline and lets the next click try again', { timeout: 3000 }, async () => {
    const w = world({ stall: true });
    assert.strictEqual(await w.start(TALK, w.opts), undefined);
    const failure = w.log.find((e) => Array.isArray(e) && e[0] === 'failed');
    assert.strictEqual(failure[1].name, 'TimeoutError');
    assert.deepStrictEqual(w.busy, [true, false]);
    w.stall = false;
    await w.start(TALK, w.opts);
    assert.strictEqual(w.asked.length, 1);
  });

  it('a dialog that throws (a value the workflow refuses) is reported, and the talk is free again', async () => {
    const w = world();
    w.io.ask = () => { throw new Error('whisper: x is not one of the workflow options'); };
    assert.strictEqual(await w.start(TALK, w.opts), undefined);
    assert.strictEqual(w.log.at(-1)[0], 'failed');
    w.io.ask = () => Promise.resolve(null);
    await w.start(TALK, w.opts);
    assert.strictEqual(w.fetched.length, 6, 'read again');
  });

  it('a button that throws as it turns busy is reported, and the talk is free again', async () => {
    const w = world();
    let first = true;
    w.io.busy = (talkId, on) => { if (on && first) { first = false; throw new Error('paint'); } };
    assert.strictEqual(await w.start(TALK, w.opts), undefined);
    assert.strictEqual(w.log.at(-1)[1].message, 'paint');
    await w.start(TALK, w.opts);
    assert.strictEqual(w.asked.length, 1);
  });

  it('a failure report that throws still frees the talk', async () => {
    const w = world({ stall: true });
    w.io.failed = () => { throw new Error('toast'); };
    await assert.rejects(w.start(TALK, w.opts), /toast/);
    assert.deepStrictEqual(w.busy, [true, false]);
    assert.strictEqual(w.start.inFlight(TALK), false);
  });

  it('says which talk has a start under way, for a button drawn while it lasts', async () => {
    const w = world();
    const going = w.start(TALK, w.opts);
    assert.strictEqual(w.start.inFlight(TALK), true);
    assert.strictEqual(w.start.inFlight('2002-02-02_Y'), false);
    await going;
    assert.strictEqual(w.start.inFlight(TALK), false);
  });

  it('a caller whose report throws still frees the talk', async () => {
    const w = world({ runs: [{ [TALK]: { id: 6, status: 'queued' } }] });
    w.io.refused = () => { throw new Error('paint'); };
    await w.start(TALK, w.opts).catch(() => {});
    await settle();
    assert.deepStrictEqual(w.busy, [true, false]);
    w.io.refused = () => {};
    await w.start(TALK, w.opts);
    assert.strictEqual(w.fetched.length, 6);
  });
});
