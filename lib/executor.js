const { performance } = require('perf_hooks');
const { resolveTemplate, buildUrlWithParams } = require('./templating');
const { createPmApi, runScript } = require('./sandbox');

const REQUEST_TIMEOUT_MS = 30000;

function enabledPairs(items) {
  return (items || []).filter(
    (i) => i && i.enabled !== false && String(i.key || '').trim() !== ''
  );
}

function buildBody(request, vars) {
  if (!request.body || !request.body.mode) return null;
  if (request.body.mode === 'raw') {
    const raw = String(request.body.raw || '');
    if (!raw.trim()) return null;
    return {
      content: resolveTemplate(raw, vars),
      contentType: request.body.contentType || 'application/json',
    };
  }
  if (request.body.mode === 'form-data') {
    const pairs = enabledPairs(request.body.form);
    if (!pairs.length) return null;
    const params = new URLSearchParams();
    for (const p of pairs) {
      const key = resolveTemplate(p.key, vars);
      const value = resolveTemplate(String(p.value || ''), vars);
      params.append(key, value);
    }
    return { content: params.toString(), contentType: 'application/x-www-form-urlencoded' };
  }
  return null;
}

function envMap(environment, globals, variables) {
  return { ...globals, ...environment, ...variables };
}

function failureResult(partial) {
  return {
    status: null,
    statusText: null,
    headers: [],
    body: '',
    durationMs: 0,
    sizeBytes: 0,
    testResults: [],
    logs: [],
    error: null,
    timedOut: false,
    environment: {},
    globals: {},
    ...partial,
  };
}

async function executeRequest(requestSpec, { environment = {}, globals = {} } = {}) {
  const request = JSON.parse(JSON.stringify(requestSpec));
  const variables = {};
  const logs = [];
  const testResults = [];

  const preApi = createPmApi({ environment, globals, variables, request });
  const pre = runScript(request.preScript || '', preApi.api);
  logs.push(...pre.logs);
  if (pre.error) {
    return failureResult({
      logs,
      testResults,
      environment,
      globals,
      error: `Pre-request script error: ${pre.error}`,
    });
  }

  const vars = envMap(environment, globals, variables);

  let url;
  try {
    url = buildUrlWithParams(
      resolveTemplate(request.url, vars),
      request.params,
      vars
    );
  } catch {
    return failureResult({
      logs,
      testResults,
      environment,
      globals,
      error: `Invalid URL: ${request.url}`,
    });
  }

  const body = buildBody(request, vars);
  const headers = {};
  for (const h of enabledPairs(request.headers)) {
    headers[h.key] = resolveTemplate(String(h.value), vars);
  }
  if (body) headers['Content-Type'] = body.contentType;

  const timeoutMs = request.timeoutMs || REQUEST_TIMEOUT_MS;
  const canHaveBody = !['GET', 'HEAD'].includes(request.method.toUpperCase());
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const start = performance.now();
  let status = null;
  let statusText = null;
  let resHeaders = [];
  let text = '';
  let timedOut = false;
  let error = null;
  try {
    const res = await fetch(url, {
      method: request.method,
      headers,
      body: canHaveBody && body ? body.content : undefined,
      signal: controller.signal,
      redirect: 'follow',
    });
    text = await res.text();
    status = res.status;
    statusText = res.statusText;
    resHeaders = [...res.headers.entries()].map(([k, v]) => ({ key: k, value: v }));
  } catch (err) {
    timedOut = err.name === 'AbortError';
    error = timedOut
      ? `Request timed out after ${timeoutMs}ms`
      : `Request failed: ${err.cause ? err.cause.message : err.message}`;
  } finally {
    clearTimeout(timer);
  }
  const durationMs = Math.round(performance.now() - start);

  if (status !== null) {
    const response = { status, statusText, headers: resHeaders, text };
    const postApi = createPmApi({ environment, globals, variables, request, response });
    const post = runScript(request.tests || '', postApi.api);
    logs.push(...post.logs);
    testResults.push(...postApi.testResults);
    if (post.error) logs.push(`Tests script error: ${post.error}`);
  }

  return {
    status,
    statusText,
    headers: resHeaders,
    body: text,
    durationMs,
    sizeBytes: Buffer.byteLength(text, 'utf8'),
    testResults,
    logs,
    error,
    timedOut,
    environment,
    globals,
  };
}

module.exports = { executeRequest, REQUEST_TIMEOUT_MS };