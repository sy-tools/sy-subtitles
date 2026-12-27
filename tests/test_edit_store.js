const { describe, it } = require('node:test');
const assert = require('node:assert');
const {
  srtEditsKey, backupKeyFor, displacedKeyFor,
  loadSrtEdits, saveSrtEdits,
  mapRowsToBlockIdx, splitReviewRowEdits, mergeReviewEditsIntoCanonical,
  loadPreviewLangEdits, loadReviewRowEdits,
  migratePreviewEdits, migrateReviewSrtEdits,
} = require('../site/js/edit_store');

const TALK = '1979-09-27_Shri-Kundalini-Shakti-And-Shri-Jesus-Bombay';
const VIDEO = 'video1';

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

// Storage whose writes start failing after `okWrites` successful setItem calls
// (models a quota error mid-migration).
function throwingStorage(init, okWrites) {
  const s = memStorage(init);
  let writes = 0;
  const orig = s.setItem.bind(s);
  s.setItem = (k, v) => {
    if (writes >= okWrites) throw new Error('QuotaExceededError');
    writes += 1;
    orig(k, v);
  };
  return s;
}

const PREVIEW_KEY = 'preview_' + TALK + '_' + VIDEO;
const LEGACY_SRT_KEY = 'review_srt_' + TALK + '_' + VIDEO + '_en_uk';
const CANON_UK = srtEditsKey(TALK, VIDEO, 'uk');

describe('keys', () => {
  it('srtEditsKey / backupKeyFor / displacedKeyFor formats', () => {
    assert.strictEqual(CANON_UK, 'srt_edits_' + TALK + '_' + VIDEO + '_uk');
    assert.strictEqual(backupKeyFor(PREVIEW_KEY), 'sy_backup_v1_' + PREVIEW_KEY);
    assert.strictEqual(displacedKeyFor(CANON_UK), 'sy_backup_v1_displaced_' + CANON_UK);
  });
});

describe('loadSrtEdits / saveSrtEdits', () => {
  it('round-trips a block-indexed map', () => {
    const storage = memStorage();
    saveSrtEdits(TALK, VIDEO, 'uk', { 4: 'привіт', 7: 'світ' }, storage);
    assert.deepStrictEqual(loadSrtEdits(TALK, VIDEO, 'uk', storage), { 4: 'привіт', 7: 'світ' });
  });
  it('saving an empty map removes the key', () => {
    const storage = memStorage({ [CANON_UK]: JSON.stringify({ 1: 'x' }) });
    saveSrtEdits(TALK, VIDEO, 'uk', {}, storage);
    assert.strictEqual(storage.getItem(CANON_UK), null);
  });
  it('load tolerates missing key and unparseable/junk values', () => {
    const storage = memStorage({ [srtEditsKey(TALK, VIDEO, 'en')]: 'not json' });
    assert.deepStrictEqual(loadSrtEdits(TALK, VIDEO, 'uk', storage), {});
    assert.deepStrictEqual(loadSrtEdits(TALK, VIDEO, 'en', storage), {});
  });
  it('load keeps only string values', () => {
    const storage = memStorage({ [CANON_UK]: JSON.stringify({ 1: 'ok', 2: 5, 3: { nested: true } }) });
    assert.deepStrictEqual(loadSrtEdits(TALK, VIDEO, 'uk', storage), { 1: 'ok' });
  });
});

describe('mapRowsToBlockIdx', () => {
  it('maps rows to uk block positions by object identity; null uk -> -1', () => {
    const b0 = { startMs: 0, endMs: 1000, text: 'a' };
    const b1 = { startMs: 1000, endMs: 2000, text: 'b' };
    const rows = [
      { en: null, uk: b0 },
      { en: null, uk: null },
      { en: null, uk: b1 },
      { en: null, uk: b1 }, // spanning: same block on two rows
    ];
    assert.deepStrictEqual(mapRowsToBlockIdx(rows, [b0, b1]), [0, -1, 1, 1]);
  });
  it('handles empty inputs', () => {
    assert.deepStrictEqual(mapRowsToBlockIdx([], []), []);
    assert.deepStrictEqual(mapRowsToBlockIdx(null, null), []);
  });
});

