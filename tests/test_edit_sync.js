const { describe, it } = require('node:test');
const assert = require('node:assert');
const { pageWithOwnCode } = require('./spa_sources');
const { sanitizeInvisible } = require('../site/js/text_sanitize');
const {
  syncFilePath, syncBaseKey, collectSyncEntries, applySyncEntries,
  mergeSyncDocs, makeSyncDoc, flattenDoc, unflattenDoc,
  srtSyncTarget, transcriptSyncTarget,
} = require('../site/js/edit_sync');

const TALK = '1979-09-27_Shri-Kundalini-Shakti-And-Shri-Jesus-Bombay';

// Minimal localStorage double (same surface the module touches).
function memStorage(init) {
  const m = new Map(Object.entries(init || {}));
  return {
    get length() { return m.size; },
    key(i) { const k = Array.from(m.keys()); return i < k.length ? k[i] : null; },
    getItem(k) { return m.has(k) ? m.get(k) : null; },
    setItem(k, v) { m.set(k, String(v)); },
    removeItem(k) { m.delete(k); },
  };
}

describe('names', () => {
  it('syncFilePath and syncBaseKey are talk-scoped', () => {
    assert.strictEqual(syncFilePath(TALK), '.review-sync/' + TALK + '.json');
    assert.strictEqual(syncBaseKey(TALK), 'sy_sync_base_' + TALK);
  });
  it('target-scoped paths/keys nest the target', () => {
    assert.strictEqual(syncFilePath(TALK, 'video1-uk'), '.review-sync/' + TALK + '/video1-uk.json');
    assert.strictEqual(syncBaseKey(TALK, 'video1-uk'), 'sy_sync_base_' + TALK + '__video1-uk');
  });
});

describe('sync targets (file-scoped)', () => {
  it('srtSyncTarget claims the canonical block store and same-final-lang legacy leftovers', () => {
    const tgt = srtSyncTarget(TALK, 'video1', 'uk');
    assert.strictEqual(tgt.slug, 'video1-uk');
    assert.ok(tgt.filter('srt_edits_' + TALK + '_video1_uk'));
    assert.ok(tgt.filter('review_srt_' + TALK + '_video1_en_uk'));
    assert.ok(tgt.filter('review_srt_' + TALK + '_video1_hi_uk'));
    // other lang / other video / preview markers / canonical of another lang
    assert.ok(!tgt.filter('srt_edits_' + TALK + '_video1_de'));
    assert.ok(!tgt.filter('review_srt_' + TALK + '_video1_en_de'));
    assert.ok(!tgt.filter('srt_edits_' + TALK + '_video2_uk'));
    assert.ok(!tgt.filter('preview_' + TALK + '_video1'));
    assert.ok(!tgt.filter('review_' + TALK));
  });
  it('transcriptSyncTarget claims only its own language\'s transcript review entry', () => {
    const tgt = transcriptSyncTarget(TALK, 'uk');
    assert.strictEqual(tgt.slug, 'transcript-uk');
    assert.ok(tgt.filter('review_transcript_' + TALK + '_uk'));
    assert.ok(!tgt.filter('review_transcript_' + TALK + '_en'));
    assert.ok(!tgt.filter('srt_edits_' + TALK + '_video1_uk'));
    assert.ok(!tgt.filter('preview_' + TALK + '_video1'));
  });
  it('the English and the Ukrainian transcript keep separate drafts', () => {
    const en = transcriptSyncTarget(TALK, 'en');
    const uk = transcriptSyncTarget(TALK, 'uk');
    assert.notStrictEqual(en.editsKey, uk.editsKey);
    assert.ok(!en.filter(uk.editsKey));
    assert.ok(!uk.filter(en.editsKey));
  });
  it('the draft kept from before drafts had a language is synced into no transcript', () => {
    assert.ok(!transcriptSyncTarget(TALK, 'uk').filter('review_' + TALK));
    assert.ok(!transcriptSyncTarget(TALK, 'en').filter('review_' + TALK));
    assert.deepStrictEqual(transcriptSyncTarget(TALK, 'uk').legacyEditsKeys, ['review_' + TALK]);
  });
  it('every language\'s draft is in its own talk\'s sync space, the kept old one too', () => {
    const { isSyncSpaceKey } = require('../site/js/edit_sync');
    assert.ok(isSyncSpaceKey('review_transcript_' + TALK + '_uk', TALK));
    assert.ok(isSyncSpaceKey('review_transcript_' + TALK + '_hi', TALK));
    assert.ok(isSyncSpaceKey('review_' + TALK, TALK));
    assert.ok(!isSyncSpaceKey('review_transcript_' + TALK + '_uk', '1979-09-27_Shri'));
    assert.ok(!isSyncSpaceKey('review_transcript_' + TALK + '_uk_x', TALK));
  });
  it('each target names the one file its PR commits', () => {
    assert.strictEqual(srtSyncTarget(TALK, 'video1', 'uk').filePath, 'talks/' + TALK + '/video1/final/uk.srt');
    assert.strictEqual(transcriptSyncTarget(TALK, 'hi').filePath, 'talks/' + TALK + '/transcript_hi.txt');
  });
  it('each target finds the blob of its file in a list', () => {
    const { buildManifest } = require('../site/js/manifest_build');
    const targets = [srtSyncTarget(TALK, 'video1', 'uk'), srtSyncTarget(TALK, 'video1', 'hi'),
      transcriptSyncTarget(TALK, 'uk'), transcriptSyncTarget(TALK, 'hi')];
    const files = targets.map((tgt) => ({ path: tgt.filePath, type: 'blob', sha: 'blob of ' + tgt.slug }));
    const [talk] = buildManifest([{ path: 'talks/' + TALK + '/meta.yaml', type: 'blob' }, ...files]).talks;
    targets.forEach((tgt) => assert.strictEqual(tgt.shaIn(talk), 'blob of ' + tgt.slug));
    assert.strictEqual(srtSyncTarget(TALK, 'video2', 'uk').shaIn(talk), undefined);
    targets.forEach((tgt) => assert.strictEqual(tgt.shaIn(null), undefined));
  });
  it('each target names the one entry whose edits are keyed by the file\'s own index', () => {
    const srt = srtSyncTarget(TALK, 'video1', 'uk');
    assert.strictEqual(srt.editsKey, 'srt_edits_' + TALK + '_video1_uk');
    assert.strictEqual(srt.fileKind, 'srt');
    assert.ok(srt.filter(srt.editsKey));
    const transcript = transcriptSyncTarget(TALK, 'hi');
    assert.strictEqual(transcript.editsKey, 'review_transcript_' + TALK + '_hi');
    assert.strictEqual(transcript.fileKind, 'transcript');
    assert.ok(transcript.filter(transcript.editsKey));
  });
});

describe('collectSyncEntries', () => {
  it('collects review, review_srt and preview entries for the talk only', () => {
    const storage = memStorage({
      ['review_' + TALK]: JSON.stringify({ marks: { 3: 'note' }, edits: { 7: 'текст' } }),
      ['review_srt_' + TALK + '_video1_en_uk']: JSON.stringify({ marks: {}, edits: { 1: 'a' } }),
      ['preview_' + TALK + '_video1']: JSON.stringify({ mode: 'edit', markers: [], edits: { uk: { 4: 'x' } } }),
      'review_2000-07-02_Other-Talk': JSON.stringify({ marks: { 1: 'other' }, edits: {} }),
      ['sy_review_mode_' + TALK]: '{"mode":"srt"}',
      ['sy.preview_pos.' + TALK + '.video1']: '17',
    });
    const entries = collectSyncEntries(TALK, storage);
    assert.deepStrictEqual(Object.keys(entries).sort(), [
      'preview_' + TALK + '_video1',
      'review_' + TALK,
      'review_srt_' + TALK + '_video1_en_uk',
    ]);
    assert.strictEqual(entries['review_' + TALK].edits[7], 'текст');
  });
  it('drops empty entries and unparseable values', () => {
    const storage = memStorage({
      ['review_' + TALK]: JSON.stringify({ marks: {}, edits: {} }),
      ['preview_' + TALK + '_v']: JSON.stringify({ mode: 'edit', markers: [], edits: { uk: {} } }),
      ['review_srt_' + TALK + '_v_en_uk']: 'not json',
    });
    assert.deepStrictEqual(collectSyncEntries(TALK, storage), {});
  });
});

describe('applySyncEntries', () => {
  it('writes entries, removes stale sync-space keys, reports real changes', () => {
    const storage = memStorage({
      ['review_' + TALK]: JSON.stringify({ marks: {}, edits: { 1: 'old' } }),
      ['review_srt_' + TALK + '_v_en_uk']: JSON.stringify({ marks: {}, edits: { 2: 'gone' } }),
      ['sy_review_mode_' + TALK]: '{"mode":"srt"}',
    });
    const entries = {
      ['review_' + TALK]: { marks: {}, edits: { 1: 'new' } },
      ['preview_' + TALK + '_v']: { mode: 'edit', markers: [], edits: { uk: { 3: 'x' } } },
    };
    const changed = applySyncEntries(TALK, entries, storage).sort();
    assert.deepStrictEqual(changed, [
      'preview_' + TALK + '_v',
      'review_' + TALK,
      'review_srt_' + TALK + '_v_en_uk',
    ]);
    assert.strictEqual(JSON.parse(storage.getItem('review_' + TALK)).edits[1], 'new');
    assert.strictEqual(storage.getItem('review_srt_' + TALK + '_v_en_uk'), null);
    // untouched: non-sync-space key survives
    assert.strictEqual(storage.getItem('sy_review_mode_' + TALK), '{"mode":"srt"}');
  });
  it('reports no changes when the storage already matches', () => {
    const entry = { marks: { 1: 'm' }, edits: {} };
    const storage = memStorage({ ['review_' + TALK]: JSON.stringify(entry) });
    const changed = applySyncEntries(TALK, { ['review_' + TALK]: entry }, storage);
    assert.deepStrictEqual(changed, []);
  });
  it('a key filter scopes both collection and stale-deletion to one target', () => {
    const CK = 'srt_edits_' + TALK + '_video1_uk';
    const storage = memStorage({
      [CK]: JSON.stringify({ 4: 'sub' }),
      ['review_' + TALK]: JSON.stringify({ marks: {}, edits: { 1: 'transcript' } }),
    });
    const tgt = srtSyncTarget(TALK, 'video1', 'uk');
    // collection sees only the target's key
    assert.deepStrictEqual(Object.keys(collectSyncEntries(TALK, storage, tgt.filter)), [CK]);
    // applying an EMPTY target doc removes the target's key but must NOT touch
    // the transcript key that belongs to a different target
    const changed = applySyncEntries(TALK, {}, storage, tgt.filter);
    assert.deepStrictEqual(changed, [CK]);
    assert.strictEqual(storage.getItem(CK), null);
    assert.ok(storage.getItem('review_' + TALK), 'other-target key survives');
  });
});

describe('mergeSyncDocs (three-way, per item)', () => {
  const K = 'review_' + TALK;
  function doc(edits, marks) { return { [K]: { marks: marks || {}, edits: edits } }; }

  it('adopts a remote-only addition', () => {
    const r = mergeSyncDocs(doc({}), doc({}), doc({ 5: 'remote' }));
    assert.strictEqual(r.entries[K].edits[5], 'remote');
    assert.strictEqual(r.changedVsLocal, true);
    assert.strictEqual(r.changedVsRemote, false);
  });
  it('keeps a local-only addition', () => {
    const r = mergeSyncDocs(doc({}), doc({ 5: 'local' }), doc({}));
    assert.strictEqual(r.entries[K].edits[5], 'local');
    assert.strictEqual(r.changedVsLocal, false);
    assert.strictEqual(r.changedVsRemote, true);
  });
  it('a local delete wins over an unchanged remote copy', () => {
    const base = doc({ 5: 'v' });
    const r = mergeSyncDocs(base, doc({}), doc({ 5: 'v' }));
    assert.strictEqual(r.entries[K], undefined); // entry emptied out entirely
    assert.strictEqual(r.changedVsRemote, true);
  });
  it('a remote delete is adopted when local did not touch the item', () => {
    const base = doc({ 5: 'v', 6: 'w' });
    const r = mergeSyncDocs(base, doc({ 5: 'v', 6: 'w' }), doc({ 6: 'w' }));
    assert.deepStrictEqual(r.entries[K].edits, { 6: 'w' });
    assert.strictEqual(r.changedVsLocal, true);
  });
  it('both changed differently: local wins and the loser is flagged for re-push', () => {
    const base = doc({ 5: 'v' });
    const r = mergeSyncDocs(base, doc({ 5: 'mine' }), doc({ 5: 'theirs' }));
    assert.strictEqual(r.entries[K].edits[5], 'mine');
    assert.strictEqual(r.changedVsRemote, true);
    assert.strictEqual(r.changedVsLocal, false);
  });
  it('independent items from both sides merge item-by-item', () => {
    const base = doc({ 1: 'a' });
    const r = mergeSyncDocs(base, doc({ 1: 'a', 2: 'local' }), doc({ 1: 'a', 3: 'remote' }));
    assert.deepStrictEqual(r.entries[K].edits, { 1: 'a', 2: 'local', 3: 'remote' });
    assert.strictEqual(r.changedVsLocal, true);
    assert.strictEqual(r.changedVsRemote, true);
  });
  it('empty local + non-empty remote adopts remote with nothing to push', () => {
    const r = mergeSyncDocs({}, {}, doc({ 5: 'remote' }, { 2: 'note' }));
    assert.deepStrictEqual(r.entries[K].edits, { 5: 'remote' });
    assert.deepStrictEqual(r.entries[K].marks, { 2: 'note' });
    assert.strictEqual(r.changedVsLocal, true);
    assert.strictEqual(r.changedVsRemote, false);
  });
  it('merges preview language-scoped edits and markers by identity', () => {
    const PK = 'preview_' + TALK + '_v';
    const m1 = { time: 10.5, tc: '00:00:10', text: 'sub a', comment: '' };
    const m1edited = { time: 10.5, tc: '00:00:10', text: 'sub a', comment: 'local note' };
    const m2 = { time: 99, tc: '00:01:39', text: 'sub b', comment: 'remote note' };
    const base = { [PK]: { mode: 'marker', markers: [m1], edits: { uk: { 1: 'x' } } } };
    const local = { [PK]: { mode: 'marker', markers: [m1edited], edits: { uk: { 1: 'x' } } } };
    const remote = { [PK]: { mode: 'marker', markers: [m1, m2], edits: { uk: { 1: 'x', 9: 'remote' } } } };
    const r = mergeSyncDocs(base, local, remote);
    const merged = r.entries[PK];
    assert.strictEqual(merged.markers.length, 2);
    assert.strictEqual(merged.markers.find((m) => m.time === 10.5).comment, 'local note');
    assert.strictEqual(merged.markers.find((m) => m.time === 99).comment, 'remote note');
    assert.deepStrictEqual(merged.edits.uk, { 1: 'x', 9: 'remote' });
    // markers stay sorted by time
    assert.ok(merged.markers[0].time <= merged.markers[1].time);
  });
});

describe('mergeSyncDocs against a remote that never held our base', () => {
  const KEY = 'review_' + TALK;
  const entry = (edits) => ({ [KEY]: { marks: {}, edits } });
  const foreign = { remoteNeverSawBase: true };

  it('an item the remote lacks is not a deletion: it was never there to delete', () => {
    const base = entry({ 1: 'one', 2: 'two' });
    const merged = mergeSyncDocs(base, base, entry({ 7: 'seven' }), foreign);
    assert.deepStrictEqual(merged.entries[KEY].edits, { 1: 'one', 2: 'two', 7: 'seven' });
    assert.strictEqual(merged.changedVsRemote, true, 'and the remote has yet to receive it');
    assert.strictEqual(merged.changedVsLocal, true);
  });

  it('without the option the same docs read as a deletion (a remote that descends from the base)', () => {
    const base = entry({ 1: 'one', 2: 'two' });
    const merged = mergeSyncDocs(base, base, entry({ 7: 'seven' }));
    assert.deepStrictEqual(merged.entries[KEY].edits, { 7: 'seven' });
  });

  it('everything else merges as ever: a local deletion stands, a local change wins, a remote value is taken', () => {
    const base = entry({ 1: 'one', 2: 'two', 3: 'three' });
    const local = entry({ 2: 'two, reworded', 3: 'three' });           // 1 deleted, 2 changed
    const remote = entry({ 1: 'one', 2: 'TWO', 3: 'THREE' });
    const merged = mergeSyncDocs(base, local, remote, foreign);
    assert.deepStrictEqual(merged.entries[KEY].edits, { 2: 'two, reworded', 3: 'THREE' });
  });
});

describe('flatten/unflatten shape stability', () => {
  it('round-trips entries to the exact JSON the app itself stores', () => {
    // Byte-identical shapes matter: doFlush's "unchanged" fast path and
    // applySyncEntries' change detection compare JSON strings.
    const PK = 'preview_' + TALK + '_v';
    const RK = 'review_' + TALK;
    const m = { time: 5, tc: '00:00:05', text: 'sub', comment: 'c' };
    const preview = { mode: 'edit', markers: [m], edits: { uk: { 1: 'x' } } };
    const review = { marks: { 2: 'note' }, edits: { 1: 'y' } };
    const rt = unflattenDoc(flattenDoc({ [PK]: preview, [RK]: review }));
    assert.strictEqual(JSON.stringify(rt[PK]), JSON.stringify(preview));
    assert.strictEqual(JSON.stringify(rt[RK]), JSON.stringify(review));
    assert.ok(!('marks' in rt[PK]), 'preview entries carry no marks field');
    assert.ok(!('markers' in rt[RK]), 'review entries carry no markers field');
  });
});

describe('canonical srt_edits entries (shared preview/review block store)', () => {
  const CK = 'srt_edits_' + TALK + '_video1_uk';

  it('collectSyncEntries picks up canonical keys and drops empty maps', () => {
    const storage = memStorage({
      [CK]: JSON.stringify({ 4: 'правка' }),
      ['srt_edits_' + TALK + '_video1_en']: JSON.stringify({}),
      'srt_edits_2000-07-02_Other-Talk_v_uk': JSON.stringify({ 1: 'other' }),
    });
    const entries = collectSyncEntries(TALK, storage);
    assert.deepStrictEqual(Object.keys(entries), [CK]);
    assert.deepStrictEqual(entries[CK], { 4: 'правка' });
  });

  it('applySyncEntries removes stale canonical keys absent from the doc', () => {
    const storage = memStorage({ [CK]: JSON.stringify({ 4: 'gone' }) });
    const changed = applySyncEntries(TALK, {}, storage);
    assert.deepStrictEqual(changed, [CK]);
    assert.strictEqual(storage.getItem(CK), null);
  });

  it('round-trips to the exact JSON saveSrtEdits stores', () => {
    const entry = { 2: 'а', 11: 'б' };
    const rt = unflattenDoc(flattenDoc({ [CK]: entry }));
    assert.strictEqual(JSON.stringify(rt[CK]), JSON.stringify(entry));
    assert.ok(!('marks' in rt[CK]) && !('edits' in rt[CK]),
      'canonical entries stay a plain block map');
  });

  it('merges canonical entries per block', () => {
    const base = { [CK]: { 1: 'a' } };
    const local = { [CK]: { 1: 'a', 2: 'local' } };
    const remote = { [CK]: { 1: 'a', 3: 'remote' } };
    const r = mergeSyncDocs(base, local, remote);
    assert.deepStrictEqual(r.entries[CK], { 1: 'a', 2: 'local', 3: 'remote' });
    assert.strictEqual(r.changedVsLocal, true);
    assert.strictEqual(r.changedVsRemote, true);
  });

  it('an emptied canonical entry disappears from the merged doc', () => {
    const base = { [CK]: { 1: 'v' } };
    const r = mergeSyncDocs(base, {}, base);
    assert.strictEqual(r.entries[CK], undefined);
    assert.strictEqual(r.changedVsRemote, true);
  });
});

describe('placeholder markers (srt_placeholders, beside the canonical block store)', () => {
  const { dropEditsInFile, isSyncSpaceKey } = require('../site/js/edit_sync');
  const { srtEditsKey, srtPlaceholdersKey } = require('../site/js/edit_store');
  const CK = srtEditsKey(TALK, 'video1', 'uk');
  const HK = srtPlaceholdersKey(TALK, 'video1', 'uk');

  it('the SRT target claims the marker key the store writes, for its own video and lang only', () => {
    const tgt = srtSyncTarget(TALK, 'video1', 'uk');
    assert.ok(tgt.filter(HK));
    assert.ok(isSyncSpaceKey(HK, TALK));
    assert.ok(!tgt.filter(srtPlaceholdersKey(TALK, 'video1', 'de')));
    assert.ok(!tgt.filter(srtPlaceholdersKey(TALK, 'video2', 'uk')));
    assert.ok(!transcriptSyncTarget(TALK, 'uk').filter(HK));
  });

  it('travels in the doc as a sibling entry and round-trips as a plain map', () => {
    const storage = memStorage({ [CK]: JSON.stringify({ 4: 'текст' }), [HK]: JSON.stringify({ 4: 'текст' }) });
    const entries = collectSyncEntries(TALK, storage, srtSyncTarget(TALK, 'video1', 'uk').filter);
    assert.deepStrictEqual(entries, { [CK]: { 4: 'текст' }, [HK]: { 4: 'текст' } });
    assert.strictEqual(JSON.stringify(unflattenDoc(flattenDoc(entries))), JSON.stringify(entries));
  });

  it('a marker whose edit is gone or reads differently is not collected', () => {
    const storage = memStorage({
      [CK]: JSON.stringify({ 4: 'текст, змінено' }),
      [HK]: JSON.stringify({ 4: 'текст', 9: 'рядок без правки' }),
    });
    assert.deepStrictEqual(collectSyncEntries(TALK, storage), { [CK]: { 4: 'текст, змінено' } });
  });

  it('a capture adopted from another device arrives with its marker', () => {
    const remote = { [CK]: { 4: 'текст' }, [HK]: { 4: 'текст' } };
    const storage = memStorage();
    applySyncEntries(TALK, mergeSyncDocs({}, {}, remote).entries, storage);
    assert.deepStrictEqual(JSON.parse(storage.getItem(HK)), { 4: 'текст' });
  });

  it('typing into the row on another device ends the placeholder here too', () => {
    const base = { [CK]: { 4: 'текст' }, [HK]: { 4: 'текст' } };
    const remote = { [CK]: { 4: 'текст, змінено' } };
    assert.deepStrictEqual(mergeSyncDocs(base, base, remote).entries, remote);
  });

  it('a merged PR does not land a placeholder: it proposed nothing', () => {
    const local = { [CK]: { 4: 'текст', 5: 'правка' }, [HK]: { 4: 'текст' } };
    const merged = ['', '', '', '', 'текст', 'правка'];
    assert.deepStrictEqual(dropEditsInFile(local, CK, merged), { [CK]: { 4: 'текст' }, [HK]: { 4: 'текст' } });
  });

  it('a merged PR leaves no marker behind for an edit it landed', () => {
    const local = { [CK]: { 5: 'правка' }, [HK]: { 5: 'як було' } };
    assert.deepStrictEqual(dropEditsInFile(local, CK, ['', '', '', '', '', 'правка']), {});
  });
});

describe('makeSyncDoc', () => {
  it('wraps entries with version/revision/client/talkId', () => {
    const d = makeSyncDoc(TALK, { a: 1 }, 4, 'k3b9x2', '2026-07-13T22:00:00Z');
    assert.deepStrictEqual(d, {
      version: 1, revision: 4, updatedAt: '2026-07-13T22:00:00Z',
      client: 'k3b9x2', talkId: TALK, entries: { a: 1 },
    });
  });
});

// ---------------------------------------------------------------------------
// Sync engine
// ---------------------------------------------------------------------------
const { createSyncEngine } = require('../site/js/edit_sync');

const RKEY = 'review_' + TALK;
const BRANCH_NAME = 'sync/tester/' + TALK;

// Manual timer harness: engine timers only fire when the test says so.
function timerHarness() {
  let seq = 0;
  const timers = new Map();
  return {
    set(fn, ms) { seq += 1; timers.set(seq, { fn, ms }); return seq; },
    clear(id) { timers.delete(id); },
    fire(maxMs) {
      const due = [...timers].filter(([, t]) => t.ms <= maxMs);
      due.forEach(([id]) => timers.delete(id));
      due.forEach(([, t]) => t.fn());
    },
    delays() { return [...timers.values()].map((t) => t.ms); },
  };
}

// Drain resolved promise chains (gh stubs resolve immediately).
const settle = () => new Promise((settled) => { setImmediate(settled); });

