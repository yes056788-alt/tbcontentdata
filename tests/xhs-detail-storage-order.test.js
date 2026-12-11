const assert = require('node:assert/strict');
const test = require('node:test');
const metrics = require('../xhs/metrics');
function reorder(value) {
  if (Array.isArray(value)) return value.map(reorder);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map(k => [k,reorder(value[k])]));
}
test('detail shards survive recursively reordered browser-storage JSON without weakening corruption checks', () => {
  const source={runId:'storage-order-test',pgy:{facts:[{noteId:'note-1',sourceKey:'order-1',costs:{total:110,platformFee:10,cooperation:100},metrics:{reads:4,impressions:9}}]}};
  const bundle=metrics.createXhsAnalysisArchiveBundle(source);
  const stored=reorder(JSON.parse(JSON.stringify(bundle)));
  const loaded=metrics.hydrateXhsAnalysisArchiveBundle(stored.snapshot,stored.chunks);
  assert.equal(loaded.detailArchive.load.complete,true);
  assert.deepEqual(loaded.pgy.facts,source.pgy.facts);
  const key=stored.snapshot.detailArchive.chunks[0].key;
  stored.chunks[key].items[0].costs.total=111;
  const corrupt=metrics.hydrateXhsAnalysisArchiveBundle(stored.snapshot,stored.chunks);
  assert.equal(corrupt.detailArchive.load.complete,false);
  assert.deepEqual(corrupt.detailArchive.load.invalidKeys,[key]);
});
