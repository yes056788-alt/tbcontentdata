const assert = require('node:assert/strict');
const test = require('node:test');

const RANGE = { from: '2030-01-01', to: '2030-01-03', timezone: 'Asia/Shanghai' };

function merge(accounts, adstar) {
  const { mergeCollections } = require('../xhs/multi-account');
  return mergeCollections({
    accounts, adstar, selectedPlatforms: adstar ? ['pgy', 'juguang', 'adstar'] : ['pgy', 'juguang'],
  });
}

function note(noteId = 'note-1', bizId = 'cooperation-1', cooperation = 100) {
  return {
    noteId, bizId, sourceKey: bizId, publishDate: '2030-01-02',
    costs: { cooperation, platformFee: cooperation / 10, total: cooperation * 1.1 },
    metrics: { impressions: 1000, reads: 100, interactions: 10 },
  };
}

function pgy(brandUserId, notes) {
  return {
    schemaVersion: 1, platform: 'pgy', status: 'complete',
    schemaValid: true, paginationComplete: true, reconciled: true, truncated: false,
    dateRange: { ...RANGE }, collectionScope: 'all_available',
    identity: { brandUserId, brandUserName: '虚构品牌 ' + brandUserId },
    notes, warnings: [], errors: [],
    reconciliation: {
      reconciled: true, expectedCount: notes.length, receivedCount: notes.length,
      uniqueCount: notes.length, duplicateCount: 0,
      cooperationCost: notes.reduce((sum, item) => sum + item.costs.cooperation, 0),
      platformFee: notes.reduce((sum, item) => sum + item.costs.platformFee, 0), issues: [],
    },
  };
}

function daily(noteId = 'note-1', fee = 30, time = '2030-01-02') {
  return {
    noteId, dimensions: { time, marketingTarget: 4, placementType: 'feed', deliveryMode: 1 },
    metrics: { fee, impression: 1000, click: 100 },
  };
}

function juguang(advertiserId, dailyRows) {
  const total = dailyRows.reduce((sum, row) => sum + row.metrics.fee, 0);
  return {
    schemaVersion: 1, platform: 'juguang', status: 'complete',
    schemaValid: true, paginationComplete: true, reconciled: true, truncated: false,
    dateRange: { ...RANGE }, warnings: [], errors: [],
    accounts: [{
      account: { advertiserId, accountType: 602, vSellerId: 'seller-' + advertiserId },
      status: 'complete', accountSpend: total, dailyRows,
      summaryRows: dailyRows.map((row) => ({ noteId: row.noteId, dimensions: {}, metrics: { ...row.metrics } })),
      reconciliation: { reconciled: true, accountSpend: total, dailySpend: total, summarySpend: total, issues: [] },
    }],
  };
}

function login(id, platforms) {
  return { account: { id, label: '虚构登录 ' + id }, platforms };
}

function rows(result) {
  return result.platforms.juguang.accounts.flatMap((item) => item.dailyRows);
}

test('independent login accounts retain all cooperation and advertising amounts', () => {
  const result = merge([
    login('login-a', { pgy: pgy('brand-a', [note('note-a', 'biz-a', 100)]), juguang: juguang(1001, [daily('note-a', 30)]) }),
    login('login-b', { pgy: pgy('brand-b', [note('note-b', 'biz-b', 200)]), juguang: juguang(1002, [daily('note-b', 50)]) }),
  ]);
  assert.equal(result.platforms.pgy.status, 'complete');
  assert.equal(result.platforms.juguang.status, 'complete');
  assert.equal(result.platforms.pgy.notes.reduce((sum, item) => sum + item.costs.cooperation, 0), 300);
  assert.equal(rows(result).reduce((sum, item) => sum + item.metrics.fee, 0), 80);
  assert.deepEqual(result.sourceAccounts.map((account) => account.id), ['login-a', 'login-b']);
  assert.deepEqual(result.sourceAccounts.map((account) => account.label), ['虚构登录 login-a', '虚构登录 login-b']);
});

