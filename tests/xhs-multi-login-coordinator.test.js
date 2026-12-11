const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'background.js'), 'utf8');
const start = source.indexOf('    const collectAccounts = credentialMode');
const end = source.indexOf('    } : undefined;', start);
assert.ok(start >= 0 && end > start, 'extract the real runProjectTask multi-login callback');
const callbackSource = source.slice(start, end + '    } : undefined;'.length);
const RANGE = { from: '2030-01-01', to: '2030-01-03', timezone: 'Asia/Shanghai' };

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

function complete(platform, loginId) {
  if (platform === 'adstar') return { platform, status: 'complete', store: { metrics: { gmv: 500 } } };
  const base = {
    platform, status: 'complete', schemaValid: true, paginationComplete: true,
    reconciled: true, truncated: false, dateRange: RANGE, errors: [], warnings: [],
  };
  if (platform === 'pgy') return {
    ...base, identity: { brandUserId: 'brand-' + loginId }, notes: [],
    reconciliation: { reconciled: true, expectedCount: 0, receivedCount: 0, uniqueCount: 0, issues: [] },
  };
  return { ...base, accounts: [] };
}

function collected(request) {
  return { platforms: Object.fromEntries(request.platforms.map((platform) => [
    platform, complete(platform, request.accountKey || 'star'),
  ])) };
}

function harness(overrides = {}) {
  const controller = new AbortController();
  const events = [];
  const calls = [];
  const preparations = [];
  const statuses = [];
  const merges = [];
  const multiAccountResults = new Map();
  const accounts = (overrides.accountIds || ['login-a', 'login-b']).map((id) => ({ id, name: id, username: 'private-' + id }));
  const context = vm.createContext({
    credentialMode: overrides.credentialMode || 'vault',
    credentialPlan: { accounts: { taobao: { id: 'taobao-1' }, xiaohongshuAccounts: accounts } },
    multiAccountStar: null,
    initialPreparedXhs: overrides.initialPreparedXhs || null,
    multiAccountResults,
    storeId: 'store-test', taskId: 'task-test',
    taskOwnedTabIds: { adstar: 100, pgy: 101, juguang: 102 },
    XHS_PLATFORM_ENTRY_URLS: { pgy: 'https://pgy.xiaohongshu.com', juguang: 'https://ad.xiaohongshu.com' },
    XhsAccountLogin: { safeAccountLabel: (account) => account.name },
    signal: controller.signal,
    execution: { assertFreshVaultAuthorization: async () => { events.push('authorize'); } },
    baseStatus: { status: 'running', paused: false, waitingForVerification: false },
    throwIfProjectTaskCancelled(signal) {
      if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
    },
    isProjectTaskCancellation: (error, signal) => signal.aborted || error.name === 'AbortError',
    async saveProjectTaskStatus(status) { statuses.push(structuredClone(status)); },
    async explicitLogoutXhsPlatform(platform, tabId, signal) {
      events.push('logout:' + platform);
      assert.equal(tabId, platform === 'pgy' ? 101 : 102);
      assert.equal(signal, controller.signal);
      if (overrides.logout) return overrides.logout(platform, { controller, events });
      return { loggedOut: true };
    },
    async resetXhsLoginContext(tabIds, signal) {
      events.push('reset');
      assert.deepEqual(Array.from(tabIds), [101, 102], 'never reset the Taobao session');
      assert.equal(signal, controller.signal);
      if (overrides.reset) await overrides.reset({ controller, events });
    },
    chrome: { tabs: { async update(tabId) { events.push('tab:' + tabId); } } },
    async prepareProjectPlatformSessions(plan, options) {
      const id = plan.accounts.xiaohongshu.id;
      events.push('prepare:' + id);
      events.push('login:' + id + ':' + plan.platforms.join(','));
      preparations.push({ id, platforms: Array.from(plan.platforms) });
      assert.equal(plan.accounts.taobao, null, 'XHS switching must not log into Taobao again');
      assert.equal(options.allowExistingXhsSession, false);
      if (overrides.prepare) return overrides.prepare(plan, options, { controller, events });
      return { xiaohongshu: { platforms: Object.fromEntries(plan.platforms.map((platform) => [platform, { ok: true, credentialSubmitted: true }])) } };
    },
    xhsRuntime: { async run(request) {
      calls.push(request);
      events.push('run:' + (request.accountKey || 'star') + ':' + request.platforms.join(','));
      return overrides.run ? overrides.run(request, { controller, events, calls }) : collected(request);
    } },
    async onReportVerificationRequired(error) {
      events.push('verification-wait');
      if (overrides.verification) await overrides.verification(error);
      events.push('verification-resumed');
    },
    XhsMultiAccount: { mergeCollections(input) {
      merges.push(structuredClone(input));
      return require('../xhs/multi-account').mergeCollections(input);
    } },
  });
  vm.runInContext(callbackSource + '\nglobalThis.collect = collectAccounts;', context, {
    filename: 'background.js:runProjectTask:collectAccounts',
  });
  return {
    collect: context.collect, controller, events, calls, preparations, statuses, merges, multiAccountResults,
    request: { platforms: ['adstar', 'pgy', 'juguang'], runId: 'brand-run', dateRange: RANGE },
  };
}

