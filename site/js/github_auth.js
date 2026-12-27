// GitHub App user sign-in (web flow, token expiration disabled in the app).
// The ?code is swapped for a token by workers/oauth-exchange, because the
// exchange needs the client_secret, which must not ship in the SPA.

var GH_TOKEN_KEY = 'sy_gh_token';
var GH_USER_KEY = 'sy_gh_user';
// Set when the last permissions check said push=false, so boot can render the
// read-only UI before the async re-check.
var GH_NO_WRITE_KEY = 'sy_gh_no_write';

// One-shot CSRF state: 16 random bytes as 32 hex chars.
function makeAuthState(getRandomValues) {
  var rng = getRandomValues || function (a) { return crypto.getRandomValues(a); };
  var bytes = new Uint8Array(16);
  rng(bytes);
  var hex = '';
  for (var i = 0; i < bytes.length; i++) hex += (bytes[i] + 256).toString(16).slice(1);
  return hex;
}

function base64url(bytes) {
  var bin = '';
  for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// PKCE (RFC 7636): the code GitHub hands back can be redeemed only with this
// tab's verifier. The exchange Worker answers any origin-header-bearing caller,
// so without it a code that leaked (a log, a shared screen) is a token.
// 32 random bytes: a 43-char verifier, the RFC's minimum length.
function makeCodeVerifier(getRandomValues) {
  var rng = getRandomValues || function (a) { return crypto.getRandomValues(a); };
  var bytes = new Uint8Array(32);
  rng(bytes);
  return base64url(bytes);
}

// S256, the one method GitHub accepts.
function codeChallenge(verifier) {
  var data = new TextEncoder().encode(verifier);
  return crypto.subtle.digest('SHA-256', data).then(function (hash) {
    return base64url(new Uint8Array(hash));
  });
}

function buildAuthorizeUrl(clientId, state, redirectUri, challenge) {
  return 'https://github.com/login/oauth/authorize'
    + '?client_id=' + encodeURIComponent(clientId)
    + '&state=' + encodeURIComponent(state)
    + '&redirect_uri=' + encodeURIComponent(redirectUri)
    + (challenge
      ? '&code_challenge=' + encodeURIComponent(challenge) + '&code_challenge_method=S256'
      : '');
}

function parseAuthCallback(search) {
  var p = new URLSearchParams(search || '');
  var code = p.get('code');
  return code ? { code: code, state: p.get('state') || '' } : null;
}

// Both must be non-empty: two empty states would otherwise match.
function isValidAuthCallback(params, savedState) {
  return !!(params && params.state && savedState && params.state === savedState);
}

function stripAuthParams(search) {
  var p = new URLSearchParams(search || '');
  p.delete('code'); p.delete('state');
  p.delete('error'); p.delete('error_description'); p.delete('error_uri');
  p.delete('installation_id'); p.delete('setup_action');
  var s = p.toString();
  return s ? '?' + s : '';
}

// GitHub Apps require redirect_uri to EXACTLY match a registered callback, so
// it carries no query, and /index.html collapses to the directory so one
// callback covers both URLs. App params round-trip via sessionStorage instead.
function buildRedirectUri(origin, pathname) {
  return origin + pathname.replace(/index\.html$/, '');
}

// Callback params win: a saved value must not be able to spoof them.
function mergeAuthReturn(currentSearch, savedSearch) {
  var merged = new URLSearchParams(currentSearch || '');
  var saved = new URLSearchParams(savedSearch || '');
  saved.forEach(function (v, k) {
    if (!merged.has(k)) merged.set(k, v);
  });
  var s = merged.toString();
  return s ? '?' + s : '';
}

// A saved value that is not a '#...' fragment is ignored: it is concatenated
// into the URL by history.replaceState.
function mergeAuthReturnHash(currentHash, savedHash) {
  if (currentHash) return currentHash;
  return (savedHash && savedHash.charAt(0) === '#') ? savedHash : '';
}

function saveAuth(token, user, storage) {
  var s = storage || localStorage;
  s.setItem(GH_TOKEN_KEY, token);
  s.setItem(GH_USER_KEY, JSON.stringify({ login: user.login, avatar_url: user.avatar_url, id: user.id }));
}
function getAuthToken(storage) {
  return (storage || localStorage).getItem(GH_TOKEN_KEY) || null;
}
function getAuthUser(storage) {
  // JSON.parse(null) is null, the "no user" result for a missing key.
  try { return JSON.parse((storage || localStorage).getItem(GH_USER_KEY)); }
  catch (e) { return null; }
}
function clearAuth(storage) {
  var s = storage || localStorage;
  s.removeItem(GH_TOKEN_KEY);
  s.removeItem(GH_USER_KEY);
  s.removeItem(GH_NO_WRITE_KEY);
}

function saveNoWrite(storage) {
  (storage || localStorage).setItem(GH_NO_WRITE_KEY, '1');
}
function clearNoWrite(storage) {
  (storage || localStorage).removeItem(GH_NO_WRITE_KEY);
}
function hasNoWrite(storage) {
  return (storage || localStorage).getItem(GH_NO_WRITE_KEY) === '1';
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    makeAuthState: makeAuthState,
    makeCodeVerifier: makeCodeVerifier,
    codeChallenge: codeChallenge,
    buildAuthorizeUrl: buildAuthorizeUrl,
    parseAuthCallback: parseAuthCallback,
    isValidAuthCallback: isValidAuthCallback,
    stripAuthParams: stripAuthParams,
    buildRedirectUri: buildRedirectUri,
    mergeAuthReturn: mergeAuthReturn,
    mergeAuthReturnHash: mergeAuthReturnHash,
    saveAuth: saveAuth,
    getAuthToken: getAuthToken,
    getAuthUser: getAuthUser,
    clearAuth: clearAuth,
    saveNoWrite: saveNoWrite,
    clearNoWrite: clearNoWrite,
    hasNoWrite: hasNoWrite,
    GH_TOKEN_KEY: GH_TOKEN_KEY,
    GH_USER_KEY: GH_USER_KEY,
    GH_NO_WRITE_KEY: GH_NO_WRITE_KEY,
  };
}
