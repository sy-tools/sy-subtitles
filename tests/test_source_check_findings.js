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

const { create: createI18n } = require('../site/js/i18n_msg');
const { I18N, PLURALS } = require('../site/js/i18n_strings');
const { visibleText } = require('./visible_text');
const newI18n = (lang) => createI18n({ dict: I18N, plurals: PLURALS, lang: lang || 'en', strict: true });
const t = newI18n().t;

// What the reader sees: the markup without its tags.
const shown = visibleText;
// The keys the markup carries, in the order they are written.
const keys = (html) => [...html.matchAll(/ data-i18n="([^"]+)"/g)].map((m) => m[1]);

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

  // A finding is listened to in its video, and every change of video makes the
  // page load another player: one video's findings stand together.
  it('puts the findings of one video together, videos in the talk\'s order, when they name more than one', () => {
    const tk = talk();
    const view = sourceFindingsView(report(tk, { findings: [
      finding({ video: 'B', line: 5 }),
      finding({ video: 'A', line: 40 }),
      finding({ kind: 'not_in_transcript', video: null, at_ms: null, line: 1 }),
      finding({ video: 'A', line: 12 }),
      finding({ kind: 'wording', video: 'B', line: 3, text: 'x -> y' }),
      finding({ kind: 'wording', video: 'A', line: 90, text: 'x -> y' }),
    ] }), tk);
    assert.strictEqual(view.byVideo, true);
    assert.deepStrictEqual(view.open.map((r) => [r.video, r.line]), [['A', 12], ['A', 40], ['B', 5], [null, 1]]);
    assert.deepStrictEqual(view.wording.map((r) => [r.video, r.line]), [['A', 90], ['B', 3]]);
  });

  it('leaves the findings of a single video in transcript order, the ones without a video among them', () => {
    const tk = talk();
    const view = sourceFindingsView(report(tk, { findings: [
      finding({ video: 'A', line: 40 }),
      finding({ kind: 'not_in_transcript', video: null, at_ms: null, line: 9 }),
      finding({ video: 'A', line: 12 }),
    ] }), tk);
    assert.strictEqual(view.byVideo, false);
    assert.deepStrictEqual(view.open.map((r) => r.line), [9, 12, 40]);
  });

  it('puts a video the report does not list after the ones it does', () => {
    const tk = talk();
    const view = sourceFindingsView(report(tk, { findings: [
      finding({ video: 'Z', line: 1 }), finding({ video: 'B', line: 2 }),
    ] }), tk);
    assert.deepStrictEqual(view.open.map((r) => r.video), ['B', 'Z']);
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
    assert.deepStrictEqual(keys(render({ status: 'loading' })), ['src_findings.loading']);
    const html = render({ status: 'error' });
    assert.match(shown(html), /The check report could not be loaded/);
    assert.ok(html.includes('href="' + MD + '"'), 'the Markdown report is still worth a try');
  });

  it('shows a stale check as being recomputed, without a verdict link or any finding', () => {
    const html = render({ status: 'pending' });
    assert.ok(keys(html).includes('src_findings.pending'), html);
    assert.match(html, /data-src-check="pending"/);
    assert.ok(!html.includes(MD));
  });

  it('links a stale check\'s mark to the run computing it', () => {
    const RUN = 'https://github.com/' + REPO + '/actions/runs/42';
    const html = render({ status: 'pending' }, { href: RUN, state: 'running' });
    assert.ok(html.includes('<a href="' + RUN + '" target="_blank" rel="noopener" class="src-check src-check--pending"'), html);
    assert.ok(keys(html).includes('src_findings.pending'), html);
  });

  it('says a stale check is not being recomputed when its run fell, and links that run', () => {
    const RUN = 'https://github.com/' + REPO + '/actions/runs/41';
    const html = render({ status: 'pending' }, { href: RUN, state: 'failed' });
    assert.ok(html.includes('<a href="' + RUN + '" target="_blank" rel="noopener" class="src-check src-check--pending"'), html);
    assert.match(shown(html), /EN check: run failed/);
    assert.ok(keys(html).includes('src_findings.run_failed'), html);
    assert.ok(!keys(html).includes('src_findings.pending'), html);
    assert.ok(keys(render({ status: 'pending' }, { href: RUN, state: 'cancelled' })).includes('src_findings.run_cancelled'));
  });

  it('shows why a failed check could not be made', () => {
    const html = render({ status: 'failed', reasons: ['A: whisper has <0> words'], noSrt: [] });
    assert.match(html, /data-src-check="failed"/);
    assert.ok(keys(html).includes('src_findings.failed'), html);
    assert.ok(html.includes('A: whisper has &lt;0&gt; words'));
  });

  it('links the Markdown report from the header', () => {
    const html = render(sourceFindingsView(report(talk(), { verdict: 'clean' }), talk()));
    assert.ok(html.includes('<a data-i18n="src_findings.report" class="src-findings__report" href="' + MD
      + '" target="_blank" rel="noopener">Full report on GitHub</a>'), html);
    assert.ok(keys(html).includes('src_findings.clean'), html);
  });

  it('shows the verdict mark in the header without linking the pane to itself', () => {
    const html = render(sourceFindingsView(report(talk(), { verdict: 'clean' }), talk()));
    assert.match(html, /<span class="src-check src-check--clean" data-src-check="clean">/);
    assert.ok(!html.includes('/findings'), html);
  });

  it('renders a row with a time as a button that carries the video and the time', () => {
    const tk = talk();
    const html = render(sourceFindingsView(report(tk, { findings: [finding({ line: 12, at_ms: 139336 })] }), tk));
    assert.match(shown(html), /Findings that need attention: 1/);
    const button = html.match(/<button type="button" class="src-finding src-finding--seek" data-seek-video="A" data-seek-ms="139336"[^>]*>/);
    assert.ok(button, html);
    assert.ok(button[0].includes(' title="Play from here" data-i18n-title="src_findings.seek_title"'), button[0]);
    assert.ok(button[0].includes(' data-player-keys'), 'Space after a click on the row is the player\'s');
    const text = shown(html);
    assert.match(text, /Not in video/);
    assert.match(text, /Line 12/);
    assert.match(text, /expected in A · 2:19/);
    assert.match(text, /A passage no video carries/);
    assert.match(text, /Witness: subtitles and whisper/);
  });

  it('writes each part of a row in its own element, the words with their key', () => {
    const tk = talk();
    const html = render(sourceFindingsView(report(tk, { findings: [finding({ line: 12, at_ms: 139336 })] }), tk));
    assert.ok(html.includes('<span data-i18n="src_findings.kind_not_in_video" class="src-finding__kind src-finding__kind--not_in_video">Not in video</span>'), html);
    assert.match(html, /<span data-i18n="src_findings\.line" data-i18n-args="[^"]*" class="src-finding__line">Line 12<\/span>/);
    assert.match(html, /<span data-i18n="src_findings\.expected_at" data-i18n-args="[^"]*" class="src-finding__time">expected in A · 2:19<\/span>/);
    const wording = render(sourceFindingsView(report(tk, { verdict: 'clean', findings: [
      finding({ kind: 'wording', line: 23, text: 'x -> y' })] }), tk));
    assert.ok(wording.includes('<span class="src-finding__time">A · 2:19</span>'), 'a time on its own has no words to translate');
  });

  it('reads in the other language once the keys it carries are resolved there', () => {
    const l = newI18n('en');
    const tk = talk();
    const html = renderSourceFindings(sourceFindingsView(report(tk, { findings: [finding({ line: 12 })] }), tk),
      { t: l.t, esc, safeHref, repo: REPO, talkId: ID });
    l.setLang('uk');
    const stamps = [...html.matchAll(/ data-i18n="([^"]+)"(?: data-i18n-args="([^"]*)")?/g)]
      .map((m) => l.fromStamp(m[1], m[2] ? m[2].replace(/&quot;/g, '"') : null).plainText());
    assert.ok(stamps.includes('Потребують уваги: 1'), stamps.join(' | '));
    assert.ok(stamps.includes('Немає у відео'), stamps.join(' | '));
    assert.ok(stamps.includes('Рядок 12'), stamps.join(' | '));
    assert.ok(stamps.includes('мало б бути в A · 2:19'), stamps.join(' | '));
    assert.ok(stamps.includes('Свідчать: субтитри і whisper'), stamps.join(' | '));
    assert.ok(stamps.includes('EN-перевірка: потребує уваги'), stamps.join(' | '));
  });

  it('renders a row without a time as plain text, not a control', () => {
    const tk = talk();
    const html = render(sourceFindingsView(report(tk, { findings: [
      finding({ kind: 'not_in_transcript', video: null, at_ms: null, line: 9, witness: 'srt' }),
    ] }), tk));
    assert.ok(!html.includes('<button'));
    assert.match(html, /<div class="src-finding">/);
    assert.match(shown(html), /Near line 9/);
    assert.match(shown(html), /no time in a video/);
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
    assert.match(shown(html), /Declared differences \(1\)/);
    assert.match(shown(html), /declared: end of side one/);
    assert.match(html, /<details class="src-findings__wording"><summary data-i18n="src_findings\.wording" data-i18n-args="[^"]*">Wording \(1\)[^<]*<\/summary>/);
    assert.ok(html.includes('itsel,f -&gt; itself,'));
  });

  it('heads each video\'s findings with its name and their number', () => {
    const tk = talk();
    const html = render(sourceFindingsView(report(tk, { findings: [
      finding({ video: 'B', line: 5, text: 'in B' }),
      finding({ video: 'A', line: 40, text: 'second in A' }),
      finding({ video: 'A', line: 12, text: 'first in A' }),
      finding({ kind: 'not_in_transcript', video: null, at_ms: null, line: 1, text: 'nowhere' }),
      finding({ kind: 'wording', video: 'B', line: 3, text: 'x -> y' }),
    ] }), tk));
    const heads = [...html.matchAll(/<h4 [^>]*class="src-findings__video"[^>]*>(.*?)<\/h4>/g)].map((m) => shown(m[1]));
    assert.deepStrictEqual(heads, ['A (2)', 'B (1)', 'Without a video (1)', 'B (1)']);
    const order = ['>A (2)<', 'first in A', 'second in A', '>B (1)<', 'in B', 'Without a video (1)', 'nowhere', 'x -&gt; y']
      .map((part) => html.indexOf(part));
    assert.ok(order.every((at, i) => at !== -1 && (i === 0 || at > order[i - 1])), order.join(','));
    assert.strictEqual(html.match(/<ol class="src-findings__list">/g).length, 4, 'a list under each heading');
    assert.match(html, /<details class="src-findings__wording"><summary[^>]*>[^<]*<\/summary><h4 class="src-findings__video">B \(1\)<\/h4>/);
  });

  it('heads nothing when the findings name one video', () => {
    const tk = talk();
    const html = render(sourceFindingsView(report(tk, { findings: [
      finding({ line: 12 }), finding({ kind: 'not_in_transcript', video: null, at_ms: null, line: 9 }),
    ] }), tk));
    assert.ok(!html.includes('src-findings__video'), html);
    assert.strictEqual(html.match(/<ol class="src-findings__list">/g).length, 1);
  });

  it('escapes the name of a video in its heading', () => {
    const tk = talk();
    const html = render(sourceFindingsView(report(tk, { findings: [
      finding({ video: 'A' }), finding({ video: '<b>B' }),
    ] }), tk));
    assert.ok(html.includes('<h4 class="src-findings__video">&lt;b&gt;B (1)</h4>'), html);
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

describe('renderSourceFindings — accepting and revoking', () => {
  const { renderSourceAcceptBar } = require('../site/js/source_check_findings');
  const { createAcceptDrafts, sourceFindingKey, buildAcceptPackage } = require('../site/js/source_accept_state');
  const USER = { login: 'tester', id: 42 };

  function memoryStorage() {
    const data = {};
    return { getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); }, removeItem: (k) => { delete data[k]; } };
  }

  const tk = talk();
  const view = sourceFindingsView(report(tk, { findings: [
    finding({ line: 5, text: 'Public Program, day 2, Munich' }),
    finding({ line: 6, text: 'uh, yes.' }),
    finding({ kind: 'order', line: 7, text: 'spoken after lines 1-2: one two three' }),
    finding({ line: 3, text: 'end of side one of tape', accepted: 'tape note', accepted_by: { login: 'tester', id: 42 },
      accepted_declarations: [{ kind: 'not_in_video', video: null, text: 'end of side one' }] }),
  ] }), tk);
  const [open5, short6, order7] = view.open;
  const [declared3] = view.declared;

  function accept(over) {
    const drafts = createAcceptDrafts(memoryStorage(), ID);
    (over && over.picks || []).forEach(([r, d]) => drafts.set(sourceFindingKey(r), d));
    const lockedKeys = (over && over.lockedKeys) || [];
    return Object.assign({ drafts, lock: { state: 'free' }, lockedKeys, sending: null, cancelArmed: false, showClosed: false,
      pkg: buildAcceptPackage(view, drafts, USER, lockedKeys) }, over || {});
  }

  function renderWith(acceptOpts) {
    return renderSourceFindings(view, { t, esc, safeHref, repo: REPO, talkId: ID, accept: acceptOpts });
  }

  it('without_accept_options_html_has_no_controls', () => {
    const html = render(view);
    assert.ok(!/<input|<textarea|src-accept-bar/.test(html), html);
  });

  it('accepted_row_names_its_author_for_everyone', () => {
    assert.match(shown(render(view)), /declared: tape note · accepted by @tester/);
  });

  it('writer_sees_a_checkbox_per_eligible_row_and_none_for_order', () => {
    const html = renderWith(accept());
    assert.ok(html.includes('data-accept-key="' + esc(sourceFindingKey(open5)) + '" data-accept-action="accept"'));
    assert.match(html, /<input type="checkbox"[^>]*data-accept-action="accept"[^>]*disabled[^>]*title="Too few words[^"]*" data-i18n-title="src_accept\.why_short"/);
    assert.ok(!html.includes(esc(sourceFindingKey(order7)) + '" data-accept-action'));
    assert.ok(html.includes('data-accept-key="' + esc(sourceFindingKey(declared3)) + '" data-accept-action="revoke"'));
  });

  it('selected_row_shows_its_comment_field_with_the_draft', () => {
    const html = renderWith(accept({ picks: [[open5, { selected: true, action: 'accept', comment: 'a <heading>' }]] }));
    assert.match(html, /<textarea class="src-finding__comment"[^>]*data-comment-key="[^"]+"[^>]*>a &lt;heading&gt;<\/textarea>/);
    assert.match(html, /<textarea [^>]* placeholder="Why this is not an error[^"]*" data-i18n-placeholder="src_accept\.comment_placeholder">/);
    assert.match(html, /<input type="checkbox"[^>]*checked/);
  });

  it('checkbox_and_comment_live_outside_the_seek_button', () => {
    const html = renderWith(accept({ picks: [[open5, { selected: true, action: 'accept', comment: 'x' }]] }));
    for (const button of html.match(/<button[^>]*src-finding--seek[\s\S]*?<\/button>/g)) {
      assert.ok(!/<input|<textarea/.test(button), button);
    }
  });

  it('action_bar_counts_selection_and_disables_send_when_a_comment_is_missing', () => {
    const ready = renderWith(accept({ picks: [[open5, { selected: true, action: 'accept', comment: 'x' }]] }));
    assert.match(ready, /<button[^>]*data-accept-send[^>]*>Send \(1\)<\/button>/);
    assert.ok(!/data-accept-send[^>]*disabled/.test(ready));
    const missing = renderWith(accept({ picks: [[open5, { selected: true, action: 'accept', comment: '' }]] }));
    assert.match(missing, /data-accept-send[^>]*disabled/);
    assert.match(shown(missing), /Missing a comment: 1/);
  });

  it('no_bar_without_a_selection_or_a_package_on_its_way', () => {
    assert.ok(!renderWith(accept()).includes('src-accept-bar'));
  });

  it('send_is_disabled_while_a_package_is_on_its_way', () => {
    const pr = { number: 9, html_url: 'https://github.com/x/pull/9' };
    const html = renderWith(accept({ picks: [[open5, { selected: true, action: 'accept', comment: 'x' }]], lock: { state: 'open', pr } }));
    assert.match(html, /data-accept-send[^>]*disabled/);
  });

  it('package_status_stands_above_the_list_with_its_steps', () => {
    const pr = { number: 9, html_url: 'https://github.com/x/pull/9' };
    const html = renderWith(accept({ lock: { state: 'open', pr } }));
    assert.ok(html.indexOf('src-accept-lock--open') < html.indexOf('src-findings__list'), 'status first');
    assert.match(html, /src-accept-lock--open[^"]*is-busy/);
    assert.ok(html.includes('<li data-i18n="src_accept.step_pr" class="src-accept-step is-done">PR opened</li>'
      + '<li data-i18n="src_accept.step_merge" class="src-accept-step is-running">CI checks and merge</li>'
      + '<li data-i18n="src_accept.step_check" class="src-accept-step">EN check recomputed</li>'), html);
    assert.ok(html.includes('<p data-i18n="src_accept.affects" class="src-accept-lock__note">'), html);
    const merged = renderWith(accept({ lock: { state: 'merged_waiting', pr } }));
    assert.match(merged, /is-done">PR opened[\s\S]*is-done">CI checks and merge[\s\S]*is-running">EN check recomputed/);
    const fell = renderWith(accept({ lock: { state: 'check_fell', pr, run: { href: 'https://github.com/x/r/1', state: 'failed' } } }));
    assert.match(fell, /is-failed">EN check recomputed/);
    assert.ok(!/src-accept-lock--check_fell[^"]*is-busy/.test(fell));
  });

  it('a_package_being_sent_shows_its_status_card', () => {
    const html = renderWith(accept({ picks: [[open5, { selected: true, action: 'accept', comment: 'x' }]], sending: 'pending.commit' }));
    assert.match(html, /src-accept-lock--sending[^"]*is-busy[\s\S]*Sending the package/);
    assert.ok(html.includes('<li data-i18n="src_accept.step_pr" class="src-accept-step is-running">PR opened</li>'), html);
  });

  it('send_is_off_until_the_package_state_is_known', () => {
    const html = renderWith(accept({ picks: [[open5, { selected: true, action: 'accept', comment: 'x' }]], lock: { state: 'unknown' } }));
    assert.match(html, /data-accept-send[^>]*disabled/);
    assert.ok(!html.includes('src-accept-lock'));
  });

  it('lock_banner_per_state', () => {
    const pr = { number: 9, html_url: 'https://github.com/x/pull/9' };
    const open = renderWith(accept({ lock: { state: 'open', pr } }));
    assert.match(open, /src-accept-lock--open/);
    assert.match(open, /Package in progress: <span><a href="https:\/\/github.com\/x\/pull\/9" target="_blank" rel="noopener">PR #9<\/a><\/span>\./);
    assert.match(open, /<button[^>]*data-accept-cancel[^>]*>Withdraw package<\/button>/);
    assert.match(open, /<span data-i18n="src_accept\.lock_open"[^>]* class="src-accept-lock__text">Package in progress: <span><a [^>]*>PR #9<\/a><\/span>\.<\/span> <button/);
    assert.match(renderWith(accept({ lock: { state: 'open', pr }, cancelArmed: true })), /data-accept-cancel[^>]*>Really withdraw\?</);
    assert.match(renderWith(accept({ lock: { state: 'merged_waiting', pr } })), /src-accept-lock--merged_waiting[\s\S]*PR #9<\/a><\/span> merged, waiting for the check/);
    const fell = renderWith(accept({ lock: { state: 'check_fell', pr, run: { href: 'https://github.com/x/actions/runs/1', state: 'failed' } } }));
    assert.match(fell, /The check did not recompute[\s\S]*href="https:\/\/github.com\/x\/actions\/runs\/1"/);
    assert.match(fell, /<span class="src-accept-lock__text"><span data-i18n="src_accept\.lock_fell">[^<]*<\/span> <a data-i18n="src_accept\.lock_fell_run" href="[^"]*" target="_blank" rel="noopener">Run<\/a><\/span>/);
    assert.ok(!renderWith(accept({ lock: { state: 'closed', pr } })).includes('src-accept-lock'));
    assert.match(renderWith(accept({ lock: { state: 'closed', pr }, showClosed: true })), /PR #9<\/a><\/span> closed without merging/);
  });

  it('the_lock_sentence_keeps_its_link_when_it_is_redrawn_in_the_other_language', () => {
    const l = newI18n('en');
    const pr = { number: 9, html_url: 'https://github.com/x/pull/9?a=1&b=2' };
    const html = renderSourceFindings(view, { t: l.t, esc, safeHref, repo: REPO, talkId: ID,
      accept: accept({ lock: { state: 'merged_waiting', pr } }) });
    const stamp = html.match(/<span data-i18n="src_accept\.lock_merged" data-i18n-args="([^"]*)"/);
    const unescaped = stamp[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&');
    l.setLang('uk');
    assert.strictEqual(l.fromStamp('src_accept.lock_merged', unescaped).inner(),
      '<span><a href="https://github.com/x/pull/9?a=1&amp;b=2" target="_blank" rel="noopener">PR #9</a></span>'
      + ' змерджено, чекаємо перерахунку перевірки.');
  });

  it('a_package_whose_address_is_no_link_is_named_by_its_number_alone', () => {
    const pr = { number: 9, html_url: 'javascript:alert(1)' };
    const html = renderWith(accept({ lock: { state: 'open', pr } }));
    assert.match(html, /Package in progress: <span>PR #9<\/span>\./);
    assert.ok(!html.includes('javascript:'), html);
  });

  it('inflight_rows_are_disabled_and_marked', () => {
    const pr = { number: 9, html_url: 'https://github.com/x/pull/9' };
    const html = renderWith(accept({ lock: { state: 'open', pr }, lockedKeys: [sourceFindingKey(open5)] }));
    assert.match(html, /<li class="src-finding-item is-locked"[\s\S]*?disabled[\s\S]*?<span data-i18n="src_accept\.inflight"[^>]* class="src-finding__inflight">on its way · PR #9<\/span>/);
  });

  it('reopen_warning_lists_other_findings', () => {
    const decl = { kind: 'not_in_video', video: null, text: 'end of side one' };
    const twin = Object.assign({}, declared3, { line: 4, text: 'the end of side one again', acceptedDeclarations: [decl] });
    const v = Object.assign({}, view, { declared: [declared3, twin] });
    const drafts = createAcceptDrafts(memoryStorage(), ID);
    drafts.set(sourceFindingKey(declared3), { selected: true, action: 'revoke' });
    const html = renderSourceAcceptBar(v, { t, esc, safeHref, accept: { drafts, lock: { state: 'free' }, lockedKeys: [], pkg: buildAcceptPackage(v, drafts, USER, []) } });
    assert.match(shown(html), /Revoking also reopens these findings:Line 4 · the end of side one again/);
  });

  it('an_error_is_shown_in_the_bar', () => {
    const html = renderWith(accept({ error: 'meta.yaml just changed' }));
    assert.match(html, /<p class="src-accept-bar__note src-accept-bar__error" role="alert">meta.yaml just changed<\/p>/);
  });

  it('an_error_of_the_pages_own_is_a_message_and_carries_its_key', () => {
    const html = renderWith(accept({ error: t('src_accept.error_stale') }));
    assert.ok(html.includes('<p data-i18n="src_accept.error_stale" class="src-accept-bar__note src-accept-bar__error" role="alert">'
      + 'meta.yaml just changed on main. Send again.</p>'), html);
  });

  it('a_check_being_recomputed_still_shows_the_lock_banner', () => {
    const pr = { number: 9, html_url: 'https://github.com/x/pull/9' };
    const a = accept({ lock: { state: 'merged_waiting', pr } });
    a.pkg = buildAcceptPackage({ status: 'pending' }, a.drafts, USER, []);
    const html = renderSourceFindings({ status: 'pending' }, { t, esc, safeHref, repo: REPO, talkId: ID, accept: a });
    assert.match(html, /src-accept-lock--merged_waiting/);
  });

  it('a_sending_bar_names_the_step_and_refuses_a_second_click', () => {
    const html = renderWith(accept({ picks: [[open5, { selected: true, action: 'accept', comment: 'x' }]], sending: 'pending.commit' }));
    assert.match(html, /<button data-i18n="pending\.commit"[^>]*data-accept-send[^>]*aria-disabled="true"[^>]*>Committing the file…<\/button>/);
  });
});
