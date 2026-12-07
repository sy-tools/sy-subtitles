// OAuth code→token exchange for the review SPA: the GitHub App's
// client_secret must never ship in the static SPA, so this Worker does the
// privileged steps: POST /exchange {code, code_verifier?} -> {token}, and
// POST /revoke {token} -> 204 at sign-out, which is the only time it is
// handed a token.
// Env: GH_CLIENT_ID, GH_CLIENT_SECRET, ALLOWED_ORIGINS (comma-separated).
// CommonJS so the Node tests can require it; index.mjs adapts it to Workers.
// Never log tokens or codes.

function corsHeaders(origin) {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Vary': 'Origin',
  };
}

function allowedOrigin(request, env) {
  var origin = request.headers.get('Origin') || '';
  var allowed = (env.ALLOWED_ORIGINS || '').split(',')
    .map(function (s) { return s.trim(); })
    .filter(Boolean);
  return allowed.indexOf(origin) !== -1 ? origin : null;
}

function json(obj, status, origin) {
  var headers = { 'Content-Type': 'application/json' };
  if (origin) Object.assign(headers, corsHeaders(origin));
  return new Response(JSON.stringify(obj), { status: status, headers: headers });
}

async function handleExchange(request, env, fetchImpl) {
  var origin = allowedOrigin(request, env);
  if (!origin) return json({ error: 'origin not allowed' }, 403, null);
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(origin) });
  }
  if (request.method !== 'POST') return json({ error: 'method not allowed' }, 405, origin);

  var body = null;
  try { body = await request.json(); } catch (e) { /* not JSON */ }
  if (!body || typeof body.code !== 'string' || !body.code) {
    return json({ error: 'missing code' }, 400, origin);
  }
  // Optional: GitHub itself refuses a code issued for a PKCE challenge unless
  // its verifier comes with it, so requiring one here would add nothing, and
  // would fail a sign-in begun before the SPA sent it.
  var hasVerifier = body.code_verifier !== undefined;
  if (hasVerifier && !(typeof body.code_verifier === 'string'
      && /^[A-Za-z0-9._~-]{43,128}$/.test(body.code_verifier))) {
    return json({ error: 'bad code_verifier' }, 400, origin);
  }

  var ghBody = {
    client_id: env.GH_CLIENT_ID,
    client_secret: env.GH_CLIENT_SECRET,
    code: body.code,
  };
  if (hasVerifier) ghBody.code_verifier = body.code_verifier;
  var ghResp = await fetchImpl('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
    body: JSON.stringify(ghBody),
  });
  var gh = null;
  try { gh = await ghResp.json(); } catch (e) { gh = {}; }
  if (!ghResp.ok || gh.error || !gh.access_token) {
    return json({ error: gh.error || ('github http ' + ghResp.status) }, 502, origin);
  }
  return json({ token: gh.access_token }, 200, origin);
}

// Sign-out ends the token on GitHub, not only in the browser: otherwise it
// stays valid for good (the App issues tokens that never expire), on a
// borrowed computer or wherever it leaked. Only the holder of a token can name
// it, so revoking whatever is presented gives no one more than they had.
async function handleRevoke(request, env, fetchImpl) {
  var origin = allowedOrigin(request, env);
  if (!origin) return json({ error: 'origin not allowed' }, 403, null);
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(origin) });
  }
  if (request.method !== 'POST') return json({ error: 'method not allowed' }, 405, origin);

  var body = null;
  try { body = await request.json(); } catch (e) { /* not JSON */ }
  if (!body || typeof body.token !== 'string' || !/^[A-Za-z0-9_]{1,255}$/.test(body.token)) {
    return json({ error: 'missing token' }, 400, origin);
  }

  var ghResp = await fetchImpl('https://api.github.com/applications/' + encodeURIComponent(env.GH_CLIENT_ID) + '/token', {
    method: 'DELETE',
    headers: {
      'Authorization': 'Basic ' + btoa(env.GH_CLIENT_ID + ':' + env.GH_CLIENT_SECRET),
      'Accept': 'application/vnd.github+json',
      'Content-Type': 'application/json',
      // The REST API refuses a request without one.
      'User-Agent': 'sy-subtitles-oauth',
    },
    body: JSON.stringify({ access_token: body.token }),
  });
  // 404: GitHub knows no such token any more, which is what was asked for.
  // Wrong App credentials answer 401, so a broken secret does not pass as one.
  if (ghResp.status === 204 || ghResp.status === 404) {
    return new Response(null, { status: 204, headers: corsHeaders(origin) });
  }
  return json({ error: 'github http ' + ghResp.status }, 502, origin);
}

function handleRequest(request, env, fetchImpl) {
  var path = new URL(request.url).pathname;
  return path === '/revoke'
    ? handleRevoke(request, env, fetchImpl)
    : handleExchange(request, env, fetchImpl);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { handleExchange: handleExchange, handleRevoke: handleRevoke, handleRequest: handleRequest };
}
