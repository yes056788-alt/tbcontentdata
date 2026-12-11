const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
globalThis.XhsSearchClassification = require('../xhs/search-classification');
const clientPromise = import('../web-tool/search-classification-client.js').then(() => globalThis.XhsSearchClassificationClient);

test('local and cloud report pages load the classification core before report code', () => {
  const html = read('web-tool/report-view.html');
  const core = html.indexOf('/xhs-search-classification.js');
  const model = html.indexOf('/xhs-report-model.js');
  const report = html.indexOf('/report.js');
  assert.ok(core >= 0 && model > core && report > model);

  const server = read('web-tool/server.mjs');
  assert.match(server, /['"]\/xhs-search-classification\.js['"][\s\S]*?xhs["'],\s*["']search-classification\.js/);

  const sync = read('cloud-tool/scripts/sync-web-tool.mjs');
  assert.match(sync, /xhs\/search-classification\.js/);
  assert.match(sync, /xhs-search-classification\.js/);
});

test('report classification client defaults to rules without requiring model configuration', async () => {
  const client = await clientPromise;
  let called = false;
  const result = await client.classifyRows({
    rows: [{ keyword: '床垫', commercialCategory: '核心品类词', relevance: '强相关', intent: '品类探索', confidenceScore: 0.9 }],
    profileId: 'home-furnishing-v1', scopeKey: 'store:wiring-rules',
    storeClassification: { profileId: 'home-furnishing-v1', revision: 1 },
    fetchImpl: async () => { called = true; throw new Error('no model configured'); },
  });
  assert.equal(called, false);
  assert.equal(result.archive.engine.provider, 'rules');
  assert.equal(result.rows[0].commercialCategory, '核心品类词');
});

test('enabled report AI uses the shared Qwen endpoint and stores Qwen engine metadata', async () => {
  const client = await clientPromise;
  let requests = 0;
  const result = await client.classifyRows({
    rows: [{ keyword: '测试副作用', commercialCategory: '待确认', relevance: '待确认', intent: '意图不明确', confidenceScore: 0.2 }],
    profileId: 'health-supplements-v1', scopeKey: 'store:wiring-ai', force: true,
    storeClassification: { profileId: 'health-supplements-v1', revision: 1, semantic: { enabled: true } },
    fetchImpl: async (url, init) => {
      requests += 1;
      assert.equal(url, '/api/search-keyword-classifications');
      const body = JSON.parse(init.body);
      return Response.json({
        schema: 'xhsSearchSemanticBatchResponseV1', schemaVersion: 1,
        requestId: body.requestId, provider: 'qwen', model: client.DEFAULT_MODEL,
        classifierVersion: 'xhs-search-hybrid-v1', promptVersion: body.promptVersion,
        taxonomyVersion: body.taxonomyVersion,
        items: [{ itemId: body.items[0].itemId, status: 'classified',
          topicTagIds: ['safety_adverse_effect'], intentIds: ['problem_solving'],
          primaryIntentId: 'problem_solving', relevance: 'strong', confidenceScore: 0.9, rationale: '副作用问题' }],
      }, { headers: { 'X-Qwen-Credential-Version': 'fixture-v1' } });
    },
  });
  assert.equal(requests, 1);
  assert.equal(result.archive.engine.provider, 'qwen');
  assert.equal(result.archive.status, 'complete');
  assert.equal(result.classifiedCount, 1);
});

// Archive-opening semantics and explicit reclassification permissions are covered
// by VM behavior tests in xhs-report-classification-settings.test.js.
