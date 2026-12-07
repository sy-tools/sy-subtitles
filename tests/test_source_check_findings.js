// The findings mode of the review screen (site/js/source_check_findings.js):
// a source-check report turned into the rows the review pane lists.
const { describe, it } = require('node:test');
const assert = require('node:assert');

const {
  findingClock,
  sourceFindingsOffered,
  sourceFindingsView,
  fetchSourceCheckReport,
  renderSourceFindings,
} = require('../site/js/source_check_findings');
const { expectedInputs } = require('../site/js/source_check_view');
const { esc, safeHref } = require('../site/js/html_escape');

const ID = '2001-01-01_Test-Talk';
const REPO = 'sy-tools/sy-subtitles';

function talk(over) {
  return Object.assign({
    id: ID,
    title: 'Test Talk',
    language: 'en',
    videos: [{ slug: 'A', sync: '' }, { slug: 'B', sync: '' }],
    _metaBlobSha: 'meta1',
    _transcriptSha: { en: 'tr1', uk: 'uk1' },
    _srtSha: {},
    _srcSrtSha: { 'A/en': 'srcA', 'B/en': 'srcB' },
    _whisperSha: { A: 'whA', B: 'whB' },
  }, over || {});
}

function finding(over) {
  return Object.assign({
    kind: 'not_in_video', video: 'A', line: 12, line_end: null, at_ms: 139336,
    text: 'A passage no video carries', witness: 'srt+whisper', accepted: null,
  }, over || {});
}

function report(tk, over) {
  return Object.assign({
    talk_id: ID,
    verdict: 'attention',
    reasons: [],
    videos: [{ slug: 'A', srt: 'source/en.srt', whisper: true }, { slug: 'B', srt: 'source/en.srt', whisper: true }],
    findings: [],
    inputs: expectedInputs(tk),
    counts: {},
  }, over || {});
}

const LABELS = {
  'pipe.src_check': 'EN check',
  'src_check.clean': 'clean',
  'src_check.attention': 'attention',
  'src_check.failed': 'failed',
  'src_check.pending': 'pending',
  'src_check.no_srt': 'no EN subtitles',
  'src_check.pending_title': 'being computed',
  'src_findings.report': 'Full report',
  'src_findings.loading': 'Loading the check',
  'src_findings.load_error': 'The report could not be loaded',
  'src_findings.pending': 'Being recomputed',
  'src_check.run_failed': 'run failed',
  'src_findings.run_failed': 'The run that was to recompute it failed',
  'src_findings.run_cancelled': 'The run that was to recompute it was cancelled',
  'src_findings.failed': 'The check could not be made:',
  'src_findings.clean': 'Nothing to look at',
  'src_findings.open': '{n} to look at',
  'src_findings.notes': 'Notes',
  'src_findings.declared': 'Declared ({n})',
  'src_findings.declared_as': 'declared: {r}',
  'src_findings.wording': 'Wording ({n})',
  'src_findings.line': 'Line {n}',
  'src_findings.lines': 'Lines {a}–{b}',
  'src_findings.near_line': 'Near line {n}',
  'src_findings.line_unknown': 'Line unknown',
  'src_findings.expected_at': 'expected at',
  'src_findings.no_time': 'no time',
  'src_findings.seek_title': 'Play from here',
  'src_findings.witness': 'witness: {w}',
  'src_findings.witness_srt_whisper': 'subtitles + whisper',
  'src_findings.witness_srt': 'subtitles',
  'src_findings.witness_whisper': 'whisper only',
  'src_findings.kind_not_in_video': 'Not in video',
  'src_findings.kind_not_in_transcript': 'Not in transcript',
  'src_findings.kind_order': 'Order',
  'src_findings.kind_not_in_subtitles': 'Not in subtitles',
  'src_findings.kind_wording': 'Wording',
};
const t = (k) => (k in LABELS ? LABELS[k] : k);

function render(view, run) {
  return renderSourceFindings(view, { t, esc, safeHref, repo: REPO, talkId: ID, run: run });
}

describe('findingClock', () => {
  it('reads m:ss under an hour and h:mm:ss from an hour, as the Markdown report does', () => {
    assert.strictEqual(findingClock(0), '0:00');
    assert.strictEqual(findingClock(139336), '2:19');
    assert.strictEqual(findingClock(3599999), '59:59');
    assert.strictEqual(findingClock(4144170), '1:09:04');
  });
});

