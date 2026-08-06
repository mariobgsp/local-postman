# Local Postman — Design Spec

**Date:** 2026-08-06
**Status:** Approved by user (approach A, all feature sections)

## Purpose

A simple, local, Postman-like HTTP client. Send requests, run pre-request and post-response scripts in a sandbox, manage collections and history, and use environment variables — all stored locally as JSON files, no accounts, no cloud.

## Tech Stack

- Node.js (built-in `fetch`, `vm`, `node:test`)
- Express (only external dependency)
- Plain HTML/CSS/JS frontend (no framework, no build step)
- Storage: JSON files on disk in `./data/` (override with `DATA_DIR` env var)

## Architecture

Single process, zero build step:

```
server.js          Express server: static frontend + API + POST /api/execute
lib/executor.js    Request engine: resolve vars, make HTTP call, time it
lib/sandbox.js     vm-based JS sandbox exposing the pm API (5s timeout)
lib/templating.js  {{variable}} substitution
lib/store.js       JSON file persistence with atomic writes
public/            Plain HTML/CSS/JS frontend
```

### API endpoints

- `GET /` — serve static frontend from `public/`
- `GET /api/collections` — list collections
- `POST /api/collections`, `PUT /api/collections/:id`, `DELETE /api/collections/:id`
- `GET /api/history` — list recent requests (last 100)
- `DELETE /api/history`
- `GET /api/environments`, `PUT /api/environments` — environments + selected one
- `POST /api/execute` — run one request end-to-end

## Data Model

Files in `./data/`:
- `collections.json` — array of collections
- `history.json` — array of last 100 executed requests
- `environments.json` — `{ activeId, environments: [...] }`

### Request shape

```json
{
  "id": "uuid",
  "name": "Get users",
  "method": "GET",
  "url": "{{baseUrl}}/users",
  "headers": [
    { "key": "Authorization", "value": "Bearer {{token}}", "enabled": true }
  ],
  "body": {
    "mode": "raw" | "form-data",
    "raw": "{\"a\":1}",
    "form": [
      { "key": "field", "value": "value", "enabled": true }
    ]
  },
  "preScript": "",
  "tests": ""
}
```

### Environment shape

```json
{ "id": "uuid", "name": "Local", "variables": [ { "key": "baseUrl", "value": "http://localhost:3000" } ] }
```

## Execution Flow (`POST /api/execute`)

1. Load active environment's variables into the sandbox context.
2. Run pre-request script in sandbox (may set variables).
3. Substitute `{{var}}` placeholders in URL, headers, body (form-data values too).
4. Send HTTP request via Node built-in `fetch`. Support `form-data` by encoding as `application/x-www-form-urlencoded` (simple key/value; file upload out of scope). Record status, duration, size.
5. Run tests script in sandbox with `pm.response` available.
6. Return: status, headers, body, duration, script logs, test results.

## Sandbox pm API (v1)

- `pm.environment.get(key)`, `.set(key, value)`, `.unset(key)`
- `pm.globals.get/set/unset` (globals are an extra variable layer; precedence: local vars > environment > globals)
- `pm.variables.get/set` (local, per-execution)
- `pm.test(name, fn)` — records pass/fail results
- `pm.expect(value)` — chai-like subset: `.to.equal(x)`, `.to.be.true`, `.to.be.false`, `.to.contain(x)`, `.to.have.property(k)`
- `pm.response.json()`, `pm.response.text()`, `pm.response.status`, `pm.response.headers`
- `pm.request.method`, `pm.request.url`, `pm.request.headers`, `pm.request.body`
- Hard 5-second timeout per script; script errors and `console.log` output captured, returned to the client, never crash the server.

Sandbox implementation: `node:vm` in a new context per script. Pre-request script gets everything except `pm.response`. Timeout enforced by clearing the VM after 5s.

## Frontend Layout

- **Top bar:** environment dropdown + "Manage variables" button.
- **Left sidebar:** collections tree (collections → folders → requests) and history list.
- **Center:** method dropdown, URL bar, Send button. Tabs: **Params** (key/value → merged into URL), **Headers** (key/value, enabled toggle), **Body** (raw JSON/text or form-data key/value editor).
- **Response panel (bottom):** status, time, size. Tabs: **Body** (pretty-printed JSON, raw fallback), **Headers**, **Test Results**, **Console** (script logs).
- Saving: "Save" button stores the current request into a collection; requests can be edited, duplicated, deleted.

## Error Handling

- Network errors, DNS failures, connection refused, timeouts (default 30s, configurable in request timeout field) → friendly message in response panel.
- Invalid JSON in response → show raw text with "parse failed" notice.
- Script errors → captured in Console tab; sandbox killed at 5s.
- Corrupt data JSON files → recovered with empty default; original file preserved as `.bak`.
- Atomic writes: write temp file then rename.

## Testing

Node built-in `node:test`, run with `npm test`.

- **Unit:** `lib/templating.js` (substitution, missing vars), `lib/store.js` (CRUD, atomic writes, corrupt file recovery), `lib/sandbox.js` (pm API behavior, timeout, error capture).
- **Integration:** spin up a tiny local test HTTP server; run requests through the executor: GET, POST JSON, form-data, variable substitution, test assertions, script error handling.

## Out of Scope (v1)

- File uploads / binary bodies
- Response body validation (schemas)
- Authentication helpers (OAuth etc.)
- Request chaining beyond what scripts can do with `pm.variables`
- WebSocket/GraphQL support
- Import/export of collections (Postman JSON)

## Dependencies

Only `express`. Everything else uses Node built-ins.
