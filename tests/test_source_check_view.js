// The EN source check's verdict as the SPA reads it (site/js/source_check_view.js).
const { describe, it } = require('node:test');
const assert = require('node:assert');

const {
  sourceCheckUrl,
  sourceCheckReportUrl,
  sourceCheckJsonUrl,
  sourceCheckFindingsHref,
  reviewHashWantsFindings,
  reviewHashInMode,
  expectedInputs,
  sourceCheckState,
  sourceCheckNoSrt,
  sourceCheckRecord,
  sourceCheckOf,
  fetchSourceCheckIndex,
  renderSourceCheckMark,
  sourceCheckLabel,
  sourceCheckLabelLines,
} = require('../site/js/source_check_view');
const { esc, safeHref } = require('../site/js/html_escape');

const ID = '2001-01-01_Test-Talk';
const P = 'talks/' + ID + '/';

function talk(over) {
  return Object.assign({
    id: ID,
    title: 'Test Talk',
    language: 'en',
    videos: [{ slug: 'A', sync: '' }],
    _metaBlobSha: 'meta1',
    _transcriptSha: { en: 'tr1', uk: 'uk1' },
    _srtSha: { 'A/uk': 'ukA' },
    _srcSrtSha: { 'A/en': 'srcA' },
    _whisperSha: { A: 'whA' },
  }, over || {});
}

function record(tk, over) {
  return Object.assign({ verdict: 'attention', counts: {}, no_srt: [], inputs: expectedInputs(tk) }, over || {});
}

describe('sourceCheckUrl / sourceCheckReportUrl', () => {
  it('reads the index from the state branch by raw', () => {
    assert.strictEqual(
      sourceCheckUrl('https://raw.githubusercontent.com/sy-tools/sy-subtitles'),
      'https://raw.githubusercontent.com/sy-tools/sy-subtitles/state/source-check/index.json'
    );
  });

  it('reads a talk\'s JSON report from the state branch by raw, beside the index', () => {
    assert.strictEqual(
      sourceCheckJsonUrl('https://raw.githubusercontent.com/sy-tools/sy-subtitles', ID),
      'https://raw.githubusercontent.com/sy-tools/sy-subtitles/state/source-check/' + ID + '.json'
    );
  });

  it('report url points at the state branch', () => {
    assert.strictEqual(
      sourceCheckReportUrl('sy-tools/sy-subtitles', ID),
      'https://github.com/sy-tools/sy-subtitles/blob/state/source-check/' + ID + '.md'
    );
  });
});

describe('expectedInputs', () => {
  it('names meta.yaml, the EN transcript, the EN SRT and whisper by their repo paths', () => {
    assert.deepStrictEqual(expectedInputs(talk()), {
      [P + 'meta.yaml']: 'meta1',
      [P + 'transcript_en.txt']: 'tr1',
      [P + 'A/source/en.srt']: 'srcA',
      [P + 'A/source/whisper.json']: 'whA',
    });
  });

  it('takes final/en.srt over source/en.srt, as timing_en_srt does', () => {
    const got = expectedInputs(talk({ _srtSha: { 'A/en': 'finA' } }));
    assert.strictEqual(got[P + 'A/final/en.srt'], 'finA');
    assert.ok(!(P + 'A/source/en.srt' in got));
  });

  it('leaves out a video declared ignored', () => {
    const got = expectedInputs(talk({
      videos: [{ slug: 'A', sync: '' }, { slug: 'B', sync: 'ignored' }],
      _srcSrtSha: { 'A/en': 'srcA', 'B/en': 'srcB' },
      _whisperSha: { A: 'whA', B: 'whB' },
    }));
    assert.deepStrictEqual(Object.keys(got).filter((p) => p.indexOf('/B/') !== -1), []);
  });

  it('reads no whisper for a talk spoken in another language', () => {
    const got = expectedInputs(talk({ language: 'hi' }));
    assert.ok(!(P + 'A/source/whisper.json' in got));
    assert.strictEqual(got[P + 'A/source/en.srt'], 'srcA');
  });

  it('names only the files that exist', () => {
    const got = expectedInputs(talk({ _transcriptSha: {}, _srcSrtSha: {}, _whisperSha: {} }));
    assert.deepStrictEqual(got, { [P + 'meta.yaml']: 'meta1' });
  });
});

