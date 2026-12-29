// Following a talk's EN check from the findings pane
// (site/js/source_check_follow.js): what the branch holds now, the report that
// stands for it, and what one look asks GitHub for.
const { describe, it } = require('node:test');
const assert = require('node:assert');

const {
  FOLLOW_MS,
  fetchTalkNow,
  fetchReportNow,
  fetchFreshestReport,
  reportToHold,
  lookAtSourceCheck,
} = require('../site/js/source_check_follow');
const { expectedInputs, sourceCheckState } = require('../site/js/source_check_view');

const ID = '2001-01-01_Test-Talk';
const API = 'https://api.github.com/repos/sy-tools/sy-subtitles';
const TREE = API + '/git/trees/main:talks/' + ID + '?recursive=1';
const REPORT = API + '/contents/source-check/' + ID + '.json?ref=state';
const RAW = 'https://raw.githubusercontent.com/sy-tools/sy-subtitles/state/source-check/' + ID + '.json';

const META = { title: 'Test Talk', language: 'en', videos: [{ slug: 'A', sync: 'primary' }, { slug: 'B', sync: 'ignored' }] };

function b64(value) {
  return Buffer.from(typeof value === 'string' ? value : JSON.stringify(value), 'utf8').toString('base64');
}

function tree(over) {
  const shas = Object.assign({
    'meta.yaml': 'meta1', 'transcript_en.txt': 'tr1', 'transcript_uk.txt': 'uk1',
    'A/source/en.srt': 'srcA', 'A/source/whisper.json': 'whA', 'B/source/en.srt': 'srcB',
  }, over || {});
  return { tree: Object.keys(shas).map((path) => ({ path, type: 'blob', sha: shas[path] })) };
}

function ok(body) {
  return { ok: true, status: 200, json: () => Promise.resolve(body) };
}

const NOT_FOUND = { ok: false, status: 404, json: () => Promise.resolve({ message: 'Not Found' }) };

function github(answers) {
  const asked = [];
  const fetchImpl = (url, init) => {
    asked.push({ url, init: init || {} });
    const a = answers[url];
    if (a === undefined) return Promise.resolve(NOT_FOUND);
    return Promise.resolve(typeof a === 'function' ? a() : a);
  };
  return { fetchImpl, asked, urls: () => asked.map((a) => a.url) };
}

function deps(gh, over) {
  return Object.assign({ fetchImpl: gh.fetchImpl, parseYaml: JSON.parse }, over || {});
}

function metaBlob(sha, doc) {
  return { [API + '/git/blobs/' + sha]: ok({ content: b64(doc || META), encoding: 'base64' }) };
}

function reportFor(tk, over) {
  return Object.assign({ verdict: 'clean', reasons: [], videos: [], findings: [], inputs: expectedInputs(tk) }, over || {});
}

async function talkAt(shas) {
  const gh = github(Object.assign({ [TREE]: ok(tree(shas)) }, metaBlob((shas && shas['meta.yaml']) || 'meta1')));
  return (await fetchTalkNow(API, 'tok', ID, 'main', null, deps(gh))).talk;
}