test('production coordinator collects Star once and strictly awaits each isolated XHS login', async () => {
  const firstStarted = deferred();
  const releaseFirst = deferred();
  const h = harness({ run: async (request) => {
    if (request.accountKey === 'store-test:login:login-a') {
      firstStarted.resolve();
      await releaseFirst.promise;
    }
    return collected(request);
  } });
  const running = h.collect(h.request);
  await firstStarted.promise;
  assert.deepEqual(h.preparations.map((item) => item.id), ['login-a']);
  assert.equal(h.events.filter((event) => event === 'reset').length, 1);
  releaseFirst.resolve();
  await running;
  assert.equal(h.calls.filter((call) => call.platforms.includes('adstar')).length, 1);
  assert.deepEqual(h.calls.filter((call) => call.accountKey).map((call) => call.accountKey), [
    'store-test:login:login-a', 'store-test:login:login-a',
    'store-test:login:login-b', 'store-test:login:login-b',
  ]);
  assert.ok(h.calls.filter((call) => call.accountKey).every((call) => call.concurrentAccountTabs === 1));
  assert.deepEqual(h.preparations, [
    { id: 'login-a', platforms: ['pgy'] }, { id: 'login-a', platforms: ['juguang'] },
    { id: 'login-b', platforms: ['pgy'] }, { id: 'login-b', platforms: ['juguang'] },
  ]);
  assert.deepEqual(h.events.filter(event => /^(logout:|login:|run:store-test)/.test(event)), [
    'logout:pgy', 'login:login-a:pgy', 'run:store-test:login:login-a:pgy',
    'logout:juguang', 'login:login-a:juguang', 'run:store-test:login:login-a:juguang',
    'logout:pgy', 'login:login-b:pgy', 'run:store-test:login:login-b:pgy',
    'logout:juguang', 'login:login-b:juguang', 'run:store-test:login:login-b:juguang',
  ], 'each platform must finish collecting before the next platform logs out');
  assert.equal(h.merges[0].adstar.store.metrics.gmv, 500);
  assert.deepEqual(h.merges[0].accounts.map((item) => item.account.id), ['login-a', 'login-b']);
  assert.doesNotMatch(JSON.stringify(h.statuses), /private-login/);
});

