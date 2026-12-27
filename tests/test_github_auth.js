const { describe, it } = require('node:test');
const assert = require('node:assert');
const {
  makeAuthState, buildAuthorizeUrl, parseAuthCallback, isValidAuthCallback,
  stripAuthParams, saveAuth, getAuthToken, getAuthUser, clearAuth,
  makeCodeVerifier, codeChallenge,
} = require('../site/js/github_auth');

function fakeStorage() {
  const m = {};
  return {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null),
    setItem: (k, v) => { m[k] = String(v); },
    removeItem: (k) => { delete m[k]; },
    _m: m,
  };
}

describe('makeAuthState', () => {
  it('produces 32 lowercase hex chars from the injected RNG', () => {
    const state = makeAuthState((arr) => { for (let i = 0; i < arr.length; i++) arr[i] = i * 16 + 15; });
    assert.match(state, /^[0-9a-f]{32}$/);
    assert.strictEqual(state.slice(0, 4), '0f1f');
  });
  it('zero bytes still yield fixed-width hex (leading zeros kept)', () => {
    const state = makeAuthState((arr) => arr.fill(0));
    assert.strictEqual(state, '0'.repeat(32));
  });
});

describe('buildAuthorizeUrl', () => {
  it('points at github authorize with encoded client_id, state, redirect_uri', () => {
    const u = buildAuthorizeUrl('Iv1.abc', 's&1', 'http://localhost:8000/?repo=a/b');
    assert.ok(u.startsWith('https://github.com/login/oauth/authorize?'));
    assert.ok(u.includes('client_id=Iv1.abc'));
    assert.ok(u.includes('state=s%261'));
    assert.ok(u.includes('redirect_uri=http%3A%2F%2Flocalhost%3A8000%2F%3Frepo%3Da%2Fb'));
  });
});

