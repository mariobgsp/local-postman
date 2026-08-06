const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { readJson, writeJson } = require('../lib/store');

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'lp-store-'));
}

test('readJson returns fallback when file missing', () => {
  const dir = tempDir();
  assert.deepStrictEqual(readJson(path.join(dir, 'nope.json'), []), []);
});

test('writeJson then readJson roundtrips', () => {
  const dir = tempDir();
  const file = path.join(dir, 'data.json');
  writeJson(file, { a: 1 });
  assert.deepStrictEqual(readJson(file, null), { a: 1 });
});

test('readJson recovers from corrupt json and keeps .bak', () => {
  const dir = tempDir();
  const file = path.join(dir, 'data.json');
  fs.writeFileSync(file, '{not json');
  assert.deepStrictEqual(readJson(file, 'fallback'), 'fallback');
  assert.ok(fs.existsSync(file + '.bak'));
});

test('writeJson creates parent dirs', () => {
  const dir = tempDir();
  const file = path.join(dir, 'a', 'b', 'data.json');
  writeJson(file, [1]);
  assert.deepStrictEqual(readJson(file, []), [1]);
});