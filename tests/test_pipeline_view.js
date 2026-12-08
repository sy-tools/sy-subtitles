// The talk card's status badge and the pipeline diagram under it
// (site/js/pipeline_view.js).
const { describe, it } = require('node:test');
const assert = require('node:assert');

const { esc, safeHref } = require('../site/js/html_escape');
const { renderStatusBadge, renderPipelineDAG } = require('../site/js/pipeline_view');

const { create: createI18n } = require('../site/js/i18n_msg');
const { I18N, PLURALS } = require('../site/js/i18n_strings');
const t = createI18n({ dict: I18N, plurals: PLURALS, lang: 'en', strict: true }).t;

const REPO = 'sy-tools/sy-subtitles';

// The words of a message as the dictionary has them.
const en = (key) => I18N.en[key];
// What the reader sees: the markup without its tags.
const shown = (html) => html.replace(/<[^>]*>/g, '')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const attr = (html, name) => {
  const m = html.match(new RegExp(' ' + name + '="([^"]*)"'));
  return m ? m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&') : null;
};

describe('renderStatusBadge', () => {
  const badge = (status, reviewSt) => renderStatusBadge(status, reviewSt, t, esc, safeHref, REPO);

  it('approved — span with correct class', () => {
    var html = badge('approved', null);
    assert.ok(html.includes('class="review-badge approved"'));
    assert.ok(html.includes('approved'));
    assert.ok(html.startsWith('<span'));
  });

  it('in-review with reviewer — shows name', () => {
    var html = badge('in-review', { status: 'in-progress', reviewer: 'IrynaFil', issue_number: 5 });
    assert.strictEqual(shown(html), 'in review (IrynaFil)');
    assert.ok(html.includes('href="https://github.com'));
    assert.ok(html.includes('/issues/5'));
  });

  it('in-review without reviewer — no name', () => {
    var html = badge('in-review', { status: 'in-progress', issue_number: 3 });
    assert.ok(html.includes('in review'));
    assert.ok(!html.includes('('));
  });

  it('ready-for-review — needs review label', () => {
    var html = badge('ready-for-review', { status: 'pending', issue_number: 7 });
    assert.ok(html.includes('needs review'));
    assert.ok(html.includes('class="review-badge ready-for-review"'));
  });

  it('in-progress — pending label, no link', () => {
    var html = badge('in-progress', null);
    assert.ok(html.includes('pending'));
    assert.ok(html.startsWith('<span'));
  });

  it('with issue_number — renders as link', () => {
    var html = badge('approved', { status: 'approved', issue_number: 10 });
    assert.ok(html.startsWith('<a'));
    assert.ok(html.includes('target="_blank"'));
  });

  it('without issue_number — renders as span', () => {
    var html = badge('approved', { status: 'approved', issue_number: null });
    assert.ok(html.startsWith('<span'));
  });

  it('links to the issue in the repository it was given', () => {
    var html = badge('approved', { issue_number: 10 });
    assert.ok(html.includes('href="https://github.com/sy-tools/sy-subtitles/issues/10"'));
  });

  it('escapes the reviewer name', () => {
    var html = badge('in-review', { reviewer: '<img src=x onerror=alert(1)>' });
    assert.ok(html.includes('>in review (&lt;img src=x onerror=alert(1)&gt;)</span>'), html);
    assert.ok(!html.includes('<img'));
  });

  it('carries its key and the reviewer, so a language switch redraws it', () => {
    var html = badge('in-review', { reviewer: 'IrynaFil' });
    assert.strictEqual(attr(html, 'data-i18n'), 'badge.in_review_by');
    assert.deepStrictEqual(JSON.parse(attr(html, 'data-i18n-args')),
      { status: { $t: 'badge.in_review' }, reviewer: 'IrynaFil' });
    assert.strictEqual(attr(badge('approved', null), 'data-i18n'), 'badge.approved');
  });

  it('shows a status it has no words for as it is named', () => {
    var html = badge('archived', null);
    assert.strictEqual(html, '<span class="review-badge archived">archived</span>');
  });

  it('escapes an issue number that tries to leave the href', () => {
    var html = badge('approved', { issue_number: '1"><b>' });
    assert.ok(html.includes('/issues/1&quot;&gt;&lt;b&gt;" target="_blank"'));
  });
});

