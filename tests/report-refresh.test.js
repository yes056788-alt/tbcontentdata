const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { createXhsAnalysisArchiveBundle } = require('../xhs/metrics');

const CHANNEL = 'taobao-full-chain-tool-v1';
const STATUS = 'taobaoContentDiagnosisReportStatusV1';
const REPORT = 'taobaoContentDiagnosisReportV1';
const WXT = 'taobaoContentDiagnosisWxtReportV1';
const XHS_STATUS = 'xhsCollectionStatusV1';
const XHS_ANALYSIS = 'xhsAnalysisSnapshotV1';
const DIRECTORY = 'taobaoProjectDirectoryV1';
const RUN_INDEX = 'taobaoStoreRunIndexV1';
const DETAIL = 'xhsAnalysisDetailChunkV1:0000';

function fixture() {
  const snapshots = {
    [STATUS]: { running: false, finishedAt: 1 },
    [REPORT]: { summary: { visits: 100 } },
    [XHS_STATUS]: { status: 'complete' },
    [XHS_ANALYSIS]: {
      runId: 'fixture-run', storeId: 'fixture-store',
      pgy: { facts: [] }, spotlight: {}, star: {},
    },
  };
  return {
    run: {
      runId: 'fixture-run', updatedAt: 1,
      account: { storeId: 'fixture-store', storeName: 'Fixture store' },
      snapshots,
    },
    storage: {
      ...structuredClone(snapshots),
      [DIRECTORY]: {
        stores: [
          { id: 'fixture-store', classification: { profileId: 'auto', revision: 1 } },
          { id: 'other-store', classification: { profileId: 'auto', revision: 1 } },
        ],
      },
    },
  };
}

// Run the real bridge listener and loader, stopping before unrelated UI bindings.
// Only rendering/classification side effects are replaced with an observation sink.
function harness({ archive = true, deferResponses = false } = {}) {
  const source = fs.readFileSync(path.join(__dirname, '../web-tool/report.js'), 'utf8');
  const marker = source.indexOf('  window.TaobaoReportExport = Object.freeze({');
  assert.ok(marker > 0, 'report side-effect marker');
  const instrumented = source.slice(0, marker) + `
    render = function () {
      window.recordRender({ reportData, xhsAnalysis, archiveRun,
        classification: currentXhsStoreClassification(xhsAnalysis) });
    };
    scheduleXhsSearchClassification = function () {};
    window.testReport = { loadReport };
  })();`;
  const data = fixture();
  const requests = [];
  const renders = [];
  const listeners = new Map();
  const timers = new Map();
  const elements = new Map();
  let timerId = 0;
  let windowObject;

  function dispatch(message) {
    for (const listener of listeners.get('message') || []) {
      listener({ source: windowObject, origin: 'http://127.0.0.1:3400', data: message });
    }
  }

  function responseFor(request) {
    if (request.action === 'getStoreRun') return { run: data.run };
    assert.equal(request.action, 'getStorage');
    return Object.fromEntries(request.payload.keys
      .filter((key) => Object.hasOwn(data.storage, key))
      .map((key) => [key, data.storage[key]]));
  }

  function respond(request, response = responseFor(request)) {
    dispatch({
      channel: CHANNEL, type: 'response', requestId: request.requestId,
      ok: true, data: structuredClone(response),
    });
  }

  windowObject = {
    addEventListener(type, listener) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(listener);
    },
    setTimeout(callback, delay) {
      const id = ++timerId;
      timers.set(id, { callback, delay });
      return id;
    },
    clearTimeout(id) { timers.delete(id); },
    postMessage(request) {
      assert.equal(request.type, 'request');
      requests.push(structuredClone(request));
      if (!deferResponses) {
        const response = structuredClone(responseFor(request));
        queueMicrotask(() => respond(request, response));
      }
    },
    recordRender(state) { renders.push(structuredClone(state)); },
  };
  windowObject.self = windowObject;
  windowObject.top = windowObject;
  vm.runInNewContext(instrumented, {
    window: windowObject,
    document: {
      documentElement: { classList: { add() {} } },
      getElementById(id) {
        if (!elements.has(id)) elements.set(id, { className: '', textContent: '', disabled: false });
        return elements.get(id);
      },
    },
    location: {
      origin: 'http://127.0.0.1:3400',
      search: archive ? '?archive=fixture-run' : '',
    },
    URL, URLSearchParams, TextEncoder, console,
  }, { filename: 'web-tool/report.js' });

  async function settle() {
    await new Promise((resolve) => setImmediate(resolve));
  }

  async function flushAutoLoad() {
    // Bridge response timeouts stay pending until a response; only debounce timers run.
    const due = [...timers].filter(([, timer]) => timer.delay < 1000);
    for (const [id, timer] of due) {
      if (!timers.delete(id)) continue;
      timer.callback();
    }
    await settle();
  }

  return {
    data, requests, renders, respond, settle, flushAutoLoad,
    load: () => windowObject.testReport.loadReport(),
    notify(keys) { dispatch({ channel: CHANNEL, type: 'storageChanged', keys }); },
  };
}

