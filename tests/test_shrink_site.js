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

const SMALL = { 'index.html': '<!doctype html>\n', 'sw.js': '', 'js/app.js': '', 'css/app.css': '' };

function shrinkSmall(files) {
  return shrink((site) => {
    for (const [name, text] of Object.entries({ ...SMALL, ...files })) {
      fs.mkdirSync(path.dirname(path.join(site, name)), { recursive: true });
      fs.writeFileSync(path.join(site, name), text);
    }
  });
}

function shrunkScript(source) {
  const { files, refused } = shrinkSmall({ 'js/app.js': source });
  assert.strictEqual(refused, null);
  return files['js/app.js'].toString();
}

test('the site\'s own code comes out smaller, and every other file as it was', { skip }, () => {
  const { files, refused } = shrink((site) => fs.cpSync(SITE, site, { recursive: true }));
  assert.strictEqual(refused, null);
  assert.deepStrictEqual(Object.keys(files).sort(), filesOf(SITE).sort());
  const before = (name) => fs.readFileSync(path.join(SITE, name));
  const changed = Object.keys(files).filter((name) => !files[name].equals(before(name)));
  const own = filesOf(SITE).filter((name) => /^(js\/[^/]+\.js|css\/[^/]+\.css|sw\.js|index\.html)$/.test(name));
  assert.deepStrictEqual(changed.sort(), own.sort());
  for (const name of changed) assert.ok(files[name].length < before(name).length, `${name} is no smaller`);
});

test('a script keeps the names the others know it by', { skip }, () => {
  const source = 'var sharedState = {};\nconst LIMIT = 2;\nlet counter = 1;\nfunction openPreview(target) { return target; }\n';
  const page = vm.createContext({});
  vm.runInContext(shrunkScript(source), page);
  assert.ok(vm.runInContext('openPreview(sharedState) === sharedState && LIMIT + counter === 3', page));
});

test('it is not put in newer words than the source', { skip }, () => {
  // Their shortest forms are `??` and a catch without a name, which a browser
  // that runs the source may not read.
  const source = 'function or(a, b) { try { return a !== null && a !== undefined ? a : b; } catch (e) { return b; } }';
  assert.doesNotMatch(shrunkScript(source), /\?\?|catch\s*\{/);
});

test('Ukrainian stays Ukrainian, not three times as long in escapes', { skip }, () => {
  assert.match(shrunkScript('var word = \'Завантаження\';'), /Завантаження/);
});

test('the page loses its comments and nothing else', { skip }, () => {
  const { files } = shrinkSmall({ 'index.html': '<!doctype html>\n<!-- why\n  so -->\n<p>a<!-- b -->c</p>\n' });
  assert.strictEqual(files['index.html'].toString(), '<!doctype html>\n\n<p>ac</p>\n');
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
