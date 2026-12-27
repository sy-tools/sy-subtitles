const { describe, it } = require('node:test');
const assert = require('node:assert');
const { createProgressPoller, PROGRESS_FIXTURES, nextPollMs } = require('../site/js/add_progress');

const NOW = Date.parse('2026-12-06T10:30:00Z');
const settle = () => new Promise((resolve) => setImmediate(resolve));
const fx = (name) => PROGRESS_FIXTURES[name].snapshot;

function world() {
  const w = { asked: [], timers: [], painted: [], failures: [], broken: [], woke: 0, rested: 0, hidden: false,
    operator: false, onFailed: null, paintThrows: null };
  let answered = 0;
  w.io = {
    fetchSnapshot: (deps) => new Promise((resolve, reject) => w.asked.push({ deps, resolve, reject })),
    hasPipeline: () => w.operator,
    now: () => NOW,
    hidden: () => w.hidden,
    asksWhileHidden: () => w.asksWhileHidden,
    setTimer: (fn, ms) => { const timer = { fn, ms, live: true }; w.timers.push(timer); return timer; },
    clearTimer: (timer) => { if (timer) timer.live = false; },
    painted: (poller) => { if (w.paintThrows) throw w.paintThrows; w.painted.push(poller.model); },
    failed: (error, poller) => { w.failures.push(error); if (w.onFailed) w.onFailed(error, poller); },
    broke: (error) => w.broken.push(error),
    woke: () => { w.woke++; },
    rested: () => { w.rested++; },
  };
  w.waiting = () => w.timers.filter((timer) => timer.live);
  w.answer = async (snapshot) => { w.asked[answered++].resolve(snapshot); await settle(); };
  w.fail = async (error) => { w.asked[answered++].reject(error); await settle(); };
  w.fire = async () => { const timer = w.waiting()[0]; timer.live = false; timer.fn(); await settle(); };
  w.poller = createProgressPoller({ talkId: fx('whisper').talkId, pr: 2107, autoMergeRefused: false }, w.io);
  return w;
}

const failedRun = () => Object.assign({}, fx('pipeline_running'),
  { pipelineRun: Object.assign({}, fx('pipeline_running').pipelineRun, { status: 'completed', conclusion: 'failure' }) });

describe('createProgressPoller: one poll', () => {
  it('asks with nothing settled, paints what comes back and books the next poll at the model\'s pace', async () => {
    const w = world();
    w.poller.poll();
    assert.strictEqual(w.asked.length, 1);
    assert.strictEqual(w.asked[0].deps.previous, null);
    assert.strictEqual(w.asked[0].deps.enSettled, false);
    assert.strictEqual(w.asked[0].deps.pipeline, w.io.hasPipeline, 'decided late, by the snapshot');
    await w.answer(fx('whisper'));
    assert.strictEqual(w.painted.length, 1);
    assert.strictEqual(w.poller.model.stages[3].state, 'running');
    assert.strictEqual(w.poller.updatedAt, NOW);
    assert.deepStrictEqual(w.waiting().map((timer) => timer.ms), [nextPollMs(w.poller.model, { sinceStartMs: 0, errors: 0 })]);
    await w.fire();
    assert.strictEqual(w.asked[1].deps.previous, fx('whisper'));
    assert.strictEqual(w.asked[1].deps.enSettled, false, 'the EN check is still going');
  });

  it('rests at a model that has ended', async () => {
    const w = world();
    w.poller.poll();
    await w.answer(fx('attention'));
    assert.strictEqual(w.poller.model.terminal, true);
    assert.deepStrictEqual(w.waiting(), []);
    assert.strictEqual(w.rested, 1);
  });

  it('tells the next snapshot the EN check is settled once the model has its verdict', async () => {
    const w = world();
    w.operator = true;
    w.poller.poll();
    await w.answer(fx('pipeline_offer'));
    assert.strictEqual(w.poller.model.verdict, 'clean');
    await w.fire();
    assert.strictEqual(w.asked[1].deps.enSettled, true);
    assert.strictEqual(w.asked[1].deps.previous, fx('pipeline_offer'));
  });

  it('a tab that is hidden when the timer fires asks only once it is shown', async () => {
    const w = world();
    w.poller.poll();
    await w.answer(fx('whisper'));
    w.hidden = true;
    await w.fire();
    assert.strictEqual(w.asked.length, 1);
    assert.deepStrictEqual(w.waiting(), []);
    w.poller.shown();
    assert.strictEqual(w.asked.length, 1, 'still hidden');
    w.hidden = false;
    w.poller.shown();
    assert.strictEqual(w.asked.length, 2);
    w.poller.shown();
    assert.strictEqual(w.asked.length, 2, 'the held poll is made once');
  });

  it('a hidden tab that has something to do at the next answer goes on asking (a stored auto-start)', async () => {
    const w = world();
    w.poller.poll();
    await w.answer(fx('whisper'));
    w.hidden = true;
    w.asksWhileHidden = true;
    await w.fire();
    assert.strictEqual(w.asked.length, 2, 'asked though hidden');
    await w.answer(fx('whisper'));
    assert.strictEqual(w.waiting().length, 1, 'and the next poll is booked');
    w.asksWhileHidden = false;
    await w.fire();
    assert.strictEqual(w.asked.length, 2, 'nothing to do: held until shown, as ever');
  });

  it('a held poll goes when the page comes to have something to do, though the tab stays hidden', async () => {
    const w = world();
    w.poller.poll();
    await w.answer(fx('whisper'));
    w.hidden = true;
    await w.fire();
    assert.strictEqual(w.asked.length, 1, 'held');
    w.poller.resume();
    assert.strictEqual(w.asked.length, 1, 'nothing to do yet: still held');
    w.asksWhileHidden = true;
    w.poller.resume();
    assert.strictEqual(w.asked.length, 2);
    await w.answer(fx('whisper'));
    w.poller.resume();
    assert.strictEqual(w.asked.length, 2, 'not held any more: nothing to resume');
  });

  it('a poll made by hand while hidden is the held one: showing the tab does not make it again', async () => {
    const w = world();
    w.poller.poll();
    await w.answer(fx('whisper'));
    w.hidden = true;
    await w.fire();
    w.poller.repoll();
    assert.strictEqual(w.asked.length, 2);
    await w.answer(fx('whisper'));
    w.hidden = false;
    w.poller.shown();
    assert.strictEqual(w.asked.length, 2);
  });

  it('stopped, a late answer paints nothing and books nothing', async () => {
    const w = world();
    w.poller.poll();
    w.poller.stop();
    await w.answer(fx('whisper'));
    assert.deepStrictEqual(w.painted, []);
    assert.deepStrictEqual(w.waiting(), []);
    w.poller.poll();
    w.poller.repoll();
    assert.strictEqual(w.asked.length, 1);
    assert.strictEqual(w.woke, 0);
  });
});

