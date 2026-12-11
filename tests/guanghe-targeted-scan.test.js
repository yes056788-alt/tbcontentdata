const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '..', 'page-hook.js'), 'utf8');
const start = source.indexOf('async function fetchTargetedContentRows(');
const end = source.indexOf('// 抓一批商品数据', start);

async function scan(fetch, options = {}) {
  let now = 0;
  const calls = [];
  const context = {
    Date: { now: () => now },
    capturedCtx: { contentConditions: {}, contentPageSize: 10 },
    normalizeContentTargetGroups: (v) => v.map(id => ({ ids: [id], titles: [], identityEntries: [], key: id })),
    contentConditionsForAsset: (_, asset) => asset,
    contentConditionsForTargetIds: () => [],
    contentRowAssetCode: () => 'self',
    contentRowIdentityEntries: (row) => [{ field: 'contentId', value: row.id }],
    contentRowTitleEntries: () => [],
    contentRowKey: (row) => row.id,
    clonePlain: (v) => JSON.parse(JSON.stringify(v)),
    pageRows: (r) => r.rows,
    pageHasMore: (r) => r.hasMore,
    throwTerminalMtopAccessError: () => {},
    window: { postMessage() {} },
    async fetchContentPage(page, size, asset, ...rest) {
      calls.push({ page, size, asset, timeout: rest[3] });
      now += options.requestMs || 0;
      return fetch(page, asset, calls);
    },
  };
  vm.runInNewContext(source.slice(start, end) + '\nthis.scan = fetchTargetedContentRows;', context);
  return { result: await context.scan('test-request', options.targets || ['target']), calls };
}

test('retries a failed page without skipping its target', async () => {
  const { result, calls } = await scan((page, asset, calls) => {
    if (asset !== 'all' && page === 2) {
      const attempts = calls.filter(c => c.page === page && c.asset === asset).length;
      if (attempts === 1) throw new Error('temporary timeout');
      return { rows: [{ id: 'target' }], hasMore: false };
    }
    return { rows: [], hasMore: false };
  });
  assert.equal(result.matchedCount, 1);
  assert.equal(result.complete, true);
  assert.ok(calls.some(c => c.page === 2 && calls.filter(x => x.page === 2 && x.asset === c.asset).length > 1));
});

test('unrecovered page gaps must remain incomplete', async () => {
  const { result } = await scan(page => {
    if (page === 2) throw new Error('unavailable');
    return { rows: [], hasMore: false };
  });
  assert.equal(result.complete, false);
  assert.equal(result.failed, true);
});

test('successful fallback supersedes failed source filters', async () => {
  const { result } = await scan((page, asset) => {
    if (asset !== 'all') throw new Error('unsupported source filter');
    return { rows: [], hasMore: false };
  });
  assert.equal(result.complete, true);
  assert.equal(result.failed, false);
});

test('uses the captured page size rather than forcing 100', async () => {
  const { calls } = await scan(() => ({ rows: [], hasMore: false }));
  assert.ok(calls.every(call => call.size === 10));
});

test('continues a progressing scan beyond the old 90 second cutoff', async () => {
  const { result } = await scan((page, asset) => ({
    rows: [{ id: asset === 'all' && page === 19 ? 'target' : asset + '-' + page }],
    hasMore: true,
  }), { requestMs: 4000 });
  assert.equal(result.matchedCount, 1);
  assert.equal(result.complete, true);
});

test('repeated pages stop with an explicit incomplete reason', async () => {
  const { result, calls } = await scan(() => ({ rows: [{ id: 'same-row' }], hasMore: true }));
  assert.equal(result.complete, false);
  assert.equal(result.failed, true);
  assert.ok(calls.length < 40);
  assert.ok(result.scanDiagnostics.states.some(s => s.reason === 'repeated_page'));
});

test('a progressing scan still has a bounded deadline', async () => {
  const { result } = await scan((page, asset) => ({ rows: [{ id: asset + page }], hasMore: true }), { requestMs: 4000 });
  assert.equal(result.complete, false);
  assert.equal(result.timedOut, true);
  assert.ok(result.scanDiagnostics.durationMs <= 252000);
});

test('page cap does not become a successful empty scan', async () => {
  const { result } = await scan((page, asset) => ({ rows: [{ id: asset + page }], hasMore: true }));
  assert.equal(result.complete, false);
  assert.equal(result.capped, true);
});

test('report explains failed pages and preserves archived scan diagnostics', () => {
  const wxt = fs.readFileSync(path.join(__dirname, '..', 'wxt-report-content.js'), 'utf8');
  const a = wxt.indexOf('function guangheIncompleteScanWarning(');
  const b = wxt.indexOf('async function generateContentDiagnosisShortVideoReport(', a);
  const context = {};
  vm.runInNewContext(wxt.slice(a, b) + '\nthis.warning = guangheIncompleteScanWarning;', context);
  const warning = context.warning({ failed: true, pagesFetched: 30, scannedCount: 80,
    scanDiagnostics: { states: [{ reason: 'page_request_failed' }] } });
  assert.match(warning, /重试后仍失败/);
  assert.match(warning, /30 页，读取 80 条/);
});
