// In the browser vimeo_codec.js and talk_slug.js are globals and must be
// loaded before this file.
var _vimeoCodec =
  typeof require !== 'undefined' && typeof module !== 'undefined'
    ? require('./vimeo_codec')
    : typeof globalThis !== 'undefined'
      ? globalThis
      : this;

var _talkSlug =
  typeof require !== 'undefined' && typeof module !== 'undefined'
    ? require('./talk_slug')
    : typeof globalThis !== 'undefined'
      ? globalThis
      : this;

// state: 'setup' (no payload) | 'parse_error' | 'wrong_site' | 'form'.
function parseAddTalkHash(hash) {
  var qm = hash.indexOf('?');
  if (qm === -1 || hash.indexOf('data=') === -1) {
    return { state: 'setup', data: null };
  }

  var params = new URLSearchParams(hash.slice(qm));
  var dataStr = params.get('data');
  // 'data=' can also sit inside another parameter's name or value.
  if (dataStr === null) {
    return { state: 'setup', data: null };
  }
  var data;
  try {
    // URLSearchParams.get() already percent-decodes; decoding again throws on
    // a literal '%' (e.g. "100%").
    data = JSON.parse(dataStr);
  } catch (e) {
    return { state: 'parse_error', data: null };
  }
  // wrong_site judges the page a payload names, and only an object names one.
  if (!isPlainObject(data) || !isAddTalkPayloadShape(data)) {
    return { state: 'parse_error', data: null };
  }

  if (!isAmrutaUrl(data.u)) {
    return { state: 'wrong_site', data: null };
  }

  return { state: 'form', data: data };
}

function isPlainObject(x) {
  return x !== null && typeof x === 'object' && !Array.isArray(x);
}

function isAbsentOrString(x) {
  return x === undefined || typeof x === 'string';
}

// The types extractAmrutaTalk (js/bookmarklet.js) sends. A field it may leave
// out stays optional; a field of another type would throw in showAddTalk
// halfway through building the form.
function isAddTalkPayloadShape(data) {
  if (!['t', 'd', 'u', 'loc', 'tx'].every(function (k) { return isAbsentOrString(data[k]); })) return false;
  if (data.v === undefined) return true;
  return Array.isArray(data.v) && data.v.every(isPayloadVideoShape);
}

// A bare string is the legacy Vimeo id that videoFromPayload still accepts.
function isPayloadVideoShape(vid) {
  if (typeof vid === 'string') return true;
  if (!isPlainObject(vid)) return false;
  if (!['p', 'id', 'h', 'l', 'bn'].every(function (k) { return isAbsentOrString(vid[k]); })) return false;
  return vid.gd === undefined || (Array.isArray(vid.gd) && vid.gd.every(function (id) { return typeof id === 'string'; }));
}

// Host check, not a substring test: a substring accepts look-alikes such as
// http://evil.com/#amruta.org and amruta.org.attacker.com.
function isAmrutaUrl(u) {
  try {
    var h = new URL(u).hostname;
    return h === 'amruta.org' || h.endsWith('.amruta.org');
  } catch (e) {
    return false;
  }
}

// Whether the add form's payload came from the bookmark (js/bookmarklet.js) on an
// amruta.org page, as far as the browser can tell. Anyone can write a link that
// fills the same form. opened: the page's hash, document.referrer and the
// navigation's type, at load. The referrer outlives a hash change, a reload and
// Back, so it vouches only for the hash the page was first opened with.
function isBookmarkHandOver(hash, opened) {
  return opened.how === 'navigate' && hash === opened.hash
    && /^https:/.test(opened.referrer) && isAmrutaUrl(opened.referrer);
}

var AMRUTA_DATE_PATH = [/^[0-9]{4}$/, /^[0-9]{2}$/, /^[0-9]{2}$/];
// amruta serves a translation under a language segment: /uk/..., /pt-br/...
var AMRUTA_LANG_SEGMENT = /^[a-z]{2}(-[a-z]{2,4})?$/;

// Twin of talk_key in tools/amruta_url.py, which new-talk.yml runs on the PR
// this form opens; both are held to tests/fixtures/amruta_url_keys.json. They
// agree on every link a page or a person gives; a hand-crafted one (dot
// segments, a bad port) may still part them, and CI has the last word.
function amrutaTalkKey(u) {
  var text = String(u == null ? '' : u).trim();
  if (!text) return null;
  if (text.indexOf('://') === -1) text = 'https://' + text;
  var parsed;
  try { parsed = new URL(text); } catch (e) { return null; }
  var host = parsed.hostname.toLowerCase();
  if (host !== 'amruta.org' && !host.endsWith('.amruta.org')) return null;
  // Decoded: a browser hands over /шрі as /%D1%88%D1%80%D1%96, a person pastes it as typed.
  var segments = parsed.pathname.split('/').filter(Boolean).map(function (s) {
    try { s = decodeURIComponent(s); } catch (e) { /* a stray %: kept as written, as unquote does */ }
    return s.toLowerCase();
  });
  if (segments.length && AMRUTA_LANG_SEGMENT.test(segments[0])) segments = segments.slice(1);
  if (segments.length >= 4 && AMRUTA_DATE_PATH.every(function (re, i) { return re.test(segments[i]); })) {
    segments = segments.slice(0, 4);
  }
  return segments.join('/') || null;
}

