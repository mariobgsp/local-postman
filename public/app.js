const $ = (sel) => document.querySelector(sel);

const state = {
  collections: [],
  history: [],
  envState: { activeId: null, globals: [], environments: [] },
  currentCollectionId: null,
  current: emptyRequest(),
};

function emptyRequest() {
  return {
    id: null,
    name: '',
    method: 'GET',
    url: '',
    params: [],
    headers: [],
    body: { mode: 'raw', contentType: 'application/json', raw: '', form: [] },
    preScript: '',
    tests: '',
    timeoutMs: 30000,
  };
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));
}

async function api(path, method = 'GET', body) {
  const res = await fetch(path, {
    method,
    headers: body ? { 'content-type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return null;
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

async function loadAll() {
  state.collections = await api('/api/collections');
  state.history = await api('/api/history');
  state.envState = await api('/api/environments');
  if (!state.envState.environments.length) {
    state.envState.environments.push({
      id: crypto.randomUUID(),
      name: 'Default',
      variables: [],
    });
    state.envState.activeId = state.envState.environments[0].id;
    await api('/api/environments', 'PUT', state.envState);
  }
  renderCollections();
  renderHistory();
  renderEnvSelect();
}

function createKvRow(item) {
  const row = document.createElement('div');
  row.className = 'kv-row';
  row.innerHTML = `
    <input type="checkbox" class="kv-enabled" ${item.enabled !== false ? 'checked' : ''}>
    <input class="kv-key" value="${esc(item.key)}" placeholder="key">
    <input class="kv-value" value="${esc(item.value)}" placeholder="value">
    <button class="kv-del" title="Remove">&#10005;</button>`;
  return row;
}

function makeKvEditor(container, getList) {
  const render = () => {
    const list = getList();
    if (
      !list.length ||
      list[list.length - 1].key !== '' ||
      list[list.length - 1].value !== ''
    ) {
      list.push({ key: '', value: '', enabled: true });
    }
    container.innerHTML = '';
    list.forEach((item) => container.appendChild(createKvRow(item)));
  };
  container.addEventListener('input', (e) => {
    const row = e.target.closest('.kv-row');
    if (!row) return;
    const idx = [...container.children].indexOf(row);
    const list = getList();
    if (e.target.classList.contains('kv-key')) list[idx].key = e.target.value;
    if (e.target.classList.contains('kv-value')) list[idx].value = e.target.value;
    if (e.target.classList.contains('kv-enabled')) list[idx].enabled = e.target.checked;
    if (idx === list.length - 1 && (list[idx].key !== '' || list[idx].value !== '')) {
      list.push({ key: '', value: '', enabled: true });
      container.appendChild(createKvRow(list[list.length - 1]));
    }
  });
  container.addEventListener('click', (e) => {
    if (!e.target.classList.contains('kv-del')) return;
    const row = e.target.closest('.kv-row');
    const idx = [...container.children].indexOf(row);
    getList().splice(idx, 1);
    row.remove();
  });
  const refresh = () => render();
  render();
  return { refresh };
}

function wireTabs(navSel, paneSel) {
  const nav = $(navSel);
  const panes = $(paneSel);
  nav.querySelectorAll('.tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      nav.querySelectorAll('.tab').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      panes.querySelectorAll('.pane').forEach((p) => p.classList.remove('active'));
      panes.querySelector('#pane-' + btn.dataset.tab).classList.add('active');
    });
  });
}

function syncFromUi() {
  state.current.method = $('#method-select').value;
  state.current.url = $('#url-input').value;
  state.current.name = $('#name-input').value;
  state.current.body.mode = $('#body-mode-select').value;
  state.current.body.contentType = $('#body-content-type').value;
  state.current.body.raw = $('#raw-body').value;
  state.current.preScript = $('#prescript-input').value;
  state.current.tests = $('#tests-input').value;
}

function cleanRequest(req) {
  return {
    ...req,
    params: (req.params || []).filter((p) => p.key !== '' || p.value !== ''),
    headers: (req.headers || []).filter((h) => h.key !== '' || h.value !== ''),
    body: req.body
      ? { ...req.body, form: (req.body.form || []).filter((f) => f.key !== '' || f.value !== '') }
      : req.body,
  };
}

function syncToUi() {
  $('#method-select').value = state.current.method;
  $('#url-input').value = state.current.url;
  $('#name-input').value = state.current.name;
  $('#body-mode-select').value = state.current.body.mode;
  $('#body-content-type').value = state.current.body.contentType || 'application/json';
  $('#raw-body').value = state.current.body.raw;
  $('#prescript-input').value = state.current.preScript;
  $('#tests-input').value = state.current.tests;
  kvParams.refresh();
  kvHeaders.refresh();
  kvForm.refresh();
  const isForm = state.current.body.mode === 'form-data';
  $('#raw-body').classList.toggle('hidden', isForm);
  $('#form-editor').classList.toggle('hidden', !isForm);
  $('#body-content-type').classList.toggle('hidden', isForm);
}

function renderRequestNode(req, coll) {
  const el = document.createElement('div');
  el.className = 'req-node';
  el.innerHTML = `<span class="method method-${req.method}">${req.method}</span><span class="req-name">${esc(req.name)}</span>`;
  el.addEventListener('click', () => {
    state.current = JSON.parse(JSON.stringify(req));
    state.currentCollectionId = coll.id;
    syncToUi();
  });
  return el;
}

function renderCollections() {
  const tree = $('#collection-tree');
  tree.innerHTML = '';
  state.collections.forEach((coll) => {
    const div = document.createElement('div');
    div.className = 'coll-node';
    div.innerHTML = `
      <div class="coll-head">
        <span class="coll-name">${esc(coll.name)}</span>
        <button class="icon-btn coll-add" title="Add folder">+ folder</button>
        <button class="icon-btn coll-del" title="Delete collection">&#10005;</button>
      </div>
      <div class="coll-body"></div>`;
    const bodyEl = div.querySelector('.coll-body');
    (coll.folders || []).forEach((folder) => {
      const f = document.createElement('div');
      f.className = 'folder-node';
      f.innerHTML = `<div class="folder-head"><span>&#128193; ${esc(folder.name)}</span></div>`;
      (folder.requests || []).forEach((req) => f.appendChild(renderRequestNode(req, coll)));
      bodyEl.appendChild(f);
    });
    (coll.requests || []).forEach((req) => bodyEl.appendChild(renderRequestNode(req, coll)));
    div.querySelector('.coll-add').addEventListener('click', async () => {
      const name = prompt('Folder name') || 'New Folder';
      if (!coll.folders) coll.folders = [];
      coll.folders.push({ id: crypto.randomUUID(), name, requests: [] });
      await api('/api/collections/' + coll.id, 'PUT', coll);
      renderCollections();
    });
    div.querySelector('.coll-del').addEventListener('click', async () => {
      if (!confirm('Delete collection?')) return;
      await api('/api/collections/' + coll.id, 'DELETE');
      state.collections = await api('/api/collections');
      renderCollections();
    });
    tree.appendChild(div);
  });
}

function renderHistory() {
  const listEl = $('#history-list');
  listEl.innerHTML = '';
  state.history.forEach((h) => {
    const el = document.createElement('div');
    el.className = 'history-item';
    el.innerHTML = `<span class="method method-${h.request.method}">${h.request.method}</span><span class="hist-url" title="${esc(h.request.url)}">${esc(h.request.url)}</span>`;
    el.addEventListener('click', () => {
      state.current = JSON.parse(JSON.stringify(h.request));
      state.currentCollectionId = null;
      syncToUi();
    });
    listEl.appendChild(el);
  });
}

function renderEnvSelect() {
  const sel = $('#env-select');
  sel.innerHTML = state.envState.environments
    .map(
      (e) =>
        `<option value="${e.id}" ${e.id === state.envState.activeId ? 'selected' : ''}>${esc(e.name)}</option>`
    )
    .join('');
}

async function setActiveEnv(id) {
  state.envState.activeId = id;
  await api('/api/environments', 'PUT', state.envState);
}

function renderEnvModal() {
  const body = $('#env-modal-body');
  body.innerHTML = '';
  state.envState.environments.forEach((env) => {
    const div = document.createElement('div');
    div.className = 'env-card';
    div.innerHTML = `
      <div class="env-head">
        <label>
          <input type="radio" name="active-env" ${env.id === state.envState.activeId ? 'checked' : ''}>
          <input class="env-name" value="${esc(env.name)}">
        </label>
        <button class="icon-btn env-del" title="Delete environment">&#10005;</button>
      </div>
      <div class="kv-editor env-vars"></div>`;
    makeKvEditor(div.querySelector('.env-vars'), () => env.variables);
    div.querySelector('.env-del').addEventListener('click', () => {
      state.envState.environments = state.envState.environments.filter((e) => e.id !== env.id);
      if (state.envState.activeId === env.id) {
        state.envState.activeId = state.envState.environments[0]?.id || null;
      }
      renderEnvModal();
    });
    body.appendChild(div);
  });
  const envs = state.envState.environments;
  body.querySelectorAll('input[type=radio]').forEach((r, i) => {
    r.addEventListener('change', () => {
      state.envState.activeId = envs[i].id;
    });
  });
  body.querySelectorAll('.env-name').forEach((inp, i) => {
    inp.addEventListener('input', () => {
      envs[i].name = inp.value;
    });
  });
}

function pretty(text) {
  if (!text) return '';
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}

function renderResponse(r) {
  $('#resp-error').textContent = r.error ? 'Error: ' + r.error : '';
  const statusEl = $('#resp-status');
  statusEl.textContent = r.status != null ? r.status + ' ' + (r.statusText || '') : '';
  statusEl.className = r.status >= 400 ? 'err' : 'ok';
  $('#resp-time').textContent = r.durationMs != null ? r.durationMs + ' ms' : '';
  $('#resp-size').textContent = r.sizeBytes != null ? r.sizeBytes + ' B' : '';
  $('#resp-body-pre').textContent = pretty(r.body);
  $('#resp-headers-pre').textContent = (r.headers || [])
    .map((h) => h.key + ': ' + h.value)
    .join('\n');
  $('#resp-console-pre').textContent = (r.logs || []).join('\n');
  const tests = r.testResults || [];
  $('#resp-tests-list').innerHTML =
    tests
      .map(
        (t) =>
          `<div class="test-row ${t.pass ? 'pass' : 'fail'}">${t.pass ? '&#10003;' : '&#10007;'} ${esc(t.name)}${t.error ? ' — ' + esc(t.error) : ''}</div>`
      )
      .join('') || '<div class="muted">No tests</div>';
}

async function sendRequest() {
  syncFromUi();
  const btn = $('#send-btn');
  btn.disabled = true;
  btn.textContent = 'Sending…';
  try {
    const result = await api('/api/execute', 'POST', { request: cleanRequest(state.current) });
    renderResponse(result);
    state.history = await api('/api/history');
    renderHistory();
  } catch (err) {
    renderResponse({ error: 'Failed to reach local server: ' + err.message });
  } finally {
    btn.disabled = false;
    btn.textContent = 'Send';
  }
}

async function saveRequest() {
  syncFromUi();
  if (!state.current.name) state.current.name = prompt('Request name') || 'Untitled';
  let coll = state.collections.find((c) => c.id === state.currentCollectionId);
  if (!coll) {
    coll = await api('/api/collections', 'POST', { name: state.current.name + ' collection' });
    state.collections.push(coll);
  }
  if (!state.current.id) state.current.id = crypto.randomUUID();
  if (!coll.requests) coll.requests = [];
  const idx = coll.requests.findIndex((r) => r.id === state.current.id);
  const saved = cleanRequest(state.current);
  if (idx >= 0) coll.requests[idx] = saved;
  else coll.requests.push(saved);
  await api('/api/collections/' + coll.id, 'PUT', coll);
  state.collections = await api('/api/collections');
  renderCollections();
}

const kvParams = makeKvEditor($('#params-editor'), () => state.current.params);
const kvHeaders = makeKvEditor($('#headers-editor'), () => state.current.headers);
const kvForm = makeKvEditor($('#form-editor'), () => state.current.body.form);

$('#send-btn').addEventListener('click', sendRequest);
$('#save-btn').addEventListener('click', saveRequest);
$('#new-collection-btn').addEventListener('click', async () => {
  await api('/api/collections', 'POST', { name: 'New Collection' });
  state.collections = await api('/api/collections');
  renderCollections();
});
$('#clear-history-btn').addEventListener('click', async () => {
  await api('/api/history', 'DELETE');
  state.history = [];
  renderHistory();
});
$('#env-select').addEventListener('change', (e) => setActiveEnv(e.target.value));
$('#env-manage-btn').addEventListener('click', () => {
  renderEnvModal();
  $('#modal-overlay').classList.remove('hidden');
});
$('#env-add-btn').addEventListener('click', () => {
  state.envState.environments.push({ id: crypto.randomUUID(), name: 'New Environment', variables: [] });
  renderEnvModal();
});
$('#env-done-btn').addEventListener('click', async () => {
  await api('/api/environments', 'PUT', state.envState);
  renderEnvSelect();
  $('#modal-overlay').classList.add('hidden');
});
$('#modal-overlay').addEventListener('click', (e) => {
  if (e.target === e.currentTarget) $('#modal-overlay').classList.add('hidden');
});
$('#body-mode-select').addEventListener('change', (e) => {
  const isForm = e.target.value === 'form-data';
  $('#raw-body').classList.toggle('hidden', isForm);
  $('#form-editor').classList.toggle('hidden', !isForm);
  $('#body-content-type').classList.toggle('hidden', isForm);
});
document.querySelectorAll('.side-tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.side-tab').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    $('#side-collections').classList.toggle('hidden', btn.dataset.side !== 'collections');
    $('#side-history').classList.toggle('hidden', btn.dataset.side !== 'history');
  });
});

wireTabs('#request-tabs', '#request-tab-panes');
wireTabs('#response-tabs', '#response');
loadAll();