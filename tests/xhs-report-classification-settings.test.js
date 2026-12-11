const fs = require('node:fs');
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');

function loadReport(fixture = {}) {
  const source = fs.readFileSync(require.resolve('../web-tool/report.js'), 'utf8');
  const cut = source.indexOf('  window.TaobaoReportExport = Object.freeze({');
  assert.ok(cut > 0, 'report export boundary exists');
  let scheduled = 0;
  const window = {
    addEventListener() {},
    setTimeout() { scheduled += 1; },
    clearTimeout,
    fetch: async () => { throw new Error('unexpected network request'); },
    ...fixture.window,
  };
  window.self = window;
  window.top = window;
  vm.runInNewContext(source.slice(0, cut) + `
    xhsAnalysis = fixture.analysis || { storeId: 'report-store', pgy: {} };
    projectDirectory = fixture.directory || { stores: [] };
    archiveRun = { runId: 'report-fixture', account: { storeId: 'report-store' } };
    if (fixture.bridge) requestBridge = fixture.bridge;
    if (fixture.skipRender) renderXhs = () => {};
    window.inspect = {
      configuration: () => currentXhsStoreClassification(xhsAnalysis),
      options: () => xhsPgyClassificationOptions(xhsAnalysis, xhsAnalysis.pgy),
      markup: () => typeof buildXhsClassificationSettingsMarkup === 'function'
        ? buildXhsClassificationSettingsMarkup(xhsAnalysis) : '',
      schedule: () => scheduleXhsSearchClassification(),
      canEdit: () => canEditXhsClassification(),
      save: (panel, reclassify) => saveXhsClassificationSettings(panel, reclassify),
      run: (force) => runXhsSearchClassification(force),
      replaceAnalysis: (analysis) => { xhsAnalysis = analysis; },
      analysis: () => xhsAnalysis,
      directory: () => projectDirectory,
      correct: (keyword, form) => {
        xhsClassificationCorrectionKeyword = keyword;
        return saveXhsKeywordCorrection(form);
      },
    };
  })();`, {
    window,
    fixture,
    document: {
      documentElement: { classList: { add() {} } },
      getElementById() { return null; },
    },
    location: { search: '?archive=report-fixture', origin: 'https://example.test',
      protocol: 'https:', hostname: 'example.test', ...fixture.location },
    URL, URLSearchParams, AbortController, setTimeout, clearTimeout, console, structuredClone,
  });
  return { ...window.inspect, scheduled: () => scheduled };
}

function config(profileId, brand) {
  return {
    profileId,
    ownBrandTerms: [brand],
    ownProductTerms: [brand + '产品'],
    competitorTerms: [brand + '竞品'],
    revision: 1,
    semantic: { enabled: true },
  };
}

test('report settings prefer its saved configuration over result configuration and store defaults', () => {
  const saved = config('home-furnishing-v1', '当前报告');
  const archived = config('health-supplements-v1', '旧结果');
  const defaults = config('sheba-cat-food-v1', '店铺默认');
  const report = loadReport({
    analysis: { storeId: 'report-store', pgy: {
      classificationConfig: saved,
      searchClassification: { configuration: archived },
    } },
    directory: { stores: [{ id: 'report-store', classification: defaults }] },
  });
  assert.deepEqual(report.configuration(), saved);
});

test('historical report without separately saved settings uses its result configuration', () => {
  const archived = config('health-supplements-v1', '归档店铺');
  const report = loadReport({
    analysis: { storeId: 'report-store', pgy: {
      searchClassification: { configuration: archived },
    } },
    directory: { stores: [{ id: 'report-store', classification: config('sheba-cat-food-v1', '新默认') }] },
  });
  assert.deepEqual(report.configuration(), archived);
});

test('new report settings use only the matching report store default', () => {
  const defaults = config('home-furnishing-v1', '报告店铺');
  const report = loadReport({
    analysis: { storeId: 'report-store', pgy: {} },
    directory: { stores: [
      { id: 'other-store', classification: config('sheba-cat-food-v1', '其他店铺') },
      { id: 'report-store', classification: defaults },
    ] },
  });
  assert.deepEqual(report.configuration(), defaults);
});

