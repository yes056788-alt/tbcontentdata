const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const source = fs.readFileSync(path.join(__dirname, '..', 'sycm-content-script.js'), 'utf8');
function extract(name) {
  const start = source.search(new RegExp('  (?:async )?function ' + name + '\\('));
  const end = source.indexOf('\n  }\n', start);
  assert.ok(start >= 0 && end > start, name);
  return source.slice(start, end + 4);
}
const range = '2026-08-22|2026-09-20';
const dateContext = () => ({ dateMode: 'last30', dateRange: range, visibleRange: range });
const metric = (value) => ({ value, text: '访客数' + value + '较前30日' });
function clockEnvironment(overrides = {}, functions = []) {
  let now = 0;
  const sandbox = {
    Date: class extends Date { static now() { return now; } },
    async sleep(ms) { now += ms; },
    getDateContext: dateContext,
    isTrafficDataLoading: () => false,
    ...overrides,
  };
  vm.createContext(sandbox);
  vm.runInContext([
    'canonicalDateRange', 'dateModeFromDateRange', 'trafficDateRangeReady',
    'waitForStableTrafficMetrics', ...functions,
  ].map(extract).join('\n'), sandbox);
  return { sandbox, now: () => now };
}

test('new date labels with old numbers wait for later numeric updates to settle', async () => {
  const env = clockEnvironment();
  const result = await env.sandbox.waitForStableTrafficMetrics(() => ({
    visitors: metric(env.now() < 2400 ? 100 : 5000),
  }), range);
  assert.equal(result.metrics.visitors.value, 5000);
  assert.ok(env.now() >= 4900);
});

test('a long loading state blocks stable-looking old values until loading finishes', async () => {
  const env = clockEnvironment({ isTrafficDataLoading: () => env.now() < 12000 });
  const result = await env.sandbox.waitForStableTrafficMetrics(() => ({
    visitors: metric(env.now() < 12000 ? 100 : 5000),
  }), range);
  assert.equal(result.metrics.visitors.value, 5000);
  assert.ok(env.now() >= 14500);
});

test('selected 30-day tab cannot authorize a stale one-day URL range', async () => {
  const env = clockEnvironment({
    getDateContext: () => ({ ...dateContext(), dateRange: env.now() < 7000 ? '2026-09-20|2026-09-20' : range }),
  });
  await env.sandbox.waitForStableTrafficMetrics(() => ({ visitors: metric(5000) }), range);
  assert.ok(env.now() >= 9500);
});

test('visible dates must agree with the URL dates', async () => {
  const env = clockEnvironment({ getDateContext: () => ({ ...dateContext(), visibleRange: '2026-09-14|2026-09-20' }) });
  await assert.rejects(env.sandbox.waitForStableTrafficMetrics(() => ({ visitors: metric(5000) }), range, 6000), /等待超时/);
});

test('an already-selected thirty-day page still waits for numeric stability', async () => {
  const env = clockEnvironment({
    getStoreSummaryCards: () => [metric(env.now() < 2000 ? 100 : 5000)],
    readThirtyDayStoreSummaryMetric: (card) => card,
  }, ['ensureTrafficThirtyDayMode']);
  const result = await env.sandbox.ensureTrafficThirtyDayMode(30000);
  assert.equal(result.dateRange, range);
  assert.ok(env.now() >= 4500);
});

test('store totals are re-read from replaced DOM cards during the wait', async () => {
  const env = clockEnvironment({
    getStoreSummaryCards: () => [metric(env.now() < 1500 ? 100 : 5000)],
    readThirtyDayStoreSummaryMetric: (card) => card,
    readThirtyDayMetricCard: () => metric(200),
    triggerCardClick() {},
  }, ['ensureStoreVisitorMetrics']);
  const result = await env.sandbox.ensureStoreVisitorMetrics(range, 30000);
  assert.equal(result.storeVisitors.value, 5000);
  assert.equal(result.shortVideoVisitors.value, 200);
});

test('product cards do not return the first visible old micro-detail count', async () => {
  const env = clockEnvironment({
    getProductSummaryCards: () => [metric(7000)],
    triggerCardClick() {},
    readThirtyDayMetricCard: () => metric(env.now() < 2700 ? 10 : 900),
    readProductVisitorsFromMetricCards: () => metric(7000),
  }, ['revealProductVisitorMetrics']);
  const result = await env.sandbox.revealProductVisitorMetrics(range, 30000);
  assert.equal(result.microDetailVisitors.value, 900);
  assert.ok(env.now() >= 5200);
});