test('shared actual advertising account is counted once and records both login sources', () => {
  const result = merge([
    login('login-a', { pgy: pgy('brand-a', []), juguang: juguang(1001, [daily('note-1', 30)]) }),
    login('login-b', { pgy: pgy('brand-b', []), juguang: juguang(1001, [daily('note-1', 30)]) }),
  ]);
  assert.equal(result.platforms.juguang.status, 'complete');
  assert.equal(rows(result).length, 1);
  assert.equal(rows(result)[0].metrics.fee, 30);
  assert.deepEqual([...rows(result)[0].sourceAccountIds].sort(), ['login-a', 'login-b']);
});

test('same advertising note on different dates or different advertisers is not deduplicated', () => {
  const result = merge([
    login('login-a', { pgy: pgy('brand-a', []), juguang: juguang(1001, [daily('note-1', 30, '2030-01-01'), daily('note-1', 40, '2030-01-02')]) }),
    login('login-b', { pgy: pgy('brand-b', []), juguang: juguang(1002, [daily('note-1', 50, '2030-01-01')]) }),
  ]);
  assert.equal(rows(result).length, 3);
  assert.equal(rows(result).reduce((sum, item) => sum + item.metrics.fee, 0), 120);
});

test('same note with independent cooperation businesses retains both costs', () => {
  const result = merge([
    login('login-a', { pgy: pgy('brand-shared', [note('note-1', 'biz-a', 100)]), juguang: juguang(1001, []) }),
    login('login-b', { pgy: pgy('brand-shared', [note('note-1', 'biz-b', 200)]), juguang: juguang(1002, []) }),
  ]);
  assert.equal(result.platforms.pgy.status, 'complete');
  assert.equal(result.platforms.pgy.notes.length, 2);
  assert.equal(result.platforms.pgy.notes.reduce((sum, item) => sum + item.costs.cooperation, 0), 300);
});

test('shared Pgy brand identity and cooperation business are counted once with source provenance', () => {
  const result = merge([
    login('login-a', { pgy: pgy('brand-shared', [note()]), juguang: juguang(1001, []) }),
    login('login-b', { pgy: pgy('brand-shared', [note()]), juguang: juguang(1002, []) }),
  ]);
  assert.equal(result.platforms.pgy.status, 'complete');
  assert.equal(result.platforms.pgy.notes.length, 1);
  assert.equal(result.platforms.pgy.notes[0].costs.cooperation, 100);
  assert.deepEqual([...result.platforms.pgy.notes[0].sourceAccountIds].sort(), ['login-a', 'login-b']);
});

test('missing real Pgy brand identity cannot be declared a complete multi-account merge', () => {
  const unidentified = pgy('', [note()]);
  delete unidentified.identity.brandUserId;
  const result = merge([
    login('login-a', { pgy: unidentified, juguang: juguang(1001, []) }),
    login('login-b', { pgy: pgy('brand-b', [note()]), juguang: juguang(1002, []) }),
  ]);
  assert.equal(result.platforms.pgy.status, 'partial');
});

test('missing actual advertising identity cannot be declared a complete merge', () => {
  const unidentified = juguang(1001, [daily()]);
  unidentified.accounts[0].account = {};
  const result = merge([
    login('login-a', { pgy: pgy('brand-a', []), juguang: unidentified }),
    login('login-b', { pgy: pgy('brand-b', []), juguang: juguang(1002, [daily()]) }),
  ]);
  assert.equal(result.platforms.juguang.status, 'partial');
});

test('cooperation without a business identifier remains incomplete instead of assuming unique cost', () => {
  const unidentified = note();
  delete unidentified.bizId;
  delete unidentified.sourceKey;
  const result = merge([
    login('login-a', { pgy: pgy('brand-shared', [unidentified]), juguang: juguang(1001, []) }),
    login('login-b', { pgy: pgy('brand-shared', [note()]), juguang: juguang(1002, []) }),
  ]);
  assert.equal(result.platforms.pgy.status, 'partial');
});

