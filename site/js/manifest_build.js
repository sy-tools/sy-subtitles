// The index's talk list, built from the repo's git tree (Trees API, recursive).

// Folder names from the tree are keys here, and a folder may be named
// `__proto__`: on a plain {} that key reads back Object.prototype, so a talk's
// fields would be written onto every object in the app.
function keyedByName() {
  return Object.create(null);
}

function buildManifest(tree) {
  var talks = keyedByName();
  // Pass 1: create all talks from meta.yaml
  tree.forEach(function(entry) {
    var m = entry.path.match(/^talks\/([^/]+)\/meta\.yaml$/);
    if (m) {
      var tid = m[1];
      if (!talks[tid]) talks[tid] = { id: tid, title: '', date: '', videos: [], hasEn: false, hasUk: false, hasReviewReport: false, _whisperSlugs: [], _whisperSha: keyedByName(), _srtSlugs: [], _srtSha: keyedByName(), _srtLangs: keyedByName(), _srcSrtSha: keyedByName(), _srcSrtLangs: keyedByName(), _transcriptSha: keyedByName(), transcripts: [] };
      // Not _metaSha: that one is blank unless the meta read is commit-pinned
      // (js/meta_batch.js reuseHydratedMeta). The source check compares this.
      talks[tid]._metaBlobSha = entry.sha || '';
    }
  });
  // Pass 2: fill in transcripts and SRT
  tree.forEach(function(entry) {
    var m;
    m = entry.path.match(/^talks\/([^/]+)\/transcript_en\.txt$/);
    if (m && talks[m[1]]) talks[m[1]].hasEn = true;
    m = entry.path.match(/^talks\/([^/]+)\/transcript_uk\.txt$/);
    if (m && talks[m[1]]) talks[m[1]].hasUk = true;
    m = entry.path.match(/^talks\/([^/]+)\/transcript_([a-z][a-z_]*)\.txt$/);
    if (m && talks[m[1]]) {
      if (talks[m[1]].transcripts.indexOf(m[2]) === -1) talks[m[1]].transcripts.push(m[2]);
      talks[m[1]]._transcriptSha[m[2]] = entry.sha || '';
    }
    m = entry.path.match(/^talks\/([^/]+)\/([^/]+)\/source\/whisper\.json$/);
    if (m && talks[m[1]]) {
      if (talks[m[1]]._whisperSlugs.indexOf(m[2]) === -1) talks[m[1]]._whisperSlugs.push(m[2]);
      talks[m[1]]._whisperSha[m[2]] = entry.sha || '';
    }
    m = entry.path.match(/^talks\/([^/]+)\/review_report\.md$/);
    if (m && talks[m[1]]) talks[m[1]].hasReviewReport = true;
    m = entry.path.match(/^talks\/([^/]+)\/([^/]+)\/final\/([a-z]{2})\.srt$/);
    if (m && talks[m[1]]) {
      var srtSlug = m[2], srtLang = m[3];
      if (talks[m[1]]._srtSlugs.indexOf(srtSlug) === -1) talks[m[1]]._srtSlugs.push(srtSlug);
      talks[m[1]]._srtSha[srtSlug + '/' + srtLang] = entry.sha || '';
      if (!talks[m[1]]._srtLangs[srtSlug]) talks[m[1]]._srtLangs[srtSlug] = [];
      if (talks[m[1]]._srtLangs[srtSlug].indexOf(srtLang) === -1) talks[m[1]]._srtLangs[srtSlug].push(srtLang);
    }
    m = entry.path.match(/^talks\/([^/]+)\/([^/]+)\/source\/([a-z]{2})\.srt$/);
    if (m && talks[m[1]]) {
      var srcSlug = m[2], srcLang = m[3];
      talks[m[1]]._srcSrtSha[srcSlug + '/' + srcLang] = entry.sha || '';
      if (!talks[m[1]]._srcSrtLangs[srcSlug]) talks[m[1]]._srcSrtLangs[srcSlug] = [];
      if (talks[m[1]]._srcSrtLangs[srcSlug].indexOf(srcLang) === -1) talks[m[1]]._srcSrtLangs[srcSlug].push(srcLang);
    }
  });

  var result = [];
  for (var tid in talks) {
    var t = talks[tid];
    result.push(t);
  }
  result.sort(function(a, b) { return a.id < b.id ? -1 : 1; });
  var pkg = typeof packageFiles === 'function' ? packageFiles : require('./operator').packageFiles;
  result.forEach(function(t) { t.packageFiles = pkg(tree, t.id); });
  return { talks: result };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { buildManifest: buildManifest };
}
