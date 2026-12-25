const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const S = require('../site/js/share_link');

const subtle = globalThis.crypto.subtle;
const VECTORS = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'share_token_vectors.json'), 'utf8'));

describe('shareToken', () => {
  it('is the same token tools/share_pages.py names the static page by', async () => {
    for (const v of VECTORS) {
      assert.strictEqual(await S.shareToken(v.talk_id, v.video_slug, subtle), v.token, v.talk_id);
    }
  });

  it('is ten lowercase hex digits', async () => {
    assert.match(await S.shareToken('2001-01-01_Test-Talk', 'Test-Video', subtle), /^[0-9a-f]{10}$/);
  });

  it('tells two videos of one talk apart', async () => {
    const a = await S.shareToken('2001-01-01_Test-Talk', 'Test-Video', subtle);
    const b = await S.shareToken('2001-01-01_Test-Talk', 'Test-Video-2', subtle);
    assert.notStrictEqual(a, b);
  });
});

describe('encodeBranch / decodeBranch', () => {
  it('round-trips a branch name', () => {
    for (const name of ['sync/2001-01-01_Test-Talk/Test-Video-uk', 'feat/x', 'a']) {
      assert.strictEqual(S.decodeBranch(S.encodeBranch(name)), name);
    }
  });

  it('does not show the name in the link', () => {
    const enc = S.encodeBranch('sync/2001-01-01_Test-Talk/Test-Video-uk');
    assert.ok(!/Test|sync|2001/.test(enc), enc);
    assert.match(enc, /^[A-Za-z0-9_-]+$/);
  });

  it('refuses what is not a branch name', () => {
    assert.strictEqual(S.decodeBranch(''), null);
    assert.strictEqual(S.decodeBranch('!!!'), null);
    assert.strictEqual(S.decodeBranch(S.encodeBranch('a b')), null);
    assert.strictEqual(S.decodeBranch(S.encodeBranch('../x')), null);
  });
});

describe('safeBranch — only an ordinary branch of this repository', () => {
  const SHAPES_OF_THIS_REPOS_BRANCHES = [
    'main',
    'dev',
    'feat/add-progress-timers',
    'fix/diwali-1987-en-srt-timing',
    'review/1085-fixes',
    'sync/2001-01-01_Test-Talk/Test-Video-uk',
    'add-talk/1986-07-12_What-happens-if-our-human-awareness-moves-to-the-left-or-to-the-right--SlavaSubotskiy--131236',
    'bot/pipeline/20260807-211505-22940',
    'bot/whisper/20261130-223614-17700',
    'dependabot/pip/ruff-gte-0.16.10',
    'someone-patch-5',
    'someone-accumulated-edits',
  ];

  it('keeps every branch name the repository uses', () => {
    for (const name of SHAPES_OF_THIS_REPOS_BRANCHES) {
      assert.strictEqual(S.isOrdinaryBranch(name), true, name);
      assert.strictEqual(S.safeBranch(name), name, name);
    }
  });

  const REFUSED = [
    '../../other/repo/main',
    '..',
    'a/../b',
    './main',
    'feat/.hidden',
    '/main',
    'main/',
    'a//b',
    'a b',
    '%2e%2e/x',
    'refs/heads/main',
    'refs/pull/1/head',
    'pull/1/head',
    '0123456789abcdef0123456789abcdef01234567',
    '0123456789ABCDEF0123456789ABCDEF01234567',
    'abc1234',
    '0123456789abcdef0123456789abcdef01234567/talks',
    '',
  ];

  it('falls back to main for anything else', () => {
    for (const name of REFUSED) {
      assert.strictEqual(S.isOrdinaryBranch(name), false, name);
      assert.strictEqual(S.safeBranch(name), 'main', name);
    }
    assert.strictEqual(S.safeBranch(null), 'main');
    assert.strictEqual(S.safeBranch(undefined), 'main');
  });

  it('is the rule a share link\'s branch is held to', () => {
    for (const name of REFUSED.filter(Boolean)) {
      assert.strictEqual(S.decodeBranch(S.encodeBranch(name)), null, name);
    }
    const hash = '#/s/0123456789?b=' + S.encodeBranch('f'.repeat(40));
    assert.strictEqual(S.parseShareHash(hash).branch, 'main');
  });
});

describe('branchPath — a branch as URL path segments', () => {
  it('keeps the slashes and encodes each segment', () => {
    assert.strictEqual(S.branchPath('feat/x'), 'feat/x');
    assert.strictEqual(S.branchPath('feat/a b/c%d'), 'feat/a%20b/c%25d');
    assert.strictEqual(S.branchPath('a?b#c'), 'a%3Fb%23c');
  });
});

