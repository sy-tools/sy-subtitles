const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert');
const { CACHE_SCHEMA, buildManifest, manifestOf } = require('../site/js/manifest_build');
const { reviewSourceSrtLangs } = require('../site/js/review_source_srt');

const TALK = '2001-01-01_Test-Talk';

function blob(path, sha) {
  return { path: path, type: 'blob', sha: sha || 'sha:' + path };
}

function talkById(manifest, id) {
  return manifest.talks.find((t) => t.id === id);
}

// Plain copies, so deepStrictEqual compares contents and not prototypes.
function plain(obj) {
  return JSON.parse(JSON.stringify(obj));
}

describe('buildManifest', () => {
  it('builds a talk from the files its folder holds', () => {
    const m = buildManifest([
      blob('talks/' + TALK + '/meta.yaml', 'm1'),
      blob('talks/' + TALK + '/transcript_en.txt', 't-en'),
      blob('talks/' + TALK + '/transcript_uk.txt', 't-uk'),
      blob('talks/' + TALK + '/review_report.md'),
      blob('talks/' + TALK + '/Video/source/whisper.json', 'w1'),
      blob('talks/' + TALK + '/Video/source/en.srt', 's-en'),
      blob('talks/' + TALK + '/Video/final/uk.srt', 'f-uk'),
      blob('talks/' + TALK + '/Video/final/en.srt', 'f-en'),
      blob('talks/' + TALK + '/_for_Amruta/transcript_uk.txt'),
      blob('talks/ORPHAN/transcript_en.txt'),
    ]);
    assert.deepStrictEqual(m.talks.map((t) => t.id), [TALK]);
    const t = m.talks[0];
    assert.strictEqual(t._metaBlobSha, 'm1');
    assert.strictEqual(t.hasEn, true);
    assert.strictEqual(t.hasUk, true);
    assert.strictEqual(t.hasReviewReport, true);
    assert.deepStrictEqual(t.transcripts, ['en', 'uk']);
    assert.deepStrictEqual(plain(t._transcriptSha), { en: 't-en', uk: 't-uk' });
    assert.deepStrictEqual(t._whisperSlugs, ['Video']);
    assert.deepStrictEqual(plain(t._whisperSha), { Video: 'w1' });
    assert.deepStrictEqual(t._srtSlugs, ['Video']);
    assert.deepStrictEqual(plain(t._srtSha), { 'Video/uk': 'f-uk', 'Video/en': 'f-en' });
    assert.deepStrictEqual(plain(t._srtLangs), { Video: ['uk', 'en'] });
    assert.deepStrictEqual(plain(t._srcSrtSha), { 'Video/en': 's-en' });
    assert.deepStrictEqual(plain(t._srcSrtLangs), { Video: ['en'] });
    assert.deepStrictEqual(t.packageFiles, ['transcript_uk.txt']);
  });

  it('sorts talks by id', () => {
    const m = buildManifest([blob('talks/b/meta.yaml'), blob('talks/a/meta.yaml')]);
    assert.deepStrictEqual(m.talks.map((t) => t.id), ['a', 'b']);
  });
});

describe('manifestOf', () => {
  const COMMIT = 'a'.repeat(40);
  const tree = [blob('talks/a/meta.yaml', 's1'), blob('talks/b/meta.yaml', 's2')];

  it('is the list of a commit, and says which shape it has', () => {
    const m = manifestOf({ sha: COMMIT, tree: tree });
    assert.deepStrictEqual([m.commitSha, m.treeSha, m._schema], [COMMIT, 'aaaaaaa', CACHE_SCHEMA]);
    assert.ok(CACHE_SCHEMA >= 1);
    assert.deepStrictEqual(m.talks.map((t) => [t.id, t.title, t._metaSha]), [['a', '', 's1'], ['b', '', 's2']]);
  });

  it('takes over what is known of a talk whose meta.yaml is still the same', () => {
    const known = { talks: [{ id: 'a', title: 'A', _metaSha: 's1' }, { id: 'b', title: 'B', _metaSha: 'before' }] };
    assert.deepStrictEqual(manifestOf({ sha: COMMIT, tree: tree }, known).talks.map((t) => t.title), ['A', '']);
  });

  it('takes over nothing where the read is not pinned to a commit', () => {
    const known = { talks: [{ id: 'a', title: 'A', _metaSha: 's1' }] };
    const m = manifestOf({ tree: tree }, known);
    assert.deepStrictEqual([m.commitSha, m.talks[0].title, m.talks[0]._metaSha], ['', '', '']);
  });

  it('takes over the date of the same commit, never that of another', () => {
    const known = (sha) => ({ commitSha: sha, commitDate: '2026-12-24T10:00:00Z', talks: [] });
    assert.strictEqual(manifestOf({ sha: COMMIT, tree: tree }, known(COMMIT)).commitDate, '2026-12-24T10:00:00Z');
    assert.ok(!manifestOf({ sha: COMMIT, tree: tree }, known('b'.repeat(40))).commitDate);
  });
});

