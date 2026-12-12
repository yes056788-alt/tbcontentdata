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
      charts: [
        { tagName: '年龄', rows: [{ optionName: '18-24岁', rate: 10, optionNum: 1 }] },
        { tagName: '消费能力等级', rows: [
          { optionName: 'L5', rate: roles.indexOf(role) },
          { optionName: 'L4', rate: 20 }, { optionName: 'L3', rate: 70 - roles.indexOf(role) },
          { optionName: 'L2', rate: 5 }, { optionName: 'L1', rate: 5 },
        ] },
      ],
    })),
  };
  if (!legacy) snapshot.requestedRoles = roles;
  const html = vm.runInNewContext(definitions + functions + '\nbuildDmpMarkup()', {
    reportData: { dmp: snapshot }, sectionHasData: () => true, escapeHtml: String, asNumber: Number,
  });
  assert.ok(html.includes(available.length + '/7 已读取'));
  assert.deepEqual(Array.from(html.matchAll(/<th><i class="dmp-crowd-dot"[^>]*><\/i>([^<]+)<\/th>/g), m => m[1]), names);
  assert.ok(html.includes('七类人群资产购买力层级对比（占比）'));
  assert.ok(!html.includes('<h3>消费能力等级</h3>'));
  const qualityOrder = ['industryCategory', 'industryCategoryPurchase', 'store', 'storePurchase', 'tt', 'xhs', 'xhsVisit'];
  function readQualityRow(label) {
    const row = html.split('<th scope="row">' + label + '</th>')[1].split('</tr>')[0];
    return Array.from(row.matchAll(/<td>(.*?)<\/td>/g), match => match[1].replace(/<[^>]+>/g, ''));
  }
  assert.deepEqual(readQualityRow('L5'), qualityOrder.map(role => available.includes(role) ? roles.indexOf(role) + '%' : '—'));
  assert.deepEqual(readQualityRow('质量分 L45/L12'), qualityOrder.map(role => available.includes(role) ? ((20 + roles.indexOf(role)) / 10).toFixed(2) : '—'));
  assert.equal((html.match(/class="dmp-data-cell empty-cell">—/g) || []).length, legacy ? 3 : 0);
  assert.equal(html.includes('旧记录未采集此人群，请重新取数'), legacy);
}
