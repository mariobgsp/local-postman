const { JSDOM } = require('jsdom');
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
const appJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

const savedReq = {
  id: 'r1',
  name: 'Saved',
  method: 'POST',
  url: 'http://localhost:3000/api/collections',
  params: [{ key: 'a', value: '1', enabled: true }],
  headers: [{ key: 'Content-Type', value: 'application/json', enabled: true }],
  body: { mode: 'raw', contentType: 'application/json', raw: '{"x":1}', form: [] },
  preScript: '',
  tests: '',
  timeoutMs: 30000,
};

function boot({ collections = [] } = {}) {
  const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'http://localhost:3000/' });
  const { window } = dom;
  const calls = [];
  window.crypto = { randomUUID: () => 'id-' + Math.random().toString(36).slice(2) };
  window.prompt = () => 'My Request';
  window.confirm = () => true;
  window.fetch = (pathLike, opts) => mockFetchRuntime(pathLike, opts, calls, collections);
  window.eval(appJs);
  return { window, calls };
}

function mockFetchRuntime(urlPath, opts, calls, collections) {
  const body = opts.body ? JSON.parse(opts.body) : null;
  calls.push({ urlPath, opts, body });
  const respond = (data, status = 200) => {
    const text = data === null ? '' : JSON.stringify(data);
    return { status, json: async () => (text ? JSON.parse(text) : null), text: async () => text };
  };
  if (urlPath === '/api/collections') {
    if (opts.method === 'POST')
      return respond({ id: 'c1', name: body.name, folders: [], requests: [] }, 201);
    if (opts.method === 'PUT') return respond(body);
    return respond(collections);
  }
  if (urlPath === '/api/history') {
    if (opts.method === 'DELETE') return respond(null, 204);
    return respond([]);
  }
  if (urlPath === '/api/environments')
    return respond({ activeId: null, globals: [], environments: [] });
  if (urlPath === '/api/execute') {
    return respond({
      status: 200, statusText: 'OK', headers: [], body: '{}', durationMs: 5,
      sizeBytes: 2, testResults: [], logs: [], error: null, environment: {}, globals: {},
    });
  }
  return respond({});
}

function typeInto(input, value) {
  input.value = value;
  input.dispatchEvent(new input.ownerDocument.defaultView.Event('input', { bubbles: true }));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
function check(name, cond) {
  results.push({ name, pass: !!cond });
  console.log(`${cond ? 'PASS' : 'FAIL'}: ${name}`);
}

(async () => {
  const { window, calls } = boot();
  await sleep(100);

  check('params editor has one blank row', window.document.querySelectorAll('#params-editor .kv-row').length === 1);
  check('headers editor has one blank row', window.document.querySelectorAll('#headers-editor .kv-row').length === 1);

  const paramsEditor = window.document.querySelector('#params-editor');
  const headersEditor = window.document.querySelector('#headers-editor');
  const firstParamRow = paramsEditor.querySelector('.kv-row');
  const firstHeaderRow = headersEditor.querySelector('.kv-row');
  typeInto(firstParamRow.querySelector('.kv-key'), 'page');
  typeInto(firstParamRow.querySelector('.kv-value'), '2');
  typeInto(firstHeaderRow.querySelector('.kv-key'), 'X-Token');
  typeInto(firstHeaderRow.querySelector('.kv-value'), 'abc');

  check('typing appends a new blank row', paramsEditor.querySelectorAll('.kv-row').length === 2);

  typeInto(window.document.querySelector('#url-input'), 'http://localhost:3000/api/collections');
  window.document.querySelector('#send-btn').click();
  await sleep(100);
  const sent = calls.find((c) => c.urlPath === '/api/execute');
  check('send includes typed param', sent && sent.body.request.params.some((p) => p.key === 'page' && p.value === '2'));
  check('send includes typed header', sent && sent.body.request.headers.some((h) => h.key === 'X-Token' && h.value === 'abc'));

  // Phase 2: fresh app preloaded with a saved collection containing a request with existing headers/params
  const { window: w2, calls: c2 } = boot({ collections: [{ id: 'c1', name: 'C', folders: [], requests: [savedReq] }] });
  await sleep(100);
  const node = w2.document.querySelector('.req-node');
  check('saved request rendered in tree', !!node);
  node.dispatchEvent(new w2.Event('click', { bubbles: true }));
  await sleep(50);

  const headerKeys = [...w2.document.querySelectorAll('#headers-editor .kv-key')].map((i) => i.value);
  check('headers editor re-renders with saved header', headerKeys.includes('Content-Type'));
  const paramKeys = [...w2.document.querySelectorAll('#params-editor .kv-key')].map((i) => i.value);
  check('params editor re-renders with saved param', paramKeys.includes('a'));

  const secondKey = w2.document.querySelectorAll('#headers-editor .kv-key')[1];
  typeInto(secondKey, 'X-New');
  w2.document.querySelector('#send-btn').click();
  await sleep(100);
  const sent2 = c2.filter((c) => c.urlPath === '/api/execute').pop();
  const hdrs = sent2.body.request.headers;
  check('edited loaded request sent with both headers', hdrs.some((h) => h.key === 'Content-Type') && hdrs.some((h) => h.key === 'X-New'));

  w2.document.querySelector('#save-btn').click();
  await sleep(100);
  const put = c2.find((c) => c.urlPath === '/api/collections/c1' && c.opts.method === 'PUT');
  check('save persists edited request to collection', put && put.body.requests.some((rq) => rq.headers.some((h) => h.key === 'X-New')));

  const failed = results.filter((r) => !r.pass);
  console.log(failed.length ? `\n${failed.length} FAILED` : '\nALL PASS');
  process.exit(failed.length ? 1 : 0);
})();