const { describe, it } = require('node:test');
const assert = require('node:assert');
const {
  deriveStages, renderProgress, PROGRESS_FIXTURES, PROGRESS_STRING_KEYS,
  autoStartAction, autoStartKey, readAutoStart, saveAutoStart, takeAutoStart, dropAutoStart,
  autoStartPayload, autoStartSummary,
} = require('../site/js/add_progress');
const { buildPipelineInputs, dispatchInputsFromDoc } = require('../site/js/pipeline_dispatch');
const { I18N } = require('../site/js/i18n_strings');
const { esc, safeHref } = require('../site/js/html_escape');
const yaml = require('../site/js/vendor/js-yaml.min.js');
const fs = require('node:fs');
const path = require('node:path');

const fx = (name) => PROGRESS_FIXTURES[name];
const TALK = fx('pipeline_offer').snapshot.talkId;
const PR = 2107;
const ME = 11644864;
const SOMEONE_ELSE = 42;
const model = (snapshot, opts) => deriveStages(snapshot, Object.assign({ now: fx('pipeline_offer').opts.now }, opts));
const withRecord = (verdict) => {
  const s = fx('pipeline_offer').snapshot;
  return Object.assign({}, s, { record: Object.assign({}, s.record, { verdict }) });
};
const INPUTS = dispatchInputsFromDoc(yaml.load(fs.readFileSync(
  path.join(__dirname, '..', '.github', 'workflows', 'subtitle-pipeline.yml'), 'utf8')));
const CHOSEN = { talk_id: TALK, whisper: true, translate: true, review: false, build: true, timing_source: 'auto',
  dry_run: false, model: 'claude-fable-5-2', build_model: 'same-as-model', oauth_token: 'default', review_issue: true };

function memoryStorage() {
  const data = {};
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; },
  };
}

describe('autoStartAction: when a stored auto-start fires', () => {
  const intent = { values: CHOSEN };

  it('fires on every EN verdict, whatever it is', () => {
    for (const verdict of ['clean', 'attention', 'failed']) {
      const m = model(withRecord(verdict));
      assert.strictEqual(m.verdict, verdict);
      assert.strictEqual(autoStartAction(m, intent), 'fire', verdict);
    }
    const nothing = Object.assign({}, fx('pipeline_offer').snapshot, {
      talk: Object.assign({}, fx('pipeline_offer').snapshot.talk, { videos: [] }), record: null });
    assert.strictEqual(model(nothing).verdict, 'nothing');
    assert.strictEqual(autoStartAction(model(nothing), intent), 'fire', 'nothing to check is a verdict too');
  });

  it('waits while the EN check has no verdict', () => {
    assert.strictEqual(autoStartAction(model(fx('pipeline_early').snapshot), intent), null);
  });

  it('waits before the merge: there is no talk on main to run for', () => {
    const before = model(Object.assign({}, fx('stage2').snapshot, { pipeline: true }));
    assert.strictEqual(before.stages[4].state, 'waiting');
    assert.strictEqual(autoStartAction(before, intent), null);
  });

  it('waits in a view without the pipeline stage: the roles may not have landed yet', () => {
    assert.strictEqual(autoStartAction(model(fx('attention').snapshot), intent), null);
  });

  it('is dropped once a run exists for the talk, however it was started', () => {
    assert.strictEqual(autoStartAction(model(fx('pipeline_running').snapshot), intent), 'drop');
    assert.strictEqual(autoStartAction(model(fx('pipeline_done').snapshot), intent), 'drop');
    const early = fx('pipeline_early').snapshot;
    const failedEarly = Object.assign({}, early, { pipelineRun: Object.assign({}, fx('pipeline_running').snapshot.pipelineRun,
      { status: 'completed', conclusion: 'failure' }) });
    assert.strictEqual(autoStartAction(model(failedEarly), intent), 'drop', 'a run before the verdict counts too');
    const sent = { since: fx('pipeline_offer').opts.now, after: 0, run: { id: 0, status: 'queued', conclusion: null, html_url: '' } };
    assert.strictEqual(autoStartAction(model(fx('pipeline_offer').snapshot, { dispatched: sent }), intent), 'drop');
  });

  it('is dropped when a translation is already on main, or the talk is gone from it', () => {
    const s = fx('pipeline_offer').snapshot;
    const translated = Object.assign({}, s, { talkNow: Object.assign({}, s.talk, { _transcriptSha: { en: 't1', uk: 'u1' } }) });
    assert.strictEqual(autoStartAction(model(translated), intent), 'drop');
    assert.strictEqual(autoStartAction(model(Object.assign({}, s, { talkMissing: true })), intent), 'drop');
  });

  it('nothing stored, nothing to do', () => {
    assert.strictEqual(autoStartAction(model(fx('pipeline_offer').snapshot), null), null);
    assert.strictEqual(autoStartAction(null, intent), null);
  });
});

