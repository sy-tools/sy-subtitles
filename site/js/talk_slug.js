// Canonical talk-folder slugify — JS source of truth, twin of tools/talk_slug.py.
//
// The SPA names a talk folder `{date}_{slugify(title)}`; tools/download.py uses
// the Python twin so a locally-downloaded talk lands in the SAME folder. Keep
// the two byte-for-byte equivalent (shared fixture tests/fixtures/slug_cases.json).

var SLUG_MAX_LEN = 108;

// Case is PRESERVED, not title-cased: "Raksha Bandhan and Maryadas" ->
// "Raksha-Bandhan-and-Maryadas". A slug longer than SLUG_MAX_LEN is cut back
// to its last whole word; a single word longer than the limit is cut hard.
function slugify(text) {
  var slug = String(text == null ? '' : text)
    .replace(/[^a-zA-Z0-9 -]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  if (slug.length > SLUG_MAX_LEN) {
    var cut = slug.slice(0, SLUG_MAX_LEN);
    if (slug.charAt(SLUG_MAX_LEN) !== '-' && cut.indexOf('-') !== -1) {
      cut = cut.slice(0, cut.lastIndexOf('-'));
    }
    slug = cut.replace(/-+$/, '');
  }
  return slug;
}

// Twin of VIDEO_SLUG_RE in tools/workflow_validation.py. A video is named by
// the same slugify as a talk, so it shares SLUG_MAX_LEN. The first character
// is never a dot or a dash: "..", "-rf" defeat path safety.
var VIDEO_SLUG_RE = new RegExp('^[A-Za-z0-9_][A-Za-z0-9_.-]{0,' + (SLUG_MAX_LEN - 1) + '}$');

// A folder name of the repo as a link may carry it: one path segment. Looser than
// the talk id pattern, because the corpus has a folder that is not {date}_{slug}.
var FOLDER_NAME_RE = /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/;

// The talk a #/preview/{talk}/{video} or #/review/{talk} link opens, or null.
// Anyone can write a link and the ids go into file URLs, where the browser takes
// a backslash for a slash: "..\" would climb into another repository.
function talkHashTarget(hash) {
  var m = /^\/(preview|review)\/([^\/]*)(?:\/(.*))?$/.exec(hash);
  if (!m) return null;
  var talkId = m[2].split('?')[0];
  // What follows a review's talk is its mode (#/review/{talk}/findings), not an id.
  var videoSlug = m[1] === 'preview' ? (m[3] || '').split('?')[0] : '';
  if (!FOLDER_NAME_RE.test(talkId) || (videoSlug && !FOLDER_NAME_RE.test(videoSlug))) return null;
  return { view: m[1], talkId: talkId, videoSlug: videoSlug };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    slugify: slugify,
    SLUG_MAX_LEN: SLUG_MAX_LEN,
    VIDEO_SLUG_RE: VIDEO_SLUG_RE,
    talkHashTarget: talkHashTarget,
  };
}
