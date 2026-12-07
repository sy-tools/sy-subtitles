// Accepting source check findings from the SPA (site/js/source_accept_yaml.js):
// the talk's meta.yaml with its source_check declarations added or removed,
// every byte outside that block left as it was.
const { describe, it } = require('node:test');
const assert = require('node:assert');
const jsyaml = require('../site/js/vendor/js-yaml.min.js');

const {
  SOURCE_ACCEPT_KEYS,
  sourceAcceptDeclaration,
  applySourceAcceptPackage,
} = require('../site/js/source_accept_yaml');

const HEAD = 'title: A talk\ndate: \'1986-07-12\'\nvideos:\n- slug: Talk\n  video_ref: r2xxxx\n';
const USER = { login: 'tester', id: 42 };

function decl(text, over) {
  return Object.assign({ kind: 'not_in_video', text: text, reason: 'heading, not spoken', by: 'tester', by_id: 42 }, over || {});
}

function accepted(meta) {
  const doc = jsyaml.load(meta);
  return doc.source_check ? doc.source_check.accept : null;
}

describe('sourceAcceptDeclaration', () => {
  it('declaration_omits_video_for_not_in_video', () => {
    const row = { kind: 'not_in_video', video: 'Talk', text: 'Public Program, day 2, Munich' };
    assert.deepStrictEqual(sourceAcceptDeclaration(row, ' heading ', USER), {
      kind: 'not_in_video', text: 'Public Program, day 2, Munich', reason: 'heading', by: 'tester', by_id: 42,
    });
  });

  it('declaration_keeps_video_for_not_in_subtitles', () => {
    const row = { kind: 'not_in_subtitles', video: 'Talk', text: 'and you see with vibrations' };
    assert.strictEqual(sourceAcceptDeclaration(row, 'x', USER).video, 'Talk');
  });

  it('declaration_without_a_video_names_none', () => {
    const row = { kind: 'not_in_transcript', video: null, text: 'a recording of the advice' };
    assert.ok(!('video' in sourceAcceptDeclaration(row, 'x', USER)));
  });

  it('declaration_without_a_numeric_id_omits_it', () => {
    const row = { kind: 'not_in_video', video: null, text: 'one two three' };
    assert.ok(!('by_id' in sourceAcceptDeclaration(row, 'x', { login: 'tester' })));
  });

  it('keys_are_written_in_a_fixed_order', () => {
    assert.deepStrictEqual(SOURCE_ACCEPT_KEYS, ['kind', 'video', 'text', 'reason', 'by', 'by_id']);
  });
});

