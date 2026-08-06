const { test } = require('node:test');
const assert = require('node:assert');
const { resolveTemplate, buildUrlWithParams } = require('../lib/templating');

test('resolveTemplate replaces known variables', () => {
  assert.strictEqual(
    resolveTemplate('https://api.example.com/{{path}}/{{id}}', { path: 'users', id: 42 }),
    'https://api.example.com/users/42'
  );
});

test('resolveTemplate leaves missing variables untouched', () => {
  assert.strictEqual(resolveTemplate('GET {{baseUrl}}/x', {}), 'GET {{baseUrl}}/x');
});

test('resolveTemplate handles whitespace in braces', () => {
  assert.strictEqual(resolveTemplate('{{ base }}', { base: 'b' }), 'b');
});

test('buildUrlWithParams appends enabled params', () => {
  assert.strictEqual(
    buildUrlWithParams('https://api.example.com/users', [
      { key: 'page', value: '2', enabled: true },
    ]),
    'https://api.example.com/users?page=2'
  );
});

test('buildUrlWithParams skips disabled and empty params, keeps existing query', () => {
  const url = 'https://api.example.com/users?limit=10';
  const params = [
    { key: 'page', value: '1', enabled: true },
    { key: 'skip', value: 'x', enabled: false },
    { key: '', value: 'y', enabled: true },
  ];
  assert.strictEqual(buildUrlWithParams(url, params), 'https://api.example.com/users?limit=10&page=1');
});

test('buildUrlWithParams returns url unchanged when no params', () => {
  assert.strictEqual(buildUrlWithParams('https://api.example.com/users', []), 'https://api.example.com/users');
  assert.strictEqual(buildUrlWithParams('https://api.example.com/users', undefined), 'https://api.example.com/users');
});