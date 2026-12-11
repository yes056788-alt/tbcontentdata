const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('report exposes a single-label keyword correction dialog', () => {
  const html = read('web-tool/report-view.html');
  assert.match(html, /id="xhsClassificationCorrectionDialog"/);
  assert.match(html, /name="commercialCategory"/);
  assert.match(html, /name="relevance"/);
  assert.match(html, /name="intent"/);
  assert.match(html, /data-xhs-classification-correction-save/);

  const commercialOptions = html.match(/name="commercialCategory"[\s\S]*?<\/select>/);
  assert.ok(commercialOptions, 'commercial category correction control');
  for (const value of [
    'own_brand', 'competitor', 'own_product', 'need_pain_point',
    'core_category', 'adjacent_category', 'industry_interest', 'unrelated', 'unknown',
  ]) {
    assert.match(commercialOptions[0], new RegExp(`value="${value}"`));
  }
});

test('keyword correction persists one topic and one intent as a scoped manual override', () => {
  const report = read('web-tool/report.js');
  assert.match(report, /function saveXhsKeywordCorrection\(/);
  assert.match(report, /manualOverrides/);
  assert.match(report, /topicTagIds:\s*topicTagId\s*\?\s*\[topicTagId\]\s*:\s*\[\]/);
  assert.match(report, /intentIds:\s*\[intentId\]/);
  assert.match(report, /primaryIntentId:\s*intentId/);
  assert.match(report, /persistXhsClassificationConfiguration\(classification, analysis\)/);
  assert.match(report, /semantic:\s*\{ enabled: xhsObject\(oldClassification\.semantic\)\.enabled === true \}/);
  assert.match(report, /runXhsSearchClassification\(true\)/);
});

// Archive freezing, save failures, manual correction persistence and stale asynchronous
// responses are exercised as VM behaviors in xhs-report-classification-settings.test.js.
