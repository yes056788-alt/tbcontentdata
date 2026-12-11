const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const DIRECTORY_KEY = 'taobaoProjectDirectoryV1';
const RUN_INDEX_KEY = 'taobaoStoreRunIndexV1';

function makeElement(dataset = {}) {
  const listeners = new Map();
  const attributes = new Map();
  const element = {
    dataset, hidden: false, disabled: false, innerHTML: '', textContent: '', value: '',
    classList: { toggle() {} },
    navigations: [],
    addEventListener(type, listener) { listeners.set(type, listener); },
    dispatch(type, event = {}) { return listeners.get(type)?.({ currentTarget: element, ...event }); },
    setAttribute(name, value) { attributes.set(name, String(value)); },
    getAttribute(name) { return attributes.get(name) ?? null; },
    removeAttribute(name) { attributes.delete(name); },
    click() { return element.dispatch('click'); },
  };
  Object.defineProperty(element, 'src', {
    get() { return attributes.get('src') || ''; },
    set(value) {
      if (element.failNextNavigation) {
        element.failNextNavigation = false;
        throw new Error('navigation failed');
      }
      attributes.set('src', String(value));
      element.navigations.push(String(value));
    },
  });
  return element;
}

function run(runId, storeId = 'store-a', finishedAt = 1000) {
  return { runId, storeId, storeName: storeId, finishedAt, updatedAt: finishedAt, taskType: 'report', status: 'success' };
}

function createHarness(initialRuns = [run('run-a')]) {
  const source = fs.readFileSync(path.join(__dirname, '..', 'web-tool', 'project.js'), 'utf8');
  const bootMarker = source.lastIndexOf('  Promise.resolve(window.TaobaoCloudSync');
  assert.ok(bootMarker > 0);
  const elements = new Map();
  const tabs = ['report', 'data', 'history'].map((view) => makeElement({ projectView: view }));
  const panels = ['report', 'data', 'history'].map((view) => makeElement({ projectPanel: view }));
  const location = { origin: 'http://127.0.0.1:3400', href: 'http://127.0.0.1:3400/?store=store-a', search: '?store=store-a' };
  let stored = {
    [DIRECTORY_KEY]: {
      schema: 1, updatedAt: 1000, storeGroups: [],
      stores: [{ id: 'store-a', name: 'store-a' }, { id: 'store-b', name: 'store-b' }],
    },
    [RUN_INDEX_KEY]: initialRuns,
  };
  let messageListener;
  const window = {
    addEventListener(type, listener) { if (type === 'message') messageListener = listener; },
    postMessage(message) {
      assert.equal(message.action, 'getStorage');
      const data = structuredClone(stored);
      queueMicrotask(() => messageListener({ source: window, origin: location.origin, data: {
        channel: message.channel, type: 'response', requestId: message.requestId, ok: true, data,
      } }));
    },
  };
  const document = {
    querySelector(selector) {
      if (!elements.has(selector)) elements.set(selector, makeElement());
      return elements.get(selector);
    },
    querySelectorAll(selector) {
      if (selector === '[data-project-view]') return tabs;
      if (selector === '[data-project-panel]') return panels;
      return [];
    },
  };
  vm.runInNewContext(source.slice(0, bootMarker) + '\n})();', {
    window, document, location, URL, URLSearchParams, setTimeout, clearTimeout,
    history: { replaceState(_state, _title, url) { location.href = String(url); location.search = url.search; } },
  }, { filename: 'web-tool/project.js' });
  return {
    element: (selector) => document.querySelector(selector),
    frame: (view = 'report') => document.querySelector(view === 'report' ? '#projectReportFrame' : '#projectDataFrame'),
    setRuns(values) { stored[RUN_INDEX_KEY] = values; },
    setStores(values) { stored[DIRECTORY_KEY].stores = values; },
    async update(keys = [RUN_INDEX_KEY]) {
      messageListener({ source: window, origin: location.origin, data: {
        channel: 'taobao-full-chain-tool-v1', type: 'storageChanged', keys,
      } });
      await new Promise(setImmediate);
      assert.notEqual(document.querySelector('#pageNotice').dataset.tone, 'error');
    },
    show(view) { tabs.find((tab) => tab.dataset.projectView === view).click(); },
    chooseRun(runId) {
      const select = document.querySelector('#projectRunSelect');
      select.value = runId;
      select.dispatch('change');
    },
    chooseStore(storeId) {
      document.querySelector('#projectTree').dispatch('click', { target: {
        closest(selector) { return selector === '[data-project-store]' ? { dataset: { projectStore: storeId } } : null; },
      } });
    },
  };
}