describe('fetchTalkNow', () => {
  it('reads the talk\'s folder on the branch, and its meta.yaml as that folder lists it', async () => {
    const gh = github(Object.assign({ [TREE]: ok(tree()) }, metaBlob('meta1')));
    const now = await fetchTalkNow(API, 'tok', ID, 'main', null, deps(gh));
    assert.deepStrictEqual(gh.urls(), [TREE, API + '/git/blobs/meta1']);
    assert.strictEqual(now.talk.title, 'Test Talk');
    assert.deepStrictEqual(now.talk.videos, META.videos);
    assert.deepStrictEqual(expectedInputs(now.talk), {
      ['talks/' + ID + '/meta.yaml']: 'meta1',
      ['talks/' + ID + '/transcript_en.txt']: 'tr1',
      ['talks/' + ID + '/A/source/en.srt']: 'srcA',
      ['talks/' + ID + '/A/source/whisper.json']: 'whA',
    });
    assert.deepStrictEqual(now.meta, { sha: 'meta1', doc: META });
  });

  it('asks GitHub whether the folder changed instead of trusting an answer a minute old, and says who asks', async () => {
    const gh = github(Object.assign({ [TREE]: ok(tree()) }, metaBlob('meta1')));
    await fetchTalkNow(API, 'tok', ID, 'main', null, deps(gh));
    assert.strictEqual(gh.asked[0].init.cache, 'no-cache');
    assert.strictEqual(gh.asked[0].init.headers.Authorization, 'Bearer tok');
  });

  it('does not read meta.yaml again while it is the one already read', async () => {
    const gh = github({ [TREE]: ok(tree({ 'transcript_en.txt': 'tr2' })) });
    const now = await fetchTalkNow(API, 'tok', ID, 'main', { sha: 'meta1', doc: META }, deps(gh));
    assert.deepStrictEqual(gh.urls(), [TREE]);
    assert.strictEqual(now.talk._transcriptSha.en, 'tr2');
    assert.deepStrictEqual(now.talk.videos, META.videos);
  });

  it('reads meta.yaml again once it changed: it says which videos count', async () => {
    const doc = Object.assign({}, META, { videos: [{ slug: 'A', sync: 'primary' }, { slug: 'B', sync: 'derived' }] });
    const gh = github(Object.assign({ [TREE]: ok(tree({ 'meta.yaml': 'meta2' })) }, metaBlob('meta2', doc)));
    const now = await fetchTalkNow(API, 'tok', ID, 'main', { sha: 'meta1', doc: META }, deps(gh));
    assert.deepStrictEqual(gh.urls(), [TREE, API + '/git/blobs/meta2']);
    assert.strictEqual(expectedInputs(now.talk)['talks/' + ID + '/B/source/en.srt'], 'srcB');
    assert.deepStrictEqual(now.meta, { sha: 'meta2', doc });
  });

  it('names a talk whose meta.yaml has no title by its folder, as the page does', async () => {
    const untitled = { language: 'en', videos: META.videos };
    const gh = github(Object.assign({ [TREE]: ok(tree()) }, metaBlob('meta1', untitled)));
    const now = await fetchTalkNow(API, 'tok', ID, 'main', null, deps(gh));
    assert.strictEqual(now.talk.title, ID);
  });

  it('names a branch with a slash in it', async () => {
    const url = API + '/git/trees/fix/a-talk:talks/' + ID + '?recursive=1';
    const gh = github(Object.assign({ [url]: ok(tree()) }, metaBlob('meta1')));
    assert.ok(await fetchTalkNow(API, 'tok', ID, 'fix/a-talk', null, deps(gh)));
  });

  it('answers null for a talk the branch does not hold', async () => {
    assert.strictEqual(await fetchTalkNow(API, 'tok', ID, 'main', null, deps(github({}))), null);
    const noMeta = github({ [TREE]: ok({ tree: [{ path: 'transcript_en.txt', type: 'blob', sha: 'tr1' }] }) });
    assert.strictEqual(await fetchTalkNow(API, 'tok', ID, 'main', null, deps(noMeta)), null);
  });

  it('rejects when GitHub refuses, so that nothing is concluded from it', async () => {
    const gh = github({ [TREE]: { ok: false, status: 403, json: () => Promise.resolve({ message: 'rate limit' }) } });
    await assert.rejects(fetchTalkNow(API, 'tok', ID, 'main', null, deps(gh)), /rate limit/);
  });
});

describe('fetchReportNow', () => {
  it('reads the report from the state branch through the API, not from the CDN\'s copy', async () => {
    const body = { verdict: 'clean', findings: [], inputs: { a: 'b' }, reasons: ['знахідка — ok'] };
    const gh = github({ [REPORT]: ok({ content: b64(body), encoding: 'base64' }) });
    assert.deepStrictEqual(await fetchReportNow(API, 'tok', ID, deps(gh)), body);
    assert.deepStrictEqual(gh.urls(), [REPORT]);
    assert.strictEqual(gh.asked[0].init.cache, 'no-cache');
  });

  it('answers null, never rejects, when the report cannot be read', async () => {
    assert.strictEqual(await fetchReportNow(API, 'tok', ID, deps(github({}))), null);
    const offline = { fetchImpl: () => Promise.reject(new Error('offline')) };
    assert.strictEqual(await fetchReportNow(API, 'tok', ID, offline), null);
    const bad = github({ [REPORT]: ok({ content: b64('not json'), encoding: 'base64' }) });
    assert.strictEqual(await fetchReportNow(API, 'tok', ID, deps(bad)), null);
  });
});

