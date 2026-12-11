(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.XhsMultiAccount = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const list = value => Array.isArray(value) ? value : [];
  const text = value => String(value == null ? '' : value).trim();
  const complete = value => ['complete', 'verified_no_spend'].includes(value);
  const usable = value => !['failed', 'missing', 'cancelled'].includes(value || 'missing');
  function stable(value) {
    if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
    if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + stable(value[key])).join(',') + '}';
    return JSON.stringify(value);
  }
  function mergeCollections(input) {
    const source = input || {};
    // A retry replaces an account result; it is never appended to its earlier attempt.
    const accounts = [...new Map(list(source.accounts).map(item => [text(item.account && item.account.id), item])).values()];
    const sourceAccounts = accounts.map(item => ({
      id: text(item.account && item.account.id), label: text(item.account && item.account.label).slice(0, 100),
      platforms: Object.fromEntries(['pgy', 'juguang'].filter(platform => list(source.selectedPlatforms).includes(platform)).map(platform => {
        const result = item.platforms && item.platforms[platform] || {};
        return [platform, { status: text(result.status) || 'missing', errors: list(result.errors).map(error => ({
          code: text(error.code), message: text(error.message).slice(0, 500),
        })) }];
      })),
    }));
    const platforms = source.adstar ? { adstar: { ...source.adstar,
      ...(source.runId ? { runId: source.runId } : {}), ...(source.dateRange ? { dateRange: source.dateRange } : {}) } } : {};
    for (const platform of ['pgy', 'juguang']) {
      if (!list(source.selectedPlatforms).includes(platform)) continue;
      const errors = [];
      let success = 0;
      let incomplete = false;
      const rows = new Map();
      const units = new Map();
      let latestPublishDate = '';
      const identities = new Set();
      const issue = (code, accountId) => {
        incomplete = true;
        errors.push({ code, message: '登录账号 ' + accountId + ' 的 ' + platform + ' 数据需核验。', sourceAccountId: accountId });
      };
      const add = (map, key, row, accountId, fingerprint) => {
        const existing = map.get(key);
        if (!existing) { map.set(key, { ...row, sourceAccountIds: [accountId], _fingerprint: fingerprint }); return; }
        existing.sourceAccountIds = [...new Set(existing.sourceAccountIds.concat(accountId))];
        if (existing._fingerprint !== fingerprint) issue('multi_account_data_conflict', accountId);
      };
      for (const item of accounts) {
        const id = text(item.account && item.account.id);
        const result = item.platforms && item.platforms[platform] || {};
        if (!complete(result.status)) incomplete = true;
        errors.push(...list(result.errors).map(error => ({ ...error, sourceAccountId: id })));
        if (!usable(result.status)) { issue('login_account_collection_missing', id); continue; }
        success += 1;
        if (platform === 'pgy') {
          const brand = text(result.identity && result.identity.brandUserId);
          if (!brand) issue('multi_account_identity_missing', id);
          if (brand) identities.add(brand);
          latestPublishDate = [latestPublishDate, text(result.latestPublishDate)].sort().pop();
          for (const row of list(result.notes)) {
            const note = text(row.noteId || row.note_id || row.id);
            const business = text(row.bizId || row.cooperationBusinessId ||
              (text(row.sourceKey) !== note ? row.sourceKey : ''));
            if (!note || !business || !brand) issue('multi_account_identity_missing', id);
            const key = stable([brand || 'unverified:' + id, business || 'unverified:' + rows.size, note]);
            add(rows, key, { ...row, sourceKey: key, brandUserId: brand, cooperationBusinessId: business }, id,
              stable([row.costs, row.actualConsume, row.totalConsume, row.refundAmount, row.totalPlatformPrice, row.metrics]));
          }
        } else {
          for (const unit of list(result.accounts)) {
            const actual = unit.account || {};
            const advertiser = text(actual.advertiserId);
            const seller = text(actual.vSellerId);
            const actualKey = advertiser || seller;
            if (!actualKey) issue('multi_account_identity_missing', id);
            const key = stable([advertiser ? 'advertiser' : 'seller', actualKey || 'unverified:' + id, actual.accountType]);
            let merged = units.get(key);
            if (!merged) {
              merged = { ...unit, sourceAccountIds: [], dailyRows: [], summaryRows: [], _daily: new Map(), _summary: new Map() };
              units.set(key, merged);
            }
            merged.sourceAccountIds = [...new Set(merged.sourceAccountIds.concat(id))];
            for (const [field, map] of [['dailyRows', merged._daily], ['summaryRows', merged._summary]]) {
              for (const row of list(unit[field])) {
                const dimensions = row.dimensions || {};
                const note = text(row.noteId || dimensions.noteId || row.note_id || row.id);
                const date = text(dimensions.time || row.time || row.date);
                if (!note || (field === 'dailyRows' && !date)) issue('multi_account_identity_missing', id);
                const rowKey = stable([note, date, dimensions, row.marketingTarget, row.placementType, row.deliveryMode]);
                add(map, rowKey, row, id, stable(row.metrics || row));
              }
            }
          }
        }
      }
      const clean = row => { const { _fingerprint, ...value } = row; return value; };
      const finishedAt = new Date().toISOString();
      platforms[platform] = {
        platform, status: !success ? 'failed' : incomplete ? 'partial' : 'complete', errors, finishedAt,
        runId: source.runId, dateRange: source.dateRange || accounts.find(item => item.platforms?.[platform]?.dateRange)?.platforms[platform].dateRange,
        ...(platform === 'pgy' ? {
          collectionScope: 'all_available', latestPublishDate,
          identity: { brandUserId: identities.size === 1 ? [...identities][0] : null, brandUserIds: [...identities] },
          notes: [...rows.values()].map(clean),
        } : {
          attribution: { windowDays: 15, basis: 'conversion_time' },
          accounts: [...units.values()].map(unit => {
            const { _daily, _summary, ...value } = unit;
            return { ...value, dailyRows: [..._daily.values()].map(clean), summaryRows: [..._summary.values()].map(clean) };
          }),
        }),
      };
    }
    return { platforms, sourceAccounts };
  }
  return Object.freeze({ mergeCollections });
});