describe('sourceFindingsOffered', () => {
  it('offers the mode when the index holds a record for a talk the check applies to', () => {
    const tk = talk();
    assert.strictEqual(sourceFindingsOffered({ verdict: 'clean', inputs: expectedInputs(tk) }, tk), true);
  });

  it('offers it for a stale record too: the mode then says the check is being recomputed', () => {
    assert.strictEqual(sourceFindingsOffered({ verdict: 'clean', inputs: { x: 'y' } }, talk()), true);
  });

  it('does not offer it without a record', () => {
    assert.strictEqual(sourceFindingsOffered(null, talk()), false);
  });

  it('does not offer it for a talk with no counted video', () => {
    const tk = talk({ videos: [] });
    assert.strictEqual(sourceFindingsOffered({ verdict: 'clean', inputs: expectedInputs(tk) }, tk), false);
  });
});

describe('sourceFindingsView', () => {
  it('is an error for anything that is not a report', () => {
    assert.deepStrictEqual(sourceFindingsView(null, talk()), { status: 'error' });
    assert.deepStrictEqual(sourceFindingsView({ talks: {} }, talk()), { status: 'error' });
    assert.deepStrictEqual(sourceFindingsView({ verdict: 'clean', inputs: {}, findings: 'x' }, talk()), { status: 'error' });
  });

  it('never presents a report computed from other inputs as current', () => {
    const tk = talk();
    const stale = report(tk, { inputs: Object.assign({}, expectedInputs(tk), { ['talks/' + ID + '/meta.yaml']: 'old' }) });
    stale.findings = [finding()];
    assert.deepStrictEqual(sourceFindingsView(stale, tk), { status: 'pending' });
  });

  it('gives a failed check its reasons and nothing else', () => {
    const tk = talk();
    const view = sourceFindingsView(report(tk, { verdict: 'failed', reasons: ['A: whisper has 0 words'] }), tk);
    assert.deepStrictEqual(view, { status: 'failed', reasons: ['A: whisper has 0 words'], noSrt: [] });
  });

  it('lists the deciding findings by transcript line, whatever their class', () => {
    const tk = talk();
    const view = sourceFindingsView(report(tk, { findings: [
      finding({ kind: 'not_in_subtitles', line: 86, at_ms: 4144170, witness: 'whisper' }),
      finding({ kind: 'not_in_video', line: 12 }),
      finding({ kind: 'not_in_transcript', line: 9, at_ms: 2639 }),
      finding({ kind: 'order', line: null, at_ms: 1000 }),
    ] }), tk);
    assert.strictEqual(view.status, 'attention');
    assert.deepStrictEqual(view.open.map((r) => [r.kind, r.line]),
      [['not_in_transcript', 9], ['not_in_video', 12], ['not_in_subtitles', 86], ['order', null]]);
  });

  it('keeps wording and declared findings out of the list that decides the verdict', () => {
    const tk = talk();
    const view = sourceFindingsView(report(tk, { verdict: 'clean', findings: [
      finding({ kind: 'wording', line: 74, text: 'alcoholic, -> alcoholics,' }),
      finding({ kind: 'wording', line: 23, text: 'itsel,f -> itself,' }),
      finding({ kind: 'not_in_video', line: 5, accepted: 'end of side one of tape' }),
    ] }), tk);
    assert.strictEqual(view.status, 'clean');
    assert.deepStrictEqual(view.open, []);
    assert.deepStrictEqual(view.wording.map((r) => r.line), [23, 74]);
    assert.deepStrictEqual(view.declared.map((r) => [r.kind, r.accepted]), [['not_in_video', 'end of side one of tape']]);
  });

  it('locates each row by line, video and clock, and can seek it only with a video and a time', () => {
    const tk = talk();
    const view = sourceFindingsView(report(tk, { findings: [
      finding({ line: 3, line_end: 5, video: 'A', at_ms: 139336 }),
      finding({ line: 7, video: null, at_ms: null }),
      finding({ line: 8, video: 'A', at_ms: null }),
    ] }), tk);
    assert.deepStrictEqual(view.open[0], {
      kind: 'not_in_video', line: 3, lineEnd: 5, text: 'A passage no video carries', video: 'A',
      atMs: 139336, clock: '2:19', witness: 'srt+whisper', accepted: null, seekable: true,
      acceptedBy: null, acceptedDeclarations: [],
    });
    assert.deepStrictEqual(view.open.map((r) => r.seekable), [true, false, false]);
    assert.strictEqual(view.open[1].clock, '');
  });

  it('seeks only where the caller says the video can be played', () => {
    const tk = talk();
    const view = sourceFindingsView(report(tk, { findings: [
      finding({ line: 1, video: 'A' }), finding({ line: 2, video: 'B' }),
    ] }), tk, (slug) => slug === 'B');
    assert.deepStrictEqual(view.open.map((r) => [r.video, r.seekable]), [['A', false], ['B', true]]);
  });

  it('carries who accepted a finding and the declarations that accept it', () => {
    const tk = talk();
    const decls = [{ kind: 'not_in_video', video: null, text: 'end of side one' }];
    const view = sourceFindingsView(report(tk, { findings: [
      finding({ line: 5, accepted: 'tape note', accepted_by: { login: 'tester', id: 42 }, accepted_declarations: decls }),
      finding({ line: 6, accepted: 'hand note', accepted_by: null, accepted_declarations: 'junk' }),
    ] }), tk);
    assert.deepStrictEqual(view.declared.map((r) => [r.acceptedBy, r.acceptedDeclarations]),
      [[{ login: 'tester', id: 42 }, decls], [null, []]]);
  });

  it('carries the notes of a check that was made, and which videos had no EN subtitles', () => {
    const tk = talk({ _srcSrtSha: { 'A/en': 'srcA' } });
    const view = sourceFindingsView(report(tk, {
      verdict: 'clean', reasons: ['B: checked against whisper alone'],
      videos: [{ slug: 'A', srt: 'source/en.srt', whisper: true }, { slug: 'B', srt: null, whisper: true }],
    }), tk);
    assert.deepStrictEqual(view.notes, ['B: checked against whisper alone']);
    assert.deepStrictEqual(view.noSrt, ['B']);
  });
});