describe('shareUrl', () => {
  const BASE = 'https://sy-tools.github.io/sy-subtitles/';

  it('is the static page alone when every choice is the default', () => {
    assert.strictEqual(
      S.shareUrl(BASE, '0123456789', { branch: 'main', lang: 'uk', scale: 1, time: null, layout: 'overlay' }),
      BASE + 's/0123456789/',
    );
  });

  it('carries only what differs from the default, the branch masked', () => {
    const url = S.shareUrl(BASE, '0123456789', {
      branch: 'feat/x', lang: 'en', scale: 1.256, time: 754.9, layout: 'below',
    });
    const u = new URL(url);
    assert.strictEqual(u.pathname, '/sy-subtitles/s/0123456789/');
    assert.strictEqual(S.decodeBranch(u.searchParams.get('b')), 'feat/x');
    assert.strictEqual(u.searchParams.get('l'), 'en');
    assert.strictEqual(u.searchParams.get('z'), '1.26');
    assert.strictEqual(u.searchParams.get('t'), '754');
    assert.strictEqual(u.searchParams.get('u'), '1');
  });

  it('carries the sender\'s theme, leaving out auto', () => {
    assert.strictEqual(S.shareUrl(BASE, '0123456789', { theme: 'auto' }), BASE + 's/0123456789/');
    assert.strictEqual(S.shareUrl(BASE, '0123456789', { theme: 'dark' }), BASE + 's/0123456789/?c=d');
    assert.strictEqual(S.shareUrl(BASE, '0123456789', { theme: 'light' }), BASE + 's/0123456789/?c=l');
  });

  it('leaves out a start at the very beginning', () => {
    assert.strictEqual(S.shareUrl(BASE, '0123456789', { time: 0.4 }), BASE + 's/0123456789/');
  });

  it('keeps a local stand\'s repo so the forwarded page can boot', () => {
    const u = new URL(S.shareUrl('http://localhost:8000/', '0123456789', { lang: 'en' }, 'sy-tools/sy-subtitles'));
    assert.strictEqual(u.searchParams.get('repo'), 'sy-tools/sy-subtitles');
    assert.strictEqual(u.searchParams.get('l'), 'en');
  });
});

describe('parseShareHash', () => {
  it('reads back every choice shareUrl wrote', () => {
    const url = new URL(S.shareUrl('https://h/p/', 'abcdef0123', {
      branch: 'feat/x', lang: 'en', scale: 0.8, time: 61, layout: 'below', theme: 'light',
    }));
    const hash = '#/s/abcdef0123' + url.search;
    assert.deepStrictEqual(S.parseShareHash(hash), {
      token: 'abcdef0123', branch: 'feat/x', lang: 'en', scale: 0.8, time: 61, layout: 'below', theme: 'light',
    });
  });

  it('fills the defaults for a bare link', () => {
    assert.deepStrictEqual(S.parseShareHash('#/s/abcdef0123'), {
      token: 'abcdef0123', branch: 'main', lang: 'uk', scale: 1, time: null, layout: 'overlay', theme: 'auto',
    });
  });

  it('drops a value it cannot trust instead of failing the link', () => {
    const got = S.parseShareHash('#/s/abcdef0123?b=%%%&l=EN1&z=99&t=-5&u=7&c=x');
    assert.deepStrictEqual(got, {
      token: 'abcdef0123', branch: 'main', lang: 'uk', scale: 1, time: null, layout: 'overlay', theme: 'auto',
    });
  });

  it('is null for anything that is not a share link', () => {
    assert.strictEqual(S.parseShareHash('#/preview/x/y'), null);
    assert.strictEqual(S.parseShareHash('#/s/'), null);
    assert.strictEqual(S.parseShareHash('#/s/xyz'), null);
  });
});

describe('isShareHash', () => {
  it('recognises the route with and without its choices', () => {
    assert.ok(S.isShareHash('#/s/abcdef0123'));
    assert.ok(S.isShareHash('#/s/abcdef0123?l=en'));
    assert.ok(!S.isShareHash('#/settings'));
    assert.ok(!S.isShareHash(''));
  });
});

