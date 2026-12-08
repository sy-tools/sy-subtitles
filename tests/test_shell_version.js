const { describe, it } = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { deployedShellVersion, shellReloadDecision } = require('../site/js/shell_version');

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

describe('deployedShellVersion — the shell the site serves now', () => {
  it('reads version.json beside the page, past every cache', async () => {
    const calls = [];
    const v = await deployedShellVersion((url, init) => {
      calls.push([url, init]);
      return answer(200, { shell: '0123456789ab' });
    }, 1234);
    assert.strictEqual(v, '0123456789ab');
    assert.deepStrictEqual(calls, [['version.json?t=1234', { cache: 'no-store' }]]);
  });

  it('is empty when there is nothing to compare: no file, a bad one, or no network', async () => {
    assert.strictEqual(await deployedShellVersion(() => answer(404, {}), 1), '');
    assert.strictEqual(await deployedShellVersion(() => answer(200, 'not json'), 1), '');
    assert.strictEqual(await deployedShellVersion(() => answer(200, { shell: 'not-a-version' }), 1), '');
    assert.strictEqual(await deployedShellVersion(() => answer(200, null), 1), '');
    assert.strictEqual(await deployedShellVersion(() => Promise.reject(new TypeError('offline')), 1), '');
    assert.strictEqual(await deployedShellVersion(() => { throw new TypeError('sync throw'); }, 1), '');
  });
});

describe('shellReloadDecision — what a refresh does about the shell', () => {
  const OLD = 'aaaaaaaaaaaa';
  const NEW = 'bbbbbbbbbbbb';

  it('reloads toward a deployed version the page is not running', () => {
    assert.strictEqual(shellReloadDecision(OLD, NEW, null), 'reload');
  });

  it('a reload this session that went for an EARLIER version does not hold this one back', () => {
    assert.strictEqual(shellReloadDecision(OLD, NEW, 'cccccccccccc'), 'reload');
  });

  it('does not reload twice toward the same version (a page cache still serving the old one)', () => {
    assert.strictEqual(shellReloadDecision(OLD, NEW, NEW), 'attempted');
  });

  it('nothing to do when current, or when either side is unknown', () => {
    assert.strictEqual(shellReloadDecision(NEW, NEW, null), 'current');
    assert.strictEqual(shellReloadDecision('', NEW, null), 'current');
    assert.strictEqual(shellReloadDecision(OLD, '', null), 'current');
  });
});