describe('fetchSourceCheckReport', () => {
  const URL = 'https://raw.githubusercontent.com/sy-tools/sy-subtitles/state/source-check/' + ID + '.json';

  it('reads the url it is given, unchanged — raw ignores a query string anyway', async () => {
    let asked = null;
    const body = { verdict: 'clean', findings: [], inputs: {} };
    const got = await fetchSourceCheckReport(URL, (url) => { asked = url; return Promise.resolve({ ok: true, json: () => Promise.resolve(body) }); });
    assert.strictEqual(asked, URL);
    assert.deepStrictEqual(got, body);
  });

  it('answers null, never rejects, when the report cannot be read', async () => {
    assert.strictEqual(await fetchSourceCheckReport(URL, () => Promise.resolve({ ok: false })), null);
    assert.strictEqual(await fetchSourceCheckReport(URL, () => Promise.reject(new Error('offline'))), null);
    assert.strictEqual(await fetchSourceCheckReport(URL, () => Promise.resolve({ ok: true, json: () => Promise.reject(new Error('bad json')) })), null);
  });
});

describe('renderSourceFindings', () => {
  const MD = 'https://github.com/' + REPO + '/blob/state/source-check/' + ID + '.md';

  it('says so while the report is loading, and when it could not be loaded', () => {
    assert.match(render({ status: 'loading' }), /Loading the check/);
    const html = render({ status: 'error' });
    assert.match(html, /The report could not be loaded/);
    assert.ok(html.includes('href="' + MD + '"'), 'the Markdown report is still worth a try');
  });

  it('shows a stale check as being recomputed, without a verdict link or any finding', () => {
    const html = render({ status: 'pending' });
    assert.match(html, /Being recomputed/);
    assert.match(html, /data-src-check="pending"/);
    assert.ok(!html.includes(MD));
  });

  it('links a stale check\'s mark to the run computing it', () => {
    const RUN = 'https://github.com/' + REPO + '/actions/runs/42';
    const html = render({ status: 'pending' }, { href: RUN, state: 'running' });
    assert.ok(html.includes('<a href="' + RUN + '" target="_blank" rel="noopener" class="src-check src-check--pending"'), html);
    assert.match(html, /Being recomputed/);
  });

  it('says a stale check is not being recomputed when its run fell, and links that run', () => {
    const RUN = 'https://github.com/' + REPO + '/actions/runs/41';
    const html = render({ status: 'pending' }, { href: RUN, state: 'failed' });
    assert.ok(html.includes('<a href="' + RUN + '" target="_blank" rel="noopener" class="src-check src-check--pending"'), html);
    assert.match(html, /run failed/);
    assert.match(html, /The run that was to recompute it failed/);
    assert.doesNotMatch(html, /Being recomputed/);
    assert.match(render({ status: 'pending' }, { href: RUN, state: 'cancelled' }), /The run that was to recompute it was cancelled/);
  });

  it('shows why a failed check could not be made', () => {
    const html = render({ status: 'failed', reasons: ['A: whisper has <0> words'], noSrt: [] });
    assert.match(html, /data-src-check="failed"/);
    assert.match(html, /The check could not be made:/);
    assert.ok(html.includes('A: whisper has &lt;0&gt; words'));
  });

  it('links the Markdown report from the header', () => {
    const html = render(sourceFindingsView(report(talk(), { verdict: 'clean' }), talk()));
    assert.ok(html.includes('<a class="src-findings__report" href="' + MD + '" target="_blank" rel="noopener"'));
    assert.match(html, /Nothing to look at/);
  });

  it('shows the verdict mark in the header without linking the pane to itself', () => {
    const html = render(sourceFindingsView(report(talk(), { verdict: 'clean' }), talk()));
    assert.match(html, /<span class="src-check src-check--clean" data-src-check="clean">/);
    assert.ok(!html.includes('/findings'), html);
  });

  it('renders a row with a time as a button that carries the video and the time', () => {
    const tk = talk();
    const html = render(sourceFindingsView(report(tk, { findings: [finding({ line: 12, at_ms: 139336 })] }), tk));
    assert.match(html, /1 to look at/);
    assert.match(html, /<button type="button" class="src-finding src-finding--seek" data-seek-video="A" data-seek-ms="139336"/);
    assert.match(html, /Not in video/);
    assert.match(html, /Line 12/);
    assert.match(html, /expected at A · 2:19/);
    assert.match(html, /A passage no video carries/);
    assert.match(html, /witness: subtitles \+ whisper/);
  });

  it('renders a row without a time as plain text, not a control', () => {
    const tk = talk();
    const html = render(sourceFindingsView(report(tk, { findings: [
      finding({ kind: 'not_in_transcript', video: null, at_ms: null, line: 9, witness: 'srt' }),
    ] }), tk));
    assert.ok(!html.includes('<button'));
    assert.match(html, /<div class="src-finding">/);
    assert.match(html, /Near line 9/);
    assert.match(html, /no time/);
  });

  it('names a range of lines, and an unknown line', () => {
    const tk = talk();
    const html = render(sourceFindingsView(report(tk, { findings: [
      finding({ kind: 'order', line: 3, line_end: 5 }), finding({ kind: 'order', line: null }),
    ] }), tk));
    assert.match(html, /Lines 3–5/);
    assert.match(html, /Line unknown/);
  });

  it('lists declared findings with their reason, and wording folded away', () => {
    const tk = talk();
    const html = render(sourceFindingsView(report(tk, { verdict: 'clean', findings: [
      finding({ line: 5, accepted: 'end of side one' }),
      finding({ kind: 'wording', line: 23, text: 'itsel,f -> itself,' }),
    ] }), tk));
    assert.match(html, /Declared \(1\)/);
    assert.match(html, /declared: end of side one/);
    assert.match(html, /<details class="src-findings__wording"><summary>Wording \(1\)<\/summary>/);
    assert.ok(html.includes('itsel,f -&gt; itself,'));
  });

  it('escapes every value that comes from the report', () => {
    const tk = talk();
    const html = render(sourceFindingsView(report(tk, { findings: [
      finding({ text: '<img src=x onerror=alert(1)>', video: 'A"x' }),
    ] }), tk, () => true));
    assert.ok(!html.includes('<img'));
    assert.ok(!html.includes('data-seek-video="A"x"'));
  });
});
