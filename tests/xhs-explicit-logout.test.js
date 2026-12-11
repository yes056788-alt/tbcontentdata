const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const api = require('../xiaohongshu-login-content');

function fixture(labels = ['退出登录']) {
  const clicked = [];
  const controls = labels.map(label => ({ innerText: label, offsetParent: {},
    click() { clicked.push(label); }, getAttribute() { return null; } }));
  const document = { title: '蒲公英', body: { innerText: '蒲公英 合作管理 退出登录' },
    querySelectorAll(selector) {
      if (selector === 'input' || /captcha|role="alert"|avatar|role="dialog"|user-info-content-name|account_btn/.test(selector)) return [];
      return controls;
    } };
  return { document, location: { href: 'https://pgy.xiaohongshu.com/solar/home' }, clicked };
}

test('explicit logout clicks only the logout control, never delete-account controls', async () => {
  const env = fixture(['注销账号', '退出登录']);
  const result = await api.logoutAccount(env, {});
  assert.equal(result.ok, true);
  assert.equal(result.logoutClicked, true);
  assert.deepEqual(env.clicked, ['退出登录']);
});

test('missing logout control fails closed rather than treating application readiness as logout', async () => {
  const env = fixture(['注销账号']);
  const result = await api.logoutAccount(env, {});
  assert.equal(result.ok, false);
  assert.equal(result.code, 'XHS_LOGOUT_CONTROL_MISSING');
  assert.deepEqual(env.clicked, []);
});

for (const [platform, triggerSelector, logoutLabel] of [
  ['pgy', '.user-info-content-name', '退出登录'],
  ['ad', 'button.account_btn', '登出'],
]) {
  test(platform + ' opens the observed account trigger instead of a non-interactive outer wrapper', async () => {
    const clicked = [];
    let expanded = false;
    const outer = { innerText: '当前品牌', offsetParent: {}, click() { clicked.push('outer'); } };
    const trigger = { innerText: '当前品牌', offsetParent: {}, click() { clicked.push('trigger'); expanded = true; } };
    const logout = { innerText: logoutLabel, offsetParent: {}, click() { clicked.push('logout'); } };
    const document = { title: platform === 'pgy' ? '小红书蒲公英' : '小红书聚光',
      body: { innerText: platform === 'pgy' ? '内容广场 当前品牌' : '推广 当前品牌' },
      querySelectorAll(selector) {
        if (selector.includes(triggerSelector)) return [trigger];
        if (selector.includes('[class*="avatar"')) return [outer, trigger];
        if (selector === 'button,a,[role="button"],[role="menuitem"],li,span,div') return expanded ? [logout] : [];
        return [];
      },
    };
    const result = await api.logoutAccount({ document, location: { href: 'https://' + platform + '.xiaohongshu.com/' } }, {});
    assert.equal(result.logoutClicked, true);
    assert.deepEqual(clicked, ['trigger', 'logout']);
  });
}

test('logout refuses non-official documents without clicking', async () => {
  const env = fixture(); env.location.href = 'https://example.com';
  assert.equal((await api.logoutAccount(env, {})).ok, false);
  assert.deepEqual(env.clicked, []);
});

test('a login-entry label cannot bypass a visible logout control on the product page', async () => {
  const env = fixture(['退出']);
  env.document.body.innerText = '蒲公英 合作管理 账号登录';
  assert.equal(api.detectPageState(env).kind, 'entry', 'entry is a weak login-label heuristic, not logout proof');
  const result = await api.logoutAccount(env, {});
  assert.equal(result.logoutClicked, true);
  assert.deepEqual(env.clicked, ['退出']);
});

