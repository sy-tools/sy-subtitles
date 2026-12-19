const { describe, it } = require('node:test');
const assert = require('node:assert');
const { UPDATE_CHECK_MS, updateCheckDue, headCommitSha, updateAvailable } = require('../site/js/update_check');

const SHA_A = 'a'.repeat(40);
const SHA_B = 'b'.repeat(40);
const OLD = 'aaaaaaaaaaaa';
const NEW = 'bbbbbbbbbbbb';

describe('updateCheckDue — every 15 minutes, only while someone looks', () => {
  it('is a quarter of an hour', () => {
    assert.strictEqual(UPDATE_CHECK_MS, 15 * 60 * 1000);
  });

  it('is due once 15 minutes have passed since the last check', () => {
    assert.strictEqual(updateCheckDue(0, UPDATE_CHECK_MS - 1, true), false);
    assert.strictEqual(updateCheckDue(0, UPDATE_CHECK_MS, true), true);
  });

  it('is never due for a hidden page, however long it has waited', () => {
    assert.strictEqual(updateCheckDue(0, 10 * UPDATE_CHECK_MS, false), false);
  });
});

function textAnswer(status, text) {
  return Promise.resolve({ ok: status >= 200 && status < 300, status, text: () => Promise.resolve(text) });
}

describe('headCommitSha — the commit the branch is at now', () => {
  it('asks the commits API for the bare sha, past the HTTP cache', async () => {
    const calls = [];
    const sha = await headCommitSha((url, init) => {
      calls.push([url, init]);
      return textAnswer(200, SHA_A + '\n');
    }, 'https://api.github.com/repos/o/r', 'feature%2Fx', '');
    assert.strictEqual(sha, SHA_A);
    assert.deepStrictEqual(calls, [[
      'https://api.github.com/repos/o/r/commits/feature%2Fx',
      { cache: 'no-cache', headers: { Accept: 'application/vnd.github.sha' } },
    ]]);
  });

  it('sends the session token when there is one', async () => {
    let sent = null;
    await headCommitSha((url, init) => { sent = init.headers; return textAnswer(200, SHA_A); }, 'u', 'main', 'tok');
    assert.deepStrictEqual(sent, { Accept: 'application/vnd.github.sha', Authorization: 'Bearer tok' });
  });

  it('is empty when GitHub gives no sha: an error, a rate limit, no network', async () => {
    assert.strictEqual(await headCommitSha(() => textAnswer(403, '{"message":"rate limit"}'), 'u', 'main', ''), '');
    assert.strictEqual(await headCommitSha(() => textAnswer(200, 'not a sha'), 'u', 'main', ''), '');
    assert.strictEqual(await headCommitSha(() => Promise.reject(new TypeError('offline')), 'u', 'main', ''), '');
  });
});

describe('updateAvailable — whether ↻ would bring anything new', () => {
  const NOW = 1_000_000_000;
  const base = {
    running: { shell: OLD, at: 100 },
    deployed: { shell: OLD, at: 100 },
    attempted: null,
    now: NOW,
    treeCommit: SHA_A,
    headCommit: SHA_A,
  };

  it('no, when the page runs the deployed shell and holds the head commit', () => {
    assert.strictEqual(updateAvailable(base), false);
  });

  it('yes, for a newer commit on the branch: new data', () => {
    assert.strictEqual(updateAvailable({ ...base, headCommit: SHA_B }), true);
  });

  it('yes, for a newer deploy: a new app', () => {
    assert.strictEqual(updateAvailable({ ...base, deployed: { shell: NEW, at: 200 } }), true);
  });

  it('not for an older deploy, which a click would not reload toward', () => {
    assert.strictEqual(updateAvailable({ ...base, deployed: { shell: NEW, at: 50 } }), false);
  });

  it('not for a deploy a reload has just gone for: the click would do nothing', () => {
    const attempted = { shell: NEW, when: NOW };
    assert.strictEqual(updateAvailable({ ...base, deployed: { shell: NEW, at: 200 }, attempted }), false);
  });

  it('unknown, not "no", while either side could not be read', () => {
    assert.strictEqual(updateAvailable({ ...base, headCommit: '' }), null);
    assert.strictEqual(updateAvailable({ ...base, treeCommit: '' }), null);
    assert.strictEqual(updateAvailable({ ...base, deployed: null }), null);
    assert.strictEqual(updateAvailable({ ...base, running: { shell: '', at: 0 } }), null);
  });

  it('one side with news is news, whatever the other could not say', () => {
    assert.strictEqual(updateAvailable({ ...base, deployed: null, headCommit: SHA_B }), true);
    assert.strictEqual(updateAvailable({ ...base, headCommit: '', deployed: { shell: NEW, at: 200 } }), true);
  });
});