describe('shareRef', () => {
  it('is the branch on screen when nothing is being synced', () => {
    assert.strictEqual(S.shareRef({ branch: 'feat/x', sync: null, pendingEdits: 0 }), 'feat/x');
  });

  it('is the edits\' own branch once they have reached it', () => {
    for (const status of ['synced', 'ready']) {
      assert.strictEqual(S.shareRef({ branch: 'main', sync: { branch: 'sync/a', status }, pendingEdits: 2 }), 'sync/a');
    }
  });

  it('is null while edits on screen have not reached any branch yet', () => {
    assert.strictEqual(S.shareRef({ branch: 'main', sync: { branch: 'sync/a', status: 'syncing' }, pendingEdits: 1 }), null);
    assert.strictEqual(S.shareRef({ branch: 'main', sync: { branch: null, status: 'pending' }, pendingEdits: 1 }), null);
  });

  it('is the branch on screen when the sync has nothing of this language to carry', () => {
    assert.strictEqual(S.shareRef({ branch: 'main', sync: { branch: null, status: 'idle' }, pendingEdits: 0 }), 'main');
  });
});

describe('shareCandidates', () => {
  it('lists each video that has a subtitle file, once', () => {
    const tree = [
      { path: 'talks/T1/main/final/uk.srt' },
      { path: 'talks/T1/main/final/en.srt' },
      { path: 'talks/T1/other/source/en.srt' },
      { path: 'talks/T1/meta.yaml' },
      { path: 'talks/T2/v/final/uk.srt' },
    ];
    assert.deepStrictEqual(S.shareCandidates(tree), [
      { talkId: 'T1', videoSlug: 'main' },
      { talkId: 'T2', videoSlug: 'v' },
    ]);
  });
});

describe('findShareTarget', () => {
  it('finds the video a token names', async () => {
    const tree = [{ path: 'talks/T1/a/final/uk.srt' }, { path: 'talks/T2/b/final/uk.srt' }];
    const token = await S.shareToken('T2', 'b', subtle);
    assert.deepStrictEqual(await S.findShareTarget(tree, token, subtle), { talkId: 'T2', videoSlug: 'b' });
  });

  it('is null when no video has that token', async () => {
    assert.strictEqual(await S.findShareTarget([{ path: 'talks/T1/a/final/uk.srt' }], '0000000000', subtle), null);
  });
});

describe('shareCopyPath', () => {
  it('is the file the deploy writes for the video, one per language', () => {
    assert.strictEqual(S.shareCopyPath(S.parseShareHash('#/s/0123456789')), 'shared/0123456789.uk.json');
    assert.strictEqual(S.shareCopyPath(S.parseShareHash('#/s/0123456789?l=en&t=5')), 'shared/0123456789.en.json');
  });

  it('is null for a branch: the deploy knows main alone', () => {
    const link = S.parseShareHash('#/s/0123456789?b=' + S.encodeBranch('feat/x'));
    assert.strictEqual(S.shareCopyPath(link), null);
  });
});

describe('loadShareTree', () => {
  function fakeFetch(answers) {
    const asked = [];
    const fn = (url) => {
      asked.push(url);
      const ref = decodeURIComponent(url.match(/git\/trees\/(.+)\?recursive=1$/)[1]);
      const a = answers[ref] || { status: 404 };
      return Promise.resolve({
        ok: a.status === 200,
        status: a.status,
        headers: { get: () => null },
        json: () => Promise.resolve(a.body),
      });
    };
    fn.asked = asked;
    return fn;
  }

  it('reads the shared branch', async () => {
    const f = fakeFetch({ 'feat/x': { status: 200, body: { sha: 'c1', tree: [{ path: 'p' }] } } });
    const got = await S.loadShareTree({ fetch: f, api: 'https://api/r', branch: 'feat/x', headers: {} });
    assert.deepStrictEqual(got, { ref: 'feat/x', commitSha: 'c1', tree: [{ path: 'p' }], fellBack: false, droppedAuth: false });
  });

  it('falls back to main once the shared branch is gone', async () => {
    const f = fakeFetch({ main: { status: 200, body: { sha: 'c0', tree: [] } } });
    const got = await S.loadShareTree({ fetch: f, api: 'https://api/r', branch: 'feat/x', headers: {} });
    assert.strictEqual(got.ref, 'main');
    assert.strictEqual(got.fellBack, true);
    assert.strictEqual(f.asked.length, 2);
  });

  it('does not fall back when GitHub refused for another reason', async () => {
    const f = fakeFetch({ 'feat/x': { status: 403 }, main: { status: 200, body: { sha: 'c0', tree: [] } } });
    await assert.rejects(S.loadShareTree({ fetch: f, api: 'https://api/r', branch: 'feat/x', headers: {} }),
      (e) => e.status === 403);
    assert.strictEqual(f.asked.length, 1);
  });

  it('reads again without a sign-in GitHub refuses, and says it dropped it', async () => {
    const asked = [];
    const f = (url, init) => {
      const auth = !!(init && init.headers && init.headers.Authorization);
      asked.push(auth);
      return Promise.resolve({
        ok: !auth, status: auth ? 401 : 200, headers: { get: () => null },
        json: () => Promise.resolve({ sha: 'c0', tree: [] }),
      });
    };
    const got = await S.loadShareTree({ fetch: f, api: 'https://api/r', branch: 'main',
      headers: { Authorization: 'Bearer stale' } });
    assert.deepStrictEqual(asked, [true, false]);
    assert.strictEqual(got.droppedAuth, true);
    assert.strictEqual(got.ref, 'main');
  });

  it('names the branch in the path as the index does, each segment escaped', async () => {
    const f = fakeFetch({ 'feat/x y': { status: 200, body: { sha: 'c1', tree: [] } } });
    await S.loadShareTree({ fetch: f, api: 'https://api/r', branch: 'feat/x y', headers: {} });
    assert.strictEqual(f.asked[0], 'https://api/r/git/trees/feat/x%20y?recursive=1');
  });
});

