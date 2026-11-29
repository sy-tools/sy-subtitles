// Decides which action links a talk card shows on the index. Single source:
// loaded by the browser via <script src="js/talk_actions.js"> in site/index.html
// AND required by the Node test suite — no inline mirror.
//
//   preview ("View translation")   — needs subtitles on a playable video
//                                     (a video with both an SRT and a source a
//                                     player can play — js/video_player.js).
//   review  ("Review")             — offered when there is anything to review: an
//                                     EN or a UK transcript, or subtitles on any
//                                     video (playable or not). A talk with only
//                                     the English text is reviewed before it is
//                                     translated; review runs in transcript mode
//                                     by default.
//   take    ("Take for review")    — keeps the old rule, EN+UK transcripts: a
//                                     translator can only take what has a
//                                     translation to review.
function talkActionVisibility(tk) {
  tk = tk || {};
  var videos = tk.videos || [];
  var playable = typeof isPlayableSource === 'function' ? isPlayableSource : require('./video_player').isPlayableSource;
  var hasPlayableSrt = videos.some(function (v) {
    return v && v.hasSrt && playable(v.source);
  });
  return {
    preview: hasPlayableSrt,
    review: !!(tk.hasEn || tk.hasUk || videos.some(function (v) { return v && v.hasSrt; })),
    take: !!(tk.hasEn && tk.hasUk),
  };
}

// The review screen defaults to English | Ukrainian. A talk that lacks one of
// them would show an empty column of editable cells that could only create a
// transcript nobody asked for, so a missing language falls back to the first
// transcript the talk has (English first). `available` empty/unknown = the
// manifest says nothing, so the pair is left as asked.
function reviewColumnLangs(langs, available) {
  var have = available || [];
  if (!have.length) return { left: langs.left, right: langs.right };
  var fallback = have.indexOf('en') !== -1 ? 'en' : have.slice().sort()[0];
  function pick(lang) { return have.indexOf(lang) !== -1 ? lang : fallback; }
  return { left: pick(langs.left), right: pick(langs.right) };
}

// A talk with subtitles but no transcript at all has nothing to show in the
// review's transcript mode, so it opens on the subtitles of its first video
// that has them. null = the transcript mode has something to show.
function subtitlesOnlyReviewVideo(tk) {
  if (!tk || (tk.transcripts || []).length) return null;
  var withSrt = (tk.videos || []).filter(function (v) { return v && v.hasSrt; });
  return withSrt.length ? withSrt[0].slug : null;
}

// A preview link to a text-only talk (no counted video) has no
// player to open, so it lands on the transcript review. null = no redirect;
// an unknown talk (manifest not loaded) is left to the preview's own handling.
// countedVideos comes from js/pipeline_stages.js, loaded before this file.
function previewRedirect(tk) {
  if (!tk || !tk.id || !tk.title) return null;  // meta.yaml not loaded: unknown, not text-only
  var counted = typeof countedVideos === 'function' ? countedVideos : require('./pipeline_stages').countedVideos;
  return counted(tk).length === 0 ? '#/review/' + tk.id : null;
}

function isPreviewableVideo(v) {
  var playable = typeof isPlayableSource === 'function' ? isPlayableSource : require('./video_player').isPlayableSource;
  return !!(v && v.hasSrt && playable(v.source));
}

// The video the card's preview link opens: the last-viewed one while it can
// still be previewed, else the first that can. null = nothing to preview.
function previewTargetVideo(tk, lastSlug) {
  var valid = ((tk && tk.videos) || []).filter(isPreviewableVideo);
  return (lastSlug && valid.find(function (v) { return v.slug === lastSlug; })) || valid[0] || null;
}

// The Preview · Review switcher in the header of a talk's two screens offers
// exactly what the talk's card offers. The preview opens the video the screen
// is on (the preview's own, the review's docked player) when it can be
// previewed, and otherwise the card's choice.
function screenSwitchTargets(tk, videoSlug, lastSlug) {
  var actions = talkActionVisibility(tk);
  var video = null;
  if (actions.preview) {
    video = ((tk.videos || []).find(function (v) { return v.slug === videoSlug && isPreviewableVideo(v); }))
      || previewTargetVideo(tk, lastSlug);
  }
  return {
    preview: video ? '#/preview/' + tk.id + '/' + video.slug : null,
    review: actions.review ? '#/review/' + tk.id : null,
  };
}

// amruta_url comes from meta.yaml, which a PR or the bookmarklet writes, so it
// passes the same scheme allowlist as the card's link. Returned unescaped: it
// goes into an href property, not into HTML.
function talkAmrutaHref(tk) {
  var url = (tk && tk.amrutaUrl) || '';
  var allowed = typeof safeHref === 'function' ? safeHref : require('./html_escape').safeHref;
  return allowed(url) ? url : '';
}

// The playback position the switcher carries to the other screen. In memory
// and taken once: it survives the hash change, while a reload or a pasted
// deep link starts with nothing.
function makeScreenHandoff() {
  var held = null;
  return {
    give: function (talkId, videoSlug, sec) {
      var ok = typeof sec === 'number' && isFinite(sec) && sec >= 0;
      held = ok ? { talkId: talkId, videoSlug: videoSlug, sec: sec } : null;
    },
    take: function (talkId) {
      var h = held;
      held = null;
      return h && h.talkId === talkId ? { videoSlug: h.videoSlug, sec: h.sec } : null;
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    talkActionVisibility: talkActionVisibility,
    previewTargetVideo: previewTargetVideo,
    screenSwitchTargets: screenSwitchTargets,
    talkAmrutaHref: talkAmrutaHref,
    makeScreenHandoff: makeScreenHandoff,
    previewRedirect: previewRedirect,
    reviewColumnLangs: reviewColumnLangs,
    subtitlesOnlyReviewVideo: subtitlesOnlyReviewVideo,
  };
}