describe('the stored auto-start: one per talk and PR, on this device', () => {
  it('is saved and read back by talk and PR', () => {
    const s = memoryStorage();
    saveAutoStart(s, TALK, PR, ME, CHOSEN, 1000);
    assert.deepStrictEqual(Object.keys(s.data), [autoStartKey(TALK, PR)]);
    assert.notStrictEqual(autoStartKey(TALK, PR), autoStartKey(TALK, PR + 1));
    assert.deepStrictEqual(readAutoStart(s, TALK, PR, ME), { values: CHOSEN, savedAt: 1000, user: ME });
    assert.strictEqual(readAutoStart(s, TALK, PR + 1, ME), null);
  });

  it('is taken once: the second taker, another tab, finds nothing', () => {
    const s = memoryStorage();
    saveAutoStart(s, TALK, PR, ME, CHOSEN, 1000);
    assert.deepStrictEqual(takeAutoStart(s, TALK, PR, ME).values, CHOSEN);
    assert.strictEqual(takeAutoStart(s, TALK, PR, ME), null);
    assert.deepStrictEqual(s.data, {});
  });

  it('belongs to the operator who chose it: another one signed in this browser neither sees, fires nor spends it', () => {
    const s = memoryStorage();
    saveAutoStart(s, TALK, PR, SOMEONE_ELSE, CHOSEN, 1000);
    assert.strictEqual(readAutoStart(s, TALK, PR, ME), null);
    assert.strictEqual(takeAutoStart(s, TALK, PR, ME), null);
    assert.ok(readAutoStart(s, TALK, PR, SOMEONE_ELSE), 'still there for whom it is');
    assert.strictEqual(readAutoStart(s, TALK, PR, undefined), null, 'nobody signed in owns nothing');
  });

  it('is dropped on demand', () => {
    const s = memoryStorage();
    saveAutoStart(s, TALK, PR, ME, CHOSEN, 1000);
    dropAutoStart(s, TALK, PR);
    assert.strictEqual(readAutoStart(s, TALK, PR, ME), null);
  });

  it('a value that is not a choice is nothing stored, and a storage that throws stores nothing', () => {
    const s = memoryStorage();
    s.setItem(autoStartKey(TALK, PR), '{not json');
    assert.strictEqual(readAutoStart(s, TALK, PR, ME), null);
    s.setItem(autoStartKey(TALK, PR), JSON.stringify({ values: 'x' }));
    assert.strictEqual(readAutoStart(s, TALK, PR, ME), null);
    const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() { throw new Error('denied'); } };
    assert.strictEqual(readAutoStart(broken, TALK, PR, ME), null);
    assert.strictEqual(takeAutoStart(broken, TALK, PR, ME), null);
    assert.strictEqual(saveAutoStart(broken, TALK, PR, ME, CHOSEN, 1), false);
    assert.strictEqual(readAutoStart(null, TALK, PR, ME), null);
  });
});

describe('autoStartPayload: the stored choice, checked against the workflow as it is when it fires', () => {
  it('is what the dialog would have dispatched', () => {
    assert.deepStrictEqual(autoStartPayload(INPUTS, CHOSEN, TALK), buildPipelineInputs(INPUTS, CHOSEN));
  });

  it('an option the workflow no longer has is refused, not replaced', () => {
    assert.throws(() => autoStartPayload(INPUTS, Object.assign({}, CHOSEN, { model: 'claude-retired-1' }), TALK),
      /model: claude-retired-1 is not one of the workflow options/);
  });

  it('an input the workflow no longer has is refused: the choice meant something', () => {
    assert.throws(() => autoStartPayload(INPUTS, Object.assign({}, CHOSEN, { polish: true }), TALK), /polish/);
  });

  it('an input added since the choice takes the workflow default', () => {
    const more = INPUTS.concat([{ name: 'shiny', type: 'boolean', description: '', required: false, default: true }]);
    assert.strictEqual(autoStartPayload(more, CHOSEN, TALK).shiny, 'true');
  });

  it('a choice made for another talk is refused', () => {
    assert.throws(() => autoStartPayload(INPUTS, Object.assign({}, CHOSEN, { talk_id: '2001-01-01_Other' }), TALK), /talk/);
  });
});

