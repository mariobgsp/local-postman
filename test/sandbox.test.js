const { test } = require('node:test');
const assert = require('node:assert');
const { createPmApi, runScript } = require('../lib/sandbox');

function setup() {
  const environment = {};
  const globals = {};
  const variables = {};
  const request = { method: 'GET', url: 'https://api.example.com', headers: [], body: null };
  const response = { status: 200, statusText: 'OK', headers: [], text: '{"ok":true}' };
  const { api, testResults } = createPmApi({ environment, globals, variables, request, response });
  return { environment, globals, variables, request, response, api, testResults };
}

test('pm.environment and pm.variables precedence', () => {
  const s = setup();
  s.api.environment.set('baseUrl', 'http://x');
  assert.strictEqual(s.api.environment.get('baseUrl'), 'http://x');
  s.api.variables.set('v', 'local');
  s.api.environment.set('v', 'env');
  s.api.globals.set('v', 'global');
  assert.strictEqual(s.api.variables.get('v'), 'local');
  delete s.variables.v;
  assert.strictEqual(s.api.variables.get('v'), 'env');
});

test('runScript sets variables in outer object', () => {
  const s = setup();
  const out = runScript('pm.environment.set("token", "abc")', s.api);
  assert.strictEqual(out.error, null);
  assert.strictEqual(s.environment.token, 'abc');
});

test('pm.test records pass and fail', () => {
  const s = setup();
  runScript(
    'pm.test("works", () => pm.expect(1).to.equal(1)); pm.test("fails", () => pm.expect(1).to.equal(2));',
    s.api
  );
  assert.deepStrictEqual(s.testResults, [
    { name: 'works', pass: true, error: null },
    { name: 'fails', pass: false, error: 'expected 1 to equal 2' },
  ]);
});

test('pm.response.json parses response text', () => {
  const s = setup();
  const out = runScript(
    'pm.test("json", () => { pm.expect(pm.response.json()).to.have.property("ok"); });',
    s.api
  );
  assert.strictEqual(out.error, null);
  assert.strictEqual(s.testResults[0].pass, true);
});

test('console.log captured in logs', () => {
  const s = setup();
  const out = runScript('console.log("hello", 42)', s.api);
  assert.deepStrictEqual(out.logs, ['hello 42']);
});

test('syntax error returns error', () => {
  const s = setup();
  const out = runScript('this is not js', s.api);
  assert.ok(out.error);
});

test('infinite loop hits timeout', () => {
  const s = setup();
  const start = Date.now();
  const out = runScript('while(true) {}', s.api);
  assert.strictEqual(out.timedOut, true);
  assert.ok(Date.now() - start < 10000);
});