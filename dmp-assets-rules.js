// dmp-assets-rules.js - 达摩盘 7 类人群资产实时规则取数核心（对齐子城小助手 2.25.4 口径）。
(function (root) {
  'use strict';

  const COVERAGE_WINDOW_THRESHOLD = 100_000_000;
  const TAGS = Object.freeze({
    224472: '类目行为人群',
    313145: '店铺行为人群',
    234621: '淘宝内容行为人群',
    261680: '万相台无界版回流再营销',
    295620: '淘宝种草回流人群_升级版',
  });

  const ROLE_DEFS = Object.freeze([
    { role: 'industryCategory', baseName: '行业类目人群资产', usesCategory: true, fixedDays: null },
    { role: 'industryCategoryPurchase', baseName: '行业类目购买人群资产', usesCategory: true, fixedDays: null },
    { role: 'store', baseName: '全店人群资产', usesCategory: false, fixedDays: null },
    { role: 'storePurchase', baseName: '店铺购买人群资产', usesCategory: false, fixedDays: null },
    { role: 'tt', baseName: '淘天内容人群资产', usesCategory: false, fixedDays: null },
    { role: 'xhs', baseName: '小红书内容人群资产', usesCategory: false, fixedDays: 30, isXhs: true },
    { role: 'xhsVisit', baseName: '小红书进店人群', usesCategory: false, fixedDays: 30, isXhs: true },
  ]);

  function option(value, name) {
    return { value: String(value), name: String(name === undefined ? value : name) };
  }

  function fromRow(row) {
    if (row == null || row.optionValue == null || !String(row.optionName || '').trim()) {
      throw new Error('达摩盘选项缺少 ID 或名称。');
    }
    return option(row.optionValue, row.optionName);
  }

  function coverageWindow(result) {
    const source = result && typeof result === 'object' ? result : {};
    const hint = String(source.hintDataSecurityInfo || '').trim();
    if (/大于\s*1\s*亿|超过\s*1\s*亿|^1亿\+人?$/.test(hint)) return 15;
    const value = String(source.coverage == null ? '' : source.coverage).replace(/[,，]/g, '').trim();
    if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) {
      throw new Error('平台尚未返回有效的行业浏览覆盖人数。');
    }
    if (
      source.hintDataSecurity &&
      Number(value) === COVERAGE_WINDOW_THRESHOLD &&
      hint &&
      !/^(?:100000000|1亿)人?$/.test(hint)
    ) {
      throw new Error('平台返回临界范围「' + hint + '」，无法判断是否超过 1 亿。');
    }
    return Number(value) > COVERAGE_WINDOW_THRESHOLD ? 15 : 30;
  }

  function formatCoverage(value) {
    const source = value && typeof value === 'object' ? value : {};
    const hint = String(source.hintDataSecurityInfo || '').trim();
    if (hint) return hint;
    const digits = String(source.coverage == null ? '' : source.coverage).replace(/[,，]/g, '').trim();
    if (!/^\d+$/.test(digits)) throw new Error('覆盖人数暂不可用');
    return Number(digits).toLocaleString('zh-CN');
  }

  function exactCoverageNumber(value) {
    const source = value && typeof value === 'object' ? value : {};
    if (source.hintDataSecurity || String(source.hintDataSecurityInfo || '').trim()) return null;
    const digits = String(source.coverage == null ? '' : source.coverage).replace(/[,，]/g, '').trim();
    if (!/^\d+$/.test(digits)) return null;
    const parsed = Number(digits);
    return Number.isSafeInteger(parsed) ? parsed : null;
  }

  function leaf(tagId, pairs) {
    const selects = pairs.map(([groupId, choice]) => {
      const items = Array.isArray(choice) ? choice : [choice];
      if (choice instanceof Error) throw choice;
      if (!items.length || items.some((item) => !item)) {
        throw new Error(TAGS[tagId] + ' 存在空选项。');
      }
      return {
        tagId,
        tagName: TAGS[tagId],
        optionGroupId: groupId,
        values: items.map((item) => item.value).join(','),
        names: items.map((item) => item.name).join(','),
      };
    });
    return { operator: 1, selects };
  }

  const range = option('1~999999999');
  const recent = option(1, '最近N天');
  const allCategories = option(-9999, '全部类目');

  function industry(category, days, purchase) {
    const behavior = purchase
      ? [[171471, option('trd', '购买')], [171475, option('cnt', '购买笔数')], [171476, range]]
      : [[171471, option('pv', '浏览')], [171472, range]];
    return leaf(224472, [[171470, category], ...behavior, [171480, recent], [171481, option(days)]]);
  }

  function store(shop, days, purchase) {
    const behavior = purchase
      ? [[465053, option(1, '购买')], [465054, option(1, '购买笔数范围')], [465055, range]]
      : [[465053, option(2, '浏览')], [465057, option(1, '浏览次数')], [465058, range]];
    return leaf(313145, [
      [465049, shop],
      [465050, option(2, '全部类目')],
      [465052, allCategories],
      ...behavior,
      [465062, recent],
      [465063, option(days)],
    ]);
  }

  function video(shop, source, choices, days) {
    return leaf(234621, [
      [203256, shop],
      [189653, option('video', '视频')],
      [189655, source],
      [189887, choices],
      [
        189654,
        [
          option('csearch', '搜索'),
          option('guangguang', '逛逛'),
          option('yhhdanpin', '有好货'),
          option('cnxh', '猜你喜欢'),
        ],
      ],
      [189657, option(2, '播放')],
      [189658, option(days, '近' + days + '天')],
    ]);
  }

  function exposure(shop, days) {
    return leaf(261680, [
      [241023, shop],
      [241024, option(379, '内容营销')],
      [241025, option(387, '超级短视频')],
      [241831, option(1, '全部计划')],
      [241027, option(1, '曝光')],
      [241028, range],
      [241036, recent],
      [241037, option(days)],
    ]);
  }

  function xhsOptions(tag, action, selfOnly) {
    if (tag instanceof Error) throw tag;
    const options = Array.isArray(tag && tag.options) ? tag.options : [];
    const has = (id, value) => options.some((item) => item.optionGroupId === id && String(item.optionValue) === value);
    if (!has(367494, 'OneBP项目') || !has(367497, '小红书种草')) {
      throw new Error('本店暂无星河新版小红书渠道选项。');
    }
    if (!has(367500, action)) {
      throw new Error('本店暂无小红书「' + action + '」行为选项。');
    }
    const candidates = selfOnly ? ['种草自选'] : ['种草自选', '种草智推', '种草保效'];
    const names = candidates.filter((name) => has(367496, name));
    if (!names.length) throw new Error('本店没有可选的小红书营销产品。');
    return names.map((name) => option(name));
  }

  function xhs(shop, projects, action, tag) {
    if (tag) xhsOptions(tag, action, true);
    return leaf(295620, [
      [367493, shop],
      [367494, option('OneBP项目', '星河平台（新版）')],
      [367495, projects],
      [367496, option('种草自选')],
      [367497, option('小红书种草')],
      [367498, option(1, '全部订单')],
      [367500, option(action)],
      [368585, recent],
      [368586, option(30)],
    ]);
  }

  function group(operator, children) {
    return { operator, selectTagOptionSet: children };
  }

  function single(node) {
    return group(1, [group(1, [node]), group(2, [])]);
  }

  function buildRules(category, days, shops, assets, options) {
    const config = options && typeof options === 'object' ? options : {};
    const includeXiaohongshu = config.includeXiaohongshu !== false;
    const categoryMissingReason = String(
      config.categoryMissingReason ||
      '未在账号库设置达摩盘行业类目，本次已跳过该人群；请在账号库管理编辑该店铺补充行业类目后重新取数。'
    );
    const browse = (windowDays) => store(shops.store, windowDays, false);

    function buildContentTree() {
      const nodes = [];
      for (const [source, name] of [['self', '商家自制'], ['business', '达人合作']]) {
        const videos = assets[source];
        if (videos instanceof Error) throw videos;
        if (Array.isArray(videos) && videos.length) {
          nodes.push(video(shops.video, option(source, name), videos, days));
        }
      }
      if (assets.short instanceof Error) throw assets.short;
      if (assets.short) nodes.push(exposure(shops.ads, days));
      if (!nodes.length) throw new Error('本店没有可选视频或超级短视频场景。');
      return group(1, [group(2, nodes), group(2, [browse(days)])]);
    }

    const specs = [
      {
        role: 'industryCategory',
        baseName: '行业类目人群资产',
        days,
        build: () => {
          if (!category) throw new Error(categoryMissingReason);
          return single(industry(category, days, false));
        },
      },
      {
        role: 'industryCategoryPurchase',
        baseName: '行业类目购买人群资产',
        days,
        build: () => {
          if (!category) throw new Error(categoryMissingReason);
          return single(industry(category, days, true));
        },
      },
      {
        role: 'store',
        baseName: '全店人群资产',
        days,
        build: () => single(browse(days)),
      },
      {
        role: 'storePurchase',
        baseName: '店铺购买人群资产',
        days,
        build: () => single(store(shops.store, days, true)),
      },
      {
        role: 'tt',
        baseName: '淘天内容人群资产',
        days,
        build: buildContentTree,
      },
    ];

    if (includeXiaohongshu) {
      specs.push(
        {
          role: 'xhs',
          baseName: '小红书内容人群资产',
          days: 30,
          build: () => group(1, [
            group(1, [xhs(shops.xhs, assets.projects, '种草', assets.xhsTag)]),
            group(2, [browse(30)]),
          ]),
        },
        {
          role: 'xhsVisit',
          baseName: '小红书进店人群',
          days: 30,
          build: () => single(xhs(shops.xhs, assets.projects, '进店', assets.xhsTag)),
        }
      );
    }

    return specs.map((spec) => {
      const actualName = spec.baseName + (spec.days === 15 ? '_15日' : '');
      const row = {
        role: spec.role,
        baseName: spec.baseName,
        name: actualName,
        days: spec.days,
        crowdId: 'rule:' + spec.role + ':' + spec.days + 'd',
        tree: null,
        charts: [],
        issues: [],
      };
      try {
        row.tree = spec.build();
      } catch (error) {
        row.issues.push(error && error.message ? error.message : String(error));
      }
      return row;
    });
  }

  function validateFields(rows, definitions) {
    function visit(node) {
      if (!node || typeof node !== 'object') return;
      for (const select of node.selects || []) {
        const def = definitions && definitions[select.tagId];
        if (!def || !Array.isArray(def.optionGroups) || !def.optionGroups.some((item) => item.id === select.optionGroupId)) {
          throw new Error(select.tagName + '的字段发生变化，请更新规则。');
        }
      }
      for (const child of node.selectTagOptionSet || []) visit(child);
    }
    for (const row of rows || []) {
      if (row && row.tree) visit(row.tree);
    }
  }

  function normalizeSearchText(text) {
    return String(text == null ? '' : text).normalize('NFKC').toLowerCase().trim();
  }

  function filterCategories(categories, query) {
    const normalized = normalizeSearchText(query);
    const list = Array.isArray(categories) ? categories : [];
    if (!normalized) return list.slice();
    const words = normalized.split(/\s+/).filter(Boolean);
    return list.filter((category) => {
      const label = normalizeSearchText(String(category.name || '') + ' ' + String(category.value || ''));
      return words.every((word) => label.includes(word));
    });
  }

  function parseCategoryInput(rawText) {
    const text = String(rawText == null ? '' : rawText).trim();
    if (!text) return null;
    const parenMatch = text.match(/^(.*?)\s*[（(]\s*(\d+)\s*[）)]\s*$/);
    if (parenMatch) {
      return {
        value: parenMatch[2].trim(),
        name: parenMatch[1].trim(),
      };
    }
    if (/^\d+$/.test(text)) {
      return { value: text, name: '' };
    }
    return { value: '', name: text };
  }

  function resolveCategoryChoice(categories, configured) {
    const list = Array.isArray(categories) ? categories : [];
    const source = typeof configured === 'string'
      ? parseCategoryInput(configured)
      : (configured && typeof configured === 'object' ? configured : null);
    let rawValue = source ? String(source.value || '').trim() : '';
    let rawName = source ? String(source.name || '').trim() : '';
    if (!rawValue && rawName) {
      const parsed = parseCategoryInput(rawName);
      if (parsed) {
        rawValue = parsed.value;
        rawName = parsed.name;
      }
    }
    if (!rawValue && !rawName) {
      return {
        category: null,
        issue: '未在账号库设置达摩盘行业类目，本次已跳过行业类目人群；请在账号库管理编辑该店铺补充类目后重新取数。',
      };
    }
    if (rawValue) {
      const byValue = list.find((item) => String(item.value) === rawValue);
      if (byValue) return { category: byValue, issue: '' };
    }
    if (rawName) {
      const target = normalizeSearchText(rawName);
      const byExactName = list.find((item) => normalizeSearchText(item.name) === target);
      if (byExactName) return { category: byExactName, issue: '' };
      if (/^\d+$/.test(rawName)) {
        const byNumericName = list.find((item) => String(item.value) === rawName);
        if (byNumericName) return { category: byNumericName, issue: '' };
      }
      const fuzzy = filterCategories(list, rawName);
      if (fuzzy.length === 1) {
        return { category: fuzzy[0], issue: '' };
      }
      if (fuzzy.length > 1) {
        const preview = fuzzy.slice(0, 5).map((item) => item.name + '(' + item.value + ')').join('、');
        return {
          category: null,
          issue: '账号库所填行业类目「' + rawName + '」匹配到 ' + fuzzy.length + ' 个达摩盘类目（如 ' + preview + '），请在账号库管理改为完整类目名或类目 ID。',
        };
      }
    }
    const label = rawName && rawValue ? rawName + ' (' + rawValue + ')' : (rawName || rawValue);
    return {
      category: null,
      issue: '当前达摩盘未找到账号库设置的行业类目「' + label + '」，本次已跳过行业类目人群；请在账号库管理核对并修改。',
    };
  }

  function normalizePortraitChart(tag, data, fallbackTitle) {
    const rawRows = [data && data.chartDataFull, data && data.data && data.data.chartDataFull, data && data.data]
      .find((candidate) => Array.isArray(candidate) && candidate.length);
    const title = (tag && (tag.tagName || tag.name)) || fallbackTitle || '';
    if (!rawRows) throw new Error(title + '：达摩盘暂未返回分层');
    const rows = rawRows.map((row) => {
      const optionName = String(row.optionName || row.optionValue || '未知');
      const countText = String(row.optionNum == null ? '' : row.optionNum).trim();
      const rateText = String(row.rate == null ? '' : row.rate).trim();
      const rateNum = Number(rateText);
      if (!/^\d+$/.test(countText) || rateText === '' || !Number.isFinite(rateNum) || rateNum < 0 || rateNum > 1) {
        throw new Error(title + '：' + optionName + ' 的人数或占比暂不可用');
      }
      return {
        optionName,
        optionValue: row.optionValue == null ? '' : row.optionValue,
        optionNum: Number(countText),
        rate: Number((rateNum * 100).toFixed(2)),
        tgi: row.tgi == null ? '' : row.tgi,
      };
    });
    return {
      tagId: tag && (tag.id || tag.tagId) || '',
      tagName: title,
      rows,
    };
  }

  function currentShopFromTag(api, tag, groupId, isStore) {
    const options = (Array.isArray(tag && tag.options) ? tag.options : []).filter((item) => item.optionGroupId === groupId);
    const matches = isStore
      ? options.filter((item) => String(item.optionValue) === String(api.shopId))
      : options.filter((item) => item.optionName === api.name);
    const ids = new Set(matches.map((item) => String(item.optionValue)));
    if (ids.size !== 1) {
      throw new Error('无法在「' + tag.tagName + '」中唯一匹配当前店铺 ' + api.name);
    }
    return fromRow(matches.find((item) => item.optionName === api.name) || matches[0]);
  }

  function extractIndustryCategories(tag224472) {
    const unique = new Map();
    const options = Array.isArray(tag224472 && tag224472.options) ? tag224472.options : [];
    for (const row of options.filter((item) => item.optionGroupId === 171470)) {
      const choice = fromRow(row);
      unique.set(choice.value, choice);
    }
    return Array.from(unique.values());
  }

  // ---- Browser MAIN-world runtime helpers ----
  function rawRequest(path, params, body) {
    const url = new URL(path, location.origin);
    for (const [key, value] of Object.entries(params || {})) {
      if (value != null && value !== '') url.searchParams.set(key, String(value));
    }
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open(body === undefined ? 'GET' : 'POST', url.toString(), true);
      xhr.withCredentials = true;
      xhr.timeout = 45000;
      xhr.setRequestHeader('Accept', 'application/json');
      xhr.setRequestHeader('X-Requested-With', 'XMLHttpRequest');
      if (body !== undefined) xhr.setRequestHeader('Content-Type', 'application/json;charset=UTF-8');
      xhr.onload = () => {
        try {
          const json = JSON.parse(xhr.responseText);
          if (xhr.status < 200 || xhr.status >= 300 || json.success === false || json.errorCode) {
            const error = new Error(json.msg || json.message || ('HTTP ' + xhr.status));
            error.declined = xhr.status >= 200 && xhr.status < 300 && json.success === false;
            throw error;
          }
          resolve(json.data !== undefined ? json.data : json);
        } catch (error) {
          reject(error instanceof SyntaxError ? new Error('达摩盘没有返回数据，请检查登录状态。') : error);
        }
      };
      xhr.onerror = () => reject(new Error('连接达摩盘失败。'));
      xhr.ontimeout = () => reject(new Error('达摩盘请求超时。'));
      xhr.send(body === undefined ? null : JSON.stringify(body));
    });
  }

  async function openSession() {
    const data = await rawRequest('/api/login/loginuserinfo');
    const user = data && data.loginUser;
    if (!user || !user.nickname || !user.shopId) {
      throw new Error('请先登录商家达摩盘。');
    }
    return {
      name: String(user.nickname),
      shopId: String(user.shopId),
      call: (path, params, body) => rawRequest(
        path,
        Object.assign({}, params || {}, { csrfId: data.csrfId, __tk: data.__udToken }),
        body
      ),
    };
  }

  async function fetchTagInfo(api, id) {
    const data = await api.call('/api/tag/' + id, { appCode: 'dmpBase' });
    const tag = data && (data.result || data.tag || data);
    if (!tag || tag.tagName !== TAGS[id] || !Array.isArray(tag.options)) {
      throw new Error('当前账号无法读取「' + TAGS[id] + '」标签。');
    }
    return tag;
  }

  async function fetchAllChoices(api, tagId, groupId, parent, label, allowEmpty) {
    const values = new Map();
    const seen = new Set();
    for (let page = 1; ; page += 1) {
      const data = await api.call('/api/tag/' + tagId + '/option', {
        appCode: 'dmpBase',
        optionGroupId: groupId,
        parentOptionValue: parent,
        optionName: '',
        pageSize: 200,
        page,
      });
      const batch = data && (data.list || data.result);
      if (!Array.isArray(batch)) throw new Error(label + '选项格式异常。');
      const items = batch.map((row) => {
        if (tagId !== 234621 || groupId !== 189887) return fromRow(row);
        const id = String(row && row.optionValue != null ? row.optionValue : '').trim();
        if (!id) throw new Error(label + '第 ' + page + ' 页有素材缺少视频 ID，无法确认全选范围。');
        const title = String(row && row.optionName != null ? row.optionName : '').trim();
        return option(id, title || id);
      });
      const pageKey = JSON.stringify(items.map((item) => item.value).sort());
      const total = data && (data.pager && data.pager.total != null
        ? data.pager.total
        : (data.totalCount != null ? data.totalCount : data.total));
      const before = values.size;
      for (const item of items) values.set(item.value, item);
      if (total != null && values.size >= Number(total)) break;
      if (!items.length || seen.has(pageKey) || (total == null && items.length < 200)) {
        if (total != null && values.size < Number(total)) throw new Error(label + '尚有选项未加载。');
        break;
      }
      if (before === values.size) throw new Error(label + '分页结果重复，无法确认全选范围。');
      seen.add(pageKey);
    }
    if (!values.size && !allowEmpty) {
      throw new Error(label + '没有可选项，请在达摩盘确认该账号的素材或项目。');
    }
    return Array.from(values.values());
  }

  async function fetchPortraitTags(api) {
    const groups = await api.call('/api/analysis/insight/tagGroup/list');
    const listGroups = Array.isArray(groups) ? groups : [];
    const target = listGroups.find((item) => item && item.tagGroupName === '用户特征') ||
      listGroups.find((item) => /用户特征|基础属性|人群属性/.test(String(item && item.tagGroupName || '')));
    if (!target) throw new Error('当前账号没有「用户特征」画像分组。');
    const list = await api.call('/api/analysis/insight/tag/list', {}, { tagGroupIds: [target.id] });
    const tagsList = Array.isArray(list) ? list : [];
    return [
      { kind: 'consumer', title: '消费能力等级', names: ['消费能力等级', '购买力等级', '购买力'] },
      { kind: 'age', title: '年龄', names: ['用户年龄', '年龄', '年龄段'] },
    ].map(({ kind, title, names }) => {
      const tag = names.map((name) => tagsList.find((item) => item && item.tagName === name)).find(Boolean) || null;
      return { kind, title, tag };
    });
  }

  async function fetchChart(api, tree, descriptor) {
    const tag = descriptor && descriptor.tag;
    const title = descriptor && descriptor.title || '';
    if (!tag) throw new Error(title + '：达摩盘未提供此标签');
    const body = {
      version: '2.0',
      selectTagOptionSet: group(1, [tree, group(2, [])]),
      needUnknown: true,
      ext: {},
    };
    if (tag._multiGroupOptions || tag.multiGroupOptions) {
      body.multiGroupOptions = tag._multiGroupOptions || tag.multiGroupOptions;
    }
    const data = await api.call('/api/analysis/tag/' + encodeURIComponent(tag.id), {}, body);
    return normalizePortraitChart(tag, data, title);
  }

  async function capture(fn) {
    try {
      return await fn();
    } catch (error) {
      return error instanceof Error ? error : new Error(String(error));
    }
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function listIndustryCategories() {
    const api = await openSession();
    const tag = await fetchTagInfo(api, 224472);
    const categories = extractIndustryCategories(tag);
    if (!categories.length) throw new Error('当前店铺没有可选行业类目。');
    return {
      ok: true,
      shop: { name: api.name, shopId: api.shopId },
      categories,
      fetchedAt: Date.now(),
    };
  }

  async function collectSevenAssetCrowds(options) {
    const config = options && typeof options === 'object' ? options : {};
    const includeXiaohongshu = config.includeXiaohongshu !== false;
    const maxChartAttempts = Math.max(1, Math.min(Number(config.maxChartAttempts) || 3, 5));
    let stage = '校验达摩盘登录态';

    try {
      const api = await openSession();
      async function assertSameAccount() {
        const current = await openSession();
        if (current.shopId !== api.shopId || current.name !== api.name) {
          throw new Error('登录店铺已切换，请重新执行一键取数。');
        }
        return current;
      }

      stage = '读取达摩盘人群标签定义';
      const defs = {};
      for (const id of Object.keys(TAGS)) {
        defs[id] = await capture(() => fetchTagInfo(api, Number(id)));
      }

      const categories = defs[224472] instanceof Error ? [] : extractIndustryCategories(defs[224472]);
      const resolvedCategory = defs[224472] instanceof Error
        ? { category: null, issue: defs[224472].message }
        : resolveCategoryChoice(categories, config.category);
      const category = resolvedCategory.category;

      const coverageCall = (tree) => api.call('/api/analysis/coverage', {}, { selectTagOptionSet: tree });
      let estimate = null;
      let days = 30;
      let industryCoverageLabel = '';
      if (category) {
        stage = '预估行业近 30 日浏览人数';
        estimate = await coverageCall(single(industry(category, 30, false)));
        days = coverageWindow(estimate);
        industryCoverageLabel = formatCoverage(estimate);
      }

      stage = '读取当前店铺星河项目与视频素材';
      function matchShop(id, field, isStore) {
        if (defs[id] instanceof Error) return defs[id];
        try {
          return currentShopFromTag(api, defs[id], field, isStore);
        } catch (error) {
          return error;
        }
      }

      const shops = {
        store: matchShop(313145, 465049, true),
        video: matchShop(234621, 203256, false),
        ads: matchShop(261680, 241023, false),
        xhs: matchShop(295620, 367493, false),
      };

      const assets = {
        projects: !includeXiaohongshu
          ? []
          : (shops.xhs instanceof Error
            ? shops.xhs
            : await capture(() => fetchAllChoices(api, 295620, 367495, shops.xhs.value, '星河项目', false))),
        self: await capture(() => fetchAllChoices(api, 234621, 189887, 'self', '商家自制视频', true)),
        business: await capture(() => fetchAllChoices(api, 234621, 189887, 'business', '达人合作视频', true)),
        xhsTag: defs[295620],
        short: await capture(async () => {
          if (shops.ads instanceof Error) throw shops.ads;
          const first = await fetchAllChoices(api, 261680, 241024, shops.ads.value, '一级场景', true);
          if (!first.some((item) => item.value === '379')) return false;
          const second = await fetchAllChoices(api, 261680, 241025, '379', '内容营销二级场景', true);
          return second.some((item) => item.value === '387');
        }),
      };

      const rows = buildRules(category, days, shops, assets, {
        includeXiaohongshu,
        categoryMissingReason: resolvedCategory.issue,
      });

      const selection = {
        projects: Array.isArray(assets.projects) ? assets.projects.length : null,
        self: Array.isArray(assets.self) ? assets.self.length : null,
        business: Array.isArray(assets.business) ? assets.business.length : null,
        hasShortVideo: assets.short === true,
      };

      stage = '读取画像标签定义';
      const chartTags = await capture(() => fetchPortraitTags(api));
      const warnings = [];
      const output = [];
      const ensureResults = [];
      const missingReasonByRole = {};

      if (resolvedCategory.issue) {
        warnings.push(resolvedCategory.issue);
      }

      for (let index = 0; index < rows.length; index += 1) {
        const row = rows[index];
        await assertSameAccount();
        stage = '读取第 ' + (index + 1) + '/' + rows.length + ' 类人群：' + row.name;

        if (!row.tree) {
          const reason = row.issues.join('；') || '人群规则未就绪';
          missingReasonByRole[row.role] = reason;
          warnings.push(row.name + '：' + reason);
          continue;
        }

        let coverageLabel = '';
        let coverageValue = '';
        let portraitBlockedReason = '';
        const chartsByKind = new Map();
        const rowIssues = row.issues.slice();

        try {
          validateFields([row], defs);
          const size = row.role === 'industryCategory' && days === 30 && estimate
            ? estimate
            : await coverageCall(row.tree);
          coverageLabel = formatCoverage(size);
          const exact = exactCoverageNumber(size);
          coverageValue = exact != null ? exact : coverageLabel;

          if (size.hintDataSecurity || coverageWindow(size) === 15) {
            portraitBlockedReason = '平台人数提示：' + coverageLabel + '，未读取画像';
          } else if (Number(size.coverage) === 0) {
            portraitBlockedReason = '当前人群为空';
          }
        } catch (error) {
          portraitBlockedReason = error && error.message ? error.message : String(error);
        }

        if (portraitBlockedReason) {
          rowIssues.push(portraitBlockedReason);
        } else if (chartTags instanceof Error) {
          rowIssues.push(chartTags.message);
        } else {
          for (const descriptor of chartTags) {
            let lastError = null;
            for (let attempt = 1; attempt <= maxChartAttempts; attempt += 1) {
              try {
                const chart = await fetchChart(api, row.tree, descriptor);
                const prev = chartsByKind.get(descriptor.kind);
                if (!prev || chart.rows.length > prev.rows.length) {
                  chartsByKind.set(descriptor.kind, chart);
                }
                if (chart.rows.length) {
                  lastError = null;
                  break;
                }
              } catch (error) {
                lastError = error;
                const msg = error && error.message ? error.message : String(error);
                if (/未登录|无权限|权限不足|验证码|滑块|身份校验|HTTP\s*(?:401|403)/i.test(msg)) {
                  throw error;
                }
              }
              if (attempt < maxChartAttempts) await sleep(800 * attempt);
            }
            if (!chartsByKind.has(descriptor.kind) && lastError) {
              rowIssues.push(lastError.message || String(lastError));
            }
          }
        }

        const orderedCharts = ['age', 'consumer']
          .map((kind) => chartsByKind.get(kind))
          .filter(Boolean);

        if (rowIssues.length) {
          warnings.push(row.name + '：' + rowIssues.join('；'));
        }

        ensureResults.push({
          name: row.baseName,
          actualName: row.name,
          ok: true,
          exists: true,
          skipped: false,
          verified: true,
          crowdId: row.crowdId,
          coverage: coverageValue,
          days: row.days,
          message: '实时规则取数',
        });

        output.push({
          role: row.role,
          crowd: {
            crowdId: row.crowdId,
            crowdName: row.name,
            coverage: coverageValue,
            coverageLabel: coverageLabel || String(coverageValue || ''),
            days: row.days,
          },
          charts: orderedCharts,
          warnings: rowIssues,
          error: !orderedCharts.length && rowIssues.length ? rowIssues.join('；') : '',
        });
      }

      await assertSameAccount();

      return {
        ok: true,
        account: { nick: api.name, shopId: api.shopId },
        category: category ? { value: category.value, name: category.name } : null,
        categories,
        days,
        industry30DayCoverage: industryCoverageLabel,
        selection,
        output,
        ensureResults,
        selectedRoles: output.map((item) => item.role),
        missingRoles: rows.filter((row) => !output.some((item) => item.role === row.role)).map((row) => row.role),
        missingReasonByRole,
        warnings: Array.from(new Set(warnings.filter(Boolean))),
      };
    } catch (error) {
      return {
        ok: false,
        stage,
        message: error && error.message ? error.message : String(error),
      };
    }
  }

  const apiExports = {
    COVERAGE_WINDOW_THRESHOLD,
    TAGS,
    ROLE_DEFS,
    option,
    fromRow,
    coverageWindow,
    formatCoverage,
    exactCoverageNumber,
    leaf,
    industry,
    store,
    video,
    exposure,
    xhsOptions,
    xhs,
    group,
    single,
    buildRules,
    validateFields,
    filterCategories,
    parseCategoryInput,
    resolveCategoryChoice,
    normalizePortraitChart,
    currentShopFromTag,
    extractIndustryCategories,
    listIndustryCategories,
    collectSevenAssetCrowds,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = apiExports;
  }
  if (root && typeof root === 'object') {
    root.TbDmpAssetsRules = apiExports;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