describe('splitReviewRowEdits', () => {
  it('splits row edits into canonical (block-keyed) and legacy (unmappable rows)', () => {
    const split = splitReviewRowEdits({ 0: 'A', 1: 'B', 2: 'C' }, [3, -1, 5]);
    assert.deepStrictEqual(split.canonical, { 3: 'A', 5: 'C' });
    assert.deepStrictEqual(split.legacy, { 1: 'B' });
  });
  it('first row wins when two rows map to the same block', () => {
    const split = splitReviewRowEdits({ 0: 'first', 1: 'second' }, [2, 2]);
    assert.deepStrictEqual(split.canonical, { 2: 'first' });
    assert.deepStrictEqual(split.legacy, {});
  });
});

describe('mergeReviewEditsIntoCanonical', () => {
  it('preserves canonical blocks that have no row in this view', () => {
    // block 5 was edited in preview and maps to NO aligned row here.
    const existing = { 3: 'old-3', 5: 'preview-only' };
    const merged = mergeReviewEditsIntoCanonical(existing, { 0: 'edited-3' }, [3, -1]);
    assert.deepStrictEqual(merged, { 3: 'edited-3', 5: 'preview-only' });
  });
  it('a reverted row deletes only its own block, never an unmapped one', () => {
    const existing = { 3: 'x', 5: 'preview-only' };
    // rowToBlock says row 0 -> block 3, but rowEdits is empty (reverted).
    const merged = mergeReviewEditsIntoCanonical(existing, {}, [3]);
    assert.deepStrictEqual(merged, { 5: 'preview-only' });
  });
  it('spanning rows (same block twice): first row wins, block kept once', () => {
    const merged = mergeReviewEditsIntoCanonical({}, { 0: 'first', 1: 'second' }, [2, 2]);
    assert.deepStrictEqual(merged, { 2: 'first' });
  });
  it('empty everything yields an empty map', () => {
    assert.deepStrictEqual(mergeReviewEditsIntoCanonical({}, {}, []), {});
    assert.deepStrictEqual(mergeReviewEditsIntoCanonical(null, null, null), {});
  });
});

describe('loadPreviewLangEdits', () => {
  it('reads canonical edits for the lang', () => {
    const storage = memStorage({ [CANON_UK]: JSON.stringify({ 2: 'к' }) });
    assert.deepStrictEqual(loadPreviewLangEdits(TALK, VIDEO, 'uk', storage), { 2: 'к' });
  });
  it('dual-read: legacy preview leftovers show through, canonical wins on overlap', () => {
    const storage = memStorage({
      [CANON_UK]: JSON.stringify({ 2: 'canonical' }),
      [PREVIEW_KEY]: JSON.stringify({ mode: 'edit', markers: [], edits: { uk: { 2: 'legacy', 9: 'left-behind' } } }),
    });
    assert.deepStrictEqual(loadPreviewLangEdits(TALK, VIDEO, 'uk', storage),
      { 2: 'canonical', 9: 'left-behind' });
  });
});

