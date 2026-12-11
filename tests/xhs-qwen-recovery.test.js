const assert = require('node:assert/strict');
const test = require('node:test');

globalThis.XhsSearchClassification = require('../xhs/search-classification');
const clientPromise = import('../web-tool/search-classification-client.js').then(() => (
  globalThis.XhsSearchClassificationClient
));

const credentialVersion = 'qwenRecoveryCredential123';
const headers = { 'X-Qwen-Credential-Version': credentialVersion };

function row(keyword) {
  return {
    keyword, commercialCategory: '待确认', relevance: '待确认',
    intent: '意图不明确', confidenceScore: 0.2,
    impressions: 10, reads: 2, noteCount: 1,
  };
}

function rows(count) {
  return Array.from({ length: count }, (_, index) => row('歧义词条' + index));
}

function options(inputRows, fetchImpl, extra = {}) {
  return {
    rows: inputRows, fetchImpl, sleepImpl: async () => {},
    profileId: 'cross-industry-generic-v1', scopeKey: 'store:qwen-recovery',
    storeClassification: {
      profileId: 'cross-industry-generic-v1', revision: 1,
      ownBrandTerms: [], ownProductTerms: [], competitorTerms: [],
      semantic: { enabled: true },
    },
    ...extra,
  };
}

function success(body, chooseStatus = () => 'classified') {
  return Response.json({
    schema: 'xhsSearchSemanticBatchResponseV1', schemaVersion: 1,
    requestId: body.requestId, provider: 'qwen', model: 'qwen-flash',
    classifierVersion: 'xhs-search-hybrid-v1',
    promptVersion: body.promptVersion, taxonomyVersion: body.taxonomyVersion,
    items: body.items.map((item) => ({
      itemId: item.itemId, status: chooseStatus(item),
      topicTagIds: ['core_category'], intentIds: ['category_exploration'],
      primaryIntentId: 'category_exploration', relevance: 'medium',
      confidenceScore: 0.88, rationale: '模型补充分类',
    })),
  }, { headers });
}

test('semantic archive identifies the actual Qwen provider and returned model', async () => {
  const client = await clientPromise;
  const result = await client.classifyRows(options(rows(1), async (_url, init) => (
    success(JSON.parse(init.body))
  )));
  assert.equal(result.archive.engine.provider, 'qwen');
  assert.equal(result.archive.engine.model, 'qwen-flash');
  assert.equal(result.rows[0].classificationSource, 'hybrid');
});

for (const count of [31, 300, 301]) {
  test(`all ${count} candidate keywords finish using Qwen credential-pinned batches`, async () => {
    const client = await clientPromise;
    const requests = [];
    const result = await client.classifyRows(options(rows(count), async (_url, init) => {
      const body = JSON.parse(init.body);
      requests.push({ body, headers: init.headers });
      return success(body);
    }));
    assert.equal(result.classifiedCount, count);
    assert.equal(result.deferredCount, 0);
    assert.equal(result.archive.status, 'complete');
    assert.equal(result.modelErrorCode, '');
    assert.equal(requests.length, Math.ceil(count / 30));
    assert.ok(requests.every((request) => request.body.items.length <= 30));
    assert.equal(requests[0].headers['X-Qwen-Credential-Version'], undefined);
    for (const request of requests.slice(1)) {
      assert.equal(request.headers['X-Qwen-Credential-Version'], credentialVersion);
      assert.equal(request.headers['X-OpenAI-Credential-Version'], undefined);
    }
  });
}

test('normalized duplicate keywords across login accounts share one model result', async () => {
  const client = await clientPromise;
  const inputRows = [row('ＡＦＵ 面膜'), row('afu  面膜'), row('  AFU 面膜  ')];
  const requestedWords = [];
  const result = await client.classifyRows(options(inputRows, async (_url, init) => {
    const body = JSON.parse(init.body);
    requestedWords.push(...body.items.map((item) => item.keyword));
    return success(body);
  }));
  assert.equal(requestedWords.length, 1, 'normalized brand-level words incur one paid classification');
  assert.equal(result.rows.length, inputRows.length, 'source-account rows remain available');
  assert.ok(result.rows.every((item) => item.classificationSource === 'hybrid'));
  assert.equal(result.archive.entries.length, 1);
});

