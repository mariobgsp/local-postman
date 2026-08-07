# Polish & Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the identified bugs in Local Postman and restyle the UI into a refined pro dev tool, adding small essentials.

**Architecture:** Server-side fixes in `lib/executor.js` and `server.js` (each with node:test coverage); frontend gets a full rewrite of `public/styles.css`, targeted changes in `public/index.html` and `public/app.js`, with `test/frontend.sim.js` extended via jsdom.

**Tech Stack:** Node 18+, Express, vanilla JS, jsdom (tests). No new dependencies.

## Global Constraints

- Vanilla HTML/CSS/JS only. No new npm dependencies.
- Keep all existing `npm test` tests passing (34 today); extend `test/frontend.sim.js` for new behaviors.
- Palette: bg `#0d1015`, panel `#131720`, raised `#1a1f29`, border `#242b38`, text `#e6e9ef`, muted `#8b93a7`, faint `#5c6577`, accent `#4f8cff`, send-orange `#ff6c37`.
- UI font stack: `-apple-system, "Segoe UI", Roboto, Inter, sans-serif`. Mono stack: `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`.
- All DOM-injected content must stay escaped via the existing `esc()` helper.

---

### Task 1: Executor — local variables in templating, GET/HEAD body guard

**Files:**
- Modify: `lib/executor.js:37-39,59-105`
- Test: `test/executor.test.js` (append)

**Interfaces:**
- Consumes: `executeRequest(requestSpec, { environment, globals })` (unchanged signature)
- Produces: `executeRequest` returns result where pre-script `pm.variables.set('x', v)` makes `{{x}}` resolve in URL/headers/body; GET/HEAD with a raw body sends no body and succeeds

- [ ] **Step 1: Write the failing tests**

Append to `test/executor.test.js`:

```js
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test test/executor.test.js`
Expected: both new tests FAIL (first: URL is `/{{page}}` unresolved; second: TypeError from fetch).

- [ ] **Step 3: Implement the fixes**

In `lib/executor.js`:

```js
function envMap(environment, globals, variables) {
  return { ...globals, ...environment, ...variables };
}
```

Change the `vars` line (currently `const vars = envMap(environment, globals);`) to:

```js
const vars = envMap(environment, globals, variables);
```

Change the `fetch` call so the body is only attached for methods that allow it (the `body` variable in the call becomes `body && canHaveBody ? body.content : undefined`). Add above the fetch call:

```js
const canHaveBody = !['GET', 'HEAD'].includes(request.method.toUpperCase());
```