test('single-login collection ignores previous preparation and freshly logs out and authenticates each platform', async () => {
  const h = harness({ accountIds: ['login-a'], initialPreparedXhs: { xiaohongshu: { platforms: {
    pgy: { ok: true, credentialSubmitted: true },
    juguang: { ok: false, code: 'LOGIN_FAILED' },
  } } } });
  const result = await h.collect(h.request);
  assert.equal(result.status, 'complete');
  assert.equal(h.events.filter(event => event === 'reset').length, 2);
  assert.deepEqual(h.events.filter(event => event.startsWith('logout:')), ['logout:pgy', 'logout:juguang']);
  assert.deepEqual(h.preparations.map(item => item.platforms), [['pgy'], ['juguang']]);
  assert.deepEqual(h.calls.filter(call => call.accountKey).map(call => Array.from(call.platforms)), [['pgy'], ['juguang']]);
});

test('platform login readiness is an allowlist and never runs a failed platform', async () => {
  const h = harness({ prepare: async (plan) => ({ xiaohongshu: { platforms: {
    pgy: { ok: true, credentialSubmitted: true }, juguang: { ok: false, code: 'ACCOUNT_IDENTITY_MISMATCH', message: 'wrong account' },
  } } }) });
  const result = await h.collect(h.request);
  for (const call of h.calls.filter((call) => call.accountKey)) assert.deepEqual(Array.from(call.platforms), ['pgy']);
  assert.equal(result.status, 'partial');
  for (const account of h.merges[0].accounts) {
    assert.equal(account.platforms.pgy.status, 'complete');
    assert.equal(account.platforms.juguang.status, 'failed');
    assert.equal(account.platforms.juguang.errors[0].code, 'ACCOUNT_IDENTITY_MISMATCH');
  }
});

test('a failed first login retains failure provenance and allows the second login to finish', async () => {
  const h = harness({ prepare: async (plan) => {
    if (plan.accounts.xiaohongshu.id === 'login-a') throw Object.assign(new Error('fixture failure'), { code: 'LOGIN_FAILED' });
    return { xiaohongshu: { platforms: { pgy: { ok: true, credentialSubmitted: true }, juguang: { ok: true, credentialSubmitted: true } } } };
  } });
  const result = await h.collect(h.request);
  assert.equal(result.status, 'partial');
  assert.deepEqual(h.calls.filter((call) => call.accountKey).map((call) => call.accountKey), ['store-test:login:login-b', 'store-test:login:login-b']);
  assert.equal(h.multiAccountResults.get('login-a').platforms.pgy.status, 'failed');
  assert.equal(h.multiAccountResults.get('login-b').platforms.pgy.status, 'complete');
  assert.equal(h.multiAccountResults.get('login-b').platforms.juguang.status, 'complete');
});

test('retry only recollects failed platforms and subsequent callback does not duplicate complete results or Star', async () => {
  let failedOnce = false;
  const h = harness({ run: async (request) => {
    const result = collected(request);
    if (request.accountKey === 'store-test:login:login-a' && request.platforms.includes('juguang') && !failedOnce) {
      failedOnce = true;
      result.platforms.juguang = { platform: 'juguang', status: 'failed', errors: [{ code: 'TIMEOUT', retryable: true }] };
    }
    return result;
  } });
  await h.collect(h.request);
  assert.deepEqual(h.calls.filter((call) => call.accountKey === 'store-test:login:login-a')
    .map((call) => Array.from(call.platforms)), [['pgy'], ['juguang'], ['juguang']]);
  const callsBeforeRetry = h.calls.length;
  await h.collect(h.request);
  assert.equal(h.calls.length, callsBeforeRetry);
  assert.equal(h.multiAccountResults.size, 2);
  assert.equal(h.merges[1].adstar.store.metrics.gmv, 500);
});

