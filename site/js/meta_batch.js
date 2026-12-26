// GitHub documents no alias limit, only a node budget and a ~10 s execution
// timeout per query. A hundred meta.yaml blobs measured ~16 KB of request and
// ~50 KB of reply, well inside both; a failed chunk also costs at most a
// hundred raw fetches.
var META_BATCH_SIZE = 100;

function chunkList(list, size) {
  var out = [];
  for (var i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

// Every expression is a query VARIABLE, so a talk id never becomes query text
// and there is no string escaping to get wrong. Aliases are positional because
// a talk id (dashes, leading digit) is not a valid GraphQL name.
function metaBatchQuery(owner, name, ref, talkIds) {
  var variables = { owner: owner, name: name };
  var aliases = {};
  var declarations = ['$owner: String!', '$name: String!'];
  var fields = [];
  talkIds.forEach(function (id, i) {
    var alias = 'm' + i;
    aliases[alias] = id;
    variables[alias] = ref + ':talks/' + id + '/meta.yaml';
    declarations.push('$' + alias + ': String!');
    fields.push(alias + ': object(expression: $' + alias + ') { ... on Blob { text isTruncated } }');
  });
  var query = 'query(' + declarations.join(', ') + ') { '
    + 'repository(owner: $owner, name: $name) { ' + fields.join(' ') + ' } }';
  return { query: query, variables: variables, aliases: aliases };
}

// A truncated blob gets NO key, because its text is not the file. Neither does
// a null (or textless) object: every talk asked for comes from a tree that
// lists its meta.yaml, so "no such blob" says something about the read, not the
// file — a ref GraphQL cannot resolve answers all-null with no `errors`.
// Throws on errors beside partial data too: a half-answered chunk is re-read
// whole.
function parseMetaBatch(body, aliases) {
  if (body && body.errors && body.errors.length) {
    throw new Error(body.errors[0].message || 'GraphQL error');
  }
  var repo = body && body.data && body.data.repository;
  if (!repo) throw new Error('GraphQL reply has no repository');
  // Keyed by talk id, which may be `__proto__`.
  var out = Object.create(null);
  Object.keys(aliases).forEach(function (alias) {
    var blob = repo[alias];
    if (!blob || blob.isTruncated || typeof blob.text !== 'string') return;
    out[aliases[alias]] = blob.text;
  });
  return out;
}

// Keyed by talk folder name, which may be `__proto__`.
function metaShaIndex(tree) {
  var index = Object.create(null);
  (tree || []).forEach(function (entry) {
    var m = entry.path.match(/^talks\/([^/]+)\/meta\.yaml$/);
    if (m) index[m[1]] = entry.sha || '';
  });
  return index;
}

// A cached title is what marks a talk as hydrated — the cache is persisted
// with the new sha BEFORE its meta arrives, so the sha alone proves nothing.
// When raw reads are not pinned to a commit (!commitPinned), the text comes
// from the branch URL, whose CDN copy may predate the push: no sha is
// recorded, or that old text would be reused for as long as the blob stays the
// same.
function reuseHydratedMeta(talks, cachedTalks, shaIndex, commitPinned) {
  var cachedById = {};
  (cachedTalks || []).forEach(function (c) { cachedById[c.id] = c; });
  var reused = 0;
  talks.forEach(function (t) {
    t._metaSha = (commitPinned && shaIndex[t.id]) || '';
    var c = cachedById[t.id];
    if (!c || !c.title || !t._metaSha || c._metaSha !== t._metaSha) return;
    t.title = c.title;
    t.date = c.date;
    t.amrutaUrl = c.amrutaUrl;
    t.language = c.language;
    t.videos = (c.videos || []).map(function (v) { return Object.assign({}, v); });
    reused++;
  });
  return reused;
}

function sourceOf(ref, talkId, deps) {
  try { return deps.decodeVideoSource(ref); }
  catch (e) { deps.warn('bad video_ref for ' + talkId, e); return null; }
}

// For the deploy's list (tools/talk_list.js), whose videos are named by their
// masked refs still: the file is public.
function decodeSources(talks, deps) {
  talks.forEach(function (talk) {
    talk.videos.forEach(function (v) { if (v.source) v.source = sourceOf(v.source, talk.id, deps); });
  });
}

// deps: { parseYaml, decodeVideoSource, warn }.
// Changing the mapping (a new field, a new meaning for an old one) requires
// bumping CACHE_SCHEMA (js/manifest_build.js): a talk whose meta.yaml did not
// change is never read again, so it would keep the old shape.
function applyMetaText(talk, text, deps) {
  if (!text) return false;
  try {
    // Title assigned last: an empty title marks "not hydrated", so a throw
    // midway must not leave a titled, half-filled talk to be reused by sha.
    var meta = deps.parseYaml(text);
    var videos = (meta.videos || []).map(function (v) {
      var source = v.video_ref ? sourceOf(v.video_ref, talk.id, deps) : null;
      // `sync` is kept so the pipeline view can leave a declared-ignored
      // video out of its counts (js/pipeline_stages.js).
      return { slug: v.slug, title: v.title || v.slug, source: source, sync: v.sync || '' };
    });
    var srtSet = Array.isArray(talk._srtSlugs) ? talk._srtSlugs : [];
    videos.forEach(function (v) { v.hasSrt = srtSet.indexOf(v.slug) !== -1; });
    var date = String(meta.date || talk.id.substring(0, 10));
    var amrutaUrl = meta.amruta_url || '';
    talk.date = date;
    talk.amrutaUrl = amrutaUrl;
    // The EN source check reads no whisper for a talk spoken in another
    // language (tools/source_check.py), so neither may the inputs it expects.
    talk.language = String(meta.language || 'en');
    talk.videos = videos;
    talk.title = meta.title || talk.id;
    return true;
  } catch (e) {
    deps.warn('YAML parse error for ' + talk.id, e);
    return false;
  }
}

// Fill every untitled talk. Signed in (opts.token): chunked GraphQL, and any
// chunk that fails is re-read talk by talk over opts.fetchRaw. Anonymous: raw
// only. Never rejects — a talk that cannot be read stays untitled, the rest
// of the index still renders. That covers opts.apply throwing too (the YAML
// parser failing to load, say), on either path.
//
// opts: { token, owner, name, ref, graphql(token, query, variables),
//         fetchRaw(talk) -> Promise<text>, apply(talk, text),
//         onUnauthorized(), warn(message, error), batchSize }
function hydrateTalkMeta(talks, opts) {
  var pending = talks.filter(function (t) { return !t.title; });
  if (!pending.length) return Promise.resolve();
  var warn = opts.warn || function () {};

  function viaRaw(list) {
    return Promise.all(list.map(function (t) {
      return Promise.resolve()
        .then(function () { return opts.fetchRaw(t); })
        .then(function (text) { opts.apply(t, text); })
        .catch(function (e) { warn('meta.yaml load failed for ' + t.id, e); });
    }));
  }

  if (!opts.token) return viaRaw(pending);

  var unauthorizedReported = false;
  function viaGraphql(chunk) {
    var q = metaBatchQuery(opts.owner, opts.name, opts.ref, chunk.map(function (t) { return t.id; }));
    return Promise.resolve()
      .then(function () { return opts.graphql(opts.token, q.query, q.variables); })
      .then(function (body) { return parseMetaBatch(body, q.aliases); })
      .then(function (texts) {
        var unanswered = [];
        chunk.forEach(function (t) {
          if (!Object.prototype.hasOwnProperty.call(texts, t.id)) { unanswered.push(t); return; }
          // Not sent to raw: the text WAS the file, and the same bytes read
          // again would fail the same way.
          try { opts.apply(t, texts[t.id]); }
          catch (e) { warn('meta.yaml apply failed for ' + t.id, e); }
        });
        return unanswered;
      }, function (e) {
        if (e && e.status === 401 && !unauthorizedReported) {
          unauthorizedReported = true;
          try { if (opts.onUnauthorized) opts.onUnauthorized(); }
          catch (hookErr) { warn('onUnauthorized hook failed', hookErr); }
        }
        warn('meta.yaml batch failed, reading per talk', e);
        return chunk;
      })
      .then(viaRaw);
  }

  return Promise.all(chunkList(pending, opts.batchSize || META_BATCH_SIZE).map(viaGraphql))
    .then(function () {});
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    META_BATCH_SIZE: META_BATCH_SIZE,
    chunkList: chunkList,
    metaBatchQuery: metaBatchQuery,
    parseMetaBatch: parseMetaBatch,
    metaShaIndex: metaShaIndex,
    reuseHydratedMeta: reuseHydratedMeta,
    applyMetaText: applyMetaText,
    decodeSources: decodeSources,
    hydrateTalkMeta: hydrateTalkMeta,
  };
}