// A folder name from the tree is a key into several maps. Named `__proto__`,
// it must stay an ordinary key: on a plain {} it reads back Object.prototype
// and the writes meant for the talk land on every object in the app.
describe('buildManifest with a folder named __proto__', () => {
  const before = new Set(Object.getOwnPropertyNames(Object.prototype));

  afterEach(() => {
    for (const name of Object.getOwnPropertyNames(Object.prototype)) {
      if (!before.has(name)) delete Object.prototype[name];
    }
  });

  const tree = [
    blob('talks/__proto__/meta.yaml', 'm-proto'),
    blob('talks/__proto__/transcript_en.txt', 't-proto'),
    blob('talks/__proto__/review_report.md'),
    blob('talks/__proto__/Video/final/uk.srt', 'f-proto'),
    blob('talks/' + TALK + '/meta.yaml', 'm1'),
    blob('talks/' + TALK + '/transcript_uk.txt', 't-uk'),
    blob('talks/' + TALK + '/__proto__/source/whisper.json', 'w-proto'),
    blob('talks/' + TALK + '/__proto__/source/en.srt', 's-proto'),
    blob('talks/' + TALK + '/__proto__/final/uk.srt', 'f-uk'),
  ];

  it('adds nothing to Object.prototype', () => {
    try { buildManifest(tree); } catch (e) { /* the pollution is what is asserted */ }
    assert.deepStrictEqual(Object.getOwnPropertyNames(Object.prototype).filter((n) => !before.has(n)), []);
    assert.strictEqual(Object.prototype._metaBlobSha, undefined);
    assert.strictEqual(({}).hasEn, undefined);
  });

  it('builds that talk like any other', () => {
    const t = talkById(buildManifest(tree), '__proto__');
    assert.ok(t, 'talk __proto__ is listed');
    assert.strictEqual(Object.getPrototypeOf(t), Object.prototype);
    assert.strictEqual(t._metaBlobSha, 'm-proto');
    assert.strictEqual(t.hasEn, true);
    assert.strictEqual(t.hasReviewReport, true);
    assert.deepStrictEqual(t._srtLangs.Video, ['uk']);
  });

  it('builds a video slug named __proto__ like any other, and the talk beside it', () => {
    const m = buildManifest(tree);
    assert.deepStrictEqual(m.talks.map((t) => t.id).sort(), ['2001-01-01_Test-Talk', '__proto__']);
    const t = talkById(m, TALK);
    assert.strictEqual(t.hasUk, true);
    assert.deepStrictEqual(t._whisperSlugs, ['__proto__']);
    assert.strictEqual(t._whisperSha['__proto__'], 'w-proto');
    assert.deepStrictEqual(t._srtSlugs, ['__proto__']);
    assert.deepStrictEqual(t._srtLangs['__proto__'], ['uk']);
    assert.deepStrictEqual(t._srcSrtLangs['__proto__'], ['en']);
    assert.strictEqual(t._srcSrtSha['__proto__/en'], 's-proto');
  });

  it('keeps those keys through the localStorage round trip', () => {
    const cached = JSON.parse(JSON.stringify(buildManifest(tree)));
    const t = talkById(cached, TALK);
    assert.deepStrictEqual(t._srtLangs['__proto__'], ['uk']);
    assert.strictEqual(t._whisperSha['__proto__'], 'w-proto');
    assert.deepStrictEqual(reviewSourceSrtLangs(t, '__proto__'), ['en']);
    assert.ok(talkById(cached, '__proto__'));
  });
});