test('directory and classification index updates preserve an open report and its UI state', async () => {
  const harness = createHarness();
  await harness.update();
  const frame = harness.frame();
  frame.onload();
  frame.contentWindow = { selectedFilter: '品牌词', scrollY: 840 };
  const reportWindow = frame.contentWindow;
  for (let index = 1; index <= 3; index += 1) {
    harness.setRuns([{ ...run('run-a'), updatedAt: 1000 + index }]);
    await harness.update([DIRECTORY_KEY, RUN_INDEX_KEY]);
  }
  assert.equal(frame.navigations.length, 1);
  assert.equal(frame.hidden, false);
  assert.equal(frame.contentWindow, reportWindow);
  assert.equal(harness.element('#projectExportBtn').disabled, false);
  assert.equal(harness.element('#projectRunSelect').value, 'run-a');
});

test('an index update while the report is loading keeps its navigation and completion callback', async () => {
  const harness = createHarness();
  await harness.update();
  const frame = harness.frame();
  const onload = frame.onload;
  await harness.update();
  assert.equal(frame.navigations.length, 1);
  assert.equal(frame.onload, onload);
  assert.equal(frame.hidden, true);
  assert.equal(harness.element('#projectExportBtn').disabled, true);
  onload();
  assert.equal(frame.hidden, false);
  assert.equal(harness.element('#projectExportBtn').disabled, false);
});

test('report, data, and history tabs reuse their viewers and keep export tied to the visible tab', async () => {
  const harness = createHarness();
  await harness.update();
  harness.show('data');
  harness.frame().onload();
  assert.equal(harness.element('#projectExportBtn').disabled, true, 'a hidden report must not enable data export');
  harness.frame('data').onload();
  harness.show('history');
  assert.equal(harness.element('#projectExportBtn').hidden, true);
  harness.show('report');
  harness.show('data');
  assert.equal(harness.frame().navigations.length, 1);
  assert.equal(harness.frame('data').navigations.length, 1);
  assert.equal(harness.element('#projectExportBtn').disabled, false);
});

test('choosing a different archive or store navigates and rejects an obsolete load callback', async () => {
  const harness = createHarness([run('run-a-new', 'store-a', 2000), run('run-a-old'), run('run-b', 'store-b')]);
  await harness.update();
  const frame = harness.frame();
  const obsoleteLoad = frame.onload;
  harness.chooseRun('run-a-old');
  assert.match(frame.src, /archive=run-a-old$/);
  obsoleteLoad();
  assert.equal(frame.hidden, true);
  frame.onload();
  await harness.update();
  assert.equal(frame.navigations.length, 2);
  harness.chooseStore('store-b');
  assert.match(frame.src, /archive=run-b$/);
  assert.equal(frame.navigations.length, 3);
});

test('deleting the selected archive falls back once, and no-report state invalidates the old viewer', async () => {
  const harness = createHarness([run('run-a-new', 'store-a', 2000), run('run-a-old')]);
  await harness.update();
  const frame = harness.frame();
  frame.onload();
  harness.setRuns([run('run-a-old')]);
  await harness.update();
  assert.match(frame.src, /archive=run-a-old$/);
  frame.onload();
  harness.setRuns([]);
  await harness.update();
  assert.equal(frame.src, '');
  assert.equal(frame.onload, null);
  assert.equal(frame.hidden, true);
  assert.equal(harness.element('#projectExportBtn').disabled, true);
  harness.setRuns([run('run-a-old')]);
  await harness.update();
  assert.equal(frame.navigations.length, 3, 'restored archive must load again');
  assert.equal(frame.hidden, true);
});

test('hidden viewers are invalidated when their store disappears and cannot be reused after restoration', async () => {
  const harness = createHarness();
  await harness.update();
  harness.frame().onload();
  harness.show('data');
  harness.frame('data').onload();
  harness.show('history');
  harness.setStores([]);
  harness.setRuns([]);
  await harness.update([DIRECTORY_KEY, RUN_INDEX_KEY]);
  assert.equal(harness.element('#projectDashboard').hidden, true);
  assert.equal(harness.frame().src, '');
  assert.equal(harness.frame('data').src, '');
  harness.setStores([{ id: 'store-a', name: 'store-a' }]);
  harness.setRuns([run('run-a')]);
  await harness.update();
  harness.show('report');
  assert.equal(harness.frame().navigations.length, 2);
});

test('a failed navigation can be retried for the same archive', async () => {
  const harness = createHarness();
  const frame = harness.frame();
  frame.failNextNavigation = true;
  await harness.update();
  assert.equal(frame.onload, null);
  assert.match(harness.element('#projectReportState').innerHTML, /载入失败/);
  await harness.update();
  assert.equal(frame.navigations.length, 1);
  frame.onload();
  assert.equal(frame.hidden, false);
});