describe('shareIconSvg', () => {
  it('is a stroked glyph that takes the text colour, hidden from assistive tech', () => {
    const svg = S.shareIconSvg();
    assert.match(svg, /^<svg /);
    assert.match(svg, /stroke="currentColor"/);
    assert.match(svg, /aria-hidden="true"/);
  });
});

describe('glyphParts', () => {
  it('splits a sentence into its text and the glyphs named in it, each with the word after it', () => {
    assert.deepStrictEqual(S.glyphParts('Tap the {menu} button left.'), [
      { text: 'Tap the ' }, { glyph: 'menu', word: ' button' }, { text: ' left.' },
    ]);
  });

  it('takes a quoted label as the word, quote included', () => {
    const parts = S.glyphParts('choose {hide} \u201cHide Toolbar\u201d.');
    assert.deepStrictEqual(parts.slice(1), [{ glyph: 'hide', word: ' \u201cHide' }, { text: ' Toolbar\u201d.' }]);
  });

  it('reads a sentence with no glyph as one piece of text', () => {
    assert.deepStrictEqual(S.glyphParts('No such button?'), [{ text: 'No such button?' }]);
  });

  it('leaves a name it has no glyph for as the text it is', () => {
    assert.deepStrictEqual(S.glyphParts('a {nope} b'), [{ text: 'a {nope} b' }]);
  });

  it('takes a glyph at either end, and two in one sentence', () => {
    assert.deepStrictEqual(S.glyphParts('{share} then {hide}'), [
      { glyph: 'share', word: ' then' }, { text: ' ' }, { glyph: 'hide', word: '' },
    ]);
  });
});

describe('tipGlyphSvg', () => {
  it('draws each glyph of the tip as a stroked icon hidden from assistive tech', () => {
    for (const name of ['menu', 'hide', 'share']) {
      const svg = S.tipGlyphSvg(name);
      assert.match(svg, /^<svg /, name);
      assert.match(svg, /stroke="currentColor"/, name);
      assert.match(svg, /stroke-width="1.7"/, name);
      assert.match(svg, /aria-hidden="true"/, name);
    }
  });

  it("wears Safari's own Share glyph, a box with an arrow out of it", () => {
    assert.match(S.tipGlyphSvg('share'), /<polyline points="8.5 6 12 2.5 15.5 6"\/>/);
  });
});

describe('paintGlyphs', () => {
  function fakeEl() {
    const node = (tag) => ({
      tag, children: [], attrs: {}, className: '', innerHTML: '',
      setAttribute(k, v) { this.attrs[k] = v; },
      appendChild(c) { this.children.push(c); return c; },
      get firstChild() { return this.children[0] || null; },
      removeChild(c) { this.children.splice(this.children.indexOf(c), 1); },
    });
    const el = node('p');
    el.ownerDocument = { createElement: node, createTextNode: (text) => ({ tag: '#text', text }) };
    return el;
  }

  it('writes the text as text and each glyph as a chip hidden from assistive tech', () => {
    const el = fakeEl();
    S.paintGlyphs(el, 'Tap the {menu} button left.');
    assert.deepStrictEqual(el.children.map((c) => c.tag), ['#text', 'span', '#text']);
    const chip = el.children[1].children[0];
    assert.strictEqual(chip.className, 'share-tip__glyph');
    assert.strictEqual(chip.attrs['aria-hidden'], 'true');
    assert.strictEqual(chip.innerHTML, S.tipGlyphSvg('menu'));
  });

  it('keeps a glyph on one line with the word after it, as a glyph alone at the end of a line points at nothing', () => {
    const el = fakeEl();
    S.paintGlyphs(el, 'Tap the {menu} button left.');
    const run = el.children[1];
    assert.strictEqual(run.className, 'share-tip__glyph-run');
    assert.deepStrictEqual(run.children.map((c) => c.tag), ['span', '#text']);
    assert.strictEqual(run.children[1].text, ' button');
  });

  it('never writes the translated text as markup', () => {
    const el = fakeEl();
    S.paintGlyphs(el, '<b>bold</b> {menu}');
    assert.strictEqual(el.children[0].text, '<b>bold</b> ');
  });

  it('replaces what was painted before, as a language toggle paints again', () => {
    const el = fakeEl();
    S.paintGlyphs(el, 'one {menu} two');
    S.paintGlyphs(el, 'three');
    assert.deepStrictEqual(el.children.map((c) => c.text), ['three']);
  });
});