describe('renderPipelineDAG', () => {
  const stagesOf = (over) => Object.assign({ nVideos: 1 }, over);
  const dag = (stages, st) => renderPipelineDAG({ id: '2001-01-01_Talk' }, stages, st, t, esc, safeHref, REPO);
  // A node whose whole content is its label, as the markup writes it.
  const node = (key, rest) => '<span data-i18n="' + key + '" ' + rest + '>' + en(key) + '</span>';

  it('labels every node with a message that carries its key', () => {
    var html = dag(stagesOf(), null);
    ['pipe.ai_transcribed', 'pipe.ai_translated', 'pipe.ai_reviewed',
      'pipe.srt', 'pipe.issue', 'pipe.review', 'pipe.approved'].forEach((k) => {
      assert.ok(html.includes(' data-i18n="' + k + '"'), k + ' node missing');
      assert.ok(html.includes('>' + en(k) + '<'), k + ' node has no words');
    });
  });

  it('has no "added" node: a card exists only for a talk that was added', () => {
    assert.ok(!dag(stagesOf(), null).includes('pipe.added'));
    assert.ok(!dag(stagesOf({ textOnly: true }), null).includes('pipe.added'));
  });

  it('starts a text-only talk at its translation', () => {
    var html = dag(stagesOf({ textOnly: true, translated: true }), null);
    assert.ok(html.startsWith('<div class="pipe-dag">' + node('pipe.ai_translated', 'class="pipe-node done"')), html);
  });

  it('links the issue node to the review issue', () => {
    var html = dag(stagesOf({ hasIssue: true }), { issue_number: 12 });
    assert.ok(html.includes('<a data-i18n="pipe.issue" href="https://github.com/sy-tools/sy-subtitles/issues/12"'
      + ' class="pipe-node done">issue</a>'), html);
  });

  it('draws the issue node as plain text while the talk has no issue', () => {
    var html = dag(stagesOf(), null);
    assert.ok(html.includes(node('pipe.issue', 'class="pipe-node"')), html);
  });

  it('escapes an issue number that tries to leave the href', () => {
    var html = dag(stagesOf({ hasIssue: true }), { issue_number: '1"><b>' });
    assert.ok(html.includes('/issues/1&quot;&gt;&lt;b&gt;" class="pipe-node done"'));
  });

  it('puts the subtitles count of a talk with several videos on its own line', () => {
    var html = dag(stagesOf({ nVideos: 2, whisperProgress: '1/2', srtProgress: '0/2', srt: true }), null);
    var srt = html.match(/<span class="pipe-node pipe-node--lines done"[^>]*>.*?<\/span><\/span>/)[0];
    assert.strictEqual(attr(srt, 'title'), 'ai-subtitles 0/2');
    assert.strictEqual(attr(srt, 'data-i18n-title'), 'pipe.node_count');
    assert.ok(srt.endsWith('>' + node('pipe.srt', 'class="pipe-node__line"')
      + '<span class="pipe-node__line">0/2</span></span>'), srt);
  });

  it('keeps the transcription count on the same line as its label', () => {
    var html = dag(stagesOf({ nVideos: 2, whisperProgress: '1/2', srtProgress: '0/2' }), null);
    var transcribed = html.match(/<span data-i18n="pipe\.node_count"[^>]*>[^<]*<\/span>/)[0];
    assert.ok(transcribed.endsWith(' class="pipe-node">ai-transcribed 1/2</span>'), transcribed);
    assert.deepStrictEqual(JSON.parse(attr(transcribed, 'data-i18n-args')),
      { label: { $t: 'pipe.ai_transcribed' }, count: '1/2' });
  });

  it('keeps a one-video talk\'s nodes on one line, without a count', () => {
    var html = dag(stagesOf({ whisperProgress: '1/1', srtProgress: '1/1' }), null);
    assert.ok(html.includes(node('pipe.ai_transcribed', 'class="pipe-node"')), html);
    assert.ok(html.includes(node('pipe.srt', 'class="pipe-node"')), html);
  });

  it('marks the review node by how far the review has got', () => {
    assert.ok(dag(stagesOf(), null).includes(node('pipe.review', 'class="pipe-node"')));
    assert.ok(dag(stagesOf({ review: true }), null).includes(node('pipe.review', 'class="pipe-node done in-review"')));
    assert.ok(dag(stagesOf({ approved: true }), null).includes(node('pipe.review', 'class="pipe-node done approved"')));
  });

  it('leaves transcription and subtitles out for a text-only talk', () => {
    var html = dag(stagesOf({ textOnly: true, translated: true }), null);
    assert.ok(!html.includes('pipe.ai_transcribed'));
    assert.ok(!html.includes('pipe.srt'));
    assert.ok(html.includes(node('pipe.ai_translated', 'class="pipe-node done"')));
  });
});

