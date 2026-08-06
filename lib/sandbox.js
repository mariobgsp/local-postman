const vm = require('vm');

const TIMEOUT_MS = 5000;

function buildPmResponse(raw) {
  return {
    get status() {
      return raw.status;
    },
    get statusText() {
      return raw.statusText;
    },
    get headers() {
      return raw.headers;
    },
    text: () => raw.text,
    json: () => JSON.parse(raw.text),
  };
}

function createExpect(actual) {
  const fail = (msg) => {
    throw new Error(msg);
  };
  return {
    to: {
      equal: (expected) => {
        if (actual !== expected)
          fail(`expected ${JSON.stringify(actual)} to equal ${JSON.stringify(expected)}`);
      },
      contain: (expected) => {
        if (typeof actual === 'string' && !actual.includes(String(expected)))
          fail(`expected string "${actual}" to contain "${expected}"`);
        else if (Array.isArray(actual) && !actual.includes(expected))
          fail(`expected array to contain ${JSON.stringify(expected)}`);
      },
      have: {
        property: (key) => {
          if (actual == null || !(key in actual)) fail(`expected object to have property "${key}"`);
        },
      },
      be: {
        true: () => {
          if (actual !== true) fail('expected true');
        },
        false: () => {
          if (actual !== false) fail('expected false');
        },
      },
    },
  };
}

function createPmApi({ environment = {}, globals = {}, variables = {}, request = {}, response = null }) {
  const testResults = [];
  const api = {
    environment: {
      get: (k) => (k in environment ? environment[k] : undefined),
      set: (k, v) => {
        environment[k] = String(v);
      },
      unset: (k) => {
        delete environment[k];
      },
    },
    globals: {
      get: (k) => (k in globals ? globals[k] : undefined),
      set: (k, v) => {
        globals[k] = String(v);
      },
      unset: (k) => {
        delete globals[k];
      },
    },
    variables: {
      get: (k) => {
        if (k in variables) return variables[k];
        if (k in environment) return environment[k];
        if (k in globals) return globals[k];
        return undefined;
      },
      set: (k, v) => {
        variables[k] = String(v);
      },
    },
    test: (name, fn) => {
      try {
        fn();
        testResults.push({ name, pass: true, error: null });
      } catch (err) {
        testResults.push({ name, pass: false, error: err.message });
      }
    },
    expect: createExpect,
    request,
    response: response ? buildPmResponse(response) : undefined,
  };
  return { api, testResults };
}

function runScript(script, api) {
  const logs = [];
  const context = vm.createContext({
    pm: api,
    console: { log: (...args) => logs.push(args.map(String).join(' ')) },
  });
  try {
    vm.runInContext(script, context, { timeout: TIMEOUT_MS });
    return { logs, error: null, timedOut: false };
  } catch (err) {
    const timedOut =
      err && (err.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT' || /timed out/i.test(err.message || ''));
    return { logs, error: err.message, timedOut };
  }
}

module.exports = { createPmApi, runScript, TIMEOUT_MS };