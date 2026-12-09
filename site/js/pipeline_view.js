// The talk card's review-status badge and pipeline diagram, as HTML. `t` (the
// i18n message for a key), `esc`, `safeHref` and `REPO` are arguments, so
// nothing here reads a global the page defines.

var _sourceCheck = typeof module !== 'undefined' && module.exports
  ? require('./source_check_view')
  : { sourceCheckFindingsHref: sourceCheckFindingsHref, sourceCheckLabel: sourceCheckLabel,
      sourceCheckLabelLines: sourceCheckLabelLines };

var SOURCE_CHECK_NODE_CLASS = { clean: 'done', attention: 'src-attention', failed: 'src-failed', pending: 'src-pending' };

// Opens the talk's findings on the review screen, whose header links the full
// report; while pending, the run behind it instead, going or fallen. Only a
// talk with no record and no such run links nowhere. Its label is the
// longest in the row, so it stacks one part per line rather than push the row
// onto a second line.
function sourceCheckNode(tk, stages, t, esc, safeHref) {
  var state = stages.sourceCheck;
  if (!state) return '';
  var run = state === 'pending' ? stages.sourceCheckRun : null;
  var runState = run ? run.state : '';
  var label = _sourceCheck.sourceCheckLabel(state, stages.sourceCheckNoSrt, t, runState);
  var lines = _sourceCheck.sourceCheckLabelLines(state, stages.sourceCheckNoSrt, t, runState).map(function(line) {
    return line.html('span', { class: 'pipe-node__line' });
  }).join('');
  var attrs = 'class="pipe-node pipe-node--lines ' + SOURCE_CHECK_NODE_CLASS[state] + '" data-src-check="' + esc(state)
    + '"' + label.attr('title');
  var runHref = run ? safeHref(run.href || '') : '';
  if (runHref) return '<a href="' + runHref + '" target="_blank" rel="noopener" ' + attrs + '>' + lines + '</a>';
  var href = stages.sourceCheckHasRecord ? safeHref(_sourceCheck.sourceCheckFindingsHref(tk.id)) : '';
  if (href) return '<a href="' + href + '" ' + attrs + '>' + lines + '</a>';
  return '<span ' + attrs + '>' + lines + '</span>';
}

var STATUS_BADGE_KEYS = {
  'approved': 'badge.approved',
  'in-review': 'badge.in_review',
  'ready-for-review': 'badge.needs_review',
  'in-progress': 'badge.pending'
};

function renderStatusBadge(status, reviewSt, t, esc, safeHref, REPO) {
  var url = reviewSt && reviewSt.issue_number ? 'https://github.com/' + REPO + '/issues/' + reviewSt.issue_number : '';
  var linked = !!safeHref(url);
  var tag = linked ? 'a' : 'span';
  var cls = 'review-badge ' + status;
  var key = STATUS_BADGE_KEYS[status];
  // A status with no words of its own is shown as it is named.
  if (!key) {
    return '<' + tag + (linked ? ' href="' + safeHref(url) + '" target="_blank" rel="noopener"' : '')
      + ' class="' + esc(cls) + '">' + esc(status) + '</' + tag + '>';
  }
  var label = status === 'in-review' && reviewSt && reviewSt.reviewer
    ? t('badge.in_review_by', { status: t(key), reviewer: reviewSt.reviewer })
    : t(key);
  return label.html(tag, linked ? { href: url, target: '_blank', rel: 'noopener', class: cls } : { class: cls });
}

function renderPipelineDAG(tk, stages, st, t, esc, safeHref, REPO) {
  // `count` (the subtitles node's per-video progress, "3/4") goes on a line of
  // its own, so the node grows taller rather than wider.
  function node(label, done, href, extraCls, count) {
    var cls = 'pipe-node' + (count ? ' pipe-node--lines' : '') + (done ? ' done' : '') + (extraCls ? ' ' + extraCls : '');
    var sh = safeHref(href);
    var tag = sh ? 'a' : 'span';
    if (!count) return label.html(tag, sh ? { href: href, class: cls } : { class: cls });
    return '<' + tag + (sh ? ' href="' + sh + '"' : '') + ' class="' + cls + '"'
      + t('pipe.node_count', { label: label, count: count }).attr('title') + '>'
      + label.html('span', { class: 'pipe-node__line' }) + '<span class="pipe-node__line">' + esc(count) + '</span>'
      + '</' + tag + '>';
  }
  function arrow(done) {
    return '<span class="pipe-arrow' + (done ? ' done' : '') + '">&rarr;</span>';
  }

  var several = stages.nVideos > 1;
  var reviewHref = st && st.issue_number ? 'https://github.com/' + REPO + '/issues/' + st.issue_number : '';
  var reviewNode = node(t('pipe.review'), stages.review || stages.approved, '', stages.approved ? 'approved' : (stages.review ? 'in-review' : ''))
    + arrow(stages.approved)
    + node(t('pipe.approved'), stages.approved);

  // A text-only talk has no video: no whisper, no subtitles — the translation is the
  // whole build, and the issue follows it.
  if (stages.textOnly) {
    return '<div class="pipe-dag">'
      + node(t('pipe.ai_translated'), stages.translated) + arrow(stages.translated)
      + node(t('pipe.ai_reviewed'), stages.reviewed) + arrow(stages.translated && stages.hasIssue)
      + node(t('pipe.issue'), stages.hasIssue, reviewHref) + arrow(stages.hasIssue)
      + reviewNode
      + '</div>';
  }

  var transcribed = several
    ? t('pipe.node_count', { label: t('pipe.ai_transcribed'), count: stages.whisperProgress })
    : t('pipe.ai_transcribed');
  var topBranch = node(transcribed, stages.whisper);
  var bottomBranch = node(t('pipe.ai_translated'), stages.translated)
    + arrow(stages.translated) + node(t('pipe.ai_reviewed'), stages.reviewed);

  var aiFork = '<div class="pipe-fork">'
    + '<div class="pipe-row">' + topBranch + '</div>'
    + '<div class="pipe-row">' + bottomBranch + '</div>'
    + '</div>';

  var joinFork = '<div class="pipe-fork">'
    + '<div class="pipe-row">' + aiFork + arrow(stages.whisper && stages.reviewed) + node(t('pipe.srt'), stages.srt, '', '', several ? stages.srtProgress : '') + '</div>'
    + '<div class="pipe-row">' + node(t('pipe.issue'), stages.hasIssue, reviewHref) + '</div>'
    + '</div>';

  var checkNode = sourceCheckNode(tk, stages, t, esc, safeHref);
  return '<div class="pipe-dag">'
    + (checkNode ? checkNode + arrow(stages.sourceCheck === 'clean') : '')
    + joinFork + arrow(stages.srt && stages.hasIssue)
    + reviewNode
    + '</div>';
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { renderStatusBadge: renderStatusBadge, renderPipelineDAG: renderPipelineDAG };
}