describe('sourceCheckState', () => {
  it('verdict when inputs match', () => {
    ['clean', 'attention', 'failed'].forEach((verdict) => {
      assert.strictEqual(sourceCheckState(record(talk(), { verdict: verdict }), talk()), verdict);
    });
  });

  it('pending when meta.yaml changed after the record', () => {
    const rec = record(talk());
    assert.strictEqual(sourceCheckState(rec, talk({ _metaBlobSha: 'meta2' })), 'pending');
  });

  it('pending when a whisper appeared', () => {
    const rec = record(talk({ _whisperSha: {} }), { verdict: 'failed' });
    assert.strictEqual(sourceCheckState(rec, talk()), 'pending');
  });

  it('pending when an input the record read is gone', () => {
    const rec = record(talk());
    assert.strictEqual(sourceCheckState(rec, talk({ _transcriptSha: {} })), 'pending');
  });

  it('pending when final/en.srt appeared over the source the record read', () => {
    const rec = record(talk());
    assert.strictEqual(sourceCheckState(rec, talk({ _srtSha: { 'A/en': 'finA' } })), 'pending');
  });

  it('pending when there is no record', () => {
    assert.strictEqual(sourceCheckState(null, talk()), 'pending');
    assert.strictEqual(sourceCheckState(undefined, talk()), 'pending');
    assert.strictEqual(sourceCheckState({ verdict: 'clean' }, talk()), 'pending');
  });

  it('pending while the talk has no meta yet (its videos are unknown)', () => {
    assert.strictEqual(sourceCheckState(record(talk()), talk({ title: '' })), 'pending');
  });

  it('pending for a verdict it does not know', () => {
    assert.strictEqual(sourceCheckState(record(talk(), { verdict: 'whatever' }), talk()), 'pending');
  });

  it('null for text-only', () => {
    const textOnly = talk({ videos: [{ slug: 'A', sync: 'ignored' }] });
    assert.strictEqual(sourceCheckState(null, textOnly), null);
    assert.strictEqual(sourceCheckState(record(textOnly, { verdict: 'clean' }), textOnly), null);
    assert.strictEqual(sourceCheckState(null, talk({ videos: [] })), null);
  });
});

describe('sourceCheckNoSrt', () => {
  it('slugs checked without EN subtitles', () => {
    assert.deepStrictEqual(sourceCheckNoSrt({ no_srt: ['A', 'B'] }), ['A', 'B']);
  });

  it('nothing for a record without them, or no record', () => {
    assert.deepStrictEqual(sourceCheckNoSrt({ no_srt: [] }), []);
    assert.deepStrictEqual(sourceCheckNoSrt({}), []);
    assert.deepStrictEqual(sourceCheckNoSrt(null), []);
  });
});

describe('sourceCheckOf', () => {
  it('the state, and the videos without subtitles of a record that is current', () => {
    assert.deepStrictEqual(sourceCheckOf(record(talk(), { no_srt: ['A'] }), talk()),
      { state: 'attention', noSrt: ['A'], hasRecord: true });
  });

  it('says nothing of subtitles from a stale record, which is still a record', () => {
    const stale = record(talk(), { no_srt: ['A'] });
    assert.deepStrictEqual(sourceCheckOf(stale, talk({ _metaBlobSha: 'meta2' })),
      { state: 'pending', noSrt: [], hasRecord: true });
  });

  it('pending without a record has nothing to open', () => {
    assert.deepStrictEqual(sourceCheckOf(null, talk()), { state: 'pending', noSrt: [], hasRecord: false });
  });

  it('null state for text-only', () => {
    assert.deepStrictEqual(sourceCheckOf(null, talk({ videos: [] })), { state: null, noSrt: [], hasRecord: false });
  });
});

describe('the findings deep link', () => {
  it('opens the review screen of the talk in findings mode', () => {
    assert.strictEqual(sourceCheckFindingsHref(ID), '#/review/' + ID + '/findings');
  });

  it('is told apart from a plain review link, with or without its column languages', () => {
    assert.strictEqual(reviewHashWantsFindings('#/review/' + ID + '/findings'), true);
    assert.strictEqual(reviewHashWantsFindings('#/review/' + ID + '/findings?left=hi&right=uk'), true);
    assert.strictEqual(reviewHashWantsFindings('#/review/' + ID), false);
    assert.strictEqual(reviewHashWantsFindings('#/review/' + ID + '?left=hi'), false);
    assert.strictEqual(reviewHashWantsFindings('#/preview/' + ID + '/findings'), false);
  });

  it('is added to and taken off a review hash, keeping its column languages', () => {
    const plain = '#/review/' + ID + '?left=hi&right=uk';
    const findings = '#/review/' + ID + '/findings?left=hi&right=uk';
    assert.strictEqual(reviewHashInMode(plain, true), findings);
    assert.strictEqual(reviewHashInMode(findings, true), findings);
    assert.strictEqual(reviewHashInMode(findings, false), plain);
    assert.strictEqual(reviewHashInMode('#/review/' + ID, false), '#/review/' + ID);
    assert.strictEqual(reviewHashInMode('#/', true), '#/');
  });
});

describe('sourceCheckRecord', () => {
  it('the talk record from the index, or null', () => {
    const rec = { verdict: 'clean' };
    assert.strictEqual(sourceCheckRecord({ talks: { [ID]: rec } }, ID), rec);
    assert.strictEqual(sourceCheckRecord({ talks: {} }, ID), null);
    assert.strictEqual(sourceCheckRecord(null, ID), null);
  });
});