test('saving new settings alone does not change the configuration used to display archived classifications', () => {
  const archived = config('home-furnishing-v1', '原品牌');
  const report = loadReport({
    analysis: { storeId: 'report-store', pgy: {
      classificationConfig: config('health-supplements-v1', '新配置'),
      searchKeywordProfile: { id: 'home-furnishing-v1' },
      searchClassification: {
        status: 'complete', engine: { provider: 'qwen' }, configuration: archived, entries: [],
      },
    } },
    directory: { stores: [{ id: 'report-store', classification: config('sheba-cat-food-v1', '新默认') }] },
  });
  const options = report.options();
  assert.equal(options.profileId, archived.profileId);
  assert.deepEqual(options.ownBrandTerms, archived.ownBrandTerms);
  assert.deepEqual(options.ownProductTerms, archived.ownProductTerms);
  assert.deepEqual(options.competitorTerms, archived.competitorTerms);
});

test('legacy assistant-reviewed report remains frozen when current defaults differ', () => {
  const report = loadReport({
    analysis: { storeId: 'report-store', pgy: {
      facts: [{ noteId: 'n' }],
      searchKeywordProfile: { id: 'cross-industry-generic-v1' },
      searchClassification: {
        schema: 'xhsSearchClassificationArchiveV1', schemaVersion: 1,
        status: 'complete', engine: { provider: 'assistant' }, entries: [],
      },
    } },
    directory: { stores: [{ id: 'report-store', classification: config('health-supplements-v1', '新默认') }] },
  });
  report.schedule();
  assert.equal(report.options().profileId, 'cross-industry-generic-v1');
  assert.equal(report.scheduled(), 0);
});

test('Pgy report has collapsible classification settings and separate save and reclassify actions', () => {
  const report = loadReport({
    analysis: { storeId: 'report-store', pgy: { classificationConfig: config('home-furnishing-v1', '报告店铺') } },
    directory: { stores: [{ id: 'report-store', name: '报告店铺' }] },
  });
  const markup = report.markup();
  assert.match(markup, /<details\b[^>]*data-xhs-classification-settings\b/);
  for (const field of ['profileId', 'customIndustry', 'ownBrandTerms', 'ownProductTerms', 'competitorTerms', 'semanticEnabled']) {
    assert.match(markup, new RegExp('data-xhs-classification-field=["\']' + field + '["\']'), field);
  }
  assert.match(markup, /data-xhs-classification-save(?:\s|=|>)/);
  assert.match(markup, /data-xhs-classification-save-run(?:\s|=|>)/);
  assert.match(markup, /保存设置/);
  assert.match(markup, /保存并重新分类/);
});

test('collection setup no longer contains the Pgy classification form', () => {
  const html = fs.readFileSync(require.resolve('../web-tool/report.html'), 'utf8');
  assert.doesNotMatch(html, /pgyClassificationSetup/);
  assert.doesNotMatch(html, /pgyClassificationTemplate|pgyClassificationOwnBrandTerms/);
});

test('starting collection does not require classification configuration persistence', () => {
  const source = fs.readFileSync(require.resolve('../web-tool/task.js'), 'utf8');
  const start = source.indexOf('  async function startCurrentTask()');
  assert.ok(start >= 0, 'one-click collection entry point exists');
  const nextFunction = source.slice(start + 1).search(/\n  (?:async )?function /);
  const startBody = nextFunction < 0 ? source.slice(start) : source.slice(start, start + 1 + nextFunction);
  assert.doesNotMatch(startBody, /persistPgyClassificationBeforeStart\s*\(/);
});

function editFixture(overrides = {}) {
  const configuration = config('home-furnishing-v1', '报告品牌');
  return {
    analysis: { runId: 'analysis-old', storeId: 'report-store', pgy: {
      facts: [{ noteId: 'note-1' }], classificationConfig: configuration,
      searchClassification: {
        schema: 'xhsSearchClassificationArchiveV1', schemaVersion: 1,
        status: 'complete', engine: { provider: 'qwen' }, configuration,
        entries: [{ keyword: '原分类' }],
      },
    } },
    directory: { stores: [{ id: 'report-store', classification: configuration }] },
    location: { protocol: 'http:', hostname: 'localhost' },
    skipRender: true,
    ...overrides,
  };
}

function settingsPanel() {
  const fields = {
    profileId: 'health-supplements-v1', customIndustry: '新行业',
    ownBrandTerms: '新品牌', ownProductTerms: '新产品', competitorTerms: '竞品',
  };
  return { querySelector(selector) {
    const key = selector.match(/="([^"]+)"/)[1];
    return key === 'semanticEnabled' ? { checked: true } : { value: fields[key] };
  } };
}

