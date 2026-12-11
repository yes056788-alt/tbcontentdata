const assert = require('node:assert/strict');
const test = require('node:test');
const { reconcileStarCostMatching } = require('../xhs/analysis');

function fixture() {
  return {
    dateRange: { from: '2026-08-01', to: '2026-09-18' },
    selectedPlatforms: ['pgy', 'juguang', 'adstar'],
    pgy: { coverage: 'complete', facts: [{ noteId: 'n', sourceKey: 'c', costs: { cooperation: 100, platformFee: 10 } }] },
    notes: [{ noteId: 'n', task: { orderIds: ['o'], projectIds: ['p'] }, juguang: { alignmentCoverage: 'complete' } }],
    spotlight: { daily: [
      { noteId: 'n', date: '2026-08-02', spend: 30, taskStatus: 'in_task', marketingObjective: 'product_seeding' },
      { noteId: 'n', date: '2026-08-03', spend: 20, taskStatus: 'out_of_task', marketingObjective: 'product_seeding' },
      { noteId: 'other', date: '2026-08-03', spend: 70, taskStatus: 'no_task', marketingObjective: 'product_seeding' },
      { noteId: 'n', date: '2026-07-01', spend: 999, taskStatus: 'in_task', marketingObjective: 'direct' },
    ] },
    star: { coverage: 'complete', orders: [{ id: 'o', projectId: 'p' }], projects: [{ id: 'p' }],
      store: { metrics: { gmv: 320, seededProductGmv: 80 } }, taskSummary: { gmv: 80 } },
    quality: { decisionReady: true, issues: [] },
    management: {
      costs: { partnership: 50, juguang: 120, total: 170, starTaskAligned: null },
      accountOverview: { totalSpend: 170, creatorSpend: 50, adSpend: 120, starAlignedSpend: null,
        taskAdSpend: null, outsideTaskAdSpend: null, unknownTaskAdSpend: null, taskRoi: null,
        directRoi: null, outsideDirectRoi: null },
      starTaskResult: { gmv: 80, roi: null, metrics: { storeVisitUv: 10, visitCost: null } },
      storeResult: { gmv: 320, roi: null }, directResult: null, outsideDirectResult: null,
    },
  };
}

test('reconciles all overview cards from full account ads and note-matched Star costs', () => {
  const input = fixture(), before = structuredClone(input), s = reconcileStarCostMatching(input), m = s.management;
  assert.deepEqual(input, before);
  assert.deepEqual(m.accountOverview, {
    totalSpend: 170, creatorSpend: 50, adSpend: 120, starAlignedSpend: 160,
    taskAdSpend: 30, outsideTaskAdSpend: 90, unknownTaskAdSpend: 0, taskRoi: 0.5,
    directRoi: null, outsideDirectRoi: null, directRoiStatus: 'not_applicable', outsideDirectRoiStatus: 'not_applicable',
  });
  assert.equal(m.costs.starTaskAligned, s.star.store.costs.total);
  assert.equal(m.starTaskResult.roi, s.star.taskSummary.roi);
  assert.equal(m.storeResult.roi, s.star.store.storeRoi);
  assert.equal(m.starTaskResult.metrics.visitCost, 16);
  assert.equal(m.costs.juguangInTask + m.costs.juguangOutsideTask + m.costs.juguangUnknownTask, m.costs.juguang);
  assert.equal(m.directResult.spend, 0);
  assert.equal(m.directResult.gmv, null);
  assert.deepEqual(reconcileStarCostMatching(s), s);
});

test('direct ROI uses only direct spend and includes no-task rows in outside-direct ROI', () => {
  const input = fixture();
  Object.assign(input.spotlight.daily[2], { marketingObjective: 'direct', conversion: { observable: true, gmv: 140, orders: 2, storeVisits: 4 } });
  const m = reconcileStarCostMatching(input).management;
  assert.equal(m.accountOverview.directRoi, 2);
  assert.equal(m.accountOverview.outsideDirectRoi, 2);
  assert.equal(m.accountOverview.directRoiStatus, 'available');
  assert.equal(m.costs.outsideDirect, 70);
});

test('unobservable conversions and unknown objectives remain unavailable, not zero or not-applicable', () => {
  for (const row of [
    { marketingObjective: 'direct', conversion: { observable: false } },
    { marketingObjective: 'direct', conversion: { observable: true, gmv: null } },
    { marketingObjective: 'unknown' },
  ]) {
    const input = fixture(); Object.assign(input.spotlight.daily[2], row);
    const o = reconcileStarCostMatching(input).management.accountOverview;
    assert.equal(o.directRoi, null); assert.equal(o.directRoiStatus, 'unavailable');
    assert.equal(o.outsideDirectRoi, null); assert.equal(o.outsideDirectRoiStatus, 'unavailable');
  }
});

test('partial or unselected Juguang and omitted detail never invent a complete account overview', () => {
  const changes = [
    s => { s.management.costs.juguang = null; s.quality.issues.push({ platform: 'juguang', severity: 'critical' }); },
    s => { s.selectedPlatforms = ['pgy', 'adstar']; s.management.costs.juguang = null; },
    s => { s.spotlight.dailyOmitted = true; },
    s => { s.spotlight.daily[0].spend = null; },
    s => { s.spotlight.dailyCount = 999; },
    s => { s.spotlight.daily = []; },
    s => { s.spotlight.daily.pop(); s.spotlight.daily.pop(); },
    s => { s.dateRange = {}; },
  ];
  for (const change of changes) {
    const s = fixture(); change(s);
    const o = reconcileStarCostMatching(s).management.accountOverview;
    assert.equal(o.taskAdSpend, null); assert.equal(o.directRoi, null);
    assert.notEqual(o.directRoiStatus, 'not_applicable');
  }
});

test('unknown task dates preserve their spend and do not claim an outside-direct denominator', () => {
  const s = fixture(); s.spotlight.daily[2].taskStatus = 'unknown';
  s.spotlight.daily[2].marketingObjective = 'direct';
  s.spotlight.daily[2].conversion = { observable: true, gmv: 140 };
  const m = reconcileStarCostMatching(s).management;
  assert.equal(m.accountOverview.unknownTaskAdSpend, 70);
  assert.equal(m.accountOverview.directRoi, 2);
  assert.equal(m.accountOverview.outsideDirectRoi, null);
  assert.equal(m.accountOverview.outsideDirectRoiStatus, 'unavailable');
});
