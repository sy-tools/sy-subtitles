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
  sourceCheckRun,
  fetchSourceCheckRun,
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

const RUN = 'https://github.com/sy-tools/sy-subtitles/actions/runs/42';
const GOING = { href: RUN, state: 'running' };
const FELL = { href: RUN, state: 'failed' };
const STOPPED = { href: RUN, state: 'cancelled' };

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
      { state: 'attention', noSrt: ['A'], hasRecord: true, run: null });
  });

  it('says nothing of subtitles from a stale record, which is still a record', () => {
    const stale = record(talk(), { no_srt: ['A'] });
    assert.deepStrictEqual(sourceCheckOf(stale, talk({ _metaBlobSha: 'meta2' })),
      { state: 'pending', noSrt: [], hasRecord: true, run: null });
  });

  it('pending without a record has nothing to open', () => {
    assert.deepStrictEqual(sourceCheckOf(null, talk()), { state: 'pending', noSrt: [], hasRecord: false, run: null });
  });

  it('null state for text-only', () => {
    assert.deepStrictEqual(sourceCheckOf(null, talk({ videos: [] })), { state: null, noSrt: [], hasRecord: false, run: null });
  });

  it('a pending check carries the run behind it, going or fallen', () => {
    assert.deepStrictEqual(sourceCheckOf(null, talk(), GOING).run, GOING);
    assert.deepStrictEqual(sourceCheckOf(record(talk()), talk({ _metaBlobSha: 'meta2' }), FELL).run, FELL);
  });

  it('a verdict that is current is not waiting on any run', () => {
    assert.strictEqual(sourceCheckOf(record(talk()), talk(), FELL).run, null);
    assert.strictEqual(sourceCheckOf(null, talk({ videos: [] }), GOING).run, null);
  });
});

describe('sourceCheckRun', () => {
  const url = (id) => 'https://github.com/o/r/actions/runs/' + id;
  const run = (id, status, conclusion) => ({ html_url: url(id), status: status, conclusion: conclusion || null });

  it('the newest run still going: it is the one that will publish', () => {
    assert.deepStrictEqual(sourceCheckRun([run(3, 'queued'), run(2, 'in_progress'), run(1, 'completed', 'failure')]),
      { href: url(3), state: 'running' });
    assert.deepStrictEqual(sourceCheckRun([run(3, 'completed', 'failure'), run(2, 'in_progress')]),
      { href: url(2), state: 'running' });
  });

  it('with none going, the newest run if it fell: nothing else will recompute the talk', () => {
    ['failure', 'timed_out', 'startup_failure'].forEach((c) => {
      assert.deepStrictEqual(sourceCheckRun([run(5, 'completed', c), run(4, 'completed', 'success')]),
        { href: url(5), state: 'failed' });
    });
    assert.deepStrictEqual(sourceCheckRun([run(5, 'completed', 'cancelled')]), { href: url(5), state: 'cancelled' });
  });

  it('nothing when the newest run succeeded: pending then is not a run, and a finished one is no link', () => {
    assert.strictEqual(sourceCheckRun([run(5, 'completed', 'success'), run(4, 'completed', 'failure')]), null);
    assert.strictEqual(sourceCheckRun([run(5, 'completed', 'skipped')]), null);
  });

  it('nothing without a run to link', () => {
    assert.strictEqual(sourceCheckRun([]), null);
    assert.strictEqual(sourceCheckRun(null), null);
    assert.strictEqual(sourceCheckRun([{ status: 'queued' }]), null);
  });
});