describe('loadReviewRowEdits', () => {
  it('puts the edit of a block that spans rows on the first of them, the one with the cell', () => {
    const storage = memStorage({ [CANON_UK]: JSON.stringify({ 5: 'текст' }) });
    const rowEdits = loadReviewRowEdits(TALK, VIDEO, 'en', 'uk', [4, 5, 5, -1], storage);
    assert.deepStrictEqual(rowEdits, { 1: 'текст' });
  });
  it('an edit of such a block taken back in its cell leaves the store', () => {
    const storage = memStorage({ [CANON_UK]: JSON.stringify({ 5: 'текст', 7: 'інша' }) });
    const rowToBlock = [4, 5, 5, 7];
    const rowEdits = loadReviewRowEdits(TALK, VIDEO, 'en', 'uk', rowToBlock, storage);
    delete rowEdits[1];
    const canonical = loadSrtEdits(TALK, VIDEO, 'uk', storage);
    assert.deepStrictEqual(mergeReviewEditsIntoCanonical(canonical, rowEdits, rowToBlock), { 7: 'інша' });
  });
  it('leaves out the edit of a block that has no row in this view', () => {
    const storage = memStorage({ [CANON_UK]: JSON.stringify({ 5: 'текст', 9: 'без рядка' }) });
    assert.deepStrictEqual(loadReviewRowEdits(TALK, VIDEO, 'en', 'uk', [4, 5, -1], storage), { 1: 'текст' });
  });
  it('dual-read: legacy row edits show for rows without a canonical value', () => {
    const storage = memStorage({
      [CANON_UK]: JSON.stringify({ 5: 'canon' }),
      [LEGACY_SRT_KEY]: JSON.stringify({ marks: {}, edits: { 0: 'stale', 2: 'unmappable' } }),
    });
    const rowEdits = loadReviewRowEdits(TALK, VIDEO, 'en', 'uk', [5, -1, -1], storage);
    assert.deepStrictEqual(rowEdits, { 0: 'canon', 2: 'unmappable' });
  });
});

describe('migratePreviewEdits', () => {
  const legacyRaw = JSON.stringify({
    mode: 'edit',
    markers: [{ time: 3, text: 'note' }],
    edits: { uk: { 4: 'ук-правка' }, en: { 1: 'en fix' } },
  });

  it('moves per-lang edits to canonical keys, keeps mode/markers, writes exact backup', () => {
    const storage = memStorage({ [PREVIEW_KEY]: legacyRaw });
    const rep = migratePreviewEdits(TALK, VIDEO, storage);
    assert.strictEqual(rep.migrated, true);
    assert.deepStrictEqual(loadSrtEdits(TALK, VIDEO, 'uk', storage), { 4: 'ук-правка' });
    assert.deepStrictEqual(loadSrtEdits(TALK, VIDEO, 'en', storage), { 1: 'en fix' });
    // backup is the byte-exact pre-migration value, never auto-deleted
    assert.strictEqual(storage.getItem(backupKeyFor(PREVIEW_KEY)), legacyRaw);
    // preview state keeps mode/markers but carries no edits any more
    const state = JSON.parse(storage.getItem(PREVIEW_KEY));
    assert.strictEqual(state.mode, 'edit');
    assert.deepStrictEqual(state.markers, [{ time: 3, text: 'note' }]);
    assert.deepStrictEqual(state.edits, {});
  });

  it('is idempotent: a second run is a no-op and keeps the original backup', () => {
    const storage = memStorage({ [PREVIEW_KEY]: legacyRaw });
    migratePreviewEdits(TALK, VIDEO, storage);
    const backupAfterFirst = storage.getItem(backupKeyFor(PREVIEW_KEY));
    const rep2 = migratePreviewEdits(TALK, VIDEO, storage);
    assert.strictEqual(rep2.migrated, false);
    assert.strictEqual(storage.getItem(backupKeyFor(PREVIEW_KEY)), backupAfterFirst);
    assert.deepStrictEqual(loadSrtEdits(TALK, VIDEO, 'uk', storage), { 4: 'ук-правка' });
  });

  it('existing canonical value wins on conflict (legacy copy survives in backup AND displaced)', () => {
    const storage = memStorage({
      [PREVIEW_KEY]: legacyRaw,
      [CANON_UK]: JSON.stringify({ 4: 'новіша правка' }),
    });
    migratePreviewEdits(TALK, VIDEO, storage);
    assert.deepStrictEqual(loadSrtEdits(TALK, VIDEO, 'uk', storage), { 4: 'новіша правка' });
    assert.strictEqual(storage.getItem(backupKeyFor(PREVIEW_KEY)), legacyRaw);
    // symmetric with the review-wins case: the superseded preview value is also
    // recorded under the displaced key (not only in the raw preview backup).
    assert.deepStrictEqual(JSON.parse(storage.getItem(displacedKeyFor(CANON_UK))), { 4: 'ук-правка' });
  });

  it('no edits -> no-op, no backup written', () => {
    const storage = memStorage({
      [PREVIEW_KEY]: JSON.stringify({ mode: 'marker', markers: [{ time: 1, text: '' }], edits: {} }),
    });
    const rep = migratePreviewEdits(TALK, VIDEO, storage);
    assert.strictEqual(rep.migrated, false);
    assert.strictEqual(storage.getItem(backupKeyFor(PREVIEW_KEY)), null);
  });

  it('a throwing storage loses nothing: legacy stays intact, reports failure', () => {
    const storage = throwingStorage({ [PREVIEW_KEY]: legacyRaw }, 0);
    const rep = migratePreviewEdits(TALK, VIDEO, storage);
    assert.strictEqual(rep.migrated, false);
    assert.ok(rep.error);
    assert.strictEqual(storage.getItem(PREVIEW_KEY), legacyRaw);
    // dual-read still surfaces the edits even though migration failed
    assert.deepStrictEqual(loadPreviewLangEdits(TALK, VIDEO, 'uk', storage), { 4: 'ук-правка' });
  });

  it('a mid-migration failure (partial canonical write) is retried safely', () => {
    // 2 writes succeed (backup + uk canonical), then the en canonical throws.
    const storage = throwingStorage({ [PREVIEW_KEY]: legacyRaw }, 2);
    const rep = migratePreviewEdits(TALK, VIDEO, storage);
    assert.strictEqual(rep.migrated, false);
    assert.strictEqual(storage.getItem(PREVIEW_KEY), legacyRaw); // legacy untouched
    // retry on a healthy storage completes the move
    const rep2 = migratePreviewEdits(TALK, VIDEO, storage.healed ? storage : (() => {
      const s = memStorage();
      for (let i = 0; i < storage.length; i++) { const k = storage.key(i); s.setItem(k, storage.getItem(k)); }
      return s;
    })());
    assert.strictEqual(rep2.migrated, true);
  });
});

