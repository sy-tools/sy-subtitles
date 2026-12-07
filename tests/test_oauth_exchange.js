const { describe, it } = require('node:test');
const assert = require('node:assert');
const { handleExchange, handleRevoke, handleRequest } = require('../workers/oauth-exchange/exchange');

const ENV = {
  GH_CLIENT_ID: 'Iv1.test',
  GH_CLIENT_SECRET: 'shhh',
  ALLOWED_ORIGINS: 'https://sy-tools.github.io,http://localhost:8000',
};

function req(opts) {
  opts = opts || {};
  return new Request('https://worker.example/exchange', {
    method: opts.method || 'POST',
    headers: Object.assign({ Origin: opts.origin || 'https://sy-tools.github.io' }, opts.headers || {}),
    body: opts.method === 'OPTIONS' || opts.method === 'GET' ? undefined
      : JSON.stringify(opts.body !== undefined ? opts.body : { code: 'abc123' }),
  });
}

// fetch double for github.com/login/oauth/access_token
function ghFetch(status, payload, capture) {
  return async (url, init) => {
    if (capture) { capture.url = url; capture.init = init; }
    return new Response(JSON.stringify(payload), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  };
}

describe('handleExchange', () => {
  it('exchanges a code for a token and passes client credentials to GitHub', async () => {
    const capture = {};
    const r = await handleExchange(req({}), ENV, ghFetch(200, { access_token: 'gho_x' }, capture));
    assert.strictEqual(r.status, 200);
    assert.deepStrictEqual(await r.json(), { token: 'gho_x' });
    assert.strictEqual(r.headers.get('Access-Control-Allow-Origin'), 'https://sy-tools.github.io');
    assert.strictEqual(capture.url, 'https://github.com/login/oauth/access_token');
    const sent = JSON.parse(capture.init.body);
    assert.deepStrictEqual(sent, { client_id: 'Iv1.test', client_secret: 'shhh', code: 'abc123' });
    assert.strictEqual(capture.init.headers['Accept'], 'application/json');
  });

  it('answers OPTIONS preflight with 204 + CORS headers', async () => {
    const r = await handleExchange(req({ method: 'OPTIONS' }), ENV, ghFetch(200, {}));
    assert.strictEqual(r.status, 204);
    assert.strictEqual(r.headers.get('Access-Control-Allow-Origin'), 'https://sy-tools.github.io');
    assert.match(r.headers.get('Access-Control-Allow-Methods'), /POST/);
  });

  it('rejects a disallowed origin with 403 and no CORS grant', async () => {
    const r = await handleExchange(req({ origin: 'https://evil.example' }), ENV, ghFetch(200, {}));
    assert.strictEqual(r.status, 403);
    assert.strictEqual(r.headers.get('Access-Control-Allow-Origin'), null);
  });

  it('rejects non-POST with 405', async () => {
    const r = await handleExchange(req({ method: 'GET' }), ENV, ghFetch(200, {}));
    assert.strictEqual(r.status, 405);
  });

  it('rejects a missing/blank code with 400 without calling GitHub', async () => {
    let called = false;
    const f = async () => { called = true; return new Response('{}'); };
    for (const body of [{}, { code: '' }, { code: 42 }, null]) {
      const r = await handleExchange(req({ body }), ENV, f);
      assert.strictEqual(r.status, 400);
    }
    assert.strictEqual(called, false);
  });

  it('passes a PKCE verifier on to GitHub', async () => {
    const capture = {};
    const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
    const r = await handleExchange(req({ body: { code: 'abc123', code_verifier: verifier } }), ENV,
      ghFetch(200, { access_token: 'gho_x' }, capture));
    assert.strictEqual(r.status, 200);
    assert.deepStrictEqual(JSON.parse(capture.init.body),
      { client_id: 'Iv1.test', client_secret: 'shhh', code: 'abc123', code_verifier: verifier });
  });

  it('rejects a malformed verifier with 400 without calling GitHub', async () => {
    let called = false;
    const f = async () => { called = true; return new Response('{}'); };
    for (const code_verifier of ['', 'short', 'x'.repeat(129), 'a'.repeat(42) + ' ', 42]) {
      const r = await handleExchange(req({ body: { code: 'abc123', code_verifier } }), ENV, f);
      assert.strictEqual(r.status, 400, JSON.stringify(code_verifier));
    }
    assert.strictEqual(called, false);
  });

  it('maps a GitHub error payload to 502 {error} (never leaks the secret)', async () => {
    const r = await handleExchange(req({}), ENV, ghFetch(200, { error: 'bad_verification_code' }));
    assert.strictEqual(r.status, 502);
    const body = await r.json();
    assert.strictEqual(body.error, 'bad_verification_code');
    assert.ok(!JSON.stringify(body).includes('shhh'));
  });

  it('maps a GitHub HTTP failure to 502', async () => {
    const r = await handleExchange(req({}), ENV, ghFetch(500, {}));
    assert.strictEqual(r.status, 502);
  });
});

function revokeReq(opts) {
  opts = opts || {};
  return new Request('https://worker.example/revoke', {
    method: opts.method || 'POST',
    headers: { Origin: opts.origin || 'https://sy-tools.github.io' },
    body: opts.method === 'OPTIONS' ? undefined
      : JSON.stringify(opts.body !== undefined ? opts.body : { token: 'ghu_abc123' }),
  });
}

function ghStatus(status, capture) {
  return async (url, init) => {
    if (capture) { capture.url = url; capture.init = init; }
    return new Response(status === 204 ? null : '{}', { status });
  };
}

describe('handleRevoke', () => {
  it('asks GitHub to delete the token, as the App, and answers 204', async () => {
    const capture = {};
    const r = await handleRevoke(revokeReq({}), ENV, ghStatus(204, capture));
    assert.strictEqual(r.status, 204);
    assert.strictEqual(r.headers.get('Access-Control-Allow-Origin'), 'https://sy-tools.github.io');
    assert.strictEqual(capture.url, 'https://api.github.com/applications/Iv1.test/token');
    assert.strictEqual(capture.init.method, 'DELETE');
    assert.strictEqual(capture.init.headers['Authorization'], 'Basic ' + btoa('Iv1.test:shhh'));
    assert.ok(capture.init.headers['User-Agent']);
    assert.deepStrictEqual(JSON.parse(capture.init.body), { access_token: 'ghu_abc123' });
  });

  it('counts a token GitHub no longer knows as revoked', async () => {
    const r = await handleRevoke(revokeReq({}), ENV, ghStatus(404));
    assert.strictEqual(r.status, 204);
  });

  it('maps any other GitHub answer to 502', async () => {
    for (const status of [401, 422, 500]) {
      const r = await handleRevoke(revokeReq({}), ENV, ghStatus(status));
      assert.strictEqual(r.status, 502, String(status));
    }
  });

  it('rejects a disallowed origin, and a missing or malformed token, without calling GitHub', async () => {
    let called = false;
    const f = async () => { called = true; return new Response(null, { status: 204 }); };
    assert.strictEqual((await handleRevoke(revokeReq({ origin: 'https://evil.example' }), ENV, f)).status, 403);
    for (const body of [{}, { token: '' }, { token: 42 }, { token: 'a b' }, { token: 'x'.repeat(256) }, null]) {
      assert.strictEqual((await handleRevoke(revokeReq({ body }), ENV, f)).status, 400, JSON.stringify(body));
    }
    assert.strictEqual(called, false);
  });

  it('answers the preflight', async () => {
    const r = await handleRevoke(revokeReq({ method: 'OPTIONS' }), ENV, ghStatus(204));
    assert.strictEqual(r.status, 204);
  });
});

describe('handleRequest', () => {
  it('sends /revoke to the revoke handler and everything else to the exchange', async () => {
    const seen = [];
    const f = async (url) => {
      seen.push(url);
      const revoke = url.startsWith('https://api.github.com/');
      return new Response(revoke ? null : JSON.stringify({ access_token: 'gho_x' }), { status: revoke ? 204 : 200 });
    };
    assert.strictEqual((await handleRequest(revokeReq({}), ENV, f)).status, 204);
    assert.strictEqual((await handleRequest(req({}), ENV, f)).status, 200);
    assert.deepStrictEqual(seen, ['https://api.github.com/applications/Iv1.test/token', 'https://github.com/login/oauth/access_token']);
  });
});