describe('fetchSourceCheckRun', () => {
  const API = 'https://api.example/repos/o/r';
  const RUNS = API + '/actions/workflows/source-check.yml/runs?per_page=10';
  function answering(status, body) {
    const calls = [];
    const impl = (url, init) => {
      calls.push({ url: url, init: init });
      return Promise.resolve({ ok: status === 200, status: status, json: () => Promise.resolve(body) });
    };
    impl.calls = calls;
    return impl;
  }
  const body = { workflow_runs: [{ html_url: RUN, status: 'in_progress', conclusion: null }] };

  it('asks the workflow\'s own runs, past the browser cache, and resolves the run to link', async () => {
    const f = answering(200, body);
    assert.deepStrictEqual(await fetchSourceCheckRun(API, '', f), GOING);
    assert.strictEqual(f.calls[0].url, RUNS);
    assert.strictEqual(f.calls[0].init.cache, 'no-store');
    assert.deepStrictEqual(f.calls[0].init.headers, {});
  });

  it('sends the token when signed in: 60 anonymous requests an hour go fast', async () => {
    const f = answering(200, body);
    await fetchSourceCheckRun(API, 'tok', f);
    assert.deepStrictEqual(f.calls[0].init.headers, { Authorization: 'Bearer tok' });
  });

  it('resolves null on any failure, never rejects: the mark then stays plain text', async () => {
    assert.strictEqual(await fetchSourceCheckRun(API, '', answering(403, { message: 'rate limit' })), null);
    assert.strictEqual(await fetchSourceCheckRun(API, '', answering(200, '<html>')), null);
    assert.strictEqual(await fetchSourceCheckRun(API, '', () => Promise.reject(new TypeError('offline'))), null);
    assert.strictEqual(await fetchSourceCheckRun(API, '', () => { throw new Error('boom'); }), null);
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

const { create: createI18n } = require('../site/js/i18n_msg');
const { I18N, PLURALS } = require('../site/js/i18n_strings');
const { visibleText } = require('./visible_text');
const newI18n = (lang) => createI18n({ dict: I18N, plurals: PLURALS, lang: lang || 'en', strict: true });
const key = newI18n().t;
// What the reader sees: the markup without its tags.
const shown = visibleText;
const attr = (html, name) => (html.match(new RegExp(' ' + name + '="([^"]*)"')) || [])[1];

describe('sourceCheckLabelLines', () => {
  const keys = (lines) => lines.map((m) => m.key);

  it('the label split at its colon and its note, the same words sourceCheckLabel joins', () => {
    assert.deepStrictEqual(keys(sourceCheckLabelLines('attention', ['A'], key)),
      ['pipe.src_check', 'src_check.attention', 'src_check.no_srt']);
    assert.deepStrictEqual(keys(sourceCheckLabelLines('clean', [], key)), ['pipe.src_check', 'src_check.clean']);
    assert.strictEqual(sourceCheckLabel('attention', ['A'], key).plainText(), 'EN check: attention · no EN subtitles');
    assert.strictEqual(sourceCheckLabelLines('attention', ['A'], key).map((m) => m.plainText()).join(' '),
      'EN check attention no EN subtitles');
  });

  it('a pending check whose run fell is named by that, not as being computed', () => {
    assert.deepStrictEqual(keys(sourceCheckLabelLines('pending', [], key, 'failed')), ['pipe.src_check', 'src_check.run_failed']);
    assert.strictEqual(sourceCheckLabel('pending', [], key, 'cancelled').plainText(), 'EN check: run cancelled');
    assert.strictEqual(sourceCheckLabel('pending', [], key, 'running').plainText(), 'EN check: pending');
    assert.strictEqual(sourceCheckLabel('attention', [], key, 'failed').plainText(), 'EN check: attention');
  });

  it('the label is one message, read in whatever language the interface has when it is drawn', () => {
    const l = newI18n('en');
    const label = sourceCheckLabel('attention', ['A'], l.t);
    l.setLang('uk');
    assert.strictEqual(label.plainText(), 'EN-перевірка: потребує уваги · без EN-субтитрів');
  });
});

describe('renderSourceCheckMark', () => {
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
      assert.strictEqual(shown(html), 'EN check: ' + I18N.en['src_check.' + state]);
      assert.strictEqual(attr(html, 'data-i18n-title'), 'src_check.findings_title');
      assert.strictEqual(attr(html, 'title'), I18N.en['src_check.findings_title']);
    });
  });

  it('pending without a record is plain text with its own tooltip', () => {
    const html = mark('pending', [], false);
    assert.ok(html.startsWith('<span class="src-check src-check--pending"'), html);
    assert.strictEqual(attr(html, 'data-i18n-title'), 'src_check.pending_title');
    assert.ok(!html.includes('href'), html);
  });

  it('pending links the run computing it, in a new tab, with or without a record', () => {
    [true, false].forEach((linked) => {
      const html = renderSourceCheckMark(ID, 'pending', [], key, esc, safeHref, linked, GOING);
      assert.ok(html.startsWith('<a href="' + RUN + '" target="_blank" rel="noopener" '), html);
      assert.ok(html.includes('class="src-check src-check--pending"'), html);
      assert.strictEqual(attr(html, 'data-i18n-title'), 'src_check.run_running_title');
      assert.strictEqual(shown(html), 'EN check: pending');
    });
  });

  it('pending whose run fell says so, and links that run', () => {
    [[FELL, 'failed'], [STOPPED, 'cancelled']].forEach(([run, word]) => {
      const html = renderSourceCheckMark(ID, 'pending', [], key, esc, safeHref, true, run);
      assert.ok(html.startsWith('<a href="' + RUN + '" target="_blank" rel="noopener" '), html);
      assert.ok(html.includes('data-src-check="pending"'), html);
      assert.strictEqual(attr(html, 'data-i18n-title'), 'src_check.run_' + word + '_title');
      assert.strictEqual(shown(html), 'EN check: run ' + word);
    });
  });

  it('a verdict links its findings, never the run', () => {
    const html = renderSourceCheckMark(ID, 'attention', [], key, esc, safeHref, true, FELL);
    assert.ok(html.startsWith('<a href="' + FINDINGS + '" '), html);
    assert.deepStrictEqual([...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]), [FINDINGS]);
    assert.ok(!html.includes('target=') && !html.includes('run_failed') && !html.includes('run failed'), html);
  });

  it('a verdict that is not linked is plain text without a tooltip', () => {
    const html = mark('attention', [], false);
    assert.ok(html.startsWith('<span class="src-check src-check--attention"'), html);
    assert.ok(!html.includes('href') && !html.includes('title='), html);
  });

  it('says no EN subtitles, so a partial check never reads as a full one', () => {
    assert.strictEqual(shown(mark('clean', ['A'])), 'EN check: clean · no EN subtitles');
  });

  it('can break between the verdict and the note, never inside either', () => {
    const parts = mark('clean', ['A']).match(/<span [^>]*class="src-check__part">[^<]*<\/span>/g);
    assert.deepStrictEqual(parts.map((p) => [attr(p, 'data-i18n'), shown(p)]), [
      ['src_check.label', 'EN check: clean'],
      ['src_check.note_part', '· no EN subtitles'],
    ]);
  });

  it('every word of the mark carries its key, down to the verdict inside the label', () => {
    const html = mark('attention', ['A']);
    const label = html.match(/<span data-i18n="src_check\.label"[^>]*>/)[0];
    const args = JSON.parse(attr(label, 'data-i18n-args').replace(/&quot;/g, '"'));
    assert.deepStrictEqual(args, { name: { $t: 'pipe.src_check' }, state: { $t: 'src_check.attention' } });
  });

  it('nothing for a talk the check does not apply to', () => {
    assert.strictEqual(mark(null), '');
  });
});
