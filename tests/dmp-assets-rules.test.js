const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const rules = require('../dmp-assets-rules.js');

function read(relPath) {
  return fs.readFileSync(path.join(__dirname, '..', relPath), 'utf8');
}

function makeFixtureTagDefs() {
  return {
    224472: {
      tagName: '类目行为人群',
      optionGroups: [{ id: 171470 }, { id: 171471 }, { id: 171472 }, { id: 171475 }, { id: 171476 }, { id: 171480 }, { id: 171481 }],
      options: [
        { optionGroupId: 171470, optionValue: '50008165', optionName: '童装/婴儿装/亲子装' },
        { optionGroupId: 171470, optionValue: '50010728', optionName: '运动/瑜伽/健身' },
      ],
    },
    313145: {
      tagName: '店铺行为人群',
      optionGroups: [{ id: 465049 }, { id: 465050 }, { id: 465052 }, { id: 465053 }, { id: 465054 }, { id: 465055 }, { id: 465057 }, { id: 465058 }, { id: 465062 }, { id: 465063 }],
      options: [{ optionGroupId: 465049, optionValue: '998877', optionName: '测试旗舰店' }],
    },
    234621: {
      tagName: '淘宝内容行为人群',
      optionGroups: [{ id: 203256 }, { id: 189653 }, { id: 189655 }, { id: 189887 }, { id: 189654 }, { id: 189657 }, { id: 189658 }],
      options: [{ optionGroupId: 203256, optionValue: 'v-shop', optionName: '测试旗舰店' }],
    },
    261680: {
      tagName: '万相台无界版回流再营销',
      optionGroups: [{ id: 241023 }, { id: 241024 }, { id: 241025 }, { id: 241831 }, { id: 241027 }, { id: 241028 }, { id: 241036 }, { id: 241037 }],
      options: [{ optionGroupId: 241023, optionValue: 'ad-shop', optionName: '测试旗舰店' }],
    },
    295620: {
      tagName: '淘宝种草回流人群_升级版',
      optionGroups: [{ id: 367493 }, { id: 367494 }, { id: 367495 }, { id: 367496 }, { id: 367497 }, { id: 367498 }, { id: 367500 }, { id: 368585 }, { id: 368586 }],
      options: [
        { optionGroupId: 367493, optionValue: 'xhs-shop', optionName: '测试旗舰店' },
        { optionGroupId: 367494, optionValue: 'OneBP项目', optionName: '星河平台（新版）' },
        { optionGroupId: 367496, optionValue: '种草自选', optionName: '种草自选' },
        { optionGroupId: 367497, optionValue: '小红书种草', optionName: '小红书种草' },
        { optionGroupId: 367500, optionValue: '种草', optionName: '种草' },
        { optionGroupId: 367500, optionValue: '进店', optionName: '进店' },
      ],
    },
  };
}

function makeFixtureShopsAndAssets(defs) {
  const api = { name: '测试旗舰店', shopId: '998877' };
  const shops = {
    store: rules.currentShopFromTag(api, defs[313145], 465049, true),
    video: rules.currentShopFromTag(api, defs[234621], 203256, false),
    ads: rules.currentShopFromTag(api, defs[261680], 241023, false),
    xhs: rules.currentShopFromTag(api, defs[295620], 367493, false),
  };
  const assets = {
    projects: [rules.option('p1', '星河项目A')],
    self: [rules.option('v1', '自制视频1')],
    business: [rules.option('v2', '达人视频1')],
    short: true,
    xhsTag: defs[295620],
  };
  return { shops, assets };
}

test('coverageWindow switches to 15 days above 100 million and keeps 30 days at or below', () => {
  assert.equal(rules.coverageWindow({ coverage: 100000000 }), 30);
  assert.equal(rules.coverageWindow({ coverage: '88,000,000' }), 30);
  assert.equal(rules.coverageWindow({ coverage: 100000001 }), 15);
  assert.equal(rules.coverageWindow({ hintDataSecurityInfo: '大于 1 亿' }), 15);
  assert.equal(rules.coverageWindow({ hintDataSecurityInfo: '1亿+人' }), 15);
  assert.throws(() => rules.coverageWindow({ coverage: 100000000, hintDataSecurity: true, hintDataSecurityInfo: '约1亿左右' }));
});