// gh double: every call recorded as [name, ...detail]; behavior overridable.
function ghStub(over) {
  over = over || {};
  const calls = [];
  function record(name, detail) { calls.push([name].concat(detail || [])); }
  let putCount = 0;
  let pullCount = 0;
  let head = over.head || 'head1';
  // Simulate a branch deleted out from under the engine (external PR close +
  // branch delete, or a teardown on another device): GitHub answers PUT/GET on
  // a missing branch with 404 "Branch <name> not found". createRef re-creates it.
  let branchGone = !!over.branchGone;
  const gh = {
    calls,
    puts: [],
    _deleteBranch: () => { branchGone = true; gh._stateFile = null; gh._versions = []; },
    // Somebody else's commit is on top now.
    _commit: (sha) => { head = sha; },
    // Stateful like the real Contents API: a PUT to the state path makes the
    // file visible to later GETs, a DELETE removes it. An explicit
    // over.remote (value or function) takes precedence.
    _stateFile: null,
    _versions: over.submitted ? [null, over.submitted] : [],
    getFileContent: async (api, token, path, ref) => {
      record('getFileContent', [path, ref]);
      if (over.commits && ref in over.commits) {
        let at = over.commits[ref][path];
        if (typeof at === 'function') at = at();
        if (at instanceof Error) throw at;
        return typeof at === 'string' ? { content: at, sha: 'blob_' + ref } : at || null;
      }
      if (!/^\.review-sync\//.test(path)) return { content: 'at ' + ref, sha: 'fileblob1' };
      if (branchGone) return null;                 // 404 on a missing branch -> null
      if ('remote' in over) {
        const r = typeof over.remote === 'function' ? over.remote() : over.remote;
        return r || null;
      }
      return gh._stateFile;
    },
    getBranchHeadSha: async (api, token, branch) => {
      record('getBranchHeadSha', [branch]);
      // Only the sync branch can be the deleted one; the base branch is always there.
      if (branchGone && branch !== 'main') { const e = new Error('Not Found'); e.status = 404; throw e; }
      if (over.branchProbeStatus && branch !== 'main') {
        const e = new Error('probe failed'); e.status = over.branchProbeStatus; throw e;
      }
      return 'head1';
    },
    createRef: async (api, token, name, sha) => {
      record('createRef', [name, sha]);
      if (over.refExists) { const e = new Error('Reference already exists'); e.status = 422; throw e; }
      if (!over.branchStaysGone) branchGone = false;  // the branch exists again
      return {};
    },
    putFile: async (api, token, opts) => {
      if (branchGone) { const e = new Error('Branch ' + opts.branch + ' not found'); e.status = 404; throw e; }
      putCount += 1;
      record('putFile', [opts.path, opts.sha || null, !!opts.keepalive]);
      if (opts.path.indexOf('.review-sync/') === 0) {
        gh.puts.push(JSON.parse(opts.content));
      }
      if (over.putFails && putCount <= over.putFails.length) {
        const spec = over.putFails[putCount - 1];
        if (spec) { const e = new Error(spec.message || 'fail'); e.status = spec.status; throw e; }
      }
      const sha = 'sha_after_put' + (over.shaTag || '') + putCount;
      let isNew = false;
      if (opts.path.indexOf('.review-sync/') === 0) {
        isNew = 'submitted' in over && !gh._stateFile;
        gh._stateFile = { content: opts.content, sha };
        gh._versions.unshift(gh._stateFile);
      }
      const parents = [{ sha: head }];
      head = 'commit' + (over.shaTag || '') + putCount;
      return { isNew, content: { sha }, commit: { sha: head, parents } };
    },
    createPull: async (api, token, opts) => {
      pullCount += 1;
      record('createPull', [opts.head, opts.base, !!opts.draft]);
      if (over.draftUnsupported && opts.draft) {
        const e = new Error('Draft pull requests are not supported in this repository.');
        e.status = 422;
        throw e;
      }
      if (over.pullFails && pullCount <= over.pullFails.length) {
        const spec = over.pullFails[pullCount - 1];
        if (spec) { const e = new Error(spec.message || 'fail'); e.status = spec.status; throw e; }
      }
      return { number: 77, html_url: 'https://github.com/x/pull/77', node_id: 'PR_n77', draft: !!opts.draft };
    },
    findOpenPrByHead: async (api, token, owner, branch) => {
      record('findOpenPrByHead', [owner, branch]);
      return over.existingPr || null;
    },
    getFileVersions: async (api, token, path, ref, count) => {
      record('getFileVersions', [path, ref]);
      if (over.submitted instanceof Error) throw over.submitted;
      return ((over.versions && over.versions[ref]) || gh._versions).slice(0, count);
    },
    getFileCommits: async (api, token, path, ref) => {
      record('getFileCommits', [path, ref]);
      const since = over.listed && ref in over.listed ? over.listed[ref] : ref === 'main' ? [] : over.fileCommits || [];
      return since.concat({ sha: 'built', parent: null, message: 'Build' });
    },
    // The commit of main the branch was made from, or has taken in since.
    getMergeBase: async (api, token, base, ref) => {
      record('getMergeBase', [base, ref]);
      if (branchGone && ref === BRANCH_NAME) { const e = new Error('Not Found'); e.status = 404; throw e; }
      return over.mergeBase || 'built';
    },
    deleteFile: async (api, token, opts) => {
      record('deleteFile', [opts.path, opts.branch, opts.sha]);
      if (opts.path.indexOf('.review-sync/') === 0) { gh._stateFile = null; gh._versions.unshift(null); }
      return {};
    },
    markPullReady: async (token, nodeId) => {
      record('markPullReady', [nodeId]);
      if (over.readyFails) throw new Error('graphql down');
      return {};
    },
    convertPullToDraft: async (token, nodeId) => {
      record('convertPullToDraft', [nodeId]);
      // GraphQL errors carry a message and no HTTP status (see ghGraphql).
      if (over.draftFails) throw new Error(over.draftFails);
      return {};
    },
    closePull: async (api, token, prNumber) => {
      record('closePull', [prNumber]);
      // Hook to simulate a re-edit (or anything) landing mid-teardown.
      if (over.onClosePull) over.onClosePull();
      if (over.closePullFails) { const e = new Error('close failed'); e.status = over.closePullFails; throw e; }
      return { number: prNumber, state: 'closed' };
    },
    // Mirrors the real helper: already-gone (404/422) resolves; other errors
    // throw. Deleting the branch also removes the state file that lived on it.
    deleteRef: async (api, token, branchName) => {
      record('deleteRef', [branchName]);
      const s = over.deleteRefStatus;
      if (s && s !== 404 && s !== 422) { const e = new Error('delete failed'); e.status = s; throw e; }
      gh._stateFile = null;
      gh._versions = [];
      return null;
    },
  };
  // The PRs ever opened from the sync branch, newest first. Wired only when a
  // test says what they are, so the rest of the suite keeps exercising an
  // engine that cannot ask. A value, a function, or an Error to throw.
  if ('prs' in over) {
    gh.listPrsByHead = async (api, token, owner, branch) => {
      record('listPrsByHead', [owner, branch]);
      const v = typeof over.prs === 'function' ? over.prs() : over.prs;
      if (v instanceof Error) throw v;
      return v;
    };
  }
  return gh;
}

function makeEngine(over, storageInit, engineOver) {
  const timers = timerHarness();
  const gh = ghStub(over);
  const statuses = [];
  const applied = [];
  const storage = memStorage(storageInit || {});
  const engine = createSyncEngine(Object.assign({
    api: 'https://api.github.com/repos/sy-tools/sy-subtitles',
    owner: 'sy-tools',
    repo: 'sy-tools/sy-subtitles',
    token: 'gho_x',
    login: 'tester',
    talkId: TALK,
    base: 'main',
    branch: BRANCH_NAME,
    storage,
    gh,
    now: () => 1770000000000,
    setTimeoutFn: timers.set.bind(timers),
    clearTimeoutFn: timers.clear.bind(timers),
    isOffline: (e) => /fetch failed/.test((e && e.message) || ''),
    onStatus: (s) => statuses.push(s),
    onRemoteApplied: (keys) => applied.push(keys),
    clientId: 'client1',
  }, engineOver || {}));
  return { engine, timers, gh, statuses, applied, storage };
}

function localEdit(storage, idx, text) {
  const cur = JSON.parse(storage.getItem(RKEY) || '{"marks":{},"edits":{}}');
  cur.edits[idx] = text;
  storage.setItem(RKEY, JSON.stringify(cur));
}

// What a page knows of the corrected file where no other commit has come since its own last one.
const KNOWN = { at: 'head1', sha: 'blob', byHand: [] };

function atTheNext(name, gh, act) {
  const request = gh[name];
  gh[name] = async (...args) => { gh[name] = request; await act(); return request(...args); };
}

function remoteDoc(edits, revision, sha) {
  return {
    content: JSON.stringify(makeSyncDoc(TALK,
      { [RKEY]: { marks: {}, edits: edits } }, revision || 1, 'other', '2026-07-13T21:00:00Z')),
    sha: sha || 'sha_remote1',
  };
}

describe('engine: debounce + coalesce', () => {
  it('one push 15s after the last edit; re-edits re-arm the timer', async () => {
    const { engine, timers, gh, storage } = makeEngine();
    localEdit(storage, 1, 'а');
    engine.notifyEdit();
    localEdit(storage, 1, 'аб');
    engine.notifyEdit();
    timers.fire(14999);
    await settle();
    assert.strictEqual(gh.puts.length, 0);
    timers.fire(15000);
    await settle();
    assert.strictEqual(gh.puts.length, 1);
    assert.strictEqual(gh.puts[0].entries[RKEY].edits[1], 'аб');
  });
  it('blur (flushSoon) pushes after the 1.5s coalesce window', async () => {
    const { engine, timers, gh, storage } = makeEngine();
    localEdit(storage, 2, 'x');
    engine.notifyEdit();
    engine.flushSoon();
    timers.fire(1500);
    await settle();
    assert.strictEqual(gh.puts.length, 1);
  });
  it('does nothing when no edit happened (not dirty)', async () => {
    const { engine, timers, gh } = makeEngine();
    engine.flushSoon();
    timers.fire(20000);
    await settle();
    await engine.flush();
    assert.strictEqual(gh.calls.length, 0);
  });
});

describe('engine: bootstrap', () => {
  it('first push creates branch, state file (no sha) and a draft PR', async () => {
    const { engine, gh, storage } = makeEngine();
    localEdit(storage, 1, 'перший');
    engine.notifyEdit();
    await engine.flush();
    const names = gh.calls.map((c) => c[0]);
    assert.deepStrictEqual(names, [
      'getFileContent', 'findOpenPrByHead', 'getBranchHeadSha', 'createRef', 'putFile', 'createPull',
    ]);
    assert.deepStrictEqual(gh.calls[3], ['createRef', BRANCH_NAME, 'head1']);
    assert.strictEqual(gh.calls[4][2], null); // no sha: brand-new file
    assert.deepStrictEqual(gh.calls[5], ['createPull', BRANCH_NAME, 'main', true]);
    const info = engine.getInfo();
    assert.strictEqual(info.prNumber, 77);
    assert.strictEqual(info.prUrl, 'https://github.com/x/pull/77');
    assert.strictEqual(info.status, 'synced');
    // base meta persisted for the next session
    const base = JSON.parse(storage.getItem(syncBaseKey(TALK)));
    assert.strictEqual(base.prNumber, 77);
    assert.strictEqual(base.sha, 'sha_after_put1');
  });
  it('adopts pre-existing local edits on attach and creates the PR (no fresh edit needed)', async () => {
    const { engine, gh, storage } = makeEngine();
    // Edits already sit in localStorage from a previous session; the user just
    // navigates back onto the page and never types — so no notifyEdit() fires.
    localEdit(storage, 1, 'from a previous session');
    await engine.attach();
    assert.strictEqual(
      engine.getInfo().dirty,
      true,
      'attach must mark un-synced local edits dirty so the first sync triggers',
    );
    await engine.flush();
    const names = gh.calls.map((c) => c[0]);
    assert.ok(
      names.includes('createPull'),
      'a draft PR must be created for edits that predate the engine',
    );
    assert.strictEqual(engine.getInfo().prNumber, 77);
  });
  it('tolerates an already-existing branch ref (422)', async () => {
    const { engine, gh, storage } = makeEngine({ refExists: true });
    localEdit(storage, 1, 'x');
    engine.notifyEdit();
    await engine.flush();
    assert.strictEqual(gh.puts.length, 1);
    assert.strictEqual(engine.getInfo().status, 'synced');
  });
  it('falls back to a non-draft PR when drafts are unsupported (422)', async () => {
    const { engine, gh, storage } = makeEngine({ draftUnsupported: true });
    localEdit(storage, 1, 'x');
    engine.notifyEdit();
    await engine.flush();
    const pulls = gh.calls.filter((c) => c[0] === 'createPull');
    assert.deepStrictEqual(pulls.map((c) => c[3]), [true, false]);
    assert.strictEqual(engine.getInfo().prNumber, 77);
  });
  it('adopts an existing draft PR on the branch instead of creating a second one', async () => {
    const { engine, gh, storage } = makeEngine({
      existingPr: { number: 12, html_url: 'https://github.com/x/pull/12', node_id: 'PR_n12', draft: true },
    });
    localEdit(storage, 1, 'x');
    engine.notifyEdit();
    await engine.flush();
    assert.strictEqual(gh.calls.filter((c) => c[0] === 'createPull').length, 0);
    assert.strictEqual(engine.getInfo().prNumber, 12);
    assert.strictEqual(engine.getInfo().status, 'synced');
    assert.strictEqual(gh.puts.length, 1);
  });
  it('an edit onto a branch with a submitted (ready) PR converts it back to draft', async () => {
    // Post-finalize continuation, possibly from another device: the
    // deterministic branch carries an open NON-draft PR. A new edit silently
    // re-drafts it and the sync resumes — fully reversible lifecycle.
    const { engine, gh, storage } = makeEngine({
      existingPr: { number: 12, html_url: 'https://github.com/x/pull/12', node_id: 'PR_n12', draft: false },
    });
    localEdit(storage, 1, 'x');
    engine.notifyEdit();
    await engine.flush();
    assert.strictEqual(gh.calls.filter((c) => c[0] === 'convertPullToDraft').length, 1);
    assert.strictEqual(gh.puts.length, 1);
    const info = engine.getInfo();
    assert.strictEqual(info.prNumber, 12);
    assert.strictEqual(info.prDraft, true);
    assert.strictEqual(info.status, 'synced');
  });
});

describe('engine: teardown on full revert', () => {
  it('reverting the last edit closes the PR, deletes the branch and hides the chip', async () => {
    const { engine, gh, storage } = makeEngine();
    localEdit(storage, 1, 'правка');
    engine.notifyEdit();
    await engine.flush();
    assert.strictEqual(engine.getInfo().prNumber, 77);   // PR created

    storage.removeItem(RKEY);                             // revert everything
    engine.notifyEdit();
    await engine.flush();

    assert.deepStrictEqual(gh.calls.find((c) => c[0] === 'closePull'), ['closePull', 77]);
    assert.deepStrictEqual(gh.calls.find((c) => c[0] === 'deleteRef'), ['deleteRef', BRANCH_NAME]);
    const info = engine.getInfo();
    assert.strictEqual(info.status, 'idle');             // chip hides
    assert.strictEqual(info.prNumber, null);             // in-memory base reset
    const base = JSON.parse(storage.getItem(syncBaseKey(TALK)));
    assert.strictEqual(base.prNumber, null);             // persisted base wiped
    assert.strictEqual(base.sha, null);
  });

  it('a fresh edit after teardown re-creates the branch and PR from scratch', async () => {
    const { engine, gh, storage } = makeEngine();
    localEdit(storage, 1, 'a'); engine.notifyEdit(); await engine.flush();
    storage.removeItem(RKEY); engine.notifyEdit(); await engine.flush();  // teardown
    assert.strictEqual(gh.calls.filter((c) => c[0] === 'closePull').length, 1); // PR really closed
    localEdit(storage, 2, 'b'); engine.notifyEdit(); await engine.flush(); // re-edit
    assert.strictEqual(engine.getInfo().prNumber, 77);
    assert.strictEqual(engine.getInfo().status, 'synced');
    assert.strictEqual(gh.calls.filter((c) => c[0] === 'createRef').length, 2); // branch recreated
  });

  it('teardown is best-effort: an already-gone branch (404) still completes', async () => {
    const { engine, gh, storage } = makeEngine({ deleteRefStatus: 404 });
    localEdit(storage, 1, 'a'); engine.notifyEdit(); await engine.flush();
    gh._deleteBranch();
    storage.removeItem(RKEY); engine.notifyEdit(); await engine.flush();
    const info = engine.getInfo();
    assert.strictEqual(info.status, 'idle');             // not an error
    assert.strictEqual(info.prNumber, null);
  });

  it('closes a finalized (ready) PR too — no edits means no PR', async () => {
    const { engine, gh, storage } = makeEngine();
    localEdit(storage, 1, 'a'); engine.notifyEdit(); await engine.flush();
    await engine.finalize();                             // PR -> ready for review
    assert.strictEqual(engine.getInfo().prDraft, false);
    storage.removeItem(RKEY); engine.notifyEdit(); await engine.flush();
    assert.deepStrictEqual(gh.calls.find((c) => c[0] === 'closePull'), ['closePull', 77]);
    assert.strictEqual(engine.getInfo().status, 'idle');
  });

  it('empty edits with nothing ever synced stays idle (no teardown network)', async () => {
    const { engine, gh } = makeEngine();                 // never synced, no PR
    engine.notifyEdit();                                 // dirty but collect() empty
    await engine.flush();
    assert.strictEqual(gh.calls.filter((c) => c[0] === 'closePull').length, 0);
    assert.strictEqual(gh.calls.filter((c) => c[0] === 'deleteRef').length, 0);
    assert.strictEqual(engine.getInfo().status, 'idle');
  });

  it('keeps the PR when the remote branch still carries a concurrent edit', async () => {
    // Two devices, same talk/target: this device reverts to zero, but the other
    // synced an edit we never pulled. Teardown must pull+merge and, finding the
    // merge non-empty, push instead of destroying the branch (which would lose
    // the other device's edit) — the CAS guarantee of the old empty-push path.
    const { engine, gh, storage } = makeEngine();
    localEdit(storage, 1, 'mine');
    engine.notifyEdit();
    await engine.flush();                                 // PR 77; remote = {1:'mine'}
    const remote = JSON.parse(gh._stateFile.content);
    remote.entries[RKEY].edits[5] = 'from phone';         // concurrent device's edit
    gh._stateFile = { content: JSON.stringify(remote), sha: 'sha_concurrent' };

    storage.removeItem(RKEY);                             // revert my only edit
    engine.notifyEdit();
    await engine.flush();

    assert.strictEqual(gh.calls.filter((c) => c[0] === 'closePull').length, 0, 'must NOT close the PR');
    assert.strictEqual(gh.calls.filter((c) => c[0] === 'deleteRef').length, 0, 'must NOT delete the branch');
    assert.strictEqual(JSON.parse(storage.getItem(RKEY)).edits[5], 'from phone', 'concurrent edit merged in');
    assert.notStrictEqual(engine.getInfo().status, 'idle');
  });

  it('a re-edit that lands mid-teardown is not dropped and the chip never lies idle', async () => {
    // undo -> redo: the revert triggers teardown; a new edit arrives while
    // closePull/deleteRef are on the wire. It must survive with the chip honest
    // (not idle) and re-create the PR from the pristine base on the next flush.
    const holder = {};
    const { engine, gh, storage } = makeEngine({
      onClosePull: () => { localEdit(storage, 9, 'redo'); holder.engine.notifyEdit(); },
    });
    holder.engine = engine;
    localEdit(storage, 1, 'first');
    engine.notifyEdit();
    await engine.flush();                                 // PR 77

    storage.removeItem(RKEY);
    engine.notifyEdit();
    await engine.flush();                                 // teardown; onClosePull injects the redo

    const mid = engine.getInfo();
    assert.notStrictEqual(mid.status, 'idle', 'chip must not read idle while an edit is pending');
    assert.strictEqual(mid.prNumber, null);              // base was reset
    assert.strictEqual(JSON.parse(storage.getItem(RKEY)).edits[9], 'redo', 'the redo survived locally');

    await engine.flush();                                 // the pending edit re-creates from scratch
    const after = engine.getInfo();
    assert.strictEqual(after.prNumber, 77);
    assert.strictEqual(after.status, 'synced');
    assert.strictEqual(gh.calls.filter((c) => c[0] === 'createRef').length, 2); // branch recreated
  });
});

describe('engine: teardown tombstone (a torn-down state file stays gone)', () => {
  const T0 = 1770000000000;
  const TTL_MS = 5 * 60 * 1000;

  // Sync three edits, then revert them all: PR closed, branch deleted. Returns
  // the state file exactly as it stood on the branch right before the teardown —
  // what a cache or a lagging replica keeps serving afterwards.
  async function syncThenTearDown(engineOver) {
    const ctx = makeEngine({}, {}, engineOver);
    localEdit(ctx.storage, 1, 'one');
    localEdit(ctx.storage, 2, 'two');
    localEdit(ctx.storage, 3, 'three');
    ctx.engine.notifyEdit();
    await ctx.engine.flush();
    const tornDown = ctx.gh._stateFile;
    assert.ok(tornDown, 'the state file was pushed');
    ctx.storage.removeItem(RKEY);
    ctx.engine.notifyEdit();
    await ctx.engine.flush();
    assert.strictEqual(ctx.engine.getInfo().status, 'idle');
    assert.strictEqual(ctx.gh.calls.filter((c) => c[0] === 'deleteRef').length, 1);
    return Object.assign(ctx, { tornDown });
  }

  // A page reload: a brand-new engine over the SAME storage.
  function reopen(storage, over, engineOver) {
    const ctx = makeEngine(over, {}, Object.assign({ storage }, engineOver || {}));
    ctx.storage = storage;
    return ctx;
  }

  it('attach after teardown does not restore the edits from a stale read', async () => {
    const { engine, gh, storage, applied, statuses, tornDown } = await syncThenTearDown();
    gh._stateFile = tornDown;                    // the GET still answers with the old file
    statuses.length = 0;
    await engine.attach();
    assert.strictEqual(storage.getItem(RKEY), null, 'the reverted edits must stay reverted');
    assert.deepStrictEqual(applied, []);
    assert.ok(!statuses.includes('synced'), 'nothing exists on GitHub — never "synced"');
    assert.strictEqual(engine.getInfo().status, 'idle');
    assert.strictEqual(JSON.parse(storage.getItem(syncBaseKey(TALK))).sha, null);
  });

  it('survives a reload: a lagging replica serving the torn-down sha is ignored', async () => {
    const first = await syncThenTearDown();
    const { engine, storage, applied, statuses } = reopen(first.storage, { remote: first.tornDown });
    await engine.attach();
    assert.strictEqual(storage.getItem(RKEY), null);
    assert.deepStrictEqual(applied, []);
    assert.ok(!statuses.includes('synced'));
    assert.strictEqual(engine.getInfo().status, 'idle');
  });

  it('the exact torn-down sha is refused even when the doc claims a later time', async () => {
    let clock = T0 + 10000;                      // the doc is stamped 10s "after"...
    const first = await (async () => {
      const ctx = makeEngine({}, {}, { now: () => clock });
      localEdit(ctx.storage, 1, 'one');
      ctx.engine.notifyEdit();
      await ctx.engine.flush();
      const tornDown = ctx.gh._stateFile;
      clock = T0;                                // ...the teardown that deleted it
      ctx.storage.removeItem(RKEY);
      ctx.engine.notifyEdit();
      await ctx.engine.flush();
      return Object.assign(ctx, { tornDown });
    })();
    const { engine, storage } = reopen(first.storage, { remote: first.tornDown }, { now: () => T0 + 1000 });
    await engine.attach();
    assert.strictEqual(storage.getItem(RKEY), null);
    assert.strictEqual(engine.getInfo().status, 'idle');
  });

  it('an OLDER revision of the torn-down file (different sha) is ignored too', async () => {
    const first = await syncThenTearDown();
    // The replica is behind the last push: another sha, a lower revision,
    // written before the teardown.
    const older = {
      content: JSON.stringify(makeSyncDoc(TALK,
        { [RKEY]: { marks: {}, edits: { 1: 'one', 2: 'two', 3: 'three', 4: 'four' } } },
        0, 'client1', new Date(T0 - 60000).toISOString())),
      sha: 'sha_older_revision',
    };
    const { engine, storage, statuses } = reopen(first.storage, { remote: older });
    await engine.attach();
    assert.strictEqual(storage.getItem(RKEY), null);
    assert.ok(!statuses.includes('synced'));
  });

  it('a NEW doc from another device after the teardown is adopted', async () => {
    const first = await syncThenTearDown();
    // Another device re-created the branch from scratch: revision restarts at 1
    // (not above the torn-down one), but it was written after the teardown.
    const fresh = {
      content: JSON.stringify(makeSyncDoc(TALK,
        { [RKEY]: { marks: {}, edits: { 7: 'from phone' } } },
        1, 'phone', new Date(T0 + 30000).toISOString())),
      sha: 'sha_from_phone',
    };
    const { engine, storage, applied } = reopen(first.storage, { remote: fresh },
      { now: () => T0 + 60000 });
    await engine.attach();
    assert.deepStrictEqual(JSON.parse(storage.getItem(RKEY)).edits, { 7: 'from phone' });
    assert.strictEqual(applied.length, 1);
    assert.strictEqual(engine.getInfo().status, 'synced');
  });

  it('a doc with a HIGHER revision is adopted whatever its clock says', async () => {
    const first = await syncThenTearDown();
    const fresh = {
      content: JSON.stringify(makeSyncDoc(TALK,
        { [RKEY]: { marks: {}, edits: { 7: 'from phone' } } },
        9, 'phone', new Date(T0 - 3600000).toISOString())),   // that device's clock is an hour behind
      sha: 'sha_from_phone',
    };
    const { engine, storage } = reopen(first.storage, { remote: fresh });
    await engine.attach();
    assert.deepStrictEqual(JSON.parse(storage.getItem(RKEY)).edits, { 7: 'from phone' });
    assert.strictEqual(engine.getInfo().status, 'synced');
  });

  it('a local re-edit after teardown re-creates from scratch despite a stale read', async () => {
    const first = await syncThenTearDown();
    let stale = true;
    const ctx = reopen(first.storage, { shaTag: '_recreated' });
    const realGet = ctx.gh.getFileContent;
    ctx.gh.getFileContent = async (...args) => {
      const real = await realGet(...args);
      return stale ? first.tornDown : real;
    };
    const { engine, gh, storage } = ctx;
    await engine.attach();
    localEdit(storage, 5, 'new');
    engine.notifyEdit();
    await engine.flush();
    assert.strictEqual(gh.calls.filter((c) => c[0] === 'createRef').length, 1, 'branch re-created');
    assert.strictEqual(gh.calls.filter((c) => c[0] === 'createPull').length, 1, 'fresh PR opened');
    assert.deepStrictEqual(gh.puts.at(-1).entries[RKEY].edits, { 5: 'new' },
      'only the new edit is pushed — the torn-down ones are not merged back in');
    const statePut = gh.calls.find((c) => c[0] === 'putFile' && c[1].indexOf('.review-sync/') === 0);
    assert.strictEqual(statePut[2], null, 'created without a sha, not as an update of the ghost');
    assert.strictEqual(engine.getInfo().status, 'synced');

    // The replica is STILL behind on the next pull: it must not roll us back.
    await engine.pull(true);
    assert.deepStrictEqual(JSON.parse(storage.getItem(RKEY)).edits, { 5: 'new' });
    assert.strictEqual(engine.getInfo().status, 'synced');
    assert.strictEqual(JSON.parse(storage.getItem(syncBaseKey(TALK))).sha, 'sha_after_put_recreated1');
    assert.deepStrictEqual(gh.calls.filter((c) => c[0] === 'getBranchHeadSha' && c[1] !== 'main'), [],
      'a stale read is no evidence that the re-created branch is gone');

    // ...and once it catches up the real file reads as in sync.
    stale = false;
    await engine.pull(true);
    assert.deepStrictEqual(JSON.parse(storage.getItem(RKEY)).edits, { 5: 'new' });
    assert.strictEqual(engine.getInfo().status, 'synced');

    const reloaded = reopen(storage, { remote: gh._stateFile });
    await reloaded.engine.attach();
    assert.strictEqual(reloaded.engine.getInfo().status, 'synced',
      'our own re-created file is the base, not a ghost, though the tombstone still lives');
  });

  it('a CAS conflict after teardown does not merge the torn-down file back in', async () => {
    const first = await syncThenTearDown();
    const { engine, gh, storage } = reopen(first.storage,
      { remote: first.tornDown, putFails: [{ status: 409 }] });
    localEdit(storage, 5, 'new');
    engine.notifyEdit();
    await engine.flush();
    assert.deepStrictEqual(gh.puts.at(-1).entries[RKEY].edits, { 5: 'new' });
    assert.deepStrictEqual(JSON.parse(storage.getItem(RKEY)).edits, { 5: 'new' });
    assert.strictEqual(engine.getInfo().status, 'synced');
  });

  it('the tombstone expires: it is a bounded guard, not a permanent block', async () => {
    const first = await syncThenTearDown();
    const justBefore = reopen(first.storage, { remote: first.tornDown }, { now: () => T0 + TTL_MS - 1 });
    await justBefore.engine.attach();
    assert.strictEqual(first.storage.getItem(RKEY), null, 'still guarded inside the TTL');

    const after = reopen(first.storage, { remote: first.tornDown }, { now: () => T0 + TTL_MS });
    await after.engine.attach();
    assert.deepStrictEqual(JSON.parse(first.storage.getItem(RKEY)).edits, { 1: 'one', 2: 'two', 3: 'three' },
      'past the TTL a file that is still there is taken at face value');
    assert.strictEqual(JSON.parse(first.storage.getItem(syncBaseKey(TALK))).tombstone, undefined,
      'the expired tombstone is dropped from storage');
  });

  it('a tombstone from a clock that has since moved backwards does not live forever', async () => {
    const first = await syncThenTearDown();
    const { engine, storage } = reopen(first.storage, { remote: first.tornDown },
      { now: () => T0 - 24 * 3600 * 1000 });
    await engine.attach();
    assert.ok(storage.getItem(RKEY), 'an unusable timestamp cannot keep the guard up');
  });
});

describe('engine: pull finds no state file while the base says "synced"', () => {
  const ENTRY = { marks: {}, edits: { 1: 'one', 2: 'two', 3: 'three' } };
  // What a client holds when its edits are all "synced" (base == local) against
  // a state file that is no longer there.
  function seeded(metaOver) {
    return {
      [RKEY]: JSON.stringify(ENTRY),
      [syncBaseKey(TALK)]: JSON.stringify(Object.assign({
        doc: { [RKEY]: ENTRY }, sha: 'sha_gone', revision: 3,
        prNumber: null, prUrl: null, nodeId: null, prDraft: null, branch: BRANCH_NAME,
      }, metaOver || {})),
    };
  }

  const WRITES = ['createRef', 'putFile', 'createPull'];
  const writes = (gh) => gh.calls.filter((c) => WRITES.includes(c[0])).map((c) => c[0]);
  const base = (storage) => JSON.parse(storage.getItem(syncBaseKey(TALK)));

  it('branch gone: the edits show as not synced, and opening the page pushes nothing', async () => {
    const { engine, gh, storage, timers } = makeEngine({ branchGone: true }, seeded());
    await engine.attach();
    assert.deepStrictEqual(JSON.parse(storage.getItem(RKEY)).edits, ENTRY.edits, 'the edits are kept');
    assert.strictEqual(engine.getInfo().status, 'pending', 'edits on screen must show a chip, and not a synced one');
    assert.strictEqual(base(storage).sha, null, 'the stale base is wiped');
    assert.deepStrictEqual(base(storage).doc, {});
    assert.strictEqual(engine.getInfo().dirty, false);
    assert.deepStrictEqual(timers.delays(), [], 'no push is armed');
    assert.deepStrictEqual(writes(gh), []);
  });

  it('branch gone: none of the automatic triggers re-creates the branch or the PR', async () => {
    const { engine, gh, timers } = makeEngine({ branchGone: true }, seeded());
    await engine.attach();
    await engine.flush();                        // `online`
    await engine.flush({ keepalive: true });     // tab hidden, pagehide
    engine.flushSoon();                          // a field losing focus
    await engine.pull(true);                     // the tab focused again
    await engine.pull(true);
    timers.fire(60000);
    await settle();
    assert.deepStrictEqual(writes(gh), []);
    assert.strictEqual(engine.getInfo().status, 'pending');
  });

  it('branch gone: opening the page again later still pushes nothing', async () => {
    const first = makeEngine({ branchGone: true }, seeded());
    await first.engine.attach();
    await first.engine.destroy();
    const { engine, gh, timers } = makeEngine({ branchGone: true }, {}, { storage: first.storage });
    await engine.attach();
    assert.deepStrictEqual(timers.delays(), []);
    assert.deepStrictEqual(writes(gh), []);
    assert.strictEqual(engine.getInfo().status, 'pending');
  });

  it('branch gone: the next real edit re-creates the branch and a draft PR with ALL the edits', async () => {
    const { engine, gh, storage } = makeEngine({ branchGone: true }, seeded());
    await engine.attach();
    localEdit(storage, 4, 'four');
    engine.notifyEdit();
    await engine.flush();
    assert.deepStrictEqual(writes(gh), ['createRef', 'putFile', 'createPull']);
    assert.deepStrictEqual(gh.puts.at(-1).entries[RKEY].edits, Object.assign({ 4: 'four' }, ENTRY.edits));
    assert.strictEqual(engine.getInfo().status, 'synced');
    assert.strictEqual(engine.getInfo().prNumber, 77);
  });

  it('branch gone: an edit the page closed on before its push is pushed on the next open', async () => {
    const first = makeEngine({ branchGone: true }, seeded());
    await first.engine.attach();
    localEdit(first.storage, 4, 'four');
    first.engine.notifyEdit();
    await first.engine.destroy();
    const { engine, gh, timers } = makeEngine({ branchGone: true }, {}, { storage: first.storage });
    await engine.attach();
    assert.strictEqual(timers.delays().length, 1, 'a push is armed');
    await engine.flush();
    assert.deepStrictEqual(writes(gh), ['createRef', 'putFile', 'createPull']);
  });

  it('branch gone: "sync now" is the user asking, and it pushes', async () => {
    const { engine, gh } = makeEngine({ branchGone: true }, seeded());
    await engine.attach();
    await engine.flush({ force: true });
    assert.deepStrictEqual(writes(gh), ['createRef', 'putFile', 'createPull']);
    assert.deepStrictEqual(gh.puts.at(-1).entries[RKEY].edits, ENTRY.edits);
    assert.strictEqual(engine.getInfo().status, 'synced');
  });

  it('branch gone, then the branch is back with the state file: it is merged as usual', async () => {
    const { engine, gh, storage } = makeEngine({ branchGone: true }, seeded());
    await engine.attach();
    const fresh = makeEngine({ remote: remoteDoc({ 1: 'one', 2: 'two', 3: 'three' }, 1, 'sha_back') },
      {}, { storage });
    await fresh.engine.attach();
    assert.strictEqual(fresh.engine.getInfo().status, 'synced');
    assert.strictEqual(base(storage).sha, 'sha_back');
    assert.strictEqual(base(storage).orphaned, undefined);
    assert.deepStrictEqual(writes(gh).concat(writes(fresh.gh)), []);
  });

  it('branch gone with a cached PR: the dead PR coordinates are dropped, nothing is pushed', async () => {
    const { engine, gh } = makeEngine({ branchGone: true },
      seeded({ prNumber: 12, prUrl: 'https://github.com/x/pull/12', nodeId: 'PR_n12', prDraft: true }));
    await engine.attach();
    assert.strictEqual(engine.getInfo().status, 'pending');
    assert.strictEqual(engine.getInfo().prNumber, null);
    assert.deepStrictEqual(writes(gh), []);
  });

  it('a "branch gone" answer that arrives after a push re-created the branch does not wipe the new base', async () => {
    const { engine, gh, storage } = makeEngine({ branchGone: true }, seeded());
    const probeAnswer = (() => { let release; const p = new Promise((r) => { release = r; }); return { p, release }; })();
    const realProbe = gh.getBranchHeadSha;
    gh.getBranchHeadSha = async (api, token, branch) => {
      if (branch === 'main') return realProbe(api, token, branch);
      await probeAnswer.p;                       // asked while the branch was gone, answered late
      const e = new Error('Not Found'); e.status = 404; throw e;
    };
    const pulling = engine.pull(true);
    await settle();
    localEdit(storage, 4, 'four');
    engine.notifyEdit();
    await engine.flush();
    assert.strictEqual(engine.getInfo().status, 'synced');
    const pushed = base(storage);
    probeAnswer.release();
    await pulling;
    assert.deepStrictEqual(base(storage), pushed, 'the base of the push stands');
    assert.strictEqual(engine.getInfo().status, 'synced');
    assert.strictEqual(engine.getInfo().prNumber, 77);
  });

  it('branch alive (finalized on another device): nothing is re-pushed', async () => {
    // The state file is removed by a finalize; the branch and its PR live on.
    // Re-pushing here would drag a submitted PR back to draft.
    const { engine, gh, storage, timers } = makeEngine({},
      seeded({ prNumber: 12, prUrl: 'https://github.com/x/pull/12', nodeId: 'PR_n12', prDraft: false }));
    await engine.attach();
    assert.strictEqual(engine.getInfo().status, 'ready');
    assert.deepStrictEqual(timers.delays(), [], 'no push armed');
    assert.strictEqual(gh.puts.length, 0);
    assert.strictEqual(JSON.parse(storage.getItem(syncBaseKey(TALK))).sha, 'sha_gone', 'base untouched');
  });

  it('a failed branch probe changes nothing (the next pull asks again)', async () => {
    const { engine, storage, timers } = makeEngine({ branchProbeStatus: 500 }, seeded());
    await engine.attach();
    assert.deepStrictEqual(timers.delays(), []);
    assert.strictEqual(JSON.parse(storage.getItem(syncBaseKey(TALK))).sha, 'sha_gone');
  });

  // --- the branch is gone because its PR was MERGED -------------------------
  // What landed is read off the file at the PR's merge commit, edit by edit.
  const FILE = 'talks/' + TALK + '/transcript_uk.txt';
  const FACT = { filePath: FILE, editsKey: RKEY, parseFile: (content) => content.split('\n'), sanitize: sanitizeInvisible,
    mergeFile: (...versions) => mergeByHand('transcript', ...versions) };
  const MERGED = [{ number: 12, state: 'closed', merged: true, mergeCommitSha: 'mergesha12' }];
  // Not merged is decided by `merged` alone, whatever commit the PR names.
  const CLOSED = [{ number: 12, state: 'closed', merged: false, mergeCommitSha: 'mergesha12' }];
  const ALL_LANDED = 'zero\none\ntwo\nthree';
  const cachedPr = { prNumber: 12, prUrl: 'https://github.com/x/pull/12', nodeId: 'PR_n12', prDraft: false };
  const mergedWith = (fileAtMerge, prs) => (
    { branchGone: true, prs: prs || MERGED, commits: { mergesha12: { [FILE]: fileAtMerge } } });
  // Not the version a push replaces.
  const mergeReads = (gh) => gh.calls.filter((c) => c[0] === 'getFileContent' && c[1] === FILE && c[2] !== 'built');
  const edits = (storage) => JSON.parse(storage.getItem(RKEY)).edits;

  it('merged PR: every edit the merged file holds has landed and is cleared', async () => {
    const { engine, gh, storage, timers, applied } = makeEngine(mergedWith(ALL_LANDED), seeded(cachedPr), FACT);
    await engine.attach();
    assert.strictEqual(storage.getItem(RKEY), null, 'nothing is left to propose a second time');
    assert.deepStrictEqual(applied, [[RKEY]], 'the open view is told to re-read its edits');
    assert.strictEqual(engine.getInfo().status, 'idle');
    assert.strictEqual(engine.getInfo().prNumber, null);
    assert.strictEqual(base(storage).sha, null);
    assert.deepStrictEqual(base(storage).doc, {});
    assert.strictEqual(base(storage).orphaned, undefined, 'nothing is held back: there is nothing');
    assert.deepStrictEqual(timers.delays(), []);
    assert.deepStrictEqual(writes(gh), []);
    assert.deepStrictEqual(gh.calls.filter((c) => c[0] === 'listPrsByHead'), [['listPrsByHead', 'sy-tools', BRANCH_NAME]]);
    assert.deepStrictEqual(mergeReads(gh), [['getFileContent', FILE, 'mergesha12']],
      'the target\'s own file, as the merge commit has it');
  });

  it('merged PR: the open view is told that it was a merge, not another device', async () => {
    const told = [];
    const page = { onRemoteApplied: (keys, isMerged) => told.push([keys, !!isMerged]) };
    await makeEngine({ remote: remoteDoc({ 5: 'з телефона' }, 2) }, {}, page).engine.pull(true);
    await makeEngine(mergedWith(ALL_LANDED), seeded(cachedPr), { ...FACT, ...page }).engine.attach();
    assert.deepStrictEqual(told, [[[RKEY], false], [[RKEY], true]]);
  });

  it('merged PR: an edit the merged file does not hold stays, held back — whatever the base says', async () => {
    // The base claims all three were synced. The file is what merged.
    const { engine, gh, storage, timers } = makeEngine(mergedWith('zero\none\nTWO, as main has it\nthree'),
      seeded(cachedPr), FACT);
    await engine.attach();
    assert.deepStrictEqual(edits(storage), { 2: 'two' });
    assert.strictEqual(engine.getInfo().status, 'pending');
    assert.strictEqual(base(storage).orphaned, true);
    assert.deepStrictEqual(timers.delays(), [], 'kept, and not pushed for the user');
    assert.deepStrictEqual(writes(gh), []);
  });

  it('merged PR: an edit this device never synced is cleared too, once the merged file reads the same', async () => {
    const init = seeded(Object.assign({ doc: {} }, cachedPr));
    const { engine, gh, storage, timers } = makeEngine(mergedWith(ALL_LANDED), init, FACT);
    await engine.attach();
    assert.strictEqual(timers.delays().length, 1, 'un-synced edits arm a push; the push is what meets the merge');
    timers.fire(15000);
    await settle();
    assert.strictEqual(storage.getItem(RKEY), null);
    assert.strictEqual(engine.getInfo().status, 'idle');
    assert.deepStrictEqual(writes(gh), [], 'nothing is left to open a PR for');
  });

  it('merged PR: the file is compared index by index', async () => {
    const { engine, storage } = makeEngine(mergedWith('one\ntwo\nthree\nzero'), seeded(cachedPr), FACT);
    await engine.attach();
    assert.deepStrictEqual(edits(storage), ENTRY.edits, 'the same texts, each one block away');
  });

  it('merged PR: the file is not at the merge commit — nothing is cleared, the edits are held back', async () => {
    const { engine, gh, storage } = makeEngine({ branchGone: true, prs: MERGED, commits: { mergesha12: {} } },
      seeded(cachedPr), FACT);
    await engine.attach();
    assert.deepStrictEqual(mergeReads(gh), [['getFileContent', FILE, 'mergesha12']]);
    assert.deepStrictEqual(edits(storage), ENTRY.edits);
    assert.strictEqual(engine.getInfo().status, 'pending');
    assert.strictEqual(base(storage).orphaned, true);
    assert.strictEqual(base(storage).sha, null, 'a file that is not there will not be there next time either');
    assert.deepStrictEqual(writes(gh), []);
  });

  it('merged PR: the merged file cannot be read — nothing is cleared or forgotten, the next pull asks again', async () => {
    let fileAtMerge = Object.assign(new Error('boom'), { status: 502 });
    const { engine, gh, storage, timers } = makeEngine(mergedWith(() => fileAtMerge), seeded(cachedPr), FACT);
    await engine.attach();
    assert.deepStrictEqual(edits(storage), ENTRY.edits);
    assert.strictEqual(base(storage).prNumber, 12, 'the PR number is what finds the merge — keep it');
    assert.strictEqual(base(storage).sha, 'sha_gone');
    assert.strictEqual(engine.getInfo().status, 'pending', 'edits on screen never sit under a hidden chip');
    assert.deepStrictEqual(timers.delays(), []);
    assert.deepStrictEqual(writes(gh), []);
    fileAtMerge = ALL_LANDED;
    await engine.pull(true);
    assert.strictEqual(storage.getItem(RKEY), null);
    assert.strictEqual(engine.getInfo().status, 'idle');
  });

  it('merged PR: a 401 on the merged file is a revoked token, reported as one', async () => {
    const denied = Object.assign(new Error('Bad credentials'), { status: 401 });
    const { engine, storage } = makeEngine(mergedWith(denied), seeded(cachedPr), FACT);
    await engine.attach();
    assert.strictEqual(engine.getInfo().status, 'error');
    assert.strictEqual(engine.getInfo().error.kind, 'auth');
    assert.deepStrictEqual(edits(storage), ENTRY.edits);
  });

  it('merged PR: a file that cannot be parsed clears nothing', async () => {
    const broken = Object.assign({}, FACT, { parseFile: () => { throw new Error('not an SRT'); } });
    const { engine, storage } = makeEngine(mergedWith(ALL_LANDED), seeded(cachedPr), broken);
    await engine.attach();
    assert.deepStrictEqual(edits(storage), ENTRY.edits);
    assert.strictEqual(base(storage).orphaned, true);
  });

  it('merged PR with no merge commit named: there is no file to read, nothing is cleared', async () => {
    const prs = [{ number: 12, state: 'closed', merged: true, mergeCommitSha: null }];
    const { engine, gh, storage } = makeEngine(mergedWith(ALL_LANDED, prs), seeded(cachedPr), FACT);
    await engine.attach();
    assert.deepStrictEqual(edits(storage), ENTRY.edits);
    assert.deepStrictEqual(mergeReads(gh), []);
    assert.strictEqual(base(storage).orphaned, true);
  });

  it('an engine that names no file to check clears nothing on a merge', async () => {
    for (const missing of ['filePath', 'editsKey', 'parseFile']) {
      const opts = Object.assign({}, FACT, { [missing]: undefined });
      const { engine, gh, storage } = makeEngine(mergedWith(ALL_LANDED), seeded(cachedPr), opts);
      await engine.attach();
      assert.deepStrictEqual(edits(storage), ENTRY.edits, missing);
      assert.deepStrictEqual(mergeReads(gh), [], missing);
      assert.strictEqual(base(storage).orphaned, true, missing);
    }
  });

  it('merged PR: edits the merged file lacks are newer work — they alone go into the new PR', async () => {
    const init = seeded(cachedPr);
    init[RKEY] = JSON.stringify({ marks: {}, edits: { 1: 'one', 2: 'two, reworded', 3: 'three', 4: 'four' } });
    const { engine, gh, storage, timers } = makeEngine(mergedWith(ALL_LANDED), init, FACT);
    await engine.attach();
    timers.fire(15000);
    await settle();
    assert.deepStrictEqual(edits(storage), { 2: 'two, reworded', 4: 'four' });
    assert.deepStrictEqual(writes(gh), ['createRef', 'putFile', 'createPull']);
    assert.deepStrictEqual(gh.puts.at(-1).entries[RKEY].edits, { 2: 'two, reworded', 4: 'four' });
    assert.strictEqual(engine.getInfo().status, 'synced');
  });

  // --- what the page itself had sent to the branch before the merge -----------
  describe('merged PR: an edit the merged file reads otherwise', () => {
    const OWN = 'sync: ' + TALK + ' edits', STATE = syncFilePath(TALK);
    const stateOf = (edits) => remoteDoc(edits).content;
    const PRS = [{ number: 12, state: 'closed', merged: true, mergeCommitSha: 'mergesha12', headSha: 'head12' }];
    // The commits of the PR's branch, newest first: [sha, message, the file, the edits its state file held].
    const mergedAfter = (merged, ...commits) => ({
      branchGone: true, prs: PRS, versions: { head12: commits.filter(([, , , held]) => held).map(([, , , held]) => remoteDoc(held)) },
      fileCommits: commits.map(([sha, message], i) => ({ sha, message, parent: commits[i + 1] ? commits[i + 1][0] : 'older' })),
      commits: Object.fromEntries([['mergesha12', { [FILE]: merged }]].concat(
        commits.map(([sha, , file, held]) => [sha, { [FILE]: file, [STATE]: held && stateOf(held) }]))),
    });
    const REPAIRED = 'zero\none\nTWO, as repaired\nthree';
    const synced = (edits, marks = {}) => {
      const entry = { marks, edits };
      return Object.assign(seeded(Object.assign({ doc: { [RKEY]: entry } }, cachedPr)), { [RKEY]: JSON.stringify(entry) });
    };
    const asked = (gh) => gh.calls.filter((c) => c[0] === 'getFileCommits');

    it('is let go where the page had sent it, and somebody changed it before the merge', async () => {
      const over = mergedAfter(REPAIRED, ['fix', 'Repair', REPAIRED], ['own2', OWN, ALL_LANDED, ENTRY.edits], ['own1', OWN, 'zero\none']);
      const { engine, gh, storage } = makeEngine(over, seeded(cachedPr), FACT);
      await engine.attach();
      assert.strictEqual(storage.getItem(RKEY), null);
      assert.deepStrictEqual([engine.getInfo().status, base(storage).orphaned, writes(gh)], ['idle', undefined, []]);
      assert.deepStrictEqual(asked(gh), [['getFileCommits', FILE, 'head12']]);
      assert.ok(!gh.calls.some((c) => c.includes('own1')), 'the next file has all that this one had');
    });

    it('is let go where the page went on sending after it was changed', async () => {
      const over = mergedAfter(REPAIRED, ['own2', OWN, REPAIRED, ENTRY.edits], ['fix', 'Repair', REPAIRED], ['own1', OWN, ALL_LANDED]);
      const { engine, storage } = makeEngine(over, seeded(cachedPr), FACT);
      await engine.attach();
      assert.strictEqual(storage.getItem(RKEY), null);
    });

    for (const [whose, meta] of [['a base that knows of no PR', {}], ['a base that knows of an earlier one', { prNumber: 9 }]]) {
      it('is let go by ' + whose, async () => {
        const over = mergedAfter(REPAIRED, ['fix', 'Repair', REPAIRED], ['own', OWN, ALL_LANDED, ENTRY.edits]);
        const looked = makeEngine(over, seeded(meta), FACT);
        await looked.engine.attach();
        assert.deepStrictEqual([looked.storage.getItem(RKEY), looked.engine.getInfo().status], [null, 'idle']);

        const pushed = makeEngine(over, seeded(meta), FACT);
        localEdit(pushed.storage, 4, 'four');
        pushed.engine.notifyEdit();
        await pushed.engine.flush();
        assert.deepStrictEqual(pushed.gh.puts.at(-1).entries[RKEY].edits, { 4: 'four' });
      });
    }

    for (const [name, held, isBeside, sha, known] of [
      ['', { 4: 'four' }],
      [', though the state file beside it had named it', { 4: 'four' }, true],
      // A state file is there before the file that is made of it, and the merge can come between them.
      [', though the last state file had named it', { 4: 'four' }, false, 'last'],
      [', though the last state file had named it, and another line reads the same', { 4: 'one' }, false, 'last'],
      [', though it was emptied in the last state file', { 0: '', 4: '' }, false, 'last'],
      [', though this browser has made one of the last state file', { 0: 'nought' }, false, 'last', { onBranch: { sha: 'another' }, madeFrom: 'last' }],
      [', though this browser has made it, of another state file', { 0: 'nought' }, false, 'last', { onBranch: { sha: 'blob_own' }, madeFrom: 'another' }],
      [', though this browser has made it of the last state file: there is no such line in it', { 4: 'four' }, false, 'last',
        { onBranch: { sha: 'blob_own' }, madeFrom: 'last' }],
    ]) {
      it('stays, held back, where no file of the page had it' + name, async () => {
        const over = mergedAfter(REPAIRED, ['fix', 'Repair', REPAIRED], ['own', OWN, ALL_LANDED, { ...ENTRY.edits, ...(isBeside && held) }]);
        if (sha) over.versions.head12.unshift({ content: stateOf({ ...ENTRY.edits, ...held }), sha });
        const init = synced({ ...held, ...ENTRY.edits }), key = syncBaseKey(TALK);
        init[key] = JSON.stringify({ ...JSON.parse(init[key]), ...known });
        const { engine, storage } = makeEngine(over, init, FACT);
        await engine.attach();
        assert.deepStrictEqual(edits(storage), held);
        assert.deepStrictEqual([engine.getInfo().status, base(storage).orphaned], ['pending', true]);
      });
    }

    it('stays, held back, where it brings back what an earlier file of the page had from somebody else', async () => {
      const first = ALL_LANDED + '\nfour', repaired = first.replace('four', 'FOUR');
      const over = mergedAfter(repaired, ['own2', OWN, repaired, ENTRY.edits], ['fix', 'Repair', repaired.replace('three', '3')], ['own1', OWN, first, { 3: 'three' }]);
      over.versions.head12.unshift(remoteDoc({ ...ENTRY.edits, 4: 'four' }));
      const { engine, storage } = makeEngine(over, synced({ ...ENTRY.edits, 4: 'four' }), FACT);
      await engine.attach();
      assert.deepStrictEqual([edits(storage), base(storage).orphaned], [{ 4: 'four' }, true]);
    });

    for (const key of [RKEY, 'srt_edits_' + TALK + '_video1_uk']) {
      it('is let go with what was emptied before it, which moves all that follow up: ' + key, async () => {
        const held = { 2: '', 3: 'three', 10: '', 11: 'eleven' }, file = '0\n1\nthree\n4\n5\n6\n7\n8\n9\neleven';
        const entry = key === RKEY ? { marks: {}, edits: held } : held;
        const over = mergedAfter(file, ['own', OWN, file]);
        over.commits.own[STATE] = JSON.stringify(makeSyncDoc(TALK, { [key]: entry }, 1, 'c', ''));
        const init = Object.assign(seeded(Object.assign({ doc: { [key]: entry } }, cachedPr)), { [key]: JSON.stringify(entry) });
        if (key !== RKEY) delete init[RKEY];
        const { engine, storage } = makeEngine(over, init, Object.assign({}, FACT, { editsKey: key }));
        await engine.attach();
        assert.deepStrictEqual([storage.getItem(key), engine.getInfo().status], [null, 'idle']);
      });
    }

    describe('and that was sent after somebody had', () => {
      const BUILT = 'Zero.\nOne. More.\nTwo.\nThree. More.\nFour.';
      const FIRST = { 1: 'One, corrected. More.' }, BOTH = { ...FIRST, 3: 'Three, corrected. More.' };

      async function assertLetGo(repaired, again = repaired, emptied = {}) {
        const last = again.replace('Three.', 'Three, corrected.'), first = BUILT.replace('One.', 'One, corrected.');
        const over = mergedAfter(last, ['own3', OWN, last, { ...BOTH, ...emptied }], ['fix2', 'Repair', again], ['own2', OWN, repaired, { ...FIRST, ...emptied }],
          ['fix1', 'Repair', repaired], ['own1', OWN, 0 in emptied ? first.replace('Zero.\n', '') : first, { ...FIRST, ...emptied }],
          ['of main', 'Another PR', BUILT]);
        // What main had changed before the branch was made is in the rows.
        over.commits.older = { [FILE]: BUILT.replace('Zero.\n', '') };
        const { engine, storage } = makeEngine(over, synced({ ...BOTH, ...emptied }), FACT);
        await engine.attach();
        assert.deepStrictEqual([storage.getItem(RKEY), engine.getInfo().status], [null, 'idle']);
      }

      for (const [what, ...repairs] of [
        ['split a paragraph', 'Zero.\nOne, corrected.\nMore.\nTwo.\nThree. More.\nFour.'],
        ['joined two', 'Zero. One, corrected. More.\nTwo.\nThree. More.\nFour.'],
        ['taken one away', 'One, corrected. More.\nTwo.\nThree. More.\nFour.'],
        ['put one in', 'New.\nZero.\nOne, corrected. More.\nTwo.\nThree. More.\nFour.'],
        ['put one in, and then changed it', 'New.\nZero.\nOne, corrected. More.\nTwo.\nThree. More.\nFour.',
          'Newer.\nZero.\nOne, corrected. More.\nTwo.\nThree. More.\nFour.'],
        ['changed another sentence of its paragraph', 'Zero.\nOne, corrected. More.\nTwo.\nThree. More, repaired.\nFour.'],
        ['changed another sentence of its paragraph twice', 'Zero.\nOne, corrected. More.\nTwo.\nThree. More, repaired.\nFour.',
          'Zero.\nOne, corrected. More.\nTwo.\nThree. More, repaired again.\nFour.'],
      ]) {
        it(what + ', is let go', () => assertLetGo(...repairs));
      }

      it('put one in, is let go with what was emptied before it', () => (
        assertLetGo('New.\nOne, corrected. More.\nTwo.\nThree. More.\nFour.', undefined, { 0: '' })));

      it('taken two away, one of which it brings back, is let go', async () => {
        const last = 'one\ntwo\nTHREE', over = mergedAfter(last, ['own2', OWN, last, { 1: 'one', 3: 'THREE' }],
          ['fix', 'Repair', 'two\nTHREE'], ['own1', OWN, '0\n1\ntwo\nTHREE', { 3: 'THREE' }]);
        const { engine, storage } = makeEngine(over, synced({ 1: 'one', 3: 'THREE' }), FACT);
        await engine.attach();
        assert.deepStrictEqual([storage.getItem(RKEY), engine.getInfo().status], [null, 'idle']);
      });
    });

    for (const key of [RKEY, 'srt_edits_' + TALK + '_video1_uk']) {
      it('is let go under another number, which main has given it since the page was opened: ' + key, async () => {
        // An older page kept what cannot be seen, and it goes out without that.
        const held = { 1: 'one', 3: 'th\u00ADree' }, entry = key === RKEY ? { marks: {}, edits: held } : held;
        const over = mergedAfter('new\nzero\none\n2\nthree', ['own', OWN, 'new\nzero\none\n2\nthree']);
        over.commits.own[STATE] = JSON.stringify(makeSyncDoc(TALK, { [key]: entry }, 1, 'c', ''));
        const init = Object.assign(seeded(Object.assign({ doc: { [key]: entry } }, cachedPr)), { [key]: JSON.stringify(entry) });
        if (key !== RKEY) delete init[RKEY];
        const { engine, storage } = makeEngine(over, init, Object.assign({}, FACT, { editsKey: key, sanitize: sanitizeInvisible }));
        await engine.attach();
        assert.deepStrictEqual([storage.getItem(key), engine.getInfo().status], [null, 'idle']);
      });
    }

    for (const [what, ...ofMain] of [
      ['put a sentence behind it', 'Zero.\nOne. Added. Main.\nTwo.', 'Zero.\nOne. Main.\nTwo.'],
      ['changed another sentence of its paragraph', 'Zero!\nOne! Added.\nTwo.', 'Zero!\nOne!\nTwo.'],
      ['put a sentence behind it, and then another', 'Zero.\nOne. Added. Main. More.\nTwo.', 'Zero.\nOne. Main. More.\nTwo.', 'Zero.\nOne. Main.\nTwo.'],
    ]) {
      it('is let go where main had ' + what + ' since the page was opened', async () => {
        const [sent, ...versions] = ofMain, held = { 1: 'One. Added.' };
        const over = mergedAfter(sent, ['own', OWN, sent, held], ...versions.map((file, i) => ['main' + i, 'Another PR', file]));
        over.commits.older = { [FILE]: 'Zero.\nOne.\nTwo.' };
        const { engine, storage } = makeEngine(over, synced(held), FACT);
        await engine.attach();
        assert.deepStrictEqual([storage.getItem(RKEY), engine.getInfo().status], [null, 'idle']);
      });
    }

    // Typed as the state file went out, it was in the corrected file already, and the next one had nothing to change there.
    for (const [name, ...submitted] of [[''], [', the PR submitted since', null]]) {
      it('is let go where only the next state file named what the corrected one had' + name, async () => {
        const held = { ...ENTRY.edits, 2: 'tw\u00ADo' };
        const over = mergedAfter(REPAIRED, ['fix', 'Repair', REPAIRED], ['own', OWN, ALL_LANDED, { ...ENTRY.edits, 2: 'tw' }]);
        over.versions.head12.unshift(...submitted, remoteDoc(held));
        const { engine, storage } = makeEngine(over, synced(held), FACT);
        await engine.attach();
        assert.deepStrictEqual([storage.getItem(RKEY), engine.getInfo().status], [null, 'idle']);
      });
    }

    it('is let go where it emptied the last line of the file that this browser has made of the last state file', async () => {
      const over = mergedAfter('zero\none, repaired', ['fix', 'Repair', 'zero\none, repaired'], ['own', OWN, 'zero\none', { 1: 'one', 2: 'tw' }]);
      over.versions.head12.unshift({ content: stateOf({ 1: 'one', 2: '' }), sha: 'last' });
      const init = synced({ 1: 'one', 2: '' }), key = syncBaseKey(TALK);
      init[key] = JSON.stringify({ ...JSON.parse(init[key]), onBranch: { sha: 'blob_own' }, madeFrom: 'last' });
      const { engine, storage } = makeEngine(over, init, FACT);
      await engine.attach();
      assert.deepStrictEqual([storage.getItem(RKEY), engine.getInfo().status], [null, 'idle']);
    });

    it('is let go where somebody had made it too before it was sent', async () => {
      const repaired = 'zero\none\ntwo\n3', last = 'zero\none\ntwo\nthree';
      const over = mergedAfter(last.replace('two', 'TWO'), ['fix2', 'Repair', last.replace('two', 'TWO')], ['own2', OWN, last, ENTRY.edits],
        ['fix1', 'Repair', repaired], ['own1', OWN, 'zero\none\n2\n3', { 1: 'one' }]);
      const { engine, gh, storage } = makeEngine(over, synced(ENTRY.edits), FACT);
      await engine.attach();
      assert.strictEqual(storage.getItem(RKEY), null);
      assert.ok(!gh.calls.some((c) => c.includes('fix1')), 'it stands in the file as it was sent');
    });

    for (const [what, since, edit] of [['reworded', 'two, reworded', { 2: 'two, reworded' }], ['taken back', '2', {}]]) {
      it('stays where it is typed again as it had once been sent, ' + what + ' since, and no file has it', async () => {
        const first = 'zero\none\ntwo\n3', repaired = first.replace('zero', 'ZERO'), last = repaired.replace('two', since);
        const over = mergedAfter(last, ['own2', OWN, last, { 1: 'one', ...edit }], ['fix', 'Repair', repaired],
          ['own1', OWN, first, { 1: 'one', 2: 'two' }]);
        const { engine, storage } = makeEngine(over, synced({ 1: 'one', 2: 'two' }), FACT);
        await engine.attach();
        assert.deepStrictEqual(edits(storage), { 2: 'two' });
        const next = makeEngine(over, Object.fromEntries([RKEY, syncBaseKey(TALK)].map((key) => [key, storage.getItem(key)])), FACT);
        await next.engine.attach();
        assert.deepStrictEqual([edits(next.storage), next.engine.getInfo().status], [{ 2: 'two' }, 'pending']);
      });
    }

    it('stays where the last state file of the PR is older than what was synced', async () => {
      const over = { ...mergedAfter(ALL_LANDED, ['own', OWN, ALL_LANDED, ENTRY.edits]), submitted: remoteDoc(ENTRY.edits, 3) };
      const { engine, storage } = makeEngine(over, synced({ ...ENTRY.edits, 2: 'two, at last' }), FACT);
      await engine.attach();
      assert.deepStrictEqual(edits(storage), { 2: 'two, at last' });
    });

    it('is left to the device that has changed it since, though the page has sent no file at all', async () => {
      const over = mergedAfter('zero\none', ['fix', 'Repair', 'zero\none']);
      over.versions = { head12: [remoteDoc({ 1: 'one, at last' }, 9)] };
      const { engine, storage } = makeEngine(over, synced({ 1: 'one!' }), FACT);
      await engine.attach();
      assert.strictEqual(storage.getItem(RKEY), null);
    });

    it('is let go with no state file beside the file it was sent in', async () => {
      const over = mergedAfter(REPAIRED, ['fix', 'Repair', REPAIRED], ['own', OWN, ALL_LANDED]);
      over.versions.head12.push(null, remoteDoc(ENTRY.edits));
      const { engine, storage } = makeEngine(over, seeded(cachedPr), FACT);
      await engine.attach();
      assert.strictEqual(storage.getItem(RKEY), null);
    });

    // The state file goes up first, so another device's file can land between it and the file that is made of it.
    const emptied = 'one\ntwo\nthree';
    for (const [name, file, own] of [
      ['stays where this browser has made no file of the state file that names it', ALL_LANDED, { sha: 'blob_own', client: 'client1', madeFrom: 'another' }],
      ['is let go where this browser has made the file of that state file', emptied, { sha: 'blob_own', client: 'client1', madeFrom: 'blob_own' }],
      ['is let go where another device has', emptied, { sha: 'blob_own', client: 'client2', madeFrom: 'another' }],
      ['is let go where this browser has made none of the next state file', emptied, { sha: 'next', client: 'client1', madeFrom: 'blob_own' }],
    ]) {
      it('emptied: ' + name, async () => {
        const held = { ...ENTRY.edits, 0: '' }, init = synced(held), key = syncBaseKey(TALK), merged = file.replace('two', 'TWO');
        init[key] = JSON.stringify({ ...JSON.parse(init[key]), ...own });
        const over = mergedAfter(merged, ['fix', 'Repair', merged], ['own', OWN, file, held]);
        const { engine, storage } = makeEngine(over, init, { ...FACT, buildFiles: () => [] });
        await engine.attach();
        assert.deepStrictEqual(storage.getItem(RKEY) ? edits(storage) : {}, file === emptied ? {} : { 0: '' });
      });
    }

    // GitHub's list of PRs can be behind its branches: nothing has been asked of a merged PR then.
    for (const [name, known, behind, number] of [
      ['no PR is known, and the list does not reach it yet', { prNumber: null, prUrl: null, nodeId: null, prDraft: null }, [], 12],
      ['a newer PR than the known one is listed as open still', {}, [{ number: 15, state: 'open', merged: false, mergeCommitSha: null, headSha: 'head15' }], 15],
    ]) {
      it('is asked about at the next look where the list had not told of the merge: ' + name, async () => {
        const init = synced(ENTRY.edits), key = syncBaseKey(TALK);
        init[key] = JSON.stringify({ ...JSON.parse(init[key]), ...known });
        let prs = behind;
        const over = Object.assign(mergedAfter(REPAIRED, ['fix', 'Repair', REPAIRED], ['own', OWN, ALL_LANDED, ENTRY.edits]), { prs: () => prs });
        const { engine, storage } = makeEngine(over, init, FACT);
        await engine.attach();
        assert.deepStrictEqual([edits(storage), engine.getInfo().status], [ENTRY.edits, 'pending']);
        prs = [{ ...PRS[0], number }];
        await engine.pull(true);
        assert.strictEqual(storage.getItem(RKEY), null);
      });
    }

    // By then the base that told which state file this browser had made no file of is gone.
    for (const again of ['look', 'visit']) {
      it('emptied: what stays is not judged anew at the next ' + again, async () => {
        const held = { ...ENTRY.edits, 0: '' }, init = synced(held), key = syncBaseKey(TALK), merged = ALL_LANDED.replace('two', 'TWO');
        init[key] = JSON.stringify({ ...JSON.parse(init[key]), sha: 'blob_own', client: 'client1', madeFrom: 'another' });
        const over = mergedAfter(merged, ['fix', 'Repair', merged], ['own', OWN, ALL_LANDED, held]);
        const first = makeEngine(over, init, { ...FACT, buildFiles: () => [] });
        await first.engine.attach();
        const kept = Object.fromEntries([RKEY, key].map((k) => [k, first.storage.getItem(k)]));
        const made = again === 'look' ? first : makeEngine(over, kept, { ...FACT, buildFiles: () => [] });
        const before = asked(made.gh).length;
        await (again === 'look' ? made.engine.pull(true) : made.engine.attach());
        assert.deepStrictEqual([made.storage.getItem(RKEY) ? edits(made.storage) : {}, made.engine.getInfo().status], [{ 0: '' }, 'pending']);
        assert.strictEqual(asked(made.gh).length, before, 'the files of the PR have told all they can');
      });
    }

    // What GitHub tells of only later is judged without that base, and has to know the state file all the same.
    for (const [name, waits, behind] of [
      ['the list had not told of the merge yet', 0, [{ number: 15, state: 'open', merged: false, mergeCommitSha: null, headSha: 'head15' }]],
      ['GitHub had not settled what became of the PR within the wait', 6 * 60 * 1000, [{ ...PRS[0], state: 'open', merged: false, mergeCommitSha: null }]],
    ]) {
      it('emptied: stays where this browser has made no file of it, and ' + name, async () => {
        const held = { ...ENTRY.edits, 0: '' }, init = synced(held), key = syncBaseKey(TALK), merged = ALL_LANDED.replace('two', 'TWO');
        init[key] = JSON.stringify({ ...JSON.parse(init[key]), sha: 'blob_own', client: 'client1', madeFrom: 'another' });
        let prs = behind, clock = 1770000000000;
        const over = Object.assign(mergedAfter(merged, ['fix', 'Repair', merged], ['own', OWN, ALL_LANDED, held]), { prs: () => prs });
        const { engine, storage } = makeEngine(over, init, { ...FACT, buildFiles: () => [], now: () => clock });
        await engine.attach();
        clock += waits;
        // A hold is asked about once a visit: where the first look has made it, the next would spend that.
        if (waits) await engine.pull(true);
        assert.deepStrictEqual([edits(storage), base(storage).orphaned], [held, true]);
        prs = [{ ...PRS[0], number: behind[0].number }];
        await engine.pull(true);
        assert.deepStrictEqual([edits(storage), engine.getInfo().status], [{ 0: '' }, 'pending']);
      });
    }

    describe('emptied, and this browser has made no file of it: once GitHub tells of the merge', () => {
      const held = { ...ENTRY.edits, 0: '' }, merged = ALL_LANDED.replace('two', 'TWO');
      async function heldBack() {
        const init = synced(held), key = syncBaseKey(TALK), world = { prs: [{ ...PRS[0], number: 15, state: 'open', merged: false, mergeCommitSha: null }] };
        init[key] = JSON.stringify({ ...JSON.parse(init[key]), sha: 'blob_own', client: 'client1', madeFrom: 'another' });
        const over = Object.assign(mergedAfter(merged, ['fix', 'Repair', merged], ['own', OWN, ALL_LANDED, held]), { prs: () => world.prs });
        Object.assign(world, makeEngine(over, init, { ...FACT, buildFiles: () => [] }));
        await world.engine.attach();
        world.prs = [{ ...PRS[0], number: 15 }];
        return world;
      }

      it('stays where a correction is typed while GitHub is asked', async () => {
        const { engine, gh, storage } = await heldBack();
        atTheNext('getFileCommits', gh, () => { localEdit(storage, 5, 'five'); engine.notifyEdit(); });
        await engine.pull(true);
        assert.deepStrictEqual(edits(storage), { 0: '', 5: 'five' });
      });

      for (const [name, opts] of [['a correction is typed and sent', undefined], ['all of it is sent again', { force: true }]]) {
        it('stays where ' + name + ' while GitHub is asked, and stays in that PR', async () => {
          const { engine, gh, storage } = await heldBack();
          atTheNext('getFileCommits', gh, async () => {
            if (!opts) { localEdit(storage, 5, 'five'); engine.notifyEdit(); }
            await engine.flush(opts);
          });
          await engine.pull(true);
          localEdit(storage, 6, 'six');
          engine.notifyEdit();
          await engine.flush();
          assert.deepStrictEqual([edits(storage)[0], gh.puts.at(-1).entries[RKEY].edits[0]], ['', '']);
        });
      }

      it('is in the base of the next PR as any other, with no word of that state file', async () => {
        const { engine, gh, storage } = await heldBack();
        localEdit(storage, 5, 'five');
        engine.notifyEdit();
        await engine.flush();
        assert.deepStrictEqual(gh.puts.at(-1).entries[RKEY].edits, { ...held, 5: 'five' });
        assert.deepStrictEqual([base(storage).sha === null, base(storage).unfiled], [false, undefined]);
      });
    });

    it('stays where only the words of another line are in the file, and this browser has made none of the state file that names it', async () => {
      const held = { ...ENTRY.edits, 4: 'one' }, init = synced(held), key = syncBaseKey(TALK);
      init[key] = JSON.stringify({ ...JSON.parse(init[key]), sha: 'blob_own', client: 'client1', madeFrom: 'another' });
      const over = mergedAfter(REPAIRED, ['fix', 'Repair', REPAIRED], ['own', OWN, ALL_LANDED, held]);
      const { engine, storage } = makeEngine(over, init, { ...FACT, buildFiles: () => [] });
      await engine.attach();
      assert.deepStrictEqual(edits(storage), { 4: 'one' });
    });

    for (const again of ['look', 'visit']) {
      it('stays there at the next ' + again + ' as well', async () => {
        const held = { ...ENTRY.edits, 4: 'one' }, init = synced(held), key = syncBaseKey(TALK);
        init[key] = JSON.stringify({ ...JSON.parse(init[key]), sha: 'blob_own', client: 'client1', madeFrom: 'another' });
        const over = mergedAfter(REPAIRED, ['fix', 'Repair', REPAIRED], ['own', OWN, ALL_LANDED, held]);
        const first = makeEngine(over, init, { ...FACT, buildFiles: () => [] });
        await first.engine.attach();
        const kept = Object.fromEntries([RKEY, key].map((k) => [k, first.storage.getItem(k)]));
        const made = again === 'look' ? first : makeEngine(over, kept, { ...FACT, buildFiles: () => [] });
        await (again === 'look' ? made.engine.pull(true) : made.engine.attach());
        assert.deepStrictEqual(made.storage.getItem(RKEY) ? edits(made.storage) : {}, { 4: 'one' });
      });
    }

    it('stays so where the list tells of the merge only at the next look', async () => {
      const held = { ...ENTRY.edits, 4: 'one' }, init = synced(held), key = syncBaseKey(TALK);
      init[key] = JSON.stringify({ ...JSON.parse(init[key]), sha: 'blob_own', client: 'client1', madeFrom: 'another' });
      let prs = [{ number: 15, state: 'open', merged: false, mergeCommitSha: null, headSha: 'head15' }];
      const over = Object.assign(mergedAfter(REPAIRED, ['fix', 'Repair', REPAIRED], ['own', OWN, ALL_LANDED, held]), { prs: () => prs });
      const { engine, storage } = makeEngine(over, init, { ...FACT, buildFiles: () => [] });
      await engine.attach();
      prs = [{ ...PRS[0], number: 15 }];
      await engine.pull(true);
      assert.deepStrictEqual(edits(storage), { 4: 'one' });
    });

    it('stays where the file it was sent in cannot be parsed', async () => {
      const parseFile = (content) => { if (content === 'broken') throw new Error('not an SRT'); return FACT.parseFile(content); };
      const over = mergedAfter(REPAIRED, ['fix', 'Repair', REPAIRED], ['own', OWN, 'broken', ENTRY.edits]);
      const { engine, storage } = makeEngine(over, synced(ENTRY.edits), { ...FACT, parseFile });
      await engine.attach();
      assert.deepStrictEqual([edits(storage), base(storage).orphaned], [{ 2: 'two' }, true]);
    });

    it('stays where the file it was sent in is not there', async () => {
      const { engine, storage } = makeEngine(mergedAfter('zero', ['own', OWN, undefined, { 0: '' }]), synced({ 0: '' }), FACT);
      await engine.attach();
      assert.deepStrictEqual([edits(storage), base(storage).orphaned], [{ 0: '' }, true]);
    });

    it('is asked about only where the merged file does not tell it all', async () => {
      const over = mergedAfter(ALL_LANDED, ['own', OWN, ALL_LANDED, ENTRY.edits]);
      const { engine, gh, storage } = makeEngine(over, synced(ENTRY.edits, { 9: true }), FACT);
      await engine.attach();
      assert.deepStrictEqual(edits(storage), {});
      assert.deepStrictEqual(asked(gh), []);
    });

    it('stays where its view was left while GitHub was asked', async () => {
      const made = makeEngine(mergedAfter(REPAIRED, ['own', OWN, ALL_LANDED, ENTRY.edits]), seeded({ doc: {}, sha: null, orphaned: true }), FACT);
      atTheNext('getFileCommits', made.gh, () => made.engine.destroy());
      await made.engine.attach();
      assert.deepStrictEqual([edits(made.storage), base(made.storage).orphaned], [ENTRY.edits, true]);
    });

    describe('and that has been typed since the last sync', () => {
      const SENT = { 1: 'one', 3: 'three' }, MERGED = 'ZERO\none\ntwo\nTHREE';
      const over = mergedAfter(MERGED, ['fix2', 'Repair', MERGED], ['own2', OWN, 'zero\none\ntwo\nthree', SENT],
        ['fix1', 'Repair', 'zero\none\ntwo\n3'], ['own1', OWN, '0\none\ntwo\n3', { 1: 'one' }]);
      const HELD = { doc: {}, sha: null, orphaned: true };

      for (const [what, text] of [['as the last file had it', 'zero'], ['as it was before somebody had changed it', '0']]) {
        const type = ({ engine, storage }) => { localEdit(storage, 0, text); engine.notifyEdit(); };

        it('stays: ' + what + ', and then pushed', async () => {
          const made = makeEngine(over, synced(SENT), FACT);
          type(made);
          await made.engine.flush();
          assert.deepStrictEqual([edits(made.storage), made.gh.puts.at(-1).entries[RKEY].edits], [{ 0: text }, { 0: text }]);
        });

        it('stays: ' + what + ', and pushed as the PR was merged', async () => {
          const made = makeEngine(Object.assign({}, over, { branchGone: false }), synced(SENT), Object.assign({ buildFiles: () => [{ path: FILE, content: 'made' }] }, FACT));
          made.gh._stateFile = Object.assign(remoteDoc(SENT, 3), { sha: 'sha_gone' });
          type(made);
          atTheNext('putFile', made.gh, () => atTheNext('putFile', made.gh, made.gh._deleteBranch));
          await made.engine.flush();
          assert.deepStrictEqual([edits(made.storage), made.gh.puts.map((doc) => doc.entries[RKEY].edits)], [{ 0: text }, [Object.assign({}, SENT, { 0: text }), { 0: text }]]);
        });

        for (const [whose, meta] of [['the merge', {}], ['what was held back', HELD]]) {
          it('stays: ' + what + ', while GitHub was asked about ' + whose, async () => {
            const init = synced(SENT);
            if (meta.orphaned) init[syncBaseKey(TALK)] = seeded(meta)[syncBaseKey(TALK)];
            const made = makeEngine(over, init, FACT);
            atTheNext('getFileCommits', made.gh, () => type(made));
            await made.engine.attach();
            assert.deepStrictEqual([edits(made.storage), made.engine.isToSend()], [{ 0: text }, true]);
          });
        }
      }
    });

    describe('and that is typed over while the page has not heard of the merge', () => {
      const ROWS = 'Zero.\nOne.', SQUASHED = [{ sha: 'mergesha12', parent: 'built', message: 'What the PR says' }];
      const corrected = (edits, rows = ROWS) => rows.split('\n').map((text, i) => (i in edits ? edits[i] : text)).join('\n');

      // `sent` went out last, `merged` is what the PR put on main.
      function open(sent, merged, ...before) {
        const { fileCommits, ...over } = mergedAfter(merged, ['fix', 'Repair', merged], ['own', OWN, corrected(sent), sent], ...before);
        Object.assign(over, { mergeBase: 'mergesha12', listed: { head12: fileCommits, main: SQUASHED }, fileCommits: SQUASHED });
        const page = makeEngine(over, synced(sent), { ...FACT, buildFiles: () => [{ path: FILE, sha: page.sha,
          content: corrected(edits(page.storage), page.rows), asRead: corrected(page.engine.typedOver(), page.rows) }] });
        const { putFile } = page.gh;
        page.commits = over.commits;
        page.gh.putFile = (api, token, opts) => { if (opts.path === FILE) page.sent = opts.content; return putFile(api, token, opts); };
        // So does the PR that has been opened since.
        page.merge = (corrections, onMain, beside = corrections) => {
          page.gh._deleteBranch();
          over.prs = [{ ...PRS[0], number: 77, headSha: 'head77', mergeCommitSha: over.mergeBase = 'mergesha77' }];
          over.listed.head77 = [{ sha: 'own77', message: OWN, parent: 'mergesha12' }, ...SQUASHED];
          over.commits.own77 = { [FILE]: { content: page.sent, sha: base(page.storage).onBranch.sha }, [STATE]: stateOf(beside) };
          over.versions = { head77: [{ content: stateOf(corrections), sha: base(page.storage).madeFrom }] };
          over.commits.mergesha77 = { [FILE]: onMain };
          over.listed.main = over.fileCommits = [{ sha: 'mergesha77', message: 'What the PR says', parent: 'mergesha12' }, ...SQUASHED];
        };
        // `sent` is another device's, and this one has not been looked at since it had `had`.
        page.behind = (had, last = sent) => {
          Object.entries(synced(had)).forEach(([key, value]) => page.storage.setItem(key, value));
          over.versions.head12.unshift(remoteDoc(last, 9));
          return page;
        };
        page.type = async (i, text) => {
          localEdit(page.storage, i, text);
          page.engine.notifyEdit();
          await page.engine.flush();
          return page.sent;
        };
        return page;
      }

      for (const [what, sent, merged, typed, all] of [
        ['a sentence that was added', 'One. Added.', 'One. Added.', 'One. Added at last.', 'One. Added at last.'],
        ['one that somebody has put another behind', 'One. Added.', 'One. Added. Repair.', 'One. Added at last.', 'One. Added at last. Repair.'],
        ['the same, by one more', 'One. Added.', 'One. Added. Repair.', 'One. Added. More.', 'One. Added. More. Repair.'],
        ['the same, where the sentence before is corrected too', 'First. Added.', 'First. Added. Repair.', 'First. Added. More.', 'First. Added. More. Repair.'],
        ['one that is taken away', 'One. Added.', 'One. Added. Repair.', 'One!', 'One! Repair.'],
        ['one that was not let in', 'One. Added.', 'One. Repair.', 'One. Added. More.', 'One. Repair. More.'],
      ]) {
        it('goes into what has merged as a change of it: ' + what, async () => {
          assert.strictEqual(await open({ 1: sent }, 'Zero.\n' + merged).type(1, typed), 'Zero.\n' + all);
        });
      }

      for (const [what, had, sent, typed, all] of [
        ['over a wording that another device has changed since', { 1: 'One. Added.' }, { 1: 'One! Added.' }, 'One. Added. More.', 'One! Added. More.'],
        ['over one that another device has taken back', { 1: 'One. Added.' }, {}, 'One. Added. More.', 'One. More.'],
        ['in a text that only another device had corrected', { 0: 'Zero!' }, { 0: 'Zero!', 1: 'One. Added.' }, 'One!', 'One! Added.'],
      ]) {
        for (const isLookedAt of [false, true]) {
          it('and by what this page shows: ' + what + (isLookedAt ? ', the page looked at before' : ''), async () => {
            const page = open(sent, corrected(sent)).behind(had);
            if (isLookedAt) await page.engine.pull(true);
            assert.strictEqual((await page.type(1, typed)).split('\n')[1], all);
          });
        }
      }

      it('and by the row it has read where the wording that this page shows went out in no file', async () => {
        const both = { 0: 'Zero!', 1: 'One. Added.' }, page = open({ 0: 'Zero!' }, 'Zero!\nOne.').behind(both, both);
        assert.strictEqual(await page.type(1, 'One! Added.'), 'Zero!\nOne! Added.');
      });

      it('and by the last wording that went out', async () => {
        const page = open({ 1: 'One. Added. Sent.' }, 'Zero!\nOne. Added. Sent.',
          ['fix1', 'Repair', 'Zero!\nOne. Added.'], ['own1', OWN, corrected({ 1: 'One. Added.' }), { 1: 'One. Added.' }]);
        assert.strictEqual(await page.type(1, 'One. Added. Sent at last.'), 'Zero!\nOne. Added. Sent at last.');
      });

      it('and by the last wording that went out, where the state file beside it is of before it was typed', async () => {
        const page = open({ 1: 'One. Added.' }, 'Zero.\nOne. Added. Repair.');
        page.commits.own[STATE] = stateOf({ 1: '' });
        assert.strictEqual(await page.type(1, 'One. Added. More.'), 'Zero.\nOne. Added. More. Repair.');
      });

      it('and by the last one that has merged', async () => {
        const page = open({ 1: 'One. Added.' }, 'Zero.\nOne. Added.');
        await page.type(1, 'One. Added. Second.');
        page.merge({ 1: 'One. Added. Second.' }, 'Zero.\nOne. Added. Second. Repair.');
        assert.strictEqual(await page.type(1, 'One. Added. Second. Third.'), 'Zero.\nOne. Added. Second. Third. Repair.');
      });

      for (const [name, ...beside] of [[''], [', and was typed as the state file went out', { 1: 'One. Added. Mo' }]]) {
        it('and has merged in its turn, whatever somebody had put behind the first' + name, async () => {
          const page = open({ 1: 'One. Added.' }, 'Zero.\nOne. Added. Repair.');
          const all = await page.type(1, 'One. Added. More.');
          page.merge({ 1: 'One. Added. More.' }, all, ...beside);
          assert.strictEqual(await page.type(0, 'Zero!'), all.replace('Zero.', 'Zero!'));
          assert.deepStrictEqual(edits(page.storage), { 0: 'Zero!' });
        });
      }

      it('and goes on doing so after the merge of a PR that it has not reached', async () => {
        const page = open({ 1: 'One. Added.' }, 'Zero.\nOne. Added. Repair.');
        await page.type(1, 'One. Added at last.');
        page.merge({}, 'Zero.\nOne. Added. Repair.');
        assert.strictEqual(await page.type(0, 'Zero!'), 'Zero!\nOne. Added at last. Repair.');
      });

      it('and nothing is kept for one where nothing has merged', () => {
        const { engine, storage } = makeEngine({}, null, FACT);
        localEdit(storage, 1, 'One. Added.');
        engine.notifyEdit();
        assert.strictEqual(storage.getItem(syncBaseKey(TALK)), null);
      });

      it('and so do the next ones, also in another tab', async () => {
        const page = open({ 1: 'One. Added.' }, 'Zero.\nOne. Added. Repair.');
        await page.type(1, 'One. Added at last.');
        assert.strictEqual(await page.type(1, 'One. Added at last. More.'), 'Zero.\nOne. Added at last. More. Repair.');
        assert.deepStrictEqual(makeEngine({}, null, { ...FACT, storage: page.storage }).engine.typedOver(), { 1: 'One. Added.' });
      });

      for (const [when, learn] of [
        ['as another was sent', (page) => page.type(0, 'Zero!')],
        ['as the page was looked at', (page) => page.engine.pull(true)],
      ]) {
        for (const repair of ['', ' Repair.']) {
          it('also where it was let go of ' + when + ', and is still to be read on the page' + (repair && ': repaired'), async () => {
            const page = open({ 1: 'One. Added.' }, 'Zero.\nOne. Added.' + repair);
            await learn(page);
            assert.ok(!(1 in (JSON.parse(page.storage.getItem(RKEY)) || { edits: {} }).edits));
            assert.strictEqual((await page.type(1, 'One. Added at last.')).split('\n')[1], 'One. Added at last.' + repair);
            assert.strictEqual((await page.type(1, 'One. Added at last. More.')).split('\n')[1], 'One. Added at last. More.' + repair);
          });

          it('but not where the page has been drawn anew since it was let go of ' + when + (repair && ': repaired'), async () => {
            const page = open({ 1: 'One. Added.' }, 'Zero.\nOne. Added.' + repair);
            await learn(page);
            page.engine.notifyRedraw();
            assert.strictEqual((await page.type(1, 'One. New.')).split('\n')[1], 'One. New. Added.' + repair);
          });
        }
      }

      it('and does so too once the page is opened anew', async () => {
        const page = open({ 1: 'One. Added.' }, 'Zero.\nOne. Added. Repair.');
        await page.type(1, 'One. Added at last.');
        Object.assign(page, { rows: 'Zero.\nOne. Added. Repair.', sha: 'blob_mergesha12' });
        assert.strictEqual(await page.type(0, 'Zero!'), 'Zero!\nOne. Added at last. Repair.');
      });

      for (const [who, takeBack] of [
        ['here', (page) => { page.storage.removeItem(RKEY); page.engine.notifyEdit(); }],
        ['on another device', (page) => { page.gh._stateFile = remoteDoc({}, 9, 'sha_of_another'); return page.engine.pull(true); }],
      ]) {
        it('and one taken back ' + who + ' begins anew from what the page shows', async () => {
          const page = open({ 1: 'One. Added.' }, 'Zero.\nOne. Added. Repair.');
          await page.type(1, 'One. Added at last.');
          await takeBack(page);
          assert.deepStrictEqual([page.storage.getItem(RKEY), 'typedOver' in base(page.storage)], [null, false]);
          assert.strictEqual(await page.type(1, 'One. New.'), 'Zero.\nOne. New. Added. Repair.');
        });
      }
    });

    it('is not taken back into a new PR by the next one', async () => {
      const over = mergedAfter(REPAIRED, ['fix', 'Repair', REPAIRED], ['own', OWN, ALL_LANDED, ENTRY.edits]);
      const { engine, gh, storage } = makeEngine(over, seeded(cachedPr), FACT);
      localEdit(storage, 4, 'four');
      engine.notifyEdit();
      await engine.flush();
      assert.deepStrictEqual(edits(storage), { 4: 'four' });
      assert.deepStrictEqual(gh.puts.at(-1).entries[RKEY].edits, { 4: 'four' });
    });

    it('stays, and nothing is forgotten, while the page\'s own file cannot be read', async () => {
      let own = Object.assign(new Error('boom'), { status: 502 });
      const over = mergedAfter(REPAIRED, ['fix', 'Repair', REPAIRED], ['own', OWN, () => own, ENTRY.edits]);
      const { engine, storage } = makeEngine(over, seeded(cachedPr), FACT);
      await engine.attach();
      assert.deepStrictEqual([edits(storage), base(storage).prNumber, engine.getInfo().status], [ENTRY.edits, 12, 'pending']);
      own = ALL_LANDED;
      await engine.pull(true);
      assert.strictEqual(storage.getItem(RKEY), null);
    });

    describe('held back at an earlier visit', () => {
      const HELD = { doc: {}, sha: null, orphaned: true };

      it('is let go where the page had sent it', async () => {
        const over = mergedAfter(REPAIRED, ['fix', 'Repair', REPAIRED], ['own', OWN, ALL_LANDED, ENTRY.edits]);
        const { engine, gh, storage } = makeEngine(over, seeded(HELD), FACT);
        await engine.attach();
        assert.strictEqual(storage.getItem(RKEY), null);
        assert.deepStrictEqual([engine.getInfo().status, base(storage).orphaned, writes(gh)], ['idle', undefined, []]);
      });

      it('stays where the page had not, and is asked about once', async () => {
        const over = mergedAfter(REPAIRED, ['own', OWN, 'zero\none\n2\n3', { 1: 'one' }]);
        const { engine, gh, storage } = makeEngine(over, seeded(HELD), FACT);
        await engine.attach();
        await engine.pull(true);
        assert.deepStrictEqual(edits(storage), { 2: 'two', 3: 'three' });
        assert.deepStrictEqual([engine.getInfo().status, base(storage).orphaned], ['pending', true]);
        assert.strictEqual(asked(gh).length, 1);
        const next = makeEngine(over, Object.fromEntries([RKEY, syncBaseKey(TALK)].map((key) => [key, storage.getItem(key)])), FACT);
        await next.engine.attach();
        assert.deepStrictEqual([edits(next.storage), next.engine.getInfo().status, asked(next.gh)], [{ 2: 'two', 3: 'three' }, 'pending', []]);
      });

      it('stays where the last PR of the branch was closed, whatever became of one before', async () => {
        const over = Object.assign(mergedAfter(REPAIRED, ['own', OWN, ALL_LANDED, ENTRY.edits]), {
          prs: [{ number: 15, state: 'closed', merged: false, mergeCommitSha: null, headSha: 'head15' }].concat(PRS) });
        const { engine, gh, storage } = makeEngine(over, seeded(HELD), FACT);
        await engine.attach();
        assert.deepStrictEqual([edits(storage), engine.getInfo().status, asked(gh)], [ENTRY.edits, 'pending', []]);
      });

      it('is asked about once a visit while no PR of the branch has merged', async () => {
        let prs = [{ ...PRS[0], state: 'open', merged: false, mergeCommitSha: null }];
        const over = Object.assign(mergedAfter(REPAIRED, ['own', OWN, ALL_LANDED, ENTRY.edits]), { prs: () => prs });
        const first = makeEngine(over, seeded(HELD), FACT);
        await first.engine.attach();
        await first.engine.pull(true);
        assert.deepStrictEqual([edits(first.storage), first.engine.getInfo().status], [ENTRY.edits, 'pending']);
        assert.strictEqual(first.gh.calls.filter((c) => c[0] === 'listPrsByHead').length, 1);
        prs = PRS;
        const next = makeEngine(over, Object.fromEntries([RKEY, syncBaseKey(TALK)].map((key) => [key, first.storage.getItem(key)])), FACT);
        await next.engine.attach();
        assert.strictEqual(next.storage.getItem(RKEY), null);
      });

      it('stays, and is asked about again, while GitHub does not answer', async () => {
        let prs = new Error('fetch failed');
        const over = Object.assign(mergedAfter(REPAIRED, ['own', OWN, ALL_LANDED, ENTRY.edits]), { prs: () => prs });
        const { engine, storage } = makeEngine(over, seeded(HELD), FACT);
        await engine.attach();
        assert.deepStrictEqual([edits(storage), engine.getInfo().status], [ENTRY.edits, 'pending']);
        prs = PRS;
        await engine.pull(true);
        assert.strictEqual(storage.getItem(RKEY), null);
      });

      it('does not take one typed meanwhile along', async () => {
        const over = mergedAfter(REPAIRED, ['own', OWN, ALL_LANDED, ENTRY.edits]);
        const made = makeEngine(over, seeded(HELD), FACT);
        atTheNext('getFileCommits', made.gh, () => { localEdit(made.storage, 2, 'two, typed now'); made.engine.notifyEdit(); });
        await made.engine.attach();
        assert.deepStrictEqual([edits(made.storage), made.engine.getInfo().status, made.engine.isToSend()], [{ 2: 'two, typed now' }, 'pending', true]);
      });
    });
  });

  it('closed PR: a push that finds the branch gone still carries every edit', async () => {
    const init = seeded(cachedPr);
    init[RKEY] = JSON.stringify({ marks: {}, edits: Object.assign({ 4: 'four' }, ENTRY.edits) });
    const { engine, gh, timers } = makeEngine(mergedWith(ALL_LANDED, CLOSED), init, FACT);
    await engine.attach();
    timers.fire(15000);
    await settle();
    assert.deepStrictEqual(gh.puts.at(-1).entries[RKEY].edits, Object.assign({ 4: 'four' }, ENTRY.edits));
    assert.deepStrictEqual(mergeReads(gh), [], 'nothing merged, nothing to read');
  });

  it('a push that finds the branch gone and cannot learn why pushes nothing', async () => {
    const init = seeded(cachedPr);
    init[RKEY] = JSON.stringify({ marks: {}, edits: Object.assign({ 4: 'four' }, ENTRY.edits) });
    const boom = Object.assign(new Error('boom'), { status: 500 });
    const { engine, gh, storage, timers } = makeEngine({ branchGone: true, prs: boom }, init, FACT);
    await engine.attach();
    timers.fire(15000);
    await settle();
    assert.deepStrictEqual(writes(gh), [], 'landed edits must not be proposed again on a guess');
    assert.strictEqual(engine.getInfo().status, 'error');
    assert.strictEqual(base(storage).sha, 'sha_gone');
    assert.deepStrictEqual(edits(storage), Object.assign({ 4: 'four' }, ENTRY.edits));
  });

  it('a push that finds its PR merged and cannot read the merged file pushes nothing', async () => {
    const init = seeded(cachedPr);
    init[RKEY] = JSON.stringify({ marks: {}, edits: Object.assign({ 4: 'four' }, ENTRY.edits) });
    const boom = Object.assign(new Error('boom'), { status: 502 });
    const { engine, gh, storage, timers } = makeEngine(mergedWith(boom), init, FACT);
    await engine.attach();
    timers.fire(15000);
    await settle();
    assert.deepStrictEqual(writes(gh), [], 'landed edits must not be proposed again on a guess');
    assert.strictEqual(engine.getInfo().status, 'error');
    assert.strictEqual(base(storage).prNumber, 12);
    assert.deepStrictEqual(edits(storage), Object.assign({ 4: 'four' }, ENTRY.edits));
  });

  // A finalize removes the state file and forgets its sha, so that device holds
  // a base with a PR number and no sha — and it is the device most likely to
  // see its PR merged.
  const finalized = Object.assign({ sha: null }, cachedPr);

  it('finalized here, then merged: the landed edits are cleared and the chip stops saying "ready"', async () => {
    const { engine, gh, storage } = makeEngine(mergedWith(ALL_LANDED), seeded(finalized), FACT);
    await engine.attach();
    assert.strictEqual(storage.getItem(RKEY), null);
    assert.strictEqual(engine.getInfo().status, 'idle');
    assert.strictEqual(engine.getInfo().prNumber, null);
    assert.deepStrictEqual(writes(gh), []);
  });

  it('finalized here and still open: the PR stays "ready" and nothing is touched', async () => {
    const { engine, gh, storage } = makeEngine({ prs: MERGED, commits: { mergesha12: { [FILE]: ALL_LANDED } } },
      seeded(finalized), FACT);
    await engine.attach();
    assert.strictEqual(engine.getInfo().status, 'ready');
    assert.deepStrictEqual(edits(storage), ENTRY.edits);
    assert.strictEqual(base(storage).prNumber, 12);
    assert.strictEqual(gh.calls.filter((c) => c[0] === 'listPrsByHead').length, 0, 'asked only once the branch is gone');
  });

  it('finalized here, then merged: an edit made before any pull opens a new PR with that edit alone', async () => {
    const { engine, gh, storage } = makeEngine(mergedWith(ALL_LANDED), seeded(finalized), FACT);
    localEdit(storage, 4, 'four');
    engine.notifyEdit();
    await engine.flush();
    assert.strictEqual(gh.calls.filter((c) => c[0] === 'convertPullToDraft').length, 0, 'a merged PR cannot go back to draft');
    assert.deepStrictEqual(writes(gh), ['createRef', 'putFile', 'createPull']);
    assert.deepStrictEqual(gh.puts.at(-1).entries[RKEY].edits, { 4: 'four' });
    assert.deepStrictEqual(edits(storage), { 4: 'four' });
    assert.strictEqual(engine.getInfo().status, 'synced');
  });

  it('no local edits left (the SPA retired them) and the branch gone: the dead PR is forgotten', async () => {
    const init = seeded(finalized);
    delete init[RKEY];
    const { engine, storage } = makeEngine(mergedWith(ALL_LANDED), init, FACT);
    await engine.attach();
    assert.strictEqual(engine.getInfo().status, 'idle');
    assert.strictEqual(engine.getInfo().prNumber, null);
    assert.deepStrictEqual(base(storage).doc, {});
  });

  it('merged PR: marks are not edits — nothing merged them anywhere, they stay', async () => {
    const withMark = { marks: { 5: 'check this' }, edits: ENTRY.edits };
    const init = seeded(Object.assign({ doc: { [RKEY]: withMark } }, cachedPr));
    init[RKEY] = JSON.stringify(withMark);
    const { engine, storage } = makeEngine(mergedWith(ALL_LANDED), init, FACT);
    await engine.attach();
    assert.deepStrictEqual(JSON.parse(storage.getItem(RKEY)), { marks: { 5: 'check this' }, edits: {} });
    assert.strictEqual(engine.getInfo().status, 'pending');
  });

  it('closed without a merge: the edits are on no branch and stay, as before', async () => {
    const { engine, gh, storage, timers } = makeEngine(mergedWith(ALL_LANDED, CLOSED), seeded(cachedPr), FACT);
    await engine.attach();
    assert.deepStrictEqual(edits(storage), ENTRY.edits);
    assert.strictEqual(engine.getInfo().status, 'pending');
    assert.strictEqual(base(storage).orphaned, true);
    assert.strictEqual(base(storage).sha, null);
    assert.deepStrictEqual(timers.delays(), []);
    assert.deepStrictEqual(writes(gh), []);
  });

  it('held-back edits that were then all retired leave no "not synced" chip behind', async () => {
    const { engine, storage } = makeEngine({ branchGone: true, prs: CLOSED }, seeded(cachedPr));
    await engine.attach();
    assert.strictEqual(engine.getInfo().status, 'pending');
    storage.removeItem(RKEY);
    await engine.pull(true);
    assert.strictEqual(engine.getInfo().status, 'idle');
    assert.strictEqual(base(storage).orphaned, undefined);
  });

  it('no PR was ever opened from the branch: the edits stay', async () => {
    const { engine, storage } = makeEngine(mergedWith(ALL_LANDED, []), seeded(), FACT);
    await engine.attach();
    assert.deepStrictEqual(edits(storage), ENTRY.edits);
    assert.strictEqual(base(storage).orphaned, true);
  });

  it('the PR this device synced with decides, not a later one from the same branch', async () => {
    // The branch name is deterministic, so it carries every PR generation.
    const laterMerged = [{ number: 15, state: 'closed', merged: true, mergeCommitSha: 'mergesha15' },
      { number: 12, state: 'closed', merged: false, mergeCommitSha: null }];
    const kept = makeEngine(Object.assign(mergedWith(ALL_LANDED, laterMerged),
      { commits: { mergesha15: { [FILE]: ALL_LANDED } } }), seeded(cachedPr), FACT);
    await kept.engine.attach();
    assert.deepStrictEqual(edits(kept.storage), ENTRY.edits, '#12 never merged');
    assert.deepStrictEqual(mergeReads(kept.gh), [], '#15 is not the PR this base names');
  });

  // The cached number can be an earlier generation's: a pull adopts another
  // device's state file — which that device pushed for ITS new PR — and the
  // number stays. Only the newest PR of the branch can be the one the state
  // just held belonged to, so an older number proves nothing about it.
  it('a cached PR that is not the newest of the branch says nothing: its merge is not read', async () => {
    const laterClosed = [{ number: 15, state: 'closed', merged: false, mergeCommitSha: null },
      { number: 12, state: 'closed', merged: true, mergeCommitSha: 'mergesha12' }];
    const { engine, gh, storage } = makeEngine(mergedWith(ALL_LANDED, laterClosed), seeded(cachedPr), FACT);
    await engine.attach();
    assert.deepStrictEqual(edits(storage), ENTRY.edits, 'the edits may be #15\'s, which never merged');
    assert.deepStrictEqual(mergeReads(gh), []);
    assert.strictEqual(base(storage).orphaned, true, 'kept and held, like any branch that is simply gone');
    assert.strictEqual(base(storage).prNumber, null);
    assert.strictEqual(engine.getInfo().status, 'pending');
    assert.deepStrictEqual(writes(gh), []);
  });

  it('a cached PR older than a later MERGED one is not compared with either merge', async () => {
    const bothMerged = [{ number: 15, state: 'closed', merged: true, mergeCommitSha: 'mergesha15' },
      { number: 12, state: 'closed', merged: true, mergeCommitSha: 'mergesha12' }];
    const { engine, gh, storage } = makeEngine(Object.assign(mergedWith(ALL_LANDED, bothMerged),
      { commits: { mergesha12: { [FILE]: ALL_LANDED }, mergesha15: { [FILE]: ALL_LANDED } } }),
    seeded(cachedPr), FACT);
    await engine.attach();
    assert.deepStrictEqual(edits(storage), ENTRY.edits);
    assert.deepStrictEqual(mergeReads(gh), []);
  });

  it('a state file adopted from another device\'s NEW PR is not judged by the old PR\'s merge', async () => {
    // This device synced with #12, which merged. Another device re-created the
    // branch as #15 and pushed; the pull below adopts that state — the number
    // stays 12. #15 is then closed without a merge and its branch deleted.
    let live = remoteDoc({ 1: 'one', 2: 'two', 3: 'three' }, 9, 'sha_of_15');
    let gone = false;
    const prs = [{ number: 15, state: 'closed', merged: false, mergeCommitSha: null },
      { number: 12, state: 'closed', merged: true, mergeCommitSha: 'mergesha12' }];
    const { engine, gh, storage } = makeEngine(
      { remote: () => live, prs: prs, commits: { mergesha12: { [FILE]: ALL_LANDED } } }, seeded(cachedPr), FACT);
    const probe = gh.getBranchHeadSha;
    gh.getBranchHeadSha = async (api, token, branch) => {
      if (gone && branch !== 'main') throw Object.assign(new Error('Not Found'), { status: 404 });
      return probe(api, token, branch);
    };
    await engine.attach();
    assert.strictEqual(base(storage).sha, 'sha_of_15', 'the other device\'s state was adopted');
    live = null; gone = true;
    await engine.pull(true);
    assert.deepStrictEqual(edits(storage), ENTRY.edits, 'nothing #15 proposed ever merged');
    assert.deepStrictEqual(mergeReads(gh), []);
  });

  // GitHub closes a PR when its head branch is deleted. "Our PR is open" next
  // to "its branch is gone" is two reads of different moments, and so is a
  // list that does not know our PR yet. Neither is "closed".
  const OPEN = [{ number: 12, state: 'open', merged: false, mergeCommitSha: null }];
  const unsettled = [
    ['listed as still open', OPEN],
    ['missing from an empty list', []],
    ['missing from a list that ends before it', [{ number: 9, state: 'closed', merged: true, mergeCommitSha: 'mergesha9' }]],
  ];
  unsettled.forEach(([what, firstAnswer]) => {
    it('branch gone, our PR ' + what + ': nothing is dropped or forgotten, the next pull asks again', async () => {
      let answer = firstAnswer;
      const { engine, gh, storage, timers } = makeEngine(mergedWith(ALL_LANDED, () => answer), seeded(cachedPr), FACT);
      await engine.attach();
      assert.deepStrictEqual(edits(storage), ENTRY.edits);
      assert.strictEqual(base(storage).sha, 'sha_gone', 'the base stands');
      assert.strictEqual(base(storage).prNumber, 12, 'the PR number is what finds the merge — keep it');
      assert.strictEqual(base(storage).orphaned, undefined);
      assert.strictEqual(engine.getInfo().status, 'pending', 'edits on screen never sit under a hidden chip');
      assert.deepStrictEqual(timers.delays(), []);
      assert.deepStrictEqual(writes(gh), []);
      assert.deepStrictEqual(mergeReads(gh), []);
      answer = MERGED;
      await engine.pull(true);
      assert.strictEqual(storage.getItem(RKEY), null, 'once GitHub agrees with itself, the landed edits go');
      assert.strictEqual(engine.getInfo().status, 'idle');
    });

    it('a push that finds the branch gone and our PR ' + what + ' pushes nothing', async () => {
      const init = seeded(cachedPr);
      init[RKEY] = JSON.stringify({ marks: {}, edits: Object.assign({ 4: 'four' }, ENTRY.edits) });
      const { engine, gh, storage, timers } = makeEngine(mergedWith(ALL_LANDED, firstAnswer), init, FACT);
      await engine.attach();
      timers.fire(15000);
      await settle();
      assert.deepStrictEqual(writes(gh), [], 'a landed edit must not be proposed again on a guess');
      assert.strictEqual(engine.getInfo().status, 'error');
      assert.strictEqual(base(storage).prNumber, 12);
      assert.strictEqual(base(storage).sha, 'sha_gone');
      assert.deepStrictEqual(edits(storage), Object.assign({ 4: 'four' }, ENTRY.edits));
    });
  });

  it('with no PR number cached, a merged PR of the branch is not taken for this one', async () => {
    const prs = [{ number: 15, state: 'closed', merged: true, mergeCommitSha: 'mergesha12' }];
    const { engine, gh, storage } = makeEngine(mergedWith(ALL_LANDED, prs), seeded(), FACT);
    await engine.attach();
    assert.deepStrictEqual(edits(storage), ENTRY.edits);
    assert.strictEqual(base(storage).orphaned, true, 'kept and held, like any branch that is simply gone');
    assert.strictEqual(engine.getInfo().status, 'pending');
    assert.deepStrictEqual(writes(gh), []);
    assert.deepStrictEqual(mergeReads(gh), []);
  });

  it('a failed PR lookup drops nothing and forgets nothing: the next pull asks again', async () => {
    let answer = Object.assign(new Error('boom'), { status: 500 });
    const { engine, gh, storage, timers } = makeEngine(mergedWith(ALL_LANDED, () => answer), seeded(cachedPr), FACT);
    await engine.attach();
    assert.deepStrictEqual(edits(storage), ENTRY.edits);
    assert.strictEqual(base(storage).sha, 'sha_gone');
    assert.strictEqual(base(storage).prNumber, 12, 'the PR number is what finds the merge — keep it');
    assert.strictEqual(engine.getInfo().status, 'pending', 'edits on screen never sit under a hidden chip');
    assert.deepStrictEqual(timers.delays(), []);
    assert.deepStrictEqual(writes(gh), []);
    answer = MERGED;
    await engine.pull(true);
    assert.strictEqual(storage.getItem(RKEY), null);
    assert.strictEqual(engine.getInfo().status, 'idle');
  });

  it('a 401 from the PR lookup is a revoked token, reported as one', async () => {
    const denied = Object.assign(new Error('Bad credentials'), { status: 401 });
    const { engine, storage } = makeEngine({ branchGone: true, prs: denied }, seeded(cachedPr), FACT);
    await engine.attach();
    assert.strictEqual(engine.getInfo().status, 'error');
    assert.strictEqual(engine.getInfo().error.kind, 'auth');
    assert.deepStrictEqual(edits(storage), ENTRY.edits);
  });

  it('a merged file that arrives after a push re-created the branch touches nothing', async () => {
    const { engine, gh, storage } = makeEngine(mergedWith(ALL_LANDED), seeded(cachedPr), FACT);
    let release;
    const held = new Promise((r) => { release = r; });
    const realRead = gh.getFileContent;
    gh.getFileContent = async (api, token, path, ref) => {
      if (path === FILE) await held;
      return realRead(api, token, path, ref);
    };
    const pulling = engine.pull(true);
    await settle();
    gh.getFileContent = realRead;                // the push asks for itself, and is answered
    localEdit(storage, 4, 'four');
    engine.notifyEdit();
    await engine.flush();
    const pushed = base(storage);
    assert.deepStrictEqual(pushed.doc[RKEY].edits, { 4: 'four' });
    release();
    await pulling;
    assert.deepStrictEqual(edits(storage), { 4: 'four' });
    assert.deepStrictEqual(base(storage), pushed, 'the base of the push stands');
    assert.strictEqual(engine.getInfo().status, 'synced');
  });
});

describe('dropEditsInFile (what a merged PR leaves of the local edits)', () => {
  const { dropEditsInFile } = require('../site/js/edit_sync');
  const CANON = 'srt_edits_' + TALK + '_video1_uk';
  const LEGACY = 'review_srt_' + TALK + '_video1_en_uk';

  it('drops an edit only where the merged file reads the same at that index', () => {
    const local = { [CANON]: { 0: 'a', 1: 'b2', 2: 'c' } };
    assert.deepStrictEqual(dropEditsInFile(local, CANON, ['a', 'b', 'c']), { [CANON]: { 1: 'b2' } });
  });

  it('the same text at another index is not this edit', () => {
    const local = { [CANON]: { 0: 'b', 1: 'a' } };
    assert.deepStrictEqual(dropEditsInFile(local, CANON, ['a', 'b']), local);
  });

  it('an index the merged file does not have is kept', () => {
    const local = { [CANON]: { 7: 'a' } };
    assert.deepStrictEqual(dropEditsInFile(local, CANON, ['a']), local);
  });

  it('a name every array answers to is not an index', () => {
    const local = { [CANON]: { length: 1, constructor: 'x' } };
    assert.deepStrictEqual(dropEditsInFile(local, CANON, ['a']), local);
  });

  it('transcript edits are compared paragraph by paragraph; marks are no file content and stay', () => {
    const local = { [RKEY]: { marks: { 1: 'm' }, edits: { 1: 'p1', 2: 'p2, reworded' } } };
    assert.deepStrictEqual(dropEditsInFile(local, RKEY, ['p0', 'p1', 'p2']),
      { [RKEY]: { marks: { 1: 'm' }, edits: { 2: 'p2, reworded' } } });
  });

  it('an entry left with nothing is gone', () => {
    assert.deepStrictEqual(dropEditsInFile({ [RKEY]: { marks: {}, edits: { 1: 'p1' } } }, RKEY, ['p0', 'p1']), {});
  });

  it('only the named entry is keyed by the file\'s index: row-keyed leftovers are never compared', () => {
    const local = { [CANON]: { 0: 'a' }, [LEGACY]: { marks: {}, edits: { 0: 'a' } } };
    assert.deepStrictEqual(dropEditsInFile(local, CANON, ['a']), { [LEGACY]: { marks: {}, edits: { 0: 'a' } } });
  });

  it('with no file text to compare with, nothing has landed', () => {
    const local = { [CANON]: { 0: 'a' } };
    assert.deepStrictEqual(dropEditsInFile(local, CANON, null), local);
    assert.deepStrictEqual(dropEditsInFile(local, CANON, []), local);
    assert.deepStrictEqual(dropEditsInFile(local, null, ['a']), local);
  });

  it('does not touch what it was given', () => {
    const local = { [CANON]: { 0: 'a', 1: 'x' } };
    dropEditsInFile(local, CANON, ['a']);
    assert.deepStrictEqual(local, { [CANON]: { 0: 'a', 1: 'x' } });
  });
});

describe('dropEditsInFile compares an edit as the push writes it', () => {
  const { dropEditsInFile } = require('../site/js/edit_sync');
  const { sanitizeInvisible: clean } = require('../site/js/text_sanitize');
  const CANON = 'srt_edits_' + TALK + '_video1_uk';

  it('an edit holding NBSP or zero-width characters has landed once the file reads its cleaned text', () => {
    const local = { [CANON]: { 0: 'one\u00a0two', 1: 'three\u200b', 2: 'fo\u00adur', 3: 'five' } };
    assert.deepStrictEqual(dropEditsInFile(local, CANON, ['one two', 'three', 'four', 'FIVE'], clean),
      { [CANON]: { 3: 'five' } });
  });

  it('the file is read the same way: characters the push would strip from it are no difference', () => {
    const local = { [CANON]: { 0: 'one two' } };
    assert.deepStrictEqual(dropEditsInFile(local, CANON, ['one\u00a0two'], clean), {});
  });

  it('what the sanitizer leaves alone is still a difference', () => {
    const local = { [CANON]: { 0: 'one  two', 1: 'three ' } };
    assert.deepStrictEqual(dropEditsInFile(local, CANON, ['one two', 'three'], clean), local);
  });

  it('with no sanitizer the comparison is the bare one', () => {
    const local = { [CANON]: { 0: 'one\u00a0two', 1: 'b' } };
    assert.deepStrictEqual(dropEditsInFile(local, CANON, ['one two', 'b']), { [CANON]: { 0: 'one\u00a0two' } });
  });

  it('a placeholder is told by its own stored text, not by the cleaned one', () => {
    const PH = 'srt_placeholders_' + TALK + '_video1_uk';
    const local = { [CANON]: { 0: 'one\u00a0two' }, [PH]: { 0: 'one\u00a0two' } };
    assert.deepStrictEqual(dropEditsInFile(local, CANON, ['one two'], clean), local);
  });
});

// The whole way round, with the SPA's own builder and parser: what is stored
// -> the file the push builds -> the bytes it sends -> the same file read back
// at the merge commit -> the stored edit is recognised in it.
describe('engine: an edit with invisible characters is recognised in the file its own push wrote', () => {
  const { parseSRT } = require('../site/js/preview_srt_parser');
  const { applyEditsToSrt } = require('../site/js/preview_state');
  const { srtEditsKey, loadSrtEdits } = require('../site/js/edit_store');
  const { sanitizeInvisible: clean } = require('../site/js/text_sanitize');
  const CANON = srtEditsKey(TALK, 'video1', 'uk');
  const tgt = srtSyncTarget(TALK, 'video1', 'uk');
  const BLOCKS = parseSRT('1\n00:00:01,000 --> 00:00:02,000\nнуль\n\n2\n00:00:03,000 --> 00:00:04,000\nодин\n\n'
    + '3\n00:00:05,000 --> 00:00:06,000\nдва\n\n4\n00:00:07,000 --> 00:00:08,000\nтри\n\n');
  // index.html syncFileTexts('srt')
  const srtTexts = (content) => parseSRT(content).map((b) => b.text);
  const STORED = {
    0: 'нуль\u00a0і\u202fще',
    1: '\u200bодин\ufeff, змі\u00adнено',
    3: 'три, без невидимого',
  };

  function wired(over, storageInit) {
    const h = makeEngine(over, storageInit, {
      target: tgt.slug, entryFilter: tgt.filter, filePath: tgt.filePath, editsKey: tgt.editsKey,
      parseFile: srtTexts, sanitize: clean,
      buildFiles: () => [{ path: tgt.filePath,
        content: applyEditsToSrt(BLOCKS, loadSrtEdits(TALK, 'video1', 'uk', h.storage)) }],
    });
    return h;
  }
  const dump = (storage) => {
    const out = {};
    for (let i = 0; i < storage.length; i++) out[storage.key(i)] = storage.getItem(storage.key(i));
    return out;
  };

  it('stored edit -> built file -> sanitized push -> parsed merge commit: every edit has landed', async () => {
    const first = wired(undefined, { [CANON]: JSON.stringify(STORED) });
    let pushedFile = null;
    const put = first.gh.putFile;
    first.gh.putFile = async (api, token, opts) => {
      if (opts.path === tgt.filePath) pushedFile = opts.content;
      return put(api, token, opts);
    };
    first.engine.notifyEdit();
    await first.engine.flush();
    assert.ok(pushedFile, 'the SRT was pushed');
    assert.ok(!/[\u00a0\u202f\u200b\ufeff\u00ad]/.test(pushedFile), 'the push sends no invisible characters');
    assert.deepStrictEqual(JSON.parse(first.storage.getItem(CANON)), STORED, 'the store still holds them');

    // The PR merges exactly what was pushed; the branch is deleted.
    const later = wired({ branchGone: true,
      prs: [{ number: 77, state: 'closed', merged: true, mergeCommitSha: 'merge77' }],
      commits: { merge77: { [tgt.filePath]: pushedFile } } }, dump(first.storage));
    await later.engine.attach();
    assert.strictEqual(later.storage.getItem(CANON), null, 'every edit is in the merged file');
    assert.strictEqual(later.engine.getInfo().status, 'idle');
  });
});

// A base can say "submitted" (prDraft === false) for a PR that
// has since been merged or closed: GitHub then refuses the conversion back to
// draft, before anything is pushed. That answer is the same news a push to a
// deleted branch brings, and takes the same road.
describe('engine: the re-draft finds its PR closed', () => {
  const ENTRY = { marks: {}, edits: { 1: 'one', 2: 'two', 3: 'three' } };
  const WITH_NEW = { marks: {}, edits: { 1: 'one', 2: 'two', 3: 'three', 4: 'four' } };
  const FILE = 'talks/' + TALK + '/transcript_uk.txt';
  const FACT = { filePath: FILE, editsKey: RKEY, parseFile: (content) => content.split('\n') };
  const REFUSED = 'Pull request is closed';
  const MERGED = [{ number: 12, state: 'closed', merged: true, mergeCommitSha: 'mergesha12' }];
  const CLOSED = [{ number: 12, state: 'closed', merged: false, mergeCommitSha: null }];
  const OPEN = [{ number: 12, state: 'open', merged: false, mergeCommitSha: null }];
  const WRITES = ['createRef', 'putFile', 'createPull'];
  const writes = (gh) => gh.calls.filter((c) => WRITES.includes(c[0])).map((c) => c[0]);
  const base = (storage) => JSON.parse(storage.getItem(syncBaseKey(TALK)));
  const edits = (storage) => JSON.parse(storage.getItem(RKEY)).edits;
  // Not the version a push replaces.
  const mergeReads = (gh) => gh.calls.filter((c) => c[0] === 'getFileContent' && c[1] === FILE && c[2] !== 'built');
  const converts = (gh) => gh.calls.filter((c) => c[0] === 'convertPullToDraft').length;
  function submitted(metaOver, localEntry) {
    return {
      [RKEY]: JSON.stringify(localEntry || WITH_NEW),
      [syncBaseKey(TALK)]: JSON.stringify(Object.assign({
        doc: { [RKEY]: ENTRY }, sha: 'sha_base', revision: 3,
        prNumber: 12, prUrl: 'https://github.com/x/pull/12', nodeId: 'PR_n12', prDraft: false,
        branch: BRANCH_NAME,
      }, metaOver || {})),
    };
  }
  const merged = (fileAtMerge, more) => Object.assign({ branchGone: true, draftFails: REFUSED, prs: MERGED,
    commits: { mergesha12: { [FILE]: fileAtMerge } } }, more || {});

  for (const [name, hasLooked] of [['', false], [', and once a look has found the state file gone the PR is not even asked', true]]) {
    it('merged: the flush is not left in error — what landed goes, the rest opens a fresh PR' + name, async () => {
      const { engine, gh, storage, timers } = makeEngine(merged('zero\none\ntwo\nthree'), submitted(), FACT);
      if (hasLooked) await engine.attach(); else engine.notifyEdit();
      timers.fire(15000);
      await settle();
      assert.strictEqual(converts(gh), hasLooked ? 0 : 1);
      assert.strictEqual(engine.getInfo().status, 'synced');
      assert.deepStrictEqual(edits(storage), { 4: 'four' });
      assert.deepStrictEqual(writes(gh), ['createRef', 'putFile', 'createPull']);
      assert.deepStrictEqual(gh.puts.at(-1).entries[RKEY].edits, { 4: 'four' });
      assert.strictEqual(engine.getInfo().prNumber, 77);
      assert.deepStrictEqual(mergeReads(gh), [['getFileContent', FILE, 'mergesha12']]);
    });
  }

  it('merged: the pull after a refused flush does not re-arm the same failing flush for ever', async () => {
    const { engine, gh, timers } = makeEngine(merged('zero\none\ntwo\nthree'), submitted(), FACT);
    engine.notifyEdit();
    await engine.flush();
    await engine.pull(true);
    timers.fire(15000);
    await settle();
    assert.strictEqual(engine.getInfo().status, 'synced');
    assert.strictEqual(converts(gh), 1);
  });

  it('merged: every edit the merged file does not hold is kept', async () => {
    const { engine, gh, storage } = makeEngine(merged('zero\none\nTWO, as main has it\nthree'), submitted(), FACT);
    engine.notifyEdit();
    await engine.flush();
    assert.deepStrictEqual(edits(storage), { 2: 'two', 4: 'four' });
    assert.deepStrictEqual(gh.puts.at(-1).entries[RKEY].edits, { 2: 'two', 4: 'four' });
    assert.strictEqual(engine.getInfo().status, 'synced');
  });

  it('merged, and the unpushed edit landed too: nothing is left, and no PR is opened for nothing', async () => {
    const { engine, gh, storage } = makeEngine(merged('zero\none\ntwo\nthree\nfour'), submitted(), FACT);
    engine.notifyEdit();
    await engine.flush();
    assert.strictEqual(storage.getItem(RKEY), null);
    assert.deepStrictEqual(writes(gh), []);
    assert.strictEqual(engine.getInfo().status, 'idle');
    assert.strictEqual(engine.getInfo().prNumber, null);
  });

  it('merged, but the merged file cannot be read: nothing is pushed on a guess, nothing forgotten', async () => {
    const boom = Object.assign(new Error('boom'), { status: 502 });
    const { engine, gh, storage } = makeEngine(merged(boom), submitted(), FACT);
    engine.notifyEdit();
    await engine.flush();
    assert.deepStrictEqual(writes(gh), []);
    assert.strictEqual(engine.getInfo().status, 'error');
    assert.strictEqual(base(storage).prNumber, 12);
    assert.strictEqual(base(storage).sha, 'sha_base');
    assert.deepStrictEqual(edits(storage), WITH_NEW.edits);
  });

  it('closed without a merge, its branch left behind: every edit is kept and goes to a fresh PR', async () => {
    const { engine, gh, storage } = makeEngine(
      { draftFails: REFUSED, prs: CLOSED, remote: remoteDoc(ENTRY.edits, 3, 'sha_base') }, submitted(), FACT);
    engine.notifyEdit();
    await engine.flush();
    assert.strictEqual(engine.getInfo().status, 'synced');
    assert.deepStrictEqual(edits(storage), WITH_NEW.edits);
    assert.deepStrictEqual(gh.puts.at(-1).entries[RKEY].edits, WITH_NEW.edits);
    assert.deepStrictEqual(writes(gh), ['putFile', 'createPull'], 'the branch is there; only the PR is new');
    assert.strictEqual(engine.getInfo().prNumber, 77);
    assert.strictEqual(engine.getInfo().prDraft, true);
    assert.deepStrictEqual(mergeReads(gh), [], 'nothing merged, nothing to read');
  });

  it('closed without a merge, its branch left behind: an edit removed here since is not brought back', async () => {
    // The state file on the branch still holds edit 2. Read against the base
    // it was pushed from, its absence here is a deletion; read against an
    // empty base it would be an edit the remote added.
    const { engine, gh, storage } = makeEngine(
      { draftFails: REFUSED, prs: CLOSED, remote: remoteDoc(ENTRY.edits, 3, 'sha_base') },
      submitted(null, { marks: {}, edits: { 1: 'one', 3: 'three' } }), FACT);
    engine.notifyEdit();
    await engine.flush();
    assert.strictEqual(engine.getInfo().status, 'synced');
    assert.deepStrictEqual(edits(storage), { 1: 'one', 3: 'three' });
    assert.deepStrictEqual(gh.puts.at(-1).entries[RKEY].edits, { 1: 'one', 3: 'three' });
    assert.strictEqual(engine.getInfo().prNumber, 77, 'the closed PR is forgotten, a fresh one opened');
  });

  it('merged, its branch left behind: what landed still goes — a merge is judged by the merged file', async () => {
    const { engine, gh, storage } = makeEngine(
      merged('zero\none\ntwo\nthree', { branchGone: false }), submitted({ sha: null }), FACT);
    engine.notifyEdit();
    await engine.flush();
    assert.strictEqual(engine.getInfo().status, 'synced');
    assert.deepStrictEqual(edits(storage), { 4: 'four' });
    assert.deepStrictEqual(gh.puts.at(-1).entries[RKEY].edits, { 4: 'four' });
    assert.strictEqual(engine.getInfo().prNumber, 77);
  });

  it('closed without a merge and its branch deleted: every edit is kept, the branch is created anew', async () => {
    const { engine, gh, storage } = makeEngine({ branchGone: true, draftFails: REFUSED, prs: CLOSED }, submitted(), FACT);
    engine.notifyEdit();
    await engine.flush();
    assert.strictEqual(engine.getInfo().status, 'synced');
    assert.deepStrictEqual(writes(gh), ['createRef', 'putFile', 'createPull']);
    assert.deepStrictEqual(gh.puts.at(-1).entries[RKEY].edits, WITH_NEW.edits);
    assert.deepStrictEqual(edits(storage), WITH_NEW.edits);
  });

  it('closed without a merge, and whether its branch is left cannot be learned: nothing is reset or pushed', async () => {
    const { engine, gh, storage } = makeEngine(
      { draftFails: REFUSED, prs: CLOSED, branchProbeStatus: 500, remote: remoteDoc(ENTRY.edits, 3, 'sha_base') },
      submitted(), FACT);
    engine.notifyEdit();
    await engine.flush();
    assert.strictEqual(engine.getInfo().status, 'error');
    assert.deepStrictEqual(writes(gh), []);
    assert.strictEqual(base(storage).prNumber, 12);
    assert.strictEqual(base(storage).sha, 'sha_base');
  });

  it('a later PR of the same branch means ours is closed: the live one is adopted, no merge is read', async () => {
    // One head can hold one open PR, so a higher number says ours is not it —
    // even when the list does not reach back to ours.
    const prs = [{ number: 15, state: 'open', merged: false, mergeCommitSha: null }];
    const { engine, gh, storage } = makeEngine({
      draftFails: REFUSED, prs, remote: remoteDoc(ENTRY.edits, 3, 'sha_base'),
      commits: { mergesha12: { [FILE]: 'zero\none\ntwo\nthree' } },
      pullFails: [{ status: 422, message: 'A pull request already exists for sy-tools:' + BRANCH_NAME }],
      existingPr: { number: 15, html_url: 'https://github.com/x/pull/15', node_id: 'PR_n15', draft: true },
    }, submitted(), FACT);
    engine.notifyEdit();
    await engine.flush();
    assert.strictEqual(engine.getInfo().status, 'synced');
    assert.strictEqual(engine.getInfo().prNumber, 15);
    assert.strictEqual(engine.getInfo().nodeId, 'PR_n15');
    assert.deepStrictEqual(edits(storage), WITH_NEW.edits, 'the state held is #15\'s, which has not merged');
    assert.deepStrictEqual(mergeReads(gh), []);
  });

  it('refused although the PR is open: an error like any other — nothing is reset, nothing pushed', async () => {
    const { engine, gh, storage } = makeEngine(
      { draftFails: 'Something went wrong', prs: OPEN, remote: remoteDoc(ENTRY.edits, 3, 'sha_base') },
      submitted(), FACT);
    engine.notifyEdit();
    await engine.flush();
    assert.strictEqual(engine.getInfo().status, 'error');
    assert.strictEqual(engine.getInfo().error.message, 'Something went wrong');
    assert.deepStrictEqual(writes(gh), []);
    assert.deepStrictEqual(base(storage).doc, { [RKEY]: ENTRY });
    assert.strictEqual(base(storage).prNumber, 12);
    assert.deepStrictEqual(edits(storage), WITH_NEW.edits);
  });

  it('refused, and what became of the PR cannot be learned: the refusal is reported, nothing is reset', async () => {
    const boom = Object.assign(new Error('boom'), { status: 500 });
    const { engine, gh, storage } = makeEngine({ branchGone: true, draftFails: REFUSED, prs: boom }, submitted(), FACT);
    engine.notifyEdit();
    await engine.flush();
    assert.strictEqual(engine.getInfo().status, 'error');
    assert.strictEqual(engine.getInfo().error.message, REFUSED);
    assert.deepStrictEqual(writes(gh), []);
    assert.strictEqual(base(storage).prNumber, 12);
    assert.deepStrictEqual(edits(storage), WITH_NEW.edits);
  });

  it('an engine that cannot ask about its PR reports the refusal as before', async () => {
    const { engine, gh, storage } = makeEngine({ branchGone: true, draftFails: REFUSED }, submitted(), FACT);
    engine.notifyEdit();
    await engine.flush();
    assert.strictEqual(engine.getInfo().status, 'error');
    assert.deepStrictEqual(writes(gh), []);
    assert.deepStrictEqual(edits(storage), WITH_NEW.edits);
  });

  it('with nothing typed since, a merged PR is met by the pull, which opens no PR for what stays', async () => {
    const { engine, gh, storage, timers } = makeEngine(merged('zero\none\nTWO, as main has it\nthree'),
      submitted(null, ENTRY), FACT);
    await engine.attach();
    timers.fire(60000);
    await settle();
    assert.deepStrictEqual(edits(storage), { 2: 'two' });
    assert.strictEqual(base(storage).orphaned, true);
    assert.strictEqual(engine.getInfo().status, 'pending');
    assert.deepStrictEqual(writes(gh), []);
    assert.strictEqual(converts(gh), 0);
  });
});

// Submitting a PR takes its state file away. What it held last is then only in the history of the branch, and
// whatever a device writes without having seen it takes it out of the corrected file.
describe('engine: a PR submitted from another device', () => {
  const READY = { number: 12, html_url: 'https://github.com/x/pull/12', node_id: 'PR_n12', draft: false };
  const SUBMITTED = remoteDoc({ 1: 'one', 2: 'two' }, 4, 'sha_last');
  const FILE = 'talks/' + TALK + '/transcript_uk.txt';
  const edits = (storage) => (JSON.parse(storage.getItem(RKEY)) || {}).edits;
  const requests = (gh) => gh.calls.map(([name, path]) => (name === 'putFile' ? 'put ' + (path === FILE ? 'file' : 'state') : name));
  const stateOf = (gh) => JSON.parse(gh._stateFile.content).entries[RKEY].edits;

  function make(known, meta, over) {
    const made = makeEngine({ existingPr: READY, submitted: SUBMITTED, ...over }, known && {
      [RKEY]: JSON.stringify({ marks: {}, edits: known }),
      [syncBaseKey(TALK)]: JSON.stringify({ doc: { [RKEY]: { marks: {}, edits: known } }, sha: 'sha_seen', revision: 2, baseRevision: 2,
        prNumber: 12, prUrl: READY.html_url, nodeId: READY.node_id, prDraft: true, onBranch: KNOWN, branch: BRANCH_NAME, ...meta }),
    }, { filePath: FILE, editsKey: RKEY, parseFile: () => ({}), buildFiles: () => [{ path: FILE, content: JSON.stringify(edits(made.storage)) }] });
    return made;
  }
  async function type(made, idx = 5, text = 'x') {
    localEdit(made.storage, idx, text);
    made.engine.notifyEdit();
    await made.engine.flush();
  }
  async function takeBack(made, idx) {
    const left = edits(made.storage);
    delete left[idx];
    if (Object.keys(left).length) made.storage.setItem(RKEY, JSON.stringify({ marks: {}, edits: left }));
    else made.storage.removeItem(RKEY);
    made.engine.notifyEdit();
    await made.engine.flush();
  }

  it('a correction from a device that has seen none of it joins what was submitted', async () => {
    const made = make(), { engine, gh, storage } = made;
    await type(made);
    assert.deepStrictEqual(gh.puts.map((doc) => [doc.revision, doc.entries[RKEY].edits]), [[5, { 1: 'one', 2: 'two', 5: 'x' }]]);
    assert.deepStrictEqual(edits(storage), { 1: 'one', 2: 'two', 5: 'x' });
    assert.deepStrictEqual([engine.getInfo().prDraft, engine.getInfo().status], [true, 'synced']);
  });

  it('so does one from a device that saw a part of it and has looked since', async () => {
    const made = make({ 1: 'one' }), { engine, gh, storage } = made;
    await engine.attach();
    gh.calls.length = 0;
    await type(made);
    assert.deepStrictEqual([stateOf(gh), edits(storage)], [{ 1: 'one', 2: 'two', 5: 'x' }, { 1: 'one', 2: 'two', 5: 'x' }]);
    assert.deepStrictEqual(requests(gh), ['getFileContent', 'getBranchHeadSha', 'getFileVersions', 'convertPullToDraft', 'put state', 'put file'],
      'the PR is a draft again before anything is written to it');
    assert.deepStrictEqual([engine.getInfo().prDraft, engine.getInfo().status], [true, 'synced']);
  });

  it('so does one from a device that has seen all of it', async () => {
    const made = make({ 1: 'one', 2: 'two' }, { sha: 'sha_last', revision: 4, baseRevision: 4 }), { engine, gh } = made;
    await engine.attach();
    gh.calls.length = 0;
    await type(made);
    assert.deepStrictEqual(stateOf(gh), { 1: 'one', 2: 'two', 5: 'x' });
    assert.deepStrictEqual(requests(gh), ['getFileContent', 'getBranchHeadSha', 'getFileVersions', 'convertPullToDraft', 'put state', 'put file']);
  });

  it('and one from a device that has not looked since: it learns of it from its own write', async () => {
    const made = make({ 1: 'one' }), { engine, gh, storage } = made;
    await type(made);
    assert.deepStrictEqual([stateOf(gh), edits(storage)], [{ 1: 'one', 2: 'two', 5: 'x' }, { 1: 'one', 2: 'two', 5: 'x' }]);
    assert.deepStrictEqual(requests(gh), ['put state', 'getFileContent', 'getFileVersions', 'convertPullToDraft', 'put state', 'put file'],
      'the corrected file waits for what was submitted');
    assert.deepStrictEqual([engine.getInfo().prDraft, engine.getInfo().status], [true, 'synced']);
    assert.deepStrictEqual(gh.puts.map((doc) => doc.revision), [3, 5], 'its own device takes in only what is above what it submitted');
    gh.calls.length = 0;
    await engine.flush({ force: true });
    assert.deepStrictEqual(requests(gh), [], 'the two go up together once');
  });

  it('so does one whose write was refused just before the file was taken away', async () => {
    const made = make({ 1: 'one' }, {}, { putFails: [{ status: 409 }] });
    await type(made);
    assert.deepStrictEqual([stateOf(made.gh), made.engine.getInfo().prDraft], [{ 1: 'one', 2: 'two', 5: 'x' }, true]);
  });

  for (const [name, hasLooked] of [['its newest commit, the submission', true], ['its newest commit, our own write', false]]) {
    it('and where the history is still without ' + name, async () => {
      const made = make({ 1: 'one' }), { engine, gh } = made;
      const { getFileVersions } = gh;
      gh.getFileVersions = async (api, token, path, branch, count) => (await getFileVersions(api, token, path, branch, count + 1)).slice(1);
      if (hasLooked) await engine.attach();
      await type(made);
      assert.deepStrictEqual(stateOf(gh), { 1: 'one', 2: 'two', 5: 'x' });
    });
  }

  it('and where the look after our own write is still without it', async () => {
    const made = make({ 1: 'one' }), { gh } = made;
    const { getFileContent } = gh;
    let isStale = true;
    gh.getFileContent = async (...args) => {
      if (!gh.puts.length || !isStale) return getFileContent(...args);
      isStale = false;
      return null;
    };
    await type(made);
    assert.deepStrictEqual(stateOf(gh), { 1: 'one', 2: 'two', 5: 'x' });
  });

  it('submitted on a branch made anew, it is no word on what only this device has', async () => {
    const made = make({ 1: 'one' }, { revision: 5, baseRevision: 5 }, { submitted: remoteDoc({ 2: 'two' }, 1, 'sha_last') });
    await type(made);
    assert.deepStrictEqual([stateOf(made.gh), edits(made.storage)], [{ 1: 'one', 2: 'two', 5: 'x' }, { 1: 'one', 2: 'two', 5: 'x' }]);
  });

  it('what this device has torn down does not come back out of the history', async () => {
    const made = make({}, { doc: {}, sha: null, revision: 0, baseRevision: undefined, prNumber: null, prDraft: null,
      tombstone: { sha: 'sha_last', revision: 4, at: 1770000000000 } });
    await type(made);
    assert.deepStrictEqual(stateOf(made.gh), { 5: 'x' });
  });

  it('a PR made a draft again for a correction that was then taken back does not read as submitted', async () => {
    const made = make({ 1: 'one', 2: 'two' }, { sha: null, revision: 4, baseRevision: 4, prDraft: false },
      { putFails: [{ message: 'fetch failed' }] }), { engine, gh } = made;
    await type(made);
    assert.deepStrictEqual([engine.getInfo().prDraft, engine.getInfo().status], [true, 'pending']);
    await takeBack(made, 5);
    assert.deepStrictEqual([stateOf(gh), engine.getInfo().status], [{ 1: 'one', 2: 'two' }, 'synced']);
  });

  for (const request of ['getFileContent', 'getFileVersions']) {
    it('a look taken before its ' + request + ' is answered does not take it back out', async () => {
      const made = make({ 1: 'one' }), { engine, gh, storage } = made;
      atTheNext(request, gh, () => engine.pull(true));
      await type(made);
      await settle();
      assert.deepStrictEqual([stateOf(gh), edits(storage)], [{ 1: 'one', 2: 'two', 5: 'x' }, { 1: 'one', 2: 'two', 5: 'x' }]);
    });
  }

  it('a first push whose answer was lost has no history to ask about', async () => {
    const known = { 5: 'x' };
    const { engine, gh } = make(known, { doc: {}, sha: null, revision: 0, baseRevision: undefined, unanswered: 1, onBranch: undefined }, { submitted: null });
    gh._stateFile = { content: JSON.stringify(makeSyncDoc(TALK, { [RKEY]: { marks: {}, edits: known } }, 1, 'client1', '2026-07-13T21:00:00Z')), sha: 'sha_landed' };
    await engine.attach();
    await engine.flush({ force: true });
    assert.deepStrictEqual([requests(gh).includes('getFileVersions'), requests(gh).at(-1)], [false, 'put file']);
  });

  it('what this device has yet to put back outlives a submission without it', async () => {
    const made = make({ 1: 'one', 2: 'two' }, { sha: 'sha_ours', revision: 5, baseRevision: 5, client: 'client1', lacksSubmitted: true },
      { submitted: remoteDoc({ 1: 'one' }, 5, 'sha_ours') }), { engine, gh, storage } = made;
    await engine.attach();
    await type(made);
    assert.deepStrictEqual([stateOf(gh), edits(storage)], [{ 1: 'one', 2: 'two', 5: 'x' }, { 1: 'one', 2: 'two', 5: 'x' }]);
  });

  describe('a push of ours that landed without an answer', () => {
    const OURS = { 1: 'one!', 3: 'three' };
    const LANDED = { content: JSON.stringify(makeSyncDoc(TALK, { [RKEY]: { marks: {}, edits: OURS } }, 3, 'client1', '2026-07-13T21:00:00Z')), sha: 'sha_landed' };
    function landed() {
      const made = make(OURS, { doc: { [RKEY]: { marks: {}, edits: { 1: 'one', 3: 'three' } } }, unanswered: 3 }, { submitted: null });
      made.gh._stateFile = LANDED;
      made.gh._versions = [LANDED];
      return made;
    }

    it('is asked about in the history once', async () => {
      const { engine, gh } = landed();
      await engine.pull(true);
      await engine.pull(true);
      assert.deepStrictEqual(requests(gh), ['getFileContent', 'getFileVersions', 'getFileContent']);
    });

    it('and what an older file brought in meanwhile is not taken for typed over it', async () => {
      const { engine, gh, storage } = landed();
      gh._stateFile = remoteDoc({ 1: 'one', 3: 'older' }, 1, 'sha_older');
      await engine.pull(true);
      gh._stateFile = LANDED;
      await engine.pull(true);
      assert.deepStrictEqual(edits(storage), OURS);
    });

    it('and what the history says of it does not outlive the next push', async () => {
      const made = landed(), { engine, gh, storage } = made;
      const tab = { ...makeEngine({}, {}, { storage, gh }), storage };
      atTheNext('getFileVersions', gh, async () => {
        await tab.engine.pull(true);
        await type(tab, 1, 'one!!');
      });
      await engine.pull(true);
      assert.deepStrictEqual([edits(storage), stateOf(gh)], [{ 1: 'one!!', 3: 'three' }, { 1: 'one!!', 3: 'three' }]);
      assert.strictEqual(JSON.parse(storage.getItem(syncBaseKey(TALK))).sha, gh._stateFile.sha);
    });
  });

  it('one taken back since it was submitted from here stays taken back', async () => {
    const made = make({ 1: 'one', 2: 'two' }, { sha: null, revision: 4, baseRevision: 4, prDraft: false });
    await takeBack(made, 2);
    assert.deepStrictEqual([stateOf(made.gh), edits(made.storage)], [{ 1: 'one' }, { 1: 'one' }]);
  });

  it('a device that takes back all it has seen does not close the PR over the rest', async () => {
    const made = make({ 1: 'one' }), { engine, gh, storage, timers } = made;
    await takeBack(made, 1);
    timers.fire(15000);
    await settle();
    assert.strictEqual(requests(gh).includes('closePull'), false);
    assert.deepStrictEqual([stateOf(gh), edits(storage), engine.getInfo().status], [{ 2: 'two' }, { 2: 'two' }, 'synced']);
  });

  it('one that has seen all of it does', async () => {
    const made = make({ 1: 'one', 2: 'two' }, { sha: null, revision: 4, baseRevision: 4, prDraft: false });
    await takeBack(made, 1);
    await takeBack(made, 2);
    assert.deepStrictEqual([requests(made.gh).includes('closePull'), made.engine.getInfo().status], [true, 'idle']);
  });

  for (const [name, known] of [['none', undefined], ['a part', { 1: 'one' }]]) {
    it('nothing goes out from a device that has seen ' + name + ' of it while it cannot be read', async () => {
      const made = make(known, {}, { submitted: new Error('Bad Gateway') }), { engine, gh, storage } = made;
      await engine.attach();
      await type(made);
      assert.deepStrictEqual([gh.puts, requests(gh).includes('convertPullToDraft')], [[], false]);
      assert.deepStrictEqual([engine.getInfo().status, engine.getInfo().dirty, edits(storage)[5]], ['error', true, 'x']);
    });
  }

  const ALL = [{ 1: 'one', 2: 'two' }, { sha: 'sha_last', revision: 4, baseRevision: 4 }];
  for (const [name, known, meta] of [['none'], ['a part', { 1: 'one' }], ['all', ...ALL]]) {
    it('a look, or a sync asked for with nothing typed, leaves the PR submitted on a device that has seen ' + name + ' of it', async () => {
      const { engine, gh, timers } = make(known, meta);
      await engine.attach();
      await engine.flush({ force: true });
      timers.fire(15000);
      await settle();
      const writes = requests(gh).filter((name) => /^put|^convert|^close|^delete/.test(name));
      assert.deepStrictEqual([writes, engine.getInfo().status], [[], 'ready']);
    });
  }

  it('a correction typed while the PR is being looked up does not read as submitted', async () => {
    const { engine, gh, storage } = make();
    atTheNext('findOpenPrByHead', gh, () => { localEdit(storage, 5, 'x'); engine.notifyEdit(); });
    await engine.attach();
    assert.strictEqual(engine.getInfo().status, 'pending');
  });

  describe('a PR marked ready whose state file is there again has yet to be submitted', () => {
    const says = ({ engine }) => [engine.getInfo().status, engine.getInfo().isSubmitted];
    it('to a device that has seen none of it', async () => {
      const made = make(undefined, {}, { remote: SUBMITTED });
      await made.engine.attach();
      assert.deepStrictEqual(says(made), ['synced', false]);
    });

    it('and to the one it was submitted from, where submitting it again fails', async () => {
      const made = make({ 1: 'one' }, { sha: null, prDraft: false }, { remote: SUBMITTED, readyFails: true });
      await made.engine.attach();
      await assert.rejects(made.engine.finalize());
      assert.deepStrictEqual(says(made), ['synced', false]);
    });
  });

  it('a PR whose branch never held a state file gets one of this device alone', async () => {
    const made = make(undefined, {}, { submitted: null });
    await type(made);
    assert.deepStrictEqual([stateOf(made.gh), made.engine.getInfo().status], [{ 5: 'x' }, 'synced']);
  });

  it('a branch made anew has no history to ask', async () => {
    const made = make(undefined, {}, { existingPr: null });
    await type(made);
    assert.strictEqual(requests(made.gh).includes('getFileVersions'), false);
  });
});

// The sync branch name is deterministic, so a state file can be
// one that was created anew — after a merge or a teardown deleted the branch,
// or after a finalize removed the file — by a device that never held what this
// one has as its base. What such a file lacks, nobody deleted.
// The state file's revision tells the two apart: every push that builds on a
// file writes a higher revision than that file had (the blob sha is the lock),
// so a file whose revision is not above our base's was not built on it.
describe('engine: a state file that was not built on our base', () => {
  const ENTRY = { marks: {}, edits: { 1: 'one', 2: 'two', 3: 'three' } };
  const base = (storage) => JSON.parse(storage.getItem(syncBaseKey(TALK)));
  const edits = (storage) => JSON.parse(storage.getItem(RKEY)).edits;
  function synced(metaOver, localEntry) {
    return {
      [RKEY]: JSON.stringify(localEntry || ENTRY),
      [syncBaseKey(TALK)]: JSON.stringify(Object.assign({
        doc: { [RKEY]: ENTRY }, sha: 'sha_base', revision: 5,
        prNumber: 12, prUrl: 'https://github.com/x/pull/12', nodeId: 'PR_n12', prDraft: true,
        branch: BRANCH_NAME,
      }, metaOver || {})),
    };
  }

  it('pull: a re-created branch deletes none of the edits it never held', async () => {
    const { engine, gh, storage, timers } = makeEngine({ remote: remoteDoc({ 7: 'seven' }, 1, 'sha_new') }, synced());
    await engine.pull(true);
    assert.deepStrictEqual(edits(storage), { 1: 'one', 2: 'two', 3: 'three', 7: 'seven' });
    assert.strictEqual(base(storage).sha, 'sha_new');
    assert.strictEqual(engine.getInfo().status, 'pending', 'the new branch has yet to receive them');
    timers.fire(15000);
    await settle();
    assert.deepStrictEqual(gh.puts.at(-1).entries[RKEY].edits, { 1: 'one', 2: 'two', 3: 'three', 7: 'seven' });
    assert.strictEqual(gh.calls.filter((c) => c[0] === 'createPull').length, 0, 'into the PR that is there');
  });

  it('pull: a file at the very revision of our base, under another sha, is not its successor either', async () => {
    const { engine, storage } = makeEngine({ remote: remoteDoc({ 7: 'seven' }, 5, 'sha_new') }, synced());
    await engine.pull(true);
    assert.deepStrictEqual(edits(storage), { 1: 'one', 2: 'two', 3: 'three', 7: 'seven' });
  });

  it('pull: a file built on our base still deletes — the other device held the edit and removed it', async () => {
    const { engine, gh, storage, timers } = makeEngine(
      { remote: remoteDoc({ 1: 'one', 7: 'seven' }, 6, 'sha_next') }, synced());
    await engine.pull(true);
    assert.deepStrictEqual(edits(storage), { 1: 'one', 7: 'seven' });
    assert.strictEqual(engine.getInfo().status, 'synced');
    assert.deepStrictEqual(timers.delays(), []);
    assert.strictEqual(gh.puts.length, 0);
  });

  it('once a re-created file is adopted, deletions made on top of it propagate again', async () => {
    // Our counter (5) is above the new file's (1), and stays there until we
    // push. The next push of the other device is revision 2: below our
    // counter, and all the same built on the file we now hold.
    let live = remoteDoc({ 7: 'seven' }, 1, 'sha_new');
    const { engine, storage } = makeEngine({ remote: () => live }, synced());
    await engine.pull(true);
    assert.strictEqual(base(storage).baseRevision, 1, 'the revision of the file held, not our counter');
    assert.strictEqual(base(storage).revision, 5);
    live = remoteDoc({ 1: 'one', 2: 'two', 3: 'three' }, 2, 'sha_new2');
    await engine.pull(true);
    assert.deepStrictEqual(edits(storage), { 1: 'one', 2: 'two', 3: 'three' }, 'edit 7 was removed there');
  });

  it('our own push is a base too: a deletion built on it propagates', async () => {
    const { engine, gh, storage } = makeEngine({}, synced({ sha: null, doc: {}, revision: 0, prNumber: null }));
    engine.notifyEdit();
    await engine.flush();
    assert.strictEqual(base(storage).baseRevision, 1);
    gh._stateFile = remoteDoc({ 1: 'one' }, 2, 'sha_other');
    await engine.pull(true);
    assert.deepStrictEqual(edits(storage), { 1: 'one' });
  });

  it('once we have pushed, the pushed file is the base: a file not above its revision is no successor', async () => {
    let live = remoteDoc({ 7: 'seven' }, 1, 'sha_new');
    const { engine, gh, storage, timers } = makeEngine({ remote: () => live }, synced());
    await engine.pull(true);
    timers.fire(15000);
    await settle();
    assert.strictEqual(gh.puts.at(-1).revision, 6);
    assert.strictEqual(base(storage).baseRevision, 6);
    live = remoteDoc({ 9: 'nine' }, 3, 'sha_newer');
    await engine.pull(true);
    assert.deepStrictEqual(edits(storage), { 1: 'one', 2: 'two', 3: 'three', 7: 'seven', 9: 'nine' });
  });

  it('finalized here, the state file re-created elsewhere: the edits of the submitted PR are not deleted', async () => {
    // A finalize removes the state file; the base keeps the doc and no sha.
    const { engine, storage } = makeEngine({ remote: remoteDoc({ 7: 'seven' }, 1, 'sha_new') },
      synced({ sha: null, baseRevision: 5, prDraft: false }));
    await engine.pull(true);
    assert.deepStrictEqual(edits(storage), { 1: 'one', 2: 'two', 3: 'three', 7: 'seven' });
  });

  it('finalize keeps the revision of the file it removed, to judge the next one by', async () => {
    const { engine, gh, storage } = makeEngine();
    localEdit(storage, 1, 'x');
    engine.notifyEdit();
    await engine.flush();
    await engine.finalize();
    assert.strictEqual(base(storage).sha, null);
    assert.strictEqual(base(storage).baseRevision, 1);
    gh._stateFile = remoteDoc({ 7: 'seven' }, 1, 'sha_new');
    await engine.pull(true);
    assert.deepStrictEqual(edits(storage), { 1: 'x', 7: 'seven' });
  });

  it('push: a write that collides with a re-created file merges the same way', async () => {
    const init = synced(null, { marks: {}, edits: { 1: 'one', 2: 'two', 3: 'three', 4: 'four' } });
    const { engine, gh, storage } = makeEngine(
      { remote: remoteDoc({ 7: 'seven' }, 1, 'sha_new'), putFails: [{ status: 409 }] }, init);
    engine.notifyEdit();
    await engine.flush();
    const all = { 1: 'one', 2: 'two', 3: 'three', 4: 'four', 7: 'seven' };
    assert.deepStrictEqual(edits(storage), all);
    assert.deepStrictEqual(gh.puts.at(-1).entries[RKEY].edits, all);
    assert.strictEqual(engine.getInfo().status, 'synced');
  });

  it('a state file that cannot be parsed deletes nothing', async () => {
    const { engine, storage } = makeEngine({ remote: { content: 'not json', sha: 'sha_junk' } }, synced());
    await engine.pull(true);
    assert.deepStrictEqual(edits(storage), ENTRY.edits);
  });

  // The PR coordinates in the base are those of the branch that was. A branch
  // created anew has a PR of its own.
  const NEW_PR = { number: 15, html_url: 'https://github.com/x/pull/15', node_id: 'PR_n15', draft: true };

  it('pull: the PR of the re-created branch replaces the one the base named', async () => {
    const chip = [];
    const { engine, storage } = makeEngine(
      { remote: remoteDoc({ 7: 'seven' }, 1, 'sha_new'), existingPr: NEW_PR }, synced({ prDraft: false }),
      { onStatus: (status, info) => chip.push([status, info.prNumber]) });
    await engine.pull(true);
    const info = engine.getInfo();
    assert.deepStrictEqual([info.prNumber, info.prUrl, info.nodeId, info.prDraft],
      [15, 'https://github.com/x/pull/15', 'PR_n15', true]);
    assert.strictEqual(base(storage).prNumber, 15);
    assert.deepStrictEqual(chip.at(-1), ['pending', 15], 'the chip is told of its new link, and keeps its tone');
  });

  it('pull: a lookup that names an earlier PR is a stale answer, and is not adopted', async () => {
    const earlier = { number: 9, html_url: 'https://github.com/x/pull/9', node_id: 'PR_n9', draft: true };
    const { engine, storage } = makeEngine(
      { remote: remoteDoc({ 7: 'seven' }, 1, 'sha_new'), existingPr: earlier }, synced());
    await engine.pull(true);
    assert.strictEqual(engine.getInfo().prNumber, 12);
    assert.strictEqual(base(storage).nodeId, 'PR_n12');
  });

  it('pull: no open PR on the re-created branch — the coordinates stay as they were', async () => {
    const { engine } = makeEngine({ remote: remoteDoc({ 7: 'seven' }, 1, 'sha_new') }, synced());
    await engine.pull(true);
    assert.strictEqual(engine.getInfo().prNumber, 12);
  });

  it('pull: a failed PR lookup costs nothing — the merge stands', async () => {
    const { engine, gh, storage } = makeEngine({ remote: remoteDoc({ 7: 'seven' }, 1, 'sha_new') }, synced());
    gh.findOpenPrByHead = async () => { throw Object.assign(new Error('boom'), { status: 500 }); };
    await engine.pull(true);
    assert.deepStrictEqual(edits(storage), { 1: 'one', 2: 'two', 3: 'three', 7: 'seven' });
    assert.strictEqual(engine.getInfo().prNumber, 12);
    assert.strictEqual(engine.getInfo().status, 'pending');
  });

  it('push: a failed PR lookup does not fail a push that went through', async () => {
    const init = synced(null, { marks: {}, edits: { 1: 'one', 2: 'two', 3: 'three', 4: 'four' } });
    const { engine, gh } = makeEngine(
      { remote: remoteDoc({ 7: 'seven' }, 1, 'sha_new'), putFails: [{ status: 409 }] }, init);
    gh.findOpenPrByHead = async () => { throw Object.assign(new Error('boom'), { status: 500 }); };
    engine.notifyEdit();
    await engine.flush();
    assert.strictEqual(engine.getInfo().status, 'synced');
    assert.strictEqual(engine.getInfo().prNumber, 12);
  });

  it('pull: a file built on our base asks nothing about the PR', async () => {
    const { engine, gh } = makeEngine(
      { remote: remoteDoc({ 1: 'one', 7: 'seven' }, 6, 'sha_next'), existingPr: NEW_PR }, synced());
    await engine.pull(true);
    assert.strictEqual(gh.calls.filter((c) => c[0] === 'findOpenPrByHead').length, 0);
    assert.strictEqual(engine.getInfo().prNumber, 12);
  });

  it('push: colliding with a re-created file, the push ends attached to that branch\'s PR', async () => {
    const init = synced(null, { marks: {}, edits: { 1: 'one', 2: 'two', 3: 'three', 4: 'four' } });
    const { engine, gh } = makeEngine(
      { remote: remoteDoc({ 7: 'seven' }, 1, 'sha_new'), putFails: [{ status: 409 }], existingPr: NEW_PR }, init);
    engine.notifyEdit();
    await engine.flush();
    assert.strictEqual(engine.getInfo().prNumber, 15);
    assert.strictEqual(engine.getInfo().status, 'synced');
    assert.strictEqual(gh.calls.filter((c) => c[0] === 'createPull').length, 0);
  });
});

// "Our PR is open" beside "its branch is gone", or a list
// that does not hold our PR, is retried on every pull. An answer that never
// comes must not hold the device for ever.
describe('engine: an unsettled PR answer is not waited on for ever', () => {
  const ENTRY = { marks: {}, edits: { 1: 'one', 2: 'two', 3: 'three' } };
  const FILE = 'talks/' + TALK + '/transcript_uk.txt';
  const FACT = { filePath: FILE, editsKey: RKEY, parseFile: (content) => content.split('\n') };
  const OPEN = [{ number: 12, state: 'open', merged: false, mergeCommitSha: null }];
  const MERGED = [{ number: 12, state: 'closed', merged: true, mergeCommitSha: 'mergesha12' }];
  const MIN = 60 * 1000;
  const T0 = 1770000000000;
  const base = (storage) => JSON.parse(storage.getItem(syncBaseKey(TALK)));
  const edits = (storage) => JSON.parse(storage.getItem(RKEY)).edits;
  function seeded() {
    return {
      [RKEY]: JSON.stringify(ENTRY),
      [syncBaseKey(TALK)]: JSON.stringify({
        doc: { [RKEY]: ENTRY }, sha: 'sha_gone', revision: 3,
        prNumber: 12, prUrl: 'https://github.com/x/pull/12', nodeId: 'PR_n12', prDraft: true,
        branch: BRANCH_NAME,
      }),
    };
  }
  function make(prs) {
    let clock = T0;
    const made = makeEngine({ branchGone: true, prs, commits: { mergesha12: { [FILE]: 'zero\none\ntwo\nthree' } } },
      seeded(), Object.assign({ now: () => clock }, FACT));
    made.advance = (ms) => { clock += ms; };
    return made;
  }

  it('past the wait it is taken for "not merged": every edit is kept, held back, and nothing is pushed', async () => {
    const { engine, gh, storage, timers, advance } = make(OPEN);
    await engine.pull(true);
    advance(4 * MIN);
    await engine.pull(true);
    assert.strictEqual(base(storage).prNumber, 12, 'still asking');
    assert.strictEqual(base(storage).orphaned, undefined);
    advance(2 * MIN);
    await engine.pull(true);
    assert.deepStrictEqual(edits(storage), ENTRY.edits);
    assert.strictEqual(base(storage).orphaned, true);
    assert.strictEqual(base(storage).sha, null);
    assert.strictEqual(base(storage).prNumber, null);
    assert.strictEqual(engine.getInfo().status, 'pending');
    assert.deepStrictEqual(timers.delays(), []);
    assert.strictEqual(gh.calls.filter((c) => ['createRef', 'putFile', 'createPull'].includes(c[0])).length, 0);
  });

  it('what was held back past the wait is asked about at the next visit: by then GitHub may tell of the merge', async () => {
    const first = make(OPEN);
    await first.engine.pull(true);
    first.advance(6 * MIN);
    await first.engine.pull(true);
    assert.deepStrictEqual([edits(first.storage), base(first.storage).orphaned], [ENTRY.edits, true]);
    const kept = Object.fromEntries([RKEY, syncBaseKey(TALK)].map((key) => [key, first.storage.getItem(key)]));
    const next = makeEngine({
      branchGone: true, prs: [{ ...MERGED[0], headSha: 'head12' }],
      fileCommits: [{ sha: 'own', message: 'sync: ' + TALK + ' edits', parent: 'older' }],
      commits: { own: { [FILE]: 'zero\none\ntwo\nthree', [syncFilePath(TALK)]: remoteDoc(ENTRY.edits).content } },
    }, kept, FACT);
    await next.engine.attach();
    assert.strictEqual(next.storage.getItem(RKEY), null);
  });

  it('the wait survives a reload', async () => {
    const first = make(OPEN);
    await first.engine.pull(true);
    await first.engine.destroy();
    const { engine } = makeEngine({ branchGone: true, prs: OPEN }, {},
      Object.assign({ now: () => T0 + 6 * MIN, storage: first.storage }, FACT));
    await engine.pull(true);
    assert.strictEqual(base(first.storage).orphaned, true);
  });

  it('an answer that settles within the wait is acted on as ever', async () => {
    let answer = OPEN;
    const { engine, storage, advance } = make(() => answer);
    await engine.pull(true);
    advance(2 * MIN);
    answer = MERGED;
    await engine.pull(true);
    assert.strictEqual(storage.getItem(RKEY), null, 'the landed edits go');
    assert.strictEqual(engine.getInfo().status, 'idle');
  });

  it('a lookup that fails outright is not an unsettled answer: it is asked again, however long', async () => {
    const boom = Object.assign(new Error('boom'), { status: 500 });
    const { engine, storage, advance } = make(boom);
    await engine.pull(true);
    advance(60 * MIN);
    await engine.pull(true);
    assert.strictEqual(base(storage).prNumber, 12);
    assert.strictEqual(base(storage).orphaned, undefined);
  });

  it('a base that moves on ends the wait: a later unsettled answer starts its own', async () => {
    const waited = (over) => Object.assign(seeded(), { [syncBaseKey(TALK)]: JSON.stringify(Object.assign(
      JSON.parse(seeded()[syncBaseKey(TALK)]), { unsettledSince: T0 - 10 * MIN }, over || {})) });
    const pulled = makeEngine({ remote: remoteDoc(ENTRY.edits, 4, 'sha_back') }, waited());
    await pulled.engine.pull(true);
    assert.strictEqual(base(pulled.storage).unsettledSince, undefined, 'a state file fetched and merged');
    const pushed = makeEngine({}, waited());
    localEdit(pushed.storage, 4, 'four');
    pushed.engine.notifyEdit();
    await pushed.engine.flush();
    assert.strictEqual(pushed.engine.getInfo().status, 'synced');
    assert.strictEqual(base(pushed.storage).unsettledSince, undefined, 'a state file pushed');
  });

  it('a branch found in place ends the wait: the unsettled answer was about another moment', async () => {
    // The state file is gone (a finalize elsewhere) and the branch is there.
    const init = seeded();
    init[syncBaseKey(TALK)] = JSON.stringify(Object.assign(JSON.parse(init[syncBaseKey(TALK)]),
      { unsettledSince: T0 - 10 * MIN }));
    const { engine, gh, storage } = makeEngine({ prs: OPEN }, init, FACT);
    await engine.pull(true);
    assert.strictEqual(base(storage).unsettledSince, undefined);
    const probe = gh.getBranchHeadSha;
    gh.getBranchHeadSha = async (api, token, branch) => {
      if (branch !== 'main') throw Object.assign(new Error('Not Found'), { status: 404 });
      return probe(api, token, branch);
    };
    await engine.pull(true);
    assert.strictEqual(base(storage).prNumber, 12, 'a first unsettled answer is waited on, not given up on');
    assert.strictEqual(base(storage).orphaned, undefined);
  });

  it('a clock set back does not stretch the wait without bound', async () => {
    const { engine, storage, advance } = make(OPEN);
    await engine.pull(true);
    advance(-60 * MIN);
    await engine.pull(true);                     // the stamp is in the future: started over
    assert.strictEqual(base(storage).prNumber, 12);
    advance(6 * MIN);
    await engine.pull(true);
    assert.strictEqual(base(storage).orphaned, true);
  });
});

describe('engine: self-heal on an externally deleted branch', () => {
  // Seeds a "synced" base pointing at a PR whose branch was deleted out of band
  // (PR closed + branch deleted on github.com, or a teardown on another device).
  function seededSynced() {
    return {
      [syncBaseKey(TALK)]: JSON.stringify({
        doc: {}, sha: 'oldsha', revision: 1,
        prNumber: 77, prUrl: 'https://github.com/x/pull/77', nodeId: 'PR_n77',
        prDraft: true, branch: BRANCH_NAME,
      }),
    };
  }

  it('re-creates the branch + a fresh PR when a push hits "Branch not found"', async () => {
    const { engine, gh, storage } = makeEngine({ branchGone: true }, seededSynced());
    localEdit(storage, 1, 'again');
    engine.notifyEdit();
    await engine.flush();

    const info = engine.getInfo();
    assert.strictEqual(info.status, 'synced', 'heals to synced, not error');
    assert.strictEqual(info.prNumber, 77, 'a fresh PR was created');
    assert.ok(gh.calls.some((c) => c[0] === 'createRef'), 'branch was re-created');
    assert.ok(gh.calls.some((c) => c[0] === 'createPull'), 'a new PR was opened');
    assert.strictEqual(gh.puts.at(-1).entries[RKEY].edits[1], 'again', 'the edit reached the branch');
    const base = JSON.parse(storage.getItem(syncBaseKey(TALK)));
    assert.strictEqual(base.sha !== null && base.sha !== 'oldsha', true, 'base advanced to the new state');
  });

  it('surfaces an error (no infinite loop) if the branch stays gone after re-create', async () => {
    const { engine, gh, storage } = makeEngine({ branchGone: true, branchStaysGone: true }, seededSynced());
    localEdit(storage, 1, 'x');
    engine.notifyEdit();
    await engine.flush();
    assert.strictEqual(engine.getInfo().status, 'error', 'one retry then surfaces the error');
    // Exactly one heal attempt: createRef is tried once, never in a loop.
    assert.strictEqual(gh.calls.filter((c) => c[0] === 'createRef').length, 1);
  });
});

describe('engine: real-file commits', () => {
  it('pushes the rebuilt real file alongside the state file', async () => {
    const files = [{ path: 'talks/' + TALK + '/transcript_uk.txt', content: 'ПОВНИЙ ФАЙЛ' }];
    const { engine, gh, storage } = makeEngine({}, null, { buildFiles: () => files, filePath: files[0].path });
    localEdit(storage, 1, 'x');
    engine.notifyEdit();
    await engine.flush();
    const filePuts = gh.calls.filter((c) => c[0] === 'putFile' && c[1] === files[0].path);
    assert.strictEqual(filePuts.length, 1);
    // over the version the branch has as of the commit of the state file, read once
    assert.deepStrictEqual(gh.calls.filter((c) => c[1] === files[0].path).map((c) => [c[0], c[2]]),
      [['getFileCommits', 'commit1'], ['getFileCommits', 'main'], ['getFileContent', 'built'], ['putFile', 'fileblob1']]);
    assert.strictEqual(engine.getInfo().status, 'synced');
  });
  it('caches the real file sha across pushes', async () => {
    const files = [{ path: 'talks/' + TALK + '/transcript_uk.txt', content: 'V1' }];
    const { engine, gh, storage } = makeEngine({}, null, { buildFiles: () => files, filePath: files[0].path });
    localEdit(storage, 1, 'x');
    engine.notifyEdit();
    await engine.flush();
    localEdit(storage, 1, 'y');
    files[0].content = 'V2';
    engine.notifyEdit();
    await engine.flush();
    assert.strictEqual(gh.calls.filter((c) => c[0] === 'getFileContent' && c[1] === files[0].path).length, 1);
    assert.deepStrictEqual(gh.calls.filter((c) => c[0] === 'putFile' && c[1] === files[0].path).map((c) => c[2]), ['fileblob1', 'sha_after_put2']);
  });
});

describe('engine: only the target\'s own file is committed', () => {
  const FILE = 'talks/' + TALK + '/transcript_uk.txt';
  const OTHER = 'talks/' + TALK + '/video1/final/uk.srt';
  const putsOf = (gh, path) => gh.calls.filter((c) => c[0] === 'putFile' && c[1] === path);

  it('a file built for another target is not pushed', async () => {
    const { engine, gh, storage } = makeEngine({}, null,
      { buildFiles: () => [{ path: OTHER, content: 'ANOTHER VIEW' }], filePath: FILE });
    localEdit(storage, 1, 'x');
    engine.notifyEdit();
    await engine.flush();
    assert.deepStrictEqual(putsOf(gh, OTHER), [], 'another target\'s file does not belong on this branch');
    assert.strictEqual(gh.puts.length, 1, 'the state file still goes up');
  });

  it('the target\'s own file, built beside a foreign one, is the only one pushed', async () => {
    const { engine, gh, storage } = makeEngine({}, null, {
      buildFiles: () => [{ path: OTHER, content: 'ANOTHER VIEW' }, { path: FILE, content: 'WHOLE FILE' }],
      filePath: FILE,
    });
    localEdit(storage, 1, 'x');
    engine.notifyEdit();
    await engine.flush();
    assert.strictEqual(putsOf(gh, FILE).length, 1);
    assert.deepStrictEqual(putsOf(gh, OTHER), []);
    assert.strictEqual(engine.getInfo().status, 'synced');
  });
});

describe('engine: a state file that went up without its file', () => {
  // The PR merges the files, not the state file, so what landed is read off
  // the merged file. What this device believes it pushed is not consulted.
  const FILE = 'talks/' + TALK + '/transcript_uk.txt';
  const FACT = { filePath: FILE, editsKey: RKEY, parseFile: (content) => content.split('\n') };
  const base = (storage) => JSON.parse(storage.getItem(syncBaseKey(TALK)));

  async function reopenedAfterMerge(storage, fileAtMerge) {
    const prs = [{ number: 77, state: 'closed', merged: true, mergeCommitSha: 'mergesha77' }];
    const later = makeEngine({ branchGone: true, prs, commits: { mergesha77: { [FILE]: fileAtMerge } } }, {},
      Object.assign({ storage }, FACT));
    await later.engine.attach();
    return later;
  }

  it('the file PUT failed, the PR merged without the edit: the edit stays on the device', async () => {
    const first = makeEngine({ putFails: [null, { status: 502, message: 'Bad Gateway' }] }, null,
      Object.assign({ buildFiles: () => [{ path: FILE, content: 'p0\nx' }] }, FACT));
    localEdit(first.storage, 1, 'x');
    first.engine.notifyEdit();
    await first.engine.flush();
    assert.strictEqual(first.engine.getInfo().status, 'error');
    assert.deepStrictEqual(base(first.storage).doc[RKEY].edits, { 1: 'x' }, 'the state file did go up');
    await first.engine.destroy();

    const { engine } = await reopenedAfterMerge(first.storage, 'p0\np1');
    assert.deepStrictEqual(JSON.parse(first.storage.getItem(RKEY)).edits, { 1: 'x' });
    assert.strictEqual(engine.getInfo().status, 'pending');
    assert.strictEqual(base(first.storage).orphaned, true);
  });

  for (const [name, merged, left] of [
    ['merged: the edit is cleared', 'p0\nx', null],
    ['was written over before the PR merged: the edit stays', 'p0\np1', '{"marks":{},"edits":{"1":"x"}}'],
  ]) {
    it('the file did go up and ' + name, async () => {
      const first = makeEngine({}, null, Object.assign({ buildFiles: () => [{ path: FILE, content: 'p0\nx' }] }, FACT));
      localEdit(first.storage, 1, 'x');
      first.engine.notifyEdit();
      await first.engine.flush();
      await first.engine.destroy();
      await reopenedAfterMerge(first.storage, merged);
      assert.strictEqual(first.storage.getItem(RKEY), left);
    });
  }

  it('an edit only ever adopted from another device is cleared by the same reading', async () => {
    const OPEN_PR = { number: 77, html_url: 'https://github.com/x/pull/77', node_id: 'PR_n77', draft: true };
    const first = makeEngine({ remote: remoteDoc({ 4: 'theirs' }), existingPr: OPEN_PR }, null, FACT);
    await first.engine.attach();
    assert.deepStrictEqual(JSON.parse(first.storage.getItem(RKEY)).edits, { 4: 'theirs' });
    await first.engine.destroy();
    await reopenedAfterMerge(first.storage, 'p0\np1\np2\np3\ntheirs');
    assert.strictEqual(first.storage.getItem(RKEY), null);
  });

  it('the base keeps no record of which files this device pushed', async () => {
    const { engine, storage } = makeEngine({}, null,
      Object.assign({ buildFiles: () => [{ path: FILE, content: 'p0\nx' }] }, FACT));
    localEdit(storage, 1, 'x');
    engine.notifyEdit();
    await engine.flush();
    assert.deepStrictEqual(Object.keys(base(storage)).sort(),
      ['baseRevision', 'branch', 'client', 'doc', 'fileCommit', 'madeFrom', 'nodeId', 'onBranch', 'prDraft', 'prNumber', 'prUrl', 'revision', 'sha']);
  });
});

describe('engine: what others have committed to the corrected file', () => {
  const FILE = 'talks/' + TALK + '/transcript_uk.txt';
  // On every sync branch there has ever been the page's own commits are known by these words.
  const OWN = 'sync: ' + TALK + ' edits';
  const at = (...shas) => Object.fromEntries(shas.map((sha) => [sha, { [FILE]: sha }]));
  const wired = {
    filePath: FILE, buildFiles: () => [{ path: FILE, content: 'made' }], mergeFile: (...versions) => '(' + versions.join(' ') + ')',
  };

  async function putOver(fileCommits, commits, { listed, mergeBase, ...engineOver } = {}) {
    const { engine, gh, storage } = makeEngine({ fileCommits, commits, listed, mergeBase }, null, { ...wired, ...engineOver });
    const put = [], putFile = gh.putFile;
    gh.putFile = (api, token, opts) => { put.push(opts); return putFile(api, token, opts); };
    localEdit(storage, 1, 'x');
    engine.notifyEdit();
    await engine.flush();
    assert.strictEqual(engine.getInfo().status, 'synced');
    const file = put.find((opts) => opts.path === FILE);
    assert.strictEqual(file.message, OWN);
    return { content: file.content, reads: gh.calls.filter((c) => c[0] === 'getFileContent' && c[1] === FILE).map((c) => c[2]).sort() };
  }

  it('goes in one change after another, the oldest first, and none that the page has made', async () => {
    const { content } = await putOver([
      { sha: 'c4', parent: 'c3', message: 'Revert "' + OWN + '"' }, { sha: 'c3', parent: 'c2', message: OWN },
      { sha: 'c2', parent: 'c1', message: 'Sync subtitles and transcript edits [skip ci]' }, { sha: 'c1', parent: 'built', message: OWN },
    ], at('c1', 'c2', 'c3', 'c4'));
    assert.strictEqual(content, '(c3 (c1 made c2) c4)');
  });

  it('is asked for again when the file is refused, and nothing is read twice', async () => {
    const fileCommits = [{ sha: 'c1', parent: 'built', message: 'Repair' }], putFails = [];
    const h = makeEngine({ fileCommits, putFails, commits: at('built', 'c1', 'c2', 'c3') }, null, wired);
    const contents = [], putFile = h.gh.putFile;
    h.gh.putFile = (api, token, opts) => { if (opts.path === FILE) contents.push(opts.content); return putFile(api, token, opts); };
    for (const text of ['x', 'y']) {
      localEdit(h.storage, 1, text);
      h.engine.notifyEdit();
      await h.engine.flush();
      fileCommits.unshift({ sha: 'c3', parent: 'c2', message: 'Repair' }, { sha: 'c2', parent: 'c1', message: OWN });
      putFails.push(null, null, null, { status: 409 });
    }
    assert.deepStrictEqual(contents, ['(built made c1)', '(built made c1)', '(c2 (built made c1) c3)']);
    assert.deepStrictEqual(h.gh.calls.filter((c) => c[0] === 'getFileContent' && c[1] === FILE).map((c) => c[2]).sort(), ['built', 'c1', 'c2', 'c3']);
  });

  it('is asked for again only once a commit of somebody else has come after ours, whatever it changed', async () => {
    const { engine, gh, storage } = makeEngine({}, null, wired);
    const askedAfter = async (text, somebodyCommits) => {
      gh.calls.length = 0;
      somebodyCommits();
      localEdit(storage, 1, text);
      engine.notifyEdit();
      await engine.flush();
      return gh.calls.filter((c) => c[0] === 'getMergeBase').length;
    };
    const betweenOurTwo = () => atTheNext('putFile', gh, () => atTheNext('putFile', gh, () => gh._commit('theirs, too')));
    const asked = [];
    for (const act of [() => {}, () => {}, () => gh._commit('theirs'), () => {}, betweenOurTwo, () => {}, () => {}]) {
      asked.push(await askedAfter('x' + asked.length, act));
    }
    assert.deepStrictEqual(asked, [1, 0, 1, 0, 0, 1, 0]);
  });

  // One can stand on what has come from main by then, or has been taken in with it already.
  it('goes in each to itself, though nothing came between them', async () => {
    const { content, reads } = await putOver([
      { sha: 'c3', parent: 'c2', message: 'Repair' }, { sha: 'c2', parent: 'c1', message: 'Repair' }, { sha: 'c1', parent: 'built', message: 'Repair' },
    ], at('built', 'c1', 'c2', 'c3'));
    assert.deepStrictEqual([content, reads], ['(c2 (c1 (built made c1) c2) c3)', ['built', 'c1', 'c2', 'c3']]);
  });

  // Their commits go in once, over our edits. Put into the version these go into as well, what a later one made of an
  // earlier one's stood in the file twice.
  describe('and a later commit of theirs has changed what an earlier one put in', () => {
    const READ = 'Один.\n\nДва.', MADE = 'Один.\n\nДва, виправлено.';
    const real = { sanitize: String, mergeFile: (...versions) => mergeByHand('transcript', ...versions),
      buildFiles: () => [{ path: FILE, content: MADE, asRead: READ, sha: 'blob_built' }] };

    for (const [how, later] of [['added to it', 'Новий. І ще.'], ['worded it anew', 'Новий, інакше.']]) {
      it('has it once where that one has ' + how, async () => {
        const { content } = await putOver(
          [{ sha: 'c2', parent: 'c1', message: 'Repair' }, { sha: 'c1', parent: 'built', message: 'Repair' }],
          { built: { [FILE]: READ }, c1: { [FILE]: 'Новий.\n\n' + READ }, c2: { [FILE]: later + '\n\n' + READ } }, real);
        assert.strictEqual(content, later + '\n\n' + MADE);
      });
    }

    it('has it once where the page has sent its file between the two', async () => {
      const { content } = await putOver(
        [{ sha: 'c2', parent: 'own', message: 'Repair' }, { sha: 'own', parent: 'c1', message: OWN }, { sha: 'c1', parent: 'built', message: 'Repair' }],
        { built: { [FILE]: READ }, c1: { [FILE]: 'Новий.\n\n' + READ }, own: { [FILE]: 'Новий.\n\n' + MADE }, c2: { [FILE]: 'Новий, інакше.\n\n' + MADE } },
        real);
      assert.strictEqual(content, 'Новий, інакше.\n\n' + MADE);
    });
  });

  it('keeps the PR open once every edit is taken back, though main has changed the same place otherwise', async () => {
    const h = makeEngine({
      fileCommits: [{ sha: 'c1', parent: 'built', message: 'Repair' }],
      commits: { built: { [FILE]: 'Один.' }, c1: { [FILE]: 'Один, полагоджено.' }, main: { [FILE]: 'Один, змінено.' } },
    }, null, {
      filePath: FILE, buildFiles: () => [{ path: FILE, content: 'Один.' }], mergeFile: (...versions) => mergeByHand('transcript', ...versions),
    });
    localEdit(h.storage, 1, 'x');
    h.engine.notifyEdit();
    await h.engine.flush();
    h.storage.removeItem(RKEY);
    h.engine.notifyEdit();
    await h.engine.flush();
    assert.deepStrictEqual([h.gh.calls.filter((c) => c[0] === 'closePull'), h.engine.getInfo().status], [[], 'synced']);
  });

  describe('and the version the branch has from main', () => {
    // A PR merged by a merge commit or a rebase puts the page's own commits on main.
    const MERGED = [{ sha: 'm2', parent: 'm1', message: OWN }, { sha: 'm1', parent: 'built', message: OWN }];
    const listed = { main: [{ sha: 'm3', parent: 'm2', message: 'Not on the branch' }, ...MERGED] };
    const madeOf = (sha) => ({ sanitize: String, buildFiles: () => [{ path: FILE, content: 'made', asRead: 'read', sha }] });

    it('is what our edits are put into where the page has read another', async () => {
      const onBranch = [{ sha: 'c1', parent: 'm2', message: 'Repair' }, ...MERGED];
      const { content } = await putOver(onBranch, at('m2', 'c1'), { listed, mergeBase: 'm2', ...madeOf('blob_m1') });
      assert.strictEqual(content, '(m2 (read made ((m2 m2 c1) (m2 (m2 m2 c1) m2) m2)) c1)');
    });

    it('changes nothing where the page has read that one', async () => {
      const { content, reads } = await putOver([{ sha: 'c1', parent: 'm2', message: OWN }, ...MERGED], at('m2', 'c1'),
        { listed, mergeBase: 'm2', ...madeOf('blob_m2') });
      assert.deepStrictEqual([content, reads], ['made', ['c1', 'm2']]);
    });

    it('nor where main has deleted its file', async () => {
      assert.strictEqual((await putOver(MERGED, { m2: {} }, { listed, mergeBase: 'm2', ...madeOf('blob_m1') })).content, 'made');
    });

    it('is not asked for again at a later visit, for which a page that is being closed has no time', async () => {
      const over = { fileCommits: MERGED, listed, mergeBase: 'm2', commits: at('m2') }, engineOver = { ...wired, ...madeOf('blob_m2') };
      const first = makeEngine(over, null, engineOver);
      localEdit(first.storage, 1, 'x');
      first.engine.notifyEdit();
      await first.engine.flush();
      const later = makeEngine({ ...over, head: 'commit2' }, null, { ...engineOver, storage: first.storage });
      localEdit(first.storage, 1, 'y');
      later.engine.notifyEdit();
      await later.engine.flush({ keepalive: true });
      assert.deepStrictEqual(later.gh.calls.map((c) => c.slice(0, 2)), [['putFile', syncFilePath(TALK)], ['putFile', FILE]]);
    });

    it('is asked for where the base is from before the page knew of it', async () => {
      const put = [], base = { doc: {}, sha: 'sha_remote1', revision: 1, prNumber: 77, prUrl: 'u', nodeId: 'n', prDraft: true,
        fileShas: { [FILE]: 'blob_m2' }, byHand: [], branch: BRANCH_NAME };
      const h = makeEngine({ fileCommits: MERGED, listed, mergeBase: 'm2', commits: at('m2') }, { [syncBaseKey(TALK)]: JSON.stringify(base) },
        { ...wired, ...madeOf('blob_m1') });
      const { putFile } = h.gh;
      h.gh.putFile = (api, token, opts) => { put.push([opts.path, opts.content]); return putFile(api, token, opts); };
      localEdit(h.storage, 1, 'x');
      h.engine.notifyEdit();
      await h.engine.flush();
      assert.deepStrictEqual(put.at(-1), [FILE, '(read made m2)']);
    });

    it('keeps no PR open once every edit is taken back', async () => {
      const h = makeEngine({ fileCommits: MERGED, listed, mergeBase: 'm2', commits: at('m2') }, null, { ...wired, ...madeOf('blob_m1') });
      localEdit(h.storage, 1, 'x');
      h.engine.notifyEdit();
      await h.engine.flush();
      h.storage.removeItem(RKEY);
      h.engine.notifyEdit();
      await h.engine.flush();
      assert.strictEqual(h.gh.calls.filter((c) => c[0] === 'closePull').length, 1);
    });
  });

  for (const [what, commits] of [['deleted it', { ...at('built'), c1: {} }], ['put one there that was not there before', { built: {}, ...at('c1') }]]) {
    it('puts our file in the place of theirs where somebody has ' + what, async () => {
      assert.strictEqual((await putOver([{ sha: 'c1', parent: 'built', message: 'By hand' }], commits)).content, 'made');
    });
  }

  it('leaves no PR open once every edit is taken back, where it was not on main', async () => {
    const over = { fileCommits: [{ sha: 'c1', parent: 'built', message: 'By hand' }], commits: { built: {}, ...at('c1') } };
    const h = makeEngine(over, null, { ...wired, buildFiles: () => [{ path: FILE, content: 'made', asRead: 'read' }] });
    for (const text of ['x', null]) {
      if (text) localEdit(h.storage, 1, text); else h.storage.removeItem(RKEY);
      h.engine.notifyEdit();
      await h.engine.flush();
    }
    assert.deepStrictEqual([h.gh.calls.filter((c) => c[0] === 'closePull').length, h.engine.getInfo().status], [1, 'idle']);
  });

  it('has to be known before a PR is closed that has no edits any more', async () => {
    const h = makeEngine({}, null, wired), { getMergeBase } = h.gh, closed = [];
    localEdit(h.storage, 1, 'x');
    h.engine.notifyEdit();
    await h.engine.flush();
    h.storage.removeItem(RKEY);
    h.engine.notifyEdit();
    h.gh.getMergeBase = async () => { throw Object.assign(new Error('Bad Gateway'), { status: 502 }); };
    for (const answer of [h.gh.getMergeBase, getMergeBase]) {
      h.gh.getMergeBase = answer;
      await h.engine.flush();
      closed.push([h.gh.calls.filter((c) => c[0] === 'closePull').length, h.engine.getInfo().status]);
    }
    assert.deepStrictEqual(closed, [[0, 'error'], [1, 'idle']]);
  });

  it('keeps the PR open once every edit is taken back, also where main has the file no more', async () => {
    const h = makeEngine({ fileCommits: [{ sha: 'c1', parent: 'built', message: 'Repair' }], commits: { ...at('built', 'c1'), main: {} } }, null, wired);
    for (const text of ['x', null]) {
      if (text) localEdit(h.storage, 1, text); else h.storage.removeItem(RKEY);
      h.engine.notifyEdit();
      await h.engine.flush();
    }
    assert.deepStrictEqual([h.gh.calls.filter((c) => c[0] === 'closePull'), h.engine.getInfo().status], [[], 'synced']);
  });

  it('is nothing where no commit has the file, and ours goes up as a new one', async () => {
    const { engine, gh, storage } = makeEngine({ commits: { built: {} } }, null, wired);
    gh.getFileCommits = async () => [];
    localEdit(storage, 1, 'x');
    engine.notifyEdit();
    await engine.flush();
    assert.deepStrictEqual(gh.calls.filter((c) => c[0] === 'putFile' && c[1] === FILE).map((c) => c[2]), [null]);
  });
});

describe('engine: a push that stopped halfway', () => {
  // The state file goes up first, then the file the PR merges, then the PR is opened.
  const STATE = syncFilePath(TALK);
  const FILE = 'talks/' + TALK + '/transcript_uk.txt';
  const LOST = { message: 'fetch failed' };
  const OURS = { content: remoteDoc({ 1: 'x' }).content.replace('"other"', '"client1"'), sha: 'sha_remote1' };
  const wired = { filePath: FILE, buildFiles: () => [{ path: FILE, content: 'p0\nx' }], mergeFile: (before, made) => made };
  const putsOf = (gh) => gh.calls.filter((c) => c[0] === 'putFile').map((c) => c[1]);

  async function edited(over, engineOver) {
    const made = makeEngine(over, null, Object.assign({}, wired, engineOver));
    await made.engine.pull();
    localEdit(made.storage, 1, 'x');
    made.engine.notifyEdit();
    made.timers.fire(15000);
    await settle();
    return made;
  }

  function reopened({ over, engineOver, ...base } = {}) {
    const entries = { [RKEY]: { marks: {}, edits: { 1: 'x' } } };
    const made = makeEngine(over, {
      [RKEY]: JSON.stringify(entries[RKEY]),
      [syncBaseKey(TALK)]: JSON.stringify({ doc: entries, sha: 'sha_remote1', client: 'client1', madeFrom: 'an older state file',
        revision: 1, prNumber: 77, prUrl: 'https://github.com/x/pull/77', nodeId: 'PR_n77', prDraft: true,
        branch: BRANCH_NAME, ...base }),
    }, Object.assign({}, wired, engineOver));
    made.gh._stateFile = OURS;
    return made;
  }
  const SENT = { madeFrom: 'sha_remote1' };
  const BY_HAND = { sha: 'repair', parent: 'theirs', message: 'Repair' };
  // The last corrected file a page has sent, and the state file that stood beside it.
  const sentWith = (state, ...since) => ({
    fileCommits: [...since, { sha: 'theirs', parent: 'built', message: 'sync: ' + TALK + ' edits' }], commits: { theirs: { [STATE]: state } },
  });
  const type = ({ engine, storage }, idx, text) => { localEdit(storage, idx, text); engine.notifyEdit(); };
  const isSubmission = (c) => ['deleteFile', 'markPullReady'].includes(c[0]);
  const anotherTab = ({ storage }) => makeEngine({ branchGone: true }, {}, Object.assign({}, wired, { storage }));

  it('the connection was lost between the two writes: not synced, and the next push sends the file alone', async () => {
    const { engine, gh } = await edited({ putFails: [null, LOST] });
    assert.deepStrictEqual(putsOf(gh), [STATE, FILE]);
    assert.strictEqual(engine.getInfo().status, 'pending');
    gh.calls.length = 0;
    await engine.flush();
    assert.deepStrictEqual(putsOf(gh), [FILE]);
    assert.strictEqual(engine.getInfo().status, 'synced');
    await engine.flush();
    assert.deepStrictEqual(putsOf(gh), [FILE], 'and once');
  });

  it('coming back to the page does not call it synced, and sends it', async () => {
    const { engine, gh, timers } = await edited({ putFails: [null, LOST] });
    assert.deepStrictEqual(timers.delays(), []);
    await engine.pull(true);
    assert.strictEqual(engine.getInfo().status, 'pending');
    gh.calls.length = 0;
    timers.fire(15000);
    await settle();
    assert.deepStrictEqual(putsOf(gh), [FILE]);
    assert.strictEqual(engine.getInfo().status, 'synced');
  });

  it('nor when only the PR could not be opened', async () => {
    const { engine, gh, timers } = await edited({ pullFails: [{ status: 502, message: 'Bad Gateway' }] });
    await engine.pull(true);
    assert.strictEqual(engine.getInfo().status, 'error');
    gh.calls.length = 0;
    timers.fire(15000);
    await settle();
    assert.deepStrictEqual(putsOf(gh), []);
    assert.strictEqual(engine.getInfo().prNumber, 77);
    assert.strictEqual(engine.getInfo().status, 'synced');
  });

  it('nor opens anew a PR that was closed meanwhile, its branch deleted', async () => {
    const { engine, gh, timers } = await edited({ putFails: [null, LOST] });
    gh._deleteBranch();
    await engine.pull(true);
    gh.calls.length = 0;
    await engine.pull();
    engine.flushSoon();                          // a field losing focus
    assert.deepStrictEqual([engine.getInfo().status, timers.delays()], ['pending', []]);
    await engine.flush();                        // `online`
    await engine.flush({ keepalive: true });     // tab hidden, pagehide
    assert.deepStrictEqual(gh.calls, []);
  });

  for (const [name, look] of [
    ['', (engine) => engine.pull(true)],
    [' and this one has not been looked at since', () => {}],
  ]) {
    it('nor when another tab has found that out' + name, async () => {
      const made = await edited({ putFails: [null, { status: 502, message: 'Bad Gateway' }] });
      const { engine, gh, timers } = made;
      gh._deleteBranch();
      await anotherTab(made).engine.pull(true);
      await look(engine);
      assert.deepStrictEqual(timers.delays(), []);
      gh.calls.length = 0;
      await engine.flush({ keepalive: true });
      assert.deepStrictEqual(gh.calls, []);
      assert.deepStrictEqual([engine.getInfo().status, engine.getInfo().dirty], ['pending', false]);
    });
  }

  it('nor for an edit typed and taken back while the page is finding that out', async () => {
    const made = await edited({ putFails: [null, LOST] });
    const { engine, gh, storage, timers } = made;
    const asTyped = storage.getItem(RKEY);
    gh._deleteBranch();
    atTheNext('getBranchHeadSha', gh, () => { type(made, 2, 'y'); storage.setItem(RKEY, asTyped); engine.notifyEdit(); });
    await engine.pull(true);
    assert.deepStrictEqual([engine.getInfo().status, timers.delays()], ['pending', []]);
  });

  it('but submitting it from a tab that has not heard of that does', async () => {
    const made = reopened();
    const { engine, gh } = made;
    gh._deleteBranch();
    await anotherTab(made).engine.pull(true);
    await engine.finalize();
    const ofThePr = (c) => c[0] === 'createPull' || isSubmission(c);
    assert.deepStrictEqual(putsOf(gh), [STATE, FILE]);
    assert.deepStrictEqual(gh.calls.filter(ofThePr).map((c) => c[0]), ['createPull', 'deleteFile', 'markPullReady']);
  });

  for (const [name, asking, send] of [
    ['', (made) => made, (made) => made],
    [', which sends it on the next visit if closed by then', (made) => made, (made) => {
      made.engine.destroy();
      const next = anotherTab(made);
      return next.engine.attach().then(() => next);
    }],
    [' in another tab', anotherTab, (made) => made.engine.pull(true).then(() => made)],
  ]) {
    it('unless an edit is typed while the page is finding that out' + name, async () => {
      const made = await edited({ putFails: [null, LOST] });
      const page = asking(made);
      made.gh._deleteBranch();
      atTheNext('getBranchHeadSha', page.gh, () => type(made, 2, 'y'));
      await page.engine.pull(true);
      const { engine, gh, timers } = await send(made);
      gh.calls.length = 0;
      timers.fire(15000);
      await settle();
      assert.deepStrictEqual(putsOf(gh), [STATE, FILE]);
      assert.strictEqual(engine.getInfo().status, 'synced');
    });
  }

  it('coming back too soon to ask GitHub again still sends what is due', async () => {
    const { engine, gh, timers } = await edited({ putFails: [LOST] });
    gh.calls.length = 0;
    await engine.pull();
    assert.deepStrictEqual(gh.calls, []);
    timers.fire(15000);
    await settle();
    assert.deepStrictEqual(putsOf(gh), [STATE, FILE]);
  });

  it('coming back does not put off a push that is armed already', async () => {
    const { set, clear } = timerHarness();
    const armed = [];
    const { engine, storage } = makeEngine({}, null, Object.assign({}, wired,
      { setTimeoutFn: (fn, ms) => { armed.push(ms); return set(fn, ms); }, clearTimeoutFn: clear }));
    await engine.pull();
    localEdit(storage, 1, 'x');
    engine.notifyEdit();
    await engine.pull();
    assert.deepStrictEqual(armed, [15000]);
  });

  it('a file that cannot be made yet stays due until it can be', async () => {
    let files = [];
    const { engine, gh } = await edited({}, { buildFiles: () => files });
    assert.deepStrictEqual(putsOf(gh), [STATE]);
    assert.strictEqual(engine.getInfo().status, 'pending');
    files = wired.buildFiles();
    await engine.flush();
    assert.deepStrictEqual(putsOf(gh), [STATE, FILE]);
    assert.strictEqual(engine.getInfo().status, 'synced');
  });

  it('an edit made while the file is on its way is still due after it', async () => {
    const made = makeEngine({}, null, wired);
    type(made, 1, 'x');
    atTheNext('putFile', made.gh, () => atTheNext('putFile', made.gh, () => type(made, 2, 'y')));
    await made.engine.flush();
    assert.strictEqual(made.engine.getInfo().dirty, true);
  });

  for (const [name, how] of [
    ['between the two writes', {}],
    ['before the answer to the first', { doc: {}, sha: 'an older state file', revision: 0, client: 'other' }],
  ]) {
    it('opened again after the page was closed ' + name + ', it sends the file', async () => {
      const { engine, gh, timers, statuses } = reopened(how);
      await engine.attach();
      assert.deepStrictEqual(statuses, ['pending']);
      timers.fire(15000);
      await settle();
      assert.deepStrictEqual(putsOf(gh), [FILE]);
      assert.strictEqual(engine.getInfo().status, 'synced');
    });
  }

  const NO_PR = { prNumber: null, prUrl: null, nodeId: null, prDraft: null };
  const pullsOf = (gh) => gh.calls.filter((c) => c[0] === 'createPull').length;

  it('opened again after the page was closed before the PR was there, it opens the PR', async () => {
    const { engine, gh } = reopened({ ...SENT, ...NO_PR });
    await engine.attach();
    assert.deepStrictEqual([pullsOf(gh), putsOf(gh)], [1, []]);
    assert.deepStrictEqual([engine.getInfo().status, engine.getInfo().prNumber], ['synced', 77]);
  });

  it('and with the file unsent too, once the file can be made', async () => {
    let files = [];
    const { engine, gh, timers } = reopened({ ...NO_PR, engineOver: { buildFiles: () => files } });
    await engine.attach();
    assert.strictEqual(pullsOf(gh), 0);
    files = wired.buildFiles();
    timers.fire(15000);
    await settle();
    assert.deepStrictEqual([pullsOf(gh), putsOf(gh)], [1, [FILE]]);
  });

  it('and where the page that was left has sent the file since', async () => {
    const { engine, gh, storage, timers } = reopened(NO_PR);
    await engine.attach();
    storage.setItem(syncBaseKey(TALK), JSON.stringify({ ...JSON.parse(storage.getItem(syncBaseKey(TALK))), ...SENT }));
    await engine.pull(true);
    assert.strictEqual(pullsOf(gh), 0);
    timers.fire(15000);
    await settle();
    assert.deepStrictEqual([pullsOf(gh), putsOf(gh), engine.getInfo().status], [1, [], 'synced']);
  });

  it('and the next time it is looked at, where it could not ask about the PR as it was opened', async () => {
    const { engine, gh, timers } = reopened({ ...SENT, ...NO_PR });
    atTheNext('findOpenPrByHead', gh, () => { throw LOST; });
    await engine.attach();
    await engine.pull(true);
    timers.fire(15000);
    await settle();
    assert.deepStrictEqual([pullsOf(gh), putsOf(gh), engine.getInfo().status], [1, [], 'synced']);
  });

  for (const [name, how] of [
    ['another device wrote the state file', { client: 'other' }],
    ['the state file is gone', { over: { remote: null } }],
    ['it is open, and only the answer was lost', { over: { existingPr: { number: 77, node_id: 'PR_n77' } } }],
  ]) {
    it('but opens none when ' + name, async () => {
      const { engine, gh } = reopened({ ...SENT, ...NO_PR, ...how });
      await engine.attach();
      assert.deepStrictEqual([pullsOf(gh), putsOf(gh)], [0, []]);
    });
  }

  for (const [name, how] of [
    ['the file was sent', SENT],
    ['another device wrote the state file', { client: 'other' }],
    ['the base is from before it said who wrote the state file', { client: null }],
    ['the engine was not told how to make its file', { engineOver: { buildFiles: undefined } }],
  ]) {
    it('opened again when ' + name + ', it sends nothing and asks nothing more', async () => {
      const { engine, gh, timers } = reopened(how);
      await engine.attach();
      assert.strictEqual(engine.getInfo().status, 'synced');
      assert.deepStrictEqual(timers.delays(), []);
      assert.deepStrictEqual(gh.calls.map((c) => c[0]), ['getFileContent']);
    });
  }

  it('what is typed before the state file goes up goes with it, and once', async () => {
    const made = makeEngine({}, null, wired);
    atTheNext('createRef', made.gh, () => type(made, 2, 'y'));
    type(made, 1, 'x');
    await made.engine.flush();
    assert.deepStrictEqual(made.gh.puts.map((doc) => doc.entries[RKEY].edits), [{ 1: 'x', 2: 'y' }]);
    assert.deepStrictEqual([made.engine.getInfo().status, made.timers.delays()], ['synced', []]);
  });

  it('what is typed as the state file goes up is in the corrected file no sooner than in the state file', async () => {
    const made = makeEngine({}, null, { ...wired, buildFiles: () => [{ path: FILE, content: made.storage.getItem(RKEY) }] });
    const files = [], { putFile } = made.gh;
    made.gh.putFile = (api, token, opts) => { if (opts.path === FILE) files.push(JSON.parse(opts.content).edits); return putFile(api, token, opts); };
    type(made, 1, 'x');
    atTheNext('putFile', made.gh, () => type(made, 1, 'x and more'));
    await made.engine.flush();
    assert.deepStrictEqual([files, made.engine.isToSend()], [[{ 1: 'x' }], true]);
    await made.engine.flush();
    assert.deepStrictEqual([files, made.gh.puts.map((doc) => doc.entries[RKEY].edits)], [[{ 1: 'x' }, { 1: 'x and more' }], [{ 1: 'x' }, { 1: 'x and more' }]]);
  });

  it('what is typed while a file is due goes up in its own state file first', async () => {
    const made = reopened();
    type(made, 2, 'y');
    await made.engine.flush();
    assert.deepStrictEqual(putsOf(made.gh), [STATE, FILE]);
    assert.deepStrictEqual(made.gh.puts[0].entries[RKEY].edits, { 1: 'x', 2: 'y' });
  });

  it('what another tab has sent is not sent again', async () => {
    const one = reopened(SENT);
    const other = makeEngine({}, null, Object.assign({}, wired, { storage: one.storage, gh: one.gh }));
    type(one, 2, 'y');
    await other.engine.flush({ force: true });
    await one.engine.flush();
    assert.deepStrictEqual(putsOf(one.gh), [STATE, FILE]);
  });

  it('nor does an edit put back the base another tab has moved', async () => {
    const one = reopened({ doc: {}, sha: null, prNumber: null, orphaned: true });
    const other = makeEngine({ remote: null }, null, Object.assign({}, wired, { storage: one.storage }));
    type(other, 2, 'y');
    await other.engine.flush();
    const base = one.storage.getItem(syncBaseKey(TALK));
    type(one, 3, 'z');
    assert.strictEqual(one.storage.getItem(syncBaseKey(TALK)), base);
  });

  it('a look taken during a push arms no other', async () => {
    const made = reopened(SENT);
    let armed = null;
    type(made, 2, 'y');
    made.timers.fire(15000);
    atTheNext('putFile', made.gh, async () => { await made.engine.pull(); armed = made.timers.delays(); });
    await settle();
    assert.deepStrictEqual(armed, []);
    assert.deepStrictEqual(made.statuses, ['pending', 'syncing', 'synced']);
  });

  for (const isSubmitted of [false, true]) {
    it('a view left while it was looking says nothing more' + (isSubmitted ? ', a PR submitted meanwhile included' : ''), async () => {
      const { engine, gh, timers, statuses } = await edited({}, { buildFiles: () => [] });
      if (isSubmitted) gh._stateFile = null;
      statuses.length = 0;
      const looking = engine.pull(true);
      engine.destroy();
      await looking;
      assert.deepStrictEqual([statuses, timers.delays()], [[], []]);
    });
  }

  it('a look at a PR submitted from another device repaints nothing', async () => {
    const { engine, statuses } = reopened(Object.assign({ over: { remote: null } }, SENT));
    await engine.pull();
    assert.deepStrictEqual(statuses, []);
  });

  it('nor does one from the page it was corrected on, which was never told', async () => {
    const { engine, gh, statuses } = await edited();
    gh._stateFile = null;
    statuses.length = 0;
    await engine.pull(true);
    assert.deepStrictEqual(statuses, []);
  });

  for (const status of [409, 422]) {
    it('a file refused with ' + status + ' goes over the version there is now', async () => {
      const { engine, gh } = await edited({ putFails: [null, { status }] });
      assert.deepStrictEqual(putsOf(gh), [STATE, FILE, FILE]);
      assert.strictEqual(engine.getInfo().status, 'synced');
    });
  }

  it('one that is refused every time stays due', async () => {
    const { engine, gh } = await edited({ putFails: [null, ...Array(9).fill({ status: 409 })] });
    assert.deepStrictEqual(putsOf(gh), [STATE, FILE, FILE, FILE]);
    assert.deepStrictEqual([engine.getInfo().status, engine.isToSend()], ['error', true]);
  });

  it('one refused while a state file taken down is still being served stays due', async () => {
    let served = null;
    const made = await edited({ remote: () => served, putFails: [null, null, null, { status: 409 }] });
    served = made.gh._stateFile;
    made.storage.removeItem(RKEY);
    made.engine.notifyEdit();
    await made.engine.flush();
    served = { content: OURS.content, sha: 'sha_after_put1' };
    type(made, 1, 'z');
    await made.engine.flush();
    assert.strictEqual(made.engine.getInfo().status, 'pending');
    served = made.gh._stateFile;
    await made.engine.flush();
    assert.deepStrictEqual(putsOf(made.gh), [STATE, FILE, STATE, FILE, FILE]);
  });

  it('the version of the file to replace is asked for as of the state file, which one written after that is newer than', async () => {
    const { gh } = await edited();
    const order = gh.calls.filter((c) => c[0] === 'putFile' || c[1] === FILE || c[0] === 'getMergeBase').map((c) => c.slice(0, 3));
    assert.deepStrictEqual(order, [['putFile', STATE, null], ['getFileCommits', FILE, 'commit1'], ['getFileCommits', FILE, 'main'],
      ['getMergeBase', 'main', 'commit1'], ['getFileContent', FILE, 'built'], ['putFile', FILE, 'fileblob1']]);
  });

  it('a page that is being closed asks for nothing before the state file: it may have time for one request', async () => {
    const { engine, gh, storage } = reopened({ client: 'other' });
    localEdit(storage, 2, 'y');
    engine.notifyEdit();
    await engine.flush({ keepalive: true });
    assert.deepStrictEqual(gh.calls[0], ['putFile', STATE, 'sha_remote1', true]);
  });

  it('a file due to a branch that is gone is not due to the one made anew elsewhere', async () => {
    const { engine, gh } = await edited({}, { buildFiles: () => [] });
    gh._deleteBranch();
    await engine.pull(true);
    await gh.createRef();
    gh._stateFile = remoteDoc({ 1: 'x' });
    await engine.pull(true);
    await engine.flush({ force: true });
    assert.strictEqual(engine.getInfo().status, 'synced');
  });

  it('a submitted PR has no file due', async () => {
    const { engine, gh, timers } = await edited();
    await engine.finalize();
    await engine.flush();
    await engine.pull(true);
    timers.fire(15000);
    await settle();
    assert.strictEqual(engine.getInfo().status, 'ready');
    assert.deepStrictEqual(gh.calls.filter((c) => c[0] === 'convertPullToDraft'), []);
  });

  it('a PR found submitted is not called so while its file is due', async () => {
    const existingPr = { number: 77, html_url: 'https://github.com/x/pull/77', node_id: 'PR_n77', draft: false };
    const { engine } = reopened({ prNumber: null, over: { existingPr } });
    await engine.attach();
    assert.strictEqual(engine.getInfo().status, 'pending');
  });

  it('what is due goes before the PR is submitted', async () => {
    const { engine, gh, statuses } = reopened();
    await engine.finalize();
    assert.deepStrictEqual([...new Set(statuses)], ['syncing', 'ready']);
    const order = gh.calls.filter((c) => ['putFile', 'deleteFile', 'markPullReady'].includes(c[0])).map((c) => c.slice(0, 2));
    assert.deepStrictEqual(order, [['putFile', FILE], ['deleteFile', STATE], ['markPullReady', 'PR_n77']]);
  });

  for (const [name, how, put] of [
    ['one sent here', SENT, []],
    ['one the other device sent', { client: 'other', over: sentWith(OURS, BY_HAND) }, []],
    ['one the other device did not send', { client: 'other', over: sentWith(remoteDoc({}, 1, 'an older state file'), BY_HAND) }, [FILE]],
    ['the first of a branch, not sent by the device that made it', { client: 'other', over: { fileCommits: [BY_HAND] } }, [FILE]],
    ['one sent here that got in ahead of it',
      { client: 'other', fileCommit: 'theirs', over: sentWith(OURS) }, [FILE]],
  ]) {
    it('before the PR is submitted, ' + name + (put.length ? ' is sent' : ' is not sent again'), async () => {
      const { engine, gh } = reopened(how);
      await engine.finalize();
      assert.deepStrictEqual(putsOf(gh), put);
      assert.strictEqual(gh.calls.some((c) => c[0] === 'getFileCommits'), how !== SENT);
      assert.strictEqual(engine.getInfo().status, 'ready');
    });
  }

  it('an answer from before the last push changes nothing as the PR is submitted', async () => {
    const older = remoteDoc({ 1: 'older' }, 1, 'an older state file');
    const { engine, gh, storage } = reopened({ revision: 2, over: { remote: older }, ...SENT });
    await engine.finalize();
    assert.strictEqual(JSON.parse(storage.getItem(RKEY)).edits[1], 'x');
    assert.deepStrictEqual(gh.calls.find((c) => c[0] === 'deleteFile'), ['deleteFile', STATE, BRANCH_NAME, 'sha_remote1']);
  });

  it('nor is it submitted while that cannot be told', async () => {
    const { engine, gh } = reopened({ client: 'other' });
    atTheNext('getFileCommits', gh, () => { throw new Error('Bad Gateway'); });
    await assert.rejects(engine.finalize(), /Bad Gateway/);
    assert.deepStrictEqual(gh.calls.filter(isSubmission), []);
  });

  it('a file made from the state file before the newest is not the one that is to go', async () => {
    let remote = OURS;
    const { engine, gh } = reopened({ over: { remote: () => remote, fileCommits: [{ sha: 'commit1', parent: 'built', message: 'sync: ' + TALK + ' edits' }] } });
    atTheNext('putFile', gh, () => { remote = remoteDoc({ 1: 'x', 2: 'y' }, 2, 'sha_remote2'); return engine.pull(true); });
    await engine.finalize();
    assert.deepStrictEqual(putsOf(gh), [FILE, FILE]);
  });

  it('a PR whose state file is gone already is submitted', async () => {
    const { engine, gh } = reopened({ client: 'other', over: { remote: null } });
    await engine.finalize();
    assert.deepStrictEqual(gh.calls.map((c) => c[0]), ['getFileContent', 'markPullReady']);
  });

  it('a push on its way, of what another tab has typed, goes before the PR is submitted', async () => {
    const { engine, gh, storage } = await edited();
    localEdit(storage, 2, 'y');
    atTheNext('putFile', gh, settle);
    const pushing = engine.flush({ force: true });
    await engine.finalize();
    await pushing;
    assert.deepStrictEqual([gh.puts.at(-1).entries[RKEY].edits, gh._stateFile], [{ 1: 'x', 2: 'y' }, null]);
  });

  it('a PR is not submitted without the correction its view was left with', async () => {
    const made = reopened(SENT);
    atTheNext('getFileCommits', made.gh, () => { made.engine.destroy(); });
    type(made, 2, 'y');
    await assert.rejects(made.engine.finalize(), /was not sent/);
    assert.deepStrictEqual(made.gh.calls.filter(isSubmission), []);
  });

  it('a correction typed while that is being asked goes before the PR is submitted too', async () => {
    const made = reopened({ client: 'other' });
    const { engine, gh } = made;
    atTheNext('getFileCommits', gh, () => type(made, 2, 'y'));
    await engine.finalize();
    const order = gh.calls.filter((c) => ['putFile', 'deleteFile', 'markPullReady'].includes(c[0])).map((c) => c[1]);
    assert.deepStrictEqual(order, [STATE, FILE, STATE, 'PR_n77']);
    assert.deepStrictEqual(gh.puts[0].entries[RKEY].edits, { 1: 'x', 2: 'y' });
  });

  for (const [name, putFails] of [['the file', [null, null, null, LOST]], ['the correction', [null, null, LOST]]]) {
    it('a PR is not submitted while ' + name + ' cannot be sent', async () => {
      const { engine, gh, storage } = await edited({ putFails });
      localEdit(storage, 1, 'xy');
      engine.notifyEdit();
      await assert.rejects(engine.finalize(), /fetch failed/);
      assert.deepStrictEqual(gh.calls.filter(isSubmission), []);
      assert.strictEqual(engine.getInfo().status, 'pending');
      assert.strictEqual(engine.getInfo().prDraft, true);
    });
  }

  it('nor while its last correction, taken back, cannot be withdrawn', async () => {
    const { engine, gh, storage } = await edited({ closePullFails: 502 });
    storage.removeItem(RKEY);
    engine.notifyEdit();
    await assert.rejects(engine.finalize(), /close failed/);
    assert.deepStrictEqual(gh.calls.filter(isSubmission), []);
  });

  it('what is due is not missed behind an edit typed and taken back', async () => {
    const { engine, gh } = reopened();
    engine.notifyEdit();
    await engine.finalize();
    const writes = gh.calls.filter((c) => ['putFile', 'deleteFile'].includes(c[0]));
    assert.deepStrictEqual(writes.map((c) => c[1]), [FILE, STATE]);
  });

  it('a PR is not submitted while the file cannot be made', async () => {
    const { engine, gh } = await edited({}, { buildFiles: () => [] });
    await assert.rejects(engine.finalize(), (e) => e.isFileDue === true);
    assert.deepStrictEqual(gh.calls.filter(isSubmission), []);
    assert.strictEqual(engine.getInfo().status, 'pending');
  });

  it('a file refused while its own state file cannot be read back yet goes out once it can', async () => {
    let made = null, isRead = false;
    made = await edited({ putFails: [null, { status: 409 }], remote: () => (isRead ? made.gh._stateFile : null) });
    isRead = true;
    await made.engine.pull(true);
    made.timers.fire(15000);
    await settle();
    assert.deepStrictEqual(putsOf(made.gh), [STATE, FILE, FILE]);
    assert.strictEqual(made.engine.getInfo().status, 'synced');
  });

  const CLOSED = { prs: [{ number: 77, state: 'closed', merged: false }] };
  const onItsBranch = { prDraft: false, over: Object.assign({ draftFails: 'The PR is closed' }, CLOSED) };

  it('a PR somebody has closed is not submitted, nor sent the file it was due', async () => {
    const { engine, gh } = reopened(onItsBranch);
    await assert.rejects(engine.finalize(), /The PR is closed/);
    assert.deepStrictEqual([putsOf(gh), gh.calls.filter(isSubmission)], [[], []]);
  });

  for (const [where, how, refused] of [
    ['with its branch', { over: CLOSED }, 'getMergeBase'],
    ['and its branch is there', onItsBranch, 'convertPullToDraft'],
  ]) {
    const closed = async () => {
      const made = reopened(how);
      await made.engine.attach();
      if (how !== onItsBranch) made.gh._deleteBranch();
      made.gh.calls.length = 0;
      return made;
    };

    for (const [what, act] of [['a file left unsent', () => {}], ['an edit typed and taken back', (made) => made.engine.notifyEdit()]]) {
      it('a PR somebody has closed ' + where + ' is not opened again by ' + what, async () => {
        const made = await closed();
        act(made);
        made.timers.fire(15000);
        await settle();
        assert.strictEqual(made.engine.getInfo().status, 'pending');
        await made.engine.pull(true);
        made.timers.fire(15000);
        await settle();
        await made.engine.flush();
        assert.deepStrictEqual(putsOf(made.gh), []);
      });
    }

    it('a PR somebody has closed ' + where + ' is opened again by an edit made meanwhile, though the look at it then fails', async () => {
      const made = await closed();
      atTheNext(refused, made.gh, () => {
        type(made, 2, 'y');
        atTheNext('getFileContent', made.gh, () => { throw new Error('Bad Gateway'); });
      });
      made.timers.fire(15000);
      await settle();
      made.timers.fire(15000);
      await settle();
      assert.deepStrictEqual(putsOf(made.gh), [STATE, FILE]);
      assert.strictEqual(made.gh.calls.filter((c) => c[0] === 'createPull').length, 1);
    });
  }
});

describe('engine: finalize + re-draft lifecycle', () => {
  async function bootstrapped(over, engineOver) {
    const made = makeEngine(over, null, engineOver);
    localEdit(made.storage, 1, 'x');
    made.engine.notifyEdit();
    await made.engine.flush();
    return made;
  }
  it('finalize deletes the state file, flips ready and reports the PR', async () => {
    const { engine, gh } = await bootstrapped();
    const pr = await engine.finalize();
    assert.deepStrictEqual(pr, { number: 77, html_url: 'https://github.com/x/pull/77' });
    const del = gh.calls.find((c) => c[0] === 'deleteFile');
    assert.ok(del && del[1] === syncFilePath(TALK) && del[2] === BRANCH_NAME);
    assert.deepStrictEqual(gh.calls.find((c) => c[0] === 'markPullReady'), ['markPullReady', 'PR_n77']);
    const info = engine.getInfo();
    assert.strictEqual(info.status, 'ready');
    assert.strictEqual(info.prDraft, false);
  });
  it('finalize flushes pending edits first', async () => {
    const { engine, gh, storage } = await bootstrapped();
    localEdit(storage, 2, 'останнє');
    engine.notifyEdit();
    await engine.finalize();
    assert.strictEqual(gh.puts.length, 2);
    assert.ok(JSON.stringify(gh.puts[1]).includes('останнє'));
    const seq = gh.calls.map((c) => c[0]);
    assert.ok(seq.indexOf('deleteFile') > seq.lastIndexOf('putFile'), 'delete follows the last push');
  });
  it('announces syncing before the work, so the chip fills the wait', async () => {
    // Finalize is 3-4 sequential calls fired from a dropdown item that closes
    // itself. Without this the chip kept its old tone the whole time and the
    // click looked like it did nothing.
    const { engine, statuses } = await bootstrapped();
    statuses.length = 0;
    const p = engine.finalize();
    assert.strictEqual(statuses[0], 'syncing', 'emitted before the first await');
    await p;
    assert.strictEqual(statuses[statuses.length - 1], 'ready');
  });
  it('restores the previous status when finalize fails, never a stuck spinner', async () => {
    const { engine, statuses } = await bootstrapped({ readyFails: true });
    assert.strictEqual(engine.getInfo().status, 'synced');
    statuses.length = 0;
    await assert.rejects(engine.finalize(), /graphql down/);
    assert.strictEqual(engine.getInfo().status, 'synced', 'not left on syncing');
    assert.strictEqual(statuses[statuses.length - 1], 'synced');
  });
  it('a pull landing mid-finalize neither repaints the chip nor eats the restore', async () => {
    // focus / visibilitychange fire pull(), and tabbing away to GitHub during
    // finalize is the likeliest thing a user does here. Unguarded, pull writes
    // 'synced' over the progress tone, and the failure restore then sees a
    // status it does not recognise and says nothing — leaving the chip claiming
    // "synced" for a PR that was never finalized.
    const { engine, statuses } = await bootstrapped({ readyFails: true });
    const p = engine.finalize();
    statuses.length = 0;
    await engine.pull(true);
    assert.deepStrictEqual(statuses, [], 'the pull repainted nothing');
    assert.strictEqual(engine.getInfo().status, 'syncing');
    await assert.rejects(p, /graphql down/);
    assert.strictEqual(engine.getInfo().status, 'synced');
  });
  it('restores pending, not synced, when an edit landed while finalize ran', async () => {
    const { engine, gh, storage } = await bootstrapped({ readyFails: true });
    const { markPullReady } = gh;
    gh.markPullReady = (...a) => {
      localEdit(storage, 2, 'нове');
      engine.notifyEdit();
      return markPullReady(...a);
    };
    await assert.rejects(engine.finalize(), /graphql down/);
    assert.strictEqual(engine.getInfo().status, 'pending', 'an unflushed edit is not "synced"');
  });
  it('keeps the progress tone across its own pre-flush', async () => {
    // finalize()'s comment claims it owns the chip while it runs. Its own
    // flush writes 'synced' — a green "done" flashing three requests before
    // the work is actually done.
    const { engine, statuses, storage } = await bootstrapped();
    localEdit(storage, 2, 'нове');
    engine.notifyEdit();
    statuses.length = 0;
    await engine.finalize();
    assert.ok(!statuses.slice(0, -1).includes('synced'),
      `no 'synced' before the end, got ${JSON.stringify(statuses)}`);
    assert.strictEqual(statuses[statuses.length - 1], 'ready');
  });

  it('restores a state that is true NOW, not the one it snapshotted', async () => {
    // The pre-flush pushes everything and moves the status on; restoring the
    // status from before it means the chip says "pending" for a talk with
    // nothing pending, and no debounce will ever clear it (dirty is false).
    const { engine, storage } = await bootstrapped({ readyFails: true });
    localEdit(storage, 2, 'нове');
    engine.notifyEdit();
    assert.strictEqual(engine.getInfo().status, 'pending');
    await assert.rejects(engine.finalize(), /graphql down/);
    const inf = engine.getInfo();
    assert.strictEqual(inf.dirty, false, 'the pre-flush pushed it');
    assert.strictEqual(inf.status, 'synced', 'so "pending" would be a lie');
  });

  it('never restores a transient syncing — the chip would spin forever', async () => {
    const { engine, gh, storage } = await bootstrapped({ readyFails: true });
    localEdit(storage, 2, 'нове');
    engine.notifyEdit();
    const inFlight = engine.flush();          // status -> 'syncing'
    assert.strictEqual(engine.getInfo().status, 'syncing');
    const p = engine.finalize();
    await inFlight;
    await assert.rejects(p, /graphql down/);
    assert.notStrictEqual(engine.getInfo().status, 'syncing');
    assert.ok(gh.calls.length > 0);
  });

  it('leaves an error the flush surfaced instead of painting over it', async () => {
    const { engine, storage } = await bootstrapped({
      // null = let the bootstrap push through; the finalize pre-flush is the
      // second put, and that is the one that fails.
      putFails: [null, { status: 500, message: 'Server error' }],
    });
    localEdit(storage, 2, 'нове');
    engine.notifyEdit();
    await assert.rejects(engine.finalize(), /Server error/);
    const inf = engine.getInfo();
    assert.strictEqual(inf.status, 'error', 'the push really did fail');
    assert.ok(inf.error && inf.error.message, 'and still says why');
  });

  it('stays quiet after destroy when the finalize chain SUCCEEDS', async () => {
    // The failure tail guards on `disposed`; the success tail eight lines
    // above did not, so a talk left mid-finalize painted the next talk's chip.
    const { engine, statuses } = await bootstrapped();
    const p = engine.finalize();
    await engine.destroy();
    statuses.length = 0;
    await p;
    assert.deepStrictEqual(statuses, []);
  });

  it('refuses a second finalize while one is already running', async () => {
    const { engine } = await bootstrapped();
    const first = engine.finalize();
    await assert.rejects(engine.finalize(), /already finalizing/);
    await first;
  });

  it('stays quiet after destroy when the finalize chain then fails', async () => {
    // Same contract every other tail in this engine honours: once destroyed,
    // no more status emissions — the chip belongs to whatever view is up now.
    const { engine, statuses } = await bootstrapped({ readyFails: true });
    const p = engine.finalize();
    await engine.destroy();
    statuses.length = 0;
    await assert.rejects(p, /graphql down/);
    assert.deepStrictEqual(statuses, []);
  });
  it('the first edit after finalize re-drafts the PR and recreates the state', async () => {
    const { engine, gh, storage } = await bootstrapped();
    await engine.finalize();
    localEdit(storage, 2, 'нове');
    engine.notifyEdit();
    await engine.flush();
    assert.strictEqual(gh.calls.filter((c) => c[0] === 'convertPullToDraft').length, 1);
    assert.strictEqual(gh.puts.length, 2); // state file re-created
    const info = engine.getInfo();
    assert.strictEqual(info.prDraft, true);
    assert.strictEqual(info.status, 'synced');
  });
});

describe('engine: destroy vs in-flight flush', () => {
  it('destroy() resolves after the in-flight flush and suppresses its tail', async () => {
    let releasePut;
    const putGate = new Promise((res) => { releasePut = res; });
    const { engine, gh, storage } = makeEngine();
    const origPut = gh.putFile;
    gh.putFile = async (...a) => { await putGate; return origPut(...a); };
    localEdit(storage, 1, 'x');
    engine.notifyEdit();
    const flushP = engine.flush();
    await settle(); // flush is now parked on the PUT
    let destroyed = false;
    const destroyP = engine.destroy().then(() => { destroyed = true; });
    await settle();
    assert.strictEqual(destroyed, false, 'destroy must wait for the in-flight flush');
    releasePut();
    await flushP;
    await destroyP;
    assert.strictEqual(destroyed, true);
    // the tail (PR creation) was suppressed by the dispose
    assert.strictEqual(gh.calls.filter((c) => c[0] === 'createPull').length, 0);
  });
});

describe('engine: no-op protection', () => {
  it('never bootstraps a branch/PR when there is nothing to sync', async () => {
    // e.g. a mode toggle marks the state dirty without any real edit —
    // not even a lookup GET is spent on it (attach() covers adoption).
    const { engine, gh } = makeEngine();
    engine.notifyEdit();
    await engine.flush();
    assert.deepStrictEqual(gh.calls, []);
    assert.strictEqual(engine.getInfo().status, 'idle');
  });
  it('skips the PUT when the doc is unchanged since the last push', async () => {
    const { engine, gh, storage } = makeEngine();
    localEdit(storage, 1, 'x');
    engine.notifyEdit();
    await engine.flush();
    assert.strictEqual(gh.puts.length, 1);
    engine.notifyEdit(); // dirty again, but storage did not change
    await engine.flush();
    assert.strictEqual(gh.puts.length, 1);
    assert.strictEqual(engine.getInfo().status, 'synced');
    assert.strictEqual(engine.getInfo().dirty, false);
  });
  it('flush({force}) retries the PR creation after it failed once', async () => {
    const { engine, gh, storage } = makeEngine({ pullFails: [{ status: 500, message: 'boom' }] });
    localEdit(storage, 1, 'x');
    engine.notifyEdit();
    await engine.flush();
    assert.strictEqual(engine.getInfo().status, 'error');
    assert.strictEqual(engine.getInfo().prNumber, null);
    await engine.flush({ force: true });
    assert.strictEqual(gh.puts.length, 1); // state already pushed — no re-PUT
    assert.strictEqual(engine.getInfo().prNumber, 77);
    assert.strictEqual(engine.getInfo().status, 'synced');
  });
});

describe('engine: CAS conflict', () => {
  it('409 -> pull fresh remote, merge, retry with the fresh sha', async () => {
    let after409 = false;
    const { engine, gh, storage, applied } = makeEngine({
      remote: () => (after409 ? remoteDoc({ 9: 'віддалений' }, 3, 'sha_fresh') : null),
      putFails: [{ status: 409, message: 'is at ... but expected' }],
    });
    localEdit(storage, 1, 'локальний');
    engine.notifyEdit();
    const origPut = gh.putFile;
    // flip the remote into existence once the first PUT has conflicted
    gh.putFile = async (...a) => { const p = origPut(...a); after409 = true; return p; };
    await engine.flush();
    assert.strictEqual(gh.puts.length, 2);
    const finalDoc = gh.puts[1];
    assert.strictEqual(finalDoc.entries[RKEY].edits[1], 'локальний');
    assert.strictEqual(finalDoc.entries[RKEY].edits[9], 'віддалений');
    // remote-won items were applied into local storage too
    assert.strictEqual(JSON.parse(storage.getItem(RKEY)).edits[9], 'віддалений');
    assert.strictEqual(applied.length, 1);
    assert.strictEqual(engine.getInfo().status, 'synced');
  });
  it('409 with no state file left, on a branch without a history of it -> made anew, and the next push goes over that one', async () => {
    const { engine, gh, storage } = makeEngine({ putFails: [null, { status: 409 }] });
    for (const i of [1, 2, 3]) {
      if (i === 2) { gh._stateFile = null; gh._versions = []; }
      localEdit(storage, i, 'x');
      engine.notifyEdit();
      await engine.flush();
    }
    const shas = gh.calls.filter((c) => c[0] === 'putFile').map((c) => c[2]);
    assert.deepStrictEqual(shas, [null, 'sha_after_put1', null, 'sha_after_put3']);
  });
  it('persistent 409s end in an error status after 3 attempts', async () => {
    const { engine, gh, storage } = makeEngine({
      remote: () => remoteDoc({ 9: 'r' }, 3, 'sha_fresh'),
      putFails: [{ status: 409 }, { status: 409 }, { status: 409 }],
    });
    localEdit(storage, 1, 'x');
    engine.notifyEdit();
    await engine.flush();
    assert.strictEqual(engine.getInfo().status, 'error');
    assert.strictEqual(gh.puts.length, 3);
  });
});

describe('engine: pull', () => {
  it('adopts remote edits on a clean client without pushing', async () => {
    const { engine, gh, storage, applied, timers } = makeEngine({ remote: remoteDoc({ 5: 'з телефона' }, 2) });
    await engine.pull(true);
    assert.strictEqual(JSON.parse(storage.getItem(RKEY)).edits[5], 'з телефона');
    assert.deepStrictEqual(applied, [[RKEY]]);
    timers.fire(60000);
    await settle();
    assert.strictEqual(gh.puts.length, 0);
    assert.strictEqual(engine.getInfo().status, 'synced');
  });
  it('merges into dirty local state and schedules a re-push', async () => {
    const { engine, gh, storage, timers } = makeEngine({ remote: remoteDoc({ 5: 'з телефона' }, 2) });
    localEdit(storage, 1, 'тут');
    engine.notifyEdit();
    await engine.pull(true);
    timers.fire(15000);
    await settle();
    assert.strictEqual(gh.puts.length, 1);
    assert.deepStrictEqual(gh.puts[0].entries[RKEY].edits, { 1: 'тут', 5: 'з телефона' });
  });
  it('is throttled: a second non-forced pull within 60s is skipped', async () => {
    const { engine, gh } = makeEngine({ remote: remoteDoc({ 5: 'r' }, 2) });
    await engine.pull();
    await engine.pull();
    const gets = gh.calls.filter((c) => c[0] === 'getFileContent');
    assert.strictEqual(gets.length, 1);
  });
  it('drops a response whose GET was overtaken by our own push', async () => {
    const { engine, gh, storage, applied } = makeEngine();
    localEdit(storage, 1, 'перша');
    engine.notifyEdit();
    await engine.flush();
    const realGet = gh.getFileContent;
    let release;
    const held = new Promise((r) => { release = r; });
    gh.getFileContent = async (...args) => { const file = await realGet(...args); await held; return file; };
    const pulling = engine.pull(true);
    gh.getFileContent = realGet;
    localEdit(storage, 1, 'друга');
    engine.notifyEdit();
    await engine.flush();
    release();
    await pulling;
    assert.strictEqual(JSON.parse(storage.getItem(RKEY)).edits[1], 'друга',
      'the pre-push body must not overwrite the edit that was pushed after it');
    assert.deepStrictEqual(applied, []);
    await engine.pull(true);
    assert.strictEqual(JSON.parse(storage.getItem(RKEY)).edits[1], 'друга');
  });
});

// Local edits can leave storage without a notifyEdit: the SPA retires an edit
// once the loaded file already has its text. The engine learns of it from the
// pull that follows, which is the only place local, base and remote meet.
describe('engine: pull notices local state that left the base behind', () => {
  const LIVE = { marks: {}, edits: { 1: 'one', 2: 'two' } };
  function live(localEntry) {
    const init = {
      [syncBaseKey(TALK)]: JSON.stringify({
        doc: { [RKEY]: LIVE }, sha: 'sha_live', revision: 3,
        prNumber: 12, prUrl: 'https://github.com/x/pull/12', nodeId: 'PR_n12', prDraft: true,
        branch: BRANCH_NAME,
      }),
    };
    if (localEntry) init[RKEY] = JSON.stringify(localEntry);
    return init;
  }
  const liveRemote = () => remoteDoc(LIVE.edits, 3, 'sha_live');

  it('an edit retired locally is taken off the live PR by the next push', async () => {
    const { engine, gh, timers } = makeEngine({ remote: liveRemote() },
      live({ marks: {}, edits: { 2: 'two' } }));
    await engine.pull(true);
    assert.strictEqual(engine.getInfo().status, 'pending', 'the PR still carries the retired edit');
    assert.deepStrictEqual(timers.delays(), [15000]);
    timers.fire(15000);
    await settle();
    assert.strictEqual(gh.puts.length, 1);
    assert.deepStrictEqual(gh.puts[0].entries[RKEY].edits, { 2: 'two' });
    assert.strictEqual(engine.getInfo().status, 'synced');
    assert.strictEqual(gh.calls.filter((c) => c[0] === 'createPull').length, 0, 'the PR is kept, not re-created');
  });

  it('every edit retired: the live PR has nothing left to propose and is torn down', async () => {
    const { engine, gh, timers } = makeEngine({ remote: liveRemote() }, live(null));
    await engine.pull(true);
    timers.fire(15000);
    await settle();
    assert.deepStrictEqual(gh.calls.filter((c) => c[0] === 'closePull' || c[0] === 'deleteRef'),
      [['closePull', 12], ['deleteRef', BRANCH_NAME]]);
    assert.strictEqual(gh.puts.length, 0);
    assert.strictEqual(engine.getInfo().status, 'idle');
  });

  it('every edit retired, but another device added one meanwhile: the PR stays for it', async () => {
    const { engine, gh, storage, timers } = makeEngine(
      { remote: remoteDoc({ 1: 'one', 2: 'two', 9: 'з телефона' }, 4, 'sha_newer') }, live(null));
    await engine.pull(true);
    timers.fire(15000);
    await settle();
    assert.deepStrictEqual(JSON.parse(storage.getItem(RKEY)).edits, { 9: 'з телефона' });
    assert.deepStrictEqual(gh.puts.at(-1).entries[RKEY].edits, { 9: 'з телефона' });
    assert.strictEqual(gh.calls.filter((c) => c[0] === 'closePull').length, 0);
  });

  it('local equal to the base arms nothing', async () => {
    const { engine, gh, timers } = makeEngine({ remote: liveRemote() }, live(LIVE));
    await engine.pull(true);
    assert.deepStrictEqual(timers.delays(), []);
    assert.strictEqual(engine.getInfo().status, 'synced');
    assert.strictEqual(gh.puts.length, 0);
  });

  it('does not re-arm over an edit that is already waiting for its push', async () => {
    const { engine, storage, timers } = makeEngine({ remote: liveRemote() }, live(LIVE));
    localEdit(storage, 5, 'five');
    engine.notifyEdit();
    await engine.pull(true);
    assert.deepStrictEqual(timers.delays(), [15000], 'one debounce, the edit\'s own');
    assert.strictEqual(engine.getInfo().status, 'pending');
  });
});

describe('engine: offline + auth failures', () => {
  it('network failure parks the sync as pending and retries cleanly', async () => {
    const { engine, gh, storage } = makeEngine({ putFails: [{ status: undefined, message: 'fetch failed' }] });
    localEdit(storage, 1, 'x');
    engine.notifyEdit();
    await engine.flush();
    assert.strictEqual(engine.getInfo().status, 'pending');
    engine.notifyEdit();
    await engine.flush();
    assert.strictEqual(engine.getInfo().status, 'synced');
    assert.strictEqual(gh.puts.length, 2);
  });
  it('401 surfaces as an auth error', async () => {
    const { engine, storage } = makeEngine({ putFails: [{ status: 401, message: 'Bad credentials' }] });
    localEdit(storage, 1, 'x');
    engine.notifyEdit();
    await engine.flush();
    const info = engine.getInfo();
    assert.strictEqual(info.status, 'error');
    assert.strictEqual(info.error.kind, 'auth');
  });
});

describe('engine: attach', () => {
  it('re-attaches to an existing remote + PR found by head', async () => {
    const { engine, storage, applied } = makeEngine({
      remote: remoteDoc({ 4: 'збережене' }, 6),
      existingPr: { number: 12, html_url: 'https://github.com/x/pull/12', node_id: 'PR_n12', draft: true },
    });
    await engine.attach();
    assert.strictEqual(JSON.parse(storage.getItem(RKEY)).edits[4], 'збережене');
    assert.strictEqual(applied.length, 1);
    const info = engine.getInfo();
    assert.strictEqual(info.prNumber, 12);
    assert.strictEqual(info.prUrl, 'https://github.com/x/pull/12');
  });
  it('uses the cached PR from the base meta without querying /pulls', async () => {
    const baseMeta = {
      doc: {}, sha: 'sha_old', revision: 2,
      prNumber: 12, prUrl: 'https://github.com/x/pull/12', nodeId: 'PR_n12', branch: BRANCH_NAME,
    };
    const { engine, gh } = makeEngine(
      { remote: remoteDoc({ 4: 'v' }, 2, 'sha_old') },
      { [syncBaseKey(TALK)]: JSON.stringify(baseMeta) });
    await engine.attach();
    assert.strictEqual(gh.calls.filter((c) => c[0] === 'findOpenPrByHead').length, 0);
    assert.strictEqual(engine.getInfo().prUrl, 'https://github.com/x/pull/12');
  });
  it('stays idle (chip hidden) when there is no remote and no local edits', async () => {
    const { engine, gh } = makeEngine();
    await engine.attach();
    assert.strictEqual(engine.getInfo().status, 'idle');
    assert.strictEqual(gh.puts.length, 0);
  });
});

describe('migrateLegacyTranscriptDrafts: the sync bases of the shared transcript key', () => {
  const { migrateLegacyTranscriptDrafts } = require('../site/js/edit_sync');
  const UK_KEY = transcriptSyncTarget(TALK, 'uk').editsKey;
  const UK_BASE = syncBaseKey(TALK, 'transcript-uk');
  const draft = (edits) => JSON.stringify({ marks: {}, edits: edits });
  const read = (s, k) => JSON.parse(s.getItem(k));

  it('a base records its file: its entry moves to that language, and the draft is seeded from it', () => {
    const synced = { marks: {}, edits: { 4: 'Синхронізовано.' } };
    const s = memStorage({
      [RKEY]: draft({ 0: 'First paragraph, corrected.' }),
      [UK_BASE]: JSON.stringify({ doc: { [RKEY]: synced }, sha: 'sha1', revision: 3, branch: 'b' }),
    });
    assert.deepStrictEqual(migrateLegacyTranscriptDrafts(TALK, s), { migrated: true, lang: 'en' });
    const base = read(s, UK_BASE);
    assert.deepStrictEqual(base.doc, { [UK_KEY]: synced });
    assert.strictEqual(base.sha, 'sha1');
    assert.deepStrictEqual(read(s, UK_KEY), synced);
    assert.deepStrictEqual(read(s, transcriptSyncTarget(TALK, 'en').editsKey).edits, { 0: 'First paragraph, corrected.' });
  });

  it('an entry written in another language than the base\'s file is neither folded nor seeded there', () => {
    const { foldLegacyEntries } = require('../site/js/edit_sync');
    const EN_KEY = transcriptSyncTarget(TALK, 'en').editsKey;
    const EN_BASE = syncBaseKey(TALK, 'transcript-en');
    const ukDraft = { marks: {}, edits: { 0: 'Перший абзац, виправлений.' } };
    const enBase = JSON.stringify({ doc: { [RKEY]: ukDraft }, sha: 'sha_en' });
    const s = memStorage({
      [RKEY]: JSON.stringify(ukDraft),
      [UK_BASE]: JSON.stringify({ doc: { [RKEY]: ukDraft }, sha: 'sha_uk' }),
      [EN_BASE]: enBase,
    });
    migrateLegacyTranscriptDrafts(TALK, s);
    assert.deepStrictEqual(read(s, UK_KEY).edits, { 0: 'Перший абзац, виправлений.' });
    assert.strictEqual(s.getItem(EN_KEY), null);
    assert.strictEqual(s.getItem(EN_BASE), enBase);
    assert.deepStrictEqual(foldLegacyEntries({ [RKEY]: ukDraft }, [RKEY], EN_KEY, 'en'), { [RKEY]: ukDraft });
  });

  it('a draft placed in the base\'s language is not replaced by the base', () => {
    const s = memStorage({
      [RKEY]: draft({ 4: 'Синхронізовано, і ще правка.' }),
      [UK_BASE]: JSON.stringify({ doc: { [RKEY]: { marks: {}, edits: { 4: 'Синхронізовано.' } } }, sha: 's' }),
    });
    assert.deepStrictEqual(migrateLegacyTranscriptDrafts(TALK, s), { migrated: true, lang: 'uk' });
    assert.deepStrictEqual(read(s, UK_KEY).edits, { 4: 'Синхронізовано, і ще правка.' });
    assert.strictEqual(s.getItem(RKEY), null);
  });

  it('the base of another talk or of a subtitle file is left alone', () => {
    const other = syncBaseKey(TALK, 'video1-uk');
    const value = JSON.stringify({ doc: { [RKEY]: { marks: {}, edits: { 1: 'x' } } }, sha: 's' });
    const s = memStorage({ [other]: value });
    migrateLegacyTranscriptDrafts(TALK, s);
    assert.strictEqual(s.getItem(other), value);
    assert.strictEqual(s.getItem(UK_KEY), null);
  });
});

describe('engine: a transcript state file written before drafts were keyed by language', () => {
  const tr = transcriptSyncTarget(TALK, 'uk');
  const transcriptEngine = (over, storageInit) => makeEngine(over, storageInit, {
    target: tr.slug, entryFilter: tr.filter, editsKey: tr.editsKey, legacyEditsKeys: tr.legacyEditsKeys,
    branch: 'sync/tester/' + TALK + '--' + tr.slug,
  });

  it('its entry is the draft of the language the file is for', async () => {
    const { engine, storage } = transcriptEngine({ remote: remoteDoc({ 2: 'з PR' }) });
    await engine.attach();
    assert.deepStrictEqual(JSON.parse(storage.getItem(tr.editsKey)).edits, { 2: 'з PR' });
    assert.strictEqual(storage.getItem(RKEY), null);
  });

  it('a kept old draft on this device is left as it is', async () => {
    const kept = JSON.stringify({ marks: {}, edits: { 0: 'Перший абзац.', 1: 'Second paragraph.' } });
    const { engine, storage } = transcriptEngine({ remote: remoteDoc({ 2: 'з PR' }) }, { [RKEY]: kept });
    await engine.attach();
    assert.strictEqual(storage.getItem(RKEY), kept);
  });

  it('the next push carries it under the language key only', async () => {
    const { engine, gh, storage } = transcriptEngine({ remote: remoteDoc({ 2: 'з PR' }) });
    await engine.attach();
    const cur = JSON.parse(storage.getItem(tr.editsKey));
    cur.edits[3] = 'нова правка';
    storage.setItem(tr.editsKey, JSON.stringify(cur));
    engine.notifyEdit();
    await engine.flush();
    assert.deepStrictEqual(gh.puts.at(-1).entries, { [tr.editsKey]: { marks: {}, edits: { 2: 'з PR', 3: 'нова правка' } } });
  });
});

describe('engine: target-scoped coexistence', () => {
  // Two engines for the same talk but different targets (a video SRT and the
  // transcript) must each sync only their own keys, to their own state path,
  // without deleting the other target's local edits.
  it('two targets sync independently and never clobber each other', async () => {
    const CK = 'srt_edits_' + TALK + '_video1_uk';
    const srt = srtSyncTarget(TALK, 'video1', 'uk');
    const tr = transcriptSyncTarget(TALK, 'uk');
    const storage = memStorage({
      [CK]: JSON.stringify({ 4: 'sub-edit' }),
      [tr.editsKey]: JSON.stringify({ marks: {}, edits: { 1: 'transcript-edit' } }),
    });
    const shared = {
      api: 'https://api.github.com/repos/sy-tools/sy-subtitles', owner: 'sy-tools',
      token: 'gho_x', login: 'tester', talkId: TALK, base: 'main', storage,
      now: () => 1770000000000, clientId: 'client1',
      isOffline: () => false,
    };
    const ghA = ghStub();
    const ghB = ghStub();
    const tA = timerHarness(); const tB = timerHarness();
    const engA = createSyncEngine(Object.assign({}, shared, {
      gh: ghA, target: srt.slug, entryFilter: srt.filter,
      branch: 'sync/tester/' + TALK + '--' + srt.slug,
      setTimeoutFn: tA.set.bind(tA), clearTimeoutFn: tA.clear.bind(tA),
    }));
    const engB = createSyncEngine(Object.assign({}, shared, {
      gh: ghB, target: tr.slug, entryFilter: tr.filter,
      branch: 'sync/tester/' + TALK + '--' + tr.slug,
      setTimeoutFn: tB.set.bind(tB), clearTimeoutFn: tB.clear.bind(tB),
    }));

    engA.notifyEdit(); await engA.flush(); await settle();
    engB.notifyEdit(); await engB.flush(); await settle();

    // Each engine wrote to its OWN state path.
    assert.ok(ghA.calls.some((c) => c[0] === 'putFile' && c[1] === '.review-sync/' + TALK + '/video1-uk.json'));
    assert.ok(ghB.calls.some((c) => c[0] === 'putFile' && c[1] === '.review-sync/' + TALK + '/transcript-uk.json'));
    // Each doc carries ONLY its own target's entry.
    assert.deepStrictEqual(Object.keys(ghA.puts[0].entries), [CK]);
    assert.deepStrictEqual(Object.keys(ghB.puts[0].entries), [tr.editsKey]);
    // Neither engine deleted the other's local edit.
    assert.ok(storage.getItem(CK));
    assert.ok(storage.getItem(tr.editsKey));
    // Base metas are stored under distinct target-scoped keys.
    assert.ok(storage.getItem(syncBaseKey(TALK, srt.slug)));
    assert.ok(storage.getItem(syncBaseKey(TALK, tr.slug)));
    assert.strictEqual(storage.getItem(syncBaseKey(TALK)), null);
  });
});

// --- File-content hygiene ------------------------------------------------------
//
// Collaborators still hold edits containing NBSP in localStorage from before the
// input fields were fixed; this is the last gate before the bytes reach GitHub.
// Invisible characters ONLY -- `content` is a whole rebuilt file, so the
// field-level rule would collapse its newlines and destroy the SRT.
const { mergeByHand } = require('../site/js/file_merge');

describe('engine: rebuilt file hygiene', () => {
  const SRT_PATH = 'talks/' + TALK + '/video1/final/uk.srt';

  // gh.putFile is resolved on the stub at call time, so wrapping it after
  // construction captures exactly what the engine sends.
  function capturePuts(engineOver, over) {
    const h = makeEngine(over, undefined, engineOver);
    const seen = [];
    const origPut = h.gh.putFile;
    h.gh.putFile = async (api, token, opts) => { seen.push(opts); return origPut(api, token, opts); };
    return Object.assign({ seen }, h);
  }

  async function pushOnce(h) {
    localEdit(h.storage, 1, 'а');
    h.engine.notifyEdit();
    h.timers.fire(15000);
    await settle();
  }

  it('strips invisible characters from rebuilt files before putFile', async () => {
    const dirty = '1\n00:00:01,000 --> 00:00:02,000\nПривіт\u00a0світ\u200b\n\n';
    const h = capturePuts({
      buildFiles: () => [{ path: SRT_PATH, content: dirty }],
      sanitize: sanitizeInvisible,
    });
    await pushOnce(h);

    const srt = h.seen.filter((o) => o.path === SRT_PATH);
    assert.strictEqual(srt.length, 1, 'the rebuilt SRT was not pushed');
    assert.ok(!srt[0].content.includes('\u00a0'), 'NBSP reached putFile');
    assert.ok(!srt[0].content.includes('\u200b'), 'ZWSP reached putFile');
    assert.ok(srt[0].content.includes('Привіт світ'), 'NBSP was deleted instead of folded to a space');
    assert.ok(
      srt[0].content.includes('00:00:01,000 --> 00:00:02,000'),
      'SRT line structure was destroyed -- the field-level rule was applied by mistake',
    );
  });

  const srt = (text) => '1\n00:00:01,000 --> 00:00:02,000\n' + text + '\n\n';

  it('takes none that the page has read for a correction, which would stand over what main has changed since', async () => {
    const asRead = srt('Привіт\u200b');
    const h = capturePuts({
      filePath: SRT_PATH, buildFiles: () => [{ path: SRT_PATH, content: asRead, asRead, sha: 'read' }],
      sanitize: sanitizeInvisible, mergeFile: (...versions) => mergeByHand('srt', ...versions),
    }, { commits: { built: { [SRT_PATH]: srt('Привіт, світе') } } });
    await pushOnce(h);
    assert.strictEqual(h.seen.find((o) => o.path === SRT_PATH).content, srt('Привіт, світе'));
  });

  it('strips them from what somebody has typed in the file by hand, too', async () => {
    const h = capturePuts({
      filePath: SRT_PATH, buildFiles: () => [{ path: SRT_PATH, content: srt('Привіт') }],
      sanitize: sanitizeInvisible, mergeFile: (...versions) => mergeByHand('srt', ...versions),
    }, {
      fileCommits: [{ sha: 'repair', parent: 'built', message: 'Repair' }],
      commits: { built: { [SRT_PATH]: srt('Привіт') }, repair: { [SRT_PATH]: srt('Привіт,\u00a0світе\u200b') } },
    });
    await pushOnce(h);
    assert.strictEqual(h.seen.find((o) => o.path === SRT_PATH).content, srt('Привіт, світе'));
  });

  it('passes content through unchanged when no sanitizer is wired', async () => {
    // edit_sync.js must stay loadable in a context that never pulls the twin in.
    const content = '1\n00:00:01,000 --> 00:00:02,000\nplain\n\n';
    const h = capturePuts({ buildFiles: () => [{ path: SRT_PATH, content: content }] });
    await pushOnce(h);

    const srt = h.seen.filter((o) => o.path === SRT_PATH);
    assert.strictEqual(srt.length, 1);
    assert.strictEqual(srt[0].content, content);
  });
});


// --- index.html wiring -----------------------------------------------------
//
// The engine-side hygiene tests above inject `sanitize` themselves, so the
// one line in index.html that actually wires sanitizeInvisible into
// ensureEditSync could be deleted with every test green. Pin the wiring the
// way test_spa_cache.js pins the stylesheet links: by reading the source.
describe('index.html wiring', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const html = pageWithOwnCode();

  it('tells the sync engine which file its target commits', () => {
    assert.match(html, /filePath:\s*tgt\.filePath/);
  });

  it('tells the sync engine how to read that file back: the entry it indexes, and its parser', () => {
    assert.match(html, /editsKey:\s*tgt\.editsKey/);
    assert.match(html, /parseFile:\s*syncFileTexts\(tgt\.fileKind\)/);
  });

  it('passes sanitizeInvisible into the sync engine', () => {
    assert.match(html, /sanitize:\s*sanitizeInvisible/);
  });

  it('shares no top-level function name with edit_store.js (one global scope: the later script wins)', () => {
    const topLevel = (file) => new Set(
      [...fs.readFileSync(path.join(__dirname, '..', 'site', 'js', file), 'utf8')
        .matchAll(/^function\s+([\w$]+)\s*\(/gm)].map((m) => m[1]));
    const store = topLevel('edit_store.js');
    assert.deepStrictEqual([...topLevel('edit_sync.js')].filter((name) => store.has(name)), []);
  });

  it('loads text_sanitize.js before the inline app code that calls it', () => {
    const tag = html.indexOf('src="js/text_sanitize.js"');
    assert.notStrictEqual(tag, -1, 'text_sanitize.js script tag missing');
  });
});
