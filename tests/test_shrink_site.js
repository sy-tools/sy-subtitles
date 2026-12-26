// The site's code as the deploy publishes it (tools/shrink_site/shrink.js).
// That the app works on it is held by CI's browser lanes, which are served it.
const { test } = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const SITE = path.join(ROOT, 'site');
const TOOL = path.join(ROOT, 'tools', 'shrink_site');

// CI installs it, and a skip there would pass on nothing.
const isInstalled = fs.existsSync(path.join(TOOL, 'node_modules', 'esbuild'));
const skip = !isInstalled && !process.env.REQUIRE_ESBUILD && 'esbuild is not installed: npm ci --ignore-scripts --prefix tools/shrink_site';

function filesOf(site) {
  return fs.readdirSync(site, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(site, path.join(entry.parentPath, entry.name)));
}

function shrink(fill) {
  const site = fs.mkdtempSync(path.join(os.tmpdir(), 'site-'));
  try {
    fill(site);
    const run = spawnSync(process.execPath, [path.join(TOOL, 'shrink.js'), site], { encoding: 'utf8' });
    const files = Object.fromEntries(filesOf(site).map((name) => [name, fs.readFileSync(path.join(site, name))]));
    return { files, refused: run.status === 0 ? null : run.stderr };
  } finally {
    fs.rmSync(site, { recursive: true, force: true });
  }
}

const SMALL = { 'sw.js': '', 'js/app.js': '', 'css/app.css': '' };

function shrinkSmall(files) {
  return shrink((site) => {
    for (const [name, text] of Object.entries({ ...SMALL, ...files })) {
      fs.mkdirSync(path.dirname(path.join(site, name)), { recursive: true });
      fs.writeFileSync(path.join(site, name), text);
    }
  });
}

function shrunkText(name, source) {
  const { files, refused } = shrinkSmall({ [name]: source });
  assert.strictEqual(refused, null);
  return files[name].toString();
}

const shrunkScript = (source) => shrunkText('js/app.js', source);

test('the site\'s own code comes out smaller, and every other file as it was', { skip }, () => {
  const { files, refused } = shrink((site) => fs.cpSync(SITE, site, { recursive: true }));
  assert.strictEqual(refused, null);
  assert.deepStrictEqual(Object.keys(files).sort(), filesOf(SITE).sort());
  const before = (name) => fs.readFileSync(path.join(SITE, name));
  const changed = Object.keys(files).filter((name) => !files[name].equals(before(name)));
  const own = filesOf(SITE).filter((name) => /^(js\/[^/]+\.js|css\/[^/]+\.css|sw\.js)$/.test(name));
  assert.deepStrictEqual(changed.sort(), own.sort());
  for (const name of changed) assert.ok(files[name].length < before(name).length, `${name} is no smaller`);
});

test('a script keeps the names the others know it by, and shortens the rest', { skip }, () => {
  const source = 'var sharedState = {};\nconst LIMIT = 2;\nlet counter = 1;\nfunction openPreview(target) { return target; }\n';
  const code = shrunkScript(source);
  const page = vm.createContext({});
  vm.runInContext(code, page);
  assert.ok(vm.runInContext('openPreview(sharedState) === sharedState && LIMIT + counter === 3', page));
  assert.doesNotMatch(code, /target/);
});

test('it is not put in newer words than the source', { skip }, () => {
  // The shortest forms of these are `??`, a catch without a name, `inset` and
  // `#00000080`, which a browser that reads the source may not know.
  const script = 'function or(a, b) { try { return a !== null && a !== undefined ? a : b; } catch (e) { return b; } }';
  assert.doesNotMatch(shrunkScript(script), /\?\?|catch\s*\{/);
  const styles = 'a { left: 0; right: 0; top: 0; bottom: 0; color: rgba(0, 0, 0, 0.5); }';
  assert.doesNotMatch(shrunkText('css/app.css', styles), /inset|#/);
});

test('Ukrainian stays Ukrainian, not three times as long in escapes', { skip }, () => {
  assert.match(shrunkScript('var word = \'Завантаження\';'), /Завантаження/);
});

test('the YouTube bookmark, which carries a function\'s own text, still does all it did', { skip }, () => {
  const file = path.join('js', 'yt_watch.js');
  const { files } = shrinkSmall({ [file]: fs.readFileSync(path.join(SITE, file), 'utf8') });
  const site = fs.mkdtempSync(path.join(os.tmpdir(), 'site-'));
  try {
    fs.writeFileSync(path.join(site, 'yt_watch.js'), files[file]);
    // Under NODE_TEST_CONTEXT it would report to this run and always exit 0.
    const { NODE_TEST_CONTEXT, ...env } = process.env;
    const run = spawnSync(process.execPath, [path.join(__dirname, 'test_yt_watch.js')],
      { encoding: 'utf8', env: { ...env, YT_WATCH: path.join(site, 'yt_watch.js') } });
    assert.strictEqual(run.status, 0, run.stdout);
  } finally {
    fs.rmSync(site, { recursive: true, force: true });
  }
});

test('code it does not understand is refused by name, not published as it came out', { skip }, () => {
  const broken = {
    'js/app.js': ['function (', 'const a = 1; a = 2;'],
    'css/app.css': ['a { color: red } }', 'a { color red }'],
    'sw.js': ['importScripts('],
  };
  for (const [name, sources] of Object.entries(broken)) {
    for (const source of sources) {
      const { files, refused } = shrinkSmall({ [name]: source });
      assert.ok(refused && refused.includes(name), `${name}: ${source}`);
      assert.strictEqual(files[name].toString(), source);
    }
  }
});