describe('createProgressPoller: one poll at a time', () => {
  it('a poll asked for while one is out is not a second request; it follows the first at once', async () => {
    const w = world();
    w.poller.poll();
    w.poller.poll();
    assert.strictEqual(w.asked.length, 1);
    await w.answer(fx('whisper'));
    assert.strictEqual(w.asked.length, 2, 'the owed poll');
    assert.deepStrictEqual(w.waiting(), [], 'and no timer beside it');
    await w.answer(fx('whisper'));
    assert.strictEqual(w.asked.length, 2, 'answered: nothing is owed any more');
    assert.strictEqual(w.waiting().length, 1, 'one chain of polls, not two');
  });

  it('however many are asked for while one is out, one follows it', async () => {
    const w = world();
    w.poller.poll();
    w.poller.repoll();
    w.poller.repoll();
    w.poller.poll();
    assert.strictEqual(w.asked.length, 1);
    await w.answer(fx('whisper'));
    await w.answer(fx('whisper'));
    assert.strictEqual(w.asked.length, 2);
    assert.strictEqual(w.waiting().length, 1);
  });

  it('a poll started by hand takes the place of the one a timer was holding', async () => {
    const w = world();
    w.poller.poll();
    await w.answer(fx('whisper'));
    w.poller.repoll();
    assert.deepStrictEqual(w.waiting(), []);
    await w.answer(fx('whisper'));
    assert.strictEqual(w.waiting().length, 1);
  });
});

describe('createProgressPoller: whose view it is', () => {
  it('a snapshot taken for the other viewer is not painted; the poll is made again at once', async () => {
    const w = world();
    w.poller.poll();
    w.operator = true;
    await w.answer(fx('attention'));
    assert.deepStrictEqual(w.painted, [], 'the four-stage view never shows');
    assert.strictEqual(w.asked.length, 2);
    assert.deepStrictEqual(w.waiting(), []);
    await w.answer(fx('pipeline_offer'));
    assert.strictEqual(w.painted.length, 1);
    assert.strictEqual(w.poller.model.stages.length, 5);
  });

  it('syncRole wakes a finished view when the role turned, and leaves a matching one alone', async () => {
    const w = world();
    w.poller.poll();
    await w.answer(fx('attention'));
    w.poller.syncRole();
    assert.strictEqual(w.asked.length, 1);
    w.operator = true;
    w.poller.syncRole();
    assert.strictEqual(w.asked.length, 2);
    assert.strictEqual(w.woke, 1);
    assert.strictEqual(w.asked[1].deps.enSettled, true, 'the verdict it already has is kept');
  });

  it('syncRole before any snapshot does nothing: the poll that is out decides for itself', () => {
    const w = world();
    w.poller.poll();
    w.operator = true;
    w.poller.syncRole();
    assert.strictEqual(w.asked.length, 1);
    assert.strictEqual(w.poller.owed, false);
  });
});

