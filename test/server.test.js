const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { createServer } = require('../server');

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'lp-server-'));
}

function startApp(dataDir) {
  return new Promise((resolve) => {
    const app = createServer({ dataDir });
    const server = app.listen(0, () =>
      resolve({ server, base: `http://127.0.0.1:${server.address().port}` })
    );
  });
}

async function api(base, method, pathname, body) {
  const res = await fetch(base + pathname, {
    method,
    headers: body ? { 'content-type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null };
}

function startUpstream() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ ok: true }));
    });
    server.listen(0, () =>
      resolve({ server, url: `http://127.0.0.1:${server.address().port}` })
    );
  });
}

test('collections CRUD', async () => {
  const dir = tempDir();
  const { server, base } = await startApp(dir);
  const created = await api(base, 'POST', '/api/collections', { name: 'My Coll' });
  assert.strictEqual(created.status, 201);
  const list = await api(base, 'GET', '/api/collections');
  assert.strictEqual(list.data.length, 1);
  const saved = await api(base, 'PUT', `/api/collections/${created.data.id}`, { name: 'Renamed' });
  assert.strictEqual(saved.data.name, 'Renamed');
  const del = await api(base, 'DELETE', `/api/collections/${created.data.id}`);
  assert.strictEqual(del.status, 204);
  const after = await api(base, 'GET', '/api/collections');
  assert.strictEqual(after.data.length, 0);
  server.close();
});

test('environments PUT/GET roundtrip', async () => {
  const dir = tempDir();
  const { server, base } = await startApp(dir);
  const state = {
    activeId: 'e1',
    globals: [],
    environments: [{ id: 'e1', name: 'Dev', variables: [{ key: 'baseUrl', value: 'http://x' }] }],
  };
  await api(base, 'PUT', '/api/environments', state);
  const got = await api(base, 'GET', '/api/environments');
  assert.deepStrictEqual(got.data, state);
  server.close();
});

test('execute persists history and script-set variables', async () => {
  const dir = tempDir();
  const upstream = await startUpstream();
  const { server, base } = await startApp(dir);
  await api(base, 'PUT', '/api/environments', {
    activeId: 'e1',
    globals: [],
    environments: [{ id: 'e1', name: 'Dev', variables: [{ key: 'baseUrl', value: upstream.url }] }],
  });
  const result = await api(base, 'POST', '/api/execute', {
    request: {
      method: 'GET',
      url: '{{baseUrl}}/x',
      preScript: 'pm.environment.set("token", "abc")',
    },
  });
  assert.strictEqual(result.data.status, 200);
  const env = await api(base, 'GET', '/api/environments');
  assert.deepStrictEqual(env.data.environments[0].variables, [
    { key: 'baseUrl', value: upstream.url },
    { key: 'token', value: 'abc' },
  ]);
  const history = await api(base, 'GET', '/api/history');
  assert.strictEqual(history.data.length, 1);
  assert.strictEqual(history.data[0].response.status, 200);
  server.close();
  upstream.server.close();
});

test('DELETE unknown collection returns 404', async () => {
  const dir = tempDir();
  const { server, base } = await startApp(dir);
  const res = await api(base, 'DELETE', '/api/collections/nope');
  server.close();
  assert.strictEqual(res.status, 404);
  assert.strictEqual(res.data.error, 'Collection not found');
});