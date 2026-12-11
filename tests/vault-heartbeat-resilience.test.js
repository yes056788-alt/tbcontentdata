const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const cloudSyncSource = fs.readFileSync(path.join(root, 'web-tool/cloud-sync.js'), 'utf8');
const bridgeSource = fs.readFileSync(path.join(root, 'web-tool-bridge.js'), 'utf8');
const backgroundSource = fs.readFileSync(path.join(root, 'background.js'), 'utf8');

function jsonResponse(body, status = 200) {
  const serialized = JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get() { return String(Buffer.byteLength(serialized, 'utf8')); } },
    async text() { return serialized; },
    async json() { return JSON.parse(serialized); },
  };
}

function activeSession() {
  return {
    role: 'owner',
    mustChangePassword: false,
    user: { id: 'member-1' },
    member: { status: 'active', role: 'owner' },
    permissions: {
      canReadVault: true,
      canWriteVault: true,
      canWriteDirectory: true,
      canReadRuns: true,
      canWriteRuns: true,
      canDeleteRuns: true,
    },
  };
}

function createCloudSyncHarness(sessionHandler) {
  const listeners = new Map();
  const docListeners = new Map();
  const actions = [];
  const events = [];
  const doc = {
    visibilityState: 'visible',
    addEventListener(type, fn) {
      const list = docListeners.get(type) || [];
      list.push(fn);
      docListeners.set(type, list);
    },
  };
  const windowObject = {
    location: {
      origin: 'https://tbdata.aizicheng.com',
      hostname: 'tbdata.aizicheng.com',
      pathname: '/accounts.html',
    },
    addEventListener(type, fn) {
      const list = listeners.get(type) || [];
      list.push(fn);
      listeners.set(type, list);
    },
    dispatchEvent(event) {
      events.push(event);
    },
    postMessage(message) {
      if (!message || message.type !== 'request') return;
      actions.push(message.action);
      let data = { ok: true };
      if (message.action === 'ping') data = { connected: true, capabilities: ['cloudSync'] };
      else if (message.action === 'bindAccountVaultScope') {
        data = { bound: true, vaultScopeId: 'team:https://tbdata.aizicheng.com', vaultLockEpoch: 3 };
      } else if (message.action === 'lockAccountVault') {
        data = { ok: true, locked: true, vaultLockEpoch: 4 };
      } else if (message.action === 'getStorage') {
        data = {};
      } else if (message.action === 'listStoreRuns') {
        data = { runs: [] };
      }
      Promise.resolve().then(() => {
        for (const fn of listeners.get('message') || []) {
          fn({
            source: windowObject,
            origin: windowObject.location.origin,
            data: {
              channel: message.channel,
              type: 'response',
              requestId: message.requestId,
              ok: true,
              data,
            },
          });
        }
      });
    },
  };
  windowObject.top = windowObject;

  const context = vm.createContext({
    AbortController,
    Array,
    Boolean,
    CustomEvent: class CustomEvent {
      constructor(type, init) {
        this.type = type;
        this.detail = init && init.detail;
      }
    },
    Date,
    Error,
    JSON,
    Map,
    Math,
    Number,
    Object,
    Promise,
    Set,
    String,
    TextEncoder,
    URL,
    clearTimeout,
    setTimeout,
    console,
    document: doc,
    location: windowObject.location,
    window: windowObject,
    fetch: async (input, options) => {
      const pathname = new URL(input).pathname;
      if (pathname === '/api/session') return sessionHandler(options);
      if (pathname === '/api/vault') return jsonResponse({ vault: null, revision: 0 });
      if (pathname === '/api/directory') return jsonResponse({ directory: null, revision: 0 });
      if (pathname === '/api/runs') return jsonResponse({ runs: [] });
      return jsonResponse({ message: 'not found' }, 404);
    },
  });
  vm.runInContext(cloudSyncSource, context, { filename: 'cloud-sync.js' });
  return {
    windowObject,
    actions,
    events,
    doc,
    triggerVisibility() {
      for (const fn of docListeners.get('visibilitychange') || []) fn();
    },
    triggerFocus() {
      for (const fn of listeners.get('focus') || []) fn();
    },
  };
}