test('verification pauses a login runtime and resumes it before switching accounts', async () => {
  const verificationStarted = deferred();
  const resolveVerification = deferred();
  let challenged = false;
  const h = harness({
    run: async (request) => {
      if (request.accountKey === 'store-test:login:login-a' && !challenged) {
        challenged = true;
        throw Object.assign(new Error('captcha'), { code: 'VERIFICATION_REQUIRED', platform: 'pgy', tabId: 101 });
      }
      return collected(request);
    },
    verification: async () => { verificationStarted.resolve(); await resolveVerification.promise; },
  });
  const running = h.collect(h.request);
  await verificationStarted.promise;
  assert.deepEqual(h.preparations.map((item) => item.id), ['login-a']);
  resolveVerification.resolve();
  await running;
  assert.equal(h.calls.filter((call) => call.accountKey === 'store-test:login:login-a').length, 3);
  assert.equal(h.calls.filter((call) => call.accountKey === 'store-test:login:login-b').length, 2);
  assert.equal(h.events.filter(event => event === 'logout:pgy').length, 2,
    'resuming captcha on the same platform must not discard its authenticated session');
  assert.ok(h.events.indexOf('verification-resumed') < h.events.indexOf('prepare:login-b'));
});

test('login preparation reports verification waiting and clears it on recovery', async () => {
  const h = harness({ prepare: async (plan, options) => {
    await options.onVerificationWaiting({ waitingPlatforms: ['pgy'] });
    await options.onVerificationResolved({ waitingPlatforms: [] });
    return { xiaohongshu: { platforms: { pgy: { ok: true, credentialSubmitted: true }, juguang: { ok: true, credentialSubmitted: true } } } };
  } });
  await h.collect(h.request);
  const waiting = h.statuses.find((status) => status.status === 'waiting_verification');
  assert.equal(waiting.activeSourceAccountId, 'login-a');
  assert.equal(waiting.paused, true);
  assert.equal(waiting.waitingForVerification, true);
  const resolved = h.statuses.find((status) => status.phase === 'login-a 验证完成，继续采集');
  assert.equal(resolved.status, 'running');
  assert.equal(resolved.paused, false);
  assert.equal(resolved.waitingForVerification, false);
});

test('cancellation during a login never switches to the next login or merges stale results', async () => {
  const h = harness({ run: async (request, { controller }) => {
    if (request.accountKey) controller.abort();
    return collected(request);
  } });
  await assert.rejects(h.collect(h.request), { name: 'AbortError' });
  assert.deepEqual(h.preparations.map((item) => item.id), ['login-a']);
  assert.equal(h.events.filter((event) => event === 'reset').length, 1);
  assert.equal(h.merges.length, 0);
});

test('current-session mode does not pretend to collect all configured login accounts', () => {
  assert.equal(harness({ credentialMode: 'currentSession' }).collect, undefined);
});

test('an already cancelled coordinator never starts even the initial Star request', async () => {
  const h = harness();
  h.controller.abort();
  await assert.rejects(h.collect(h.request), { name: 'AbortError' });
  assert.equal(h.calls.length, 0);
  assert.equal(h.preparations.length, 0);
  assert.equal(h.merges.length, 0);
});

test('cancelling while account reset drains prevents relogin and collection from restarting', async () => {
  const h = harness({ reset: async ({ controller }) => { controller.abort(); } });
  await assert.rejects(h.collect(h.request), { name: 'AbortError' });
  assert.equal(h.preparations.length, 0, 'a drained cancellation must not prepare new sessions');
  assert.equal(h.calls.filter((call) => call.accountKey).length, 0);
  assert.equal(h.merges.length, 0);
});

test('a single vault login must reset the old session and submit the selected credentials before collection', async () => {
  const h = harness({ accountIds: ['login-a'] });
  assert.equal(typeof h.collect, 'function', 'single-login vault runs must use the verified account collector');
  await h.collect(h.request);
  const reset = h.events.indexOf('reset');
  const logout = h.events.indexOf('logout:pgy');
  const prepare = h.events.indexOf('prepare:login-a');
  const collect = h.events.findIndex((event) => event.startsWith('run:store-test:login:login-a:'));
  assert.ok(logout >= 0 && logout < reset && reset < prepare && prepare < collect,
    'explicit logout → isolated reset → selected password login → collect');
  assert.deepEqual(h.preparations.map((item) => item.id), ['login-a', 'login-a']);
});