test('archive report ignores collection updates from the live workspace', async () => {
  const h = harness();
  await h.load();
  assert.equal(h.renders.length, 1);
  const initialRequests = h.requests.length;
  for (const key of [STATUS, REPORT, WXT, XHS_STATUS, XHS_ANALYSIS, DETAIL]) {
    h.notify([key]);
    await h.flushAutoLoad();
    assert.equal(h.requests.length, initialRequests, `${key} must not reload an archive`);
    assert.equal(h.renders.length, 1, `${key} must preserve the report being read`);
  }
});

test('unchanged live and archive loads preserve the existing rendered report', async (t) => {
  for (const archive of [true, false]) {
    await t.test(archive ? 'archive' : 'live', async () => {
      const h = harness({ archive });
      await h.load();
      const initialRequests = h.requests.length;
      await h.load();
      assert.ok(h.requests.length > initialRequests, 'explicit refresh must still read storage');
      assert.equal(h.renders.length, 1, 'identical data must not rebuild report controls');
    });
  }
});

test('an unrelated store directory change does not rerender the current archive', async () => {
  const h = harness();
  await h.load();
  h.data.storage[DIRECTORY].stores[1].classification.revision += 1;
  h.notify([DIRECTORY]);
  await h.flushAutoLoad();
  assert.equal(h.renders.length, 1);
});

test('the current store classification change refreshes an archived report', async () => {
  const h = harness();
  await h.load();
  const classification = h.data.storage[DIRECTORY].stores[0].classification;
  classification.profileId = 'home-furnishing-v1';
  classification.revision += 1;
  h.notify([DIRECTORY]);
  await h.flushAutoLoad();
  assert.equal(h.renders.length, 2);
  assert.equal(h.renders.at(-1).classification.profileId, 'home-furnishing-v1');
});

test('archive metadata timestamps alone do not rerender after a run-index update', async () => {
  const h = harness();
  await h.load();
  const initialRequests = h.requests.length;
  h.data.run.updatedAt += 1;
  h.notify([RUN_INDEX]);
  await h.flushAutoLoad();
  assert.ok(h.requests.length > initialRequests, 'run-index notifications must check archive changes');
  assert.equal(h.renders.length, 1, 'archive bookkeeping must not reset the visible report');
});

test('a run-index update with changed archive data renders the new report', async () => {
  const h = harness();
  await h.load();
  h.data.run.snapshots[REPORT].summary.visits = 250;
  h.notify([RUN_INDEX]);
  await h.flushAutoLoad();
  assert.equal(h.renders.length, 2);
  assert.equal(h.renders.at(-1).reportData.summary.visits, 250);
});

test('explicit refresh reads real changes even when archive metadata is unchanged', async () => {
  const h = harness();
  await h.load();
  h.data.run.snapshots[REPORT].summary.visits = 350;
  await h.load();
  assert.equal(h.renders.length, 2);
  assert.equal(h.renders.at(-1).reportData.summary.visits, 350);
});

test('live detail-chunk notifications trigger a fresh storage read', async () => {
  const h = harness({ archive: false });
  const analysis = h.data.storage[XHS_ANALYSIS];
  analysis.pgy.facts = [{ noteId: 'fixture-note', title: 'Arriving detail' }];
  const bundle = createXhsAnalysisArchiveBundle(analysis);
  h.data.storage[XHS_ANALYSIS] = bundle.snapshot;
  await h.load();
  assert.equal(h.renders.at(-1).xhsAnalysis.detailArchive.load.complete, false);
  const initialRequests = h.requests.length;
  Object.assign(h.data.storage, bundle.chunks);
  h.notify(Object.keys(bundle.chunks));
  await h.flushAutoLoad();
  assert.ok(h.requests.length > initialRequests, 'detail arrival must hydrate the live report');
  assert.equal(h.renders.length, 2);
  assert.equal(h.renders.at(-1).xhsAnalysis.detailArchive.load.complete, true);
  assert.equal(h.renders.at(-1).xhsAnalysis.pgy.facts[0].noteId, 'fixture-note');
});

test('overlapping refreshes share one in-flight load and coalesce into one fresh read', async () => {
  const h = harness({ archive: false, deferResponses: true });
  const first = h.load();
  const second = h.load();
  const third = h.load();
  assert.equal(h.requests.length, 1, 'only one storage read may be in flight');

  const initialSnapshot = structuredClone(h.data.storage);
  h.data.storage[REPORT].summary.visits = 450;
  h.respond(h.requests[0], initialSnapshot);
  await h.settle();
  await h.flushAutoLoad();
  assert.equal(h.requests.length, 2, 'queued refreshes must merge into one subsequent read');

  h.respond(h.requests[1]);
  await Promise.all([first, second, third]);
  await h.settle();
  assert.equal(h.requests.length, 2);
  assert.equal(h.renders.at(-1).reportData.summary.visits, 450,
    'the completed refresh must show the latest response');
});