function talkFromSameAmrutaPage(talks, url) {
  var key = amrutaTalkKey(url);
  if (key === null) return null;
  return (talks || []).find(function (tk) { return amrutaTalkKey(tk && tk.amrutaUrl) === key; }) || null;
}

// Must match tools/video_roles.py, the one interpreter of meta.yaml `sync:`.
var SYNC_ROLES = ['primary', 'derived', 'independent', 'ignored'];

// A slug that names a `Talk` cut of a puja — «Guru-Puja-Talk-Gravity» — as
// opposed to one that merely contains the letters (« Talking-To-Yogis »).
var TALK_CUT = /(^|[-_])talk([-_]|$)/i;

// A guess from the video names alone: at add-talk time there is no en.srt to
// inspect. The full recording is primary and a Talk cut is derived from it;
// the editor overrides the rare exception. A single video needs no roles.
function defaultSyncRoles(videos) {
  var list = videos || [];
  if (list.length < 2) return [];
  var primary = list.findIndex(function (v) { return !TALK_CUT.test(String((v && v.slug) || '')); });
  if (primary === -1) primary = 0;
  return list.map(function (_v, i) { return i === primary ? 'primary' : 'derived'; });
}

// Roles are decided over only the rows that reach meta.yaml (title or url):
// a blank row given `primary` would vanish and leave a talk with no primary,
// which tools/video_roles.py refuses. Blank rows get null.
function syncRolesForRows(rows) {
  var list = rows || [];
  var filled = [];
  list.forEach(function (row, i) {
    var title = String((row && row.title) || '').trim();
    var url = String((row && row.url) || '').trim();
    if (title || url) {
      // The real slugify, not a whitespace replace: leftover punctuation makes
      // TALK_CUT miss titles like «Guru Puja Talk: Creativity».
      filled.push({
        index: i,
        slug: _talkSlug.slugify(title || 'Video-' + (filled.length + 1)),
      });
    }
  });
  var roles = defaultSyncRoles(filled);
  var out = list.map(function () { return null; });
  filled.forEach(function (row, k) { out[row.index] = roles[k] || null; });
  return out;
}

// Payload video (from bookmarklet.js) → form row {url, title, mediaUrls}.
//   YouTube  {p:'yt', id, gd:[driveId…], bn?, l} → the watch URL + its mirrors:
//                                            the Bunny play URL, then the Drive files
//   Vimeo    {id, h, l}                     → https://vimeo.com/<id>/<h>
//   legacy   '<id>' (a bare string)         → https://vimeo.com/<id>
// An empty id gives a row with no URL for the editor to fill in.
function videoFromPayload(vid) {
  if (typeof vid === 'string') {
    return { url: vid ? 'https://vimeo.com/' + vid : '', title: '', mediaUrls: [] };
  }
  var v = vid || {};
  var title = v.l || '';
  if (!v.id) return { url: '', title: title, mediaUrls: [] };
  if (v.p === 'yt') {
    var bunny = v.bn ? ['https://player.mediadelivery.net/play/' + v.bn] : [];
    return {
      url: 'https://www.youtube.com/watch?v=' + v.id,
      title: title,
      mediaUrls: bunny.concat((v.gd || []).map(function (id) {
        return 'https://drive.google.com/file/d/' + id + '/view';
      })),
    };
  }
  return { url: 'https://vimeo.com/' + v.id + (v.h ? '/' + v.h : ''), title: title, mediaUrls: [] };
}

// Mirrors belong to the scraped link; once the editor types a different link
// they no longer apply.
function rowMediaUrls(currentUrl, scrapedUrl, mediaUrls) {
  var url = String(currentUrl || '').trim();
  if (!url || !scrapedUrl || url !== scrapedUrl) return [];
  return (mediaUrls || []).slice();
}

// Mirrors tools/video_roles.py: exactly one primary, or none at all with the
// built parts `independent` (equal parts, none authoritative). `derived` needs
// a primary to copy.
function syncRolesAcceptable(roles) {
  var declared = (roles || []).filter(Boolean);
  if (!declared.length) return true;
  var count = function (role) { return declared.filter(function (r) { return r === role; }).length; };
  if (count('primary') === 1) return true;
  return count('primary') === 0 && count('derived') === 0 && count('independent') > 0;
}

