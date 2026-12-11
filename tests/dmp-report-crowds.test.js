const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../web-tool/report.js'), 'utf8');
const definitions = source.match(/const DMP_CROWDS = \[[\s\S]*?\];/)[0];
const functions = source.slice(source.indexOf('  function dmpResultsByRole('), source.indexOf('  function renderDmp()'));
const names = ['淘天内容人群资产', '全店人群资产', '行业类目人群资产', '行业类目购买人群资产', '店铺购买人群资产', '小红书内容人群资产', '小红书进店人群'];
const roles = ['tt', 'store', 'industryCategory', 'industryCategoryPurchase', 'storePurchase', 'xhs', 'xhsVisit'];
for (const legacy of [false, true]) {
  const available = legacy ? ['tt', 'store', 'xhs', 'xhsVisit'] : roles;
  const snapshot = {
    results: Array.from(available).reverse().map(role => ({
      role, crowd: { crowdId: role, coverage: 10 },
      charts: [{ tagName: '年龄', rows: [{ optionName: '18-24岁', rate: 10, optionNum: 1 }] }],
    })),
  };
  if (!legacy) snapshot.requestedRoles = roles;
  const html = vm.runInNewContext(definitions + functions + '\nbuildDmpMarkup()', {
    reportData: { dmp: snapshot }, sectionHasData: () => true, escapeHtml: String, asNumber: Number,
  });
  assert.ok(html.includes(available.length + '/7 已读取'));
  assert.deepEqual(Array.from(html.matchAll(/<th><i class="dmp-crowd-dot"[^>]*><\/i>([^<]+)<\/th>/g), m => m[1]), [...names, ...names]);
  assert.equal((html.match(/class="dmp-data-cell empty-cell">—/g) || []).length, legacy ? 3 : 0);
  assert.equal(html.includes('旧记录未采集此人群，请重新取数'), legacy);
  assert.ok(html.includes('colspan="8"'));
}