describe('fetchFreshestReport', () => {
  const body = { verdict: 'clean', findings: [], inputs: { a: 'b' } };

  it('asks the API when there is a token, and the CDN is not asked at all', async () => {
    const gh = github({ [REPORT]: ok({ content: b64(body) }), [RAW]: ok({ verdict: 'attention', findings: [], inputs: {} }) });
    assert.deepStrictEqual(await fetchFreshestReport(API, 'tok', ID, RAW, deps(gh)), body);
    assert.deepStrictEqual(gh.urls(), [REPORT]);
  });

  it('reads the CDN\'s copy when the API gives none: refused, or no token to ask with', async () => {
    const refused = github({ [REPORT]: { ok: false, status: 403, json: () => Promise.resolve({}) }, [RAW]: ok(body) });
    assert.deepStrictEqual(await fetchFreshestReport(API, 'tok', ID, RAW, deps(refused)), body);
    assert.deepStrictEqual(refused.urls(), [REPORT, RAW]);
    const signedOut = github({ [RAW]: ok(body) });
    assert.deepStrictEqual(await fetchFreshestReport(API, '', ID, RAW, deps(signedOut)), body);
    assert.deepStrictEqual(signedOut.urls(), [RAW]);
  });

  it('answers null, never rejects, when neither has it', async () => {
    assert.strictEqual(await fetchFreshestReport(API, 'tok', ID, RAW, deps(github({}))), null);
  });
});

describe('reportToHold', () => {
  it('takes the report read when the one held is of other files than the talk has now', async () => {
    const before = await talkAt(), now = await talkAt({ 'transcript_en.txt': 'tr2' });
    const held = reportFor(before), read = reportFor(now);
    assert.strictEqual(reportToHold(held, read, now), read);
  });

  // The raw CDN's copy can be minutes older than what the API just gave.
  it('keeps a report of the files the talk has now when an older one is read after it', async () => {
    const before = await talkAt(), now = await talkAt({ 'transcript_en.txt': 'tr2' });
    const held = reportFor(now), read = reportFor(before);
    assert.strictEqual(reportToHold(held, read, now), held);
  });

  it('takes a newer reading of the same files', async () => {
    const now = await talkAt();
    const held = reportFor(now), read = reportFor(now, { verdict: 'attention', findings: [{ kind: 'order' }] });
    assert.strictEqual(reportToHold(held, read, now), read);
  });

  it('takes whatever was read when neither is of the files the talk has now', async () => {
    const now = await talkAt({ 'transcript_en.txt': 'tr3' });
    const held = reportFor(await talkAt()), read = reportFor(await talkAt({ 'transcript_en.txt': 'tr2' }));
    assert.strictEqual(reportToHold(held, read, now), read);
  });

  it('keeps what it has when nothing that is a report was read', async () => {
    const now = await talkAt();
    const held = reportFor(now);
    assert.strictEqual(reportToHold(held, null, now), held);
    assert.strictEqual(reportToHold(held, { message: 'Not Found' }, now), held);
    assert.strictEqual(reportToHold(null, null, now), null);
  });
});