describe('PKCE', () => {
  it('makes a 43-char base64url verifier from 32 bytes of the injected RNG', () => {
    const v = makeCodeVerifier((arr) => { assert.strictEqual(arr.length, 32); arr.fill(0xff); });
    assert.strictEqual(v, '_'.repeat(42) + '8');
    assert.match(makeCodeVerifier(), /^[A-Za-z0-9_-]{43}$/);
  });
  it('derives the S256 challenge (RFC 7636 appendix B vector)', async () => {
    assert.strictEqual(
      await codeChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'),
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  });
  it('asks GitHub for an S256 challenge when one is given', () => {
    const u = new URL(buildAuthorizeUrl('Iv1.abc', 's1', 'http://localhost:8000/', 'E9Mel-_x'));
    assert.strictEqual(u.searchParams.get('code_challenge'), 'E9Mel-_x');
    assert.strictEqual(u.searchParams.get('code_challenge_method'), 'S256');
  });
});

describe('parseAuthCallback / isValidAuthCallback', () => {
  it('extracts code+state from a callback query', () => {
    assert.deepStrictEqual(parseAuthCallback('?repo=a/b&code=c1&state=s1'), { code: 'c1', state: 's1' });
  });
  it('returns null when there is no code (normal page loads)', () => {
    assert.strictEqual(parseAuthCallback('?repo=a/b'), null);
    assert.strictEqual(parseAuthCallback(''), null);
  });
  it('accepts only a matching non-empty saved state (CSRF)', () => {
    assert.strictEqual(isValidAuthCallback({ code: 'c', state: 's1' }, 's1'), true);
    assert.strictEqual(isValidAuthCallback({ code: 'c', state: 's1' }, 's2'), false);
    assert.strictEqual(isValidAuthCallback({ code: 'c', state: '' }, ''), false);
    assert.strictEqual(isValidAuthCallback({ code: 'c', state: 's1' }, null), false);
    assert.strictEqual(isValidAuthCallback(null, 's1'), false);
  });
});

describe('stripAuthParams', () => {
  it('removes auth params but keeps app params like repo/branch', () => {
    assert.strictEqual(
      stripAuthParams('?repo=a%2Fb&code=c&state=s&installation_id=1&setup_action=install&branch=dev'),
      '?repo=a%2Fb&branch=dev');
  });
  it('returns empty string when nothing is left', () => {
    assert.strictEqual(stripAuthParams('?code=c&state=s'), '');
  });
});

describe('auth storage', () => {
  it('round-trips token and trimmed user profile', () => {
    const s = fakeStorage();
    saveAuth('gho_x', { login: 'ira', avatar_url: 'http://a/i.png', extra: 'dropped' }, s);
    assert.strictEqual(getAuthToken(s), 'gho_x');
    assert.deepStrictEqual(getAuthUser(s), { login: 'ira', avatar_url: 'http://a/i.png' });
    clearAuth(s);
    assert.strictEqual(getAuthToken(s), null);
    assert.strictEqual(getAuthUser(s), null);
  });
  it('keeps the numeric id: operator mode is decided by it', () => {
    const s = fakeStorage();
    saveAuth('gho_x', { login: 'ira', avatar_url: 'u', id: 5 }, s);
    assert.deepStrictEqual(getAuthUser(s), { login: 'ira', avatar_url: 'u', id: 5 });
  });
  it('getAuthUser survives corrupted JSON', () => {
    const s = fakeStorage();
    s.setItem('sy_gh_user', '{nope');
    assert.strictEqual(getAuthUser(s), null);
  });
});

// ---------------------------------------------------------------------------
// GitHub-App exact-match redirect_uri: the query must NOT ride along (GitHub
// rejects it), so app params round-trip via sessionStorage instead.
// ---------------------------------------------------------------------------
const { buildRedirectUri, mergeAuthReturn } = require('../site/js/github_auth');

describe('buildRedirectUri', () => {
  it('is origin+pathname with no query (exact-match against the App callback)', () => {
    assert.strictEqual(buildRedirectUri('http://localhost:8000', '/'), 'http://localhost:8000/');
    assert.strictEqual(
      buildRedirectUri('https://sy-tools.github.io', '/sy-subtitles/'),
      'https://sy-tools.github.io/sy-subtitles/');
  });
  it('normalizes /index.html to the directory root so ONE callback URL suffices', () => {
    assert.strictEqual(buildRedirectUri('http://localhost:8000', '/index.html'), 'http://localhost:8000/');
    assert.strictEqual(
      buildRedirectUri('https://sy-tools.github.io', '/sy-subtitles/index.html'),
      'https://sy-tools.github.io/sy-subtitles/');
  });
});

describe('mergeAuthReturn', () => {
  it('adds the saved app params to the callback query, callback params winning', () => {
    assert.strictEqual(
      mergeAuthReturn('?code=c1&state=s1', '?repo=a%2Fb&branch=dev'),
      '?code=c1&state=s1&repo=a%2Fb&branch=dev');
  });
  it('does not let a saved param override a callback param', () => {
    assert.strictEqual(mergeAuthReturn('?code=c1&state=s1', '?state=EVIL&repo=a%2Fb'),
      '?code=c1&state=s1&repo=a%2Fb');
  });
  it('is a no-op for an empty saved search', () => {
    assert.strictEqual(mergeAuthReturn('?code=c1&state=s1', ''), '?code=c1&state=s1');
    assert.strictEqual(mergeAuthReturn('?code=c1&state=s1', null), '?code=c1&state=s1');
  });
});

// The hash route (#/preview/...) cannot ride in redirect_uri either — it
// round-trips via sessionStorage next to the saved search and is restored
// on the callback, so login returns the user to the page they left.
const { mergeAuthReturnHash } = require('../site/js/github_auth');

describe('mergeAuthReturnHash', () => {
  it('restores the saved hash when the callback arrives with none', () => {
    assert.strictEqual(
      mergeAuthReturnHash('', '#/preview/1979_Talk/Video-HD'),
      '#/preview/1979_Talk/Video-HD');
  });
  it('keeps a non-empty current hash (never clobbers a live route)', () => {
    assert.strictEqual(
      mergeAuthReturnHash('#/review/other', '#/preview/1979_Talk/Video-HD'),
      '#/review/other');
  });
  it('is a no-op for an empty or missing saved hash', () => {
    assert.strictEqual(mergeAuthReturnHash('', ''), '');
    assert.strictEqual(mergeAuthReturnHash('', null), '');
  });
  it('ignores a saved value that is not a hash fragment', () => {
    assert.strictEqual(mergeAuthReturnHash('', 'garbage-no-hash'), '');
  });
});

describe('stripAuthParams also clears GitHub error-callback params', () => {
  it('drops error/error_description/error_uri while keeping app params', () => {
    assert.strictEqual(
      stripAuthParams('?repo=a%2Fb&error=access_denied&error_description=x&error_uri=y&state=s1'),
      '?repo=a%2Fb');
  });
});

// ---------------------------------------------------------------------------
// No-write flag: present in storage ⇔ the last authoritative permissions
// check said push=false. Lets boot render the degraded (read-only) UI
// immediately, before the async re-check returns.
// ---------------------------------------------------------------------------
const { saveNoWrite, clearNoWrite, hasNoWrite, GH_NO_WRITE_KEY } = require('../site/js/github_auth');

describe('no-write flag storage', () => {
  it('round-trips the flag', () => {
    const s = fakeStorage();
    assert.strictEqual(hasNoWrite(s), false);
    saveNoWrite(s);
    assert.strictEqual(hasNoWrite(s), true);
    clearNoWrite(s);
    assert.strictEqual(hasNoWrite(s), false);
  });
  it('uses the sy_gh_no_write key', () => {
    const s = fakeStorage();
    saveNoWrite(s);
    assert.strictEqual(s.getItem(GH_NO_WRITE_KEY), '1');
    assert.strictEqual(GH_NO_WRITE_KEY, 'sy_gh_no_write');
  });
  it('clearAuth drops the flag with the session', () => {
    const s = fakeStorage();
    saveAuth('gho_x', { login: 'ira', avatar_url: 'u' }, s);
    saveNoWrite(s);
    clearAuth(s);
    assert.strictEqual(hasNoWrite(s), false);
  });
});