test('genuine zero values are valid, without requiring numbers to increase', async () => {
  const env = clockEnvironment();
  const result = await env.sandbox.waitForStableTrafficMetrics(() => ({ visitors: metric(0) }), range);
  assert.equal(result.metrics.visitors.value, 0);
  assert.ok(env.now() >= 4000);
});

test('loading restarting resets the quiet interval', async () => {
  const env = clockEnvironment({ isTrafficDataLoading: () => env.now() >= 3300 && env.now() < 4500 });
  await env.sandbox.waitForStableTrafficMetrics(() => ({ visitors: metric(200) }), range);
  assert.ok(env.now() >= 7000);
});

test('unending metric changes fail within the collection deadline', async () => {
  const env = clockEnvironment();
  await assert.rejects(env.sandbox.waitForStableTrafficMetrics(() => ({ visitors: metric(env.now()) }), range, 6000), /等待超时/);
  assert.equal(env.now(), 6000);
});

test('placeholder values cannot be read as the 30 in the comparison label', () => {
  const card = { textContent: '短视频访客数 -- 较前30日 12.3%', getBoundingClientRect: () => ({ width: 200, height: 100 }) };
  const sandbox = {
    findTextElements: () => [card], getMetricCardCandidates: () => [card], isVisible: () => true,
    getElementText: (node) => node.textContent.replace(/\s/g, ''),
  };
  vm.createContext(sandbox);
  vm.runInContext(['normalizeText', 'parseDisplayNumber', 'numberAfterLabel', 'hasThirtyDayComparison', 'readThirtyDayMetricCard', 'readThirtyDayStoreSummaryMetric'].map(extract).join('\n'), sandbox);
  assert.equal(sandbox.readThirtyDayMetricCard(['短视频访客数']), null);
  card.textContent = '访问店铺访客数 -- 较前30日 12.3%';
  assert.equal(sandbox.readThirtyDayStoreSummaryMetric(card), null);
  card.textContent = '访问店铺访客数 0 较前30日 12.3%';
  assert.equal(sandbox.readThirtyDayStoreSummaryMetric(card).value, 0);
});

function diagnosisEnvironment({ storeValues = [100, 200, 200], invalidFinalDate = false, loading = false } = {}) {
  const writes = [];
  let storeReads = 0;
  let productReads = 0;
  const env = clockEnvironment({
    async ensureTrafficThirtyDayMode() { return dateContext(); },
    async ensureStoreVisitorMetrics() {
      const value = storeValues[Math.min(storeReads++, storeValues.length - 1)];
      return { storeVisitors: metric(value), shortVideoVisitors: metric(50) };
    },
    async revealProductVisitorMetrics() {
      productReads += 1;
      return { productVisitors: metric(100), microDetailVisitors: metric(productReads * 10) };
    },
    getDateContext: () => invalidFinalDate ? { ...dateContext(), dateRange: '2026-09-20|2026-09-20' } : dateContext(),
    isTrafficDataLoading: () => loading,
    BUSINESS_DEFENSE_TRAFFIC_KEY: 'traffic',
    location: { href: 'https://sycm.taobao.com/flow/monitor/overview' },
    async storageSet(key, value) { writes.push(value); },
  }, ['safeDivide', 'runTrafficDiagnosis']);
  return { ...env, writes, productReads: () => productReads };
}

test('a changed total on returning to store view forces product metrics to be collected again', async () => {
  const env = diagnosisEnvironment();
  const result = await env.sandbox.runTrafficDiagnosis({ trafficOnly: true });
  assert.equal(env.productReads(), 2);
  assert.equal(result.storeVisitors, 200);
  assert.equal(result.microDetailVisitors, 20);
  assert.equal(env.writes.length, 1);
});

test('never-consistent counts are not persisted', async () => {
  const env = diagnosisEnvironment({ storeValues: [100, 200, 300, 400] });
  await assert.rejects(env.sandbox.runTrafficDiagnosis({ trafficOnly: true }), /未保存/);
  assert.equal(env.writes.length, 0);
});

test('date changes and renewed loading before saving both block persistence', async () => {
  for (const options of [{ invalidFinalDate: true }, { loading: true }]) {
    const env = diagnosisEnvironment(options);
    await assert.rejects(env.sandbox.runTrafficDiagnosis({ trafficOnly: true }), /未保存/);
    assert.equal(env.writes.length, 0);
  }
});