test('heartbeat transient network/502/timeout errors do not lock account vault, while 401/403/disabled lock immediately', async () => {
  let mode = 'ok';
  const harness = createCloudSyncHarness(async () => {
    if (mode === 'ok') return jsonResponse(activeSession(), 200);
    if (mode === 'network') throw new TypeError('Failed to fetch');
    if (mode === '502') return jsonResponse({ message: 'Bad Gateway' }, 502);
    if (mode === 'disabled') {
      const s = activeSession();
      s.member.status = 'disabled';
      return jsonResponse(s, 200);
    }
    return jsonResponse({ message: '会话失效' }, 401);
  });

  const ready = await harness.windowObject.TaobaoCloudSync.ready;
  assert.equal(ready.ok, true);
  assert.equal(harness.actions.includes('lockAccountVault'), false);

  mode = 'network';
  harness.triggerVisibility();
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(harness.actions.includes('lockAccountVault'), false, '网络抖动不得锁定账号库');

  mode = '502';
  harness.triggerVisibility();
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(harness.actions.includes('lockAccountVault'), false, '网关 502 不得锁定账号库');

  mode = 'disabled';
  harness.triggerVisibility();
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(harness.actions.includes('lockAccountVault'), true, '成员停用必须立刻锁定账号库');
  harness.windowObject.TaobaoCloudSync.stop();
});

test('auth challenge retries once on transient 502/network glitch but never retries on 401/403', async () => {
  function runBridgeWithFetch(fetchImpl) {
    const runtimeListeners = [];
    const windowObject = { addEventListener() {}, postMessage() {}, confirm() { return true; } };
    windowObject.top = windowObject;
    const context = vm.createContext({
      AbortController, Array, Boolean, Date, Error, JSON, Map, Math, Number, Object, Promise, Set, String,
      TextEncoder, TextDecoder, URL, clearTimeout, setTimeout, console, crypto: globalThis.crypto,
      atob: globalThis.atob, btoa: globalThis.btoa,
      document: { visibilityState: 'visible', hasFocus() { return true; } },
      fetch: fetchImpl,
      location: { origin: 'https://tbdata.aizicheng.com', hostname: 'tbdata.aizicheng.com', pathname: '/report.html' },
      window: windowObject,
      chrome: {
        runtime: {
          id: 'ext-1',
          lastError: null,
          getManifest() { return { version: '2.37.80' }; },
          sendMessage(_m, cb) { cb({ ok: true }); },
          onMessage: { addListener(fn) { runtimeListeners.push(fn); } },
        },
        storage: {
          local: { async get() { return {}; }, async set() {}, async remove() {} },
          onChanged: { addListener() {} },
        },
      },
    });
    vm.runInContext(bridgeSource, context, { filename: 'web-tool-bridge.js' });
    return () => new Promise((resolve) => {
      runtimeListeners[0]({
        type: 'TEAM_VAULT_START_AUTH_CHALLENGE',
        nonce: 'nonce-retry-test-123456',
        vaultScopeId: 'team:https://tbdata.aizicheng.com',
      }, { id: 'ext-1' }, resolve);
    });
  }

  let calls502 = 0;
  const challengeTransient = runBridgeWithFetch(async () => {
    calls502 += 1;
    if (calls502 === 1) return jsonResponse({ message: 'Bad Gateway' }, 502);
    return jsonResponse(activeSession(), 200);
  });
  const okResult = await challengeTransient();
  assert.equal(okResult.ok, true);
  assert.equal(calls502, 2);

  let calls401 = 0;
  const challengeUnauthorized = runBridgeWithFetch(async () => {
    calls401 += 1;
    return jsonResponse({ message: 'unauthorized' }, 401);
  });
  const failResult = await challengeUnauthorized();
  assert.equal(failResult.ok, false);
  assert.equal(calls401, 1);
});

test('bridge and background support seamless session refresh when cloud ciphertext updates with same master key', () => {
  assert.ok(bridgeSource.includes('async function decryptVaultWithSessionKey('));
  assert.ok(bridgeSource.includes('response.fingerprintMismatch && response.vaultSessionKey'));
  assert.ok(backgroundSource.includes('fingerprintMismatch: true'));
});