test('failure to clear old login state prevents XHS preparation and collection', async () => {
  const h = harness({ reset: async () => {
    throw Object.assign(new Error('cookie deletion rejected'), { code: 'XHS_SESSION_RESET_FAILED' });
  } });
  const result = await h.collect(h.request);
  assert.equal(result.status, 'partial');
  assert.equal(h.preparations.length, 0);
  assert.equal(h.calls.filter((call) => call.accountKey).length, 0);
  for (const account of h.merges[0].accounts) {
    assert.equal(account.platforms.pgy.status, 'failed');
    assert.equal(account.platforms.juguang.status, 'failed');
    assert.equal(account.platforms.pgy.errors[0].code, 'XHS_SESSION_RESET_FAILED');
  }
});

test('a generic logged-in result without credential submission evidence cannot authorize vault collection', async () => {
  const h = harness({ prepare: async () => ({ xiaohongshu: { platforms: {
    pgy: { ok: true }, juguang: { ok: true },
  } } }) });
  const result = await h.collect(h.request);
  assert.equal(h.calls.filter((call) => call.accountKey).length, 0,
    'existing platform login alone is not proof that the selected brand credentials were used');
  assert.equal(result.status, 'partial');
});

test('shared-session evidence from another platform never substitutes for selected password submission', async () => {
  const h = harness({ prepare: async () => ({ xiaohongshu: { platforms: {
    pgy: { ok: true, taskSessionReused: true }, juguang: { ok: true, taskSessionReused: true },
  } } }) });
  const result = await h.collect(h.request);
  assert.equal(h.calls.filter(call => call.accountKey).length, 0);
  assert.equal(result.status, 'partial');
});

test('explicit logout failure blocks that platform while allowing other platform and login work', async () => {
  let pgyLogoutAttempts = 0;
  const h = harness({ logout: async platform => {
    if (platform === 'pgy' && ++pgyLogoutAttempts === 1) {
      throw Object.assign(new Error('logout did not reach login page'), { code: 'XHS_LOGOUT_FAILED' });
    }
    return { loggedOut: true };
  } });
  const result = await h.collect(h.request);
  assert.equal(result.status, 'partial');
  assert.equal(h.multiAccountResults.get('login-a').platforms.pgy.status, 'failed');
  assert.equal(h.multiAccountResults.get('login-a').platforms.pgy.errors[0].code, 'XHS_LOGOUT_FAILED');
  assert.deepEqual(h.calls.filter(call => call.accountKey).map(call => [call.accountKey, Array.from(call.platforms)]), [
    ['store-test:login:login-a', ['juguang']],
    ['store-test:login:login-b', ['pgy']],
    ['store-test:login:login-b', ['juguang']],
  ]);
});

test('cancellation during explicit logout cannot submit credentials or start collection', async () => {
  const h = harness({ logout: async (_platform, { controller }) => { controller.abort(); } });
  await assert.rejects(h.collect(h.request), { name: 'AbortError' });
  assert.equal(h.events.includes('reset'), false);
  assert.equal(h.preparations.length, 0);
  assert.equal(h.calls.filter(call => call.accountKey).length, 0);
  assert.equal(h.merges.length, 0);
});

test('platform collection waits for completed logout rather than merely dispatching it', async () => {
  const logoutStarted = deferred();
  const releaseLogout = deferred();
  const h = harness({ accountIds: ['login-a'], logout: async platform => {
    if (platform === 'pgy') {
      logoutStarted.resolve();
      await releaseLogout.promise;
    }
    return { loggedOut: true };
  } });
  const running = h.collect(h.request);
  await Promise.race([logoutStarted.promise, running]);
  assert.equal(h.preparations.length, 0, 'selected credentials must not be submitted while logout is pending');
  assert.equal(h.calls.filter(call => call.accountKey).length, 0);
  releaseLogout.resolve();
  await running;
  assert.equal(h.calls.filter(call => call.accountKey).length, 2);
});