describe('lookAtSourceCheck', () => {
  function state(gh, over) {
    return Object.assign({ api: API, token: 'tok', talkId: ID, branchPath: 'main', rawReportUrl: RAW,
      talk: null, meta: null, report: null, parseYaml: JSON.parse, fetchImpl: gh.fetchImpl }, over || {});
  }

  it('looks every half a minute', () => {
    assert.strictEqual(FOLLOW_MS, 30 * 1000);
  });

  it('asks for the folder alone while the report held is of the files it lists', async () => {
    const tk = await talkAt();
    const gh = github({ [TREE]: ok(tree()) });
    const held = reportFor(tk);
    const seen = await lookAtSourceCheck(state(gh, { talk: tk, meta: { sha: 'meta1', doc: META }, report: held }));
    assert.deepStrictEqual(gh.urls(), [TREE]);
    assert.strictEqual(seen.report, held);
    assert.strictEqual(sourceCheckState(seen.report, seen.talk), 'clean');
  });

  it('sees that the folder moved: the report held no longer stands, and the one on the state branch is asked for', async () => {
    const tk = await talkAt();
    const held = reportFor(tk);
    const gh = github({ [TREE]: ok(tree({ 'transcript_en.txt': 'tr2' })), [REPORT]: ok({ content: b64(held) }) });
    const seen = await lookAtSourceCheck(state(gh, { talk: tk, meta: { sha: 'meta1', doc: META }, report: held }));
    assert.deepStrictEqual(gh.urls(), [TREE, REPORT]);
    assert.strictEqual(seen.talk._transcriptSha.en, 'tr2');
    assert.strictEqual(sourceCheckState(seen.report, seen.talk), 'pending');
  });

  it('takes the report of the new files as soon as the state branch has it', async () => {
    const before = await talkAt(), now = await talkAt({ 'transcript_en.txt': 'tr2' });
    const fresh = reportFor(now, { verdict: 'attention', findings: [{ kind: 'order' }] });
    const gh = github({ [TREE]: ok(tree({ 'transcript_en.txt': 'tr2' })), [REPORT]: ok({ content: b64(fresh) }) });
    const seen = await lookAtSourceCheck(state(gh, { talk: now, meta: { sha: 'meta1', doc: META }, report: reportFor(before) }));
    assert.deepStrictEqual(seen.report, fresh);
    assert.strictEqual(sourceCheckState(seen.report, seen.talk), 'attention');
  });

  it('reads the files the page did not have: a first look has no meta.yaml read yet', async () => {
    const gh = github(Object.assign({ [TREE]: ok(tree()) }, metaBlob('meta1')));
    const seen = await lookAtSourceCheck(state(gh, { report: reportFor(await talkAt()) }));
    assert.deepStrictEqual(gh.urls(), [TREE, API + '/git/blobs/meta1']);
    assert.deepStrictEqual(seen.meta, { sha: 'meta1', doc: META });
  });

  // An address that has not signed in gets 60 answers an hour from the API
  // for the whole page, and the raw CDN counts none.
  it('asks the API nothing without a token: the raw copy, and only while the report does not stand', async () => {
    const before = await talkAt(), now = await talkAt({ 'transcript_en.txt': 'tr2' });
    const fresh = reportFor(now);
    const gh = github({ [RAW]: ok(fresh) });
    const seen = await lookAtSourceCheck(state(gh, { token: '', talk: now, report: reportFor(before) }));
    assert.deepStrictEqual(gh.urls(), [RAW]);
    assert.deepStrictEqual(seen.report, fresh);
    assert.strictEqual(seen.talk, now);

    const quiet = github({});
    await lookAtSourceCheck(state(quiet, { token: '', talk: now, report: fresh }));
    assert.deepStrictEqual(quiet.urls(), []);
  });

  // A signed-out visitor is shown the findings in the same state: a refusal
  // must not leave a signed-in one with less.
  it('reads the CDN\'s copy of the report when the API refuses the folder', async () => {
    const before = await talkAt(), now = await talkAt({ 'transcript_en.txt': 'tr2' });
    const fresh = reportFor(now);
    const gh = github({ [TREE]: { ok: false, status: 403, json: () => Promise.resolve({ message: 'rate limit' }) }, [RAW]: ok(fresh) });
    const seen = await lookAtSourceCheck(state(gh, { talk: now, report: reportFor(before) }));
    assert.deepStrictEqual(gh.urls(), [TREE, RAW]);
    assert.deepStrictEqual(seen.report, fresh);
    assert.strictEqual(seen.unauthorized, undefined);
  });

  it('says so when GitHub no longer knows the token', async () => {
    const tk = await talkAt();
    const gh = github({ [TREE]: { ok: false, status: 401, json: () => Promise.resolve({ message: 'Bad credentials' }) } });
    const seen = await lookAtSourceCheck(state(gh, { talk: tk, report: reportFor(tk) }));
    assert.strictEqual(seen.unauthorized, true);
  });

  it('reads the report again when the one at hand could not be read', async () => {
    const tk = await talkAt();
    const fresh = reportFor(tk);
    const gh = github({ [TREE]: ok(tree()), [REPORT]: ok({ content: b64(fresh) }) });
    const seen = await lookAtSourceCheck(state(gh, { talk: tk, meta: { sha: 'meta1', doc: META }, report: null }));
    assert.deepStrictEqual(seen.report, fresh);
  });

  it('never rejects, and concludes nothing from a refusal: what was held stays', async () => {
    const tk = await talkAt();
    const held = reportFor(tk), meta = { sha: 'meta1', doc: META };
    const refused = { fetchImpl: () => Promise.resolve({ ok: false, status: 403, json: () => Promise.resolve({ message: 'rate limit' }) }) };
    assert.deepStrictEqual(await lookAtSourceCheck(state(refused, { talk: tk, meta, report: held })), { talk: tk, meta, report: held });
    const offline = { fetchImpl: () => Promise.reject(new Error('offline')) };
    assert.deepStrictEqual(await lookAtSourceCheck(state(offline, { talk: tk, meta, report: held })), { talk: tk, meta, report: held });
  });

  it('gives a request that never answers its time and no more', async () => {
    const tk = await talkAt();
    const held = reportFor(tk);
    const stalled = { fetchImpl: () => new Promise(() => {}) };
    const seen = await lookAtSourceCheck(state(stalled, { talk: tk, report: held, timeoutMs: 20 }));
    assert.strictEqual(seen.report, held);
  });
});