function yamlStr(s) {
  return "'" + String(s == null ? '' : s).replace(/'/g, "''") + "'";
}

// Free-text scalars are single-quoted so a colon in a title cannot break the
// YAML, and the page's URL so a line separator in it cannot start a key of its
// own. Slugs, date and language are constrained formats and stay unquoted to
// match existing meta.yaml files.
//
// fields: { title, date, location?, amruta_url?, language,
//           videos?: [{ slug, title, url, mediaUrls?, sync? }],
//           transcriptBase64? }
function buildMetaYaml(fields) {
  var f = fields || {};
  var yaml = "title: " + yamlStr(f.title) + "\n";
  yaml += "date: '" + (f.date || '') + "'\n";
  if (f.location) yaml += "location: " + yamlStr(f.location) + "\n";
  if (f.amruta_url) yaml += "amruta_url: " + yamlStr(f.amruta_url) + "\n";
  yaml += "language: " + (f.language || '') + "\n";
  var videos = f.videos || [];
  if (videos.length) {
    yaml += "videos:\n";
    videos.forEach(function (v) {
      if (!isValidVideoSlug(v.slug)) throw new Error('invalid video slug: ' + JSON.stringify(v.slug));
      yaml += "- slug: " + v.slug + "\n";
      yaml += "  title: " + yamlStr(v.title) + "\n";
      // meta.yaml never carries a plaintext video link. base64url is YAML-safe,
      // so it stays unquoted.
      if (v.url) {
        var ref = _vimeoCodec.encodeVideoRef(v.url);
        yaml += "  video_ref: " + ref + "\n";
        // tools/schemas.py allows media_refs on a YouTube video only.
        var mirrors = v.mediaUrls || [];
        if (mirrors.length && _vimeoCodec.decodeVideoSource(ref).provider === 'yt') {
          yaml += "  media_refs:\n";
          mirrors.forEach(function (u) {
            yaml += "  - " + _vimeoCodec.encodeVideoRef(u) + "\n";
          });
        }
      }
      if (v.sync) yaml += "  sync: " + v.sync + "\n";
    });
  }
  // Holds the PR's auto-merge until new-talk.yml has set the talk up and
  // cleared it: the gate stays red on this commit (tests/test_talks_set_up.py).
  yaml += "new_talk_setup: pending\n";
  if (f.transcriptBase64) {
    yaml += "transcript_en_base64: |\n";
    var b64 = f.transcriptBase64;
    for (var i = 0; i < b64.length; i += 76) {
      yaml += "  " + b64.substring(i, i + 76) + "\n";
    }
  }
  return yaml;
}

// The rule new-talk.yml checks the PR against: a slug it refuses would block
// the PR only after it was opened.
function isValidVideoSlug(slug) {
  return typeof slug === 'string' && _talkSlug.VIDEO_SLUG_RE.test(slug);
}

function isSupportedVideoUrl(url) {
  try {
    _vimeoCodec.encodeVideoRef(url);
    return true;
  } catch (e) {
    return false;
  }
}

// Either the whole YAML or none. encodeVideoRef throws on an unknown or
// half-typed link; an exception escaping the input handler would leave the
// previous keystroke's YAML in the preview, and submit would commit it.
// badVideos (a link that cannot be stored) and badSlugs (a slug the workflows
// refuse) index fields.videos.
function buildMetaYamlChecked(fields) {
  var videos = (fields && fields.videos) || [];
  var bad = [];
  var badSlugs = [];
  videos.forEach(function (v, i) {
    var links = (v.url ? [v.url] : []).concat((v.url && v.mediaUrls) || []);
    if (!links.every(isSupportedVideoUrl)) bad.push(i);
    if (!isValidVideoSlug(v.slug)) badSlugs.push(i);
  });
  if (bad.length || badSlugs.length) return { ok: false, yaml: '', badVideos: bad, badSlugs: badSlugs };
  return { ok: true, yaml: buildMetaYaml(fields), badVideos: [], badSlugs: [] };
}

// The fenced talk_id gets GitHub's copy button. f=all because a talk with no
// subtitles yet is outside the default index filter.
// progressUrl is only known once the PR exists, so the body is rewritten with it.
function addTalkPrBody(url, talkId, indexUrl, progressUrl) {
  var link = indexUrl + '?q=' + encodeURIComponent(talkId) + '&f=all';
  return 'Added via SY Subtitles SPA from: ' + url
    + '\n\nTalk ID:\n```\n' + talkId + '\n```\n'
    + (progressUrl ? '\nProgress: [follow this talk being added](' + progressUrl + ')\n' : '')
    + '\nAfter merge: [open this talk in SY Subtitles](' + link + ')\n';
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    addTalkPrBody: addTalkPrBody,
    parseAddTalkHash: parseAddTalkHash,
    isAmrutaUrl: isAmrutaUrl,
    isBookmarkHandOver: isBookmarkHandOver,
    amrutaTalkKey: amrutaTalkKey,
    talkFromSameAmrutaPage: talkFromSameAmrutaPage,
    buildMetaYaml: buildMetaYaml,
    videoFromPayload: videoFromPayload,
    rowMediaUrls: rowMediaUrls,
    isSupportedVideoUrl: isSupportedVideoUrl,
    isValidVideoSlug: isValidVideoSlug,
    buildMetaYamlChecked: buildMetaYamlChecked,
    defaultSyncRoles: defaultSyncRoles,
    syncRolesForRows: syncRolesForRows,
    syncRolesAcceptable: syncRolesAcceptable,
    SYNC_ROLES: SYNC_ROLES,
  };
}
