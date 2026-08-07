const express = require('express');
const path = require('path');
const { randomUUID } = require('crypto');
const { readJson, writeJson, dataPath } = require('./lib/store');
const { executeRequest } = require('./lib/executor');

const DEFAULT_DATA_DIR = path.join(__dirname, 'data');

function createServer({ dataDir = process.env.DATA_DIR || DEFAULT_DATA_DIR } = {}) {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  const collectionsFile = dataPath(dataDir, 'collections.json');
  const historyFile = dataPath(dataDir, 'history.json');
  const envFile = dataPath(dataDir, 'environments.json');

  const load = (file, fallback) => readJson(file, fallback);
  const save = (file, data) => writeJson(file, data);

  app.get('/api/collections', (req, res) => res.json(load(collectionsFile, [])));
  app.post('/api/collections', (req, res) => {
    const collections = load(collectionsFile, []);
    const collection = {
      id: randomUUID(),
      name: (req.body && req.body.name) || 'New Collection',
      folders: [],
      requests: [],
      ...(req.body || {}),
    };
    collections.push(collection);
    save(collectionsFile, collections);
    res.status(201).json(collection);
  });
  app.put('/api/collections/:id', (req, res) => {
    const collections = load(collectionsFile, []);
    const idx = collections.findIndex((c) => c.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Collection not found' });
    collections[idx] = { ...collections[idx], ...(req.body || {}), id: req.params.id };
    save(collectionsFile, collections);
    res.json(collections[idx]);
  });
  app.delete('/api/collections/:id', (req, res) => {
    const collections = load(collectionsFile, []);
    const next = collections.filter((c) => c.id !== req.params.id);
    if (next.length === collections.length) {
      return res.status(404).json({ error: 'Collection not found' });
    }
    save(collectionsFile, next);
    res.status(204).end();
  });

  app.get('/api/history', (req, res) => res.json(load(historyFile, [])));
  app.delete('/api/history', (req, res) => {
    save(historyFile, []);
    res.status(204).end();
  });

  app.get('/api/environments', (req, res) =>
    res.json(load(envFile, { activeId: null, globals: [], environments: [] }))
  );
  app.put('/api/environments', (req, res) => {
    const state = { activeId: null, globals: [], environments: [], ...(req.body || {}) };
    save(envFile, state);
    res.json(state);
  });

  app.post('/api/execute', async (req, res) => {
    const envState = load(envFile, { activeId: null, globals: [], environments: [] });
    const active = envState.environments.find((e) => e.id === envState.activeId) || null;
    const environment = Object.fromEntries((active ? active.variables : []).map((v) => [v.key, v.value]));
    const globals = Object.fromEntries((envState.globals || []).map((v) => [v.key, v.value]));

    const result = await executeRequest(req.body.request, { environment, globals });

    if (active) {
      active.variables = Object.entries(result.environment).map(([key, value]) => ({ key, value }));
    }
    envState.globals = Object.entries(result.globals).map(([key, value]) => ({ key, value }));
    save(envFile, envState);

    const history = load(historyFile, []);
    history.unshift({
      id: randomUUID(),
      timestamp: Date.now(),
      request: req.body.request,
      response: { status: result.status, durationMs: result.durationMs },
    });
    save(historyFile, history.slice(0, 100));

    res.json(result);
  });

  app.use(express.static(path.join(__dirname, 'public')));
  return app;
}

if (require.main === module) {
  const port = process.env.PORT || 3000;
  createServer().listen(port, () =>
    console.log(`Local Postman running at http://localhost:${port}`)
  );
}

module.exports = { createServer };