and in the fetch options use `body: canHaveBody && body ? body.content : undefined`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test test/executor.test.js`
Expected: ALL PASS (including the two new tests).

- [ ] **Step 5: Commit**

```bash
git add lib/executor.js test/executor.test.js
git commit -m "fix(executor): template pre-script local variables; skip body on GET/HEAD"
```

---

### Task 2: Server — DELETE collection returns 404 when missing

**Files:**
- Modify: `server.js:42-49`
- Test: `test/server.test.js` (append)

**Interfaces:**
- Consumes: none
- Produces: `DELETE /api/collections/:id` returns `404 { error: 'Collection not found' }` for unknown ids, `204` otherwise

- [ ] **Step 1: Write the failing test**

Append to `test/server.test.js`:

```js
test('DELETE unknown collection returns 404', async () => {
  const dir = tempDir();
  const { server, base } = await startApp(dir);
  const res = await api(base, 'DELETE', '/api/collections/nope');
  server.close();
  assert.strictEqual(res.status, 404);
  assert.strictEqual(res.data.error, 'Collection not found');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test test/server.test.js`
Expected: new test FAILS with status 204.

- [ ] **Step 3: Implement the fix**

Replace the DELETE handler in `server.js` with:

```js
app.delete('/api/collections/:id', (req, res) => {
  const collections = load(collectionsFile, []);
  const next = collections.filter((c) => c.id !== req.params.id);
  if (next.length === collections.length) {
    return res.status(404).json({ error: 'Collection not found' });
  }
  save(collectionsFile, next);
  res.status(204).end();
});
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test test/server.test.js`
Expected: ALL PASS.

- [ ] **Step 5: Commit**

```bash
git add server.js test/server.test.js
git commit -m "fix(server): 404 on DELETE of unknown collection"
```

---

### Task 3: HTML — structure for the redesign

**Files:**
- Modify: `public/index.html` (whole file)

**Interfaces:**
- Consumes: existing IDs (`#topbar`, `#sidebar`, `#composer`, `#response`, tab panes, modal). `test/frontend.sim.js` relies on these IDs and classes: `.kv-row`, `.kv-key`, `.kv-value`, `.req-node`, `.tab[data-tab=...]`, `.pane`, `.pane.active`, `#params-editor`, `#headers-editor`, `#form-editor`, `#body-mode-select`, `#body-content-type`, `#raw-body`, `#send-btn`, `#save-btn`, `#url-input`, `#name-input`, `#collection-tree`, `#history-list`, `#env-select`, `#modal-overlay`, `#env-modal-body`, `#resp-body-pre`, `#resp-status`.
- Produces: added elements consumed by Task 4/5 — `#resp-pretty-btn` (Pretty/Raw toggle), `#url-hint` (keyboard hint in send button), tree node action buttons (`.req-del`, `.req-rename`, `.folder-del`, `.folder-rename` are created in JS, not HTML), topbar brand mark span.

- [ ] **Step 1: Update the markup**

Rewrite `public/index.html` to:
- Add `<meta name="color-scheme" content="dark">`.
- Topbar: `<div class="brand"><span class="brand-mark" aria-hidden="true">&#9889;</span><span>Local Postman</span></div>` (keep `.spacer`, `#env-select`, `#env-manage-btn`).
- Send button text: `<button id="send-btn">Send <span id="url-hint" class="kbd-hint">Ctrl&#8984; Enter</span></button>` — use plain text `Ctrl+Enter` to keep it simple: `Send <kbd>Ctrl</kbd><kbd>Enter</kbd>`; give the hint a class `kbd-hint`.
- Response meta row: wrap status in `<span id="resp-status" class="status-pill"></span>`; keep `#resp-time`, `#resp-size`, `#resp-error` as chips (`<span class="chip" id="...">`).
- Add a toolbar row above the response body pane: `<div class="resp-toolbar"><button id="resp-pretty-btn" class="tool-btn" disabled>Pretty</button></div>` placed inside `#pane-resp-body` before the `pre`.
- Add empty-state containers inside `#side-collections` and `#side-history` (plain `<div class="empty-state" id="coll-empty">No collections yet</div>` and `<div class="empty-state hidden" id="hist-empty">No history yet</div>`).
- Keep every existing ID and class the sim tests depend on (listed in Interfaces above).

- [ ] **Step 2: Verify structure preserved**

Run: `node --test test/frontend.sim.js`
Expected: ALL PASS (ids/classes unchanged so far).

- [ ] **Step 3: Commit**

```bash
git add public/index.html
git commit -m "feat(html): add brand mark, kbd hint, response toolbar, empty states"
```

---

### Task 4: CSS — full redesign

**Files:**
- Modify: `public/styles.css` (complete rewrite)

**Interfaces:**
- Consumes: new markup from Task 3; classes from Task 5 JS: `status-pill.ok`, `.status-pill.err`, `.status-pill.none`, `.send-ok`, `.send-err`, `.req-node.active`, `.coll-head:hover` reveal actions, `.kbd-hint`, `.tool-btn.active`, `.empty-state`, `.method-*` colors, `.env-chip` dot, `.kv-checkbox`.
- Produces: styled UI satisfying the palette/typography constraints.

- [ ] **Step 1: Rewrite the stylesheet**

Replace `public/styles.css` entirely with the new design system:

```css
:root {
  --bg: #0d1015;
  --panel: #131720;
  --raised: #1a1f29;
  --border: #242b38;
  --border-strong: #303950;
  --text: #e6e9ef;
  --muted: #8b93a7;
  --faint: #5c6577;
  --accent: #4f8cff;
  --accent-weak: rgba(79, 140, 255, 0.14);
  --orange: #ff6c37;
  --green: #3fb950;
  --red: #f85149;
  --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  --sans: -apple-system, "Segoe UI", Roboto, Inter, sans-serif;
}
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { height: 100%; }
body {
  font: 13px/1.5 var(--sans);
  background: var(--bg);
  color: var(--text);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
/* scrollbars */
::-webkit-scrollbar { width: 10px; height: 10px; }
::-webkit-scrollbar-thumb { background: #2a3140; border-radius: 5px; border: 2px solid var(--bg); }
::-webkit-scrollbar-thumb:hover { background: #3a4356; }
::-webkit-scrollbar-track { background: transparent; }
```

Then restyle every component per the design brief: topbar (h 48px, hairline border, brand mark in accent-weak rounded square), env select as compact chip, sidebar 280px with tab row, tree nodes with hover-reveal `.icon-btn` (opacity 0 → 1 on hover), `.req-node.active` with accent-weak background + left accent bar, method badges with the refined hue pairs (e.g. `.method-GET { background: rgba(79,140,255,.15); color: #7ab8ff; }` — same hue map as before, softened), composer with raised panel feel, method select colored border per method (class `method-select-*` set in JS), URL input mono font, send button orange with hover darken, kbd hint styling (`.kbd-hint { font: 10px var(--mono); opacity: .7; border: 1px solid rgba(255,255,255,.2); border-radius: 4px; padding: 1px 4px; margin-left: 6px; }`), `.send-ok { background: var(--green) }`, `.send-err { background: var(--red) }`, tabs (uppercase 11px, letter-spacing .04em, hairline underline, accent active), panes, KV rows with custom checkbox:

```css
.kv-enabled { appearance: none; width: 14px; height: 14px; border: 1px solid var(--border-strong); border-radius: 4px; background: var(--raised); cursor: pointer; margin-top: 7px; flex-shrink: 0; }
.kv-enabled:checked { background: var(--accent); border-color: var(--accent); position: relative; }
.kv-enabled:checked::after { content: ''; position: absolute; left: 4px; top: 1px; width: 4px; height: 8px; border: solid #fff; border-width: 0 2px 2px 0; transform: rotate(45deg); }
```

Response area: status pill (`.status-pill.ok` green, `.status-pill.err` red, `.status-pill.none` faint), chips, tabs, and crucially the pane-fill fix:

```css
#response .pane { flex: 1; min-height: 0; display: none; }
#response .pane.active { display: flex; flex-direction: column; min-height: 0; }
#response .pane pre { flex: 1; min-height: 0; overflow: auto; ... }
```

Response pre: inset dark block `#0b0e13`, border, radius 8px, mono font, `white-space: pre-wrap; word-break: break-word`. Test rows with pass/fail icons. Modal: raised panel, radius 12px, shadow `0 24px 64px rgba(0,0,0,.5)`. Empty states: centered muted copy with padding. Focus rings: `:focus-visible { outline: 2px solid var(--accent); outline-offset: -1px; }` on inputs/buttons. Keep `.hidden { display: none !important; }`.

- [ ] **Step 2: Verify nothing structurally broke**

Run: `node --test test/frontend.sim.js`
Expected: ALL PASS.

- [ ] **Step 3: Commit**

```bash
git add public/styles.css
git commit -m "feat(styles): full redesign — refined pro dev-tool dark theme"
```

---

### Task 5: JS — bug fixes and new essentials

**Files:**
- Modify: `public/app.js` (whole file, targeted edits)
- Test: `test/frontend.sim.js` (append)

**Interfaces:**
- Consumes: `esc()`, `api()`, existing render functions, `state`, `emptyRequest()`, markup from Task 3.
- Produces: keyboard shortcuts, tree delete/rename, send-button response color, pretty/raw toggle, empty states, active-request highlight, response pane fixes (CSS handles layout; JS handles the rest). All new functions used in tests: `simSendShortcut` behavior is tested via dispatched `keydown` events.

- [ ] **Step 1: Write the failing sim tests**

Append to `test/frontend.sim.js` (inside the async IIFE, after existing checks):

```js
// Phase 4: keyboard shortcut, pretty toggle, tree actions, send color
const { window: w4, calls: c4 } = boot({ collections: [{ id: 'c1', name: 'C', folders: [], requests: [savedReq] }] });
await sleep(100);

typeInto(w4.document.querySelector('#url-input'), 'http://localhost:3000/api/execute');
w4.document.querySelector('#url-input').focus();
w4.document.dispatchEvent(new w4.KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
await sleep(100);
check('Ctrl+Enter sends the request', c4.some((c) => c.urlPath === '/api/execute'));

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
```

Note: the boot mock returns `{ body: '{}' }` for `/api/execute` — that is NOT valid JSON (no quotes around keys), so pretty toggle test needs the mock to return valid JSON: change the `/api/execute` respond body in `mockFetchRuntime` from `body: '{}'` to `body: '{"x":1}'`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test test/frontend.sim.js`
Expected: new Phase 4 checks FAIL (Ctrl+Enter does nothing, no pretty button, no `.req-del`, no active class).

- [ ] **Step 3: Implement app.js changes**

1. **Pretty/raw toggle** — add module state `let prettyBody = true;` and a helper:
```js
function formatBody(text) {
  if (!text) return '';
  if (prettyBody) {
    try { return JSON.stringify(JSON.parse(text), null, 2); } catch { return text; }
  }
  return text;
}
```
Replace `pretty(...)` usage in `renderResponse` with `formatBody`. In `renderResponse`, enable `#resp-pretty-btn` when `r.body` is non-empty and parseable as JSON (try/catch); else keep it disabled. Wire click:
```js
$('#resp-pretty-btn').addEventListener('click', () => {
  prettyBody = !prettyBody;
  $('#resp-pretty-btn').classList.toggle('active', prettyBody);
  $('#resp-pretty-btn').textContent = prettyBody ? 'Pretty' : 'Raw';
  const last = state.lastResponse;
  if (last) $('#resp-body-pre').textContent = formatBody(last.body);
});
```
Store `state.lastResponse = r` in `renderResponse`.

2. **Send button color** — in `renderResponse`:
```js
const btn = $('#send-btn');
btn.classList.remove('send-ok', 'send-err');
if (r.status != null && r.status >= 200 && r.status < 400) btn.classList.add('send-ok');
else if (r.status != null && r.status >= 400) btn.classList.add('send-err');
```
And in `sendRequest`, before sending: `$('#send-btn').classList.remove('send-ok', 'send-err');`

3. **Keyboard shortcuts** —
```js
document.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key === 'Enter') { e.preventDefault(); sendRequest(); }
  else if (mod && (e.key === 's' || e.key === 'S')) { e.preventDefault(); saveRequest(); }
  else if (e.key === 'Escape') {
    if (!$('#modal-overlay').classList.contains('hidden')) $('#modal-overlay').classList.add('hidden');
    else { $('#url-input').focus(); $('#url-input').select(); }
  }
});
```

4. **Tree delete/rename** — in `renderRequestNode`, add to the node markup two hover buttons: `<button class="icon-btn req-del" title="Delete">&#10005;</button>` and `<button class="icon-btn req-rename" title="Rename">&#9998;</button>`. Wire them: del removes from `coll.requests` (or the folder's requests — pass the owning folder list via a new parameter `renderRequestNode(req, coll, folder)` where folder may be null; find index and splice), then PUT the collection and `renderCollections()`. Rename: `const name = prompt('Request name', req.name) || req.name; req.name = name;` then PUT + re-render. Prevent the click from bubbling to the node's select handler (`e.stopPropagation()`).

5. **Folder delete/rename** — in `renderCollections`, extend the folder-head markup with `.folder-del` and `.folder-rename` icon buttons; wire with prompt + splice + PUT + re-render, with `e.stopPropagation()`.

6. **Active request highlight** — in `renderRequestNode` click handler: remove `.active` from all `.req-node` elements, add to this one.

7. **Empty states** — in `renderCollections`: `$('#coll-empty').classList.toggle('hidden', state.collections.length > 0);`. In `renderHistory`: `$('#hist-empty').classList.toggle('hidden', state.history.length > 0);`.

8. **Status pill class** — replace `statusEl.className = ...` with `statusEl.classList.toggle('ok', ...)` / `toggle('err', ...)` / `toggle('none', ...)`.

9. **Method select tinting** — in `syncToUi` and `sendRequest`: set `$('#method-select').className = 'method-select-' + state.current.method;` (CSS: `.method-select-GET { border-color: #4f8cff; }` etc., minimal tints).

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test test/frontend.sim.js`
Expected: ALL PASS (existing + new Phase 4).

- [ ] **Step 5: Full suite + commit**

Run: `npm test`
Expected: ALL PASS.

```bash
git add public/app.js test/frontend.sim.js
git commit -m "feat(frontend): shortcuts, tree actions, pretty toggle, send color, empty states"
```

---

### Task 6: Visual QA pass

**Files:**
- Modify: `public/styles.css`, `public/index.html`, `public/app.js` (small polish tweaks only)

**Interfaces:**
- Consumes: everything from Tasks 3-5.
- Produces: final tweaks.

- [ ] **Step 1: Start the server and eyeball**

Run: `npm start` then open `http://localhost:3000` in a browser. Check: spacing rhythm, tab alignment, KV row alignment, response pane fills remaining height and scrolls, modal centering, focus rings, method badge contrast, empty states visible.

- [ ] **Step 2: Fix any visual glitches found**

Small CSS/JS tweaks only (spacing, alignment, contrast). No new features.

- [ ] **Step 3: Full suite**

Run: `npm test`
Expected: ALL PASS.

- [ ] **Step 4: Commit**

```bash
git add -A public
git commit -m "polish: visual QA tweaks"
```

---

## Self-Review

- **Spec coverage:** Bug 1 (pane clip) → Task 4 CSS + Task 3 markup; Bug 2 (local vars) → Task 1; Bug 3 (GET/HEAD body) → Task 1; Bug 4 (404 delete) → Task 2; Bug 5 (className wipe) → Task 5 step 8; Bug 6 (empty states) → Task 3 markup + Task 5 step 7. Essentials: Ctrl+Enter/Save/Esc → Task 5 step 3; tree delete/rename → Task 5 steps 4-5; send button color → Task 5 step 2; pretty/raw → Task 5 step 1&3; checkboxes/scrollbars → Task 4. All covered.
- **Placeholder scan:** no TBD/TODO; every step has concrete code or commands.
- **Type consistency:** `renderRequestNode(req, coll, folder)` signature is used consistently in Task 5; `formatBody`, `state.lastResponse`, `prettyBody` names consistent; CSS class names used in JS (`.send-ok`, `.status-pill.none`, `.req-del`, `.req-rename`, `.folder-del`, `.folder-rename`, `#resp-pretty-btn`, `#coll-empty`, `#hist-empty`) all defined in the referenced tasks.