test('authentication failure stops immediately without retrying or requesting later batches', async () => {
  const client = await clientPromise;
  let calls = 0;
  let sleeps = 0;
  const result = await client.classifyRows(options(rows(61), async () => {
    calls += 1;
    return Response.json({ error: { code: 'MODEL_AUTHENTICATION_FAILED' } }, {
      // A compatibility response may carry both names. Authentication must stop
      // explicitly, not accidentally because a credential header was missing.
      status: 401, headers: { ...headers, 'X-OpenAI-Credential-Version': credentialVersion },
    });
  }, { sleepImpl: async () => { sleeps += 1; } }));
  assert.equal(calls, 1);
  assert.equal(sleeps, 0);
  assert.equal(result.modelErrorCode, 'MODEL_AUTHENTICATION_FAILED');
  assert.equal(result.classifiedCount, 0);
  assert.equal(result.rows.length, 61, 'authentication errors cannot erase report rows');
});

for (const status of [429, 503]) {
  test(`temporary HTTP ${status} retries twice and preserves a recovered classification`, async () => {
    const client = await clientPromise;
    let calls = 0;
    let sleeps = 0;
    const result = await client.classifyRows(options(rows(1), async (_url, init) => {
      calls += 1;
      if (calls < 3) return Response.json({ error: { code: 'MODEL_UPSTREAM_UNAVAILABLE' } }, {
        status, headers,
      });
      return success(JSON.parse(init.body));
    }, { sleepImpl: async () => { sleeps += 1; } }));
    assert.equal(calls, 3);
    assert.equal(sleeps, 2);
    assert.equal(result.classifiedCount, 1);
    assert.equal(result.archive.status, 'complete');
    assert.equal(result.modelErrorCode, '');
  });
}

test('persistent temporary failure is bounded to an initial attempt and two retries', async () => {
  const client = await clientPromise;
  let calls = 0;
  const result = await client.classifyRows(options(rows(1), async () => {
    calls += 1;
    return Response.json({ error: { code: 'MODEL_UPSTREAM_UNAVAILABLE' } }, {
      status: 503, headers,
    });
  }));
  assert.equal(calls, 3);
  assert.equal(result.classifiedCount, 0);
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].classificationSource, 'rule');
  assert.equal(result.modelErrorCode, 'MODEL_UPSTREAM_UNAVAILABLE');
});

test('retry unfinished archive entries preserves successful AI results and only fills failures', async () => {
  const client = await clientPromise;
  const inputRows = [row('已成功歧义词'), row('待补充歧义词')];
  const first = await client.classifyRows(options(inputRows, async (_url, init) => {
    const body = JSON.parse(init.body);
    return success(body, (item) => item.keyword === '待补充歧义词' ? 'abstained' : 'classified');
  }));
  assert.equal(first.archive.status, 'partial');
  const preserved = first.archive.entries.find((entry) => entry.normalizedKeyword === '已成功歧义词');
  const retriedWords = [];
  const second = await client.classifyRows(options(inputRows, async (_url, init) => {
    const body = JSON.parse(init.body);
    retriedWords.push(...body.items.map((item) => item.keyword));
    return success(body);
  }, { archive: first.archive, retryUnfinished: true }));
  assert.deepEqual(retriedWords, ['待补充歧义词']);
  assert.equal(second.archive.status, 'complete');
  assert.ok(second.rows.every((item) => item.classificationSource === 'hybrid'));
  assert.deepEqual(second.archive.entries.find((entry) => entry.normalizedKeyword === '已成功歧义词'), preserved);
});