describe('migrateReviewSrtEdits', () => {
  const legacyRaw = JSON.stringify({
    marks: { 1: 'коментар' },
    edits: { 0: 'правка-0', 1: 'непереносима', 2: 'правка-2' },
  });
  const ROW_TO_BLOCK = [3, -1, 5];

  it('moves mappable row edits to canonical; marks and unmappable edits stay in legacy', () => {
    const storage = memStorage({ [LEGACY_SRT_KEY]: legacyRaw });
    const rep = migrateReviewSrtEdits(TALK, VIDEO, 'en', 'uk', ROW_TO_BLOCK, storage);
    assert.strictEqual(rep.migrated, true);
    assert.strictEqual(rep.moved, 2);
    assert.strictEqual(rep.unmappable, 1);
    assert.deepStrictEqual(loadSrtEdits(TALK, VIDEO, 'uk', storage), { 3: 'правка-0', 5: 'правка-2' });
    const legacy = JSON.parse(storage.getItem(LEGACY_SRT_KEY));
    assert.deepStrictEqual(legacy.marks, { 1: 'коментар' });
    assert.deepStrictEqual(legacy.edits, { 1: 'непереносима' });
    assert.strictEqual(storage.getItem(backupKeyFor(LEGACY_SRT_KEY)), legacyRaw);
  });

  it('review value wins over canonical; the displaced value is preserved', () => {
    const storage = memStorage({
      [LEGACY_SRT_KEY]: legacyRaw,
      [CANON_UK]: JSON.stringify({ 3: 'з превю' }),
    });
    migrateReviewSrtEdits(TALK, VIDEO, 'en', 'uk', ROW_TO_BLOCK, storage);
    assert.deepStrictEqual(loadSrtEdits(TALK, VIDEO, 'uk', storage), { 3: 'правка-0', 5: 'правка-2' });
    const displaced = JSON.parse(storage.getItem(displacedKeyFor(CANON_UK)));
    assert.deepStrictEqual(displaced, { 3: 'з превю' });
  });

  it('removes the legacy key entirely when nothing is left in it', () => {
    const storage = memStorage({
      [LEGACY_SRT_KEY]: JSON.stringify({ marks: {}, edits: { 0: 'a' } }),
    });
    migrateReviewSrtEdits(TALK, VIDEO, 'en', 'uk', [7], storage);
    assert.strictEqual(storage.getItem(LEGACY_SRT_KEY), null);
    assert.deepStrictEqual(loadSrtEdits(TALK, VIDEO, 'uk', storage), { 7: 'a' });
  });

  it('is idempotent: a second run with the same rows is a no-op', () => {
    const storage = memStorage({ [LEGACY_SRT_KEY]: legacyRaw });
    migrateReviewSrtEdits(TALK, VIDEO, 'en', 'uk', ROW_TO_BLOCK, storage);
    const rep2 = migrateReviewSrtEdits(TALK, VIDEO, 'en', 'uk', ROW_TO_BLOCK, storage);
    assert.strictEqual(rep2.migrated, false);
    assert.deepStrictEqual(loadSrtEdits(TALK, VIDEO, 'uk', storage), { 3: 'правка-0', 5: 'правка-2' });
  });

  it('duplicate rows on one block: first row wins, the loser survives in backup only', () => {
    const raw = JSON.stringify({ marks: {}, edits: { 0: 'перший', 1: 'другий' } });
    const storage = memStorage({ [LEGACY_SRT_KEY]: raw });
    migrateReviewSrtEdits(TALK, VIDEO, 'en', 'uk', [2, 2], storage);
    assert.deepStrictEqual(loadSrtEdits(TALK, VIDEO, 'uk', storage), { 2: 'перший' });
    assert.strictEqual(storage.getItem(LEGACY_SRT_KEY), null);
    assert.strictEqual(storage.getItem(backupKeyFor(LEGACY_SRT_KEY)), raw);
  });

  it('a throwing storage loses nothing: legacy intact, dual-read still works', () => {
    const storage = throwingStorage({ [LEGACY_SRT_KEY]: legacyRaw }, 0);
    const rep = migrateReviewSrtEdits(TALK, VIDEO, 'en', 'uk', ROW_TO_BLOCK, storage);
    assert.strictEqual(rep.migrated, false);
    assert.ok(rep.error);
    assert.strictEqual(storage.getItem(LEGACY_SRT_KEY), legacyRaw);
    const rowEdits = loadReviewRowEdits(TALK, VIDEO, 'en', 'uk', ROW_TO_BLOCK, storage);
    assert.deepStrictEqual(rowEdits, { 0: 'правка-0', 1: 'непереносима', 2: 'правка-2' });
  });
});