const background = fs.readFileSync(require('node:path').join(__dirname, '../background.js'), 'utf8');
function backgroundHarness(finalKind, response = { ok: true, logoutClicked: true }, options = {}) {
  const start = background.indexOf('async function explicitLogoutXhsPlatform(');
  assert.ok(start >= 0, 'production explicit logout gate exists');
  const end = background.indexOf('\nasync function ', start + 1);
  const events = [];
  let clock = 1;
  const controller = new AbortController();
  const context = vm.createContext({
    Date: { now: () => clock }, setTimeout, clearTimeout,
    batchError: (code, message, extra) => Object.assign(new Error(message), { code }, extra),
    throwIfProjectTaskCancelled(signal) { if (signal?.aborted) throw signal.reason; },
    waitTabComplete: async () => {}, waitMillisecondsWithSignal: async () => { clock += 700; },
    XhsAccountLogin: { isAllowedPlatformDocumentUrl: () => true },
    chrome: { tabs: {
      get: async () => ({ url: 'https://pgy.xiaohongshu.com' }),
      sendMessage: async (_id, message) => {
        events.push(message.type);
        if (options.sendError) throw new Error('The message port closed before a response was received.');
        return response;
      },
    } },
    waitForXhsLoginState: async (id, platform, predicate) => {
      const state = { kind: events.length ? finalKind : options.initialKind || 'loggedIn', documentId: 'doc-1', frameId: 0 };
      predicate(state); return state;
    },
    sendTabMessageWithRetry: async (id, message, timeout, target) => {
      events.push(message.type); assert.equal(target.documentId, 'doc-1'); return response;
    },
  });
  if (options.realSender) {
    const senderStart = background.indexOf('async function sendTabMessageWithRetry(');
    const senderEnd = background.indexOf('\nfunction ', senderStart + 1);
    vm.runInContext(background.slice(senderStart, senderEnd), context);
  }
  vm.runInContext(background.slice(start, end) + '\nglobalThis.logout = explicitLogoutXhsPlatform;', context);
  return { run: () => context.logout('pgy', 101, controller.signal), events, controller };
}

test('clicking logout is insufficient: old logged-in state must prevent collection', async () => {
  const h = backgroundHarness('loggedIn');
  await assert.rejects(h.run(), error => error.code === 'XHS_LOGOUT_NOT_CONFIRMED');
  assert.deepEqual(h.events, ['XHS_LOGIN_LOGOUT']);
});

test('explicit logout succeeds only after observing the login page', async () => {
  const h = backgroundHarness('login');
  assert.equal((await h.run()).logoutVerified, true);
});

test('navigation closing the logout response channel observes the login page without resending logout', async () => {
  const h = backgroundHarness('login', undefined, { realSender: true, sendError: true });
  assert.equal((await h.run()).logoutVerified, true);
  assert.deepEqual(h.events.filter(event => event === 'XHS_LOGIN_LOGOUT'), ['XHS_LOGIN_LOGOUT']);
});

test('a login-entry observation is not accepted as logout proof for an existing product session', async () => {
  const h = backgroundHarness('loggedIn', undefined, { initialKind: 'entry' });
  await assert.rejects(h.run(), error => error.code === 'XHS_LOGOUT_NOT_CONFIRMED');
});

test('content cancellation after the logout click prevents clicking a subsequent confirmation dialog', async () => {
  const env = fixture();
  const confirmationClicks = [];
  const confirm = { innerText: '确定', offsetParent: {}, click() { confirmationClicks.push('confirm'); } };
  const dialog = { innerText: '确定退出登录？', offsetParent: {}, querySelectorAll() { return [confirm]; } };
  const query = env.document.querySelectorAll;
  env.document.querySelectorAll = selector => selector.includes('[role="dialog"]') ? [dialog] : query(selector);
  let listener;
  const context = vm.createContext({
    URL, document: env.document, location: env.location,
    chrome: { runtime: { id: 'fixture-extension', onMessage: { addListener(value) { listener = value; } } } },
    setTimeout(callback) {
      listener({ type: 'XHS_LOGIN_CANCEL', operationId: 'logout-cancel-fixture' }, { id: 'fixture-extension' }, () => {});
      callback();
    },
  });
  vm.runInContext(fs.readFileSync(require('node:path').join(__dirname, '../xiaohongshu-login-content.js'), 'utf8'), context);
  const result = await new Promise(resolve => listener({ type: 'XHS_LOGIN_LOGOUT', operationId: 'logout-cancel-fixture' },
    { id: 'fixture-extension' }, resolve));
  assert.equal(result.code, 'XHS_LOGIN_CANCELLED');
  assert.deepEqual(env.clicked, ['退出登录']);
  assert.deepEqual(confirmationClicks, []);
});

test('background preflight rejects XHS current-session bypass before accessing credentials', async () => {
  const start = background.indexOf('async function preflightProjectTaskCredentials(');
  const end = background.indexOf('\nfunction ', start + 1);
  const context = vm.createContext({ normalizeProjectPlatformTaskIds: value => value });
  vm.runInContext(background.slice(start, end) + '\nglobalThis.check = preflightProjectTaskCredentials;', context);
  await assert.rejects(context.check({ credentialMode: 'currentSession', platforms: ['pgy'] }), /账号库|退出/);
  assert.equal(await context.check({ credentialMode: 'currentSession', platforms: ['adstar'] }), null);
});
