// Parity tests for the canonical talk slugify (JS twin of tools/talk_slug.py).
// Reads the SAME fixture as tests/test_talk_slug.py so the two implementations
// cannot drift apart silently.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { slugify, SLUG_MAX_LEN } = require('../site/js/talk_slug.js');

const fixture = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'fixtures', 'slug_cases.json'), 'utf8')
);

for (const c of fixture.cases) {
  test(`slugify(${JSON.stringify(c.input)}) === ${JSON.stringify(c.expected)}`, () => {
    assert.strictEqual(slugify(c.input), c.expected);
  });
}

test('slugify matches the SPA for the Raksha Bandhan talk', () => {
  assert.strictEqual(slugify('Raksha Bandhan and Maryadas'), 'Raksha-Bandhan-and-Maryadas');
});

test('the slug length limit is the fixture\'s', () => {
  assert.strictEqual(SLUG_MAX_LEN, fixture.max_len);
});

// Twin of VIDEO_SLUG_RE in tools/workflow_validation.py, held to it by the
// fixture's video_slugs.
const { VIDEO_SLUG_RE } = require('../site/js/talk_slug.js');

for (const slug of fixture.video_slugs.valid) {
  test(`VIDEO_SLUG_RE accepts ${JSON.stringify(slug)}`, () => {
    assert.ok(VIDEO_SLUG_RE.test(slug));
  });
}

for (const slug of fixture.video_slugs.invalid) {
  test(`VIDEO_SLUG_RE refuses ${JSON.stringify(slug)}`, () => {
    assert.ok(!VIDEO_SLUG_RE.test(slug));
  });
}

test('every slug slugify names is a video slug', () => {
  for (const c of fixture.cases) {
    if (c.expected) assert.ok(VIDEO_SLUG_RE.test(slugify(c.input)), c.input);
  }
});

test('a video slug may be exactly as long as the slug limit and no longer', () => {
  assert.ok(VIDEO_SLUG_RE.test('x'.repeat(fixture.max_len)));
  assert.ok(VIDEO_SLUG_RE.test('_' + 'x'.repeat(fixture.max_len - 1)));
  assert.ok(!VIDEO_SLUG_RE.test('x'.repeat(fixture.max_len + 1)));
});

// The talk and video ids of a #/preview or #/review link go into raw file URLs
// and the localStorage keys of a draft, and anyone can write a link.
const { talkHashTarget } = require('../site/js/talk_slug.js');

test('talkHashTarget names the view and the ids of a talk link', () => {
  assert.deepStrictEqual(talkHashTarget('/preview/2001-01-01_A/Video-1'),
    { view: 'preview', talkId: '2001-01-01_A', videoSlug: 'Video-1' });
  assert.deepStrictEqual(talkHashTarget('/review/2001-01-01_A/findings?left=uk'),
    { view: 'review', talkId: '2001-01-01_A', videoSlug: '' });
  assert.deepStrictEqual(talkHashTarget('/preview/T/V?x=1'), { view: 'preview', talkId: 'T', videoSlug: 'V' });
  assert.deepStrictEqual(talkHashTarget('/preview/T'), { view: 'preview', talkId: 'T', videoSlug: '' });
});

test('talkHashTarget accepts every folder name the corpus has', () => {
  assert.strictEqual(talkHashTarget('/review/_SAHAJ_TIMES_PODCAST_S.3_E.15').talkId, '_SAHAJ_TIMES_PODCAST_S.3_E.15');
  const long = '2001-01-01_' + 'a'.repeat(108);
  assert.strictEqual(talkHashTarget('/review/' + long).talkId, long);
});

for (const hash of [
  '/preview/x/..\\..\\..\\F\\talks\\T\\V\\final\\uk.srt?v=B#',
  '/preview/..\\..\\evil/V',
  '/review/..\\..\\..\\..\\evil\\repo\\main\\x',
  '/review/..', '/review/.', '/preview/T/..', '/review/a%2F..', '/review/a#b', '/review/-rf', '/review/', '/preview//V',
  '/', '/add', '/previewer/T/V',
]) {
  test(`talkHashTarget refuses ${JSON.stringify(hash)}`, () => {
    assert.strictEqual(talkHashTarget(hash), null);
  });
}
