// The talk card's review-status badge and pipeline diagram, as HTML. `t`,
// `esc`, `safeHref` and `REPO` are arguments, so nothing here reads a global
// the page defines.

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
    return '<span class="pipe-node__line">' + esc(line) + '</span>';
  }).join('');
  var attrs = 'class="pipe-node pipe-node--lines ' + SOURCE_CHECK_NODE_CLASS[state] + '" data-src-check="' + esc(state)
    + '" title="' + esc(label) + '"';
  var runHref = run ? safeHref(run.href || '') : '';
  if (runHref) return '<a href="' + runHref + '" target="_blank" rel="noopener" ' + attrs + '>' + lines + '</a>';
  var href = stages.sourceCheckHasRecord ? safeHref(_sourceCheck.sourceCheckFindingsHref(tk.id)) : '';
  if (href) return '<a href="' + href + '" ' + attrs + '>' + lines + '</a>';
  return '<span ' + attrs + '>' + lines + '</span>';
}

function renderStatusBadge(status, reviewSt, t, esc, safeHref, REPO) {
  var labels = {
    'approved': t('badge.approved'),
    'in-review': t('badge.in_review'),
    'ready-for-review': t('badge.needs_review'),
    'in-progress': t('badge.pending')
  };
  var text = labels[status] || status;
  if (status === 'in-review' && reviewSt && reviewSt.reviewer) text += ' (' + esc(reviewSt.reviewer) + ')';
  var href = safeHref(reviewSt && reviewSt.issue_number ? 'https://github.com/' + REPO + '/issues/' + reviewSt.issue_number : '');
  if (href) return '<a href="' + href + '" target="_blank" rel="noopener" class="review-badge ' + status + '">' + text + '</a>';
  return '<span class="review-badge ' + status + '">' + text + '</span>';
}

function renderPipelineDAG(tk, stages, st, t, esc, safeHref, REPO) {
  // `count` (the subtitles node's per-video progress, "3/4") goes on a line of
  // its own, so the node grows taller rather than wider.
  function node(label, done, href, extraCls, count) {
    var cls = 'pipe-node' + (count ? ' pipe-node--lines' : '') + (done ? ' done' : '') + (extraCls ? ' ' + extraCls : '');
    var attrs = 'class="' + cls + '"' + (count ? ' title="' + esc(label + ' ' + count) + '"' : '');
    var body = count
      ? '<span class="pipe-node__line">' + esc(label) + '</span><span class="pipe-node__line">' + esc(count) + '</span>'
      : esc(label);
    var sh = safeHref(href);
    if (sh) return '<a href="' + sh + '" ' + attrs + '>' + body + '</a>';
    return '<span ' + attrs + '>' + body + '</span>';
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

  var topBranch = node(t('pipe.ai_transcribed') + (several ? ' ' + stages.whisperProgress : ''), stages.whisper);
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