describe('autoStartSummary: the stored choice in a line', () => {
  it('names the model and the steps it runs', () => {
    assert.deepStrictEqual(autoStartSummary(CHOSEN), { model: 'claude-fable-5-2', steps: ['whisper', 'translate', 'build'] });
  });
});

describe('renderProgress: the auto-start', () => {
  const t = (k) => (I18N.uk[k] !== undefined ? I18N.uk[k] : k);
  const render = (name, over) => {
    const f = fx(name);
    return renderProgress(deriveStages(f.snapshot, f.opts), Object.assign({ t, esc, safeHref, now: f.opts.now,
      updatedAt: f.opts.now, iconSrc: 'icon.png', talkId: f.snapshot.talkId }, f.view, over));
  };
  const box = (h) => (/<input type="checkbox"[^>]*data-progress-autostart[^>]*>/.exec(h) || [])[0];

  it('is offered while the EN check has no verdict, unchecked, with a key of its own', () => {
    const h = render('pipeline_early');
    assert.ok(box(h), h);
    assert.ok(!/ checked/.test(box(h)));
    assert.ok(box(h).includes('data-focus-key="pipeline:autostart"'));
    assert.ok(h.includes(I18N.uk['add_progress.autostart.label']));
    assert.ok(h.includes(I18N.uk['add_progress.note.leave']), 'nothing pending: the tab can be closed');
  });

  it('checked, it shows the choice, and the footer stops saying the tab can simply be closed', () => {
    const h = render('pipeline_autostart');
    assert.ok(/ checked/.test(box(h)), h);
    assert.ok(h.includes('claude-fable-5-2'));
    assert.ok(h.includes('whisper, translate, build'));
    assert.ok(!h.includes(I18N.uk['add_progress.note.leave']));
    assert.ok(h.includes(I18N.uk['add_progress.note.autostart']));
  });

  it('checked, the footer says only what the label does not', () => {
    const h = render('pipeline_autostart');
    const note = /<p class="add-progress__note">([^<]*)<\/p>/.exec(h)[1];
    assert.strictEqual(note, esc(I18N.uk['add_progress.note.autostart']));
  });

  it('checked while the EN check never started, the footer says it cannot fire yet', () => {
    const f = fx('pipeline_autostart');
    const stalled = Object.assign({}, f.snapshot, { checkRun: null });
    const m = deriveStages(stalled, { now: f.opts.now + 60 * 60 * 1000 });
    assert.strictEqual(m.stages[3].textKey, 'add_progress.en.not_started');
    const h = renderProgress(m, Object.assign({ t, esc, safeHref, now: f.opts.now, updatedAt: f.opts.now, iconSrc: 'icon.png',
      talkId: f.snapshot.talkId }, f.view));
    assert.ok(h.includes(esc(I18N.uk['add_progress.note.autostart_stalled'])), h);
    assert.ok(!h.includes(esc(I18N.uk['add_progress.note.autostart'])));
  });

  it('a problem is said only while the start is on offer: a run that came anyway answers it', () => {
    const problem = { autostartProblem: { key: 'failed', reason: 'x' } };
    assert.ok(!render('pipeline_running', problem).includes('add-autostart__problem'));
    assert.ok(!render('pipeline_done', problem).includes('add-autostart__problem'));
  });

  it('is not offered once the EN check has its verdict: the start button is there', () => {
    assert.strictEqual(box(render('pipeline_offer')), undefined);
    assert.strictEqual(box(render('pipeline_offer', { autostart: { values: { model: 'x' } } })), undefined);
  });

  it('is not offered before the merge, nor while a run goes', () => {
    assert.strictEqual(box(render('stage2')), undefined);
    assert.strictEqual(box(render('pipeline_running')), undefined);
  });

  it('an auto-start that could not run says why on the stage, next to the start', () => {
    const h = render('pipeline_autostart_failed');
    assert.ok(h.includes('class="add-autostart__problem"'), h);
    assert.ok(h.includes('model: claude-retired-1'));
    assert.ok(h.includes('data-progress-run'), 'the manual start stays');
  });

  it('its strings are there in both languages', () => {
    for (const k of ['add_progress.autostart.label', 'add_progress.autostart.chosen', 'add_progress.autostart.failed',
      'add_progress.autostart.refused', 'add_progress.autostart.save', 'add_progress.autostart.unsaved',
      'add_progress.note.autostart', 'add_progress.note.autostart_stalled']) {
      assert.ok(PROGRESS_STRING_KEYS.includes(k), k);
      assert.ok(I18N.uk[k] && I18N.en[k], k);
    }
  });
});
