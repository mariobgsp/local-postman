const { test } = require('node:test');
const assert = require('node:assert');
const http = require('http');
const { executeRequest } = require('../lib/executor');

function startTestServer(handler) {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, () =>
      resolve({
        server,
        url: () => `http://127.0.0.1:${server.address().port}`,
      })
    );
  });
}

test('GET with variable substitution and headers', async () => {
  const { server, url } = await startTestServer((req, res) => {
    assert.strictEqual(req.headers['x-token'], 'secret');
    res.setHeader('content-type', 'application/json');
    res.end('{"name":"Ada"}');
  });
  const result = await executeRequest(
    {
      method: 'GET',
      url: url() + '/users/{{id}}',
      headers: [{ key: 'X-Token', value: '{{token}}', enabled: true }],
    },
    { environment: { id: '7', token: 'secret' } }
  );
  server.close();
  assert.strictEqual(result.status, 200);
  assert.strictEqual(result.body, '{"name":"Ada"}');
  assert.ok(result.durationMs >= 0);
});

test('POST JSON body', async () => {
  let got = null;
  const { server, url } = await startTestServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      got = { ct: req.headers['content-type'], body };
      res.statusCode = 201;
      res.end('{"created":true}');
    });
  });
  const result = await executeRequest({
    method: 'POST',
    url: url() + '/things',
    body: { mode: 'raw', raw: '{"name":"x"}' },
  });
  server.close();
  assert.strictEqual(got.ct, 'application/json');
  assert.strictEqual(got.body, '{"name":"x"}');
  assert.strictEqual(result.status, 201);
});

test('form-data body is urlencoded', async () => {
  let got = null;
  const { server, url } = await startTestServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      got = { ct: req.headers['content-type'], body };
      res.end('ok');
    });
  });
  const result = await executeRequest({
    method: 'POST',
    url: url() + '/form',
    body: {
      mode: 'form-data',
      form: [
        { key: 'a', value: '1', enabled: true },
        { key: 'b', value: '2', enabled: false },
      ],
    },
  });
  server.close();
  assert.strictEqual(got.ct, 'application/x-www-form-urlencoded');
  assert.strictEqual(got.body, 'a=1');
});

test('preScript sets header variable, tests run against response', async () => {
  const { server, url } = await startTestServer((req, res) => {
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ ok: true }));
  });
  const result = await executeRequest({
    method: 'GET',
    url: url() + '/x',
    headers: [{ key: 'X-K', value: '{{k}}', enabled: true }],
    preScript: 'pm.environment.set("k", "from-script")',
    tests: 'pm.test("ok is true", () => pm.expect(pm.response.json().ok).to.be.true);',
  });
  server.close();
  assert.strictEqual(result.environment.k, 'from-script');
  assert.strictEqual(result.testResults.length, 1);
  assert.strictEqual(result.testResults[0].pass, true);
});

test('preScript error aborts request', async () => {
  const { server, url } = await startTestServer((req, res) => res.end('unreachable'));
  const result = await executeRequest({
    method: 'GET',
    url: url() + '/x',
    preScript: 'throw new Error("boom")',
  });
  server.close();
  assert.match(result.error, /boom/);
  assert.strictEqual(result.status, null);
});

test('invalid URL returns error', async () => {
  const result = await executeRequest({ method: 'GET', url: 'not-a-url' });
  assert.match(result.error, /Invalid URL/);
  assert.strictEqual(result.status, null);
});

test('connection refused returns error result', async () => {
  const result = await executeRequest({ method: 'GET', url: 'http://127.0.0.1:1/x' });
  assert.ok(result.error);
  assert.strictEqual(result.status, null);
});

test('request timeout', async () => {
  const { server, url } = await startTestServer((req, res) => {});
  const result = await executeRequest({ method: 'GET', url: url() + '/slow', timeoutMs: 100 });
  server.close();
  assert.strictEqual(result.timedOut, true);
  assert.match(result.error, /timed out/);
});

test('raw body templates variables', async () => {
  let got = null;
  const { server, url } = await startTestServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      got = body;
      res.end('ok');
    });
  });
  await executeRequest({
    method: 'POST',
    url: url() + '/thing',
    body: { mode: 'raw', contentType: 'application/json', raw: '{"token":"{{token}}"}' },
  }, { environment: { token: 'abc123' } });
  server.close();
  assert.strictEqual(got, '{"token":"abc123"}');
});

test('form-data body templates variables', async () => {
  let got = null;
  const { server, url } = await startTestServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      got = { ct: req.headers['content-type'], body };
      res.end('ok');
    });
  });
  await executeRequest({
    method: 'POST',
    url: url() + '/form',
    body: {
      mode: 'form-data',
      form: [
        { key: 'user', value: '{{token}}', enabled: true },
      ],
    },
  }, { environment: { token: 'abc123' } });
  server.close();
  assert.strictEqual(got.ct, 'application/x-www-form-urlencoded');
  assert.strictEqual(got.body, 'user=abc123');
});

test('params templates variables in URL', async () => {
  let gotUrl = null;
  const { server, url } = await startTestServer((req, res) => {
    gotUrl = req.url;
    res.end('ok');
  });
  await executeRequest({
    method: 'GET',
    url: url() + '/users',
    params: [{ key: 'filter', value: '{{filter}}', enabled: true }],
  }, { environment: { filter: 'active' } });
  server.close();
  assert.ok(gotUrl.includes('filter=active'));
});

test('pre-script local variables resolve in request templating', async () => {
  let got = null;
  const { server, url } = await startTestServer((req, res) => {
    got = req.url;
    res.end('ok');
  });
  const result = await executeRequest({
    method: 'GET',
    url: url() + '/{{page}}',
    preScript: "pm.variables.set('page', '42');",
  });
  server.close();
  assert.strictEqual(result.status, 200);
  assert.ok(got.endsWith('/42'));
});

test('GET with a body is sent without a body', async () => {
  let gotBody = '';
  const { server, url } = await startTestServer((req, res) => {
    req.on('data', (c) => (gotBody += c));
    req.on('end', () => res.end('ok'));
  });
  const result = await executeRequest({
    method: 'GET',
    url: url() + '/',
    body: { mode: 'raw', raw: '{"should":"not-send"}' },
  });
  server.close();
  assert.strictEqual(result.status, 200);
  assert.strictEqual(gotBody, '');
});