describe('createProgressPoller: failures', () => {
  it('an ordinary failed poll backs off from the model\'s own pace', async () => {
    const w = world();
    w.poller.poll();
    await w.answer(fx('whisper'));
    const pace = w.waiting()[0].ms;
    await w.fire();
    await w.fail(Object.assign(new Error('boom'), { status: 502 }));
    assert.strictEqual(w.failures.length, 1);
    assert.strictEqual(w.painted.length, 1, 'the last view stays');
    assert.deepStrictEqual(w.waiting().map((timer) => timer.ms), [Math.min(60000, pace * 2)]);
    await w.fire();
    await w.answer(fx('whisper'));
    assert.deepStrictEqual(w.waiting().map((timer) => timer.ms), [pace], 'a good poll clears the back-off');
  });

  it('a poll owed to a finished view is retried after a failure, until it is answered', async () => {
    const w = world();
    w.operator = true;
    w.poller.poll();
    await w.answer(failedRun());
    assert.strictEqual(w.poller.model.terminal, true);
    assert.strictEqual(w.rested, 1);
    w.poller.repoll();
    assert.strictEqual(w.woke, 1);
    await w.fail(new Error('offline'));
    assert.deepStrictEqual(w.waiting().map((timer) => timer.ms), [nextPollMs(null, { sinceStartMs: 0, errors: 1 })],
      'the finished model would have booked nothing');
    await w.fire();
    await w.fail(new Error('offline'));
    assert.strictEqual(w.waiting().length, 1, 'still owed after a second failure');
    await w.fire();
    await w.answer(failedRun());
    assert.strictEqual(w.asked.length, 4, 'answered once: no poll on top');
    assert.deepStrictEqual(w.waiting(), []);
    assert.strictEqual(w.rested, 2);
  });

  it('a view that throws while painting is reported and does not end the polling', async () => {
    const w = world();
    w.paintThrows = new Error('render');
    w.poller.poll();
    await w.answer(fx('whisper'));
    assert.deepStrictEqual(w.broken, [w.paintThrows]);
    assert.deepStrictEqual(w.failures, [], 'GitHub did answer');
    assert.strictEqual(w.waiting().length, 1);
    w.paintThrows = null;
    await w.fire();
    await w.answer(fx('whisper'));
    assert.strictEqual(w.painted.length, 1);
  });

  it('a failure handler that stops the view ends the polling', async () => {
    const w = world();
    w.onFailed = (error, poller) => poller.stop();
    w.poller.poll();
    await w.fail(Object.assign(new Error('Bad credentials'), { status: 401 }));
    assert.deepStrictEqual(w.waiting(), []);
    assert.strictEqual(w.rested, 0);
  });
});

describe('createProgressPoller: a run the view started', () => {
  const sent = () => ({ since: NOW, after: 0, run: { id: 0, status: 'queued', conclusion: null, html_url: '' } });

  it('shows at once, wakes the finished view and asks GitHub again', async () => {
    const w = world();
    w.operator = true;
    w.poller.poll();
    await w.answer(failedRun());
    w.poller.started(sent());
    assert.strictEqual(w.painted.length, 2);
    assert.strictEqual(w.poller.model.stages[4].textKey, 'add_progress.pipeline.queued');
    assert.strictEqual(w.woke, 1);
    assert.strictEqual(w.asked.length, 2);
  });

  it('remembers the run it was showing, so that run answering again does not end the view', async () => {
    const w = world();
    w.operator = true;
    w.poller.poll();
    const shown = failedRun();
    shown.pipelineRun = Object.assign({}, shown.pipelineRun, { created_at: new Date(NOW - 30000).toISOString() });
    await w.answer(shown);
    w.poller.started(sent());
    assert.strictEqual(w.poller.dispatched.after, shown.pipelineRun.id);
    await w.answer(shown);
    assert.strictEqual(w.poller.model.stages[4].state, 'running');
    assert.strictEqual(w.poller.model.terminal, false);
    assert.strictEqual(w.waiting().length, 1, 'and it keeps asking');
  });

  it('a dialog that started nothing costs one poll and repaints nothing', async () => {
    const w = world();
    w.operator = true;
    w.poller.poll();
    await w.answer(fx('pipeline_offer'));
    w.poller.started(undefined);
    assert.strictEqual(w.painted.length, 1);
    assert.strictEqual(w.asked.length, 2);
  });
});

describe('createProgressPoller: the talk the next start reads', () => {
  it('is the one on main now, where the snapshot has read it again', async () => {
    const w = world();
    w.operator = true;
    assert.strictEqual(w.poller.pipelineTalk(), null);
    w.poller.poll();
    const now = Object.assign({}, fx('pipeline_offer').talk, { _whisperSha: {} });
    await w.answer(Object.assign({}, fx('pipeline_offer'), { talkNow: now }));
    assert.strictEqual(w.poller.pipelineTalk(), now);
  });
});
