const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

function createHarness(snapshot) {
  const source = fs.readFileSync(require.resolve('../web-tool/report.js'), 'utf8');
  const cut = source.indexOf('  window.TaobaoReportExport = Object.freeze({');
  assert.ok(cut > 0);
  const window = {
    XhsReportModel: require('../xhs/report-model'),
    addEventListener() {}, setTimeout, clearTimeout,
  };
  window.self = window;
  window.top = window;
  const document = {
    documentElement: { classList: { add() {} } },
    getElementById() { return null; },
    // DOM export cleanup is covered by the browser export tests.
    createElement() { return { innerHTML: '', content: {
      querySelector() { return null; }, querySelectorAll() { return []; },
    } }; },
    styleSheets: [],
  };
  vm.runInNewContext(source.slice(0, cut) + `
    window.accountCostTest = {
      setSnapshot(value) {
        xhsAnalysis = value;
        xhsStatus = {runId: value.runId, status: 'complete', running: false,
          selectedPlatforms: ['adstar', 'pgy', 'juguang'],
          platforms: {adstar: {status: 'complete'}, pgy: {status: 'complete'}, juguang: {status: 'complete'}}};
      },
      buildXhsMarkup,
      buildExportReportDocument,
    };
  })();`, {
    window, document,
    location: { search: '?builder=1', origin: 'https://example.test' },
    URL, URLSearchParams, setTimeout, clearTimeout, console, structuredClone,
  });
  window.accountCostTest.setSnapshot(snapshot);
  return window.accountCostTest;
}

function fixture() {
  return {
    schema: 'xhsAnalysisSnapshotV1', schemaVersion: 1, runId: 'account-cost-ui-fixture',
    dateRange: { from: '2030-01-01', to: '2030-01-31' },
    selectedPlatforms: ['adstar', 'pgy', 'juguang'],
    quality: { decisionReady: true, issues: [] }, accounts: {},
    management: {
      accountOverview: {
        totalSpend: 2309902.2, creatorSpend: 263960, adSpend: 2045942.2,
        starAlignedSpend: 403481.73, taskAdSpend: 72805.47,
        outsideTaskAdSpend: 1973136.73, unknownTaskAdSpend: 0,
        taskRoi: 0.2560743457, outsideDirectRoi: null, directRoi: null,
        outsideDirectRoiStatus: 'not_applicable', directRoiStatus: 'not_applicable',
      },
      costs: {},
    },
    pgy: {}, spotlight: { daily: [] }, star: { projects: [], orders: [] }, notes: [],
  };
}

function investmentCards(markup) {
  const match = markup.match(/<div class="xhs-metric-grid xhs-account-metrics">([\s\S]*?)<\/strong><\/div><\/div>/);
  assert.ok(match, 'investment cards are rendered');
  return Object.fromEntries([...match[1].matchAll(/<span>([^<]+)<\/span><strong>([^<]+)(?:<\/strong>|$)/g)]
    .map(item => [item[1], item[2]]));
}

function renderBoth(snapshot) {
  const harness = createHarness(snapshot);
  return [
    ['online', harness.buildXhsMarkup({ platform: 'adstar' })],
    ['export', harness.buildExportReportDocument({ finishedAt: Date.parse('2030-02-01'), storeName: 'Fixture' }).html],
  ];
}

test('online and exported investment cards show restored values, numeric zero, and explicit not-applicable ROI', () => {
  for (const [surface, markup] of renderBoth(fixture())) {
    assert.deepEqual(investmentCards(markup), {
      '总投入': '¥2,309,902.2', '达人花费': '¥263,960', '广告花费': '¥2,045,942.2',
      '星河归因投入': '¥403,481.73', '任务期内广告花费': '¥72,805.47',
      '任务期外广告花费': '¥1,973,136.73', '任务周期未知广告花费': '¥0',
      '任务ROI': '0.26', '任务外直达ROI': '不适用', '直达ROI': '不适用',
    }, surface);
  }
});

test('ROI numbers take precedence over not-applicable metadata, including a genuine zero', () => {
  const snapshot = fixture();
  snapshot.management.accountOverview.outsideDirectRoi = 0;
  snapshot.management.accountOverview.directRoi = 1.234;
  for (const [surface, markup] of renderBoth(snapshot)) {
    const cards = investmentCards(markup);
    assert.equal(cards['任务外直达ROI'], '0.00', surface);
    assert.equal(cards['直达ROI'], '1.23', surface);
  }
});

test('unavailable and legacy ROI remain unknown and explicit overview nulls never fall through', () => {
  const snapshot = fixture();
  const overview = snapshot.management.accountOverview;
  overview.starAlignedSpend = null;
  overview.taskAdSpend = null;
  overview.outsideDirectRoiStatus = 'unavailable';
  delete overview.directRoiStatus;
  snapshot.management.costs = { starTaskAligned: 999, juguangInTask: 888 };
  snapshot.management.outsideDirectResult = { roi: 9 };
  snapshot.management.directResult = { roi: 8 };
  for (const [surface, markup] of renderBoth(snapshot)) {
    const cards = investmentCards(markup);
    assert.equal(cards['星河归因投入'], '—', surface);
    assert.equal(cards['任务期内广告花费'], '—', surface);
    assert.equal(cards['任务外直达ROI'], '—', surface);
    assert.equal(cards['直达ROI'], '—', surface);
  }
});