test('each successful batch awaits a resumable progress archive before requesting the next batch', async () => {
  const client = await clientPromise;
  const inputRows = rows(31);
  const events = [];
  const checkpoints = [];
  let calls = 0;
  const result = await client.classifyRows(options(inputRows, async (_url, init) => {
    calls += 1;
    events.push('fetch:' + calls);
    return success(JSON.parse(init.body));
  }, {
    onProgress: async (progress) => {
      const completed = progress.rows.filter((item) => item.classificationSource === 'hybrid').length;
      events.push('save-start:' + completed);
      await Promise.resolve();
      checkpoints.push(JSON.parse(JSON.stringify(progress)));
      events.push('save-end:' + completed);
    },
  }));
  assert.deepEqual(events, [
    'fetch:1', 'save-start:30', 'save-end:30',
    'fetch:2', 'save-start:31', 'save-end:31',
  ]);
  assert.equal(checkpoints[0].archive.status, 'partial');
  assert.equal(checkpoints[0].archive.entries.length, 31);
  assert.equal(checkpoints[1].archive.status, 'complete');
  assert.equal(result.archive.status, 'complete');

  const resumedWords = [];
  const resumed = await client.classifyRows(options(inputRows, async (_url, init) => {
    const body = JSON.parse(init.body);
    resumedWords.push(...body.items.map((item) => item.keyword));
    return success(body);
  }, { archive: checkpoints[0].archive, retryUnfinished: true }));
  assert.deepEqual(resumedWords, [inputRows[30].keyword]);
  assert.equal(resumed.archive.status, 'complete');
  assert.ok(resumed.rows.every((item) => item.classificationSource === 'hybrid'));
});

test('a failed progress save rejects classification and prevents further paid batches', async () => {
  const client = await clientPromise;
  let calls = 0;
  await assert.rejects(client.classifyRows(options(rows(61), async (_url, init) => {
    calls += 1;
    return success(JSON.parse(init.body));
  }, {
    onProgress: async () => { throw new Error('ARCHIVE_SAVE_FAILED'); },
  })), /ARCHIVE_SAVE_FAILED/);
  assert.equal(calls, 1);
});

for (const source of ['override', 'manual']) {
  test(`forced reclassification preserves archived ${source} results without relying on current store overrides`, async () => {
    const client = await clientPromise;
    const keyword = '运营已确认词';
    const original = await client.classifyRows(options([row(keyword)], async (_url, init) => (
      success(JSON.parse(init.body))
    )));
    const archive = JSON.parse(JSON.stringify(original.archive));
    archive.entries[0].effective = {
      ...archive.entries[0].effective,
      source,
      entity: { relation: 'own_product', label: '自有产品词', matchedTerm: keyword, source: 'override', lockedByFact: false },
      reasonCodes: ['MANUAL_CONFIRMED'],
    };
    archive.entries[0].appliedOverrideId = 'operator-confirmed-entry';
    let calls = 0;
    const result = await client.classifyRows(options([row(keyword)], async (_url, init) => {
      calls += 1;
      return success(JSON.parse(init.body));
    }, { archive, force: true, storeClassification: {
      profileId: 'cross-industry-generic-v1', revision: 99, manualOverrides: [],
      semantic: { enabled: true },
    } }));
    assert.equal(calls, 0);
    assert.equal(result.rows[0].commercialCategory, '自有产品词');
    assert.equal(result.archive.entries[0].effective.source, source);
    assert.equal(result.archive.entries[0].appliedOverrideId, 'operator-confirmed-entry');
  });
}

test('cancelling before classification makes no model request or progress write', async () => {
  const client = await clientPromise;
  const controller = new AbortController();
  controller.abort();
  let calls = 0;
  let writes = 0;
  await assert.rejects(client.classifyRows(options(rows(31), async (_url, init) => {
    calls += 1;
    return success(JSON.parse(init.body));
  }, { signal: controller.signal, onProgress: async () => { writes += 1; } })), {
    name: 'AbortError',
  });
  assert.equal(calls, 0);
  assert.equal(writes, 0);
});

test('a successful response arriving after cancellation cannot write progress or start another batch', async () => {
  const client = await clientPromise;
  const controller = new AbortController();
  let calls = 0;
  let writes = 0;
  await assert.rejects(client.classifyRows(options(rows(31), async (_url, init) => {
    calls += 1;
    assert.equal(init.signal, controller.signal);
    controller.abort();
    return success(JSON.parse(init.body));
  }, { signal: controller.signal, onProgress: async () => { writes += 1; } })), {
    name: 'AbortError',
  });
  assert.equal(calls, 1);
  assert.equal(writes, 0);
});
