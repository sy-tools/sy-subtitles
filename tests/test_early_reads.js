// What the page's first script asks for, while the others are on their way
// (site/js/early_reads.js).
const { test } = require('node:test');
const assert = require('node:assert');

const { createEarlyReads } = require('../site/js/early_reads.js');
const { indexHtml } = require('./spa_sources');

const LIST = 'repo/list.json';
const STATUSES = 'https://raw.githubusercontent.com/acme/widgets/state/review-status.json';

function opened({ deployed = 'a'.repeat(40), hash = '', search = '', kept = null, answer } = {}) {
  const asked = [];
  let whenLoaded = null;
  const win = {
    location: { hostname: 'acme.github.io', pathname: '/widgets/', hash, search },
    document: { querySelector: (selector) => (selector === 'meta[name="sy-deploy-commit"]' ? { content: deployed } : null) },
    localStorage: {
      getItem: (key) => {
        if (kept instanceof Error) throw kept;
        return key === 'sy_tree_cache__main' ? kept : null;
      },
    },
    fetch: (url, init) => {
      asked.push(url);
      return answer ? answer() : Promise.resolve({ url, init, turn: asked.length });
    },
    addEventListener: (type, fn) => { if (type === 'load') whenLoaded = fn; },
  };
  const reads = createEarlyReads(win);
  reads.begin();
  return { reads, asked, load: () => whenLoaded() };
}

test('a first visit asks at once for what its list is drawn from', () => {
  for (const at of [{}, { hash: '#/' }, { search: '?q=puja' }]) {
    assert.deepStrictEqual(opened(at).asked.sort(), [STATUSES, LIST]);
  }
});

test('so does one whose storage cannot be read', () => {
  assert.strictEqual(opened({ kept: new Error('denied') }).asked.length, 2);
});

test('nothing is asked for where the list would not be drawn from it', () => {
  const elsewhere = {
    'a page nobody deployed': { deployed: '' },
    'a list this browser keeps': { kept: '{}' },
    'a talk': { hash: '#/preview/2001-01-01_Test/Video' },
    'another branch': { search: '?branch=fix/some-talk' },
  };
  for (const [what, at] of Object.entries(elsewhere)) assert.deepStrictEqual(opened(at).asked, [], what);
});

test('what was asked for is handed over, not asked for again', async () => {
  const { reads, asked } = opened();
  const [list, statuses] = [await reads.fetch(LIST), await reads.fetch(STATUSES)];
  assert.deepStrictEqual([list.url, list.init.cache], [LIST, 'no-cache']);
  assert.deepStrictEqual([statuses.url, statuses.init.cache], [STATUSES, 'no-store']);
  assert.strictEqual(asked.length, 2);
});

test('it is handed over once: the next one to ask wants a newer answer', async () => {
  const { reads, asked } = opened();
  await reads.fetch(LIST);
  assert.strictEqual((await reads.fetch(LIST, { cache: 'reload' })).init.cache, 'reload');
  assert.strictEqual(asked.length, 3);
});

test('what the first screen left has grown old by the next one', async () => {
  const { reads, load } = opened();
  load();
  assert.strictEqual((await reads.fetch(STATUSES)).turn, 3);
});

test('no script stands before it but the one it needs and the one that must be first', () => {
  // Scripts run in the page's order: behind the large ones it would ask late, and nothing else would show it.
  const scripts = [...indexHtml().matchAll(/<script src="([^"]+)"/g)].map((tag) => tag[1]);
  const before = scripts.slice(0, scripts.indexOf('js/early_reads.js'));
  assert.deepStrictEqual(before, ['js/ui_actions.js', 'js/review_status_source.js']);
});

test('the connection the statuses come over is opened before the page names a file', () => {
  // `crossorigin`, as they are read without credentials: a connection opened
  // with them is another one.
  const html = indexHtml();
  const opened = html.indexOf(`<link rel="preconnect" href="${new URL(STATUSES).origin}" crossorigin>`);
  assert.ok(opened !== -1 && opened < html.indexOf('<link rel="preload"'));
});

test('a failure is for whoever asks, and for nobody else', async () => {
  const { reads } = opened({ answer: () => Promise.reject(new TypeError('Load failed')) });
  await new Promise(setImmediate);  // where the one left alone would end this run
  await assert.rejects(reads.fetch(LIST), /Load failed/);
});
