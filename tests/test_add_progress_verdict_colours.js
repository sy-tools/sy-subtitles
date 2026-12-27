const { describe, it } = require('node:test');
const assert = require('node:assert');
const { deriveStages, renderProgress, progressPageTitle, PROGRESS_FIXTURES } = require('../site/js/add_progress');
const { I18N, PLURALS } = require('../site/js/i18n_strings');
const { create: createI18n } = require('../site/js/i18n_msg');
const { esc, safeHref } = require('../site/js/html_escape');

const fx = (name) => PROGRESS_FIXTURES[name];
const t = createI18n({ dict: I18N, plurals: PLURALS, lang: 'uk', strict: true }).t;
const withVerdict = (name, verdict) => {
  const s = fx(name).snapshot;
  return Object.assign({}, s, { record: Object.assign({}, s.record, { verdict }) });
};
const model = (snapshot, name) => deriveStages(snapshot, fx(name).opts);
const render = (m, name) => renderProgress(m, Object.assign({ t, esc, safeHref, now: fx(name).opts.now,
  updatedAt: fx(name).opts.now, iconSrc: 'icon.png', talkId: fx(name).snapshot.talkId }, fx(name).view));
const stops = (h) => h.match(/<li class="add-thread__stop[^"]*"[^>]*>.*?<\/li>/g);
const nodeOf = (stop) => /<span class="add-thread__node" aria-hidden="true">(.*?)<\/span>/.exec(stop)[1];
const ALERT = nodeOf(stops(render(model(fx('action').snapshot, 'action'), 'action'))[2]);
const CROSS = nodeOf(stops(render(model(fx('failed').snapshot, 'failed'), 'failed'))[1]);

describe('the EN verdict in its colour', () => {
  for (const [verdict, look] of [['attention', { stop: 'verdict-attention', icon: ALERT, focus: 'action' }],
    ['failed', { stop: 'verdict-failed', icon: CROSS, focus: 'failed' }]]) {
    describe(verdict, () => {
      const m = model(withVerdict('attention', verdict), 'attention');
      const h = render(m, 'attention');

      it('is a finished stage that carries its verdict\'s tone', () => {
        assert.strictEqual(m.stages[3].state, 'done');
        assert.strictEqual(m.stages[3].tone, verdict);
      });

      it('marks its stop: node, icon and name', () => {
        const stop = stops(h)[3];
        assert.ok(stop.includes('add-thread__stop--done add-thread__stop--' + look.stop), stop);
        assert.strictEqual(nodeOf(stop), look.icon);
      });

      it('marks its row in the trail', () => {
        assert.ok(new RegExp('<li class="add-trail__row add-trail__row--' + verdict + '">').test(h), h);
      });

      it('is the focus card\'s tone and the tab\'s mark when it is what the page ends on', () => {
        assert.ok(h.includes('class="add-focus add-focus--' + look.focus + '"'), h);
        assert.strictEqual(progressPageTitle(m, 'T'), '! T');
      });

      it('leaves the operator\'s next stop reached and the offer its own tone', () => {
        const op = model(withVerdict('pipeline_offer', verdict), 'pipeline_offer');
        const oh = render(op, 'pipeline_offer');
        assert.ok(stops(oh)[3].includes('add-thread__stop--' + look.stop));
        assert.ok(stops(oh)[4].includes('add-thread__stop--lit'), 'the connector after the EN stop reads as reached');
        assert.ok(oh.includes('class="add-focus add-focus--offer"'));
        assert.strictEqual(progressPageTitle(op, 'T'), '✓ T');
      });
    });
  }

  it('a clean verdict, or nothing to check, stays green', () => {
    for (const verdict of ['clean']) {
      const m = model(withVerdict('attention', verdict), 'attention');
      const h = render(m, 'attention');
      assert.ok(!/verdict-|add-trail__row--/.test(h), verdict);
      assert.ok(h.includes('class="add-focus add-focus--done"'));
      assert.strictEqual(progressPageTitle(m, 'T'), '✓ T');
    }
    const s = fx('attention').snapshot;
    const nothing = model(Object.assign({}, s, { talk: Object.assign({}, s.talk, { videos: [] }), record: null }), 'attention');
    assert.strictEqual(nothing.verdict, 'nothing');
    assert.ok(!/verdict-|add-trail__row--/.test(render(nothing, 'attention')));
  });
});