describe('cross-mode consolidation (preview <-> review)', () => {
  it('either migration order converges with review winning; every value survives somewhere', () => {
    const previewRaw = JSON.stringify({ mode: 'edit', markers: [], edits: { uk: { 3: 'превю' } } });
    const reviewRaw = JSON.stringify({ marks: {}, edits: { 0: 'ревю' } });

    // order A: preview first, then review
    const a = memStorage({ [PREVIEW_KEY]: previewRaw, [LEGACY_SRT_KEY]: reviewRaw });
    migratePreviewEdits(TALK, VIDEO, a);
    migrateReviewSrtEdits(TALK, VIDEO, 'en', 'uk', [3], a);
    assert.deepStrictEqual(loadSrtEdits(TALK, VIDEO, 'uk', a), { 3: 'ревю' });
    assert.strictEqual(a.getItem(backupKeyFor(PREVIEW_KEY)), previewRaw);
    assert.deepStrictEqual(JSON.parse(a.getItem(displacedKeyFor(CANON_UK))), { 3: 'превю' });

    // order B: review first, then preview
    const b = memStorage({ [PREVIEW_KEY]: previewRaw, [LEGACY_SRT_KEY]: reviewRaw });
    migrateReviewSrtEdits(TALK, VIDEO, 'en', 'uk', [3], b);
    migratePreviewEdits(TALK, VIDEO, b);
    assert.deepStrictEqual(loadSrtEdits(TALK, VIDEO, 'uk', b), { 3: 'ревю' });
    assert.strictEqual(b.getItem(backupKeyFor(PREVIEW_KEY)), previewRaw);
  });
});

