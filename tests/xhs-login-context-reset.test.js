const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const background = fs.readFileSync(path.join(__dirname, '..', 'background.js'), 'utf8');
const start = background.indexOf('async function resetXhsLoginContext(');
const end = background.indexOf('\nasync function runProjectTask(', start);
assert.ok(start >= 0 && end > start, 'extract production login context reset');

function harness(options = {}) {
  let cookies = (options.cookies || []).map((cookie) => ({
    secure: true, storeId: '0', path: '/', ...cookie,
  }));
  const removals = [];
  const events = [];
  const controller = new AbortController();
  const tabs = new Map([
    [101, { url: 'https://pgy.xiaohongshu.com/solar/home' }],
    [102, { url: 'https://ad.xiaohongshu.com/home' }],
    [103, { url: 'https://adstar.taobao.com/' }],
  ]);
  const domainMatches = (hostname, domain) => hostname === domain.replace(/^\./, '') ||
    (domain.startsWith('.') && hostname.endsWith(domain));
  const context = vm.createContext({
    URL,
    Error,
    Set,
    batchError: (code, message) => Object.assign(new Error(message), { code }),
    throwIfProjectTaskCancelled(signal) {
      if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
    },
    async waitTabComplete(id) { events.push('settled:' + id); },
    chrome: {
      tabs: {
        async get(id) { return tabs.get(id); },
        async update(id, update) {
          events.push('unload:' + id);
          tabs.set(id, { ...tabs.get(id), ...update });
        },
      },
      scripting: { async executeScript({ target }) { events.push('clear-storage:' + target.tabId); } },
      cookies: {
        async getAll(query) {
          return cookies.filter((cookie) => {
            if (query.domain && !(cookie.domain.replace(/^\./, '') === query.domain.replace(/^\./, '') ||
                cookie.domain.endsWith('.' + query.domain.replace(/^\./, '')))) return false;
            if (query.url) {
              const url = new URL(query.url);
              if (!domainMatches(url.hostname, cookie.domain) || !url.pathname.startsWith(cookie.path)) return false;
            }
            if (query.name && cookie.name !== query.name) return false;
            return true;
          }).map((cookie) => structuredClone(cookie));
        },
        async remove(query) {
          events.push('remove:' + query.name);
          removals.push(structuredClone(query));
          if (options.removeNull) return null;
          const url = new URL(query.url);
          const index = cookies.findIndex((cookie) => cookie.name === query.name &&
            domainMatches(url.hostname, cookie.domain) && url.pathname.startsWith(cookie.path) &&
            cookie.storeId === query.storeId &&
            JSON.stringify(cookie.partitionKey) === JSON.stringify(query.partitionKey));
          if (index === -1) return null;
          if (!options.retainCookies) cookies.splice(index, 1);
          return { url: query.url, name: query.name, storeId: query.storeId };
        },
      },
    },
  });
  vm.runInContext(background.slice(start, end) + '\nglobalThis.reset = resetXhsLoginContext;', context);
  return { reset: () => context.reset([101, 102], controller.signal), removals, events,
    remaining: () => structuredClone(cookies) };
}

test('reset clears path-scoped, parent-domain and partitioned XHS session cookies without touching Taobao', async () => {
  const h = harness({ cookies: [
    { name: 'pgy-root', domain: 'pgy.xiaohongshu.com' },
    { name: 'pgy-api-session', domain: 'pgy.xiaohongshu.com', path: '/api/solar' },
    { name: 'jg-api-session', domain: 'ad.xiaohongshu.com', path: '/api/leona' },
    { name: 'shared-session', domain: '.xiaohongshu.com', path: '/login' },
    { name: 'partitioned-session', domain: 'passport.xiaohongshu.com', path: '/web',
      partitionKey: { topLevelSite: 'https://xiaohongshu.com', hasCrossSiteAncestor: false } },
    { name: 'taobao-session', domain: '.taobao.com' },
  ] });
  await h.reset();
  assert.deepEqual(h.remaining().map((cookie) => cookie.name), ['taobao-session']);
  assert.equal(h.removals.length, 5);
  assert.ok(h.events.indexOf('unload:101') < h.events.findIndex((event) => event.startsWith('remove:')));
  assert.ok(h.events.indexOf('unload:102') < h.events.findIndex((event) => event.startsWith('remove:')));
  const partitioned = h.removals.find((item) => item.name === 'partitioned-session');
  assert.deepEqual(partitioned.partitionKey,
    { topLevelSite: 'https://xiaohongshu.com', hasCrossSiteAncestor: false });
});

test('reset rejects when a stale session cookie could not be removed', async () => {
  const h = harness({ removeNull: true, cookies: [{ name: 'stale', domain: '.xiaohongshu.com' }] });
  await assert.rejects(h.reset(), /./);
  assert.equal(h.remaining().length, 1);
});

test('reset waits for old documents to unload before clearing shared session cookies', async () => {
  const h = harness({ cookies: [{ name: 'stale', domain: '.xiaohongshu.com' }] });
  await h.reset();
  const removalIndex = h.events.indexOf('remove:stale');
  for (const id of [101, 102]) {
    assert.ok(h.events.indexOf('settled:' + id) > h.events.indexOf('unload:' + id));
    assert.ok(h.events.indexOf('settled:' + id) < removalIndex);
  }
});

test('reset verifies cookies are gone rather than trusting a nominal removal response', async () => {
  const h = harness({ retainCookies: true, cookies: [{ name: 'stale', domain: '.xiaohongshu.com' }] });
  await assert.rejects(h.reset(), /./);
  assert.equal(h.remaining().length, 1);
});