test('failed settings save preserves report and defaults and never starts reclassification', async () => {
  let classified = 0;
  const fixture = editFixture({
    bridge: async () => { throw new Error('archive save rejected'); },
    window: {
      XhsReportModel: { aggregatePgySearchKeywords: () => ({ keywords: [] }) },
      XhsSearchClassificationClient: { classifyRows: async () => { classified += 1; return {}; } },
    },
  });
  const before = structuredClone({ analysis: fixture.analysis, directory: fixture.directory });
  const report = loadReport(fixture);
  await assert.rejects(report.save(settingsPanel(), true), /archive save rejected/);
  assert.deepEqual(report.analysis(), before.analysis);
  assert.deepEqual(report.directory(), before.directory);
  assert.equal(classified, 0);
});

test('save-only persists current report and store defaults together without changing results or disabling AI', async () => {
  const writes = [];
  const fixture = editFixture({ bridge: async (action, payload) => { writes.push({ action, payload }); } });
  const beforeArchive = structuredClone(fixture.analysis.pgy.searchClassification);
  const report = loadReport(fixture);
  await report.save(settingsPanel(), false);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].action, 'patchXhsSearchClassification');
  assert.equal(writes[0].payload.storeId, 'report-store');
  assert.equal(writes[0].payload.runId, 'report-fixture');
  assert.equal(report.configuration().semantic.enabled, true);
  assert.equal(report.configuration().revision, 2);
  assert.deepEqual(report.analysis().pgy.searchClassification, beforeArchive);
  assert.equal(report.directory().stores[0].classification, report.configuration());
});

test('cloud read-only users cannot save settings or invoke model classification', async () => {
  let calls = 0;
  const report = loadReport(editFixture({
    location: { protocol: 'https:', hostname: 'example.test' },
    bridge: async () => { calls += 1; },
    window: {
      TaobaoCloudSync: { getState: () => ({ permissions: { canWriteDirectory: false, canWriteRuns: false } }) },
      XhsReportModel: { aggregatePgySearchKeywords: () => ({ keywords: [] }) },
      XhsSearchClassificationClient: { classifyRows: async () => { calls += 1; return {}; } },
    },
  }));
  assert.equal(report.canEdit(), false);
  await assert.rejects(report.save(settingsPanel(), true), /权限/);
  await report.run(true);
  assert.equal(calls, 0);
  const controls = report.markup().match(/<(?:input|textarea|select|button)\b[^>]*>/g);
  assert.ok(controls.length > 5);
  assert.ok(controls.every(control => /\bdisabled\b/.test(control)));
});

test('cloud editing fails closed unless both report and directory permissions are explicitly allowed', () => {
  for (const permissions of [undefined, {}, { canWriteRuns: true }, { canWriteDirectory: true }]) {
    const report = loadReport(editFixture({
      location: { protocol: 'https:', hostname: 'example.test' },
      window: { TaobaoCloudSync: { getState: () => ({ permissions }) } },
    }));
    assert.equal(report.canEdit(), false);
  }
  assert.equal(loadReport(editFixture({
    location: { protocol: 'https:', hostname: 'example.test' },
    window: { TaobaoCloudSync: { getState: () => ({ permissions: { canWriteRuns: true, canWriteDirectory: true } }) } },
  })).canEdit(), true);
});

test('a settings save completing after report switch cannot mutate either report configuration', async () => {
  let complete;
  const fixture = editFixture({ bridge: () => new Promise(resolve => { complete = resolve; }) });
  const report = loadReport(fixture);
  const before = structuredClone(fixture.analysis);
  const saving = report.save(settingsPanel(), false);
  const replacement = { runId: 'analysis-new', storeId: 'other-store', pgy: {} };
  report.replaceAnalysis(replacement);
  complete();
  await assert.rejects(saving, /报告已更新/);
  assert.deepEqual(fixture.analysis, before);
  assert.deepEqual(report.analysis(), replacement);
});

