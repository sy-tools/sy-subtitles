// What a writer has picked on the findings pane, the comments typed for it,
// and whether the talk is locked by a package still on its way
// (site/js/source_accept_state.js).
const { describe, it } = require('node:test');
const assert = require('node:assert');

const {
  sourceTokens,
  sourceFindingKey,
  canAccept,
  canRevoke,
  createAcceptDrafts,
  buildAcceptPackage,
  acceptLockState,
} = require('../site/js/source_accept_state');

const USER = { login: 'tester', id: 42 };

function memoryStorage() {
  const data = {};
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; },
  };
}

function row(over) {
  return Object.assign({
    kind: 'not_in_video', video: 'Talk', line: 6, lineEnd: null, text: 'Public Program, day 2, Munich',
    accepted: null, acceptedBy: null, acceptedDeclarations: [],
  }, over || {});
}

function declared(text, over) {
  const decl = { kind: 'not_in_video', video: null, text: text };
  return row(Object.assign({ text: text, accepted: 'tape note', acceptedDeclarations: [decl] }, over || {}));
}

describe('sourceTokens', () => {
  it('reads unclosed markup in time that grows with its length alone', () => {
    // the twin of the pattern in tools/source_align.py, over the same captions
    for (const piece of ['<', '<i ', '{\\', '{\\an8']) {
      const started = Date.now();
      sourceTokens(piece.repeat(Math.floor(400000 / piece.length)));
      assert.ok(Date.now() - started < 5000, piece);
    }
  });

  it('counts_words_as_the_checker_does', () => {
    assert.deepStrictEqual(sourceTokens('It’s <i>Shri</i> Mataji, 12-07-1986!'), ["it's", 'shri', 'mataji', '12', '07', '1986']);
    assert.deepStrictEqual(sourceTokens('Шрі Матаджі\u0301'), ['шрі', 'матаджі']);
  });
});

describe('canAccept / canRevoke', () => {
  it('accept_offered_for_three_kinds_only', () => {
    for (const kind of ['not_in_video', 'not_in_transcript', 'not_in_subtitles']) assert.deepStrictEqual(canAccept(row({ kind })), { ok: true, why: null });
    for (const kind of ['order', 'wording']) assert.deepStrictEqual(canAccept(row({ kind })), { ok: false, why: 'kind' });
  });

  it('accept_refused_under_three_words', () => {
    assert.deepStrictEqual(canAccept(row({ text: 'uh, yes.' })), { ok: false, why: 'short' });
  });

  it('accept_refused_for_an_accepted_finding', () => {
    assert.strictEqual(canAccept(declared('one two three')).ok, false);
  });

  it('revoke_needs_the_declarations_that_accept_it', () => {
    assert.strictEqual(canRevoke(declared('one two three')), true);
    assert.strictEqual(canRevoke(declared('one two three', { acceptedDeclarations: [] })), false);
    assert.strictEqual(canRevoke(row()), false);
  });
});

describe('createAcceptDrafts', () => {
  it('fill_empty_never_overwrites_typed_comment', () => {
    const drafts = createAcceptDrafts(memoryStorage(), 'T');
    drafts.set('a', { selected: true, action: 'accept', comment: 'typed' });
    drafts.set('b', { selected: true, action: 'accept', comment: '  ' });
    drafts.set('c', { selected: true, action: 'revoke' });
    assert.strictEqual(drafts.fillEmpty(['a', 'b', 'c'], 'same for all'), 1);
    assert.strictEqual(drafts.get('a').comment, 'typed');
    assert.strictEqual(drafts.get('b').comment, 'same for all');
    assert.strictEqual(drafts.get('c').comment, '');
  });

  it('drafts_survive_a_new_instance_on_same_storage', () => {
    const storage = memoryStorage();
    createAcceptDrafts(storage, 'T').set('a', { selected: true, action: 'accept', comment: 'x' });
    assert.deepStrictEqual(createAcceptDrafts(storage, 'T').get('a'), { selected: true, action: 'accept', comment: 'x' });
    assert.deepStrictEqual(createAcceptDrafts(storage, 'U').get('a'), { selected: false, action: null, comment: '' });
  });

  it('a_broken_stored_value_starts_empty', () => {
    const storage = memoryStorage();
    storage.setItem('sy_source_accept_T', '{not json');
    assert.deepStrictEqual(createAcceptDrafts(storage, 'T').all(), {});
  });

  it('prune_drops_a_draft_once_accepted', () => {
    const drafts = createAcceptDrafts(memoryStorage(), 'T');
    const open = row();
    const done = declared('one two three');
    drafts.set(sourceFindingKey(open), { selected: true, action: 'accept', comment: 'x' });
    drafts.set(sourceFindingKey(done), { selected: true, action: 'accept', comment: 'y' });
    drafts.set('gone', { selected: true, action: 'accept', comment: 'z' });
    drafts.prune({ open: [open], declared: [done] });
    assert.deepStrictEqual(Object.keys(drafts.all()), [sourceFindingKey(open)]);
  });

  it('prune_keeps_a_revocation_while_still_accepted', () => {
    const drafts = createAcceptDrafts(memoryStorage(), 'T');
    const done = declared('one two three');
    drafts.set(sourceFindingKey(done), { selected: true, action: 'revoke' });
    drafts.prune({ open: [], declared: [done] });
    assert.strictEqual(drafts.get(sourceFindingKey(done)).selected, true);
    drafts.prune({ open: [row({ text: 'one two three' })], declared: [] });
    assert.deepStrictEqual(drafts.all(), {});
  });

  it('remembers_the_package_it_sent', () => {
    const storage = memoryStorage();
    createAcceptDrafts(storage, 'T').setSent({ pr: 7, keys: ['a'] });
    assert.deepStrictEqual(createAcceptDrafts(storage, 'T').sent(), { pr: 7, keys: ['a'] });
  });
});