test('buildRules generates 7 asset crowds with 15-day downgrade for first 5 and 30-day fixed for XHS', () => {
  const defs = makeFixtureTagDefs();
  const { shops, assets } = makeFixtureShopsAndAssets(defs);
  const category = rules.option('50008165', '童装/婴儿装/亲子装');

  const rows15 = rules.buildRules(category, 15, shops, assets);
  assert.equal(rows15.length, 7);
  assert.deepEqual(rows15.map((row) => [row.role, row.name, row.days]), [
    ['industryCategory', '行业类目人群资产_15日', 15],
    ['industryCategoryPurchase', '行业类目购买人群资产_15日', 15],
    ['store', '全店人群资产_15日', 15],
    ['storePurchase', '店铺购买人群资产_15日', 15],
    ['tt', '淘天内容人群资产_15日', 15],
    ['xhs', '小红书内容人群资产', 30],
    ['xhsVisit', '小红书进店人群', 30],
  ]);
  assert.ok(rows15.every((row) => row.tree && row.issues.length === 0));
  assert.doesNotThrow(() => rules.validateFields(rows15, defs));

  const badDefs = { ...defs, 224472: { ...defs[224472], optionGroups: [] } };
  assert.throws(() => rules.validateFields(rows15, badDefs), /字段发生变化/);
});

test('buildRules gracefully skips 2 industry crowds when category is unconfigured and collects remaining 5', () => {
  const defs = makeFixtureTagDefs();
  const { shops, assets } = makeFixtureShopsAndAssets(defs);

  const rows = rules.buildRules(null, 30, shops, assets, {
    categoryMissingReason: '未配置达摩盘行业类目，请在一键取数页配置。',
  });
  assert.equal(rows.length, 7);
  assert.equal(rows[0].tree, null);
  assert.equal(rows[1].tree, null);
  assert.match(rows[0].issues[0], /未配置达摩盘行业类目/);
  assert.ok(rows.slice(2).every((row) => row.tree && row.issues.length === 0));

  const withoutXhs = rules.buildRules(null, 30, shops, assets, { includeXiaohongshu: false });
  assert.deepEqual(withoutXhs.map((row) => row.role), [
    'industryCategory', 'industryCategoryPurchase', 'store', 'storePurchase', 'tt',
  ]);
});

test('resolveCategoryChoice and filterCategories support ID, name, datalist label, unique keyword and ambiguity guard', () => {
  const categories = [
    { value: '50008165', name: '童装/婴儿装/亲子装' },
    { value: '50010728', name: '运动/瑜伽/健身' },
    { value: '50010729', name: '运动服/休闲服装' },
  ];
  assert.equal(rules.filterCategories(categories, '婴儿 亲子').length, 1);
  assert.equal(rules.resolveCategoryChoice(categories, { value: '50008165', name: '' }).category.name, '童装/婴儿装/亲子装');
  assert.equal(rules.resolveCategoryChoice(categories, { value: '', name: '童装/婴儿装/亲子装' }).category.value, '50008165');
  assert.equal(rules.resolveCategoryChoice(categories, { value: '', name: '童装/婴儿装/亲子装 (50008165)' }).category.value, '50008165');
  assert.equal(rules.resolveCategoryChoice(categories, { value: '', name: '50010728' }).category.name, '运动/瑜伽/健身');
  assert.equal(rules.resolveCategoryChoice(categories, { value: '', name: '婴儿 亲子' }).category.value, '50008165');
  assert.equal(rules.resolveCategoryChoice(categories, { value: '', name: '运动' }).category, null);
  assert.match(rules.resolveCategoryChoice(categories, { value: '', name: '运动' }).issue, /匹配到 2 个达摩盘类目/);
  assert.equal(rules.resolveCategoryChoice(categories, null).category, null);
  assert.match(rules.resolveCategoryChoice(categories, { value: '999999', name: '不存在' }).issue, /未找到账号库设置的行业类目/);
});

