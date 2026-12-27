// A script from a CDN runs with the user's GitHub token in reach, a font sheet
// from Google hands it every visitor's address, and either one sends every
// browser test out to the network. The players' own APIs (Vimeo, YouTube) are
// no exception: js/video_player.js loads each when a video of that provider is
// opened, so a page view without one runs no third-party script.

const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');

const PAGES = ['site/index.html', 'site/styleguide.html'];
// No file: the connection the review statuses are read over, opened early.
const ALLOWED_REMOTE = ['https://raw.githubusercontent.com'];
const FAMILIES = ['Fraunces', 'Inter', 'JetBrains Mono'];

function remoteRefs(html) {
  const out = [];
  const re = /<(?:script|link)\b[^>]*\b(?:src|href)="((?:https?:)?\/\/[^"]+)"/g;
  let m;
  while ((m = re.exec(html)) !== null) out.push(m[1]);
  return out;
}

function fontFaces(css) {
  return [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => ({
    family: (m[1].match(/font-family:\s*'([^']+)'/) || [])[1],
    urls: [...m[1].matchAll(/url\('\.\.\/(fonts\/[^']+)'\)/g)].map((u) => u[1]),
  }));
}

describe('the pages load nothing from a third party', () => {
  for (const page of PAGES) {
    it(`${page} loads no script or stylesheet from another origin`, () => {
      const remote = remoteRefs(fs.readFileSync(page, 'utf8')).filter((u) => !ALLOWED_REMOTE.includes(u));
      assert.deepStrictEqual(remote, [], `${page} must load these from site/ instead`);
    });
  }

  it('finds a remote reference however it is written', () => {
    const html = [
      '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>',
      '<script defer src="//cdn.example/x.js"></script>',
      '<script src="js/local.js"></script>',
    ].join('\n');
    assert.deepStrictEqual(remoteRefs(html), ['https://fonts.gstatic.com', '//cdn.example/x.js']);
  });

  it('no stylesheet imports or points at another origin', () => {
    for (const f of fs.readdirSync('site/css')) {
      const css = fs.readFileSync('site/css/' + f, 'utf8');
      assert.ok(!/@import/.test(css), `${f} must not @import`);
      assert.ok(!/url\(\s*['"]?(?:https?:)?\/\//.test(css), `${f} must not load a remote url()`);
    }
  });
});

describe('the vendored copies', () => {
  it('index.html loads js-yaml from js/vendor, with its licence beside it', () => {
    const html = fs.readFileSync('site/index.html', 'utf8');
    assert.ok(html.includes('<script src="js/vendor/js-yaml.min.js"></script>'));
    assert.ok(fs.existsSync('site/js/vendor/js-yaml.min.js'));
    assert.ok(/MIT License/.test(fs.readFileSync('site/js/vendor/LICENSE-js-yaml.txt', 'utf8')));
  });

  it('the vendored js-yaml parses YAML into the jsyaml global', () => {
    const vm = require('vm');
    const sandbox = {};
    vm.runInNewContext(fs.readFileSync('site/js/vendor/js-yaml.min.js', 'utf8'), sandbox);
    assert.strictEqual(JSON.stringify(sandbox.jsyaml.load('a: [1, 2]')), '{"a":[1,2]}');
  });

  it('every UI font family has a face whose file is on disk', () => {
    const faces = fontFaces(fs.readFileSync('site/css/tokens.css', 'utf8'));
    for (const family of FAMILIES) {
      const own = faces.filter((f) => f.family === family);
      assert.ok(own.length > 0, `no @font-face for ${family}`);
      for (const f of own) {
        assert.ok(f.urls.length > 0, `a ${family} face has no local url`);
        for (const u of f.urls) assert.ok(fs.existsSync('site/' + u), `site/${u} is missing`);
      }
    }
  });

  it('Inter and JetBrains Mono carry Cyrillic, so Ukrainian text gets them', () => {
    const css = fs.readFileSync('site/css/tokens.css', 'utf8');
    for (const family of ['Inter', 'JetBrains Mono']) {
      const cyr = [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)]
        .map((m) => m[1])
        .filter((b) => b.includes(`'${family}'`) && /U\+0400-045F/.test(b));
      assert.ok(cyr.length > 0, `${family} needs a face covering U+0400-045F`);
    }
  });

  it('each vendored font family ships its OFL licence', () => {
    for (const name of ['Fraunces', 'Inter', 'JetBrainsMono']) {
      const text = fs.readFileSync(`site/fonts/LICENSE-${name}.txt`, 'utf8');
      assert.ok(/SIL OPEN FONT LICENSE/i.test(text), `LICENSE-${name}.txt is not the OFL`);
    }
  });
});
