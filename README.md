# Local Postman

A local, Postman-like HTTP client that runs entirely on your machine — no account, no cloud, no telemetry. Requests, collections, environments, and history are stored as plain JSON files in a `data/` directory.

## Features

- **Request composer** — method, URL, query params, headers, raw/form-data body
- **Collections & folders** — organize saved requests in a tree, rename/delete anything
- **History** — last 100 requests, cleared from the sidebar
- **Environments & globals** — variable sets with `{{variable}}` templating in URLs, params, headers, and bodies
- **Pre-request scripts** — `pm.*` API with local, environment, and global variables
- **Tests** — `pm.test` / `pm.expect` assertions with pass/fail results
- **Pretty/raw JSON view** of response bodies, status-colored send button
- **Keyboard shortcuts** — `Ctrl/Cmd+Enter` send, `Ctrl/Cmd+S` save, `Esc` close modal / focus URL

## Getting started

Requires Node.js 18.17 or later.

```bash
npm install
npm start
```

Open http://localhost:3000.

Set `PORT` to change the port and `DATA_DIR` to change where state is stored (defaults to `./data`).

## Project structure

```
server.js            Express server + JSON-file API
lib/
  executor.js        Request execution: templating, fetch, timeout, env merge
  sandbox.js         vm sandbox exposing the pm.* API for scripts/tests
  store.js           Atomic JSON file persistence (tmp + rename)
  templating.js      {{variable}} resolution and URL param building
public/              Vanilla HTML/CSS/JS frontend (no build step, no deps)
test/                node:test suite (server, executor, sandbox, templating,
                     store, and a jsdom DOM simulation of the frontend)
data/                collections.json, history.json, environments.json
```

## Scripting API

Available in pre-request scripts and test scripts:

- `pm.environment.get/set/unset(key)` — active environment variables
- `pm.globals.get/set/unset(key)` — global variables
- `pm.variables.get/set(key)` — local variables (pre-request only, override env/globals)
- `pm.request` — the outgoing request
- `pm.response.status/statusText/headers`, `pm.response.text()/json()` — response access (tests)
- `pm.test(name, fn)` and `pm.expect(...).to.equal/contain/have.property/be.true/be.false`

Example test:

```js
pm.test('status is 200', () => pm.expect(pm.response.status).to.equal(200));
pm.test('has token', () => pm.expect(pm.response.json()).to.have.property('token'));
```

## Tests

```bash
npm test
```

Runs the full `node --test` suite, including a jsdom-based simulation of the frontend.