describe('shareCorner', () => {
  it("offers the browser's own fullscreen where it has one, and the way back once it is on", () => {
    assert.strictEqual(S.shareCorner({ fullscreen: true, on: false, homeScreen: false }), 'off');
    assert.strictEqual(S.shareCorner({ fullscreen: true, on: true, homeScreen: false }), 'on');
  });

  it('offers the tip where the browser has no fullscreen (an iPhone)', () => {
    assert.strictEqual(S.shareCorner({ fullscreen: false, on: false, homeScreen: false }), 'tip');
  });

  it('offers nothing to a Home Screen app, which already has the whole screen', () => {
    assert.strictEqual(S.shareCorner({ fullscreen: false, on: false, homeScreen: true }), 'none');
  });

  it("still offers a Home Screen app the browser's fullscreen where there is one (Android)", () => {
    assert.strictEqual(S.shareCorner({ fullscreen: true, on: false, homeScreen: true }), 'off');
  });
});

describe('barsWentAway', () => {
  it("is the page growing taller at the same width: Safari's Hide Toolbar", () => {
    assert.strictEqual(S.barsWentAway({ w: 390, h: 699 }, { w: 390, h: 739 }), true);
  });

  it('is not a turn of the phone, either way', () => {
    assert.strictEqual(S.barsWentAway({ w: 390, h: 699 }, { w: 844, h: 390 }), false);
    assert.strictEqual(S.barsWentAway({ w: 844, h: 390 }, { w: 390, h: 699 }), false);
  });

  it('is not the bars coming back, which makes the page shorter', () => {
    assert.strictEqual(S.barsWentAway({ w: 390, h: 739 }, { w: 390, h: 699 }), false);
  });

  it('is not a taller page at another width', () => {
    assert.strictEqual(S.barsWentAway({ w: 750, h: 380 }, { w: 390, h: 739 }), false);
    assert.strictEqual(S.barsWentAway({ w: 390, h: 699 }, { w: 391, h: 739 }), false);
  });

  it('is not a page that kept its size', () => {
    assert.strictEqual(S.barsWentAway({ w: 390, h: 699 }, { w: 390, h: 699 }), false);
  });
});

describe('runsAsHomeScreenApp', () => {
  function win(opts) {
    const w = {
      navigator: { standalone: opts.standalone },
      matchMedia: (q) => ({ matches: (opts.modes || []).some((m) => q === `(display-mode: ${m})`) }),
    };
    w.top = w;
    return w;
  }

  it("is iOS's navigator.standalone", () => {
    assert.strictEqual(S.runsAsHomeScreenApp(win({ standalone: true })), true);
    assert.strictEqual(S.runsAsHomeScreenApp(win({ standalone: false })), false);
  });

  it('is the standalone or fullscreen display mode elsewhere', () => {
    assert.strictEqual(S.runsAsHomeScreenApp(win({ modes: ['standalone'] })), true);
    assert.strictEqual(S.runsAsHomeScreenApp(win({ modes: ['fullscreen'] })), true);
    assert.strictEqual(S.runsAsHomeScreenApp(win({ modes: ['browser'] })), false);
  });

  it('asks the page around the frame too: the share page is the app that was added', () => {
    const inner = win({});
    inner.top = win({ standalone: true });
    assert.strictEqual(S.runsAsHomeScreenApp(inner), true);
  });

  it('is false when the page around the frame cannot be read', () => {
    const inner = win({});
    Object.defineProperty(inner, 'top', { get() { throw new Error('cross-origin'); } });
    assert.strictEqual(S.runsAsHomeScreenApp(inner), false);
  });

  it('is false without matchMedia or navigator', () => {
    const bare = {};
    bare.top = bare;
    assert.strictEqual(S.runsAsHomeScreenApp(bare), false);
  });
});
