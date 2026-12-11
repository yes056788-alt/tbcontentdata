const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const read = file => fs.readFileSync(path.join(__dirname, file), 'utf8');
const source = read('../background.js');
const matcher = source.slice(source.indexOf('      function normalizedCrowdName'), source.indexOf('      function rememberCrowd'));
const name = '行业类目购买人群资产';
const short = { id: '55721688', crowdName: name + '_15日', coverage: '8100万' };
function select(crowds) {
  return vm.runInNewContext(matcher + '\ncrowdForRequestedName(name, true)', { name, currentCrowds: crowds, crowdNameOf: c => c.crowdName });
}
test('defaults to 30 days and switches to the exact 15-day pack above 100 million', () => {
  for (const base of [name, name + '_30日']) {
    const normal = { id: '30', crowdName: base, coverage: '1亿' };
    assert.equal(select([short, normal]), normal);
    for (const coverage of [100000001, '1.01亿人', '10,001万', '1亿+']) {
      assert.equal(select([{...normal, coverage}, short]), short);
    }
  }
  assert.equal(select([short]), short);
  assert.equal(select([short, {...short, id: 'duplicate'}]), null);
  assert.equal(select([{...short, crowdName: name + '_15日_排除购买'}]), null);
});
test('shows the complete package name in summary, asset diagram, quality, consumer and age tables', () => {
  const renderer = read('../web-tool/report.js');
  const defs = renderer.match(/const DMP_CROWDS = \[[\s\S]*?\];/)[0];
  const methods = renderer.slice(renderer.indexOf('  function dmpResultsByRole()'), renderer.indexOf('  function renderDmp()'));
  const reportData = {dmp:{requestedRoles:['industryCategoryPurchase'],
    results:[{role:'industryCategoryPurchase',crowd:{crowdId:short.id,crowdName:name,coverage:100},charts:[]}],
    ensureResults:[{crowdId:short.id,actualName:short.crowdName}]}};
  const html = vm.runInNewContext(defs + methods + '\nbuildDmpMarkup()', {reportData,options:{},sectionHasData:()=>true,asNumber:Number,escapeHtml:String});
  assert.equal(html.split(short.crowdName).length - 1, 5);
  assert.ok(html.includes('跨周期比值仅供参考'));
});