describe('retireLandedEdits (an edit whose text the loaded file already has)', () => {
  const { retireLandedEdits } = require('../site/js/edit_store');
  const BLOCKS = [{ text: 'нуль' }, { text: 'один' }, { text: 'два' }];

  it('drops the edits equal to the block text and keeps the rest', () => {
    const res = retireLandedEdits({ 0: 'нуль', 1: 'ОДИН, змінено', 2: 'два' }, BLOCKS);
    assert.deepStrictEqual(res.kept, { 1: 'ОДИН, змінено' });
    assert.deepStrictEqual(res.retired, { 0: 'нуль', 2: 'два' });
  });

  it('compares the exact text: whitespace or case is a real difference', () => {
    const res = retireLandedEdits({ 0: 'нуль ', 1: 'Один' }, BLOCKS);
    assert.deepStrictEqual(res.kept, { 0: 'нуль ', 1: 'Один' });
    assert.deepStrictEqual(res.retired, {});
  });

  it('reads both sides as the push writes them: invisible characters are no difference', () => {
    // The push strips them from the whole file, so such an edit proposes nothing.
    const res = retireLandedEdits({ 0: 'ну\u00adль\u200b', 1: 'один', 2: 'д\u00a0ва' },
      [{ text: 'нуль' }, { text: 'о\u200bдин' }, { text: 'д ва' }]);
    assert.deepStrictEqual(res.kept, {});
    assert.deepStrictEqual(res.retired, { 0: 'ну\u00adль\u200b', 1: 'один', 2: 'д\u00a0ва' });
  });

  it('a placeholder holding invisible characters is still told by its stored text', () => {
    const res = retireLandedEdits({ 0: 'д\u00a0ва' }, [{ text: 'д ва' }], { 0: 'д\u00a0ва' });
    assert.deepStrictEqual(res.kept, { 0: 'д\u00a0ва' });
  });

  it('keeps an edit whose block is not in the file (nothing to compare it with)', () => {
    const res = retireLandedEdits({ 7: 'два', 2: 'два' }, BLOCKS);
    assert.deepStrictEqual(res.kept, { 7: 'два' });
    assert.deepStrictEqual(res.retired, { 2: 'два' });
  });

  it('retires nothing when no blocks were loaded (a failed fetch parses to none)', () => {
    assert.deepStrictEqual(retireLandedEdits({ 0: '' }, []), { kept: { 0: '' }, retired: {} });
    assert.deepStrictEqual(retireLandedEdits({ 0: 'x' }, null), { kept: { 0: 'x' }, retired: {} });
  });

  it('does not mutate its input and tolerates no edits', () => {
    const edits = { 0: 'нуль' };
    retireLandedEdits(edits, BLOCKS);
    assert.deepStrictEqual(edits, { 0: 'нуль' });
    assert.deepStrictEqual(retireLandedEdits(null, BLOCKS), { kept: {}, retired: {} });
  });
});

