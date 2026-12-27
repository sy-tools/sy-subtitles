const { describe, it } = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  deployedShellVersion,
  shellReloadDecision,
  RELOAD_RETRY_MS,
  reloadAttempt,
  storedReloadAttempt,
} = require('../site/js/shell_version');

const SCRIPT = path.join(__dirname, '..', 'tools', 'compute_shell_version.sh');

function sha256Prefix(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 12);
}

function versionOfTree(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shell-version-'));
  try {
    const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' });
    git('init', '-q');
    for (const [p, body] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true });
      fs.writeFileSync(path.join(dir, p), body);
    }
    git('add', '-A');
    git('-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', 'commit', '-qm', 't');
    const blobs = {};
    for (const p of Object.keys(files)) blobs[p] = git('rev-parse', 'HEAD:' + p).trim();
    const version = execFileSync('bash', [SCRIPT], { cwd: dir, encoding: 'utf8' });
    return { version, blob: (p) => blobs[p] };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

describe('tools/compute_shell_version.sh — which files make up the app shell', () => {
  it('hashes index.html and the direct js/ and css/ files, sorted by path', () => {
    const { version, blob } = versionOfTree({
      'site/index.html': 'page',
      'site/js/b.js': 'b',
      'site/js/a.js': 'a',
      'site/css/tokens.css': 'tokens',
      'site/sw.js': 'worker',
      'site/js/vendor/lib.js': 'vendored',
      'site/css/sub/nested.css': 'nested',
      'talks/x/final/uk.srt': 'srt',
    });
    const input = ['site/css/tokens.css', 'site/index.html', 'site/js/a.js', 'site/js/b.js']
      .map((p) => p + ' ' + blob(p) + '\n')
      .join('');
    assert.strictEqual(version, sha256Prefix(input));
  });
});

function answer(status, body) {
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    json: () => (typeof body === 'string' ? Promise.reject(new SyntaxError('bad json')) : Promise.resolve(body)),
  });
}

describe('deployedShellVersion — the deploy the site serves now', () => {
  it('reads version.json beside the page, past the browser cache', async () => {
    const calls = [];
    const v = await deployedShellVersion((url, init) => {
      calls.push([url, init]);
      return answer(200, { shell: '0123456789ab', at: 1700000000 });
    });
    assert.deepStrictEqual(v, { shell: '0123456789ab', at: 1700000000 });
    assert.deepStrictEqual(calls, [['version.json', { cache: 'no-store' }]]);
  });

  it('is null when there is nothing to compare: no file, a bad one, or no network', async () => {
    assert.strictEqual(await deployedShellVersion(() => answer(404, {})), null);
    assert.strictEqual(await deployedShellVersion(() => answer(200, 'not json')), null);
    assert.strictEqual(await deployedShellVersion(() => answer(200, { shell: 'not-a-version', at: 1 })), null);
    assert.strictEqual(await deployedShellVersion(() => answer(200, { shell: '0123456789ab' })), null);
    assert.strictEqual(await deployedShellVersion(() => answer(200, { shell: '0123456789ab', at: 'x' })), null);
    assert.strictEqual(await deployedShellVersion(() => answer(200, null)), null);
    assert.strictEqual(await deployedShellVersion(() => Promise.reject(new TypeError('offline'))), null);
    assert.strictEqual(await deployedShellVersion(() => { throw new TypeError('sync throw'); }), null);
  });
});

describe('shellReloadDecision — what a refresh does about the shell', () => {
  const RUNNING = { shell: 'aaaaaaaaaaaa', at: 100 };
  const NEWER = { shell: 'bbbbbbbbbbbb', at: 200 };
  const NOW = 1_000_000_000;

  it('reloads toward a newer deploy than the page runs', () => {
    assert.strictEqual(shellReloadDecision(RUNNING, NEWER, null, NOW), 'reload');
  });

  it('never reloads toward an older deploy (a CDN copy of version.json older than the page)', () => {
    assert.strictEqual(shellReloadDecision(RUNNING, { shell: 'cccccccccccc', at: 50 }, null, NOW), 'current');
  });

  it('a page stamped before deploys carried a time is older than any that does', () => {
    assert.strictEqual(shellReloadDecision({ shell: 'aaaaaaaaaaaa', at: 0 }, NEWER, null, NOW), 'reload');
  });

  it('does not go for the same deploy again while a page cache may still serve the old page', () => {
    const attempted = { shell: NEWER.shell, when: NOW - RELOAD_RETRY_MS + 1 };
    assert.strictEqual(shellReloadDecision(RUNNING, NEWER, attempted, NOW), 'attempted');
  });

  it('goes for it again once every cached copy of the old page has expired', () => {
    assert.strictEqual(RELOAD_RETRY_MS, 10 * 60 * 1000);
    const attempted = { shell: NEWER.shell, when: NOW - RELOAD_RETRY_MS };
    assert.strictEqual(shellReloadDecision(RUNNING, NEWER, attempted, NOW), 'reload');
  });

  it('a reload that went for an earlier deploy does not hold this one back', () => {
    const attempted = { shell: 'cccccccccccc', when: NOW };
    assert.strictEqual(shellReloadDecision(RUNNING, NEWER, attempted, NOW), 'reload');
  });

  it('nothing to do when current, or when either side is unknown', () => {
    assert.strictEqual(shellReloadDecision(NEWER, NEWER, null, NOW), 'current');
    assert.strictEqual(shellReloadDecision({ shell: '', at: 0 }, NEWER, null, NOW), 'current');
    assert.strictEqual(shellReloadDecision(RUNNING, null, null, NOW), 'current');
  });
});

describe('reloadAttempt — the stored attempt, read back', () => {
  it('round-trips through its stored form', () => {
    assert.deepStrictEqual(reloadAttempt(storedReloadAttempt('bbbbbbbbbbbb', 42)), { shell: 'bbbbbbbbbbbb', when: 42 });
  });

  it('anything else is no attempt at all', () => {
    assert.strictEqual(reloadAttempt(null), null);
    assert.strictEqual(reloadAttempt('bbbbbbbbbbbb'), null);
    assert.strictEqual(reloadAttempt('{"shell":1}'), null);
    assert.strictEqual(reloadAttempt('{'), null);
  });
});
