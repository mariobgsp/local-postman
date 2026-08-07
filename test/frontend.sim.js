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
      status: 200, statusText: 'OK', headers: [], body: '{"x":1}', durationMs: 5,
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

  window.document.querySelector('[data-tab="headers"]').click();
  await sleep(10);
  check('clicking Headers tab shows headers pane', window.document.querySelector('#pane-headers').classList.contains('active'));
  check('clicking Headers tab hides params pane', !window.document.querySelector('#pane-params').classList.contains('active'));

  window.document.querySelector('[data-tab="body"]').click();
  await sleep(10);
  check('clicking Body tab shows body pane', window.document.querySelector('#pane-body').classList.contains('active'));

  window.document.querySelector('[data-tab="params"]').click();
  await sleep(10);
  check('clicking Params tab shows params pane', window.document.querySelector('#pane-params').classList.contains('active'));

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

  // Phase 3: content-type selector, empty row cleanup, form-data body
  const { window: w3, calls: c3 } = boot();
  await sleep(100);

  check('content type selector exists', !!w3.document.querySelector('#body-content-type'));
  check('content type selector has JSON option', w3.document.querySelector('#body-content-type option[value="application/json"]') !== null);

  // type params then send; blank rows should be stripped
  const pEditor = w3.document.querySelector('#params-editor');
  const hEditor = w3.document.querySelector('#headers-editor');
  typeInto(pEditor.querySelector('.kv-key'), 'page');
  typeInto(pEditor.querySelector('.kv-value'), '2');
  typeInto(hEditor.querySelector('.kv-key'), 'X-Test');
  typeInto(hEditor.querySelector('.kv-value'), 'val');
  typeInto(w3.document.querySelector('#url-input'), 'http://localhost:3000/api/execute');
  w3.document.querySelector('#send-btn').click();
  await sleep(100);
  const sent3 = c3.filter((c) => c.urlPath === '/api/execute').pop();
  check('sent request has no empty param rows', sent3 && sent3.body.request.params.every((p) => p.key.trim() !== ''));
  check('sent request has no empty header rows', sent3 && sent3.body.request.headers.every((h) => h.key.trim() !== ''));

  // form-data body input
  w3.document.querySelector('#body-mode-select').value = 'form-data';
  w3.document.querySelector('#body-mode-select').dispatchEvent(new w3.Event('change', { bubbles: true }));
  await sleep(10);
  const fEditor = w3.document.querySelector('#form-editor');
  typeInto(fEditor.querySelector('.kv-key'), 'field1');
  typeInto(fEditor.querySelector('.kv-value'), 'value1');
  w3.document.querySelector('#send-btn').click();
  await sleep(100);
  const sent4 = c3.filter((c) => c.urlPath === '/api/execute').pop();
  check('form-data sent with form key/value', sent4 && sent4.body.request.body.mode === 'form-data' && sent4.body.request.body.form.some((f) => f.key === 'field1' && f.value === 'value1'));
  check('form-data has no empty form rows', sent4 && sent4.body.request.body.form.every((f) => f.key.trim() !== ''));

  // switch back to raw, verify content type is sent
  w3.document.querySelector('#body-mode-select').value = 'raw';
  w3.document.querySelector('#body-mode-select').dispatchEvent(new w3.Event('change', { bubbles: true }));
  await sleep(10);
  typeInto(w3.document.querySelector('#raw-body'), '{"x":1}');
  w3.document.querySelector('#send-btn').click();
  await sleep(100);
  const sent5 = c3.filter((c) => c.urlPath === '/api/execute').pop();
  check('raw body sends content type from selector', sent5 && sent5.body.request.body.contentType === 'application/json');

  // save form-data request, verify no empty rows persisted
  w3.document.querySelector('#body-mode-select').value = 'form-data';
  w3.document.querySelector('#body-mode-select').dispatchEvent(new w3.Event('change', { bubbles: true }));
  await sleep(10);
  w3.document.querySelector('#save-btn').click();
  await sleep(100);
  const put3 = c3.find((c) => c.urlPath === '/api/collections/c1' && c.opts.method === 'PUT');
  check('save clean-up: no empty param rows in saved request', put3 && put3.body.requests.some((rq) => rq.params && rq.params.every((p) => p.key.trim() !== '')));

  // Phase 4: keyboard shortcut, pretty toggle, tree actions, send color
  const { window: w4, calls: c4 } = boot({ collections: [{ id: 'c1', name: 'C', folders: [], requests: [savedReq] }] });
  await sleep(100);

  typeInto(w4.document.querySelector('#url-input'), 'http://localhost:3000/api/execute');
  w4.document.querySelector('#url-input').focus();
  w4.document.dispatchEvent(new w4.KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
  await sleep(100);
  check('Ctrl+Enter sends the request', c4.some((c) => c.urlPath === '/api/execute'));
  await sleep(50);
  check('send button shows success color after 200', w4.document.querySelector('#send-btn').classList.contains('send-ok'));
  check('send button not showing error color', !w4.document.querySelector('#send-btn').classList.contains('send-err'));
  check('send button keeps kbd hint after sending', w4.document.querySelectorAll('#send-btn .kbd-hint').length === 2);

  const prettyBtn = w4.document.querySelector('#resp-pretty-btn');
  check('pretty button is enabled after response', prettyBtn && !prettyBtn.disabled);
  prettyBtn.click();
  const preText = w4.document.querySelector('#resp-body-pre').textContent;
  check('pretty toggle formats JSON body', preText.includes('\n  "x"'));

  const reqNode = w4.document.querySelector('.req-node');
  const delBtn = reqNode.querySelector('.req-del');
  check('request node has delete action', !!delBtn);
  delBtn.click();
  await sleep(100);
  const delReqPut = c4.filter((c) => c.urlPath === '/api/collections/c1' && c.opts.method === 'PUT').pop();
  check('deleting request persists via PUT', delReqPut && delReqPut.body.requests.length === 0);

  const w4b = boot({ collections: [{ id: 'c1', name: 'C', folders: [], requests: [savedReq] }] });
  await sleep(100);
  w4b.window.document.querySelector('.req-node').dispatchEvent(new w4b.window.Event('click', { bubbles: true }));
  await sleep(50);
  check('loaded request is marked active', w4b.window.document.querySelector('.req-node').classList.contains('active'));

  const failed = results.filter((r) => !r.pass);
  console.log(failed.length ? `\n${failed.length} FAILED` : '\nALL PASS');
  process.exit(failed.length ? 1 : 0);
})();