describe('placeholders (an edit row opened on a block and not typed into yet)', () => {
  const {
    retireLandedEdits, srtPlaceholdersKey, loadSrtPlaceholders, markSrtPlaceholder,
  } = require('../site/js/edit_store');
  const BLOCKS = [{ text: 'нуль' }, { text: 'один' }, { text: 'два' }];
  const HELD_KEY = 'srt_placeholders_' + TALK + '_' + VIDEO + '_uk';

  function storeWithPlaceholders(edits, heldIdxs) {
    const s = memStorage();
    saveSrtEdits(TALK, VIDEO, 'uk', edits, s);
    heldIdxs.forEach((idx) => markSrtPlaceholder(TALK, VIDEO, 'uk', idx, edits[idx], s));
    return s;
  }

  it('lives beside the edits, in a key of its own', () => {
    assert.strictEqual(srtPlaceholdersKey(TALK, VIDEO, 'uk'), HELD_KEY);
    const s = storeWithPlaceholders({ 0: 'нуль' }, [0]);
    assert.deepStrictEqual(loadSrtEdits(TALK, VIDEO, 'uk', s), { 0: 'нуль' }, 'the edits stay a bare {idx: text} map');
    assert.deepStrictEqual(loadSrtPlaceholders(TALK, VIDEO, 'uk', s), { 0: 'нуль' });
  });

  it('a placeholder is never retired, though its text equals the block', () => {
    const res = retireLandedEdits({ 0: 'нуль', 2: 'два' }, BLOCKS, { 0: 'нуль' });
    assert.deepStrictEqual(res.kept, { 0: 'нуль' });
    assert.deepStrictEqual(res.retired, { 2: 'два' });
  });

  it('a marker left behind by a different text protects nothing', () => {
    const res = retireLandedEdits({ 1: 'один' }, BLOCKS, { 1: 'один, як було колись' });
    assert.deepStrictEqual(res.retired, { 1: 'один' });
  });

  it('typing into the row ends the placeholder', () => {
    const s = storeWithPlaceholders({ 0: 'нуль', 1: 'один' }, [0, 1]);
    saveSrtEdits(TALK, VIDEO, 'uk', { 0: 'нуль, змінено', 1: 'один' }, s);
    assert.deepStrictEqual(loadSrtPlaceholders(TALK, VIDEO, 'uk', s), { 1: 'один' });
  });

  it('removing the row ends the placeholder, and the last one takes the key with it', () => {
    const s = storeWithPlaceholders({ 0: 'нуль' }, [0]);
    saveSrtEdits(TALK, VIDEO, 'uk', {}, s);
    assert.strictEqual(s.getItem(HELD_KEY), null);
  });

  it('a save that ends no placeholder does not rewrite the key', () => {
    const s = storeWithPlaceholders({ 0: 'нуль' }, [0]);
    const written = [];
    const set = s.setItem.bind(s);
    s.setItem = (k, v) => { written.push(k); set(k, v); };
    saveSrtEdits(TALK, VIDEO, 'uk', { 0: 'нуль', 2: 'ДВА' }, s);
    assert.deepStrictEqual(written, [srtEditsKey(TALK, VIDEO, 'uk')]);
  });

  it('is per language', () => {
    const s = storeWithPlaceholders({ 0: 'нуль' }, [0]);
    assert.deepStrictEqual(loadSrtPlaceholders(TALK, VIDEO, 'en', s), {});
  });
});