describe('buildAcceptPackage', () => {
  function setup(entries) {
    const drafts = createAcceptDrafts(memoryStorage(), 'T');
    entries.forEach(([r, d]) => drafts.set(sourceFindingKey(r), d));
    return drafts;
  }

  it('package_needs_a_comment_per_acceptance', () => {
    const a = row({ line: 1, text: 'one two three' });
    const b = row({ line: 2, text: 'four five six' });
    const drafts = setup([[a, { selected: true, action: 'accept', comment: ' ok ' }], [b, { selected: true, action: 'accept', comment: '' }]]);
    const pkg = buildAcceptPackage({ open: [a, b], declared: [] }, drafts, USER, []);
    assert.deepStrictEqual(pkg.accept, [{ kind: 'not_in_video', text: 'one two three', reason: 'ok', by: 'tester', by_id: 42 }]);
    assert.deepStrictEqual(pkg.missingComment, [sourceFindingKey(b)]);
    assert.deepStrictEqual(pkg.keys, [sourceFindingKey(a)]);
  });

  it('revocation_needs_no_comment_and_removes_every_accepting_declaration', () => {
    const decls = [{ kind: 'not_in_video', video: null, text: 'one two' + ' three' }, { kind: 'not_in_video', video: 'Talk', text: 'two three four' }];
    const d = declared('one two three four', { acceptedDeclarations: decls });
    const pkg = buildAcceptPackage({ open: [], declared: [d] }, setup([[d, { selected: true, action: 'revoke' }]]), USER, []);
    assert.deepStrictEqual(pkg.revoke, decls);
    assert.deepStrictEqual(pkg.missingComment, []);
  });

  it('unselected_and_unofferable_rows_are_left_out', () => {
    const a = row({ text: 'one two three' });
    const o = row({ kind: 'order', line: 9, text: 'spoken after lines 1-2: x y z' });
    const drafts = setup([[a, { selected: false, action: 'accept', comment: 'x' }], [o, { selected: true, action: 'accept', comment: 'x' }]]);
    const pkg = buildAcceptPackage({ open: [a, o], declared: [] }, drafts, USER, []);
    assert.deepStrictEqual([pkg.accept, pkg.revoke, pkg.keys], [[], [], []]);
  });

  it('locked_keys_are_left_out', () => {
    const a = row({ text: 'one two three' });
    const pkg = buildAcceptPackage({ open: [a], declared: [] }, setup([[a, { selected: true, action: 'accept', comment: 'x' }]]), USER, [sourceFindingKey(a)]);
    assert.deepStrictEqual(pkg.accept, []);
  });

  it('package_lists_findings_that_would_reopen', () => {
    const shared = { kind: 'not_in_video', video: null, text: 'one two three' };
    const other = { kind: 'not_in_video', video: null, text: 'seven eight nine' };
    const a = declared('one two three four', { line: 1, acceptedDeclarations: [shared] });
    const b = declared('zero one two three', { line: 2, acceptedDeclarations: [shared] });
    const c = declared('one two three seven eight nine', { line: 3, acceptedDeclarations: [shared, other] });
    const pkg = buildAcceptPackage({ open: [], declared: [a, b, c] }, setup([[a, { selected: true, action: 'revoke' }]]), USER, []);
    assert.deepStrictEqual(pkg.reopens, [b]);
  });
});

describe('acceptLockState', () => {
  const pr = (over) => Object.assign({ number: 7, html_url: 'https://github.com/o/r/pull/7', branch: 'source-accept/T--tester--1', state: 'open', merged: false, mergeCommitSha: null }, over || {});
  const merged = pr({ state: 'closed', merged: true, mergeCommitSha: 'c1' });

  it('no_pr_is_free', () => {
    assert.deepStrictEqual(acceptLockState({}), { state: 'free' });
  });

  it('open_pr_locks', () => {
    assert.deepStrictEqual(acceptLockState({ openPr: pr(), lastPr: pr() }), { state: 'open', pr: pr() });
  });

  it('merged_pr_waits_until_report_reads_its_meta', () => {
    const input = { lastPr: merged, mergedMetaSha: 'm1', mainMetaSha: 'm1', reportMetaSha: 'm0' };
    assert.deepStrictEqual(acceptLockState(input), { state: 'merged_waiting', pr: merged });
    assert.deepStrictEqual(acceptLockState(Object.assign({}, input, { reportMetaSha: 'm1' })), { state: 'free' });
  });

  it('a_report_of_a_newer_main_meta_is_done_too', () => {
    const input = { lastPr: merged, mergedMetaSha: 'm1', mainMetaSha: 'm2', reportMetaSha: 'm2' };
    assert.deepStrictEqual(acceptLockState(input), { state: 'free' });
  });

  it('fallen_run_unlocks_while_waiting', () => {
    for (const s of ['failed', 'cancelled']) {
      const run = { state: s, href: 'https://github.com/o/r/actions/runs/1' };
      const input = { lastPr: merged, mergedMetaSha: 'm1', mainMetaSha: 'm1', reportMetaSha: 'm0', run: run };
      assert.deepStrictEqual(acceptLockState(input), { state: 'check_fell', pr: merged, run: run });
    }
  });

  it('closed_unmerged_unlocks', () => {
    const closed = pr({ state: 'closed' });
    assert.deepStrictEqual(acceptLockState({ lastPr: closed }), { state: 'closed', pr: closed });
  });
});