describe('applySourceAcceptPackage', () => {
  it('adds_a_block_to_a_file_without_one', () => {
    const out = applySourceAcceptPackage(HEAD, { accept: [decl('Public Program, day 2')], revoke: [] });
    assert.strictEqual(out, HEAD + 'source_check:\n  accept:\n  - kind: "not_in_video"\n'
      + '    text: "Public Program, day 2"\n    reason: "heading, not spoken"\n    by: "tester"\n    by_id: 42\n');
  });

  it('adds_a_newline_to_a_file_that_ends_without_one', () => {
    const out = applySourceAcceptPackage('title: A', { accept: [decl('one two three')], revoke: [] });
    assert.ok(out.startsWith('title: A\nsource_check:\n'));
  });

  it('appends_to_an_existing_list', () => {
    const one = applySourceAcceptPackage(HEAD, { accept: [decl('one two three')], revoke: [] });
    const two = applySourceAcceptPackage(one, { accept: [decl('four five six')], revoke: [] });
    assert.deepStrictEqual(accepted(two).map((e) => e.text), ['one two three', 'four five six']);
  });

  it('keeps_hand_written_entries_as_they_were', () => {
    const meta = HEAD + 'source_check:\n  accept:\n  - kind: not_in_video\n    text: end of side one\n'
      + '    reason: tape note\n    note: kept\n';
    const out = applySourceAcceptPackage(meta, { accept: [decl('one two three')], revoke: [] });
    assert.deepStrictEqual(accepted(out)[0], { kind: 'not_in_video', text: 'end of side one', reason: 'tape note', note: 'kept' });
    assert.ok(out.includes('    note: "kept"\n'));
  });

  it('removes_a_revoked_entry_matched_by_kind_video_text', () => {
    const meta = applySourceAcceptPackage(HEAD, {
      accept: [decl('one two three'), decl('one two three', { kind: 'not_in_subtitles', video: 'Talk' }), decl('four five six')],
      revoke: [],
    });
    const out = applySourceAcceptPackage(meta, {
      accept: [], revoke: [{ kind: 'not_in_subtitles', video: 'Talk', text: 'one two three' }, { kind: 'not_in_video', video: null, text: 'four five six' }],
    });
    assert.deepStrictEqual(accepted(out).map((e) => [e.kind, e.text]), [['not_in_video', 'one two three']]);
  });

  it('a_revocation_naming_another_video_removes_nothing', () => {
    const meta = applySourceAcceptPackage(HEAD, { accept: [decl('one two three', { kind: 'not_in_subtitles', video: 'A' })], revoke: [] });
    const out = applySourceAcceptPackage(meta, { accept: [], revoke: [{ kind: 'not_in_subtitles', video: 'B', text: 'one two three' }] });
    assert.strictEqual(out, meta);
  });

  it('removing_the_last_entry_removes_the_block', () => {
    const meta = applySourceAcceptPackage(HEAD, { accept: [decl('one two three')], revoke: [] });
    const out = applySourceAcceptPackage(meta, { accept: [], revoke: [{ kind: 'not_in_video', video: null, text: 'one two three' }] });
    assert.strictEqual(out, HEAD);
  });

  it('keeps_a_following_top_level_block', () => {
    const tail = '\nsubtitle_omit:\n- "(сміх)"\n';
    const meta = HEAD + 'source_check:\n  accept:\n  - kind: not_in_video\n    text: end of side one\n    reason: tape note\n' + tail;
    const out = applySourceAcceptPackage(meta, { accept: [decl('one two three')], revoke: [] });
    assert.ok(out.endsWith('    by_id: 42\n' + tail), out);
    assert.deepStrictEqual(jsyaml.load(out).subtitle_omit, ['(сміх)']);
  });

  it('keeps_a_comment_that_belongs_to_the_next_key', () => {
    const tail = '\n# The video shows the dog.\nsubtitle_omit:\n- (laugh)\n';
    const meta = HEAD + 'source_check:\n  accept:\n  - kind: not_in_video\n    text: a b c\n    reason: r\n' + tail;
    const out = applySourceAcceptPackage(meta, { accept: [decl('one two three')], revoke: [] });
    assert.ok(out.endsWith('    by_id: 42\n' + tail), out);
  });

  it('control_characters_are_escaped_for_pyyaml', () => {
    const text = 'a\u007fb\u0085c\u009fd\ufffee one two';
    const out = applySourceAcceptPackage(HEAD, { accept: [decl(text, { reason: 'r\u0080' })], revoke: [] });
    assert.ok(!/[\u007f-\u009f\ufffe\uffff]/.test(out), JSON.stringify(out));
    assert.strictEqual(accepted(out)[0].text, text);
    assert.strictEqual(accepted(out)[0].reason, 'r\u0080');
  });

  it('bytes_outside_the_block_are_identical', () => {
    const before = '# a comment\ntitle:   "Spaced"   # trailing\n';
    const after = 'videos:\n- slug: Talk\n';
    const meta = before + 'source_check:\n  accept:\n  - {kind: not_in_video, text: a b c, reason: r}\n' + after;
    const out = applySourceAcceptPackage(meta, { accept: [decl('one two three')], revoke: [] });
    assert.ok(out.startsWith(before + 'source_check:\n'));
    assert.ok(out.endsWith(after));
  });

  it('refuses_an_unknown_block_shape', () => {
    for (const block of ['source_check:\n  accept: []\n  other: 1\n', 'source_check: []\n', 'source_check:\n  accept: oops\n',
      'source_check:\n  accept:\n  - just a string\n']) {
      assert.throws(() => applySourceAcceptPackage(HEAD + block, { accept: [decl('one two three')], revoke: [] }),
        (e) => e.code === 'source_accept_yaml', block);
    }
  });

  it('an_empty_block_is_filled', () => {
    const out = applySourceAcceptPackage(HEAD + 'source_check:\n', { accept: [decl('one two three')], revoke: [] });
    assert.deepStrictEqual(accepted(out).map((e) => e.text), ['one two three']);
  });

  it('strings_are_double_quoted_json', () => {
    const text = 'Said: "no" # not a comment — it\'s – Шрі Матаджі';
    const out = applySourceAcceptPackage(HEAD, { accept: [decl(text, { reason: '- a: b' })], revoke: [] });
    assert.ok(out.includes('    text: ' + JSON.stringify(text) + '\n'));
    assert.deepStrictEqual(accepted(out)[0].text, text);
    assert.deepStrictEqual(accepted(out)[0].reason, '- a: b');
  });
});