test('same-report storage update arriving before save response does not falsely reject saved settings', async () => {
  let complete;
  let submitted;
  const fixture = editFixture({ bridge: (action, payload) => {
    submitted = payload.configuration;
    return new Promise(resolve => { complete = resolve; });
  } });
  const report = loadReport(fixture);
  const saving = report.save(settingsPanel(), false);
  const updated = structuredClone(fixture.analysis);
  updated.pgy.classificationConfig = structuredClone(submitted);
  report.replaceAnalysis(updated);
  complete();
  await saving;
  assert.equal(report.configuration().revision, 2);
  assert.equal(report.configuration().ownBrandTerms[0], '新品牌');
  assert.equal(report.directory().stores[0].classification.revision, 2);
});

test('explicit save-and-reclassify processes archived keywords with newly saved configuration', async () => {
  const writes = [];
  const requests = [];
  const report = loadReport(editFixture({
    bridge: async (action, payload) => { writes.push({ action, payload }); },
    window: {
      XhsReportModel: { aggregatePgySearchKeywords: () => ({ keywords: [{ keyword: '待分类词' }] }) },
      XhsSearchClassificationClient: { classifyRows: async (request) => {
        requests.push(request);
        return { archive: { entries: [{ keyword: '新分类' }], status: 'complete', engine: { provider: 'qwen' } } };
      } },
    },
  }));
  await report.save(settingsPanel(), true);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].force, true);
  assert.equal(requests[0].storeClassification.revision, 2);
  assert.equal(requests[0].storeClassification.semantic.enabled, true);
  assert.equal(requests[0].storeClassification.ownBrandTerms[0], '新品牌');
  assert.equal(writes.length, 2);
  assert.equal(writes[0].action, 'patchXhsSearchClassification');
  assert.equal(writes[0].payload.configuration.revision, 2);
  assert.equal(writes[1].action, 'patchXhsSearchClassification');
  assert.equal(writes[1].payload.archive.configuration.revision, 2);
  assert.equal(report.analysis().pgy.searchClassification.entries[0].keyword, '新分类');
});

test('an old model response cannot replace or persist results after switching reports', async () => {
  let complete;
  let writes = 0;
  const fixture = editFixture({
    bridge: async () => { writes += 1; },
    window: {
      XhsReportModel: { aggregatePgySearchKeywords: () => ({ keywords: [{ keyword: '待分类词' }] }) },
      XhsSearchClassificationClient: { classifyRows: () => new Promise(resolve => { complete = resolve; }) },
    },
  });
  const before = structuredClone(fixture.analysis);
  const report = loadReport(fixture);
  const running = report.run(true);
  const replacement = { runId: 'analysis-new', storeId: 'other-store', pgy: {} };
  report.replaceAnalysis(replacement);
  complete({ archive: { entries: [{ keyword: '过期结果' }] } });
  await running;
  assert.deepEqual(fixture.analysis, before);
  assert.deepEqual(report.analysis(), replacement);
  assert.equal(writes, 0);
});

test('all archived classifications stay unchanged on report open regardless of current defaults', () => {
  for (const provider of ['qwen', 'rules', 'assistant']) {
    const fixture = editFixture();
    fixture.analysis.pgy.searchClassification.engine.provider = provider;
    const report = loadReport(fixture);
    report.schedule();
    assert.equal(report.scheduled(), 0, provider);
  }
});

test('manual correction preserves enabled AI and submits scoped one-topic one-intent override', async () => {
  const writes = [];
  const report = loadReport(editFixture({ bridge: async (action, payload) => { writes.push({ action, payload }); } }));
  const values = { commercialCategory: 'need_pain_point', relevance: 'strong', intent: 'problem_solving', reason: '人工核验' };
  await report.correct('测试搜索词', { elements: { namedItem: key => ({ value: values[key] }) } });
  assert.equal(writes.length, 1);
  assert.equal(writes[0].action, 'patchXhsSearchClassification');
  const configuration = writes[0].payload.configuration;
  assert.equal(configuration.semantic.enabled, true);
  const override = configuration.manualOverrides[0];
  assert.equal(override.scopeKey, 'store:report-store');
  assert.equal(override.normalizedKeyword, '测试搜索词');
  assert.deepEqual(Array.from(override.patch.topicTagIds), ['need_pain_point']);
  assert.deepEqual(Array.from(override.patch.intentIds), ['problem_solving']);
  assert.equal(override.patch.primaryIntentId, 'problem_solving');
});