test('a selected platform missing from one login is incomplete rather than verified empty', () => {
  const result = merge([
    login('login-a', { pgy: pgy('brand-a', [note()]), juguang: juguang(1001, [daily()]) }),
    login('login-b', { pgy: pgy('brand-b', []) }),
  ]);
  assert.equal(result.platforms.juguang.status, 'partial');
  assert.equal(rows(result).length, 1);
  assert.notEqual(result.sourceAccounts.find((account) => account.id === 'login-b').platforms.juguang.status, 'complete');
});

test('collector fallback note ID is not a verified cooperation business identity', () => {
  const unidentified = note();
  delete unidentified.bizId;
  unidentified.sourceKey = unidentified.noteId;
  const result = merge([login('login-a', { pgy: pgy('brand-shared', [unidentified]) })]);
  assert.equal(result.platforms.pgy.status, 'partial');
});

test('conflicting duplicate Pgy cooperation amounts mark merged data partial', () => {
  const result = merge([
    login('login-a', { pgy: pgy('brand-shared', [note('note-1', 'biz-1', 100)]), juguang: juguang(1001, []) }),
    login('login-b', { pgy: pgy('brand-shared', [note('note-1', 'biz-1', 200)]), juguang: juguang(1002, []) }),
  ]);
  assert.equal(result.platforms.pgy.status, 'partial');
});

test('conflicting duplicate advertising spend marks merged data partial', () => {
  const result = merge([
    login('login-a', { pgy: pgy('brand-a', []), juguang: juguang(1001, [daily('note-1', 30)]) }),
    login('login-b', { pgy: pgy('brand-b', []), juguang: juguang(1001, [daily('note-1', 40)]) }),
  ]);
  assert.equal(result.platforms.juguang.status, 'partial');
});

test('failed account keeps successful facts and per-login failure state without claiming completion', () => {
  const result = merge([
    login('login-a', { pgy: pgy('brand-a', [note()]), juguang: juguang(1001, [daily()]) }),
    login('login-b', {
      pgy: { status: 'failed', notes: [], errors: [{ code: 'login_failed' }] },
      juguang: { status: 'failed', accounts: [], errors: [{ code: 'login_failed' }] },
    }),
  ]);
  assert.equal(result.platforms.pgy.status, 'partial');
  assert.equal(result.platforms.juguang.status, 'partial');
  assert.equal(result.platforms.pgy.notes.length, 1);
  assert.equal(rows(result).length, 1);
  assert.equal(result.sourceAccounts.find((account) => account.id === 'login-a').platforms.pgy.status, 'complete');
  assert.equal(result.sourceAccounts.find((account) => account.id === 'login-b').platforms.juguang.status, 'failed');
});

test('retry of the same login account replaces its earlier collection rather than accumulating', () => {
  const result = merge([
    login('login-a', { pgy: pgy('brand-a', [note('old-note', 'old-biz', 100)]), juguang: juguang(1001, [daily('old-note', 30)]) }),
    login('login-a', { pgy: pgy('brand-a', [note('new-note', 'new-biz', 200)]), juguang: juguang(1001, [daily('new-note', 50)]) }),
  ]);
  assert.equal(result.sourceAccounts.length, 1);
  assert.deepEqual(result.platforms.pgy.notes.map((item) => item.noteId), ['new-note']);
  assert.deepEqual(rows(result).map((item) => item.noteId), ['new-note']);
  assert.equal(rows(result)[0].metrics.fee, 50);
});

test('one Star collection passes through unchanged and no collection inputs are mutated', () => {
  const adstar = {
    platform: 'adstar', status: 'complete', dateRange: { ...RANGE },
    store: { metrics: { gmv: 12345 }, notes: [{ noteId: 'note-1', metrics: { gmv: 456 } }] },
    projects: [{ projectId: 'project-1', metrics: { gmv: 456 } }],
  };
  const accounts = [
    login('login-a', { pgy: pgy('brand-a', [note()]), juguang: juguang(1001, [daily()]) }),
    login('login-b', { pgy: pgy('brand-b', [note()]), juguang: juguang(1002, [daily()]) }),
  ];
  const before = structuredClone({ accounts, adstar });
  const result = merge(accounts, adstar);
  assert.deepEqual(result.platforms.adstar, before.adstar);
  assert.deepEqual({ accounts, adstar }, before);
});
