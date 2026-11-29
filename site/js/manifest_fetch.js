// A rate-limit or offline failure degrades to the cached manifest (flagged
// stale) instead of a blank index. Unauthenticated REST is ~60 req/h, so a
// 403 with remaining=0 is common; GitHub exposes X-RateLimit-* cross-origin.

// rlReset: epoch seconds, or null.
function rateLimitInfo(status, headerGet) {
  var get = typeof headerGet === 'function' ? headerGet : function () { return null; };
  var remaining = get('X-RateLimit-Remaining');
  // PRIMARY limit only: secondary limits send 403 with Retry-After and no
  // remaining=0, and fall through to the generic 'http' path.
  var limited = (status === 403 || status === 429) && remaining === '0';
  var rlReset = null;
  if (limited) {
    var raw = get('X-RateLimit-Reset');
    var n = raw != null ? parseInt(raw, 10) : NaN;
    if (isFinite(n) && n > 0) rlReset = n;
  }
  return { rateLimited: limited, rlReset: rlReset };
}

// Thrown when there is NO cache to fall back on.
function makeManifestError(status, info) {
  var e = new Error('API ' + status);
  e.status = status;
  e.rateLimited = !!(info && info.rateLimited);
  e.rlReset = (info && info.rlReset) || null;
  return e;
}

// A failed refetch must NOT replace good statuses with an empty set: that
// zeros every filter and stat count on the index.
function reviewStatusFallback(current, cached) {
  if (current && current.talks && Object.keys(current.talks).length) return current;
  if (cached && cached.talks) return cached;
  return { talks: {} };
}

// A rate limit with no known future reset shows the generic offline message.
function staleNotice(manifest, nowMs) {
  if (!manifest || !manifest._stale) return null;
  if (manifest._staleReason === 'rate_limit') {
    var min = minutesUntilReset(manifest._rlReset, nowMs);
    if (min) return { key: 'stale.rate_limit', min: min };
  }
  return { key: 'stale.offline', min: null };
}

function minutesUntilReset(rlReset, nowMs) {
  if (!rlReset) return null;
  var ms = rlReset * 1000 - nowMs;
  if (ms <= 0) return 0;
  return Math.ceil(ms / 60000);
}

// Only a full commit sha gives a raw path that is new with every commit; a
// branch read must never be recorded as the content of a blob sha.
function isCommitSha(commit) {
  return /^[0-9a-f]{40}$/.test(commit || '');
}

// At a commit, the path is new per commit, so the raw CDN cannot serve a copy
// from before the push, and ?v=<full blob sha> lets the service worker cache
// it once per content (a short prefix is unsafe across commits). A branch read
// carries no version: its CDN copy may lag a push by minutes.
function rawFileUrl(rawRoot, commit, branch, path, blobSha) {
  if (!isCommitSha(commit)) return rawRoot + '/' + branch + '/' + path;
  return rawRoot + '/' + commit + '/' + path + (blobSha ? '?v=' + blobSha : '');
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    rateLimitInfo: rateLimitInfo,
    makeManifestError: makeManifestError,
    minutesUntilReset: minutesUntilReset,
    reviewStatusFallback: reviewStatusFallback,
    staleNotice: staleNotice,
    rawFileUrl: rawFileUrl,
    isCommitSha: isCommitSha,
  };
}