describe('transcript review drafts: one key per language', () => {
  const { transcriptReviewKey, draftLanguage, migrateLegacyTranscriptDraft } = require('../site/js/edit_store');
  const LEGACY = 'review_' + TALK;
  const UK_KEY = 'review_transcript_' + TALK + '_uk';
  const EN_KEY = 'review_transcript_' + TALK + '_en';
  const draft = (edits, marks) => JSON.stringify({ marks: marks || {}, edits: edits });
  const read = (s, k) => JSON.parse(s.getItem(k));
  const snapshot = (s) => JSON.stringify([...Array(s.length).keys()].map((i) => [s.key(i), s.getItem(s.key(i))]));

  it('the key names the talk and the language', () => {
    assert.strictEqual(transcriptReviewKey(TALK, 'uk'), UK_KEY);
    assert.strictEqual(transcriptReviewKey(TALK, 'en'), EN_KEY);
  });

  it('a draft is in the language most of its edited letters are written in', () => {
    assert.strictEqual(draftLanguage({ 0: 'Перший абзац, виправлений.', 3: 'Як сказано, Lord Jesus — це Христос.' }), 'uk');
    assert.strictEqual(draftLanguage({ 0: 'Перший абзац, виправлений.', 1: 'OK' }), 'uk');
    assert.strictEqual(draftLanguage({ 0: 'First paragraph, corrected.' }), 'en');
    assert.strictEqual(draftLanguage({ 0: 'आज का विषय, Lord जीज़स क्राइस्ट' }), 'hi');
    assert.strictEqual(draftLanguage({ 0: 'Перший абзац.', 1: '', 2: '45:35' }), 'uk');
  });

  it('a draft with no letters in its edits has no language', () => {
    assert.strictEqual(draftLanguage({ 0: '', 1: '1979 — 42' }), null);
    assert.strictEqual(draftLanguage({}), null);
  });

  it('moves a Ukrainian draft, with its marks, to the Ukrainian key', () => {
    const value = draft({ 0: 'Перший абзац, виправлений.' }, { 0: 'перевірити' });
    const s = memStorage({ [LEGACY]: value });
    assert.deepStrictEqual(migrateLegacyTranscriptDraft(TALK, s), { migrated: true, lang: 'uk' });
    assert.deepStrictEqual(read(s, UK_KEY), { marks: { 0: 'перевірити' }, edits: { 0: 'Перший абзац, виправлений.' } });
    assert.strictEqual(s.getItem(LEGACY), null);
    assert.strictEqual(s.getItem(EN_KEY), null);
    assert.strictEqual(s.getItem(backupKeyFor(LEGACY)), value);
  });

  it('moves an English draft to the English key', () => {
    const s = memStorage({ [LEGACY]: draft({ 1: 'Second paragraph, corrected.' }) });
    assert.deepStrictEqual(migrateLegacyTranscriptDraft(TALK, s), { migrated: true, lang: 'en' });
    assert.deepStrictEqual(read(s, EN_KEY).edits, { 1: 'Second paragraph, corrected.' });
    assert.strictEqual(s.getItem(UK_KEY), null);
  });

  it('a draft whose edits name no language goes to the right column the talk was last reviewed in', () => {
    const langs = JSON.stringify({ left: 'en', right: 'en' });
    for (const value of [draft({}, { 2: 'note' }), draft({ 0: '', 1: '1979' }, { 2: 'note' })]) {
      const s = memStorage({ [LEGACY]: value, ['sy_review_langs_' + TALK]: langs });
      assert.deepStrictEqual(migrateLegacyTranscriptDraft(TALK, s), { migrated: true, lang: 'en' });
      assert.deepStrictEqual(read(s, EN_KEY).marks, { 2: 'note' });
      assert.strictEqual(s.getItem(LEGACY), null);
    }
  });

  it('with no right column on record, such a draft goes to Ukrainian', () => {
    const s = memStorage({ [LEGACY]: draft({}, { 2: 'note' }) });
    assert.deepStrictEqual(migrateLegacyTranscriptDraft(TALK, s), { migrated: true, lang: 'uk' });
    assert.deepStrictEqual(read(s, UK_KEY).marks, { 2: 'note' });
  });

  it('a draft already under the language key wins; the moved-over value is kept aside', () => {
    const s = memStorage({
      [LEGACY]: draft({ 0: 'Старий варіант.', 1: 'Другий абзац, виправлений.' }),
      [UK_KEY]: draft({ 0: 'Новий варіант.' }),
    });
    migrateLegacyTranscriptDraft(TALK, s);
    assert.deepStrictEqual(read(s, UK_KEY).edits, { 0: 'Новий варіант.', 1: 'Другий абзац, виправлений.' });
    assert.deepStrictEqual(read(s, displacedKeyFor(UK_KEY)), { 0: 'Старий варіант.' });
    assert.strictEqual(s.getItem(LEGACY), null);
  });

  it('runs once: a second pass changes nothing', () => {
    const s = memStorage({ [LEGACY]: draft({ 0: 'Перший абзац, виправлений.' }) });
    migrateLegacyTranscriptDraft(TALK, s);
    const before = snapshot(s);
    assert.deepStrictEqual(migrateLegacyTranscriptDraft(TALK, s), { migrated: false });
    assert.strictEqual(snapshot(s), before);
  });

  it('a failed write leaves the old draft in place', () => {
    const s = throwingStorage({ [LEGACY]: draft({ 0: 'Перший абзац, виправлений.' }) }, 1);
    assert.strictEqual(migrateLegacyTranscriptDraft(TALK, s).migrated, false);
    assert.ok(s.getItem(LEGACY));
  });
});