describe('renderPipelineDAG: the EN source check node', () => {
  const ID = '2001-01-01_Talk';
  const FINDINGS = '#/review/' + ID + '/findings';
  const stagesOf = (over) => Object.assign(
    { nVideos: 1, sourceCheck: 'pending', sourceCheckNoSrt: [], sourceCheckHasRecord: true }, over);
  const dag = (stages) => renderPipelineDAG({ id: ID }, stages, null, t, esc, safeHref, REPO);
  const checkNode = (html) => (html.match(
    /<(a|span) [^>]*data-src-check="[^"]*"[^>]*>(?:<span [^>]*class="pipe-node__line">[^<]*<\/span>)+<\/(a|span)>/) || [''])[0];
  // Each line by the key of its message: the words are the dictionary's.
  const lines = (node) => [...node.matchAll(/<span data-i18n="([^"]+)" class="pipe-node__line">([^<]*)<\/span>/g)]
    .map((m) => { assert.strictEqual(m[2], en(m[1])); return m[1]; });

  it('node shows attention and opens the findings on the review screen, in the same tab', () => {
    var node = checkNode(dag(stagesOf({ sourceCheck: 'attention' })));
    assert.ok(node.startsWith('<a href="' + FINDINGS + '"'), node);
    assert.ok(!node.includes('target='), node);
    assert.ok(node.includes('pipe-node pipe-node--lines src-attention'), node);
    assert.deepStrictEqual(lines(node), ['pipe.src_check', 'src_check.attention']);
  });

  it('stacks its label one part per line, so the row stays one line wide', () => {
    var node = checkNode(dag(stagesOf({ sourceCheck: 'attention', sourceCheckNoSrt: ['Video-B'] })));
    assert.deepStrictEqual(lines(node), ['pipe.src_check', 'src_check.attention', 'src_check.no_srt']);
  });

  it('keeps the whole label, as one sentence, in the tooltip', () => {
    var node = checkNode(dag(stagesOf({ sourceCheck: 'attention', sourceCheckNoSrt: ['Video-B'] })));
    assert.strictEqual(attr(node, 'title'), 'EN check: attention · no EN subtitles');
    assert.strictEqual(attr(node, 'data-i18n-title'), 'src_check.label_no_srt');
  });

  it('draws clean as done and failed in its own colour, both linked', () => {
    var clean = checkNode(dag(stagesOf({ sourceCheck: 'clean' })));
    assert.ok(clean.includes('class="pipe-node pipe-node--lines done"') && clean.includes(FINDINGS), clean);
    var failed = checkNode(dag(stagesOf({ sourceCheck: 'failed' })));
    assert.ok(failed.includes('pipe-node pipe-node--lines src-failed') && failed.includes(FINDINGS), failed);
  });

  it('links pending too while a record exists: the findings pane says it is being recomputed', () => {
    var node = checkNode(dag(stagesOf({ sourceCheck: 'pending' })));
    assert.ok(node.startsWith('<a href="' + FINDINGS + '"'), node);
    assert.deepStrictEqual(lines(node), ['pipe.src_check', 'src_check.pending']);
  });

  it('links pending to the run computing it, in a new tab, rather than to findings not there yet', () => {
    const RUN = 'https://github.com/' + REPO + '/actions/runs/42';
    [true, false].forEach((hasRecord) => {
      var node = checkNode(dag(stagesOf({ sourceCheck: 'pending', sourceCheckHasRecord: hasRecord,
        sourceCheckRun: { href: RUN, state: 'running' } })));
      assert.ok(node.startsWith('<a href="' + RUN + '" target="_blank" rel="noopener" '), node);
      assert.ok(node.includes('pipe-node pipe-node--lines src-pending'), node);
      assert.deepStrictEqual(lines(node), ['pipe.src_check', 'src_check.pending']);
    });
  });

  it('says a pending check\'s run fell, and links that run', () => {
    const RUN = 'https://github.com/' + REPO + '/actions/runs/41';
    var node = checkNode(dag(stagesOf({ sourceCheck: 'pending', sourceCheckRun: { href: RUN, state: 'failed' } })));
    assert.ok(node.startsWith('<a href="' + RUN + '" target="_blank" rel="noopener" '), node);
    assert.deepStrictEqual(lines(node), ['pipe.src_check', 'src_check.run_failed']);
    assert.strictEqual(attr(node, 'title'), 'EN check: run failed');
  });

  it('draws pending without a link when there is no record to open', () => {
    var node = checkNode(dag(stagesOf({ sourceCheck: 'pending', sourceCheckHasRecord: false })));
    assert.ok(node.startsWith('<span'), node);
    assert.deepStrictEqual(lines(node), ['pipe.src_check', 'src_check.pending']);
  });

  it('node says no EN subtitles', () => {
    var node = checkNode(dag(stagesOf({ sourceCheck: 'clean', sourceCheckNoSrt: ['Video-B'] })));
    assert.deepStrictEqual(lines(node), ['pipe.src_check', 'src_check.clean', 'src_check.no_srt']);
  });

  it('is the first node, before the translation', () => {
    var html = dag(stagesOf({ sourceCheck: 'clean' }));
    assert.ok(/^<div class="pipe-dag"><(a|span) [^>]*data-src-check/.test(html), html);
    assert.ok(html.indexOf('data-src-check') < html.indexOf('data-i18n="pipe.ai_translated"'));
  });

  it('node absent for text-only', () => {
    var html = dag(stagesOf({ textOnly: true, sourceCheck: null }));
    assert.ok(!html.includes('data-src-check'));
    assert.ok(!html.includes('pipe.src_check'));
  });

  it('node absent when the stages carry no check state', () => {
    assert.ok(!dag(stagesOf({ sourceCheck: null })).includes('data-src-check'));
  });
});