test('normalizePortraitChart converts 0-1 rates into 0-100 percentages compatible with report.js', () => {
  const chart = rules.normalizePortraitChart(
    { id: 101, tagName: '消费能力等级' },
    {
      chartDataFull: [
        { optionName: 'L5', optionValue: '5', optionNum: '1200', rate: 0.25678, tgi: 132 },
        { optionName: 'L1', optionValue: '1', optionNum: '800', rate: '0.1', tgi: 85 },
      ],
    },
    '消费能力等级'
  );
  assert.equal(chart.tagId, 101);
  assert.equal(chart.tagName, '消费能力等级');
  assert.deepEqual(chart.rows, [
    { optionName: 'L5', optionValue: '5', optionNum: 1200, rate: 25.68, tgi: 132 },
    { optionName: 'L1', optionValue: '1', optionNum: 800, rate: 10, tgi: 85 },
  ]);
});

test('report.js renders real-time rule snapshots with friendly subtitle and explicit missing category reason', () => {
  const source = read('web-tool/report.js');
  const definitions = source.match(/const DMP_CROWDS = \[[\s\S]*?\];/)[0];
  const functions = source.slice(source.indexOf('  function dmpResultsByRole('), source.indexOf('  function renderDmp()'));
  const snapshot = {
    mode: 'rule-assets',
    requestedRoles: ['industryCategory', 'industryCategoryPurchase', 'store', 'storePurchase', 'tt', 'xhs', 'xhsVisit'],
    missingReasonByRole: {
      industryCategory: '未配置达摩盘行业类目，请补充后重新取数',
      industryCategoryPurchase: '未配置达摩盘行业类目，请补充后重新取数',
    },
    results: [
      {
        role: 'store',
        crowd: { crowdId: 'rule:store:30d', crowdName: '全店人群资产', coverage: 12345, days: 30 },
        charts: [{ tagName: '年龄', rows: [{ optionName: '25-29岁', rate: 30, optionNum: 3700 }] }],
      },
    ],
    ensureResults: [
      { crowdId: 'rule:store:30d', actualName: '全店人群资产' },
    ],
  };
  const html = vm.runInNewContext(definitions + functions + '\nbuildDmpMarkup()', {
    reportData: { dmp: snapshot },
    sectionHasData: () => true,
    escapeHtml: String,
    asNumber: Number,
  });
  assert.ok(html.includes('实时规则 · 近 30 日'));
  assert.ok(!html.includes('ID rule:store:30d'));
  assert.ok(html.includes('未配置达摩盘行业类目，请补充后重新取数'));
});

test('background, bridge, account library, task page, cloud sync and packager are wired to store dmpCategory', () => {
  const background = read('background.js');
  const dmpFn = background.slice(
    background.indexOf('async function runBusinessDefenseDmp(options)'),
    background.indexOf('async function runBusinessDefenseAutoCollect(options)')
  );
  assert.ok(dmpFn.includes("files: ['dmp-assets-rules.js']"));
  assert.ok(dmpFn.includes('collectSevenAssetCrowds'));
  assert.ok(!dmpFn.includes('runDmpCrowdPresetAction'));
  assert.ok(!background.includes('DMP_LIST_CATEGORIES'));

  const bridge = read('web-tool-bridge.js');
  assert.ok(bridge.includes("'dmpRuleAssetsV1'"));
  assert.ok(bridge.includes('sanitizeStoreDmpCategory'));
  assert.ok(!bridge.includes("action === 'listDmpCategories'"));

  const accountsHtml = read('web-tool/accounts.html');
  const accountsJs = read('web-tool/accounts.js');
  assert.ok(accountsHtml.includes('id="storeDmpCategory"'));
  assert.ok(accountsJs.includes('parseStoreDmpCategoryInput'));
  assert.ok(accountsJs.includes('store.dmpCategory'));

  const reportHtml = read('web-tool/report.html');
  const taskJs = read('web-tool/task.js');
  assert.ok(reportHtml.includes('id="dmpCategoryStatus"'));
  assert.ok(!reportHtml.includes('id="syncDmpCategoriesBtn"'));
  assert.ok(taskJs.includes('dmpCategory: platforms.includes(\'dmp\') && store.dmpCategory'));

  assert.ok(read('web-tool/cloud-sync.js').includes('sanitizeStoreDmpCategory'));
  assert.ok(read('cloud-tool/app/server/directory.ts').includes('sanitizeStoreDmpCategory'));
  assert.ok(read('cloud-tool/scripts/sync-web-tool.mjs').includes('"dmp-assets-rules.js"'));
});