describe('fetchSourceCheckIndex', () => {
  const URL = 'https://raw.example/state/source-check/index.json';
  function answering(status, body) {
    const calls = [];
    const impl = (url, init) => {
      calls.push({ url: url, init: init });
      return Promise.resolve({ ok: status === 200, status: status, json: () => Promise.resolve(body) });
    };
    impl.calls = calls;
    return impl;
  }

  it('resolves the index, read past the browser cache', async () => {
    const index = { talks: { [ID]: { verdict: 'clean' } }, updated_at: '2026-11-29T00:00:00Z' };
    const f = answering(200, index);
    assert.deepStrictEqual(await fetchSourceCheckIndex(URL, f), index);
    assert.strictEqual(f.calls[0].url, URL);
    assert.strictEqual(f.calls[0].init.cache, 'no-store');
  });

  it('resolves null when the index is missing', async () => {
    assert.strictEqual(await fetchSourceCheckIndex(URL, answering(404, null)), null);
  });

  it('resolves null for a body that is not an index', async () => {
    assert.strictEqual(await fetchSourceCheckIndex(URL, answering(200, '<html>portal</html>')), null);
    assert.strictEqual(await fetchSourceCheckIndex(URL, answering(200, { talks: [] })), null);
  });

  it('resolves null when the network fails, never rejects', async () => {
    const failing = () => Promise.reject(new TypeError('offline'));
    assert.strictEqual(await fetchSourceCheckIndex(URL, failing), null);
    const throwing = () => { throw new Error('boom'); };
    assert.strictEqual(await fetchSourceCheckIndex(URL, throwing), null);
  });
});

describe('sourceCheckLabelLines', () => {
  const key = (k) => k;

  it('the label split at its colon and its note, the same words sourceCheckLabel joins', () => {
    assert.deepStrictEqual(sourceCheckLabelLines('attention', ['A'], key),
      ['pipe.src_check', 'src_check.attention', 'src_check.no_srt']);
    assert.deepStrictEqual(sourceCheckLabelLines('clean', [], key), ['pipe.src_check', 'src_check.clean']);
    assert.strictEqual(sourceCheckLabel('attention', ['A'], key), 'pipe.src_check: src_check.attention · src_check.no_srt');
  });
});

describe('renderSourceCheckMark', () => {
  const key = (k) => k;
  const REPO = 'sy-tools/sy-subtitles';
  const FINDINGS = '#/review/' + ID + '/findings';
  const mark = (state, noSrt, linked) => renderSourceCheckMark(ID, state, noSrt || [], key, esc, safeHref, linked !== false);

  it('opens the talk\'s findings on the review screen, in the same tab, whatever the verdict', () => {
    ['clean', 'attention', 'failed', 'pending'].forEach((state) => {
      const html = mark(state);
      assert.ok(html.startsWith('<a href="' + FINDINGS + '" '), html);
      assert.ok(!html.includes('target='), html);
      assert.ok(html.includes('class="src-check src-check--' + state + '"'), html);
      assert.ok(html.includes('data-src-check="' + state + '"'), html);
      assert.ok(html.includes('>pipe.src_check: src_check.' + state + '<'), html);
      assert.ok(html.includes('title="src_check.findings_title"'), html);
    });
  });

  it('pending without a record is plain text with its own tooltip', () => {
    const html = mark('pending', [], false);
    assert.ok(html.startsWith('<span class="src-check src-check--pending"'), html);
    assert.ok(html.includes('title="src_check.pending_title"'), html);
    assert.ok(!html.includes('href'), html);
  });

  it('a verdict that is not linked is plain text without a tooltip', () => {
    const html = mark('attention', [], false);
    assert.ok(html.startsWith('<span class="src-check src-check--attention"'), html);
    assert.ok(!html.includes('href') && !html.includes('title='), html);
  });

  it('says no EN subtitles, so a partial check never reads as a full one', () => {
    const parts = mark('clean', ['A']).match(/<span class="src-check__part">([^<]*)<\/span>/g);
    const text = parts.map((p) => p.slice(p.indexOf('>') + 1, p.lastIndexOf('<'))).join(' ');
    assert.strictEqual(text, 'pipe.src_check: src_check.clean · src_check.no_srt');
  });

  it('can break between the verdict and the note, never inside either', () => {
    const parts = mark('clean', ['A']).match(/<span class="src-check__part">[^<]*<\/span>/g);
    assert.deepStrictEqual(parts, [
      '<span class="src-check__part">pipe.src_check: src_check.clean</span>',
      '<span class="src-check__part">· src_check.no_srt</span>',
    ]);
  });

  it('nothing for a talk the check does not apply to', () => {
    assert.strictEqual(mark(null), '');
  });
});
