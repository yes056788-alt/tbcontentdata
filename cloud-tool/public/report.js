(function () {
  'use strict';

  if (window.self !== window.top && new URLSearchParams(location.search).get('embed') === '1') {
    document.documentElement.classList.add('embedded-view');
  }

  const CHANNEL = 'taobao-full-chain-tool-v1';
  const STATUS_KEY = 'taobaoContentDiagnosisReportStatusV1';
  const REPORT_KEY = 'taobaoContentDiagnosisReportV1';
  const WXT_KEY = 'taobaoContentDiagnosisWxtReportV1';
  const XHS_STATUS_KEY = 'xhsCollectionStatusV1';
  const XHS_ANALYSIS_KEY = 'xhsAnalysisSnapshotV1';
  const PROJECT_DIRECTORY_KEY = 'taobaoProjectDirectoryV1';
  const RUN_INDEX_KEY = 'taobaoStoreRunIndexV1';
  const XHS_DETAIL_KEY_PREFIX = 'xhsAnalysisDetailChunkV1:';
  const STORAGE_KEYS = [STATUS_KEY, REPORT_KEY, WXT_KEY, XHS_STATUS_KEY, XHS_ANALYSIS_KEY];
  const SEARCH_PARAMS = new URLSearchParams(location.search);
  const ARCHIVE_RUN_ID = SEARCH_PARAMS.get('archive') || '';
  const BUILDER_MODE = SEARCH_PARAMS.get('builder') === '1';
  const STEPS = [
    { key: 'sycm', name: '生意参谋流量诊断' },
    { key: 'guanghe', name: '光合渠道与资产诊断' },
    { key: 'wxtMarketing', name: '万相台营销场景报告' },
    { key: 'wxtShortVideo', name: '万相台短视频诊断' },
    { key: 'dmp', name: '内容人群画像诊断' },
    { key: 'xiaohongshu', name: '小红书三平台并行取数与对齐' },
  ];
  const GH_CHANNELS = ['全部', '首猜', '逛逛', '搜索', '其他'];
  const GH_ASSETS = [
    { code: 'all', name: '全部资产' },
    { code: 'self', name: '自制内容' },
    { code: 'business', name: '达人合作内容' },
    { code: 'ugc', name: '其他用户内容' },
  ];
  const REFERENCES = {
    shortVideoShare: 0.60,
    seedingShare: 0.10,
    ratioGap: 6,
    recommendedShare: 0.70,
  };
  const DMP_CROWDS = [
    { role: 'tt', name: '淘天内容人群资产', color: '#0b67d1' },
    { role: 'store', name: '全店人群资产', color: '#e66a12' },
    { role: 'industryCategory', name: '行业类目人群资产', color: '#6d5ce7' },
    { role: 'industryCategoryPurchase', name: '行业类目购买人群资产', color: '#ae5bbd' },
    { role: 'storePurchase', name: '店铺购买人群资产', color: '#2c9c6d' },
    { role: 'xhs', name: '小红书内容人群资产', color: '#07947d' },
    { role: 'xhsVisit', name: '小红书进店人群', color: '#d13c5a' },
  ];
  const XHS_PLATFORMS = [
    { key: 'adstar', name: '淘宝星河', mountId: 'adstarReport', contextId: 'adstarContext' },
    { key: 'pgy', name: '蒲公英', mountId: 'pgyReport', contextId: 'pgyContext' },
    { key: 'juguang', name: '聚光', mountId: 'juguangReport', contextId: 'juguangContext' },
  ];
  const XHS_REPORT_SECTION_KEYS = XHS_PLATFORMS.map((platform) => platform.key);
  const XHS_TERMINAL_PLATFORM_STATUSES = new Set([
    'complete', 'verified_no_spend', 'partial', 'failed', 'cancelled', 'missing',
  ]);
  const XHS_VIEWABLE_PLATFORM_STATUSES = new Set(['complete', 'verified_no_spend', 'partial']);
  const XHS_PGY_SEARCH_DIMENSIONS = Object.freeze([
    { key: 'commercialCategory', label: '商业分类', allLabel: '全部商业分类' },
    { key: 'relevance', label: '品类相关度', allLabel: '全部相关度' },
    { key: 'intent', label: '搜索意图', allLabel: '全部搜索意图' },
  ]);
  const XHS_COMMERCIAL_CORRECTION = Object.freeze({
    own_brand: Object.freeze({ entityRelation: 'own_brand', topicTagId: '' }),
    competitor: Object.freeze({ entityRelation: 'competitor', topicTagId: '' }),
    own_product: Object.freeze({ entityRelation: 'own_product', topicTagId: '' }),
    need_pain_point: Object.freeze({ entityRelation: 'generic_category', topicTagId: 'need_pain_point' }),
    core_category: Object.freeze({ entityRelation: 'generic_category', topicTagId: 'core_category' }),
    adjacent_category: Object.freeze({ entityRelation: 'generic_category', topicTagId: 'adjacent_category' }),
    industry_interest: Object.freeze({ entityRelation: 'generic_category', topicTagId: 'industry_interest' }),
    unrelated: Object.freeze({ entityRelation: 'generic_category', topicTagId: 'unrelated' }),
    unknown: Object.freeze({ entityRelation: 'unknown', topicTagId: '' }),
  });
  const XHS_RELEVANCE_CORRECTION = Object.freeze({
    '强相关': 'strong', '中相关': 'medium', '弱相关': 'weak',
    '无关': 'none', '待确认': 'review',
  });
  const XHS_INTENT_CORRECTION = Object.freeze({
    '购买决策': 'purchase_decision', '对比评估': 'comparison',
    '问题解决': 'problem_solving', '使用方法': 'usage', '使用/喂养': 'usage',
    '使用/养护': 'usage', '服用/使用': 'usage', '品牌/产品查找': 'brand_product_lookup',
    '品类探索': 'category_exploration', '兴趣浏览': 'interest_browsing',
    '意图不明确': 'unclear',
  });

  function isXhsDetailKey(value) {
    const key = String(value == null ? '' : value);
    return key.startsWith(XHS_DETAIL_KEY_PREFIX) && /^\d{4,6}$/.test(
      key.slice(XHS_DETAIL_KEY_PREFIX.length)
    );
  }

  function xhsDetailKeys(snapshot) {
    const manifest = snapshot && typeof snapshot === 'object' && snapshot.detailArchive;
    if (!manifest || manifest.schema !== 'xhsAnalysisDetailManifestV1' ||
        !Array.isArray(manifest.chunks)) return [];
    return manifest.chunks.map((chunk) => String(chunk && chunk.key || ''))
      .filter((key, index, keys) => isXhsDetailKey(key) && keys.indexOf(key) === index);
  }

  function xhsDetailHash(value) {
    const text = typeof value === 'string' ? value : JSON.stringify(value);
    let hash = 0x811c9dc5;
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash.toString(16).padStart(8, '0');
  }

  function setXhsDetailRows(snapshot, kind, rows, sourceCount) {
    const values = Array.isArray(rows) ? rows : [];
    if (kind === 'pgyFacts') snapshot.pgy.facts = values;
    else if (kind === 'spotlightDaily') snapshot.spotlight.daily = values;
    else if (kind === 'starProjects') snapshot.star.projects = values;
    else if (kind === 'starOrders') snapshot.star.orders = values;
    else if (kind === 'starUnassignedNotes') snapshot.star.unassignedNotes = values;
    else if (kind === 'actions') snapshot.actions = values;
    else if (kind === 'notes') snapshot.notes = values;
    const omitted = Number(sourceCount) > values.length;
    if (kind === 'pgyFacts') snapshot.pgy.factsOmitted = omitted;
    else if (kind === 'spotlightDaily') snapshot.spotlight.dailyOmitted = omitted;
    else if (kind === 'starProjects') snapshot.star.projectsOmitted = omitted;
    else if (kind === 'starOrders') snapshot.star.ordersOmitted = omitted;
    else if (kind === 'starUnassignedNotes') snapshot.star.unassignedNotesOmitted = omitted;
    else if (kind === 'actions') snapshot.actionsOmitted = omitted;
    else if (kind === 'notes') snapshot.notesOmitted = omitted;
  }

  function hydrateXhsDetails(input, values) {
    if (!input || typeof input !== 'object') return input;
    const snapshot = JSON.parse(JSON.stringify(input));
    const manifest = snapshot.detailArchive;
    if (!manifest || manifest.schema !== 'xhsAnalysisDetailManifestV1' ||
        !Array.isArray(manifest.chunks)) return snapshot;
    const knownKinds = [
      'pgyFacts', 'spotlightDaily', 'starProjects', 'starOrders',
      'starUnassignedNotes', 'actions', 'notes',
    ];
    const rows = Object.fromEntries(knownKinds.map((kind) => [kind, []]));
    const failures = Object.fromEntries(knownKinds.map((kind) => [kind, false]));
    const missingKeys = [];
    const invalidKeys = [];
    manifest.chunks.slice().sort((left, right) => (
      Number(left && left.index) - Number(right && right.index)
    )).forEach((descriptor) => {
      const key = String(descriptor && descriptor.key || '');
      const kind = String(descriptor && descriptor.kind || '');
      const chunk = values && values[key];
      if (!isXhsDetailKey(key) || !knownKinds.includes(kind) || !chunk) {
        if (chunk) invalidKeys.push(key);
        else missingKeys.push(key);
        if (knownKinds.includes(kind)) failures[kind] = true;
        return;
      }
      const serialized = JSON.stringify(chunk);
      const valid = chunk.schema === 'xhsAnalysisDetailChunkV1' &&
        String(chunk.runId == null ? '' : chunk.runId) === String(snapshot.runId == null ? '' : snapshot.runId) &&
        Number(chunk.index) === Number(descriptor.index) && chunk.kind === kind &&
        Array.isArray(chunk.items) && chunk.items.length === Number(descriptor.count) &&
        new TextEncoder().encode(serialized).byteLength === Number(descriptor.bytes) &&
        xhsDetailHash(serialized) === String(descriptor.hash || '');
      if (!valid) {
        invalidKeys.push(key);
        failures[kind] = true;
        return;
      }
      rows[kind].push(...chunk.items);
    });
    knownKinds.forEach((kind) => {
      const section = manifest.sections && manifest.sections[kind] || {};
      const sourceCount = Number(section.sourceCount) || 0;
      const storedCount = Number(section.storedCount) || 0;
      if ((!failures[kind] && Number(section.omittedCount) === 0 &&
          rows[kind].length === storedCount && storedCount === sourceCount) || sourceCount === 0) {
        setXhsDetailRows(snapshot, kind, rows[kind], sourceCount);
      }
    });
    const complete = manifest.complete === true && !missingKeys.length && !invalidKeys.length;
    snapshot.detailArchive.load = { complete, missingKeys, invalidKeys };
    if (!complete) {
      if (!snapshot.quality || typeof snapshot.quality !== 'object') {
        snapshot.quality = { decisionReady: false, issues: [] };
      }
      if (!Array.isArray(snapshot.quality.issues)) snapshot.quality.issues = [];
      if (!snapshot.quality.issues.some((issue) => issue && issue.code === 'xhs_detail_chunk_missing')) {
        snapshot.quality.issues.push({
          severity: 'warning',
          code: 'xhs_detail_chunk_missing',
          message: '汇总数据可用，部分小红书明细分片缺失或未通过完整性校验。',
        });
      }
    }
    return snapshot;
  }

  let bridgeConnected = false;
  let bridgeVersion = '';
  let requestSequence = 0;
  let scheduledLoad = null;
  let reportLoadPromise = null;
  let reportReloadRequested = false;
  let loadedReportSignature = null;
  let reportLoadFailed = false;
  let transientNotice = '';
  let reportStatus = {};
  let reportData = null;
  let wxtReport = null;
  let xhsStatus = {};
  let xhsAnalysis = null;
  let projectDirectory = { stores: [] };
  let archiveRun = null;
  let activeSection = 'flow';
  let guangheView = 'channel';
  let xhsJuguangMode = 'multi';
  let xhsJuguangGroupBy = ['account', 'marketingObjective', 'placementType'];
  let xhsJuguangMultiGroupBy = ['account', 'marketingObjective', 'placementType'];
  let xhsJuguangFilters = {
    accountIds: [],
    marketingObjectives: [],
    placementTypes: [],
  };
  let xhsNoteFilters = {
    projectId: '',
    taskId: '',
    spuName: '',
    from: '',
    to: '',
  };
  let xhsNoteExpanded = false;
  let xhsNoteSnapshotKey = '';
  let xhsStarFilters = { projectId: '', taskId: '' };
  let xhsStarExpanded = { project: false, task: false };
  let xhsStarSnapshotKey = '';
  let xhsPgyDateRange = { from: '', to: '' };
  let xhsPgySpuName = '';
  let xhsSourceAccountFilters = { pgy: '', juguang: '' };
  let xhsPgyProjectName = '';
  let xhsPgySearchFilters = {
    commercialCategory: '', relevance: '', intent: '',
    classificationSource: '', reviewRequired: null,
  };
  let xhsPgyNoteExpanded = false;
  let xhsPgySnapshotKey = '';
  let xhsClassificationRunning = false;
  let xhsClassificationRerunRequested = false;
  let xhsClassificationRerunForce = false;
  let xhsClassificationAttemptKey = '';
  let xhsClassificationErrorCode = '';
  let xhsClassificationArchiveSaveFailed = false;
  let xhsClassificationCorrectionKeyword = '';
  let xhsClassificationPendingPatch = null;
  let xhsClassificationSettingsSaving = false;
  let xhsClassificationController = null;
  const pendingRequests = new Map();
  const expanded = {
    channel: new Set(),
    asset: new Set(),
  };

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function asNumber(value) {
    if (value === null || value === undefined || value === '') return null;
    const number = Number(String(value).replace(/[,，¥￥\s]/g, '').replace(/%$/, ''));
    if (!Number.isFinite(number)) return null;
    return /%$/.test(String(value)) ? number / 100 : number;
  }

  function divide(numerator, denominator) {
    const top = asNumber(numerator);
    const bottom = asNumber(denominator);
    if (top === null || bottom === null || bottom === 0) return null;
    return top / bottom;
  }

  function formatInteger(value) {
    const number = asNumber(value);
    return number === null ? '—' : Math.round(number).toLocaleString('zh-CN');
  }

  function formatMoney(value) {
    const number = asNumber(value);
    if (number === null) return '—';
    return '¥' + number.toLocaleString('zh-CN', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    });
  }

  function formatPercent(value, digits) {
    const number = asNumber(value);
    if (number === null) return '—';
    return (number * 100).toLocaleString('zh-CN', {
      minimumFractionDigits: Number(digits == null ? 1 : digits),
      maximumFractionDigits: Number(digits == null ? 1 : digits),
    }) + '%';
  }

  function formatDecimal(value, digits) {
    const number = asNumber(value);
    if (number === null) return '—';
    return number.toLocaleString('zh-CN', {
      minimumFractionDigits: Number(digits == null ? 2 : digits),
      maximumFractionDigits: Number(digits == null ? 2 : digits),
    });
  }

  function formatDateTime(value) {
    const time = Number(value);
    return Number.isFinite(time) && time > 0 ? new Date(time).toLocaleString('zh-CN') : '';
  }

  function updateConnection(connected, version, message) {
    bridgeConnected = Boolean(connected);
    if (version) bridgeVersion = String(version);
    const state = document.getElementById('connectionState');
    state.className = 'connection-state ' + (bridgeConnected ? 'connected' : 'disconnected');
    state.textContent = bridgeConnected ? '数据助手已连接' : (message || '数据助手未连接');
    document.getElementById('extensionVersion').textContent = bridgeVersion ? 'v' + bridgeVersion : '';
    updateButtons();
  }

  function requestBridge(action, payload, timeoutMs) {
    return new Promise((resolve, reject) => {
      const requestId = 'tb-report-' + Date.now().toString(36) + '-' + (++requestSequence).toString(36);
      const timeout = window.setTimeout(() => {
        pendingRequests.delete(requestId);
        reject(new Error('未连接淘宝数据助手，请重载扩展后刷新本页。'));
      }, Number(timeoutMs) || 15000);
      pendingRequests.set(requestId, { resolve, reject, timeout });
      window.postMessage({
        channel: CHANNEL,
        type: 'request',
        requestId,
        action,
        payload: payload || {},
      }, location.origin);
    });
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== location.origin) return;
    const message = event.data;
    if (!message || message.channel !== CHANNEL) return;
    if (message.type === 'ready') {
      updateConnection(true, message.version || '', '', message.capabilities);
      if (!BUILDER_MODE && loadedReportSignature === null) scheduleLoad();
      return;
    }
    if (message.type === 'storageChanged') {
      updateConnection(true, message.version || '', '', message.capabilities);
      const keys = Array.isArray(message.keys) ? message.keys : [];
      // A saved report is independent of the collection currently running.
      const relevantChange = ARCHIVE_RUN_ID
        ? keys.some((key) => key === RUN_INDEX_KEY || key === PROJECT_DIRECTORY_KEY)
        : keys.some((key) => STORAGE_KEYS.includes(key) ||
          key === PROJECT_DIRECTORY_KEY || xhsDetailKeys(xhsAnalysis).includes(key));
      if (!BUILDER_MODE && relevantChange) scheduleLoad();
      return;
    }
    if (message.type !== 'response' || !message.requestId) return;
    const pending = pendingRequests.get(message.requestId);
    if (!pending) return;
    window.clearTimeout(pending.timeout);
    pendingRequests.delete(message.requestId);
    if (message.ok) {
      updateConnection(true, message.version || '', '', message.capabilities);
      pending.resolve(message.data);
    } else {
      pending.reject(new Error(message.message || '数据助手请求失败。'));
    }
  });

  function scheduleLoad() {
    if (scheduledLoad) window.clearTimeout(scheduledLoad);
    scheduledLoad = window.setTimeout(() => {
      scheduledLoad = null;
      loadReport();
    }, 160);
  }

  function loadReport() {
    if (reportLoadPromise) {
      reportReloadRequested = true;
      return reportLoadPromise;
    }
    reportLoadPromise = readReport().finally(() => {
      reportLoadPromise = null;
      if (reportReloadRequested) {
        reportReloadRequested = false;
        scheduleLoad();
      }
    });
    return reportLoadPromise;
  }

  async function readReport() {
    try {
      if (ARCHIVE_RUN_ID) {
        const [response, directoryStored] = await Promise.all([
          requestBridge('getStoreRun', { runId: ARCHIVE_RUN_ID }, 45000),
          requestBridge('getStorage', { keys: [PROJECT_DIRECTORY_KEY] }, 30000),
        ]);
        projectDirectory = xhsObject(directoryStored && directoryStored[PROJECT_DIRECTORY_KEY]);
        const run = response && response.run;
        if (!run || typeof run !== 'object' || run.runId !== ARCHIVE_RUN_ID) {
          throw new Error('未找到这条店铺历史归档。');
        }
        applyArchiveRun(run);
      } else {
        const stored = await requestBridge('getStorage', {
          keys: STORAGE_KEYS.concat(PROJECT_DIRECTORY_KEY),
        }, 30000);
        reportStatus = stored && stored[STATUS_KEY] || {};
        reportData = stored && stored[REPORT_KEY] || null;
        wxtReport = stored && stored[WXT_KEY] || null;
        xhsStatus = stored && stored[XHS_STATUS_KEY] || {};
        projectDirectory = xhsObject(stored && stored[PROJECT_DIRECTORY_KEY]);
        const baseAnalysis = stored && stored[XHS_ANALYSIS_KEY] || null;
        const detailKeys = xhsDetailKeys(baseAnalysis);
        const detailValues = detailKeys.length
          ? await requestBridge('getStorage', { keys: detailKeys }, 45000)
          : {};
        xhsAnalysis = hydrateXhsDetails(baseAnalysis, detailValues);
        archiveRun = null;
      }
      if (reportStatus.running || reportStatus.finishedAt || reportStatus.error) transientNotice = '';
      if (xhsClassificationController && xhsClassificationController.identity !==
          xhsClassificationIdentity(xhsAnalysis, xhsObject(xhsAnalysis).pgy)) {
        xhsClassificationController.controller.abort();
      }
      // Index timestamps and unrelated store edits must not rebuild the report DOM.
      // Keep the fresh directory/run for editing and exports even when the visible
      // report inputs have not changed.
      const signature = JSON.stringify([
        reportStatus, reportData, wxtReport, xhsStatus, xhsAnalysis,
        currentXhsStoreClassification(xhsAnalysis),
      ]);
      if (signature !== loadedReportSignature) {
        render();
        loadedReportSignature = signature;
        scheduleXhsSearchClassification();
      } else if (reportLoadFailed) {
        renderNotice();
      }
      reportLoadFailed = false;
    } catch (error) {
      reportLoadFailed = true;
      updateConnection(false, '', error.message);
      document.getElementById('reportNotice').textContent = error.message;
    }
  }

  function applyArchiveRun(run) {
    if (!run || typeof run !== 'object' || !run.runId) throw new Error('店铺历史归档无效。');
    const snapshots = run.snapshots && typeof run.snapshots === 'object' ? run.snapshots : {};
    reportStatus = snapshots[STATUS_KEY] || {};
    reportData = snapshots[REPORT_KEY] || null;
    wxtReport = snapshots[WXT_KEY] || null;
    xhsStatus = snapshots[XHS_STATUS_KEY] || {};
    xhsAnalysis = hydrateXhsDetails(snapshots[XHS_ANALYSIS_KEY] || null, snapshots);
    archiveRun = run;
  }

  function reportIsRunning() {
    if (!reportStatus || reportStatus.running !== true) return false;
    const updatedAt = Number(reportStatus.updatedAt || reportStatus.startedAt);
    return Number.isFinite(updatedAt) && Date.now() - updatedAt < 25 * 60 * 1000;
  }

  function updateButtons() {
    const hasData = Boolean(reportData) || sectionHasData('flow') || sectionHasData('guanghe') ||
      sectionHasData('wxt') || sectionHasData('shortVideo') || sectionHasData('dmp') ||
      XHS_REPORT_SECTION_KEYS.some((section) => sectionHasData(section));
    const refresh = document.getElementById('refreshReportBtn');
    const exportButton = document.getElementById('exportReportBtn');
    const clear = document.getElementById('clearReportBtn');
    if (refresh) refresh.disabled = !bridgeConnected;
    if (exportButton) exportButton.disabled = !hasData;
    if (clear) clear.disabled = !bridgeConnected || (
      !reportData && !wxtReport && !xhsAnalysis &&
      !Object.keys(reportStatus || {}).length && !Object.keys(xhsStatus || {}).length
    );
  }

  function resultByKey(key) {
    const results = Array.isArray(reportStatus && reportStatus.results)
      ? reportStatus.results
      : (Array.isArray(reportData && reportData.results) ? reportData.results : []);
    return results.find((item) => item && item.key === key) || null;
  }

  function renderProgress() {
    const running = reportIsRunning();
    const results = STEPS.map((step) => resultByKey(step.key));
    const finishedCount = results.filter(Boolean).length;
    const currentName = String(reportStatus && reportStatus.currentStep || '');
    const activeNames = new Set(
      Array.isArray(reportStatus && reportStatus.activeSteps)
        ? reportStatus.activeSteps.map(String)
        : (currentName ? [currentName] : [])
    );
    const progress = running
      ? Math.min(97, (finishedCount + Math.min(activeNames.size * 0.34, STEPS.length - finishedCount)) /
        STEPS.length * 100)
      : (finishedCount ? finishedCount / STEPS.length * 100 : 0);
    document.getElementById('reportProgressBar').style.width = progress.toFixed(2) + '%';
    document.getElementById('reportSteps').innerHTML = STEPS.map((step, index) => {
      const result = results[index];
      const isCurrent = running && activeNames.has(step.name) && !result;
      const state = result
        ? (result.skipped ? 'skipped' : (!result.ok ? 'failed' : (result.partial ? 'partial' : 'success')))
        : (isCurrent ? 'running' : 'waiting');
      const label = result
        ? (result.skipped ? '跳过' : (!result.ok ? '失败' : (result.partial ? '部分完成' : '完成')))
        : (isCurrent ? '进行中' : '等待');
      const detail = result && result.message ? result.message : (isCurrent ? '正在打开平台并读取数据' : '尚未开始');
      return '<div class="report-step ' + state + '">' +
        '<span class="report-step-index">' + String(index + 1).padStart(2, '0') + '</span>' +
        '<div class="report-step-copy"><strong>' + escapeHtml(step.name) + '</strong>' +
        '<span title="' + escapeHtml(detail) + '">' + escapeHtml(detail) + '</span></div>' +
        '<b>' + label + '</b></div>';
    }).join('');
    const copy = document.getElementById('reportRunCopy');
    copy.textContent = running
      ? '正在并行生成：' + (Array.from(activeNames).join('、') || '准备报告任务')
      : '淘宝任务与小红书三源同时启动；三源统一对齐后发布各来源结果';
  }

  function sectionResultKey(section) {
    if (section === 'flow') return 'sycm';
    if (section === 'guanghe') return 'guanghe';
    if (section === 'wxt') return 'wxtMarketing';
    if (section === 'shortVideo') return 'wxtShortVideo';
    if (section === 'xiaohongshu' || XHS_REPORT_SECTION_KEYS.includes(section)) return 'xiaohongshu';
    return 'dmp';
  }

  function xhsPlatformDefinition(section) {
    return XHS_PLATFORMS.find((platform) => platform.key === section) || null;
  }

  function xhsPlatformState(section) {
    if (!xhsStatusBelongsToCurrentReport()) return {};
    const platforms = xhsStatus && xhsStatus.platforms && typeof xhsStatus.platforms === 'object'
      ? xhsStatus.platforms : {};
    return platforms[section] && typeof platforms[section] === 'object' ? platforms[section] : {};
  }

  function xhsPlatformSelected(section) {
    const reportScope = currentReportRunScope();
    if (reportScope.runId) {
      if (Array.isArray(reportStatus && reportStatus.platforms)) {
        return reportStatus.platforms.map(String).filter((platform) => (
          XHS_REPORT_SECTION_KEYS.includes(platform)
        )).includes(section);
      }
      if (reportScope.synchronized && Array.isArray(reportData && reportData.platforms)) {
        return reportData.platforms.map(String).filter((platform) => (
          XHS_REPORT_SECTION_KEYS.includes(platform)
        )).includes(section);
      }
    }
    const selected = Array.isArray(xhsAnalysis && xhsAnalysis.selectedPlatforms)
      ? xhsAnalysis.selectedPlatforms.map(String)
      : [];
    if (selected.length) return selected.includes(section);
    const reportPlatforms = Array.isArray(reportData && reportData.platforms)
      ? reportData.platforms.map(String)
      : [];
    if (reportPlatforms.some((platform) => XHS_REPORT_SECTION_KEYS.includes(platform))) {
      return reportPlatforms.includes(section);
    }
    const states = xhsStatus && xhsStatus.platforms && typeof xhsStatus.platforms === 'object'
      ? xhsStatus.platforms : {};
    return Object.prototype.hasOwnProperty.call(states, section) || Boolean(xhsAnalysis);
  }

  function currentReportRunScope() {
    const statusRunId = String(reportStatus && reportStatus.runId || '');
    const dataRunId = String(reportData && reportData.runId || '');
    return {
      runId: statusRunId || dataRunId,
      synchronized: !(statusRunId && dataRunId && statusRunId !== dataRunId),
    };
  }

  function xhsRunBelongsToCurrentReport(runId) {
    const scope = currentReportRunScope();
    if (!scope.synchronized) return false;
    if (!scope.runId) return true;
    const childRunId = String(runId || '');
    const embeddedRunId = String(
      reportData && reportData.xiaohongshu && reportData.xiaohongshu.runId || ''
    );
    if (embeddedRunId) return Boolean(childRunId) && childRunId === embeddedRunId;
    if (archiveRun) return true;
    return Boolean(childRunId) && childRunId.startsWith(scope.runId + '-xhs-attempt-');
  }

  function xhsStatusBelongsToCurrentReport() {
    return xhsRunBelongsToCurrentReport(String(xhsStatus && xhsStatus.runId || ''));
  }

  function requestedXhsPlatformsForSnapshot() {
    if (xhsStatusBelongsToCurrentReport() && Array.isArray(xhsStatus && xhsStatus.requestedPlatforms)) {
      return xhsStatus.requestedPlatforms.map(String).filter((platform) => (
        XHS_REPORT_SECTION_KEYS.includes(platform)
      ));
    }
    if (xhsRunBelongsToCurrentReport(String(xhsAnalysis && xhsAnalysis.runId || '')) &&
        Array.isArray(xhsAnalysis && xhsAnalysis.selectedPlatforms)) {
      return xhsAnalysis.selectedPlatforms.map(String).filter((platform) => (
        XHS_REPORT_SECTION_KEYS.includes(platform)
      ));
    }
    const selectedByReport = XHS_REPORT_SECTION_KEYS.filter(xhsPlatformSelected);
    if (selectedByReport.length) return selectedByReport;
    const states = xhsStatusBelongsToCurrentReport() && xhsStatus && xhsStatus.platforms &&
      typeof xhsStatus.platforms === 'object' ? xhsStatus.platforms : {};
    return XHS_REPORT_SECTION_KEYS.filter((platform) => Object.prototype.hasOwnProperty.call(states, platform));
  }

  function validXhsAnalysisSnapshot() {
    if (!xhsAnalysis) return false;
    if (xhsStatus && xhsStatus.running === true) return false;
    const reportScope = currentReportRunScope();
    if (!reportScope.synchronized) return false;
    const statusRunId = String(xhsStatus && xhsStatus.runId || '');
    const analysisRunId = String(xhsAnalysis && xhsAnalysis.runId || '');
    if (reportScope.runId && !archiveRun && (!statusRunId || !analysisRunId)) return false;
    if (!xhsRunBelongsToCurrentReport(statusRunId) || !xhsRunBelongsToCurrentReport(analysisRunId)) return false;
    if (statusRunId && analysisRunId && statusRunId !== analysisRunId) return false;
    const requested = requestedXhsPlatformsForSnapshot();
    const states = xhsStatus && xhsStatus.platforms && typeof xhsStatus.platforms === 'object'
      ? xhsStatus.platforms : {};
    return requested.length > 0 && requested.every((platform) => {
      if (!Object.prototype.hasOwnProperty.call(states, platform)) return false;
      return XHS_TERMINAL_PLATFORM_STATUSES.has(String(states[platform] && states[platform].status || ''));
    });
  }

  function validWxtSnapshot() {
    return Boolean(wxtReport && reportData && wxtReport.runId === reportData.runId);
  }

  function sectionHasData(section) {
    if (XHS_REPORT_SECTION_KEYS.includes(section)) {
      if (!validXhsAnalysisSnapshot() || !xhsPlatformSelected(section)) return false;
      const status = String(xhsPlatformState(section).status || '');
      return XHS_VIEWABLE_PLATFORM_STATUSES.has(status);
    }
    if (section === 'xiaohongshu') return validXhsAnalysisSnapshot();
    if (section === 'flow') return Boolean(reportData && reportData.sycm);
    if (section === 'guanghe') return Boolean(reportData && reportData.guanghe);
    if (section === 'wxt') return Boolean(validWxtSnapshot() && wxtReport.marketing && wxtReport.marketing.ok);
    if (section === 'shortVideo') {
      return Boolean(validWxtSnapshot() && wxtReport.shortVideo && wxtReport.shortVideo.ok);
    }
    return Boolean(reportData && reportData.dmp && Array.isArray(reportData.dmp.results) &&
      reportData.dmp.results.length);
  }

  function sectionError(section) {
    if (XHS_REPORT_SECTION_KEYS.includes(section)) {
      const platform = xhsPlatformDefinition(section);
      if (!xhsPlatformSelected(section)) return '';
      const validSnapshot = validXhsAnalysisSnapshot();
      const result = resultByKey('xiaohongshu');
      if (!validSnapshot && result && result.ok === false) {
        return result.message || platform.name + '未生成可用的分析快照。';
      }
      if (!xhsStatusBelongsToCurrentReport()) return '';
      const state = xhsPlatformState(section);
      const status = String(state.status || 'missing');
      if (status === 'failed') return platform.name + '取数失败，请展开技术详情后重试。';
      if (status === 'cancelled') return platform.name + '取数已取消。';
      if (!validSnapshot && result && ['failed', 'partial'].includes(String(xhsStatus && xhsStatus.status || ''))) {
        return platform.name + '报告未生成，请修复失败来源后重试。';
      }
      if (status === 'partial') return platform.name + '数据仅部分完成，请核对质量提示。';
      return '';
    }
    if (section === 'xiaohongshu') {
      const result = resultByKey('xiaohongshu');
      if (!xhsAnalysis && result && result.ok === false) {
        return result.message || '小红书三平台取数未生成可用的分析快照。';
      }
      if (!xhsAnalysis && xhsStatus && xhsStatus.status === 'failed') {
        return '小红书三平台取数失败，请修复失败来源后重试。';
      }
      if (!xhsAnalysis && xhsStatus && xhsStatus.status === 'partial') {
        return '小红书三平台仅部分完成，分析快照未生成，请补齐失败来源后重试。';
      }
      return '';
    }
    const result = resultByKey(sectionResultKey(section));
    if (result && result.ok === false) return result.message || '本章节生成失败。';
    if (section === 'flow') {
      const ghResult = resultByKey('guanghe');
      if (ghResult && ghResult.ok === false) return '流量诊断需要光合内容指标：' + ghResult.message;
    }
    if (validWxtSnapshot() && (section === 'wxt' || section === 'shortVideo')) {
      const block = section === 'wxt' ? wxtReport.marketing : wxtReport.shortVideo;
      if (block && block.ok === false) return block.message || '本章节生成失败。';
    }
    return '';
  }

  function renderNotice() {
    const notice = document.getElementById('reportNotice');
    if (transientNotice) {
      notice.textContent = transientNotice;
      return;
    }
    if (reportIsRunning()) {
      notice.textContent = '报告任务正在后台执行；小红书三源全部结束后才会一起发布星河、蒲公英和聚光报告。';
      return;
    }
    if (reportStatus && reportStatus.error) {
      notice.textContent = reportStatus.error;
      return;
    }
    const results = STEPS.map((step) => resultByKey(step.key)).filter(Boolean);
    const failures = results.filter((item) => !item.ok);
    const partials = results.filter((item) => item.ok && item.partial);
    const messages = [];
    if (failures.length) {
      messages.push('部分章节未生成：' + failures.map((item) => (
        item.name + '（' + (item.message || '未返回数据') + '）'
      )).join('；'));
    }
    if (partials.length) {
      messages.push('部分章节数据不完整：' + partials.map((item) => (
        item.name + (item.message ? '（' + item.message + '）' : '')
      )).join('；'));
    }
    notice.textContent = messages.join('；');
  }

  function renderTabs() {
    document.querySelectorAll('.report-tab').forEach((button) => {
      const section = button.getAttribute('data-section');
      button.classList.toggle('active', section === activeSection);
      button.classList.toggle('has-data', sectionHasData(section));
      button.classList.toggle('has-error', Boolean(sectionError(section)));
    });
  }

  function dateDescription(value) {
    const candidates = [];
    if (value && typeof value === 'object') {
      ['visibleRange', 'rangeText', 'dateRange', 'text', 'label'].forEach((key) => {
        if (value[key]) candidates.push(String(value[key]));
      });
      Object.values(value).forEach((item) => {
        if (typeof item === 'string' || typeof item === 'number') candidates.push(String(item));
      });
    } else if (value) {
      candidates.push(String(value));
    }
    const text = candidates.join(' ');
    const dates = text.match(/\d{4}[./-]\d{2}[./-]\d{2}/g) || [];
    if (dates.length >= 2) return dates[0] + ' 至 ' + dates[dates.length - 1];
    if (dates.length === 1) return dates[0];
    return text || '最近30个完整自然日';
  }

  function metricClass(value, reference) {
    const number = asNumber(value);
    return number !== null && number >= reference ? 'good' : 'watch';
  }

  function flowModel() {
    const traffic = reportData && reportData.sycm || {};
    const guanghe = reportData && reportData.guanghe || {};
    const rows = Array.isArray(guanghe.rows) ? guanghe.rows : [];
    const total = rows.find((row) => row.channel === '全部' && row.assetCode === 'all') || {};
    const shortShare = divide(traffic.shortVideoVisitors, traffic.storeVisitors);
    const removedMicroVisitors = asNumber(traffic.productVisitors) !== null && asNumber(traffic.microDetailVisitors) !== null
      ? asNumber(traffic.productVisitors) - asNumber(traffic.microDetailVisitors)
      : null;
    const recommendedShare = removedMicroVisitors === null
      ? asNumber(traffic.recommendedTrafficShare)
      : divide(asNumber(traffic.storeVisitors) - removedMicroVisitors, traffic.storeVisitors);
    const seedingShare = asNumber(guanghe.seedingGmvShare);
    return {
      traffic,
      guanghe,
      total,
      shortShare,
      removedMicroVisitors,
      recommendedShare,
      seedingShare,
      ratioGap: divide(shortShare, seedingShare),
    };
  }

  function buildFlowMarkup() {
    if (!sectionHasData('flow')) return '';
    const model = flowModel();
    const rows = [
      ['访问店铺访客数', formatInteger(model.traffic.storeVisitors), '—', '生意参谋流量页', ''],
      ['短视频访客数', formatInteger(model.traffic.shortVideoVisitors), '—', '生意参谋流量页', ''],
      ['短视频访客数占比', formatPercent(model.shortShare), formatPercent(REFERENCES.shortVideoShare), '短视频访客数 / 访问店铺访客数', metricClass(model.shortShare, REFERENCES.shortVideoShare)],
      ['种草成交金额', formatMoney(model.total.seedingAmount), '—', '光合资产总览', ''],
      ['种草成交金额占比全店', formatPercent(model.seedingShare), formatPercent(REFERENCES.seedingShare), '光合资产总览 30 日口径', metricClass(model.seedingShare, REFERENCES.seedingShare)],
      ['率值倍差', formatDecimal(model.ratioGap, 1), String(REFERENCES.ratioGap), '短视频访客占比 / 种草成交金额占比', metricClass(model.ratioGap, REFERENCES.ratioGap)],
      ['商品访客数', formatInteger(model.traffic.productVisitors), '—', '生意参谋流量页', ''],
      ['商品微详情访客数', formatInteger(model.traffic.microDetailVisitors), '—', '生意参谋流量页', ''],
      ['剔除微详情访客数', formatInteger(model.removedMicroVisitors), '—', '商品访客数 - 商品微详情访客数', ''],
      ['推荐流量占比', formatPercent(model.recommendedShare), formatPercent(REFERENCES.recommendedShare), '（店铺访客数 - 剔除微详情访客数）/ 店铺访客数', metricClass(model.recommendedShare, REFERENCES.recommendedShare)],
    ];
    return '<div class="report-table-block"><table><thead><tr><th>指标</th><th>数值</th><th>参考</th><th>来源 / 公式</th></tr></thead><tbody>' +
      rows.map((row) => '<tr><td>' + escapeHtml(row[0]) + '</td><td class="metric-result ' + row[4] + '">' +
        escapeHtml(row[1]) + '</td><td>' + escapeHtml(row[2]) + '</td><td>' + escapeHtml(row[3]) + '</td></tr>').join('') +
      '</tbody></table></div>';
  }

  function findGuangheRow(channel, assetCode) {
    const rows = reportData && reportData.guanghe && Array.isArray(reportData.guanghe.rows)
      ? reportData.guanghe.rows
      : [];
    return rows.find((row) => row.channel === channel && row.assetCode === assetCode) || null;
  }

  function guangheHighest(rows, getter) {
    const values = (rows || []).map(getter).filter(Number.isFinite);
    return values.length ? Math.max.apply(null, values) : null;
  }

  function guangheIsHighest(row, peerRows, getter) {
    const value = getter(row);
    const highest = guangheHighest(peerRows, getter);
    return Number.isFinite(value) && Number.isFinite(highest) && highest > 0 &&
      Math.abs(value - highest) < Math.max(1, Math.abs(highest)) * 1e-10;
  }

  function guangheMetricCell(text, best, label) {
    return '<td' + (best ? ' class="guanghe-best"' : '') + '>' + text +
      (best ? '<span class="guanghe-best-tag">' + escapeHtml(label || '最高') + '</span>' : '') +
      '</td>';
  }

  function guangheCells(row, baseline, assetView, peerRows) {
    const contentShare = divide(row.contentViewers, baseline.contentViewers);
    const clickShare = divide(row.productClickers, baseline.productClickers);
    const cartShare = divide(row.cartBuyers, baseline.cartBuyers);
    const buyerShare = divide(row.seedingBuyers, baseline.seedingBuyers);
    const aov = divide(row.seedingAmount, row.seedingBuyers);
    const uvValue = divide(row.seedingAmount, row.contentViewers);
    const shareGetter = (field) => (candidate) => divide(candidate[field], baseline[field]);
    const aovGetter = (candidate) => divide(candidate.seedingAmount, candidate.seedingBuyers);
    const uvValueGetter = (candidate) => divide(candidate.seedingAmount, candidate.contentViewers);
    const supply = assetView
      ? guangheMetricCell(formatInteger(row.publishedContents), false) +
        guangheMetricCell(formatInteger(row.publicContents), false) +
        guangheMetricCell(formatPercent(divide(row.publicContents, row.publishedContents), 1), false)
      : '';
    return supply +
      guangheMetricCell(formatInteger(row.contentViewers), false) +
      guangheMetricCell(
        formatPercent(contentShare),
        guangheIsHighest(row, peerRows, shareGetter('contentViewers')),
        '占比最高'
      ) +
      guangheMetricCell(formatPercent(row.paidTrafficShare), false) +
      guangheMetricCell(formatInteger(row.productClickers), false) +
      guangheMetricCell(
        formatPercent(clickShare),
        guangheIsHighest(row, peerRows, shareGetter('productClickers')),
        '占比最高'
      ) +
      guangheMetricCell(formatInteger(row.cartBuyers), false) +
      guangheMetricCell(
        formatPercent(cartShare),
        guangheIsHighest(row, peerRows, shareGetter('cartBuyers')),
        '占比最高'
      ) +
      guangheMetricCell(formatInteger(row.seedingBuyers), false) +
      guangheMetricCell(
        formatPercent(buyerShare),
        guangheIsHighest(row, peerRows, shareGetter('seedingBuyers')),
        '占比最高'
      ) +
      guangheMetricCell(formatMoney(row.seedingAmount), false) +
      guangheMetricCell(
        formatMoney(aov),
        guangheIsHighest(row, peerRows, aovGetter),
        '价值最高'
      ) +
      guangheMetricCell(
        formatDecimal(uvValue),
        guangheIsHighest(row, peerRows, uvValueGetter),
        '价值最高'
      );
  }

  function guangheHeader(assetView) {
    const supplyGroup = assetView ? '<th colspan="3">内容供给</th>' : '';
    const supplyColumns = assetView ? '<th>发布内容数</th><th>公域内容数</th><th>审核通过率</th>' : '';
    return '<thead><tr><th class="guanghe-dimension-head" rowspan="2">' +
      (assetView ? '资产' : '渠道') + '</th>' + supplyGroup +
      '<th colspan="3">内容查看人数</th><th colspan="2">商品点击人数</th>' +
      '<th colspan="2">商品加购人数</th><th colspan="2">种草成交人数</th><th colspan="3">价值</th></tr>' +
      '<tr>' + supplyColumns +
      '<th>人数</th><th>占比</th><th>付费占比</th>' +
      '<th>人数</th><th>占比</th><th>人数</th><th>占比</th>' +
      '<th>人数</th><th>占比</th><th>种草成交金额</th><th>客单价</th><th>UV价值</th>' +
      '</tr></thead>';
  }

  function buildGuangheRows(view, includeAllChildren, options) {
    const exportMode = Boolean(options && options.exportMode);
    const assetView = view === 'asset';
    const parentDefinitions = assetView
      ? GH_ASSETS.map((asset) => ({ key: asset.code, label: asset.name, row: findGuangheRow('全部', asset.code) }))
      : GH_CHANNELS.map((channel) => ({ key: channel, label: channel, row: findGuangheRow(channel, 'all') }));
    const parentPeers = parentDefinitions
      .filter((parent) => parent.row && parent.key !== (assetView ? 'all' : '全部'))
      .map((parent) => parent.row);
    return parentDefinitions.map((parent) => {
      if (!parent.row) return '';
      const children = assetView
        ? GH_CHANNELS.filter((channel) => channel !== '全部').map((channel) => ({
          label: channel,
          row: findGuangheRow(channel, parent.key),
        })).filter((item) => item.row)
        : GH_ASSETS.filter((asset) => asset.code !== 'all').map((asset) => ({
          label: asset.name,
          row: findGuangheRow(parent.key, asset.code),
        })).filter((item) => item.row);
      const childPeers = children.map((child) => child.row);
      const isExpanded = exportMode ? false : includeAllChildren || expanded[view].has(parent.key);
      const shouldRenderChildren = isExpanded || exportMode;
      const button = includeAllChildren || !children.length ? '' : '<button class="dimension-button" type="button" data-expand-view="' +
        view + '" data-expand-key="' + escapeHtml(parent.key) + '" data-expand-label="' +
        escapeHtml(parent.label) + '" aria-expanded="' + String(isExpanded) + '" aria-label="' +
        (isExpanded ? '收起' : '展开') + escapeHtml(parent.label) + '明细">' +
        (isExpanded ? '−' : '+') + '</button>';
      let markup = '<tr class="guanghe-parent"><td class="guanghe-dimension">' + button +
        '<strong>' + escapeHtml(parent.label) + '</strong></td>' +
        guangheCells(
          parent.row,
          findGuangheRow('全部', 'all') || parent.row,
          assetView,
          parent.key === (assetView ? 'all' : '全部') ? [] : parentPeers
        ) + '</tr>';
      if (shouldRenderChildren) {
        markup += children.map((child) => '<tr class="dimension-child' +
          (exportMode && !isExpanded ? ' export-collapsed-child' : '') +
          '" ' + (exportMode && !isExpanded ? 'hidden' : '') +
          ' data-export-parent-view="' + escapeHtml(view) +
          '" data-export-parent-key="' + escapeHtml(parent.key) + '">' +
          '<td class="guanghe-dimension">' +
          escapeHtml(child.label) + '</td>' +
          guangheCells(child.row, parent.row, assetView, childPeers) + '</tr>').join('');
      }
      return markup;
    }).join('');
  }

  function buildGuangheMarkup(view, includeAllChildren, options) {
    if (!reportData || !reportData.guanghe) return '';
    const assetView = view === 'asset';
    return '<div class="report-table-block"><table class="guanghe-table ' + (assetView ? 'asset-view' : '') + '">' +
      guangheHeader(assetView) + '<tbody>' + buildGuangheRows(view, includeAllChildren, options) + '</tbody></table></div>';
  }

  function renderFlow() {
    const target = document.getElementById('flowReport');
    const error = sectionError('flow');
    if (!sectionHasData('flow')) {
      target.innerHTML = '<div class="section-error"><strong>' + (error ? '流量诊断未生成' : '等待流量诊断') +
        '</strong><p>' + escapeHtml(error || '本章节完成后会自动显示。') + '</p></div>';
      return;
    }
    const model = flowModel();
    document.getElementById('flowContext').textContent =
      '流量：' + dateDescription(model.traffic.dateContext) + '；内容：' +
      dateDescription(model.guanghe.filterContext) + '。';
    target.innerHTML = buildFlowMarkup();
  }

  function renderGuanghe() {
    const target = document.getElementById('guangheReport');
    const error = sectionError('guanghe');
    if (!sectionHasData('guanghe')) {
      target.innerHTML = '<div class="section-error"><strong>' + (error ? '光合诊断未生成' : '等待光合诊断') +
        '</strong><p>' + escapeHtml(error || '本章节完成后会自动显示。') + '</p></div>';
      return;
    }
    const context = reportData.guanghe.filterContext || {};
    document.getElementById('guangheContext').textContent = Object.keys(context).length
      ? Object.entries(context).map(([key, value]) => key + '：' + value).join('；')
      : '最近30个完整自然日 · 光合资产总览接口';
    document.querySelectorAll('[data-guanghe-view]').forEach((button) => {
      button.classList.toggle('active', button.getAttribute('data-guanghe-view') === guangheView);
    });
    target.innerHTML = buildGuangheMarkup(guangheView, false);
  }

  function dmpResultsByRole() {
    const results = reportData && reportData.dmp && Array.isArray(reportData.dmp.results)
      ? reportData.dmp.results
      : [];
    return new Map(results.filter((item) => item && item.role).map((item) => [item.role, item]));
  }

  function dmpChartMatches(chart, kind) {
    const name = String(chart && chart.tagName || '');
    return kind === 'age' ? /年龄/.test(name) : /消费能力|购买力/.test(name);
  }

  function dmpChartFor(result, kind) {
    const charts = Array.isArray(result && result.charts) ? result.charts : [];
    return charts.find((chart) => dmpChartMatches(chart, kind)) || null;
  }

  function dmpRate(value) {
    if (value === null || value === undefined || value === '') return null;
    const number = Number(String(value).replace(/[%％,，\s]/g, ''));
    return Number.isFinite(number) ? number : null;
  }

  function formatDmpRate(value) {
    const number = dmpRate(value);
    if (number === null) return '—';
    return number.toLocaleString('zh-CN', { maximumFractionDigits: 2 }) + '%';
  }

  function formatDmpCount(value) {
    const number = asNumber(value);
    if (number !== null) return Math.round(number).toLocaleString('zh-CN');
    const text = String(value == null ? '' : value).trim();
    return text && !/^[-–—]+$/.test(text) ? text : '—';
  }

  function buildDmpTagModel(kind) {
    const byRole = dmpResultsByRole();
    const options = new Map();
    DMP_CROWDS.forEach((definition) => {
      const result = byRole.get(definition.role);
      const chart = dmpChartFor(result, kind);
      (Array.isArray(chart && chart.rows) ? chart.rows : []).forEach((row) => {
        const optionKey = String(row && (row.optionValue || row.optionName) || '');
        if (!optionKey) return;
        if (!options.has(optionKey)) {
          options.set(optionKey, {
            optionName: String(row.optionName || optionKey),
            rows: new Map(),
          });
        }
        options.get(optionKey).rows.set(definition.role, row);
      });
    });
    return Array.from(options.values()).sort((left, right) => {
      const maximum = (option) => Math.max(0, ...Array.from(option.rows.values()).map((row) => dmpRate(row.rate) || 0));
      return maximum(right) - maximum(left);
    });
  }

  function dmpPackageName(result, fallback) {
    const crowd = result?.crowd;
    const matched = crowd?.crowdId && reportData?.dmp?.ensureResults?.find(item =>
      item?.crowdId != null && String(item.crowdId) === String(crowd.crowdId));
    return matched?.actualName || crowd?.crowdName || fallback;
  }

  function renderDmpTag(kind, title) {
    const byRole = dmpResultsByRole();
    const options = buildDmpTagModel(kind);
    const maxRate = Math.max(1, ...options.flatMap((option) => (
      DMP_CROWDS.map((definition) => {
        const row = option.rows.get(definition.role);
        return row ? dmpRate(row.rate) || 0 : 0;
      })
    )));
    const body = options.length
      ? options.map((option) => '<tr><td>' + escapeHtml(option.optionName) + '</td>' +
        DMP_CROWDS.map((definition) => {
          const row = option.rows.get(definition.role);
          if (!row) return '<td class="dmp-data-cell empty-cell">—</td>';
          const rate = dmpRate(row.rate) || 0;
          const width = Math.max(rate > 0 ? 2 : 0, Math.min(100, rate / maxRate * 100));
          return '<td class="dmp-data-cell" style="--bar:' + width.toFixed(2) + '%;--bar-color:' +
            definition.color + '"><div class="dmp-cell-fill"></div><div class="dmp-cell-content"><strong>' +
            escapeHtml(formatDmpRate(row.rate)) + '</strong><span>人数 ' + escapeHtml(formatDmpCount(row.optionNum)) +
            ' · TGI ' + escapeHtml(row.tgi || '—') + '</span></div></td>';
        }).join('') + '</tr>').join('')
      : '<tr><td colspan="' + (DMP_CROWDS.length + 1) + '" class="dmp-empty-row">该画像标签暂未返回分层数据</td></tr>';
    return '<section class="dmp-tag-section"><div class="dmp-tag-heading"><div><span>PORTRAIT TAG</span><h3>' +
      escapeHtml(title) + '</h3></div><b>' + DMP_CROWDS.length + '个人群对比</b></div><div class="dmp-table-wrap"><table class="dmp-table"><thead><tr><th>选项</th>' +
      DMP_CROWDS.map((definition) => '<th><i class="dmp-crowd-dot" style="background:' + definition.color + '"></i>' +
        escapeHtml(dmpPackageName(byRole.get(definition.role), definition.name)) + '</th>').join('') + '</tr></thead><tbody>' + body + '</tbody></table></div></section>';
  }

  function dmpMissingCrowdMessage(role) {
    const snapshot = reportData.dmp;
    const explicitReason = snapshot && snapshot.missingReasonByRole && snapshot.missingReasonByRole[role];
    if (explicitReason) return String(explicitReason);
    if (Array.isArray(snapshot.requestedRoles)) {
      if (!snapshot.requestedRoles.includes(role)) return '本次未采集此人群';
    } else if (['industryCategory', 'industryCategoryPurchase', 'storePurchase'].includes(role)) {
      return '旧记录未采集此人群，请重新取数';
    }
    return '未找到对应人群包';
  }

  function dmpWarnings() {
    const snapshot = reportData && reportData.dmp || {};
    const byRole = dmpResultsByRole();
    const warnings = Array.isArray(snapshot.warnings) ? snapshot.warnings.slice() : [];
    DMP_CROWDS.forEach((definition) => {
      const result = byRole.get(definition.role);
      if (!result) {
        warnings.push(definition.name + '：' + dmpMissingCrowdMessage(definition.role));
        return;
      }
      if (result.error) warnings.push(definition.name + '：' + result.error);
      (Array.isArray(result.warnings) ? result.warnings : []).forEach((warning) => {
        warnings.push(definition.name + '：' + warning);
      });
    });
    return Array.from(new Set(warnings.filter(Boolean)));
  }

  function renderDmpAssetDiagnosis(byRole) {
    const groups = [
      ['industryCategory', '行业浏览人群资产'], ['industryCategoryPurchase', '行业购买人群资产'],
      ['store', '全店浏览人群资产'], ['storePurchase', '店铺购买人群资产'], ['tt', '店铺内容人群资产'],
      ['xhs', '小红书内容人群资产'], ['xhsVisit', '小红书进店人群'],
    ].map(([role, fallback]) => [role, dmpPackageName(byRole.get(role), fallback)]);
    const windowNote = groups.some(([, name]) => /15\s*[日天]/.test(String(name).normalize('NFKC')))
      ? '<p>本次含 15 日人群包。各项按所列人群包的周期计算，跨周期比值仅供参考。</p>' : '';
    function coverage(role) {
      const raw = byRole.get(role)?.crowd?.coverage;
      const match = String(raw ?? '').trim().replace(/[,，\s]/g, '').match(/^(\d+(?:\.\d+)?)(万|亿)?(?:人|个)?$/);
      if (!match) return null;
      const value = Number(match[1]) * (match[2] === '亿' ? 1e8 : match[2] === '万' ? 1e4 : 1);
      return Number.isFinite(value) ? value : null;
    }
    const ratio = (a, b) => a != null && b > 0 ? a / b : null;
    const percent = value => value == null ? '—' : formatDmpRate(value * 100);
    const scoreText = value => value == null ? '—' : value.toFixed(2);
    const counts = groups.map(([role]) => coverage(role));
    const [industry, industryBuy, store, storeBuy, content] = counts;
    const browsePen = ratio(store, industry);
    const buyPen = ratio(storeBuy, industryBuy);
    const gap = ratio(browsePen, buyPen);
    const styles = `<style>
      .dmp-report-body .dmp-legend-item strong,.dmp-report-body th,.dmp-report-body .dmp-node{white-space:normal;overflow-wrap:anywhere}
      .dmp-diagnosis{--ink:#182230;--accent:#23569a;--line:#d7e1ed;--tint:#eef4fc;display:grid;gap:16px;margin:0 0 18px;color:var(--ink);font:14px/1.5 system-ui,sans-serif}
      .dmp-diagnosis *{box-sizing:border-box}.dmp-sheet{min-width:0;background:#fff;border:1px solid var(--line);border-radius:14px;padding:clamp(12px,2vw,24px)}
      .dmp-sheet h3,.dmp-sheet h4,.dmp-sheet p{margin:0}.dmp-sheet h3{font-size:19px}.dmp-sheet h4{font-size:15px}
      .dmp-asset-layout,.dmp-quality-layout{display:grid;grid-template-columns:minmax(0,2.5fr) minmax(190px,1fr);gap:18px;margin-top:16px}
      .dmp-flow{display:grid;grid-template-columns:minmax(0,1fr) minmax(84px,.65fr) minmax(0,1fr);gap:6px;align-items:center;text-align:center}
      .dmp-node,.dmp-channel,.dmp-formula{border:1px solid var(--line);border-radius:9px;padding:12px;background:#fff}
      .dmp-node{background:var(--tint)}.dmp-node strong,.dmp-channel strong{display:block;font-size:clamp(16px,1.65vw,26px);font-variant-numeric:tabular-nums;color:var(--accent)}
      .dmp-link{font-size:12px;color:#344d6d}.dmp-link b,.dmp-gap b{display:block}.dmp-arrow{display:block;color:var(--accent);font-size:18px;line-height:1}
      .dmp-gap{background:var(--accent);color:white;border-radius:8px;padding:7px 4px;font-size:12px}
      .dmp-channel,.dmp-formula{display:grid;align-content:center;gap:9px;text-align:center}.dmp-content-channel{background:var(--accent);color:white;padding:9px;border-radius:5px}.dmp-content-channel strong{color:white}
      .dmp-channel-line{display:flex;justify-content:space-between;gap:8px;border-top:1px solid var(--line);padding-top:5px}.dmp-channel-line small{color:#526478}
      .dmp-quality-scroll{min-width:0;overflow-x:auto}.dmp-quality-table{width:100%;min-width:660px;border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums}
      .dmp-quality-table :is(th,td){border:1px solid var(--line);padding:7px 6px;text-align:center;white-space:normal}.dmp-quality-table thead th,.dmp-quality-table tfoot{background:var(--tint)}
      .dmp-quality-table :is(th,td):nth-child(3),.dmp-quality-table :is(th,td):nth-child(5){border-left:2px solid #849cbb}
      .dmp-quality-table .dmp-rate{display:block;border-left:2px solid var(--series);text-align:left;padding-left:5px;background:linear-gradient(90deg,color-mix(in srgb,var(--series) 20%,white) var(--share),transparent var(--share))}
      .dmp-quality-table tfoot{font-weight:700;color:var(--accent)}.dmp-formula b{font-size:20px;color:var(--accent)}.dmp-formula span{display:block}
      .dmp-sheet .dmp-takeaway{margin-top:14px;padding:9px 12px;background:var(--tint);border-left:3px solid var(--accent);font-weight:600}
      .dmp-age-card{min-width:0}.dmp-age-card .dmp-tag-section{margin:0;border-radius:14px;overflow:hidden}.dmp-age-card .dmp-tag-heading{background:var(--tint)}
      .dmp-age-card .dmp-table{min-width:740px}.dmp-age-card .dmp-table :is(td,th){padding:4px 6px;line-height:1.2}.dmp-age-card .dmp-table :is(td,th):first-child{width:68px}
      .dmp-age-card .dmp-data-cell{height:34px}.dmp-age-card .dmp-cell-content{align-items:flex-start;flex-direction:column;gap:1px}.dmp-age-card .dmp-cell-content strong{font-size:12px}
      .dmp-age-card .dmp-cell-content span{white-space:normal}.dmp-age-card .dmp-cell-fill{inset:3px auto 3px 3px}
      @media print{.dmp-age-card .dmp-table{min-width:0}.dmp-age-card .dmp-table-wrap{overflow:visible}}
      @media(max-width:850px){.dmp-asset-layout,.dmp-quality-layout{grid-template-columns:minmax(0,1fr)}}
      @media(max-width:500px){.dmp-flow{grid-template-columns:minmax(0,1fr) 75px minmax(0,1fr);font-size:12px;gap:4px}.dmp-node{padding:8px 2px}.dmp-node strong{font-size:15px}}
      @media print{.dmp-sheet{break-inside:avoid}.dmp-quality-table{min-width:0}.dmp-quality-scroll{overflow:visible}.dmp-asset-layout,.dmp-quality-layout{grid-template-columns:minmax(0,2.5fr) minmax(130px,1fr)}}
    </style>`;
    const node = (label, count) => '<div class="dmp-node">' + escapeHtml(label) + '<strong>' +
      (count == null ? '—' : formatDmpCount(count)) + '</strong></div>';
    const link = (label, value, arrow) => '<div class="dmp-link">' + label + '<b>' + percent(value) +
      '</b><span class="dmp-arrow" aria-hidden="true">' + arrow + '</span></div>';
    const contentCount = content == null ? '—' : formatDmpCount(content);
    const contentShare = percent(ratio(content, store));
    const storeConversion = percent(ratio(storeBuy, store));
    const assets = '<section class="dmp-sheet"><h3>行业与店铺人群资产渗透</h3><div class="dmp-asset-layout"><div class="dmp-flow">' +
      node(groups[0][1], industry) + link('浏览人群渗透率', browsePen, '→') + node(groups[2][1], store) +
      link('行业购买转化率', ratio(industryBuy, industry), '↓') + '<div class="dmp-gap">浏览／购买渗透差距<b>' +
      (gap == null ? '—' : scoreText(gap) + ' 倍') + '</b></div>' + link('店铺支付转化率', ratio(storeBuy, store), '↓') +
      node(groups[1][1], industryBuy) + link('购买人群渗透率', buyPen, '→') + node(groups[3][1], storeBuy) +
      '</div><aside class="dmp-channel"><h4>店铺人群资产的渠道构成</h4><div class="dmp-content-channel">' + escapeHtml(groups[4][1]) + '<strong>' +
      contentCount + '</strong>淘天内容口径 · 占全店浏览 ' + contentShare + '</div>' +
      '<div class="dmp-channel-line">货架<small>未单独采集</small></div><div class="dmp-channel-line">直播<small>未单独采集</small></div></aside></div>' +
      '<p class="dmp-takeaway">本期诊断　内容人群 ' + contentCount + '　｜　占全店浏览 ' + contentShare + '　｜　店铺支付转化 ' + storeConversion + '</p>' + windowNote + '</section>';
    const levels = ['L5', 'L4', 'L3', 'L2', 'L1', 'unknown'];
    const profiles = groups.map(([role]) => {
      const rates = new Map();
      const chart = dmpChartFor(byRole.get(role), 'consumer');
      for (const row of chart?.rows || []) {
        const labels = [row?.optionName, row?.optionValue].map(label => String(label ?? '').normalize('NFKC').trim());
        const level = labels.map(label => {
          const match = label.match(/L\s*([1-5])(?!\d)/i);
          if (match) return 'L' + match[1];
          return /unknown|未知|不详|未识别/i.test(label) ? 'unknown' : null;
        }).find(Boolean);
        if (!level) continue;
        const rate = row.rate == null || !String(row.rate).trim() ? null : dmpRate(row.rate);
        rates.set(level, rates.has(level) || rate == null || rate < 0 || rate > 100 ? null : rate);
      }
      const sum = (a, b) => rates.get(a) != null && rates.get(b) != null ? rates.get(a) + rates.get(b) : null;
      return { rates, score: ratio(sum('L4', 'L5'), sum('L1', 'L2')) };
    });
    const industryScore = profiles[1].score;
    const storeScore = profiles[3].score;
    let comparison = '行业购买与店铺购买的质量分数据不足。';
    if (industryScore != null && storeScore != null) {
      const direction = scoreText(storeScore) === scoreText(industryScore) ? '持平' : storeScore > industryScore ? '较高' : '较低';
      comparison = '行业购买 ' + scoreText(industryScore) + '，店铺购买 ' + scoreText(storeScore) +
        '；按显示精度，店铺购买人群质量分' + direction + '。';
    }
    const colors = new Map(DMP_CROWDS.map(({ role, color }) => [role, color]));
    const headers = groups.map(([role, name]) => '<th scope="col" style="border-top:3px solid ' + colors.get(role) + '">' + escapeHtml(name) + '</th>').join('');
    const shareRows = levels.map(level => '<tr><th scope="row">' + level + '</th>' + profiles.map(({ rates }, index) => {
      const rate = rates.get(level);
      return '<td>' + (rate == null ? '—' : '<span class="dmp-rate" style="--series:' + colors.get(groups[index][0]) + ';--share:' + rate + '%">' + formatDmpRate(rate) + '</span>') + '</td>';
    }).join('') + '</tr>').join('');
    const scores = profiles.map(({ score }) => '<td>' + scoreText(score) + '</td>').join('');
    return styles + '<div class="dmp-diagnosis">' + assets +
      '<section class="dmp-sheet"><h3>七类人群资产购买力层级对比（占比）</h3><div class="dmp-quality-layout">' +
      '<div class="dmp-quality-scroll"><table class="dmp-quality-table"><thead><tr><th scope="col">购买力层级</th>' + headers +
      '</tr></thead><tbody>' + shareRows + '</tbody><tfoot><tr><th scope="row">质量分 L45/L12</th>' + scores + '</tr></tfoot></table></div>' +
      '<aside class="dmp-formula"><h4>质量分计算逻辑</h4><b>L45 ÷ L12</b><span>L45 = L4 + L5 人群占比</span>' +
      '<span>L12 = L1 + L2 人群占比</span><span>分值越高，高购买力人群的相对占比越高。</span></aside></div>' +
      '<p class="dmp-takeaway">' + comparison + '</p></section></div>';
  }

  function buildDmpMarkup() {
    if (!sectionHasData('dmp')) return '';
    const byRole = dmpResultsByRole();
    const warnings = dmpWarnings();
    const warningMarkup = warnings.length
      ? '<div class="dmp-warning"><strong>部分画像未完整返回</strong><span>' +
        escapeHtml(warnings.join('；')) + '</span></div>'
      : '';
    return '<div class="dmp-report-body"><section class="dmp-crowd-summary"><div class="dmp-summary-heading"><div><span>DMP CROWD</span>' +
      '<h3>诊断人群</h3></div><b>' + byRole.size + '/' + DMP_CROWDS.length + ' 已读取</b></div><div class="dmp-legend">' +
      DMP_CROWDS.map((definition) => {
        const result = byRole.get(definition.role);
        const crowd = result && result.crowd || {};
        const crowdIdText = String(crowd.crowdId || '');
        const subtitle = !result
          ? dmpMissingCrowdMessage(definition.role)
          : crowdIdText.startsWith('rule:')
            ? '实时规则 · 近 ' + (Number(crowd.days) || 30) + ' 日'
            : 'ID ' + escapeHtml(crowdIdText || '—');
        return '<div class="dmp-legend-item' + (result ? '' : ' missing') + '"><i style="background:' + definition.color + '"></i>' +
          '<div><strong>' + escapeHtml(dmpPackageName(result, definition.name)) + '</strong><span>' +
          subtitle + '</span></div><b>' +
          escapeHtml(result ? formatDmpCount(crowd.coverage) : '—') + '</b></div>';
      }).join('') + '</div></section>' + warningMarkup + renderDmpAssetDiagnosis(byRole) +
      '<div class="dmp-diagnosis"><div class="dmp-age-card">' +
      renderDmpTag('age', '年龄分布 · 七类人群对比') + '</div></div></div>';
  }

  function renderDmp() {
    const target = document.getElementById('dmpReport');
    const error = sectionError('dmp');
    if (!sectionHasData('dmp')) {
      target.innerHTML = '<div class="section-error"><strong>' + (error ? '人群画像诊断未生成' : '等待人群画像诊断') +
        '</strong><p>' + escapeHtml(error || '本章节完成后会自动显示。') + '</p></div>';
      return;
    }
    const count = dmpResultsByRole().size;
    const categoryName = reportData.dmp && reportData.dmp.category && reportData.dmp.category.name;
    const modePrefix = reportData.dmp && reportData.dmp.mode === 'rule-assets' ? '达摩盘实时规则' : '达摩盘';
    document.getElementById('dmpContext').textContent = modePrefix +
      (categoryName ? ' · 行业：' + categoryName : '') +
      ' · 已读取 ' + count + '/' + DMP_CROWDS.length + ' 个人群 · 年龄与消费能力等级';
    target.innerHTML = buildDmpMarkup();
  }

  function formatXhsTime(value) {
    const timestamp = typeof value === 'number' ? value : Date.parse(String(value || ''));
    return Number.isFinite(timestamp) ? new Date(timestamp).toLocaleString('zh-CN') : '—';
  }

  function xhsStatusLabel(value) {
    return {
      running: '采集中',
      complete: '完整',
      partial: '部分完成',
      failed: '失败',
      cancelled: '已取消',
      verified_no_spend: '已验证无消耗',
    }[String(value || '')] || '未采集';
  }

  function redactXhsDiagnosticText(value) {
    let text = String(value == null ? '' : value).trim();
    if (!text) return '';
    text = text
      .replace(
        /(^|[^A-Za-z0-9_.-])(?:raw(?:body|data)?|headers?|request(?:url|uri)|url)\s*[:=]\s*(?:\{[^}]*\}|\[[^\]]*\]|"[^"]*"|'[^']*'|[^,;，；)>\]}]+)/gi,
        (_match, prefix) => prefix + '[敏感详情已隐藏]',
      )
      .replace(
        /(^|[^A-Za-z0-9_.-])(?:authorization\s*[:=]\s*)?bearer\s+[^\s,;，；)>\]}]+/gi,
        (_match, prefix) => prefix + '[凭据已隐藏]',
      )
      .replace(
        /(^|[^A-Za-z0-9_.-])(?:[A-Za-z0-9_.-]*(?:token|cookie|authorization|signature|password|passwd|credential)[A-Za-z0-9_.-]*|[A-Za-z0-9_.-]*secret(?:key|value)?|[A-Za-z0-9_.-]*sessionid|x-?sign|x-?s|sign|csrf[A-Za-z0-9_.-]*|set-?cookie|api[-_]?key)\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^\s,;，；)>\]}]+)/gi,
        (_match, prefix) => prefix + '[凭据已隐藏]',
      )
      .replace(/https?:\/\/[^\s<>"'，；。！？、）】}]+/gi, '[请求地址已隐藏]');
    return text.length > 260 ? text.slice(0, 259) + '…' : text;
  }

  function xhsDiagnosticRecords(state) {
    if (!state) return [];
    const status = String(state.status || '');
    const includeErrors = ['failed', 'partial'].includes(status);
    const includeWarnings = includeErrors || ['complete', 'verified_no_spend'].includes(status);
    if (!includeErrors && !includeWarnings) return [];
    const records = [];
    for (const [kind, fallbackCode, values] of [
      ['error', 'unknown_error', includeErrors ? state.errors : []],
      ['warning', 'warning', includeWarnings ? state.warnings : []],
    ]) {
      (Array.isArray(values) ? values : []).forEach((record) => {
        const item = record && typeof record === 'object' ? record : { message: record };
        const rawCode = String(item.code || fallbackCode).trim();
        const normalizedCode = redactXhsDiagnosticText(rawCode)
          .replace(/[^A-Za-z0-9_.:-]+/g, '_').slice(0, 80);
        const code = /[A-Za-z0-9]/.test(normalizedCode) ? normalizedCode : fallbackCode;
        const message = redactXhsDiagnosticText(item.message) || '未提供技术说明';
        records.push({ kind, code, message });
      });
    }
    return records;
  }

  function buildXhsDiagnosticMarkup(state) {
    const records = xhsDiagnosticRecords(state);
    if (!records.length) return '';
    return '<details class="xhs-source-diagnostics"><summary>技术详情（' + records.length + '）</summary><ul>' +
      records.map((record) => '<li data-xhs-diagnostic-kind="' + record.kind + '"><code>' +
        escapeHtml(record.code) + '</code><span>' + escapeHtml(record.message) + '</span></li>').join('') +
      '</ul></details>';
  }

  function buildXhsSourceCardsMarkup(analysis, platformKeys) {
    const snapshot = analysis && typeof analysis === 'object' ? analysis : {};
    const allowedPlatforms = Array.isArray(platformKeys) && platformKeys.length
      ? new Set(platformKeys.map(String)) : null;
    const platformStates = xhsStatusBelongsToCurrentReport() && xhsStatus && xhsStatus.platforms &&
      typeof xhsStatus.platforms === 'object'
      ? xhsStatus.platforms : {};
    const accountMeta = snapshot.accounts && typeof snapshot.accounts === 'object' ? snapshot.accounts : {};
    const sourceCards = XHS_PLATFORMS.filter((platform) => (
      !allowedPlatforms || allowedPlatforms.has(platform.key)
    )).map((platform) => {
      const state = platformStates[platform.key] && typeof platformStates[platform.key] === 'object'
        ? platformStates[platform.key] : {};
      const meta = accountMeta[platform.key] && typeof accountMeta[platform.key] === 'object'
        ? accountMeta[platform.key] : {};
      const collectedAt = state.collectedAt || state.finishedAt || state.updatedAt || meta.collectedAt;
      const accountKeys = Array.isArray(meta.accountKeys) ? meta.accountKeys : [];
      const accountLabel = String(state.accountLabel || '').trim() ||
        (accountKeys.length ? accountKeys.join('、') : '账号待识别');
      return '<article class="xhs-source-card" data-xhs-platform="' + platform.key + '"><span>' +
        escapeHtml(platform.key.toUpperCase()) + '</span><h3>' + escapeHtml(platform.name) + '</h3><strong>' +
        escapeHtml(xhsStatusLabel(state.status)) + '</strong><p>来源时间 / 采集时间：' +
        escapeHtml(formatXhsTime(collectedAt)) + '</p><small>' +
        escapeHtml(accountLabel) + '</small>' +
        buildXhsDiagnosticMarkup(state) + '</article>';
    }).join('');
    return '<section class="xhs-source-grid">' + sourceCards + '</section>';
  }

  function xhsObject(value) {
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  }

  function xhsArray(value) {
    return Array.isArray(value) ? value : [];
  }

  function xhsFirstValue() {
    for (const value of arguments) {
      if (value !== null && value !== undefined) return value;
    }
    return null;
  }

  function xhsHasOwn(value, key) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value) &&
      Object.prototype.hasOwnProperty.call(value, key);
  }

  function xhsOwnOrFallback(value, key) {
    if (xhsHasOwn(value, key)) return value[key];
    return xhsFirstValue(...Array.prototype.slice.call(arguments, 2));
  }

  function xhsFormatRoi(value, status) {
    if (value === null && status === 'not_applicable') return '不适用';
    return formatDecimal(value, 2);
  }

  function normalizedXhsPgyDateRange(value) {
    const source = xhsObject(value);
    return {
      from: String(source.from || '').slice(0, 10),
      to: String(source.to || '').slice(0, 10),
    };
  }

  function currentShanghaiDate() {
    return new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
  }

  function currentXhsStore(analysis) {
    const storeId = String(analysis && analysis.storeId ||
      archiveRun && archiveRun.account && archiveRun.account.storeId || '');
    return xhsArray(projectDirectory && projectDirectory.stores).find((store) => (
      String(store && store.id || '') === storeId
    )) || null;
  }

  function currentXhsStoreClassification(analysis) {
    const pgy = xhsObject(analysis && analysis.pgy);
    if (pgy.classificationConfig) return xhsObject(pgy.classificationConfig);
    if (xhsObject(pgy.searchClassification).configuration) {
      return xhsObject(pgy.searchClassification.configuration);
    }
    const store = currentXhsStore(analysis);
    return xhsObject(store && store.classification);
  }

  function filterXhsSourceAccounts(rows, platform) {
    const id = xhsSourceAccountFilters[platform];
    return xhsArray(rows).filter(row => !id || xhsArray(row.sourceAccountIds).includes(id));
  }

  function buildXhsSourceAccountFilter(analysis, platform) {
    const accounts = xhsArray(analysis.sourceAccounts);
    if (!accounts.length) return '';
    return '<label class="xhs-control-grid">小红书登录账号<select data-xhs-source-account="' + platform + '">' +
      '<option value="">品牌汇总（去重）</option>' + accounts.map(account => '<option value="' + escapeHtml(account.id) + '"' +
        (xhsSourceAccountFilters[platform] === account.id ? ' selected' : '') + '>' + escapeHtml(account.label || account.id) +
        (['complete', 'verified_no_spend'].includes(xhsObject(xhsObject(account.platforms)[platform]).status) ? '' : '（部分/未完成）') + '</option>').join('') +
      '</select></label>';
  }

  function canEditXhsClassification() {
    if (BUILDER_MODE) return false;
    const sync = window.TaobaoCloudSync;
    if (!sync || typeof sync.getState !== 'function') return location.protocol === 'http:' &&
      ['localhost', '127.0.0.1'].includes(location.hostname);
    const state = sync.getState();
    return Boolean(state && state.permissions && state.permissions.canWriteDirectory === true &&
      state.permissions.canWriteRuns === true);
  }

  function buildXhsClassificationSettingsMarkup(analysis) {
    const config = currentXhsStoreClassification(analysis);
    const disabled = !canEditXhsClassification() || xhsClassificationRunning || xhsClassificationSettingsSaving
      ? ' disabled' : '';
    const profiles = [['auto', '自动 / 通用'], ['sheba-cat-food-v1', '宠物食品'],
      ['home-furnishing-v1', '家居'], ['health-supplements-v1', '健康营养'],
      ['cross-industry-generic-v1', '跨行业通用']];
    const field = (key, label, value, multiline) => '<label style="display:grid;gap:6px"><span>' + label + '</span>' +
      (multiline ? '<textarea rows="3" data-xhs-classification-field="' + key + '"' + disabled + '>' +
        escapeHtml(value) + '</textarea>' : '<input data-xhs-classification-field="' + key + '" value="' +
        escapeHtml(value) + '"' + disabled + '>') + '</label>';
    return '<details data-xhs-classification-settings class="xhs-report-toolbar"><summary>搜索词分类设置</summary>' +
      '<p>设置仅更新当前报告及本店默认；保存设置不会替换已有分类。</p>' +
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px">' +
      '<label>行业模板 <select data-xhs-classification-field="profileId"' + disabled + '>' + profiles.map(([id, label]) =>
        '<option value="' + id + '"' + (id === (config.profileId || 'auto') ? ' selected' : '') + '>' + label + '</option>').join('') + '</select></label>' +
      field('customIndustry', '自定义行业', config.customIndustry || '', false) +
      field('ownBrandTerms', '自有品牌词（每行一个）', xhsArray(config.ownBrandTerms).join('\n'), true) +
      field('ownProductTerms', '自有产品词（每行一个）', xhsArray(config.ownProductTerms).join('\n'), true) +
      field('competitorTerms', '竞品词（每行一个）', xhsArray(config.competitorTerms).join('\n'), true) + '</div>' +
      '<label><input type="checkbox" data-xhs-classification-field="semanticEnabled"' +
      (xhsObject(config.semantic).enabled === true ? ' checked' : '') + disabled + '>启用 AI 补充分类（千问）</label>' +
      '<p><button type="button" data-xhs-classification-save' + disabled + '>保存设置</button> ' +
      '<button type="button" data-xhs-classification-save-run' + disabled + '>保存并重新分类</button></p>' +
      '<details><summary>千问密钥</summary><p>密钥仅通过受保护接口保存，不进入报告。</p>' +
      '<input type="password" autocomplete="new-password" data-xhs-qwen-key aria-label="千问 API 密钥"' + disabled + '>' +
      '<button type="button" data-xhs-qwen-save' + disabled + '>保存密钥</button> ' +
      '<button type="button" data-xhs-qwen-delete' + disabled + '>清除密钥</button></details>' +
      '<p role="status" data-xhs-settings-message></p></details>';
  }

  async function persistXhsClassificationConfiguration(configuration, analysis) {
    if (!canEditXhsClassification()) throw new Error('当前用户没有修改报告的权限。');
    const store = currentXhsStore(analysis);
    if (!store) throw new Error('未找到此报告所属店铺，请先同步店铺目录。');
    const runId = analysis.runId;
    const storeId = analysis.storeId;
    await requestBridge('patchXhsSearchClassification', {
      runId: ARCHIVE_RUN_ID, analysisRunId: String(analysis.runId || ''), storeId: String(analysis.storeId || ''),
      configuration, expectedConfigRevision: Number(currentXhsStoreClassification(analysis).revision) || 0,
    }, 45000);
    if (runId !== xhsAnalysis.runId || storeId !== xhsAnalysis.storeId) {
      throw new Error('报告已更新，请重新打开分类设置。');
    }
    xhsAnalysis.pgy.classificationConfig = configuration;
    store.classification = configuration;
    xhsClassificationPendingPatch = null;
  }

  async function saveXhsClassificationSettings(panel, reclassify) {
    if (xhsClassificationRunning || xhsClassificationSettingsSaving) return;
    const analysis = xhsObject(xhsAnalysis);
    const old = currentXhsStoreClassification(analysis);
    const value = key => panel.querySelector('[data-xhs-classification-field="' + key + '"]').value.trim();
    const terms = key => [...new Set(value(key).split(/[\n,，;；]/u).map(s => s.trim()).filter(Boolean))];
    const configuration = {
      schema: 1, profileId: value('profileId'), customIndustry: value('customIndustry'),
      ownBrandTerms: terms('ownBrandTerms'), ownProductTerms: terms('ownProductTerms'), competitorTerms: terms('competitorTerms'),
      semantic: { enabled: panel.querySelector('[data-xhs-classification-field="semanticEnabled"]').checked },
      manualOverrides: xhsArray(old.manualOverrides), revision: (Number(old.revision) || 0) + 1, updatedAt: Date.now(),
    };
    if (configuration.customIndustry.length > 120 || ['ownBrandTerms', 'ownProductTerms', 'competitorTerms'].some(key =>
      configuration[key].length > 200 || configuration[key].some(term => term.length > 64))) {
      throw new Error('自定义行业最多 120 字；每类最多 200 词，每词最多 64 字。');
    }
    xhsClassificationSettingsSaving = true;
    try { await persistXhsClassificationConfiguration(configuration, analysis); }
    finally { xhsClassificationSettingsSaving = false; }
    renderXhs();
    if (reclassify) await runXhsSearchClassification(true);
  }

  function xhsPgyClassificationOptions(analysis, archivedPgy) {
    const archive = xhsObject(archivedPgy && archivedPgy.searchClassification);
    // Rendering uses the configuration that produced the result, not newly saved defaults.
    const storeClassification = archive.configuration ? xhsObject(archive.configuration) :
      xhsArray(archive.entries).length ? {} : currentXhsStoreClassification(analysis);
    const configuredProfile = String(storeClassification.profileId || '');
    const archivedProfile = String(archivedPgy && archivedPgy.searchKeywordProfile &&
      archivedPgy.searchKeywordProfile.id || '');
    const supportedProfiles = [
      'sheba-cat-food-v1', 'home-furnishing-v1', 'health-supplements-v1',
      'cross-industry-generic-v1',
    ];
    const frozenAssistantReview = xhsObject(xhsObject(archivedPgy).searchClassification).engine;
    const profileId = xhsObject(frozenAssistantReview).provider === 'assistant' && supportedProfiles.includes(archivedProfile)
      ? archivedProfile : supportedProfiles.includes(configuredProfile)
      ? configuredProfile
      : archivedProfile;
    const hasStoreConfiguration = Boolean(
      currentXhsStore(analysis) && currentXhsStore(analysis).classification
    );
    return {
      profileId,
      ownBrandTerms: xhsArray(storeClassification.ownBrandTerms),
      ownProductTerms: xhsArray(storeClassification.ownProductTerms),
      competitorTerms: xhsArray(storeClassification.competitorTerms),
      factsConfigured: hasStoreConfiguration,
      classificationArchive: xhsObject(archivedPgy && archivedPgy.searchClassification),
      scopeKey: analysis && analysis.storeId ? 'store:' + String(analysis.storeId) : '*',
    };
  }

  function xhsPgySnapshotIdentity(analysis, pgy) {
    const facts = Array.isArray(pgy.facts) ? pgy.facts : null;
    const defaultRange = normalizedXhsPgyDateRange(
      xhsHasOwn(pgy, 'defaultDateRange') ? pgy.defaultDateRange : analysis.dateRange
    );
    const firstFact = facts && facts.length ? xhsObject(facts[0]) : {};
    const lastFact = facts && facts.length ? xhsObject(facts[facts.length - 1]) : {};
    return [
      analysis.runId,
      analysis.generatedAt,
      pgy.collectedAt,
      pgy.latestPublishDate,
      defaultRange.from,
      defaultRange.to,
      facts ? facts.length : 'legacy',
      firstFact.noteId,
      lastFact.noteId,
    ].map((value) => String(value == null ? '' : value)).join('|');
  }

  function currentXhsPgyDateRange(analysis, pgy) {
    const identity = xhsPgySnapshotIdentity(analysis, pgy);
    if (identity !== xhsPgySnapshotKey) {
      xhsPgySnapshotKey = identity;
      xhsSourceAccountFilters = { pgy: '', juguang: '' };
      xhsPgyDateRange = normalizedXhsPgyDateRange(
        xhsHasOwn(pgy, 'defaultDateRange') ? pgy.defaultDateRange : analysis.dateRange
      );
      xhsPgySpuName = '';
      xhsPgyProjectName = '';
      xhsPgySearchFilters = {
        commercialCategory: '', relevance: '', intent: '',
        classificationSource: '', reviewRequired: null,
      };
      xhsPgyNoteExpanded = false;
    }
    return { ...xhsPgyDateRange };
  }

  function xhsPgyReportView(analysis, archivedPgy) {
    const factsAvailable = Array.isArray(archivedPgy.facts);
    const modelAvailable = Boolean(
      window.XhsReportModel && typeof window.XhsReportModel.aggregatePgyFacts === 'function'
    );
    const dateRange = currentXhsPgyDateRange(analysis, archivedPgy);
    const classificationOptions = xhsPgyClassificationOptions(analysis, archivedPgy);
    let summary = archivedPgy;
    let aggregationError = '';
    if (factsAvailable && modelAvailable) {
      try {
        const input = {
          facts: filterXhsSourceAccounts(archivedPgy.facts, 'pgy'),
          dateRange,
          spuName: xhsPgySpuName,
          asOf: currentShanghaiDate(),
          searchClassification: classificationOptions,
        };
        summary = window.XhsReportModel.aggregatePgyFacts(input);
        if (['partial', 'unavailable'].includes(String(archivedPgy.coverage || ''))) {
          summary = {
            ...summary,
            costs: { cooperation: null, platformFee: null, total: null },
            followerTiers: xhsArray(summary && summary.followerTiers).map((tier) => ({
              ...xhsObject(tier),
              averageCooperationCost: null,
            })),
          };
        }
      } catch (error) {
        aggregationError = String(error && error.message || error || '蒲公英日期聚合失败');
      }
    }
    return {
      aggregationError,
      dateRange,
      spuName: xhsPgySpuName,
      factsAvailable,
      modelAvailable,
      classificationOptions,
      coverage: String(archivedPgy.coverage || ''),
      summary: xhsObject(summary),
    };
  }

  function xhsClassificationIdentity(analysis, pgy) {
    const configuration = currentXhsStoreClassification(analysis);
    return [
      analysis && analysis.runId,
      analysis && analysis.storeId,
      pgy && pgy.collectedAt,
      configuration && configuration.revision,
      configuration && configuration.updatedAt,
    ].map((value) => String(value == null ? '' : value)).join('|');
  }

  function normalizedXhsClassificationKeyword(value) {
    return String(value == null ? '' : value).normalize('NFKC').trim()
      .replace(/\s+/gu, ' ').toLocaleLowerCase('zh-CN').slice(0, 160);
  }

  function xhsCommercialCorrectionId(rowValue) {
    const row = xhsObject(rowValue);
    const classification = xhsObject(row.classificationV2);
    const entity = String(xhsObject(classification.entity).relation || '');
    if (['own_brand', 'competitor', 'own_product'].includes(entity)) return entity;
    const topicId = String(xhsObject(xhsArray(classification.topicTags)[0]).id || '');
    if (Object.prototype.hasOwnProperty.call(XHS_COMMERCIAL_CORRECTION, topicId)) return topicId;
    const commercial = String(row.commercialCategory || '');
    return {
      '自有品牌词': 'own_brand',
      '竞品词': 'competitor',
      '自有产品词': 'own_product',
      '品类需求词': 'need_pain_point',
      '核心品类词': 'core_category',
      '邻近品类/场景': 'adjacent_category',
      '无关词': 'unrelated',
      '待确认': 'unknown',
    }[commercial] || (commercial.startsWith('泛') ? 'industry_interest' : 'unknown');
  }

  function currentXhsSearchKeywordRow(keyword) {
    const analysis = xhsObject(xhsAnalysis);
    const pgy = xhsObject(analysis.pgy);
    try {
      const view = xhsPgyReportView(analysis, pgy);
      return xhsArray(xhsPgySearchKeywordSummary(view).searchKeywords).find((row) => (
        String(row && row.keyword || '') === String(keyword || '')
      )) || null;
    } catch (error) {
      return null;
    }
  }

  function openXhsKeywordCorrection(keyword) {
    const dialog = document.getElementById('xhsClassificationCorrectionDialog');
    const form = dialog && dialog.querySelector('[data-xhs-classification-correction-form]');
    if (!dialog || !form) return;
    const row = currentXhsSearchKeywordRow(keyword);
    xhsClassificationCorrectionKeyword = String(keyword || '').slice(0, 160);
    const keywordNode = dialog.querySelector('[data-xhs-classification-correction-keyword]');
    const errorNode = dialog.querySelector('[data-xhs-classification-correction-error]');
    if (keywordNode) keywordNode.textContent = xhsClassificationCorrectionKeyword || '未命名关键词';
    if (errorNode) errorNode.textContent = '';
    const commercialControl = form.elements.namedItem('commercialCategory');
    const relevanceControl = form.elements.namedItem('relevance');
    const intentControl = form.elements.namedItem('intent');
    const reasonControl = form.elements.namedItem('reason');
    if (commercialControl) commercialControl.value = xhsCommercialCorrectionId(row);
    const classification = xhsObject(row && row.classificationV2);
    const relevanceId = String(xhsObject(classification.relevance).id || '') ||
      XHS_RELEVANCE_CORRECTION[String(row && row.relevance || '')] || 'review';
    const primaryIntent = xhsArray(classification.intents).find((intent) => (
      intent && intent.isPrimary === true
    )) || xhsArray(classification.intents)[0];
    const intentId = String(primaryIntent && primaryIntent.id || '') ||
      XHS_INTENT_CORRECTION[String(row && row.intent || '')] || 'unclear';
    if (relevanceControl) relevanceControl.value = relevanceId;
    if (intentControl) intentControl.value = intentId;
    if (reasonControl) reasonControl.value = '';
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }

  function closeXhsKeywordCorrection() {
    const dialog = document.getElementById('xhsClassificationCorrectionDialog');
    if (!dialog) return;
    xhsClassificationCorrectionKeyword = '';
    if (typeof dialog.close === 'function') dialog.close();
    else dialog.removeAttribute('open');
  }

  async function saveXhsKeywordCorrection(form) {
    if (!canEditXhsClassification()) throw new Error('当前用户没有修改报告的权限。');
    const analysis = xhsObject(xhsAnalysis);
    const store = currentXhsStore(analysis);
    if (!store) throw new Error('未找到当前店铺，无法保存人工分类。');
    const keyword = String(xhsClassificationCorrectionKeyword || '').slice(0, 160);
    const normalizedKeyword = normalizedXhsClassificationKeyword(keyword);
    if (!normalizedKeyword) throw new Error('关键词为空，无法保存。');
    const commercialId = String(form.elements.namedItem('commercialCategory').value || '');
    const commercial = XHS_COMMERCIAL_CORRECTION[commercialId];
    const relevance = String(form.elements.namedItem('relevance').value || '');
    const intentId = String(form.elements.namedItem('intent').value || '');
    if (!commercial || !['strong', 'medium', 'weak', 'none', 'review'].includes(relevance) ||
        !['purchase_decision', 'comparison', 'problem_solving', 'usage',
          'brand_product_lookup', 'category_exploration', 'interest_browsing', 'unclear'].includes(intentId)) {
      throw new Error('请为三个维度各选择一个有效标签。');
    }
    const topicTagId = commercial.topicTagId;
    const scopeKey = analysis.storeId ? 'store:' + String(analysis.storeId) : '*';
    const reasonControl = form.elements.namedItem('reason');
    const reason = String(reasonControl && reasonControl.value || '').trim().slice(0, 160);
    const now = Date.now();
    const oldClassification = currentXhsStoreClassification(analysis);
    const oldOverrides = xhsArray(oldClassification.manualOverrides);
    const manualOverride = {
      id: 'manual:' + xhsDetailHash(scopeKey + '|' + normalizedKeyword),
      scopeKey,
      keyword,
      normalizedKeyword,
      active: true,
      reason: reason || '报告页人工纠正',
      patch: {
        entityRelation: commercial.entityRelation,
        topicTagIds: topicTagId ? [topicTagId] : [],
        intentIds: [intentId],
        primaryIntentId: intentId,
        relevance,
      },
      updatedAt: now,
    };
    const manualOverrides = oldOverrides.filter((item) => !(
      normalizedXhsClassificationKeyword(item && (item.normalizedKeyword || item.keyword)) ===
        normalizedKeyword && String(item && item.scopeKey || '*') === scopeKey
    )).slice(-499).concat(manualOverride);
    const classification = {
      schema: 1,
      profileId: String(oldClassification.profileId || 'auto').slice(0, 96),
      customIndustry: String(oldClassification.customIndustry || '').slice(0, 120),
      ownBrandTerms: xhsArray(oldClassification.ownBrandTerms).slice(0, 200),
      ownProductTerms: xhsArray(oldClassification.ownProductTerms).slice(0, 200),
      competitorTerms: xhsArray(oldClassification.competitorTerms).slice(0, 200),
      semantic: { enabled: xhsObject(oldClassification.semantic).enabled === true },
      manualOverrides,
      revision: Math.min(2147483647, Math.max(0, Number(oldClassification.revision) || 0) + 1),
      updatedAt: now,
    };
    const stores = xhsArray(projectDirectory && projectDirectory.stores).map((candidate) => (
      String(candidate && candidate.id || '') === String(store.id || '')
        ? { ...candidate, classification, updatedAt: new Date(now).toISOString() }
        : candidate
    ));
    const nextDirectory = {
      ...xhsObject(projectDirectory),
      schema: 1,
      stores,
      updatedAt: now,
    };
    await persistXhsClassificationConfiguration(classification, analysis);
    projectDirectory = nextDirectory;
    xhsClassificationAttemptKey = '';
    closeXhsKeywordCorrection();
    renderXhs();
    await runXhsSearchClassification(true);
  }

  async function runXhsSearchClassification(force, retryUnfinished) {
    if (!canEditXhsClassification()) return;
    if (xhsClassificationRunning) {
      xhsClassificationRerunRequested = true;
      xhsClassificationRerunForce = xhsClassificationRerunForce || Boolean(force);
      return;
    }
    const analysis = xhsObject(xhsAnalysis);
    const pgy = xhsObject(analysis.pgy);
    const facts = xhsArray(pgy.facts);
    const model = window.XhsReportModel;
    const client = window.XhsSearchClassificationClient;
    if (!facts.length || !model || !client ||
        typeof model.aggregatePgySearchKeywords !== 'function' ||
        typeof client.classifyRows !== 'function') return;
    const classificationOptions = xhsPgyClassificationOptions(analysis, pgy);
    const existingArchive = xhsObject(pgy.searchClassification);
    const identity = xhsClassificationIdentity(analysis, pgy);
    const stillCurrent = () => identity === xhsClassificationIdentity(xhsAnalysis, xhsObject(xhsAnalysis).pgy);
    const configuration = structuredClone(currentXhsStoreClassification(analysis));
    const controller = new AbortController();
    xhsClassificationController = { controller, identity };
    xhsClassificationRunning = true;
    xhsClassificationErrorCode = '';
    xhsClassificationArchiveSaveFailed = false;
    renderXhs();
    try {
      const rules = model.aggregatePgySearchKeywords(facts, {
        ...classificationOptions,
        profileId: configuration.profileId === 'auto' ? '' : configuration.profileId,
        ownBrandTerms: configuration.ownBrandTerms,
        ownProductTerms: configuration.ownProductTerms,
        competitorTerms: configuration.competitorTerms,
        factsConfigured: Boolean(configuration.profileId),
        classificationArchive: {},
      });
      const storeClassification = currentXhsStoreClassification(analysis);
      const result = await client.classifyRows({
        rows: xhsArray(rules.keywords),
        storeClassification,
        profileId: String(rules.profile && rules.profile.id ||
          classificationOptions.profileId || 'cross-industry-generic-v1'),
        scopeKey: classificationOptions.scopeKey,
        archive: existingArchive,
        force: Boolean(force), retryUnfinished: Boolean(retryUnfinished),
        preferFrozenArchive: Boolean(ARCHIVE_RUN_ID && !force),
        fetchImpl: window.fetch.bind(window),
        signal: controller.signal,
        onProgress: async checkpoint => {
          if (!stillCurrent()) { controller.abort(); return; }
          checkpoint.archive.configuration = configuration;
          const patch = { runId: ARCHIVE_RUN_ID, analysisRunId: String(analysis.runId || ''),
            storeId: String(analysis.storeId || ''), archive: checkpoint.archive,
            expectedConfigRevision: Number(configuration.revision) || 0 };
          xhsClassificationPendingPatch = { identity, patch };
          try {
            await requestBridge('patchXhsSearchClassification', patch, 45000);
            if (stillCurrent()) xhsAnalysis.pgy.searchClassification = checkpoint.archive;
          } catch {
            xhsClassificationArchiveSaveFailed = true;
            if (stillCurrent()) xhsAnalysis.pgy.searchClassification = checkpoint.archive;
            throw new Error('CLASSIFICATION_ARCHIVE_SAVE_FAILED');
          }
        },
      });
      if (!stillCurrent()) return;
      result.archive.configuration = configuration;
      // A wholly failed AI request must not replace a previously reviewed result.
      if (result.modelErrorCode && !Number(xhsObject(result.archive.semanticRun).classifiedCount) &&
          xhsArray(existingArchive.entries).length && !retryUnfinished) {
        xhsClassificationErrorCode = String(result.modelErrorCode);
        return;
      }
      pgy.searchClassification = result.archive;
      analysis.pgy = pgy;
      xhsAnalysis = analysis;
      xhsClassificationErrorCode = String(result.modelErrorCode || '');
      const archivePatch = {
        runId: ARCHIVE_RUN_ID,
        analysisRunId: String(analysis.runId || ''),
        storeId: String(analysis.storeId || ''),
        archive: result.archive,
        expectedConfigRevision: Number(configuration.revision) || 0,
      };
      xhsClassificationPendingPatch = { identity, patch: archivePatch };
      let archiveSaved = false;
      for (let attempt = 0; attempt < 3 && !archiveSaved; attempt += 1) {
        if (!stillCurrent()) return;
        try {
          await requestBridge('patchXhsSearchClassification', archivePatch, 45000);
          archiveSaved = true;
        } catch (error) {
          if (attempt < 2) {
            await new Promise((resolve) => window.setTimeout(resolve, 300 * (attempt + 1)));
          }
        }
      }
      xhsClassificationArchiveSaveFailed = !archiveSaved;
      if (archiveSaved) xhsClassificationPendingPatch = null;
    } catch (error) {
      xhsClassificationErrorCode = 'CLASSIFICATION_FAILED';
    } finally {
      if (xhsClassificationController && xhsClassificationController.controller === controller) xhsClassificationController = null;
      const rerunRequested = xhsClassificationRerunRequested;
      const rerunForce = xhsClassificationRerunForce;
      xhsClassificationRerunRequested = false;
      xhsClassificationRerunForce = false;
      xhsClassificationRunning = false;
      renderXhs();
      if (rerunRequested) {
        window.setTimeout(() => {
          runXhsSearchClassification(rerunForce);
        }, 0);
      }
    }
  }

  function scheduleXhsSearchClassification() {
    if (BUILDER_MODE || !canEditXhsClassification()) return;
    const analysis = xhsObject(xhsAnalysis);
    const pgy = xhsObject(analysis.pgy);
    if (!xhsArray(pgy.facts).length) return;
    const existingSearchClassification = xhsObject(pgy.searchClassification);
    const archivedClassificationReady = Array.isArray(existingSearchClassification.entries);
    // Historical reports and reviewed archives are immutable until explicit reclassification.
    if (archivedClassificationReady || ARCHIVE_RUN_ID) return;
    const identity = xhsClassificationIdentity(analysis, pgy);
    if (!identity || identity === xhsClassificationAttemptKey) return;
    xhsClassificationAttemptKey = identity;
    window.setTimeout(() => { runXhsSearchClassification(false); }, 0);
  }

  function xhsNoteSnapshotIdentity(analysis) {
    const notes = xhsArray(analysis && analysis.notes);
    const first = xhsObject(notes[0]);
    const last = xhsObject(notes[notes.length - 1]);
    return [
      analysis && analysis.runId,
      analysis && analysis.generatedAt,
      notes.length,
      first.noteId,
      last.noteId,
    ].map((value) => String(value == null ? '' : value)).join('|');
  }

  function resetXhsNoteStateForSnapshot(analysis) {
    const identity = xhsNoteSnapshotIdentity(analysis);
    if (identity === xhsNoteSnapshotKey) return;
    xhsNoteSnapshotKey = identity;
    xhsNoteFilters = { projectId: '', taskId: '', spuName: '', from: '', to: '' };
    xhsNoteExpanded = false;
  }

  function xhsStarSnapshotIdentity(analysis) {
    const star = xhsObject(analysis && analysis.star);
    const projects = xhsArray(star.projects);
    const orders = xhsArray(star.orders);
    return [
      analysis && analysis.runId,
      analysis && analysis.generatedAt,
      projects.length,
      orders.length,
      projects[0] && projects[0].id,
      orders[0] && orders[0].id,
    ].map((value) => String(value == null ? '' : value)).join('|');
  }

  function resetXhsStarStateForSnapshot(analysis) {
    const identity = xhsStarSnapshotIdentity(analysis);
    if (identity === xhsStarSnapshotKey) return;
    xhsStarSnapshotKey = identity;
    xhsStarFilters = { projectId: '', taskId: '' };
    xhsStarExpanded = { project: false, task: false };
  }

  function buildXhsPgyDateControls(view, staticExport, interactiveExport) {
    const disabled = Boolean(
      staticExport || !view.factsAvailable || !view.modelAvailable
    );
    const disabledAttribute = disabled ? ' disabled aria-disabled="true"' : '';
    const notices = [];
    if (!view.factsAvailable) {
      notices.push('<p class="xhs-inline-warning" role="note">旧归档缺少蒲公英笔记事实，发布日期筛选已禁用；报告页不会重新请求平台。</p>');
    } else if (!view.modelAvailable) {
      notices.push('<p class="xhs-inline-warning" role="alert">蒲公英日期聚合模型未加载，请刷新报告页或联系管理员检查网页资源部署。</p>');
    } else if (view.aggregationError) {
      notices.push('<p class="xhs-inline-warning" role="alert">蒲公英日期筛选无法计算：' +
        escapeHtml(view.aggregationError) + '</p>');
    }
    if (staticExport && view.factsAvailable) {
      notices.push('<p class="xhs-inline-warning" role="note">导出静态视图（筛选请在在线报告操作）</p>');
    }
    const spuOptions = xhsArray(view.summary && view.summary.spuOptions);
    const selectedSpuName = String(view.spuName || '');
    const spuMarkup = ['<option value="">全部 SPU</option>'].concat(spuOptions.map((spu) => {
      const name = String(spu || '');
      return '<option value="' + escapeHtml(name) + '"' +
        (name === selectedSpuName ? ' selected' : '') + '>' + escapeHtml(name) + '</option>';
    })).join('');
    const asOf = String(view.summary && view.summary.asOf || '').slice(0, 10);
    const collectionNote = asOf
      ? '<p class="xhs-control-note" role="note">超期判定日期：今日 ' + escapeHtml(asOf) +
        '；任务结束日期早于今日即计为超期。</p>'
      : '';
    const status = interactiveExport
      ? '<p class="xhs-filter-status" role="status" aria-live="polite" data-xhs-export-filter-status="pgy"></p>'
      : '';
    return notices.join('') + collectionNote + '<div class="xhs-control-grid xhs-pgy-controls">' +
      '<label><span>SPU 筛选</span><select data-xhs-pgy-spu aria-label="SPU 筛选"' + disabledAttribute + '>' +
      spuMarkup + '</select></label>' +
      '<label><span>发布日期从</span><input type="date" data-xhs-pgy-date="from" aria-label="发布日期从" value="' +
      escapeHtml(view.dateRange.from) + '"' + disabledAttribute + '></label>' +
      '<label><span>发布日期至</span><input type="date" data-xhs-pgy-date="to" aria-label="发布日期至" value="' +
      escapeHtml(view.dateRange.to) + '"' + disabledAttribute + '></label></div>' + status;
  }

  function xhsKpiMarkup(items, extraClass) {
    return '<div class="xhs-metric-grid ' + escapeHtml(extraClass || '') + '">' + items.map((item) => (
      '<div class="xhs-metric-card"><span>' + escapeHtml(item[0]) + '</span><strong>' +
      (item[3] ? '<span data-xhs-export-metric="' + escapeHtml(item[3]) + '">' : '') +
      escapeHtml(item[1]) + (item[3] ? '</span>' : '') + '</strong>' +
      (item[2] ? '<small>' + escapeHtml(item[2]) + '</small>' : '') + '</div>'
    )).join('') + '</div>';
  }

  function xhsPanelHeading(eyebrow, title, copy, meta) {
    return '<header class="xhs-panel-heading"><div><span>' + escapeHtml(eyebrow) + '</span><h3>' +
      escapeHtml(title) + '</h3>' + (copy ? '<p>' + escapeHtml(copy) + '</p>' : '') + '</div>' +
      (meta ? '<b>' + escapeHtml(meta) + '</b>' : '') + '</header>';
  }

  function buildXhsMonthlyChart(rows) {
    const monthly = xhsArray(rows);
    const maximum = Math.max(1, ...monthly.map((row) => Number(row && row.noteCount) || 0));
    const bars = monthly.length ? monthly.map((row) => {
      const count = Math.max(0, Number(row && row.noteCount) || 0);
      return '<div class="xhs-bar-row" role="listitem"><span class="xhs-bar-label">' +
        escapeHtml(row && row.month || '未知月份') + '</span><div class="xhs-bar-track" aria-hidden="true"><i class="xhs-bar-fill" style="--xhs-bar:' +
        Math.max(count ? 3 : 0, count / maximum * 100).toFixed(2) + '%"></i></div><strong class="xhs-chart-value">' +
        formatInteger(count) + ' 篇</strong></div>';
    }).join('') : '<p class="xhs-empty-state">当前日期范围暂无发布笔记。</p>';
    return '<figure class="xhs-bar-chart xhs-monthly-chart" data-xhs-export-pgy-chart="monthly" role="list" aria-label="按月发布笔记数"><figcaption>按月发布笔记</figcaption>' +
      bars + '</figure>';
  }

  function buildXhsFollowerChart(rows) {
    const tiers = xhsArray(rows);
    const maximum = Math.max(1, ...tiers.map((row) => Number(row && row.noteCount) || 0));
    const bars = tiers.length ? tiers.map((row) => {
      const count = Math.max(0, Number(row && row.noteCount) || 0);
      const average = formatMoney(row && row.averageCooperationCost);
      return '<div class="xhs-bar-row" role="listitem"><span class="xhs-bar-label">' +
        escapeHtml(row && row.label || '未知量级') + '</span><div class="xhs-bar-track" aria-hidden="true"><i class="xhs-bar-fill" style="--xhs-bar:' +
        Math.max(count ? 3 : 0, count / maximum * 100).toFixed(2) + '%"></i></div><strong class="xhs-chart-value">' +
        formatInteger(count) + ' 篇 <small>平均合作费用 ' + escapeHtml(average) + '</small></strong></div>';
    }).join('') : '<p class="xhs-empty-state">暂无可用的达人粉丝量级数据。</p>';
    return '<figure class="xhs-bar-chart xhs-follower-chart" data-xhs-export-pgy-chart="followers" role="list" aria-label="达人粉丝量级分布，包含笔记数和平均合作费用"><figcaption>达人粉丝量级</figcaption>' +
      bars + '<span class="xhs-sr-only">平均合作费用仅包含合作金额，不包含平台服务费。</span></figure>';
  }

  function formatXhsCompactPercent(value) {
    const number = asNumber(value);
    if (number === null) return '—';
    return (number * 100).toLocaleString('zh-CN', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }) + '%';
  }

  function xhsPgySearchKeywordSummary(view) {
    const base = xhsObject(view && view.summary);
    const facts = xhsArray(base.facts);
    const selectedProject = String(xhsPgyProjectName || '');
    if (!selectedProject) return base;
    const filtered = facts.filter((fact) => (
      String(fact && fact.crossDomainProjectName || '') === selectedProject
    ));
    const model = window.XhsReportModel;
    try {
      if (model && typeof model.aggregatePgySearchKeywords === 'function') {
        const search = model.aggregatePgySearchKeywords(filtered, {
          ...xhsObject(view.classificationOptions),
          profileId: String(xhsObject(view.classificationOptions).profileId ||
            base.searchKeywordProfile && base.searchKeywordProfile.id || ''),
        });
        return {
          searchKeywords: search.keywords,
          searchKeywordCoverage: search.coverage,
          searchKeywordProfile: search.profile,
          searchKeywordSummaries: search.summaries,
          searchKeywordTotalCount: search.totalKeywordCount,
          searchKeywordTruncated: search.truncated,
        };
      }
      if (model && typeof model.aggregatePgyFacts === 'function') {
        return model.aggregatePgyFacts({
          facts: filtered,
          dateRange: view.dateRange,
          spuName: view.spuName,
          asOf: base.asOf,
          searchClassification: {
            ...xhsObject(view.classificationOptions),
            profileId: String(xhsObject(view.classificationOptions).profileId ||
              base.searchKeywordProfile && base.searchKeywordProfile.id || ''),
          },
        });
      }
    } catch (error) {
      return {
        searchKeywords: [],
        searchKeywordCoverage: {},
        searchKeywordProfile: {},
        searchKeywordSummaries: {},
      };
    }
    return {
      searchKeywords: [],
      searchKeywordCoverage: {},
      searchKeywordProfile: {},
      searchKeywordSummaries: {},
    };
  }

  function xhsPgySearchKeywordNotes(row) {
    const notes = xhsArray(row && row.notes);
    if (!notes.length) return '<span class="xhs-muted">暂无笔记明细</span>';
    const rows = notes.map((note) => {
      const title = escapeHtml(note && note.title || '未命名笔记');
      const noteUrl = xhsNoteDetailUrl(note);
      const titleMarkup = noteUrl
        ? '<a class="xhs-note-detail-link" href="' + escapeHtml(noteUrl) +
          '" target="_blank" rel="noopener noreferrer">' + title + '</a>'
        : '<span>' + title + '</span><small class="xhs-note-link-unavailable">暂缺平台官方链接</small>';
      return '<tr data-xhs-pgy-search-note-id="' + escapeHtml(note && note.noteId || '') + '"><td>' +
        escapeHtml(note && note.publishDate || '—') + '</td><td>' + titleMarkup + '</td><td>' +
        formatInteger(note && note.impressions) + '</td><td>' + formatInteger(note && note.reads) +
        '</td><td>' + formatXhsCompactPercent(note && note.clickRate) + '</td><td>' +
        formatXhsCompactPercent(note && note.impressionContribution) + '</td></tr>';
    }).join('');
    return '<details class="xhs-pgy-keyword-notes"><summary>查看 ' + formatInteger(notes.length) +
      ' 篇</summary><div><table><thead><tr><th>发布日期</th><th>笔记</th><th>该词曝光</th>' +
      '<th>该词阅读</th><th>点击率</th><th>曝光贡献</th></tr></thead><tbody>' + rows +
      '</tbody></table></div></details>';
  }

  function normalizedXhsPgySearchFilters(value) {
    const source = xhsObject(value);
    const filters = XHS_PGY_SEARCH_DIMENSIONS.reduce((result, dimension) => {
      result[dimension.key] = String(source[dimension.key] || '');
      return result;
    }, {});
    filters.classificationSource = String(source.classificationSource || '');
    filters.reviewRequired = typeof source.reviewRequired === 'boolean'
      ? source.reviewRequired
      : null;
    return filters;
  }

  function xhsPgySearchKeywordTotal(keywords) {
    const rows = xhsArray(keywords);
    const impressionsComplete = rows.every((row) => asNumber(row && row.impressions) !== null);
    const readsComplete = rows.every((row) => asNumber(row && row.reads) !== null);
    const impressions = impressionsComplete
      ? rows.reduce((sum, row) => sum + Number(row.impressions), 0)
      : null;
    const reads = readsComplete ? rows.reduce((sum, row) => sum + Number(row.reads), 0) : null;
    const noteIds = new Set();
    let keywordNotePairs = 0;
    rows.forEach((row) => xhsArray(row && row.notes).forEach((note) => {
      const noteId = String(note && note.noteId || '');
      if (noteId) noteIds.add(noteId);
      keywordNotePairs += 1;
    }));
    return {
      keywordCount: rows.length,
      impressions,
      reads,
      clickRate: impressions !== null && reads !== null && impressions > 0 ? reads / impressions : null,
      noteCount: noteIds.size,
      keywordNotePairs,
    };
  }

  function xhsPgySearchKeywordView(keywordsValue, filtersValue) {
    const keywords = xhsArray(keywordsValue);
    const filters = normalizedXhsPgySearchFilters(filtersValue);
    const model = window.XhsReportModel;
    if (model && typeof model.filterPgySearchKeywords === 'function') {
      return model.filterPgySearchKeywords(keywords, filters);
    }
    const filtered = keywords.filter((row) => XHS_PGY_SEARCH_DIMENSIONS.every((dimension) => (
      !filters[dimension.key] || String(row && row[dimension.key] || '') === filters[dimension.key]
    )) && (!filters.classificationSource || String(row && row.classificationSource || '') ===
      filters.classificationSource) && (filters.reviewRequired === null ||
      Boolean(row && row.needsReview) === filters.reviewRequired));
    return { filters, keywords: filtered, summaries: {}, total: xhsPgySearchKeywordTotal(filtered) };
  }

  function xhsPgySearchMetricCards(totalValue) {
    const total = xhsObject(totalValue);
    const cards = [
      ['keywordCount', '总搜索词数', formatInteger(total.keywordCount), '当前筛选聚合关键词数'],
      ['noteCount', '笔记数', formatInteger(total.noteCount), '当前筛选贡献笔记（去重）'],
      ['impressions', '曝光量', formatInteger(total.impressions), '当前筛选搜索词归因曝光'],
      ['reads', '阅读量', formatInteger(total.reads), '当前筛选搜索词归因阅读'],
      ['clickRate', '点击率', formatXhsCompactPercent(total.clickRate), '阅读量 ÷ 曝光量'],
    ];
    return '<div class="xhs-metric-grid xhs-pgy-search-metrics" data-xhs-pgy-search-metrics ' +
      'role="group" aria-label="当前筛选搜索关键词汇总" aria-live="polite">' + cards.map((card) => (
        '<div class="xhs-metric-card"><span>' + escapeHtml(card[1]) + '</span><strong ' +
        'data-xhs-pgy-search-metric="' + escapeHtml(card[0]) + '">' + escapeHtml(card[2]) +
        '</strong><small>' + escapeHtml(card[3]) + '</small></div>'
      )).join('') + '</div>';
  }

  function formatXhsSearchScore(value) {
    const number = asNumber(value);
    return number === null || number < 0 ? '-' : formatInteger(number);
  }

  function xhsPgySearchFilterSelect(dimension, summary) {
    const rows = xhsArray(xhsObject(summary).rows).filter((row) => Number(row && row.keywordCount) > 0);
    const selected = String(xhsPgySearchFilters[dimension.key] || '');
    const options = ['<option value=""' + (selected ? '' : ' selected') + '>' +
      escapeHtml(dimension.allLabel) + '</option>'].concat(rows.map((row) => {
      const value = String(row && row.value || '未分类');
      return '<option value="' + escapeHtml(value) + '"' + (value === selected ? ' selected' : '') + '>' +
        escapeHtml(value) + '（' + formatInteger(row && row.keywordCount) + '）</option>';
    })).join('');
    return '<span class="xhs-pgy-keyword-column-label">' + escapeHtml(dimension.label) + '</span>' +
      '<select data-xhs-pgy-search-filter="' + escapeHtml(dimension.key) + '" aria-label="按' +
      escapeHtml(dimension.label) + '筛选关键词">' + options + '</select>';
  }

  function xhsPgySearchDimensionTable(summary, key, label, selectedValue) {
    const dimension = xhsObject(summary);
    const rows = xhsArray(dimension.rows).filter((row) => Number(row && row.keywordCount) > 0);
    const totalRow = '<tr class="xhs-total-row" data-xhs-pgy-search-total="' + escapeHtml(key) +
      '"><th scope="row">可选词汇总</th><td>' + formatInteger(dimension.totalKeywords || 0) + '</td><td>' +
      formatInteger(dimension.totalImpressions) + ' <small>(100%)</small></td><td>' +
      formatInteger(dimension.totalReads) + '</td><td>' + formatXhsCompactPercent(dimension.totalClickRate) +
      '</td><td>' + formatInteger(dimension.totalNoteCount || 0) + '</td></tr>';
    const body = rows.length ? rows.map((row) => {
      const value = String(row && row.value || '未分类');
      return '<tr><th scope="row"><button type="button" class="xhs-pgy-keyword-filter-button" ' +
      'data-xhs-pgy-search-filter="' + escapeHtml(key) + '" data-xhs-pgy-search-value="' +
      escapeHtml(value) + '" aria-pressed="' + String(value === selectedValue) + '">' +
      escapeHtml(value) + '</button></th><td>' +
      formatInteger(row && row.keywordCount) + '</td><td>' + formatInteger(row && row.impressions) +
      ' <small>(' + formatXhsCompactPercent(row && row.exposureShare) + ')</small></td><td>' +
      formatInteger(row && row.reads) + '</td><td>' + formatXhsCompactPercent(row && row.clickRate) +
      '</td><td>' + formatInteger(row && row.noteCount) + '</td></tr>'
    }).join('') : '<tr><td colspan="6">暂无可比较数据。</td></tr>';
    return '<article class="xhs-pgy-keyword-comparison"><header><h5>按' + escapeHtml(label) +
      '</h5><span data-xhs-export-pgy-search-summary-rate="' + escapeHtml(key) +
      '">整体加权点击率 ' + formatXhsCompactPercent(dimension.totalClickRate) +
      '</span></header><div><table><thead><tr><th>' + escapeHtml(label) + '</th><th>关键词数</th>' +
      '<th>曝光及占比</th><th>阅读</th><th>加权点击率</th><th>贡献笔记</th></tr></thead>' +
      '<tbody data-xhs-export-pgy-search-summary-body="' + escapeHtml(key) + '">' + totalRow + body +
      '</tbody></table></div></article>';
  }

  function xhsClassificationSourceLabel(value) {
    return {
      override: '人工', manual: '人工', fact: '店铺事实', hybrid: '历史联合分类',
      qwen: '千问 AI', openai: '历史模型分类', rule: '行业规则', heuristic: '行业规则',
    }[String(value || '')] || '规则';
  }

  function xhsPgyClassificationToolbar(allKeywords, view) {
    const archive = xhsObject(xhsObject(view.classificationOptions).classificationArchive);
    const status = String(archive.status || '');
    const archivedErrorCode = String(xhsObject(archive.semanticRun).errorCode || '');
    const effectiveErrorCode = xhsClassificationErrorCode || archivedErrorCode;
    const reviewCount = xhsArray(allKeywords).filter((row) => row && row.needsReview === true).length;
    let statusCopy = '等待生成稳定分类目录';
    if (xhsClassificationRunning) statusCopy = '正在分类，请勿关闭报告…';
    else if (xhsClassificationArchiveSaveFailed) {
      statusCopy = '分类已完成，但归档保存失败；可单独重试保存，无需调用模型';
    } else if (status === 'complete' && xhsObject(archive.engine).provider === 'assistant') statusCopy = 'AI 分类已归档';
    else if (status === 'complete') statusCopy = xhsObject(archive.engine).provider === 'qwen' ? '千问 AI 分类完成' : '行业规则分类完成';
    else if (status === 'rules_only') statusCopy = '仅规则分类';
    else if (status === 'partial') statusCopy = 'AI 部分成功，可继续未完成词';
    if (effectiveErrorCode) statusCopy += ' · ' + (/AUTH|KEY|CREDENTIAL|CONFIG|SESSION/.test(effectiveErrorCode)
      ? '请检查千问密钥、模型配置或重新登录后重试' : '模型请求失败，可重试未完成词');
    const sources = [...new Set(xhsArray(allKeywords).map((row) => String(
      row && row.classificationSource || ''
    )).filter(Boolean))];
    const sourceOptions = ['<option value="">全部来源</option>'].concat(sources.map((source) => (
      '<option value="' + escapeHtml(source) + '"' +
      (source === xhsPgySearchFilters.classificationSource ? ' selected' : '') + '>' +
      escapeHtml(xhsClassificationSourceLabel(source)) + '</option>'
    ))).join('');
    return '<div class="xhs-classification-toolbar" data-xhs-classification-toolbar>' +
      '<span class="xhs-classification-state">' + escapeHtml(statusCopy) +
      ' · 待复核 ' + formatInteger(reviewCount) + ' 个</span>' +
      '<label><span>分类来源</span><select data-xhs-classification-source>' + sourceOptions +
      '</select></label><label class="xhs-review-toggle"><input type="checkbox" data-xhs-review-only' +
      (xhsPgySearchFilters.reviewRequired === true ? ' checked' : '') +
      '><span>仅看待复核</span></label><button type="button" data-xhs-reclassify' +
      (xhsClassificationRunning || !canEditXhsClassification() ? ' disabled' : '') + '>重新分类</button>' +
      '<button type="button" data-xhs-classification-resume' +
      (xhsClassificationRunning || !canEditXhsClassification() ? ' disabled' : '') + '>继续未完成词</button>' +
      (xhsClassificationArchiveSaveFailed ? '<button type="button" data-xhs-classification-retry-save>重试保存归档</button>' : '') + '</div>';
  }

  function buildXhsPgySearchKeywordTable(view) {
    if (!view.factsAvailable) return '';
    const summary = xhsPgySearchKeywordSummary(view);
    const allKeywords = xhsArray(summary.searchKeywords);
    const coverage = xhsObject(summary.searchKeywordCoverage);
    const profile = xhsObject(summary.searchKeywordProfile);
    const allSummaries = xhsObject(summary.searchKeywordSummaries);
    XHS_PGY_SEARCH_DIMENSIONS.forEach((dimension) => {
      const requested = String(xhsPgySearchFilters[dimension.key] || '');
      if (requested && !allKeywords.some((row) => String(row && row[dimension.key] || '') === requested)) {
        xhsPgySearchFilters[dimension.key] = '';
      }
    });
    const filteredView = xhsPgySearchKeywordView(allKeywords, xhsPgySearchFilters);
    const keywords = xhsArray(filteredView.keywords);
    const keywordTotal = xhsObject(filteredView.total);
    const metricCards = xhsPgySearchMetricCards(keywordTotal);
    const classificationToolbar = xhsPgyClassificationToolbar(allKeywords, view);
    const total = Math.max(0, Number(coverage.totalNoteCount) || 0);
    const covered = Math.max(0, Number(coverage.coveredNoteCount) || 0);
    const missing = Math.max(0, total - covered);
    const coverageCopy = '搜索词采集覆盖 ' + formatInteger(covered) + ' / ' +
      formatInteger(total) + ' 篇';
    const detailCopy = missing > 0
      ? '；另有 ' + formatInteger(missing) + ' 篇采集失败或来自未采集该字段的旧归档，未计入表内。'
      : '；请求成功但无搜索流量的笔记也计为已覆盖。';
    let emptyCopy = '当前筛选范围暂无搜索关键词数据。';
    if (total === 0) emptyCopy = '当前筛选条件暂无蒲公英笔记数据。';
    else if (covered === 0 && (
      Number(coverage.unavailableNoteCount) > 0 || Number(coverage.failedNoteCount) > 0
    )) {
      emptyCopy = '旧归档未采集搜索来源词，或当前笔记的搜索词请求均失败。';
    }
    const keywordRows = keywords.length ? keywords.map((row) => (
      '<tr data-xhs-pgy-search-keyword="' + escapeHtml(row && row.keyword || '') + '"><th scope="row">' +
      escapeHtml(row && row.keyword || '—') + '</th><td>' +
      formatXhsSearchScore(row && row.searchScore) + '</td><td>' +
      escapeHtml(row && row.commercialCategory || '待确认') + '</td><td>' +
      escapeHtml(row && row.relevance || '待确认') + '</td><td>' +
      escapeHtml(row && row.intent || '意图不明确') + '</td><td><span class="xhs-classification-badge" data-source="' +
      escapeHtml(row && row.classificationSource || 'rule') + '">' +
      escapeHtml(xhsClassificationSourceLabel(row && row.classificationSource)) + '</span>' +
      (row && row.needsReview ? '<small class="xhs-review-required">待复核</small>' : '') + '</td><td title="' +
      escapeHtml((row && row.classificationReason || '') + '；' + (row && row.intentReason || '')) + '">' +
      escapeHtml(row && row.confidence || '低') + ' ' +
      formatXhsCompactPercent(row && row.confidenceScore) + '</td><td>' +
      formatInteger(row && row.impressions) + '</td><td>' + formatInteger(row && row.reads) + '</td><td>' +
      formatXhsCompactPercent(row && row.clickRate) + '</td><td>' + xhsPgySearchKeywordNotes(row) +
      '</td><td><button type="button" class="xhs-keyword-correct" data-xhs-correct-keyword="' +
      escapeHtml(row && row.keyword || '') + '">纠正</button></td></tr>'
    )).join('') : '<tr><td colspan="12">' + escapeHtml(emptyCopy) + '</td></tr>';
    const totalRow = '<tr class="xhs-total-row" data-xhs-pgy-search-total="keywords"><th scope="row">当前筛选汇总 · ' +
      formatInteger(keywordTotal.keywordCount || 0) + ' 个词</th><td>-</td><td colspan="5">' +
      (keywords.length === allKeywords.length ? '全部关键词' : '已按分类维度筛选') + '</td><td>' +
      formatInteger(keywordTotal.impressions) + '</td><td>' + formatInteger(keywordTotal.reads) + '</td><td>' +
      formatXhsCompactPercent(keywordTotal.clickRate) + '</td><td>' +
      formatInteger(keywordTotal.noteCount || 0) + ' 篇</td><td>—</td></tr>';
    const profileId = String(profile.id || 'cross-industry-generic-v1');
    const profileLabel = String(profile.label || '通用行业分类标准');
    const profileScope = String(profile.scope || '未能稳定识别行业时使用保守兜底规则');
    const interestCategory = String(profile.interestCategory || '泛行业兴趣词');
    const usageIntent = String(profile.usageIntent || '使用方法');
    const comparisons = '<div class="xhs-pgy-keyword-comparison-grid">' +
      XHS_PGY_SEARCH_DIMENSIONS.map((dimension) => {
        const facetFilters = { ...xhsPgySearchFilters, [dimension.key]: '' };
        const facetView = xhsPgySearchKeywordView(allKeywords, facetFilters);
        return xhsPgySearchDimensionTable(
          xhsObject(facetView.summaries)[dimension.key],
          dimension.key,
          dimension.label,
          String(xhsPgySearchFilters[dimension.key] || '')
        );
      }).join('') + '</div>';
    const filterActive = XHS_PGY_SEARCH_DIMENSIONS.some((dimension) => xhsPgySearchFilters[dimension.key]) ||
      Boolean(xhsPgySearchFilters.classificationSource) || xhsPgySearchFilters.reviewRequired === true;
    return '<div class="report-table-block xhs-pgy-search-keywords"><div class="xhs-table-heading"><h4>搜索来源关键词（全部词）</h4>' +
      '<span data-xhs-export-pgy-search-coverage>' + escapeHtml(coverageCopy) + '</span></div>' +
      '<p class="xhs-control-note" data-xhs-export-pgy-search-note>' +
      escapeHtml('已展示 ' + keywords.length + ' / ' + allKeywords.length +
        ' 个聚合词，按曝光降序排列' + detailCopy) +
      '</p>' + buildXhsClassificationSettingsMarkup(xhsAnalysis) + metricCards + classificationToolbar +
      '<details class="xhs-pgy-keyword-rules"><summary>分类标准与规则口径 · ' +
      escapeHtml(profileId) + '</summary><p><strong>当前行业模板：</strong>' +
      escapeHtml(profileLabel) + '；' + escapeHtml(profileScope) + '。</p>' +
      '<p><strong>唯一标签优先级：</strong>每个维度每个词只保留一个标签；商业分类按自有品牌、竞品、自有产品、品类需求、核心品类、邻近场景、' +
      escapeHtml(interestCategory) + '、无关或待确认区分。</p><p><strong>品类相关度：</strong>核心商业词为强相关，' +
      '相邻品类和使用场景为中相关，' + escapeHtml(interestCategory) +
      '为弱相关；明确跨品类为无关，证据不足保留待确认。</p>' +
      '<p><strong>搜索意图：</strong>优先识别购买决策、对比评估、' + escapeHtml(usageIntent) +
      '、问题解决；无动作词时按品牌查找、' +
      '品类探索、兴趣浏览或意图不明确归类。未命中稳定规则的词保留待确认，分类并非蒲公英官方指标。</p></details>' +
      comparisons + '<table class="xhs-pgy-keyword-table"><thead><tr><th><span>关键词</span>' +
      '<button type="button" class="xhs-pgy-keyword-filter-clear" data-xhs-pgy-search-clear' +
      (filterActive ? '' : ' disabled') + '>清除筛选</button></th><th>搜索热度</th>' +
      XHS_PGY_SEARCH_DIMENSIONS.map((dimension) => '<th>' + xhsPgySearchFilterSelect(
        dimension, allSummaries[dimension.key]
      ) + '</th>').join('') +
      '<th>来源/复核</th><th>置信度</th><th>曝光</th><th>阅读</th><th>点击率</th><th>贡献笔记</th><th>操作</th></tr></thead>' +
      '<tbody data-xhs-export-pgy-search-body>' + totalRow + keywordRows + '</tbody></table></div>';
  }

  function buildXhsPgyNoteAnalysis(view, staticExport, interactiveExport) {
    if (!view.factsAvailable) return '';
    const facts = xhsArray(view.summary && view.summary.facts);
    const projects = [...new Set(facts.map((fact) => String(
      fact && fact.crossDomainProjectName || ''
    )).filter(Boolean))].sort((left, right) => left.localeCompare(right, 'zh-CN'));
    const selectedProject = String(xhsPgyProjectName || '');
    const filtered = facts.filter((fact) => (
      !selectedProject || String(fact && fact.crossDomainProjectName || '') === selectedProject
    ));
    let total = selectedProject ? null : view.summary;
    if (selectedProject && view.modelAvailable) {
      try {
        total = window.XhsReportModel.aggregatePgyFacts({
          facts: filtered,
          dateRange: view.dateRange,
          spuName: view.spuName,
          asOf: view.summary && view.summary.asOf,
          searchClassification: {
            ...xhsObject(view.classificationOptions),
            profileId: String(xhsObject(view.classificationOptions).profileId ||
              view.summary && view.summary.searchKeywordProfile &&
              view.summary.searchKeywordProfile.id || ''),
          },
        });
        if (['partial', 'unavailable'].includes(String(view.coverage || ''))) {
          total = {
            ...total,
            costs: { cooperation: null, platformFee: null, total: null },
          };
        }
      } catch (error) {
        total = null;
      }
    }
    const projectOptions = ['<option value="">全部跨域项目</option>'].concat(projects.map((name) => (
      '<option value="' + escapeHtml(name) + '"' +
      (name === selectedProject ? ' selected' : '') + '>' + escapeHtml(name) + '</option>'
    ))).join('');
    const rows = filtered.length ? filtered.map((fact) => {
      const author = xhsObject(fact && fact.author);
      const costs = xhsObject(fact && fact.costs);
      const metrics = xhsObject(fact && fact.metrics);
      const noteUrl = xhsNoteDetailUrl(fact);
      const title = escapeHtml(fact && fact.title || '未命名笔记');
      const titleMarkup = noteUrl
        ? '<a class="xhs-note-detail-link" href="' + escapeHtml(noteUrl) +
          '" target="_blank" rel="noopener noreferrer">' + title + '</a>'
        : title;
      return '<tr data-xhs-pgy-note-id="' + escapeHtml(fact && fact.noteId || '') + '"><td>' +
        escapeHtml(fact && fact.publishDate || '—') + '</td><td><strong>' + titleMarkup +
        '</strong><small>' + escapeHtml(fact && fact.noteId || '—') + '</small></td><td>' +
        escapeHtml(fact && fact.crossDomainProjectName || '—') + '</td><td>' +
        escapeHtml(fact && fact.spuName || '—') + '</td><td>' +
        escapeHtml(fact && fact.taobaoTaskId || '—') + '</td><td>' +
        escapeHtml(fact && fact.taskEndDate || '—') + '</td><td>' +
        escapeHtml(author.name || '—') + '</td><td>' + formatInteger(author.followerCount) + '</td><td>' +
        formatMoney(costs.cooperation) + '</td><td>' + formatMoney(costs.platformFee) + '</td><td>' +
        formatMoney(costs.total) + '</td><td>' + formatInteger(metrics.impressions) + '</td><td>' +
        formatInteger(metrics.reads) + '</td><td>' + formatInteger(metrics.interactions) + '</td><td>' +
        formatInteger(metrics.taobaoOffsiteActiveUv15d) + '</td><td>' +
        formatMoney(metrics.taobaoOffsiteActiveCost15d) + '</td><td>' +
        formatInteger(metrics.taobaoDealUv15d) + '</td><td>' +
        formatInteger(metrics.taobaoAddCartUv15d) + '</td><td>' +
        formatPercent(metrics.taobaoAddCartRate15d, 2) + '</td><td>' +
        formatPercent(metrics.taobaoPurchaseRate15d, 2) + '</td></tr>';
    }).join('') : '<tr><td colspan="20">当前筛选条件暂无蒲公英笔记数据。</td></tr>';
    const totalCosts = xhsObject(total && total.costs);
    const totalMetrics = xhsObject(total && total.metrics);
    const taobao15d = xhsObject(total && total.taobao15d);
    const totalRow = total ? '<tr class="xhs-total-row" data-xhs-pgy-note-total><th colspan="8" scope="row">筛选后汇总</th><td>' +
      formatMoney(totalCosts.cooperation) + '</td><td>' + formatMoney(totalCosts.platformFee) + '</td><td>' +
      formatMoney(totalCosts.total) + '</td><td>' + formatInteger(totalMetrics.impressions) + '</td><td>' +
      formatInteger(totalMetrics.reads) + '</td><td>' + formatInteger(totalMetrics.interactions) + '</td><td>' +
      formatInteger(taobao15d.offsiteActiveUv) + '</td><td>' + formatMoney(taobao15d.offsiteActiveCost) +
      '</td><td>' + formatInteger(taobao15d.dealUv) + '</td><td>' + formatInteger(taobao15d.addCartUv) +
      '</td><td>' + formatPercent(taobao15d.addCartRate, 2) + '</td><td>' +
      formatPercent(taobao15d.purchaseRate, 2) + '</td></tr>' : '';
    const controlDisabled = staticExport && !interactiveExport ? ' disabled aria-disabled="true"' : '';
    const disclosureDisabled = staticExport && !interactiveExport
      ? ' disabled aria-disabled="true"'
      : '';
    const expanded = staticExport ? !interactiveExport : xhsPgyNoteExpanded;
    return '<section class="xhs-pgy-note-analysis"><button type="button" data-xhs-pgy-note-toggle aria-expanded="' +
      String(expanded) + '" aria-controls="xhsPgyNoteAnalysis"' + disclosureDisabled + '>笔记分析 <span data-xhs-export-pgy-note-count>' +
      formatInteger(filtered.length) + ' 篇</span></button><div id="xhsPgyNoteAnalysis"' +
      (expanded ? '' : ' hidden') + '><div class="xhs-control-grid xhs-pgy-note-controls"><label><span>跨域项目名称</span>' +
      '<select data-xhs-pgy-project aria-label="按跨域项目名称筛选"' + controlDisabled + '>' + projectOptions +
      '</select></label></div><div class="report-table-block xhs-wide-table"><table><thead><tr>' +
      '<th>发布日期</th><th>笔记</th><th>跨域项目名称</th><th>SPU名称</th><th>淘宝任务ID</th>' +
      '<th>任务结束日期</th><th>达人</th><th>粉丝数</th><th>合作金额</th><th>平台服务费</th><th>达人花费</th>' +
      '<th>曝光量</th><th>阅读量</th><th>互动量</th><th>淘宝站外活跃行为UV(15天)</th>' +
      '<th>淘宝站外活跃成本(15天)</th><th>淘宝成交UV(15天)</th><th>淘宝加购UV(15天)</th>' +
      '<th>淘宝加购率(15天)</th><th>淘宝购买率(15天)</th></tr></thead><tbody data-xhs-export-pgy-note-body>' + totalRow + rows +
      '</tbody></table></div></div></section>';
  }

  function xhsObjectiveLabel(value) {
    return {
      product_seeding: '产品种草',
      direct: '种草直达',
      unknown: '未知营销诉求',
    }[String(value == null ? 'unknown' : value)] || String(value);
  }

  function xhsPlacementTypeLabel(value) {
    return value == null || value === '' || String(value) === 'unknown'
      ? '未知投放位置'
      : String(value);
  }

  function xhsTaskStatusLabel(value) {
    return {
      in_task: '任务期内',
      outside_task: '任务期外',
      out_of_task: '任务期外',
      no_task: '无星河任务',
      unknown: '任务状态未知',
    }[String(value || 'unknown')] || String(value);
  }

  function xhsSelectedOption(value, selected) {
    return String(value) === String(selected) ? ' selected' : '';
  }

  function xhsFilterOptions(rows, dimension) {
    const values = new Map();
    xhsArray(rows).forEach((row) => {
      const source = xhsObject(row);
      let value;
      let label;
      if (dimension === 'account') {
        value = source.accountId == null || source.accountId === '' ? 'unknown' : String(source.accountId);
        label = source.accountName || (value === 'unknown' ? '未知广告账户' : value);
      } else if (dimension === 'marketingObjective') {
        value = source.marketingObjective == null || source.marketingObjective === ''
          ? 'unknown' : String(source.marketingObjective);
        label = xhsObjectiveLabel(value);
      } else {
        value = source.placementType == null || source.placementType === ''
          ? 'unknown' : String(source.placementType);
        label = xhsPlacementTypeLabel(value);
      }
      if (!values.has(value)) values.set(value, String(label));
    });
    return [...values.entries()].sort((left, right) => left[1].localeCompare(right[1], 'zh-CN'));
  }

  function buildXhsFilterSelect(rows, dimension, filterKey, label, disabled) {
    const available = xhsFilterOptions(rows, dimension);
    const requested = xhsArray(xhsJuguangFilters[filterKey])[0] || '';
    const selected = available.some(([value]) => String(value) === String(requested)) ? requested : '';
    const disabledAttribute = disabled ? ' disabled aria-disabled="true"' : '';
    const options = available.map(([value, text]) => (
      '<option value="' + escapeHtml(value) + '"' + xhsSelectedOption(value, selected) + '>' +
      escapeHtml(text) + '</option>'
    )).join('');
    return '<label><span>' + escapeHtml(label) + '</span><select aria-label="' + escapeHtml(label) +
      '" data-xhs-juguang-filter="' + escapeHtml(dimension) + '"' + disabledAttribute +
      '><option value="">全部</option>' +
      options + '</select></label>';
  }

  function xhsPlacementFactsUnavailable(rows) {
    const facts = xhsArray(rows);
    return facts.length > 0 && !facts.some((row) => (
      xhsHasOwn(row, 'placementType') && row.placementType !== null &&
      row.placementType !== undefined && String(row.placementType).trim() !== ''
    ));
  }

  function normalizedXhsGroupBy(placementUnavailable) {
    const allowed = ['account', 'marketingObjective', 'placementType'];
    const selected = xhsJuguangGroupBy.filter((dimension, index, values) => (
      allowed.includes(dimension) && values.indexOf(dimension) === index &&
      !(placementUnavailable && dimension === 'placementType')
    )).slice(0, 3);
    if (!selected.length) selected.push('account');
    return xhsJuguangMode === 'single' ? selected.slice(0, 1) : selected;
  }

  function buildXhsJuguangControls(rows, staticView, factsUnavailable, modelUnavailable,
    placementUnavailable, interactiveExport) {
    const groupBy = normalizedXhsGroupBy(placementUnavailable);
    const controlsDisabled = staticView || factsUnavailable || modelUnavailable;
    const disabledAttribute = controlsDisabled
      ? ' disabled aria-disabled="true"'
      : '';
    const dimensions = [
      ['account', '广告账户', false],
      ['marketingObjective', '营销诉求', false],
      ['placementType', '投放位置', placementUnavailable],
    ];
    const groups = dimensions.map(([dimension, label, dimensionUnavailable]) => (
      '<label class="xhs-check-option"><input type="checkbox" value="' + dimension +
      '" data-xhs-juguang-group-by="' + dimension + '"' +
      (groupBy.includes(dimension) ? ' checked' : '') +
      (controlsDisabled || dimensionUnavailable ? ' disabled aria-disabled="true"' : '') +
      '><span>' + label + '</span></label>'
    )).join('');
    const staticNotice = staticView
      ? '<p class="xhs-inline-warning" role="note">导出静态视图（筛选请在在线报告操作）</p>'
      : '';
    const unavailableNotice = modelUnavailable
      ? '<p class="xhs-inline-warning" role="alert">聚光多层分析模型未加载，请刷新报告页或联系管理员检查网页资源部署。</p>'
      : factsUnavailable
        ? '<p class="xhs-inline-warning" role="note">旧归档缺少聚光逐日明细，无法进行多层分析和任务周期拆分；请重新取数。</p>'
        : placementUnavailable
          ? '<p class="xhs-inline-warning" role="note">旧归档缺少真实投放位置，新维度不可用；原 deliveryMode 0/1 不会作为投放位置展示，请重新取数。</p>'
          : '';
    return staticNotice + unavailableNotice + '<div class="xhs-control-grid"><label><span>分析层级</span><select aria-label="聚光分析层级" data-xhs-juguang-mode="selector"' +
      disabledAttribute + '>' +
      '<option value="single"' + xhsSelectedOption('single', xhsJuguangMode) + '>单层分析</option>' +
      '<option value="multi"' + xhsSelectedOption('multi', xhsJuguangMode) + '>多层分析</option></select></label>' +
      buildXhsFilterSelect(rows, 'account', 'accountIds', '按广告账户筛选', controlsDisabled) +
      buildXhsFilterSelect(rows, 'marketingObjective', 'marketingObjectives', '按营销诉求筛选', controlsDisabled) +
      buildXhsFilterSelect(rows, 'placementType', 'placementTypes', '按投放位置筛选',
        controlsDisabled || placementUnavailable) +
      '<fieldset><legend>分组维度（最多 3 层）</legend><div class="xhs-check-list">' + groups +
      '</div></fieldset></div>' + (interactiveExport
        ? '<p class="xhs-filter-status" role="status" aria-live="polite" data-xhs-export-filter-status="juguang"></p>'
        : '');
  }

  function xhsLegacyJuguangSummary(value) {
    const row = xhsObject(value);
    const spend = xhsObject(row.spend);
    const hasStructuredSpend = xhsHasOwn(row, 'spend') && row.spend &&
      typeof row.spend === 'object' && !Array.isArray(row.spend);
    const spendValue = (key, legacyKey) => {
      if (xhsHasOwn(spend, key)) return spend[key];
      if (xhsHasOwn(row, legacyKey)) return row[legacyKey];
      return null;
    };
    const totalSpend = hasStructuredSpend
      ? spendValue('total', 'totalSpend')
      : xhsHasOwn(row, 'spend') ? row.spend : null;
    const seedingExternalSourcePresent = xhsHasOwn(row, 'seedingExternal15');
    const seedingExternal = xhsObject(row.seedingExternal15);
    const conversionSourcePresent = xhsHasOwn(row, 'conversion15');
    const conversion = xhsObject(row.conversion15);
    const conversionValue = (key, legacyKey) => {
      if (xhsHasOwn(conversion, key)) return conversion[key];
      if (conversionSourcePresent && row.conversion15 == null) return null;
      return xhsHasOwn(row, legacyKey) ? row[legacyKey] : null;
    };
    return {
      spend: {
        total: totalSpend,
        inTask: spendValue('inTask', 'inTaskSpend'),
        outsideTask: spendValue('outsideTask', 'outsideTaskSpend'),
        unknown: spendValue('unknown', 'unknownTaskSpend'),
      },
      impressions: row.impressions,
      clicks: row.clicks,
      interactions: row.interactions,
      seedUsers: row.seedUsers,
      deepSeedUsers: row.deepSeedUsers,
      seedingExternal15: {
        observability: xhsHasOwn(seedingExternal, 'observability')
          ? seedingExternal.observability
          : seedingExternalSourcePresent ? 'unobservable' : 'none',
        seedingSpend: xhsHasOwn(seedingExternal, 'seedingSpend')
          ? seedingExternal.seedingSpend : null,
        activeUv: xhsHasOwn(seedingExternal, 'activeUv') ? seedingExternal.activeUv : null,
        calculatedCost: xhsHasOwn(seedingExternal, 'calculatedCost')
          ? seedingExternal.calculatedCost : null,
      },
      conversion15: {
        storeVisits: conversionValue('storeVisits', 'storeVisits'),
        orders: conversionValue('orders', 'orders'),
        gmv: conversionValue('gmv', 'gmv'),
        calculatedRoi15: xhsHasOwn(conversion, 'calculatedRoi15')
          ? conversion.calculatedRoi15
          : conversionSourcePresent && row.conversion15 == null
            ? null
            : xhsFirstValue(row.calculatedRoi15, row.roi),
        platformRoi15: conversionValue('platformRoi15', 'platformRoi15'),
      },
    };
  }

  function aggregateXhsJuguang(spotlight) {
    const rows = filterXhsSourceAccounts(spotlight.daily, 'juguang');
    const placementUnavailable = xhsPlacementFactsUnavailable(rows);
    const groupBy = normalizedXhsGroupBy(placementUnavailable);
    const model = window.XhsReportModel;
    if ((rows.length || (xhsSourceAccountFilters.juguang && xhsArray(spotlight.daily).length)) &&
        model && typeof model.aggregateSpotlight === 'function') {
      try {
        const selectedFilter = (dimension, filterKey) => {
          const requested = xhsArray(xhsJuguangFilters[filterKey])[0];
          if (requested === undefined) return [];
          return xhsFilterOptions(rows, dimension).some(([value]) => String(value) === String(requested))
            ? [requested] : [];
        };
        return model.aggregateSpotlight({
          rows,
          groupBy,
          filters: {
            accountIds: selectedFilter('account', 'accountIds'),
            marketingObjectives: selectedFilter('marketingObjective', 'marketingObjectives'),
            placementTypes: placementUnavailable
              ? [] : selectedFilter('placementType', 'placementTypes'),
          },
        });
      } catch (error) {
        return { groupBy, summary: xhsLegacyJuguangSummary(spotlight.total), groups: [], error };
      }
    }
    const groups = xhsArray(spotlight.byMarketingObjective).map((row) => ({
      dimension: 'marketingObjective',
      key: row.key || 'unknown',
      label: xhsObjectiveLabel(row.key || 'unknown'),
      level: 1,
      summary: xhsLegacyJuguangSummary(row),
      children: [],
    }));
    return {
      groupBy: ['marketingObjective'],
      summary: xhsLegacyJuguangSummary(spotlight.total || {}),
      groups,
      legacy: true,
    };
  }

  function xhsJuguangMetricCells(summary, platformRoi) {
    const metrics = xhsLegacyJuguangSummary(summary);
    const seedingExternal = xhsObject(metrics.seedingExternal15);
    const conversion = xhsObject(metrics.conversion15);
    return '<td>' + formatMoney(metrics.spend.total) + '</td><td>' + formatMoney(metrics.spend.inTask) +
      '</td><td>' + formatMoney(metrics.spend.outsideTask) + '</td><td>' + formatMoney(metrics.spend.unknown) +
      '</td><td>' + formatInteger(metrics.impressions) +
      '</td><td>' + formatInteger(metrics.clicks) + '</td><td>' + formatInteger(metrics.interactions) +
      '</td><td>' + formatInteger(metrics.seedUsers) + '</td><td>' + formatInteger(metrics.deepSeedUsers) +
      '</td><td>' + formatInteger(seedingExternal.activeUv) +
      '</td><td>' + formatMoney(seedingExternal.calculatedCost) +
      '</td><td>' + formatInteger(conversion.storeVisits) + '</td><td>' + formatInteger(conversion.orders) +
      '</td><td>' + formatMoney(conversion.gmv) + '</td><td>' + formatDecimal(conversion.calculatedRoi15, 2) +
      '</td><td>' + formatDecimal(xhsFirstValue(platformRoi, conversion.platformRoi15), 2) + '</td>';
  }

  function xhsJuguangExternalNotice(summary) {
    const external = xhsObject(xhsLegacyJuguangSummary(summary).seedingExternal15);
    const observability = String(external.observability || 'none');
    if (observability === 'partial' || observability === 'unobservable') {
      return '<p class="xhs-inline-warning" role="note">部分产品种草数据缺少 15 日站外行为字段，站外活跃 UV 与成本显示为未知；请重新取数补齐。</p>';
    }
    if (observability === 'observable' && asNumber(external.activeUv) === 0 &&
        asNumber(external.calculatedCost) === null) {
      return '<p class="xhs-inline-warning" role="note">产品种草 15 日站外活跃 UV 为 0，无法计算站外行为成本。</p>';
    }
    return '';
  }

  function xhsAccountPlatformRoi(spotlight, node) {
    const placementUnavailable = xhsPlacementFactsUnavailable(spotlight && spotlight.daily);
    const fullAccountScope = node && node.dimension === 'account' && Number(node.level) === 1 &&
      normalizedXhsGroupBy(placementUnavailable)[0] === 'account' &&
      !xhsArray(xhsJuguangFilters.marketingObjectives).length &&
      !xhsArray(xhsJuguangFilters.placementTypes).length;
    if (!fullAccountScope) return null;
    const account = xhsArray(spotlight.byAccount).find((row) => String(row && row.key) === String(node.key));
    return account && account.platformRoi15;
  }

  function buildXhsJuguangGroupRows(groups, spotlight) {
    const dimensionLabels = {
      account: '广告账户',
      marketingObjective: '营销诉求',
      placementType: '投放位置',
    };
    const rows = [];
    const visit = (nodes) => xhsArray(nodes).forEach((node) => {
      const level = Math.max(1, Number(node && node.level) || 1);
      const label = node && node.label || node && node.key || '未知';
      rows.push('<tr data-xhs-juguang-level="' + level + '"><th scope="row"><span class="xhs-tree-label" style="--xhs-level:' +
        level + '"><small>' + escapeHtml(dimensionLabels[node && node.dimension] || '分组') + '</small>' +
        escapeHtml(label) + '</span></th>' + xhsJuguangMetricCells(node && node.summary,
        xhsAccountPlatformRoi(spotlight, node)) + '</tr>');
      visit(node && node.children);
    });
    visit(groups);
    return rows.join('');
  }

  function buildXhsJuguangTable(spotlight, aggregation) {
    const groupRows = buildXhsJuguangGroupRows(aggregation.groups, spotlight);
    const error = aggregation.error
      ? '<p class="xhs-inline-warning">聚光分组条件无效，已显示可用的总计。</p>' : '';
    return error + xhsJuguangExternalNotice(aggregation.summary) +
      '<div class="report-table-block xhs-wide-table"><table><thead><tr><th>分析维度</th>' +
      '<th>总消耗</th><th>任务期内消耗</th><th>任务期外消耗</th><th>任务周期未知消耗</th>' +
      '<th>曝光</th><th>点击</th><th>互动</th>' +
      '<th>新增种草人群</th><th>新增深度种草人群</th>' +
      '<th>产品种草15日站外活跃UV</th><th>站外行为成本</th>' +
      '<th>外链进店数</th><th>15日成交订单数</th>' +
      '<th>15日成交 GMV</th><th>计算 ROI</th><th>平台原始 ROI</th></tr></thead><tbody data-xhs-export-juguang-body>' +
      '<tr class="xhs-total-row"><th scope="row">筛选后总计</th>' + xhsJuguangMetricCells(aggregation.summary) + '</tr>' +
      (groupRows || '<tr><td colspan="17">当前筛选条件暂无聚光投放数据。</td></tr>') +
      '</tbody></table></div>';
  }

  function xhsSumKnown(units, getter) {
    const rows = xhsArray(units);
    if (!rows.length) return null;
    let total = 0;
    for (const unit of rows) {
      const value = asNumber(getter(unit));
      if (value === null) return null;
      total += value;
    }
    return total;
  }

  function xhsSumAvailable(units, getter) {
    const rows = xhsArray(units);
    let total = 0;
    let observed = false;
    for (const unit of rows) {
      const value = asNumber(getter(unit));
      if (value === null) continue;
      observed = true;
      total += value;
    }
    return observed ? total : null;
  }

  function xhsStarAvailableCosts(units) {
    const rows = xhsArray(units);
    return {
      total: xhsSumAvailable(rows, (unit) => xhsObject(unit && unit.costs).total),
      creator: xhsSumAvailable(rows, (unit) => xhsObject(unit && unit.costs).creator),
      adInTask: xhsSumAvailable(rows, (unit) => xhsObject(unit && unit.costs).adInTask),
    };
  }

  function xhsStarAggregateUnits(units, options) {
    const rows = xhsArray(units);
    const sum = options && options.available === true ? xhsSumAvailable : xhsSumKnown;
    const costs = {
      total: sum(rows, (unit) => xhsObject(unit && unit.costs).total),
      creator: sum(rows, (unit) => xhsObject(unit && unit.costs).creator),
      adInTask: sum(rows, (unit) => xhsObject(unit && unit.costs).adInTask),
    };
    const metrics = {
      readUv: sum(rows, (unit) => xhsObject(unit && unit.metrics).readUv),
      searchImpressionUv: sum(rows, (unit) => xhsObject(unit && unit.metrics).searchImpressionUv),
      storeVisitUv: sum(rows, (unit) => xhsObject(unit && unit.metrics).storeVisitUv),
      cartUv: sum(rows, (unit) => xhsObject(unit && unit.metrics).cartUv),
      orderUv: sum(rows, (unit) => xhsObject(unit && unit.metrics).orderUv),
      gmv: sum(rows, (unit) => xhsObject(unit && unit.metrics).gmv),
      seededProductGmv: sum(rows, (unit) => xhsObject(unit && unit.metrics).seededProductGmv),
    };
    metrics.visitRate = divide(metrics.storeVisitUv, metrics.readUv);
    metrics.visitCost = divide(costs.total, metrics.storeVisitUv);
    metrics.addCartRate = divide(metrics.cartUv, metrics.storeVisitUv);
    metrics.conversionRate = divide(metrics.orderUv, metrics.storeVisitUv);
    return {
      costs,
      metrics,
      storeRoi: divide(metrics.gmv, costs.total),
      taskRoi: divide(metrics.seededProductGmv, costs.total),
      trafficRoi: divide(metrics.gmv, costs.adInTask),
      seededProductShare: divide(metrics.seededProductGmv, metrics.gmv),
    };
  }

  function xhsStarDerivedMetrics(metrics, costs, roiOverrides) {
    const values = xhsObject(metrics);
    const costValues = xhsObject(costs);
    const overrides = xhsObject(roiOverrides);
    return {
      visitRate: xhsFirstValue(divide(values.storeVisitUv, values.readUv), values.visitRate),
      visitCost: xhsFirstValue(divide(costValues.total, values.storeVisitUv), values.visitCost),
      addCartRate: xhsFirstValue(divide(values.cartUv, values.storeVisitUv), values.addCartRate),
      conversionRate: xhsFirstValue(divide(values.orderUv, values.storeVisitUv), values.conversionRate),
      seededProductShare: divide(values.seededProductGmv, values.gmv),
      storeRoi: xhsHasOwn(overrides, 'storeRoi')
        ? overrides.storeRoi : divide(values.gmv, costValues.total),
      taskRoi: xhsHasOwn(overrides, 'taskRoi')
        ? overrides.taskRoi : divide(values.seededProductGmv, costValues.total),
      trafficRoi: xhsHasOwn(overrides, 'trafficRoi')
        ? overrides.trafficRoi : divide(values.gmv, costValues.adInTask),
    };
  }

  function xhsStarMetricCards(metrics, costs, roiOverrides, markerPrefix) {
    const values = xhsObject(metrics);
    const costValues = xhsObject(costs);
    const derived = xhsStarDerivedMetrics(values, costValues,
      roiOverrides && typeof roiOverrides === 'object' ? roiOverrides : { storeRoi: roiOverrides });
    const marker = (path) => markerPrefix ? markerPrefix + '.' + path : '';
    return xhsKpiMarkup([
      ['花费', formatMoney(costValues.total), '', marker('costs.total')],
      ['达人花费', formatMoney(costValues.creator), '', marker('costs.creator')],
      ['广告花费（任务期内）', formatMoney(costValues.adInTask), '', marker('costs.adInTask')],
      ['阅读UV', formatInteger(values.readUv), '', marker('metrics.readUv')],
      ['搜索曝光UV', formatInteger(values.searchImpressionUv), '', marker('metrics.searchImpressionUv')],
      ['进店UV', formatInteger(values.storeVisitUv), '', marker('metrics.storeVisitUv')],
      ['进店率', formatPercent(derived.visitRate, 2), '', marker('derived.visitRate')],
      ['进店成本', formatMoney(derived.visitCost), '', marker('derived.visitCost')],
      ['加购率', formatPercent(derived.addCartRate, 2), '', marker('derived.addCartRate')],
      ['转化率', formatPercent(derived.conversionRate, 2), '', marker('derived.conversionRate')],
      ['成交UV', formatInteger(values.orderUv), '', marker('metrics.orderUv')],
      ['全店GMV', formatMoney(values.gmv), '', marker('metrics.gmv')],
      ['种草商品GMV', formatMoney(values.seededProductGmv), '', marker('metrics.seededProductGmv')],
      ['种草成交占比', formatPercent(derived.seededProductShare, 2), '', marker('derived.seededProductShare')],
      ['全店ROI', formatDecimal(derived.storeRoi, 2), '', marker('derived.storeRoi')],
      ['任务ROI', formatDecimal(derived.taskRoi, 2), '', marker('derived.taskRoi')],
      ['投流ROI', formatDecimal(derived.trafficRoi, 2), '', marker('derived.trafficRoi')],
    ], 'xhs-star-metrics');
  }

  function buildXhsStarUnitMetrics(unit) {
    const metrics = xhsObject(unit && unit.metrics);
    return '<dl class="xhs-unit-metrics"><div><dt>阅读UV</dt><dd>' + formatInteger(metrics.readUv) +
      '</dd></div><div><dt>搜索曝光UV</dt><dd>' + formatInteger(metrics.searchImpressionUv) +
      '</dd></div><div><dt>进店UV</dt><dd>' + formatInteger(metrics.storeVisitUv) +
      '</dd></div><div><dt>进店率</dt><dd>' + formatPercent(metrics.visitRate) +
      '</dd></div><div><dt>GMV</dt><dd>' + formatMoney(metrics.gmv) +
      '</dd></div><div><dt>种草商品GMV</dt><dd>' + formatMoney(metrics.seededProductGmv) + '</dd></div></dl>';
  }

  function buildXhsStarUnitCosts(costs) {
    const values = xhsObject(costs);
    return '<dl class="xhs-unit-costs"><div><dt>总花费</dt><dd>' + formatMoney(values.total) +
      '</dd></div><div><dt>达人花费</dt><dd>' + formatMoney(values.creator) +
      '</dd></div><div><dt>任务期内广告花费</dt><dd>' + formatMoney(values.adInTask) + '</dd></div></dl>';
  }

  function buildXhsStarNotes(order) {
    const notes = xhsArray(order && order.notes);
    if (!notes.length) return '<p class="xhs-empty-state">该订单暂无可联表的星河笔记。</p>';
    return '<div class="xhs-note-node-list"><h6>订单笔记 <span>' + notes.length + ' 篇</span></h6>' + notes.map((note) => {
      const title = escapeHtml(note && note.title || note && note.noteId || '未命名笔记');
      const noteUrl = xhsNoteDetailUrl(note);
      const titleMarkup = noteUrl
        ? '<a class="xhs-note-detail-link" href="' + escapeHtml(noteUrl) +
          '" target="_blank" rel="noopener noreferrer">' + title + '</a>'
        : title;
      return '<article class="xhs-note-node" data-xhs-star-note="' + escapeHtml(note && note.noteId || '') + '">' +
        '<header><div><span>笔记</span><h6>' + titleMarkup +
        '</h6><code>' + escapeHtml(note && note.noteId || '—') + '</code></div><b>' +
        escapeHtml(note && note.publishDate || '暂无发布日期') + '</b></header>' +
        buildXhsStarUnitCosts(note && note.costs) + buildXhsStarUnitMetrics(note) + '</article>';
    }).join('') + '</div>';
  }

  function xhsStarOrderPublicIdentity(order) {
    const verified = !order || order.businessIdentityVerified !== false;
    return {
      verified,
      publicId: verified ? order && order.id : order && order.reportOrderId,
      label: verified ? '任务' : '报表任务标识（未验证）',
    };
  }

  function buildXhsUnassignedNotes(star) {
    const notes = xhsArray(star && star.unassignedNotes);
    if (!notes.length) return '';
    const reasonLabel = (reason) => reason === 'ambiguous_order_relation'
      ? '存在多个候选订单，无法唯一归属'
      : '未找到已采集且可验证的订单关系';
    return '<section class="xhs-unassigned-notes" aria-labelledby="xhsUnassignedNotesTitle">' +
      '<div class="xhs-subsection-heading"><div><h4 id="xhsUnassignedNotesTitle">待归属笔记</h4>' +
      '<p>以下笔记未计入项目或订单成本合计；成本仅供核对，关系确认后才能向上汇总。</p></div>' +
      '<span>' + notes.length + ' 篇</span></div><div class="xhs-unassigned-note-list">' +
      notes.map((note) => {
        const candidateCount = xhsArray(note && note.candidateOrderIds).length;
        const title = escapeHtml(note && note.title || note && note.noteId || '未命名笔记');
        const noteUrl = xhsNoteDetailUrl(note);
        const titleMarkup = noteUrl
          ? '<a class="xhs-note-detail-link" href="' + escapeHtml(noteUrl) +
            '" target="_blank" rel="noopener noreferrer">' + title + '</a>'
          : title;
        return '<article class="xhs-note-node xhs-unassigned-note" data-xhs-star-note="' +
          escapeHtml(note && note.noteId || '') + '"><header><div><span>待归属笔记</span><h5>' +
          titleMarkup + '</h5><code>' +
          escapeHtml(note && note.noteId || '—') + '</code></div><b>未计入项目或订单成本合计</b></header>' +
          '<p>' + escapeHtml(reasonLabel(note && note.reason)) + ' · 候选订单 ' + candidateCount + ' 个</p>' +
          buildXhsStarUnitCosts(note && note.costs) + '</article>';
      }).join('') + '</div></section>';
  }

  function buildXhsProjectTree(star) {
    const projects = xhsArray(star.projects);
    const topLevelOrders = xhsArray(star.orders);
    const ordersForProject = (project) => {
      const projectKey = String(project && project.id || '');
      const merged = new Map();
      topLevelOrders.filter((order) => String(order && order.projectId || '') === projectKey)
        .forEach((order) => merged.set(String(order && order.id || ''), order));
      xhsArray(project && project.orders)
        .forEach((order) => merged.set(String(order && order.id || ''), order));
      return [...merged.values()];
    };
    const attachedOrderIds = new Set(projects.flatMap((project) => (
      ordersForProject(project).map((order) => String(order && order.id || ''))
    )));
    const unassignedOrders = topLevelOrders.filter((order) => (
      !attachedOrderIds.has(String(order && order.id || ''))
    ));
    const projectMarkup = projects.map((project) => {
      const orders = ordersForProject(project);
      const orderMarkup = orders.length ? orders.map((order) => {
        const identity = xhsStarOrderPublicIdentity(order);
        return '<article class="xhs-order-node' + (identity.verified ? '' : ' xhs-order-unverified') +
        '" data-xhs-star-task="' + escapeHtml(identity.publicId || '') +
        '" data-xhs-star-order="' + escapeHtml(identity.publicId || '') + '">' +
        '<header><div><span>' + escapeHtml(identity.label) + '</span><h5>' +
        escapeHtml(order && order.name || '未命名任务') +
        '</h5><code>' + escapeHtml(identity.publicId || '—') + '</code></div><b>' +
        escapeHtml(xhsStatusLabel(order && (order.orderStatus || order.status))) + '</b></header>' +
        '<p>' + escapeHtml([order && order.startDate, order && order.endDate].filter(Boolean).join(' 至 ') || '暂无投放日期') +
        (order && order.deliveryMode ? ' · ' + escapeHtml(order.deliveryMode) : '') + '</p>' +
        buildXhsStarUnitCosts(order && order.costs) + buildXhsStarUnitMetrics(order) + '</article>';
      }).join('') : '<p class="xhs-empty-state">该项目暂无任务数据。</p>';
      return '<article class="xhs-project-node" data-xhs-star-project="' + escapeHtml(project && project.id || '') + '">' +
        '<header><div><span>星河项目</span><h4>' + escapeHtml(project && project.name || '未命名项目') +
        '</h4><code>' + escapeHtml(project && project.id || '—') + '</code></div><b>' +
        escapeHtml(xhsStatusLabel(project && project.status)) + '</b></header>' +
        '<p>' + escapeHtml([project && project.startDate, project && project.endDate]
          .filter(Boolean).join(' 至 ') || '暂无投放日期') + '</p>' +
        buildXhsStarUnitCosts(project && project.costs) + buildXhsStarUnitMetrics(project) +
        '<div class="xhs-order-list"><h5>项目任务 <span>' + orders.length + ' 条</span></h5>' + orderMarkup + '</div></article>';
    }).join('');
    const unassignedMarkup = unassignedOrders.length
      ? '<article class="xhs-project-node xhs-unassigned-orders"><header><div><span>星河任务</span><h4>未关联项目的任务</h4></div></header><div class="xhs-order-list">' +
        unassignedOrders.map((order) => {
          const identity = xhsStarOrderPublicIdentity(order);
          return '<article class="xhs-order-node' + (identity.verified ? '' : ' xhs-order-unverified') +
          '" data-xhs-star-task="' + escapeHtml(identity.publicId || '') +
          '" data-xhs-star-order="' + escapeHtml(identity.publicId || '') +
          '"><header><div><span>' + escapeHtml(identity.label) + '</span><h5>' +
          escapeHtml(order && order.name || '未命名任务') + '</h5><code>' +
          escapeHtml(identity.publicId || '—') + '</code></div><b>' +
          escapeHtml(xhsStatusLabel(order && (order.orderStatus || order.status))) + '</b></header>' +
          '<p>' + escapeHtml([order && order.startDate, order && order.endDate]
            .filter(Boolean).join(' 至 ') || '暂无投放日期') +
          (order && order.deliveryMode ? ' · ' + escapeHtml(order.deliveryMode) : '') + '</p>' +
          buildXhsStarUnitCosts(order && order.costs) + buildXhsStarUnitMetrics(order) + '</article>';
        }).join('') +
        '</div></article>' : '';
    return '<div class="xhs-project-tree">' + (projectMarkup || unassignedMarkup
      ? projectMarkup + unassignedMarkup
      : '<p class="xhs-empty-state">当前日期范围暂无星河项目和任务。</p>') + '</div>';
  }

  function xhsStarOrders(star) {
    const safe = xhsObject(star);
    const orders = new Map();
    const remember = (order, projectId) => {
      const id = String(order && order.id || '');
      if (!id || orders.has(id)) return;
      orders.set(id, Object.assign({}, xhsObject(order), {
        projectId: String(projectId || order && order.projectId || ''),
      }));
    };
    xhsArray(safe.projects).forEach((project) => {
      xhsArray(project && project.orders).forEach((order) => remember(order, project && project.id));
    });
    xhsArray(safe.orders).forEach((order) => remember(order, order && order.projectId));
    return [...orders.values()];
  }

  function xhsStarFilterOptions(star, filters) {
    const safe = xhsObject(star);
    const projects = xhsArray(safe.projects).map((project) => ({
      id: String(project && project.id || ''),
      label: String(project && project.name || project && project.id || ''),
    })).filter((project) => project.id);
    const selectedProject = String(filters && filters.projectId || '');
    const tasks = xhsStarOrders(safe).filter((task) => (
      task.businessIdentityVerified !== false &&
      (!selectedProject || !task.projectId || task.projectId === selectedProject)
    )).map((task) => ({
      id: String(task.id),
      label: String(task.name || task.id),
      projectId: task.projectId,
    }));
    return {
      projects: projects.sort((left, right) => left.label.localeCompare(right.label, 'zh-CN')),
      tasks: tasks.sort((left, right) => left.label.localeCompare(right.label, 'zh-CN')),
    };
  }

  function xhsStarSelect(label, kind, value, choices, disabled) {
    const options = [{ id: '', label: '全部' }].concat(choices).map((choice) => (
      '<option value="' + escapeHtml(choice.id) + '"' +
      (choice.projectId ? ' data-xhs-star-project-id="' + escapeHtml(choice.projectId) + '"' : '') +
      (String(choice.id) === String(value || '') ? ' selected' : '') + '>' +
      escapeHtml(choice.label) + '</option>'
    )).join('');
    return '<label><span>' + escapeHtml(label) + '</span><select data-xhs-star-filter="' + kind +
      '" aria-label="' + escapeHtml(label) + '"' + (disabled ? ' disabled' : '') + '>' + options + '</select></label>';
  }

  function buildXhsStarSummaryControls(star, filters, staticExport) {
    const options = xhsStarFilterOptions(star, filters);
    return '<div class="xhs-control-grid xhs-star-controls">' +
      xhsStarSelect('按项目筛选', 'project', filters.projectId, options.projects, staticExport) +
      xhsStarSelect('按任务筛选', 'task', filters.taskId, options.tasks, staticExport) +
      '</div>';
  }

  function xhsStarSummaryCells(unit) {
    const metrics = xhsObject(unit && unit.metrics);
    const costs = xhsObject(unit && unit.costs);
    const derived = xhsStarDerivedMetrics(metrics, costs);
    return '<td>' + formatMoney(costs.total) + '</td><td>' + formatMoney(costs.creator) +
      '</td><td>' + formatMoney(costs.adInTask) + '</td><td>' + formatInteger(metrics.readUv) +
      '</td><td>' + formatInteger(metrics.searchImpressionUv) + '</td><td>' +
      formatInteger(metrics.storeVisitUv) + '</td><td>' + formatPercent(derived.visitRate, 2) +
      '</td><td>' + formatMoney(derived.visitCost) + '</td><td>' +
      formatPercent(derived.addCartRate, 2) + '</td><td>' + formatPercent(derived.conversionRate, 2) +
      '</td><td>' + formatInteger(metrics.orderUv) + '</td><td>' + formatMoney(metrics.gmv) +
      '</td><td>' + formatMoney(metrics.seededProductGmv) + '</td><td>' +
      formatPercent(derived.seededProductShare, 2) + '</td><td>' + formatDecimal(derived.storeRoi, 2) +
      '</td><td>' + formatDecimal(derived.taskRoi, 2) + '</td><td>' +
      formatDecimal(derived.trafficRoi, 2) + '</td>';
  }

  function xhsStarDetailToggle(kind, expanded, count, staticExport, interactiveExport) {
    const detailId = kind === 'project' ? 'xhsStarProjectReport' : 'xhsStarTaskReport';
    const countLabel = kind === 'project' ? '个项目' : '个任务';
    return '<button type="button" class="xhs-star-detail-toggle" data-xhs-star-toggle="' + kind +
      '" aria-expanded="' + String(expanded) + '" aria-controls="' + detailId + '"' +
      (staticExport && !interactiveExport ? ' disabled aria-disabled="true"' : '') + '>' +
      (expanded ? '收起报表' : '查看更多') + '<span>' + formatInteger(count) + ' ' + countLabel +
      '</span></button>';
  }

  function buildXhsProjectSummary(star, filters, staticExport, expanded, interactiveExport) {
    const safe = xhsObject(star);
    const detailExpanded = staticExport ? !interactiveExport : expanded !== false;
    const selectedProject = String(filters && filters.projectId || '');
    const selectedTask = String(filters && filters.taskId || '');
    const orders = xhsStarOrders(safe);
    const taskProjectId = selectedTask
      ? String(xhsObject(orders.find((order) => String(order.id) === selectedTask)).projectId || '')
      : '';
    const rows = xhsArray(safe.projects).filter((project) => {
      const id = String(project && project.id || '');
      return (!selectedProject || id === selectedProject) && (!selectedTask || id === taskProjectId);
    });
    const displayRows = rows.map((project) => {
      const id = String(project && project.id || '');
      const projectTasks = orders.filter((order) => (
        String(order.projectId || '') === id && order.businessIdentityVerified !== false
      ));
      const taskCosts = xhsStarAvailableCosts(projectTasks);
      return {
        project: Object.assign({}, xhsObject(project), { costs: taskCosts }),
        taskCount: projectTasks.length,
      };
    });
    const tableRows = displayRows.map(({ project, taskCount }) => {
      const id = String(project && project.id || '');
      return '<tr data-xhs-star-project="' + escapeHtml(id) + '" data-xhs-star-project-id="' +
        escapeHtml(id) + '" data-xhs-star-task-count="' + taskCount + '" data-xhs-star-values="' +
        escapeHtml(JSON.stringify({ costs: project.costs, metrics: project.metrics })) + '"><th scope="row"><strong>' +
        escapeHtml(project && project.name || id || '未命名项目') + '</strong><small>' +
        escapeHtml(id || '—') + '</small></th><td>' + escapeHtml(xhsStatusLabel(project && project.status)) +
        '</td><td>' + formatInteger(taskCount) + '</td>' + xhsStarSummaryCells(project) + '</tr>';
    }).join('');
    const projectUnits = displayRows.map((row) => row.project);
    // Some Star projects legitimately return no native report row for the selected
    // range. Keep those project rows unknown, but do not let them erase metrics
    // returned by the other projects. Rates and costs are derived again from the
    // available project-level quantities below.
    const total = xhsStarAggregateUnits(projectUnits, { available: true });
    const totalUnit = { costs: total.costs, metrics: total.metrics };
    const totalTaskCount = displayRows.reduce((sum, row) => sum + row.taskCount, 0);
    const totalRow = displayRows.length
      ? '<tr class="xhs-total-row" data-xhs-star-total><th colspan="3" scope="row">筛选后汇总</th>' +
        xhsStarSummaryCells(totalUnit) + '</tr>' : '';
    const emptyRow = displayRows.length
      ? '' : '<tr data-xhs-star-empty><td colspan="20">当前筛选条件暂无星河项目汇总。</td></tr>';
    return xhsKpiMarkup([
      ['项目数', formatInteger(displayRows.length), '', interactiveExport ? 'star.project.count' : ''],
      ['任务数', formatInteger(totalTaskCount), '', interactiveExport ? 'star.project.taskCount' : ''],
    ], 'xhs-star-project-metrics') +
      xhsStarMetricCards(total.metrics, total.costs, {
        storeRoi: total.storeRoi,
        taskRoi: total.taskRoi,
        trafficRoi: total.trafficRoi,
      }, interactiveExport ? 'star.project' : '') + xhsStarDetailToggle('project', detailExpanded, displayRows.length, staticExport, interactiveExport) +
      '<div class="xhs-star-detail-report" id="xhsStarProjectReport"' +
      (detailExpanded ? '' : ' hidden') + '>' + buildXhsStarSummaryControls(safe, filters, staticExport) +
      (interactiveExport ? '<p class="xhs-filter-status" role="status" aria-live="polite" data-xhs-export-filter-status="star-project"></p>' : '') +
      '<div class="report-table-block xhs-wide-table"><table><thead><tr><th>项目</th><th>状态</th><th>任务数</th>' +
      '<th>总花费</th><th>达人花费</th><th>任务期内广告花费</th><th>阅读UV</th>' +
      '<th>搜索曝光UV</th><th>进店UV</th><th>进店率</th><th>进店成本</th>' +
      '<th>加购率</th><th>转化率</th><th>成交UV</th><th>全店GMV</th><th>种草商品GMV</th>' +
      '<th>种草成交占比</th><th>全店ROI</th><th>任务ROI</th><th>投流ROI</th>' +
      '</tr></thead><tbody>' + totalRow + tableRows + emptyRow + '</tbody></table></div></div>';
  }

  function buildXhsTaskSummary(star, filters, staticExport, expanded, interactiveExport) {
    const safe = xhsObject(star);
    const detailExpanded = staticExport ? !interactiveExport : expanded !== false;
    const selectedProject = String(filters && filters.projectId || '');
    const selectedTask = String(filters && filters.taskId || '');
    const projectNames = new Map(xhsArray(safe.projects).map((project) => [
      String(project && project.id || ''), String(project && project.name || project && project.id || ''),
    ]));
    const rows = xhsStarOrders(safe).filter((task) => (
      task.businessIdentityVerified !== false &&
      (!selectedProject || String(task.projectId || '') === selectedProject) &&
      (!selectedTask || String(task.id || '') === selectedTask)
    ));
    const tableRows = rows.map((task) => {
      const identity = xhsStarOrderPublicIdentity(task);
      const projectId = String(task.projectId || '');
      return '<tr data-xhs-star-task="' + escapeHtml(identity.publicId || '') + '" data-xhs-star-project-id="' +
        escapeHtml(projectId) + '" data-xhs-star-values="' +
        escapeHtml(JSON.stringify({ costs: task.costs, metrics: task.metrics })) + '"><th scope="row"><strong>' +
        escapeHtml(task.name || '未命名任务') + '</strong><small>' + escapeHtml(identity.publicId || '—') +
        (identity.verified ? '' : '<em>' + escapeHtml(identity.label) + '</em>') +
        '</small></th><td>' + escapeHtml(projectNames.get(projectId) || (projectId || '未关联项目')) +
        '</td><td>' + escapeHtml(xhsStatusLabel(task.orderStatus || task.status)) + '</td><td>' +
        escapeHtml([task.startDate, task.endDate].filter(Boolean).join(' 至 ') || '—') + '</td>' +
        xhsStarSummaryCells(task) + '</tr>';
    }).join('');
    const total = xhsStarAggregateUnits(rows.filter((task) => task.businessIdentityVerified !== false));
    const totalUnit = { costs: total.costs, metrics: total.metrics };
    const totalRow = rows.length
      ? '<tr class="xhs-total-row" data-xhs-star-total><th colspan="4" scope="row">筛选后汇总</th>' +
        xhsStarSummaryCells(totalUnit) + '</tr>' : '';
    const emptyRow = rows.length
      ? '' : '<tr data-xhs-star-empty><td colspan="21">当前筛选条件暂无星河任务汇总。</td></tr>';
    return xhsStarDetailToggle('task', detailExpanded, rows.length, staticExport, interactiveExport) +
      '<div class="xhs-star-detail-report" id="xhsStarTaskReport"' +
      (detailExpanded ? '' : ' hidden') + '>' + buildXhsStarSummaryControls(safe, filters, staticExport) +
      (interactiveExport ? '<p class="xhs-filter-status" role="status" aria-live="polite" data-xhs-export-filter-status="star-task"></p>' : '') +
      '<div class="report-table-block xhs-wide-table"><table><thead><tr><th>任务</th><th>项目</th><th>状态</th>' +
      '<th>任务周期</th><th>总花费</th><th>达人花费</th><th>任务期内广告花费</th><th>阅读UV</th>' +
      '<th>搜索曝光UV</th><th>进店UV</th><th>进店率</th><th>进店成本</th>' +
      '<th>加购率</th><th>转化率</th><th>成交UV</th><th>全店GMV</th><th>种草商品GMV</th>' +
      '<th>种草成交占比</th><th>全店ROI</th><th>任务ROI</th><th>投流ROI</th>' +
      '</tr></thead><tbody>' + totalRow + tableRows + emptyRow + '</tbody></table></div></div>';
  }

  function xhsPeriodCreatorSpend(costs, includedInPeriod) {
    if (xhsHasOwn(costs, 'periodCreator')) return costs.periodCreator;
    if (includedInPeriod === false) return 0;
    if (includedInPeriod !== true) return null;
    const cooperation = asNumber(costs.cooperation);
    const platformFee = asNumber(costs.platformFee);
    return cooperation === null || platformFee === null ? null : cooperation + platformFee;
  }

  function xhsCreatorTotalSpend(costs, includedInPeriod) {
    if (xhsHasOwn(costs, 'creatorTotal')) return costs.creatorTotal;
    const cooperation = asNumber(costs.cooperation);
    const platformFee = asNumber(costs.platformFee);
    if (cooperation !== null && platformFee !== null) return cooperation + platformFee;
    if (includedInPeriod === true && xhsHasOwn(costs, 'periodCreator')) return costs.periodCreator;
    return includedInPeriod === false ? null : xhsPeriodCreatorSpend(costs, includedInPeriod);
  }

  function xhsNoteTaskSpend(note, kind) {
    const juguang = xhsObject(note && note.juguang);
    const bucket = xhsObject(juguang[kind]);
    if (xhsHasOwn(bucket, 'spend')) return asNumber(bucket.spend);
    return null;
  }

  function xhsNoteOutsideSpend(note, completeAlignment) {
    const juguang = xhsObject(note && note.juguang);
    const explicit = xhsObject(juguang.outsideTask);
    if (xhsHasOwn(explicit, 'spend')) return asNumber(explicit.spend);
    const outsideKeys = new Set(['out_of_task', 'outside_task', 'no_task']);
    const buckets = xhsArray(juguang.taskStatuses).filter((bucket) => (
      outsideKeys.has(String(bucket && bucket.key || bucket && bucket.taskStatus || ''))
    ));
    if (!buckets.length) return completeAlignment ? 0 : null;
    let total = 0;
    for (const bucket of buckets) {
      const spend = asNumber(bucket && bucket.spend);
      if (spend === null) return null;
      total += spend;
    }
    return total;
  }

  function xhsNoteCostFacts(note) {
    const pgy = xhsObject(note && note.pgy);
    const costs = xhsObject(note && note.costs);
    const pgyCoverage = String(pgy.coverage || '');
    const pgyCompleteEnough = !['partial', 'unavailable'].includes(pgyCoverage);
    const includedInPeriod = typeof pgy.includedInPeriod === 'boolean'
      ? pgy.includedInPeriod : null;
    const creator = pgyCompleteEnough
      ? asNumber(xhsCreatorTotalSpend(costs, includedInPeriod))
      : null;
    const periodCreator = pgyCompleteEnough
      ? asNumber(xhsPeriodCreatorSpend(costs, includedInPeriod))
      : null;
    const juguang = xhsObject(note && note.juguang);
    const juguangCoverage = String(juguang.coverage || '');
    const juguangCompleteEnough = !['partial', 'unavailable'].includes(juguangCoverage);
    const alignmentCoverage = String(juguang.alignmentCoverage || '');
    const alignmentCompleteEnough = juguangCompleteEnough &&
      !['partial', 'unavailable'].includes(alignmentCoverage);
    const totalBucket = xhsObject(juguang.total);
    const allJuguang = juguangCompleteEnough
      ? (xhsHasOwn(totalBucket, 'spend')
        ? asNumber(totalBucket.spend) : asNumber(costs.juguang))
      : null;
    const inTaskJuguang = alignmentCompleteEnough ? xhsNoteTaskSpend(note, 'inTask') : null;
    const outsideTaskJuguang = alignmentCompleteEnough
      ? xhsNoteOutsideSpend(note, alignmentCoverage === 'complete')
      : null;
    const total = creator === null || allJuguang === null ? null : creator + allJuguang;
    const periodTotal = periodCreator === null || inTaskJuguang === null
      ? null : periodCreator + inTaskJuguang;
    const storeVisitUv = asNumber(xhsObject(note && note.star).metrics &&
      xhsObject(note && note.star).metrics.storeVisitUv);
    return {
      creator,
      periodCreator,
      allJuguang,
      total,
      periodTotal,
      inTaskJuguang,
      outsideTaskJuguang,
      visitCost: divide(periodTotal, storeVisitUv),
    };
  }

  function xhsNoteFilterOptions(analysis, notes, filters) {
    const star = xhsObject(analysis && analysis.star);
    const projects = new Map();
    const tasks = new Map();
    const spus = new Set();
    const rememberTask = (task, projectId) => {
      if (task && task.businessIdentityVerified === false) return;
      const id = String(task && task.id || '');
      if (!id) return;
      tasks.set(id, {
        id,
        label: String(task && task.name || id),
        projectId: String(projectId || task && task.projectId || ''),
      });
    };
    xhsArray(star.projects).forEach((project) => {
      const id = String(project && project.id || '');
      if (id) projects.set(id, String(project && project.name || id));
      xhsArray(project && project.orders).forEach((task) => rememberTask(task, id));
    });
    xhsArray(star.orders).forEach((task) => rememberTask(task, task && task.projectId));
    notes.forEach((note) => {
      const task = xhsObject(note && note.task);
      xhsArray(task.projectIds).forEach((id) => {
        const key = String(id || '');
        if (key && !projects.has(key)) projects.set(key, key);
      });
      xhsArray(task.orderIds).forEach((id) => {
        const key = String(id || '');
        if (key && !tasks.has(key)) tasks.set(key, { id: key, label: key, projectId: '' });
      });
      const spuName = String(xhsObject(note && note.pgy).spuName || '');
      if (spuName) spus.add(spuName);
    });
    const selectedProject = String(filters.projectId || '');
    return {
      projects: [...projects].map(([id, label]) => ({ id, label }))
        .sort((left, right) => left.label.localeCompare(right.label, 'zh-CN')),
      tasks: [...tasks.values()].filter((task) => (
        !selectedProject || !task.projectId || task.projectId === selectedProject
      )).sort((left, right) => left.label.localeCompare(right.label, 'zh-CN')),
      spus: [...spus].sort((left, right) => left.localeCompare(right, 'zh-CN'))
        .map((name) => ({ id: name, label: name })),
    };
  }

  function xhsNoteSelect(label, attribute, value, choices, disabled) {
    const options = [{ id: '', label: '全部' }].concat(choices).map((choice) => (
      '<option value="' + escapeHtml(choice.id) + '"' +
      (choice.projectId ? ' data-xhs-note-project-id="' + escapeHtml(choice.projectId) + '"' : '') +
      (String(choice.id) === String(value || '') ? ' selected' : '') + '>' +
      escapeHtml(choice.label) + '</option>'
    )).join('');
    return '<label><span>' + escapeHtml(label) + '</span><select ' + attribute +
      ' aria-label="' + escapeHtml(label) + '"' + (disabled ? ' disabled' : '') + '>' + options + '</select></label>';
  }

  function xhsNoteDetailUrl(note) {
    const source = xhsObject(note);
    const noteId = String(source.noteId || '').trim();
    const explicit = String(source.noteUrl || '').trim();
    const contract = window.XhsContract;
    if (contract && typeof contract.sanitizeOfficialNoteUrl === 'function') {
      const official = contract.sanitizeOfficialNoteUrl(explicit, noteId);
      if (official) return official;
    }
    if (explicit) {
      try {
        const url = new URL(explicit);
        const match = url.pathname.match(/^\/explore\/([^/]+)\/?$/i);
        const pathNoteId = match ? decodeURIComponent(match[1]) : '';
        const keys = [...url.searchParams.keys()];
        const token = String(url.searchParams.get('xsec_token') || '').trim();
        if (url.protocol === 'https:' && url.hostname.toLowerCase() === 'www.xiaohongshu.com' &&
            !url.username && !url.password && !url.hash && noteId && pathNoteId === noteId &&
            token.length >= 8 && url.searchParams.get('xsec_source') === 'pc_pgyexport' &&
            keys.length === 2 && keys.includes('xsec_token') && keys.includes('xsec_source')) {
          return explicit;
        }
      } catch (error) {
        // Fail closed. A bare /explore/{noteId} URL is redirected by Xiaohongshu
        // desktop web to its 404/QR page; only the PGY-exported signed URL is usable.
      }
    }
    return '';
  }

  function buildXhsPgyLinkCoverageNotice(view) {
    if (!view || !view.factsAvailable) return '';
    const facts = xhsArray(view.summary && view.summary.facts);
    if (!facts.length) return '';
    const usable = facts.filter((fact) => Boolean(xhsNoteDetailUrl(fact))).length;
    if (usable === facts.length) return '';
    const missing = facts.length - usable;
    return '<p class="xhs-inline-warning" role="alert" data-xhs-pgy-link-coverage>' +
      '笔记链接仅 ' + formatInteger(usable) + ' / ' + formatInteger(facts.length) +
      ' 可用，缺少 ' + formatInteger(missing) + ' 条蒲公英官方导出签名链接。' +
      '请重载扩展后重新取数；旧归档不能只凭笔记 ID 补出可浏览链接。</p>';
  }

  function buildXhsNotesTable(analysis, options) {
    const view = xhsObject(options);
    const filters = Object.assign({ projectId: '', taskId: '', spuName: '', from: '', to: '' }, xhsObject(view.filters));
    const notes = xhsArray(analysis.notes);
    const filtered = notes.filter((note) => {
      const task = xhsObject(note && note.task);
      const projectIds = xhsArray(task.projectIds).map(String);
      const taskIds = xhsArray(task.orderIds).map(String);
      const publishDate = String(note && note.publishDate || '');
      const spuName = String(xhsObject(note && note.pgy).spuName || '');
      return (!filters.projectId || projectIds.includes(String(filters.projectId))) &&
        (!filters.taskId || taskIds.includes(String(filters.taskId))) &&
        (!filters.spuName || spuName === String(filters.spuName)) &&
        (!filters.from || Boolean(publishDate) && publishDate >= String(filters.from)) &&
        (!filters.to || Boolean(publishDate) && publishDate <= String(filters.to));
    }).map((note, index) => ({ note, index, facts: xhsNoteCostFacts(note) }))
      .sort((left, right) => {
        const leftSpend = left.facts.total;
        const rightSpend = right.facts.total;
        if (leftSpend === null && rightSpend !== null) return 1;
        if (leftSpend !== null && rightSpend === null) return -1;
        if (leftSpend !== rightSpend) return Number(rightSpend || 0) - Number(leftSpend || 0);
        return left.index - right.index;
      });
    const expandedView = view.expanded === true;
    const interactiveExport = view.interactiveExport === true;
    const visible = filtered.slice(0, expandedView ? filtered.length : 20);
    const allRanked = notes.map((note, index) => ({ note, index, facts: xhsNoteCostFacts(note) }))
      .sort((left, right) => {
        const leftSpend = left.facts.total;
        const rightSpend = right.facts.total;
        if (leftSpend === null && rightSpend !== null) return 1;
        if (leftSpend !== null && rightSpend === null) return -1;
        if (leftSpend !== rightSpend) return Number(rightSpend || 0) - Number(leftSpend || 0);
        return left.index - right.index;
      });
    // The standalone export must retain every hydrated note. Its runtime applies
    // the initial controls after load, so exporting a filtered online view never
    // makes the other projects, tasks, SPUs, or dates impossible to select.
    const rendered = interactiveExport ? allRanked : visible;
    const filterOptions = xhsNoteFilterOptions(analysis, notes,
      interactiveExport ? Object.assign({}, filters, { projectId: '' }) : filters);
    const disabled = view.staticView === true && !interactiveExport;
    const controls = '<div class="xhs-control-grid xhs-note-controls">' +
      xhsNoteSelect('按项目筛选', 'data-xhs-note-filter="project"', filters.projectId, filterOptions.projects, disabled) +
      xhsNoteSelect('按任务筛选', 'data-xhs-note-filter="task"', filters.taskId, filterOptions.tasks, disabled) +
      xhsNoteSelect('按 SPU 筛选', 'data-xhs-note-filter="spu"', filters.spuName, filterOptions.spus, disabled) +
      '<label><span>发布日期从</span><input type="date" data-xhs-note-date="from" aria-label="发布日期从" value="' +
      escapeHtml(filters.from) + '"' + (disabled ? ' disabled' : '') + '></label>' +
      '<label><span>发布日期至</span><input type="date" data-xhs-note-date="to" aria-label="发布日期至" value="' +
      escapeHtml(filters.to) + '"' + (disabled ? ' disabled' : '') + '></label></div>';
    const rows = rendered.length ? rendered.map(({ note, facts }, renderedIndex) => {
      const pgy = xhsObject(note && note.pgy);
      const pgyMetrics = xhsObject(pgy.metrics);
      const star = xhsObject(note && note.star);
      const starMetrics = xhsObject(star.metrics);
      const results = xhsObject(note && note.results);
      const seededProductGmv = xhsFirstValue(starMetrics.seededProductGmv, results.starTaskGmv);
      const noteDerived = xhsStarDerivedMetrics(
        Object.assign({}, starMetrics, { seededProductGmv }),
        { total: facts.periodTotal, adInTask: facts.inTaskJuguang },
        xhsHasOwn(results, 'starTaskRoi') && starMetrics.seededProductGmv == null
          ? { taskRoi: results.starTaskRoi } : null
      );
      const included = typeof pgy.includedInPeriod === 'boolean' ? pgy.includedInPeriod : null;
      const includedLabel = included === true
        ? '本期计入'
        : included === false
          ? '期外（达人费仍计入总花费）'
          : '历史口径';
      const task = xhsObject(note && note.task);
      const noteUrl = xhsNoteDetailUrl(note);
      const title = escapeHtml(note && note.title || '未命名笔记');
      const titleMarkup = noteUrl
        ? '<a class="xhs-note-detail-link" href="' + escapeHtml(noteUrl) +
          '" target="_blank" rel="noopener noreferrer">' + title + '</a>'
        : title;
      const exportOverflow = interactiveExport && renderedIndex >= 20
        ? ' hidden data-xhs-export-note-overflow'
        : '';
      const exportValues = interactiveExport ? escapeHtml(JSON.stringify({
        creator: facts.creator,
        allJuguang: facts.allJuguang,
        total: facts.total,
        periodTotal: facts.periodTotal,
        inTaskJuguang: facts.inTaskJuguang,
        outsideTaskJuguang: facts.outsideTaskJuguang,
        pgyImpressions: pgyMetrics.impressions,
        pgyReads: pgyMetrics.reads,
        pgyInteractions: pgyMetrics.interactions,
        starReadUv: starMetrics.readUv,
        storeVisitUv: starMetrics.storeVisitUv,
        cartUv: starMetrics.cartUv,
        orderUv: starMetrics.orderUv,
        storeGmv: starMetrics.gmv,
        seededProductGmv,
      })) : '';
      return '<tr' + exportOverflow + (interactiveExport ? ' data-xhs-export-note-row data-xhs-note-values="' +
        exportValues + '"' : '') + ' data-xhs-note-id="' + escapeHtml(note && note.noteId || '') +
        '" data-xhs-note-project="' + escapeHtml(xhsArray(task.projectIds).join(',')) +
        '" data-xhs-note-task="' + escapeHtml(xhsArray(task.orderIds).join(',')) +
        '" data-xhs-note-spu="' + escapeHtml(pgy.spuName || '') +
        '" data-xhs-note-publish-date="' + escapeHtml(note && note.publishDate || '') +
        '" data-pgy-included-in-period="' + (included === null ? 'unknown' : String(included)) + '"><td>' +
        escapeHtml(includedLabel) + '</td><td>' + escapeHtml(note && note.publishDate || '—') + '</td><td><strong>' +
        titleMarkup + '</strong><small>' + escapeHtml(note && note.noteId || '—') +
        '</small></td><td>' + escapeHtml(pgy.spuName || '—') + '</td><td>' + formatMoney(facts.creator) + '</td><td>' + formatMoney(facts.allJuguang) +
        '</td><td>' + formatMoney(facts.total) + '</td><td>' + formatMoney(facts.periodTotal) + '</td><td>' +
        formatMoney(facts.outsideTaskJuguang) + '</td><td>' + formatMoney(facts.visitCost) + '</td><td>' +
        formatInteger(pgyMetrics.impressions) + '</td><td>' + formatInteger(pgyMetrics.reads) + '</td><td>' +
        formatInteger(pgyMetrics.interactions) + '</td><td>' + formatInteger(starMetrics.readUv) + '</td><td>' +
        formatInteger(starMetrics.storeVisitUv) + '</td><td>' + formatPercent(noteDerived.visitRate, 2) +
        '</td><td>' + formatPercent(noteDerived.addCartRate, 2) + '</td><td>' +
        formatPercent(noteDerived.conversionRate, 2) + '</td><td>' + formatInteger(starMetrics.orderUv) +
        '</td><td>' + formatMoney(starMetrics.gmv) + '</td><td>' + formatMoney(seededProductGmv) +
        '</td><td>' + formatPercent(noteDerived.seededProductShare, 2) + '</td><td>' +
        formatDecimal(noteDerived.storeRoi, 2) + '</td><td>' + formatDecimal(noteDerived.taskRoi, 2) +
        '</td><td>' + formatDecimal(noteDerived.trafficRoi, 2) + '</td></tr>';
    }).join('') : '<tr><td colspan="25">当前筛选条件暂无星河数据的笔记。</td></tr>';
    const totals = {
      creator: xhsSumKnown(filtered, (item) => item.facts.creator),
      allJuguang: xhsSumKnown(filtered, (item) => item.facts.allJuguang),
      total: xhsSumKnown(filtered, (item) => item.facts.total),
      periodTotal: xhsSumKnown(filtered, (item) => item.facts.periodTotal),
      inTaskJuguang: xhsSumKnown(filtered, (item) => item.facts.inTaskJuguang),
      outsideTaskJuguang: xhsSumKnown(filtered, (item) => item.facts.outsideTaskJuguang),
      pgyImpressions: xhsSumKnown(filtered, (item) => xhsObject(item.note && item.note.pgy).metrics &&
        xhsObject(item.note && item.note.pgy).metrics.impressions),
      pgyReads: xhsSumKnown(filtered, (item) => xhsObject(item.note && item.note.pgy).metrics &&
        xhsObject(item.note && item.note.pgy).metrics.reads),
      pgyInteractions: xhsSumKnown(filtered, (item) => xhsObject(item.note && item.note.pgy).metrics &&
        xhsObject(item.note && item.note.pgy).metrics.interactions),
      starReadUv: xhsSumKnown(filtered, (item) => xhsObject(item.note && item.note.star).metrics &&
        xhsObject(item.note && item.note.star).metrics.readUv),
      storeVisitUv: xhsSumKnown(filtered, (item) => xhsObject(item.note && item.note.star).metrics &&
        xhsObject(item.note && item.note.star).metrics.storeVisitUv),
      cartUv: xhsSumKnown(filtered, (item) => xhsObject(item.note && item.note.star).metrics &&
        xhsObject(item.note && item.note.star).metrics.cartUv),
      orderUv: xhsSumKnown(filtered, (item) => xhsObject(item.note && item.note.star).metrics &&
        xhsObject(item.note && item.note.star).metrics.orderUv),
      storeGmv: xhsSumKnown(filtered, (item) => xhsObject(item.note && item.note.star).metrics &&
        xhsObject(item.note && item.note.star).metrics.gmv),
      seededProductGmv: xhsSumKnown(filtered, (item) => xhsFirstValue(
        xhsObject(item.note && item.note.star).metrics &&
          xhsObject(item.note && item.note.star).metrics.seededProductGmv,
        xhsObject(item.note && item.note.results).starTaskGmv
      )),
    };
    const totalDerived = xhsStarDerivedMetrics({
      readUv: totals.starReadUv,
      storeVisitUv: totals.storeVisitUv,
      cartUv: totals.cartUv,
      orderUv: totals.orderUv,
      gmv: totals.storeGmv,
      seededProductGmv: totals.seededProductGmv,
    }, { total: totals.periodTotal, adInTask: totals.inTaskJuguang });
    const totalCell = (key, value) => '<td data-xhs-note-total-value="' + key + '">' + value + '</td>';
    const totalRow = filtered.length || interactiveExport
      ? '<tr class="xhs-total-row" data-xhs-note-total><th colspan="4" scope="row">筛选后汇总</th>' +
        totalCell('creator', formatMoney(totals.creator)) +
        totalCell('allJuguang', formatMoney(totals.allJuguang)) +
        totalCell('total', formatMoney(totals.total)) +
        totalCell('periodTotal', formatMoney(totals.periodTotal)) +
        totalCell('outsideTaskJuguang', formatMoney(totals.outsideTaskJuguang)) +
        totalCell('visitCost', formatMoney(totalDerived.visitCost)) +
        totalCell('pgyImpressions', formatInteger(totals.pgyImpressions)) +
        totalCell('pgyReads', formatInteger(totals.pgyReads)) +
        totalCell('pgyInteractions', formatInteger(totals.pgyInteractions)) +
        totalCell('starReadUv', formatInteger(totals.starReadUv)) +
        totalCell('storeVisitUv', formatInteger(totals.storeVisitUv)) +
        totalCell('visitRate', formatPercent(totalDerived.visitRate, 2)) +
        totalCell('addCartRate', formatPercent(totalDerived.addCartRate, 2)) +
        totalCell('conversionRate', formatPercent(totalDerived.conversionRate, 2)) +
        totalCell('orderUv', formatInteger(totals.orderUv)) +
        totalCell('storeGmv', formatMoney(totals.storeGmv)) +
        totalCell('seededProductGmv', formatMoney(totals.seededProductGmv)) +
        totalCell('seededProductShare', formatPercent(totalDerived.seededProductShare, 2)) +
        totalCell('storeRoi', formatDecimal(totalDerived.storeRoi, 2)) +
        totalCell('taskRoi', formatDecimal(totalDerived.taskRoi, 2)) +
        totalCell('trafficRoi', formatDecimal(totalDerived.trafficRoi, 2)) + '</tr>' : '';
    const toggle = (interactiveExport ? rendered.length : filtered.length) > 20
      ? '<button type="button" data-xhs-note-toggle aria-expanded="' + String(expandedView) +
        '" aria-controls="xhsNoteFullPathTable"' +
        (disabled && !interactiveExport ? ' disabled' : '') + '>' + (expandedView ? '收起' : '查看更多') + '</button>' : '';
    return controls + (interactiveExport
      ? '<p class="xhs-filter-status" role="status" aria-live="polite" data-xhs-export-filter-status="notes"></p>'
      : '') + '<div class="report-table-block xhs-wide-table"><div class="xhs-note-browser-summary"' +
      ' data-xhs-note-visible-count="' + visible.length + '" data-xhs-note-total-count="' + filtered.length + '">显示 ' +
      visible.length + ' / ' + filtered.length + toggle + '</div><table id="xhsNoteFullPathTable"><thead><tr>' +
      '<th>蒲公英计入本期</th><th>发布日期</th>' +
      '<th>笔记</th><th>SPU名称</th><th>达人花费</th><th>全部聚光</th><th>总花费</th><th>任务期内花费</th>' +
      '<th>任务期外花费</th><th>进店成本</th><th>蒲公英曝光</th>' +
      '<th>蒲公英阅读</th><th>蒲公英互动</th><th>星河阅读UV</th><th>星河进店UV</th>' +
      '<th>进店率</th><th>加购率</th><th>转化率</th><th>成交UV</th><th>全店GMV</th>' +
      '<th>种草商品GMV（任务GMV）</th><th>种草成交占比</th><th>全店ROI</th><th>任务ROI</th><th>投流ROI</th>' +
      '</tr></thead><tbody>' + totalRow +
      (interactiveExport ? '<tr hidden data-xhs-export-note-empty><td colspan="25">当前筛选条件暂无星河数据的笔记。</td></tr>' : '') +
      rows + '</tbody></table></div>';
  }

  function buildXhsMatchedCosts(star) {
    const matching = xhsObject(star && star.costMatching);
    if (matching.schemaVersion !== 1) return '';
    const store = xhsObject(matching.store);
    const rows = (values, label) => xhsArray(values).map(value => {
      const pending = Number(value.unallocatedNoteCount) || 0;
      const state = value.coverage === 'complete' && !pending ? '匹配完整' : '部分匹配';
      return '<tr><td>' + escapeHtml(label) + '</td><td>' + escapeHtml(value.name || value.title || value.id || value.noteId || '') +
        '</td><td>' + formatMoney(value.creator) + '</td><td>' + formatMoney(value.advertising) +
        '</td><td>' + formatMoney(value.total) + '</td><td>' + escapeHtml(state) +
        (pending ? '；' + formatInteger(pending) + ' 篇待分配' : '') +
        (value.businessIdentityVerified === false ? '；仅报表关系，非已验证业务订单' : '') + '</td></tr>';
    }).join('');
    const table = (values, label) => '<div class="report-table-block"><table><thead><tr><th>层级</th><th>名称 / ID</th>' +
      '<th>已匹配达人花费</th><th>已匹配期内广告花费</th><th>已匹配合计</th><th>覆盖情况</th></tr></thead><tbody>' +
      rows(values, label) + '</tbody></table></div>';
    return '<section class="xhs-star-summary" data-xhs-cost-matching><h4>笔记匹配成本</h4>' +
      '<p>按笔记 ID 匹配蒲公英合作费＋平台费（不因发布日期在期外而清零），以及所选统计期内聚光花费；逐级归属到订单、项目和全店，不均摊、不重复计费。</p>' +
      '<p>以下为已匹配金额，' + (store.coverage === 'complete' ? '源数据匹配完整。' : '缺采或未匹配部分仍待补齐，不代表完整总成本，也不据此计算正式 ROI。') +
      '待分配到订单：' + formatMoney(xhsObject(matching.unassignedOrders).total) +
      '；待分配到项目：' + formatMoney(xhsObject(matching.unassignedProjects).total) + '（已包含在全店匹配金额内）。</p>' +
      table([Object.assign({ name: '全店星河笔记去重汇总' }, store)], '全店') +
      '<details><summary>项目匹配花费</summary>' + table(matching.projects, '项目') + '</details>' +
      '<details><summary>订单匹配花费</summary>' + table(matching.orders, '订单') + '</details>' +
      '<details><summary>笔记匹配花费</summary>' + table(matching.notes, '笔记') + '</details></section>';
  }

  function buildXhsMarkup(options) {
    const staticExport = Boolean(options && options.staticExport);
    const interactiveExport = staticExport && Boolean(options && options.interactiveExport);
    const platform = XHS_REPORT_SECTION_KEYS.includes(options && options.platform)
      ? options.platform : '';
    const analysis = xhsObject(xhsAnalysis);
    resetXhsNoteStateForSnapshot(analysis);
    resetXhsStarStateForSnapshot(analysis);
    const management = xhsObject(analysis.management);
    const costs = xhsObject(management.costs);
    const overview = xhsObject(management.accountOverview);
    const quality = Object.keys(xhsObject(analysis.quality)).length
      ? xhsObject(analysis.quality) : { decisionReady: false, issues: [] };
    const sourceCards = buildXhsSourceCardsMarkup(analysis, platform ? [platform] : null);
    const issues = xhsArray(quality.issues).filter((issue) => (
      !platform || !issue || !issue.platform || String(issue.platform) === platform
    ));
    const issueMarkup = issues.length
      ? '<ul class="xhs-quality-list">' + issues.map((issue) => '<li><b>' +
        escapeHtml(issue.severity === 'critical' ? '关键' : '提示') + '</b><span>' +
        escapeHtml(issue.message || issue.code || '数据口径待核验') + '</span></li>').join('') + '</ul>'
      : '<p class="xhs-quality-empty">' + (quality.decisionReady
        ? (platform ? '三平台已完整取数并对齐，本平台报告已生成。' : '三平台数据完整性、日期、分页和对账均已通过。')
        : '质量证据不足，请在经营决策前补齐数据。') + '</p>';
    const qualityMarkup = '<section class="xhs-quality-panel"><div><span>数据质量</span><h3>' +
      (quality.decisionReady ? '可用于经营决策' : '需补数后再决策') + '</h3></div><b>' +
      (quality.decisionReady ? 'decisionReady = true' : 'decisionReady = false') + '</b>' + issueMarkup + '</section>';
    const accountKpis = xhsKpiMarkup([
      ['总投入', formatMoney(xhsOwnOrFallback(overview, 'totalSpend', costs.total))],
      ['达人花费', formatMoney(xhsOwnOrFallback(overview, 'creatorSpend', costs.partnership))],
      ['广告花费', formatMoney(xhsOwnOrFallback(overview, 'adSpend', costs.juguang, costs.spotlight))],
      ['星河归因投入', formatMoney(xhsOwnOrFallback(overview, 'starAlignedSpend', costs.starTaskAligned))],
      ['任务期内广告花费', formatMoney(xhsOwnOrFallback(overview, 'taskAdSpend', costs.juguangInTask))],
      ['任务期外广告花费', formatMoney(xhsOwnOrFallback(overview, 'outsideTaskAdSpend', costs.juguangOutsideTask))],
      ['任务周期未知广告花费', formatMoney(xhsOwnOrFallback(overview, 'unknownTaskAdSpend', costs.juguangUnknownTask))],
      ['任务ROI', formatDecimal(xhsOwnOrFallback(overview, 'taskRoi', management.starTaskResult && management.starTaskResult.roi), 2)],
      ['任务外直达ROI', xhsFormatRoi(xhsOwnOrFallback(overview, 'outsideDirectRoi', management.outsideDirectResult && management.outsideDirectResult.roi), overview.outsideDirectRoiStatus)],
      ['直达ROI', xhsFormatRoi(xhsOwnOrFallback(overview, 'directRoi', management.directResult && management.directResult.roi), overview.directRoiStatus)],
    ], 'xhs-account-metrics');
    const taskBuckets = xhsArray(analysis.spotlight && analysis.spotlight.byTaskObjective);
    const bucketRows = taskBuckets.length ? taskBuckets.map((row) => '<tr><td>' +
      escapeHtml(xhsTaskStatusLabel(row && row.taskStatus)) + '</td><td>' +
      escapeHtml(xhsObjectiveLabel(row && row.marketingObjective)) + '</td><td>' + formatMoney(row && row.spend) +
      '</td><td>' + formatInteger(row && row.impressions) + '</td><td>' + formatInteger(row && row.clicks) +
      '</td><td>' + formatMoney(row && row.gmv) + '</td><td>' + formatDecimal(row && row.roi, 2) + '</td></tr>').join('')
      : '<tr><td colspan="7">历史归档未保存任务状态 × 营销诉求拆分。</td></tr>';
    const taskBucketTotals = {
      spend: xhsSumKnown(taskBuckets, (row) => row && row.spend),
      impressions: xhsSumKnown(taskBuckets, (row) => row && row.impressions),
      clicks: xhsSumKnown(taskBuckets, (row) => row && row.clicks),
      gmv: xhsSumKnown(taskBuckets, (row) => row && row.gmv),
    };
    taskBucketTotals.roi = divide(taskBucketTotals.gmv, taskBucketTotals.spend);
    const taskBucketTotalRow = taskBuckets.length
      ? '<tr class="xhs-total-row"><th colspan="2" scope="row">汇总</th><td>' +
        formatMoney(taskBucketTotals.spend) + '</td><td>' + formatInteger(taskBucketTotals.impressions) +
        '</td><td>' + formatInteger(taskBucketTotals.clicks) + '</td><td>' +
        formatMoney(taskBucketTotals.gmv) + '</td><td>' + formatDecimal(taskBucketTotals.roi, 2) + '</td></tr>'
      : '';
    const adSpendBreakdownMarkup = '<div class="report-table-block"><div class="xhs-table-heading"><h4>广告花费拆分</h4><span>任务状态 × 营销诉求</span></div>' +
      '<table><thead><tr><th>任务状态</th><th>营销诉求</th><th>消耗</th><th>曝光</th><th>点击</th><th>15日GMV</th><th>ROI</th></tr></thead>' +
      '<tbody>' + taskBucketTotalRow + bucketRows + '</tbody></table></div>';
    const accountPanel = '<section class="xhs-report-panel" data-xhs-panel="account-overview">' +
      xhsPanelHeading('ACCOUNT OVERVIEW', '账户总览', '达人费按发布日期计入，广告费保留任务期内外口径', '统一投入口径') +
      sourceCards + qualityMarkup + '</section>';
    const platformEvidencePanel = '<section class="xhs-report-panel" data-xhs-panel="platform-evidence">' +
      xhsPanelHeading('SOURCE STATUS', (xhsPlatformDefinition(platform) || {}).name || '小红书',
        '三平台并行取数全部结束后，再统一对齐并发布平台报告', '完整取数后发布') +
      sourceCards + qualityMarkup + '</section>';

    const archivedPgy = xhsObject(analysis.pgy);
    const pgyView = xhsPgyReportView(analysis, archivedPgy);
    const pgy = pgyView.summary;
    const pgyMetrics = xhsObject(pgy.metrics);
    const pgyCosts = xhsObject(pgy.costs);
    const pgyTaobao15d = xhsObject(pgy.taobao15d);
    const pgyExportMetric = (path) => interactiveExport ? path : '';
    const pgySummaryUnavailable = xhsArray(xhsPlatformState('pgy').errors)
      .some((error) => error && error.code === 'summary_unavailable');
    const pgyPanel = '<section class="xhs-report-panel" data-xhs-panel="pgy-analysis">' +
      xhsPanelHeading('PUGONGYING', '蒲公英分析', '仅统计所选时间内发布的笔记；合作金额与平台服务费分开展示', '发布日期口径') +
      (pgySummaryUnavailable
        ? '<p class="xhs-inline-warning" role="alert">蒲公英官方汇总未完成：以下仅展示已采集的笔记明细及其合计，尚未通过官方汇总对账，请勿据此确认总账。</p>'
        : '') +
      buildXhsPgyLinkCoverageNotice(pgyView) +
      buildXhsSourceAccountFilter(analysis, 'pgy') +
      buildXhsPgyDateControls(pgyView, staticExport && !interactiveExport, interactiveExport) +
      xhsKpiMarkup([
        ['时间筛选内笔记数', formatInteger(xhsFirstValue(pgy.noteCount, pgy.reportedNoteCount)), '', pgyExportMetric('pgy.noteCount')],
        ['星河任务笔记数', formatInteger(pgy.starTaskNoteCount), '', pgyExportMetric('pgy.starTaskNoteCount')],
        ['超期笔记数', formatInteger(pgy.overdueNoteCount), '', pgyExportMetric('pgy.overdueNoteCount')],
        ['合作金额', formatMoney(pgyCosts.cooperation), '', pgyExportMetric('pgy.costs.cooperation')],
        ['平台服务费', formatMoney(pgyCosts.platformFee), '', pgyExportMetric('pgy.costs.platformFee')],
        ['达人花费', formatMoney(pgyCosts.total), '', pgyExportMetric('pgy.costs.total')],
        ['曝光量', formatInteger(pgyMetrics.impressions), '', pgyExportMetric('pgy.metrics.impressions')],
        ['阅读量', formatInteger(pgyMetrics.reads), '', pgyExportMetric('pgy.metrics.reads')],
        ['互动量', formatInteger(pgyMetrics.interactions), '', pgyExportMetric('pgy.metrics.interactions')],
        ['阅读率', formatPercent(pgyMetrics.readRate), '', pgyExportMetric('pgy.metrics.readRate')],
        ['互动率', formatPercent(pgyMetrics.engagementRate), '', pgyExportMetric('pgy.metrics.engagementRate')],
        ['淘宝站外活跃行为UV(15天)', formatInteger(pgyTaobao15d.offsiteActiveUv), '', pgyExportMetric('pgy.taobao15d.offsiteActiveUv')],
        ['淘宝站外活跃成本(15天)', formatMoney(pgyTaobao15d.offsiteActiveCost), '', pgyExportMetric('pgy.taobao15d.offsiteActiveCost')],
        ['淘宝成交UV(15天)', formatInteger(pgyTaobao15d.dealUv), '', pgyExportMetric('pgy.taobao15d.dealUv')],
        ['淘宝加购UV(15天)', formatInteger(pgyTaobao15d.addCartUv), '', pgyExportMetric('pgy.taobao15d.addCartUv')],
        ['淘宝加购率(15天)', formatPercent(pgyTaobao15d.addCartRate, 2), '', pgyExportMetric('pgy.taobao15d.addCartRate')],
        ['淘宝购买率(15天)', formatPercent(pgyTaobao15d.purchaseRate, 2), '', pgyExportMetric('pgy.taobao15d.purchaseRate')],
      ], 'xhs-pgy-metrics') + '<div class="xhs-chart-grid">' + buildXhsMonthlyChart(pgy.monthly) +
      buildXhsFollowerChart(pgy.followerTiers) + '</div>' +
      buildXhsPgySearchKeywordTable(pgyView) +
      buildXhsPgyNoteAnalysis(pgyView, staticExport, interactiveExport) + '</section>';

    const spotlight = xhsObject(analysis.spotlight);
    const aggregation = aggregateXhsJuguang(spotlight);
    const spotlightDaily = xhsArray(spotlight.daily);
    const spotlightPlacementUnavailable = xhsPlacementFactsUnavailable(spotlightDaily);
    const legacySpotlightFactsUnavailable = spotlightDaily.length === 0 && (
      xhsArray(spotlight.byAccount).length > 0 ||
      xhsArray(spotlight.byMarketingObjective).length > 0 ||
      xhsArray(spotlight.byPlacementType).length > 0 ||
      xhsArray(spotlight.byDeliveryMode).length > 0 ||
      Number(xhsObject(spotlight.total).spend) > 0
    );
    const spotlightModelUnavailable = spotlightDaily.length > 0 && !(
      window.XhsReportModel && typeof window.XhsReportModel.aggregateSpotlight === 'function'
    );
    const juguangPanel = '<section class="xhs-report-panel" data-xhs-panel="juguang-analysis">' +
      xhsPanelHeading('JUGUANG', '聚光投放分析',
        '任务期按笔记关联的星河任务起止日期逐日判定；周期证据不完整的消耗单列为未知',
        '账户 → 营销诉求 → 投放位置') +
      buildXhsSourceAccountFilter(analysis, 'juguang') +
      buildXhsJuguangControls(spotlightDaily, staticExport && !interactiveExport,
        legacySpotlightFactsUnavailable, spotlightModelUnavailable, spotlightPlacementUnavailable,
        interactiveExport) +
      buildXhsJuguangTable(spotlight, aggregation) + '</section>';

    const star = xhsObject(analysis.star);
    const storeFieldPresent = xhsHasOwn(star, 'store');
    const storeFieldIsObject = storeFieldPresent && star.store && typeof star.store === 'object' &&
      !Array.isArray(star.store);
    const store = xhsObject(star.store);
    const taskSummaryFieldPresent = xhsHasOwn(star, 'taskSummary');
    const taskSummaryFieldIsObject = taskSummaryFieldPresent && star.taskSummary &&
      typeof star.taskSummary === 'object' && !Array.isArray(star.taskSummary);
    const taskSummary = xhsObject(star.taskSummary);
    const legacyTask = xhsObject(management.starTaskResult);
    const legacyStoreCosts = {
      total: xhsFirstValue(costs.starTaskAligned, costs.total),
      creator: costs.partnership,
      adInTask: xhsFirstValue(costs.juguangInTask, costs.juguang),
    };
    const storeMetrics = storeFieldPresent && !storeFieldIsObject
      ? {}
      : xhsObject(xhsOwnOrFallback(store, 'metrics', legacyTask.metrics));
    const storeCosts = storeFieldPresent && !storeFieldIsObject
      ? {}
      : xhsObject(xhsOwnOrFallback(store, 'costs', legacyStoreCosts));
    const storeRoi = storeFieldPresent && !storeFieldIsObject
      ? null
      : xhsOwnOrFallback(store, 'storeRoi', management.storeResult && management.storeResult.roi);
    const storeTaskRoi = storeFieldPresent && !storeFieldIsObject
      ? null
      : xhsOwnOrFallback(store, 'taskRoi', management.starTaskResult && management.starTaskResult.roi);
    const taskCosts = taskSummaryFieldPresent && !taskSummaryFieldIsObject
      ? {}
      : xhsObject(xhsOwnOrFallback(taskSummary, 'costs', storeCosts));
    const taskNoteCount = taskSummaryFieldPresent
      ? taskSummaryFieldIsObject
        ? xhsOwnOrFallback(taskSummary, 'activeNoteCount', management.noteCount)
        : null
      : null;
    const taskGmv = taskSummaryFieldPresent
      ? taskSummaryFieldIsObject
        ? xhsOwnOrFallback(taskSummary, 'gmv', legacyTask.gmv)
        : null
      : legacyTask.gmv;
    const taskRoi = taskSummaryFieldPresent
      ? taskSummaryFieldIsObject
        ? xhsOwnOrFallback(taskSummary, 'roi', legacyTask.roi)
        : null
      : legacyTask.roi;
    const taskAggregate = xhsStarAggregateUnits(xhsStarOrders(star).filter((task) => (
      task.businessIdentityVerified !== false
    )));
    const taskMetrics = taskSummaryFieldPresent && taskSummaryFieldIsObject && xhsHasOwn(taskSummary, 'metrics')
      ? xhsObject(taskSummary.metrics) : taskAggregate.metrics;
    const taskMetricValues = Object.assign({}, taskMetrics, {
      seededProductGmv: xhsOwnOrFallback(taskMetrics, 'seededProductGmv', taskGmv),
    });
    const starSummaryFilters = interactiveExport ? { projectId: '', taskId: '' } : xhsStarFilters;
    const starPanel = '<section class="xhs-report-panel" data-xhs-panel="star-analysis">' +
      xhsPanelHeading('TAOBAO STAR', '星河分析', '指标保留各层星河原生汇总；花费从唯一归属笔记向上汇总到任务和项目，不均摊', '店铺 → 项目 → 任务') +
      buildXhsMatchedCosts(star) +
      '<section class="xhs-star-summary"><div class="xhs-subsection-heading"><h4>星河全店汇总</h4><span>全店 GMV 口径</span></div>' +
      xhsStarMetricCards(storeMetrics, storeCosts, { storeRoi, taskRoi: storeTaskRoi }) +
      '<div class="xhs-subsection-heading xhs-star-investment-heading"><h5>投入与投放拆分</h5><span>已合并账户总投入及任务期内外广告数据</span></div>' +
      accountKpis + adSpendBreakdownMarkup + '</section>' +
      '<section class="xhs-star-summary" data-xhs-star-summary-kind="task"><div class="xhs-subsection-heading"><h4>星河任务汇总</h4><span>' +
      formatInteger(taskNoteCount) + ' 篇任务笔记</span></div>' +
      xhsKpiMarkup([
        ['任务笔记数', formatInteger(taskNoteCount)],
        ['任务GMV', formatMoney(taskGmv), '', interactiveExport ? 'star.task.metrics.seededProductGmv' : ''],
      ], 'xhs-star-task-metrics') + xhsStarMetricCards(taskMetricValues, taskCosts, { taskRoi },
        interactiveExport ? 'star.task' : '') +
      buildXhsTaskSummary(star, starSummaryFilters, staticExport, xhsStarExpanded.task, interactiveExport) + '</section>' +
      '<section class="xhs-star-projects" data-xhs-star-summary-kind="project"><div class="xhs-subsection-heading"><h4>项目汇总</h4><span>默认展示项目级汇总数据</span></div>' +
      buildXhsProjectSummary(star, starSummaryFilters, staticExport, xhsStarExpanded.project, interactiveExport) +
      '</section></section>';

    const notePanel = '<section class="xhs-report-panel" data-xhs-panel="note-join">' +
      xhsPanelHeading('NOTE JOIN', '笔记全链路', '展示星河有数据的笔记；蒲公英期外笔记仍保留达人花费，并可按 SPU 筛选',
        xhsArray(analysis.notes).length + ' 篇') + buildXhsNotesTable(analysis, {
        filters: xhsNoteFilters,
        expanded: staticExport ? false : xhsNoteExpanded,
        staticView: staticExport && !interactiveExport,
        interactiveExport,
      }) + '</section>';

    if (platform === 'adstar') {
      return '<div class="xhs-report-body">' + accountPanel + starPanel + notePanel + '</div>';
    }
    if (platform === 'pgy') {
      return '<div class="xhs-report-body">' + platformEvidencePanel + pgyPanel + '</div>';
    }
    if (platform === 'juguang') {
      return '<div class="xhs-report-body">' + platformEvidencePanel + juguangPanel + '</div>';
    }
    return '<div class="xhs-report-body">' + accountPanel + pgyPanel + juguangPanel + starPanel + notePanel + '</div>';
  }

  function renderXhsLegacy() {
    const target = document.getElementById('xhsReport');
    if (!target) return;
    const error = sectionError('xiaohongshu');
    if (!validXhsAnalysisSnapshot() && error) {
      const partial = xhsStatus && xhsStatus.status === 'partial';
      target.innerHTML = buildXhsSourceCardsMarkup(null) + '<div class="section-error"><strong>' +
        (partial ? '小红书全链路取数不完整' : '小红书全链路取数失败') +
        '</strong><p>' + escapeHtml(error) + '</p></div>';
      return;
    }
    if (!sectionHasData('xiaohongshu')) {
      target.innerHTML = '<div class="section-error"><strong>等待小红书全链路取数</strong>' +
        '<p>完成淘宝星河、蒲公英和聚光采集后，本章节会自动显示。</p></div>';
      return;
    }
    const range = xhsAnalysis && xhsAnalysis.dateRange || {};
    const context = document.getElementById('xhsContext');
    if (context) context.textContent = [range.from, range.to].filter(Boolean).join(' 至 ') || '自定义日期范围';
    target.innerHTML = buildXhsMarkup();
  }

  function renderXhsPlatform(platform) {
    const definition = xhsPlatformDefinition(platform);
    if (!definition) return;
    const target = document.getElementById(definition.mountId);
    if (!target) return;
    const error = sectionError(platform);
    if (!sectionHasData(platform)) {
      const stateMarkup = xhsPlatformSelected(platform)
        ? buildXhsSourceCardsMarkup(null, [platform])
        : '';
      const title = !xhsPlatformSelected(platform)
        ? '本次未选择' + definition.name
        : (error ? definition.name + '报告未生成' : '等待' + definition.name + '取数');
      const copy = error || (!xhsPlatformSelected(platform)
        ? '这份归档没有选择该平台。'
        : '星河、蒲公英和聚光并行取数全部结束后，三份平台报告会一起发布。');
      target.innerHTML = stateMarkup + '<div class="section-error"><strong>' +
        escapeHtml(title) + '</strong><p>' + escapeHtml(copy) + '</p></div>';
      return;
    }
    const analysis = xhsObject(xhsAnalysis);
    const markup = buildXhsMarkup({ platform });
    const range = platform === 'pgy'
      ? currentXhsPgyDateRange(analysis, xhsObject(analysis.pgy))
      : xhsObject(analysis.dateRange);
    const context = document.getElementById(definition.contextId);
    if (context) context.textContent = [range.from, range.to].filter(Boolean).join(' 至 ') || '自定义日期范围';
    target.innerHTML = markup;
  }

  function renderXhs() {
    if (document.getElementById('xhsReport')) {
      renderXhsLegacy();
      return;
    }
    XHS_REPORT_SECTION_KEYS.forEach(renderXhsPlatform);
  }

  function dmpExportStyles() {
    return [
      '.dmp-export-section{max-width:1500px;margin:24px auto;background:#f4f6f8}.dmp-export-section>h1{margin:0;padding:24px 28px 4px;background:#243b72;color:#fff}.dmp-export-section>p{margin:0;padding:0 28px 24px;background:#243b72;color:#dbe7ff}',
      '.dmp-report-body{padding:18px}.dmp-crowd-summary,.dmp-tag-section{margin:0 0 16px;border:1px solid #dfe4ea;background:#fff}.dmp-summary-heading,.dmp-tag-heading{display:flex;align-items:flex-end;justify-content:space-between;gap:18px;padding:16px 18px;border-bottom:1px solid #e6eaf0}.dmp-summary-heading span,.dmp-tag-heading span{color:#667085;font-size:10px;font-weight:750}.dmp-summary-heading h3,.dmp-tag-heading h3{margin:3px 0 0;font-size:18px}.dmp-summary-heading>b,.dmp-tag-heading>b{color:#475467;font-size:11px}',
      '.dmp-legend{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:1px;background:#e6eaf0}.dmp-legend-item{display:grid;grid-template-columns:10px minmax(0,1fr) auto;align-items:center;gap:9px;padding:14px;background:#fff}.dmp-legend-item>i{width:10px;height:28px;border-radius:2px}.dmp-legend-item strong,.dmp-legend-item span{display:block}.dmp-legend-item strong{font-size:12px}.dmp-legend-item span{margin-top:3px;color:#667085;font-size:10px}.dmp-legend-item>b{font-size:16px}.dmp-legend-item.missing{opacity:.55}',
      '.dmp-warning{display:flex;gap:12px;margin:0 0 16px;padding:11px 14px;border-left:3px solid #e66a12;background:#fff7ed}.dmp-warning strong{color:#9a3412;font-size:12px;white-space:nowrap}.dmp-warning span{color:#7c2d12;font-size:11px}.dmp-table-wrap{overflow:auto}.dmp-table{width:100%;min-width:1080px;border-collapse:collapse;table-layout:fixed}.dmp-table th,.dmp-table td{padding:10px;border-bottom:1px solid #e6eaf0;text-align:left;vertical-align:middle}.dmp-table th{background:#f8fafc;color:#475467;font-size:11px}.dmp-table th:first-child,.dmp-table td:first-child{width:130px;background:#fbfcfe;font-weight:700}.dmp-crowd-dot{display:inline-block;width:8px;height:8px;margin-right:6px;border-radius:50%}',
      '.dmp-data-cell{position:relative;height:50px;overflow:hidden}.dmp-cell-fill{position:absolute;inset:7px auto 7px 7px;width:var(--bar);border-left:3px solid var(--bar-color);border-radius:3px;background:color-mix(in srgb,var(--bar-color) 16%,white)}.dmp-cell-content{position:relative;z-index:1;display:flex;align-items:baseline;justify-content:space-between;gap:8px}.dmp-cell-content strong{font-size:14px}.dmp-cell-content span{color:#667085;font-size:10px;white-space:nowrap}.dmp-data-cell.empty-cell,.dmp-empty-row{color:#98a2b3;text-align:center}',
      '@media(max-width:900px){.dmp-legend{grid-template-columns:repeat(2,minmax(0,1fr))}}',
    ].join('');
  }

  function cellText(row, index) {
    const cell = row.children[index];
    return String(cell && (cell.getAttribute('data-filter-value') || cell.textContent) || '').trim();
  }

  function initializeWxtTables(root) {
    root.querySelectorAll('table[data-filter-table-id]').forEach((table) => {
      if (table.getAttribute('data-controls-ready') === '1') return;
      table.setAttribute('data-controls-ready', '1');
      const headers = Array.from(table.tHead && table.tHead.rows[0] ? table.tHead.rows[0].cells : []);
      headers.forEach((header, index) => {
        if (header.getAttribute('data-filter-type') === 'text') {
          const values = Array.from(new Set(Array.from(table.tBodies[0].rows)
            .map((row) => cellText(row, index)).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'zh-CN'));
          const select = document.createElement('select');
          select.setAttribute('data-col-filter', String(index));
          const allOption = document.createElement('option');
          allOption.value = '';
          allOption.textContent = '全部';
          select.appendChild(allOption);
          values.forEach((value) => {
            const option = document.createElement('option');
            option.value = value;
            option.textContent = value;
            select.appendChild(option);
          });
          header.appendChild(select);
        }
      });
    });
  }

  function bindWxtInteractions(root) {
    if (root.__taobaoReportBound) return;
    root.__taobaoReportBound = true;
    root.addEventListener('change', (event) => {
      const attribution = event.target && event.target.closest('[data-attribution-select]');
      if (attribution) {
        root.querySelectorAll('[data-attribution-report]').forEach((section) => {
          section.hidden = section.getAttribute('data-attribution-report') !== attribution.value;
        });
        initializeWxtTables(root);
        return;
      }
      const select = event.target && event.target.closest('thead select[data-col-filter]');
      if (!select) return;
      const table = select.closest('table');
      const filters = Array.from(table.querySelectorAll('thead select[data-col-filter]'))
        .map((item) => ({ index: Number(item.getAttribute('data-col-filter')), value: item.value }))
        .filter((item) => item.value);
      Array.from(table.tBodies[0].rows).forEach((row) => {
        row.style.display = filters.every((filter) => cellText(row, filter.index) === filter.value) ? '' : 'none';
      });
    });
    root.addEventListener('click', (event) => {
      const header = event.target && event.target.closest('th[data-sort-type="number"]');
      if (!header || event.target.tagName === 'SELECT') return;
      const table = header.closest('table');
      const index = Array.from(header.parentNode.children).indexOf(header);
      const direction = header.getAttribute('data-sort-direction') === 'desc' ? 'asc' : 'desc';
      Array.from(header.parentNode.children).forEach((cell) => cell.removeAttribute('data-sort-direction'));
      header.setAttribute('data-sort-direction', direction);
      const body = table.tBodies[0];
      Array.from(body.rows).sort((left, right) => {
        let leftValue = Number(left.children[index] && left.children[index].getAttribute('data-sort-value'));
        let rightValue = Number(right.children[index] && right.children[index].getAttribute('data-sort-value'));
        if (!Number.isFinite(leftValue)) leftValue = -Infinity;
        if (!Number.isFinite(rightValue)) rightValue = -Infinity;
        return direction === 'asc' ? leftValue - rightValue : rightValue - leftValue;
      }).forEach((row) => body.appendChild(row));
    });
  }

  const WXT_CHART_LAYOUT_OVERRIDES =
    '.wxt-chart-section{min-width:0!important;overflow:hidden!important}' +
    '.wxt-pie-layout{grid-template-columns:minmax(120px,148px) minmax(0,1fr)!important;gap:14px!important}' +
    '.wxt-pie{width:min(100%,148px)!important;justify-self:center!important}' +
    '.wxt-pie-legend{width:100%!important;min-width:0!important;overflow:hidden!important}' +
    '.wxt-legend-row{grid-template-columns:9px minmax(0,1fr) minmax(76px,max-content) minmax(44px,max-content)!important;gap:7px!important;padding:5px 4px!important}' +
    '.wxt-legend-row b,.wxt-legend-row em{white-space:nowrap!important;font-variant-numeric:tabular-nums}' +
    '@media(max-width:620px){.wxt-pie-layout{grid-template-columns:1fr!important}.wxt-pie{width:min(184px,70vw)!important}}';

  // Keep large archived KPI values readable even when their stored snapshot still contains
  // the older ellipsis rule. Container units shrink the type in narrow five-column layouts;
  // overflow wrapping is the final guard for unusually large values.
  const WXT_KPI_LAYOUT_OVERRIDES =
    '.wxt-kpi-strip>div{container-type:inline-size}' +
    '.wxt-kpi-strip strong{min-width:0!important;overflow:visible!important;font-size:18px!important;' +
    'font-size:clamp(16px,10.5cqw,22px)!important;line-height:1.2!important;letter-spacing:-.02em!important;' +
    'font-variant-numeric:tabular-nums;white-space:normal!important;overflow-wrap:anywhere!important;text-overflow:clip!important}';

  const WXT_TABLE_LAYOUT_OVERRIDES =
    '.wxt-table-scroll{border-top-color:#dce5f2!important}' +
    '.wxt-report-table th,.wxt-report-table td{border-color:#e3eaf4!important}' +
    '.wxt-report-table th{background:#eef4ff!important;color:#243b72!important;font-weight:750!important}' +
    '.wxt-report-table th select{border-color:#d7e2f1!important;background:#fff!important}' +
    '.wxt-goal-reference{display:block!important;margin-top:4px!important;color:#5e78ad!important;font-size:10px!important;font-weight:650!important;line-height:1.2!important}' +
    '.wxt-report-table tbody tr:nth-child(even) td:not(:first-child):not(.wxt-metric-good):not(.wxt-metric-bad):not(.wxt-metric-watch){background:#fbfcff!important}' +
    '.wxt-report-table tbody tr:hover td:not(:first-child):not(.wxt-metric-good):not(.wxt-metric-bad):not(.wxt-metric-watch){background:#f4f8ff!important}' +
    '.wxt-diagnosis-table th:first-child,.wxt-diagnosis-table td:first-child,.wxt-aggregate-table th:first-child,.wxt-aggregate-table td:first-child,.wxt-linked-table th:first-child,.wxt-linked-table td:first-child{width:118px!important;min-width:118px!important;text-align:center!important}' +
    '.wxt-diagnosis-table th:nth-child(2),.wxt-diagnosis-table td:nth-child(2),.wxt-aggregate-table th:nth-child(2),.wxt-aggregate-table td:nth-child(2),.wxt-linked-table th:nth-child(2),.wxt-linked-table td:nth-child(2){position:sticky!important;left:118px!important;z-index:2!important;background:#fff!important;text-align:left!important;box-shadow:1px 0 0 #d7e2f1,8px 0 12px -12px rgba(36,59,114,.65)!important}' +
    '.wxt-diagnosis-table th:nth-child(2),.wxt-aggregate-table th:nth-child(2),.wxt-linked-table th:nth-child(2){z-index:3!important;background:#eef4ff!important}' +
    '.wxt-diagnosis-table th:nth-child(2),.wxt-diagnosis-table td:nth-child(2){width:240px!important;min-width:240px!important}' +
    '.wxt-aggregate-table th:nth-child(2),.wxt-aggregate-table td:nth-child(2){width:300px!important;min-width:300px!important}' +
    '.wxt-linked-table th:nth-child(2),.wxt-linked-table td:nth-child(2){width:210px!important;min-width:210px!important}' +
    '.wxt-diagnosis-table tbody tr:nth-child(even) td:nth-child(2),.wxt-aggregate-table tbody tr:nth-child(even) td:nth-child(2),.wxt-linked-table tbody tr:nth-child(even) td:nth-child(2){background:#fbfcff!important}' +
    '.wxt-diagnosis-table tbody tr:hover td:nth-child(2),.wxt-aggregate-table tbody tr:hover td:nth-child(2),.wxt-linked-table tbody tr:hover td:nth-child(2){background:#f4f8ff!important}';

  const GUANGHE_EXPORT_STYLES =
    '.guanghe-table{min-width:1540px!important;table-layout:fixed;font-size:12px}' +
    '.guanghe-table.asset-view{min-width:1840px!important}' +
    '.guanghe-table th,.guanghe-table td{height:42px;padding:8px 10px;border-right:1px solid #dce5f2;text-align:center;font-variant-numeric:tabular-nums}' +
    '.guanghe-table thead tr:first-child th{height:40px;background:#315fbd;color:#fff;font-weight:700}' +
    '.guanghe-table thead tr:nth-child(2) th{height:40px;background:#eaf2ff;color:#24458f;font-weight:650}' +
    '.guanghe-table .guanghe-dimension-head,.guanghe-table .guanghe-dimension{width:148px;min-width:148px;text-align:left}' +
    '.guanghe-table .guanghe-parent td{background:#f7faff;font-weight:600}' +
    '.guanghe-table td.guanghe-best{background:#eaf8f3!important;color:#08765b;font-weight:750;box-shadow:inset 3px 0 #16a085}' +
    '.guanghe-best-tag{display:inline-block;margin-left:5px;padding:1px 5px;border-radius:8px;background:#16a085;color:#fff;font-size:9px;font-weight:750;line-height:15px;vertical-align:1px;white-space:nowrap}';

  const XHS_EXPORT_STYLES =
    '.xhs-report-panel{margin:0 18px 22px;overflow:hidden;border:1px solid #dfe4ea;border-radius:6px;background:#f7f9fc}' +
    '.xhs-panel-heading{display:flex;min-height:88px;align-items:flex-end;justify-content:space-between;gap:18px;margin-bottom:14px;padding:18px 20px;border-bottom:1px solid #d6e2f3;background:#eaf2ff}' +
    '.xhs-panel-heading span{color:#0b67d1;font-size:10px;font-weight:800}.xhs-panel-heading h3{margin:4px 0;color:#182230;font-size:21px}.xhs-panel-heading p{margin:0;color:#667085;font-size:11px}.xhs-panel-heading>b{color:#34558d;font-size:10px}' +
    '.xhs-metric-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:1px;margin:0 16px 16px;border:1px solid #dfe4ea;background:#dfe4ea}.xhs-metric-card{padding:12px;background:#fff}.xhs-metric-card span,.xhs-metric-card strong,.xhs-metric-card small{display:block}.xhs-metric-card span,.xhs-metric-card small{color:#667085;font-size:9px}.xhs-metric-card strong{margin-top:4px;font-size:17px}.xhs-pgy-search-metrics{margin:0 14px 14px}' +
    '.xhs-account-metrics{grid-template-columns:repeat(7,minmax(0,1fr))}.xhs-pgy-metrics,.xhs-star-metrics{grid-template-columns:repeat(5,minmax(0,1fr))}.xhs-star-task-metrics{grid-template-columns:repeat(6,minmax(0,1fr))}' +
    '.xhs-chart-grid{display:grid;grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr);gap:14px;margin:0 16px 16px}.xhs-bar-chart{margin:0;padding:14px;border:1px solid #dfe4ea;background:#fff}.xhs-bar-chart figcaption{margin-bottom:12px;font-weight:750}.xhs-bar-row{display:grid;min-height:32px;grid-template-columns:82px minmax(80px,1fr) auto;align-items:center;gap:9px}.xhs-bar-track{height:9px;overflow:hidden;border-radius:9px;background:#e9eef5}.xhs-bar-fill{display:block;width:var(--xhs-bar,0%);height:100%;background:#0b67d1}.xhs-chart-value{font-size:10px;text-align:right}.xhs-chart-value small{display:block;color:#667085;font-size:8px}' +
    '.xhs-control-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:0 16px 16px;padding:12px;border:1px solid #dfe4ea;background:#fff}.xhs-control-grid label>span,.xhs-control-grid legend{display:block;margin-bottom:5px;color:#667085;font-size:9px}.xhs-control-grid select{width:100%;height:32px}.xhs-control-grid fieldset{grid-column:1/-1}.xhs-check-list{display:flex;gap:8px}.xhs-check-option>span{padding:4px 7px;border:1px solid #cfd8e5;border-radius:10px}' +
    '.xhs-star-summary,.xhs-star-projects{margin:0 16px 16px;border:1px solid #dfe4ea;background:#fff}.xhs-subsection-heading{display:flex;justify-content:space-between;padding:12px 14px}.xhs-subsection-heading h4{margin:0}.xhs-project-tree{padding:0 12px 12px}.xhs-project-node{margin-top:10px;padding:12px;border:1px solid #cdd9ea;border-left:4px solid #0b67d1;background:#f8fbff}.xhs-project-node>header,.xhs-order-node>header{display:flex;justify-content:space-between}.xhs-project-node h4,.xhs-order-node h5{margin:3px 0}.xhs-unit-metrics{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:6px}.xhs-unit-metrics div{padding:6px;border:1px solid #e3e8ef;background:#fff}.xhs-unit-metrics dt{color:#667085;font-size:8px}.xhs-unit-metrics dd{margin:2px 0 0;font-size:10px;font-weight:700}.xhs-order-list{margin:12px 0 0 12px;padding-left:12px;border-left:2px solid #cdd9ea}.xhs-order-node{margin-top:7px;padding:10px;border:1px solid #dfe4ea;background:#fff}' +
    '.xhs-star-detail-toggle{display:flex;width:100%;align-items:center;justify-content:space-between;gap:16px;padding:13px 15px;border:0;border-top:1px solid #dfe4ea;background:#f8fbff;color:#0b67d1;font:inherit;font-size:12px;font-weight:750;text-align:left;cursor:pointer}.xhs-star-detail-toggle span{color:#667085;font-size:10px;font-weight:600}.xhs-star-detail-toggle:focus-visible{outline:2px solid #0b67d1;outline-offset:-2px}.xhs-star-detail-report[hidden]{display:none}.xhs-star-detail-report .xhs-star-controls{margin-top:16px}' +
    '.xhs-unit-costs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin:10px 0}.xhs-unit-costs div{padding:7px;border:1px solid #b9d5fb;background:#eef5ff}.xhs-unit-costs dt{color:#475467;font-size:8px}.xhs-unit-costs dd{margin:2px 0 0;color:#0b4fa8;font-size:10px;font-weight:750}.xhs-note-node-list{margin:12px 0 0 14px;padding-left:14px;border-left:2px solid #d8dee8}.xhs-note-node{margin-top:7px;padding:9px;border:1px dashed #cfd8e5;background:#fbfcfe}.xhs-note-node>header{display:flex;justify-content:space-between;gap:10px}.xhs-note-node h6{margin:3px 0}.xhs-order-unverified{border-color:#f4b740;background:#fffaf0}.xhs-unassigned-notes{margin-top:14px;padding:12px;border:1px solid #f4b740;background:#fffaf0}.xhs-unassigned-note-list{display:grid;gap:7px}.xhs-unassigned-note>header b{color:#b54708}' +
    '.xhs-pgy-keyword-rules{margin:0 14px 14px;padding:10px 12px;border:1px solid #dfe4ea;background:#f8fafc;color:#475467;font-size:11px}.xhs-pgy-keyword-rules summary{color:#243b72;font-weight:750;cursor:pointer}.xhs-pgy-keyword-rules p{margin:8px 0 0;line-height:1.65}.xhs-pgy-keyword-comparison-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:0 14px 16px}.xhs-pgy-keyword-comparison{min-width:0;overflow:hidden;border:1px solid #dfe4ea;background:#fff}.xhs-pgy-keyword-comparison>header{display:flex;align-items:baseline;justify-content:space-between;gap:8px;padding:10px 11px;border-bottom:1px solid #e3eaf4}.xhs-pgy-keyword-comparison h5{margin:0;color:#243b72;font-size:12px}.xhs-pgy-keyword-comparison header span{color:#667085;font-size:9px}.xhs-pgy-keyword-comparison>div{overflow:auto}.xhs-pgy-keyword-comparison table{min-width:560px;font-size:10px}.xhs-pgy-keyword-filter-button{padding:3px 7px;border:1px solid transparent;border-radius:999px;background:transparent;color:#0b67d1;font:inherit;font-weight:750;cursor:pointer}.xhs-pgy-keyword-filter-button[aria-pressed="true"]{border-color:#0b67d1;background:#eaf2ff}.xhs-pgy-keyword-table{min-width:1420px!important}.xhs-pgy-keyword-table thead th{vertical-align:bottom}.xhs-pgy-keyword-column-label{display:block;margin-bottom:5px}.xhs-pgy-keyword-table thead select{display:block;width:100%;min-width:140px;height:30px;border:1px solid #b7c7df;border-radius:4px;background:#fff;color:#344054;font-size:10px}.xhs-pgy-keyword-filter-clear{display:block;margin-top:5px;padding:3px 7px;border:1px solid #b7c7df;border-radius:4px;background:#fff;color:#0b67d1;font-size:9px;cursor:pointer}.xhs-pgy-keyword-filter-clear:disabled{opacity:.45;cursor:default}.xhs-pgy-keyword-table>tbody>tr>td:last-child{min-width:120px;white-space:normal}.xhs-pgy-keyword-notes summary{display:inline-flex;padding:4px 8px;border:1px solid #b7c7df;border-radius:4px;background:#fff;color:#0b67d1;font-size:10px;font-weight:700;cursor:pointer}.xhs-pgy-keyword-notes>div{max-width:760px;margin-top:8px;overflow:auto;border:1px solid #dfe4ea}.xhs-pgy-keyword-notes table{min-width:720px;font-size:10px}.xhs-pgy-keyword-notes td:nth-child(2){min-width:220px;white-space:normal}.xhs-note-link-unavailable{display:block;margin-top:3px;color:#98a2b3;font-size:9px}' +
    '.xhs-sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)}' +
    '@media(max-width:900px){.xhs-account-metrics,.xhs-pgy-metrics,.xhs-pgy-search-metrics,.xhs-star-metrics,.xhs-star-task-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.xhs-chart-grid,.xhs-pgy-keyword-comparison-grid{grid-template-columns:1fr}.xhs-control-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}' +
    '@media(max-width:620px){.xhs-pgy-search-metrics{grid-template-columns:1fr}}';

  function normalizeWxtMarketingMarkup(markup) {
    return String(markup || '')
      .replace(/账户花费构成/g, '一级场景花费构成')
      .replace(/营销场景花费构成/g, '二级场景花费汇总');
  }

  function normalizeWxtShortVideoMarkup(markup) {
    const references = [
      ['光合曝光点击率', '3%'],
      ['光合有效查看率', '40%'],
      ['光合次均停留时长', '6秒'],
      ['光合大点击率', '5%'],
      ['光合小点击率', '1%'],
    ];
    let result = String(markup || '');
    references.forEach(([label, reference]) => {
      const marker = label + '<span class="wxt-sort-mark">';
      result = result.split(marker).join(
        label + '<small class="wxt-goal-reference">参考值 ≥ ' + reference +
        '</small><span class="wxt-sort-mark">'
      );
    });
    return result;
  }

  function renderEmbedded(mountId, sectionName, section) {
    const mount = document.getElementById(mountId);
    const root = mount.shadowRoot || mount.attachShadow({ mode: 'open' });
    if (!section || section.ok !== true || !section.markup) {
      const error = sectionError(sectionName);
      root.innerHTML = '<style>:host{display:block;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC",sans-serif}' +
        '.state{display:grid;min-height:520px;place-content:center;padding:32px;text-align:center}.state strong{color:#b42318;font-size:17px}' +
        '.state p{max-width:560px;margin:6px 0 0;color:#667085;font-size:13px}</style>' +
        '<div class="state"><strong>' + (error ? '本章节未生成' : '等待本章节生成') + '</strong><p>' +
        escapeHtml(error || '本章节完成后会自动显示。') + '</p></div>';
      return;
    }
    const markup = sectionName === 'wxt'
      ? normalizeWxtMarketingMarkup(section.markup)
      : sectionName === 'shortVideo'
        ? normalizeWxtShortVideoMarkup(section.markup)
        : String(section.markup);
    root.innerHTML = '<style>:host{display:block;min-width:0;background:#f4f6f9}' +
      String(wxtReport.styles || '') +
      WXT_KPI_LAYOUT_OVERRIDES +
      WXT_CHART_LAYOUT_OVERRIDES +
      WXT_TABLE_LAYOUT_OVERRIDES +
      '.wxt-report{max-width:1120px!important}' +
      '.wxt-diagnosis-report .wxt-kpi-strip{grid-template-columns:repeat(3,minmax(0,1fr))!important}' +
      '.wxt-diagnosis-report .wxt-kpi-strip strong{overflow:visible!important;font-size:20px!important;line-height:1.25!important;overflow-wrap:anywhere;text-overflow:clip!important}' +
      '@media(max-width:980px){.wxt-diagnosis-report .wxt-kpi-strip{grid-template-columns:repeat(2,minmax(0,1fr))!important}}' +
      '@media(max-width:620px){.wxt-diagnosis-report .wxt-kpi-strip{grid-template-columns:1fr!important}}' +
      '</style>' + markup;
    initializeWxtTables(root);
    bindWxtInteractions(root);
  }

  function renderEmbeddedReports() {
    const valid = validWxtSnapshot();
    renderEmbedded('wxtMarketingMount', 'wxt', valid ? wxtReport.marketing : null);
    renderEmbedded('wxtShortVideoMount', 'shortVideo', valid ? wxtReport.shortVideo : null);
  }

  function showActiveSection(hasReportState) {
    document.querySelectorAll('[data-report-section]').forEach((section) => {
      section.hidden = hasReportState === false || section.getAttribute('data-report-section') !== activeSection;
    });
    renderTabs();
  }

  function render() {
    renderProgress();
    renderNotice();
    const hasReportState = Boolean(reportData || Object.keys(reportStatus || {}).length ||
      xhsAnalysis || Object.keys(xhsStatus || {}).length);
    document.getElementById('emptyReport').hidden = hasReportState;
    const generatedValue = reportData && reportData.finishedAt || xhsAnalysis && xhsAnalysis.generatedAt;
    document.getElementById('generatedAt').textContent = generatedValue
      ? '生成于 ' + (typeof generatedValue === 'number' ? formatDateTime(generatedValue) : formatXhsTime(generatedValue))
      : (reportIsRunning() ? '正在生成' : '尚未生成');
    renderFlow();
    renderGuanghe();
    renderEmbeddedReports();
    renderDmp();
    renderXhs();
    showActiveSection(hasReportState);
    updateButtons();
  }

  function exportFilenamePart(value, fallback) {
    const cleaned = String(value || '').normalize('NFKC')
      .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '')
      .replace(/[\\/:*?"<>|]/g, '_')
      .replace(/\s+/g, ' ')
      .replace(/^[.\s]+|[.\s]+$/g, '')
      .slice(0, 60);
    return cleaned || fallback;
  }

  function sanitizeExportMarkup(markup) {
    const template = document.createElement('template');
    template.innerHTML = String(markup || '');
    template.content.querySelectorAll('script,iframe,object,embed,base,meta,link').forEach((node) => node.remove());
    template.content.querySelectorAll('*').forEach((node) => {
      Array.from(node.attributes || []).forEach((attribute) => {
        const name = attribute.name.toLowerCase();
        const value = String(attribute.value || '').trim();
        if (name.startsWith('on') || name === 'srcdoc') {
          node.removeAttribute(attribute.name);
          return;
        }
        if (['href', 'src', 'action', 'formaction', 'xlink:href'].includes(name) &&
            /^(?:javascript|vbscript|data\s*:\s*text\/html)/i.test(value.replace(/[\u0000-\u0020]+/g, ''))) {
          node.removeAttribute(attribute.name);
        }
      });
    });
    return template.innerHTML;
  }

  function sanitizeExportStyles(styles) {
    return String(styles || '').replace(/<\/style/gi, '<\\/style');
  }

  function collectExportViewerStyles() {
    if (typeof document === 'undefined' || !document || !document.styleSheets) return '';
    const stylesheetNames = /(?:^|\/)(?:app|report)\.css(?:[?#]|$)/i;
    const rules = [];
    Array.from(document.styleSheets).forEach((stylesheet) => {
      const href = String(stylesheet && stylesheet.href || '');
      if (!stylesheetNames.test(href)) return;
      try {
        Array.from(stylesheet.cssRules || []).forEach((rule) => {
          if (rule && typeof rule.cssText === 'string') rules.push(rule.cssText);
        });
      } catch (error) {
        // A browser may deny CSSOM access to a stylesheet with a different origin.
        // The standalone fallback below remains complete and self-contained.
      }
    });
    return sanitizeExportStyles(rules.join('\n'));
  }

  function applyExportTableLimits(markup, options) {
    const exportOptions = Object.assign({ tablePreviewLimit: 10 }, options);
    const limit = Math.max(1, Number(exportOptions.tablePreviewLimit) || 10);
    const idPrefix = String(exportOptions.tableIdPrefix || 'report')
      .replace(/[^a-z0-9_-]+/gi, '-')
      .replace(/^-+|-+$/g, '') || 'report';
    if (!markup || typeof markup !== 'string') return markup;
    if (typeof document === 'undefined' || !document || typeof document.createElement !== 'function') return markup;
    const template = document.createElement('template');
    template.innerHTML = String(markup || '');
    let limitedTableIndex = 0;
    template.content.querySelectorAll('table').forEach((table) => {
      if (table.classList && table.classList.contains('guanghe-table')) return;
      const bodies = table.tBodies ? Array.from(table.tBodies) : [];
      let rows = bodies.length
        ? bodies.flatMap((body) => Array.from(body.rows || []))
        : [];
      if (!rows.length) {
        rows = Array.from(table.querySelectorAll('tr')).filter((row) => {
          const parent = row.parentElement;
          return !parent || (parent.tagName !== 'THEAD' && parent.tagName !== 'TFOOT');
        });
      }
      if (rows.length <= limit) return;
      rows.slice(limit).forEach((row) => {
        row.hidden = true;
        row.setAttribute('data-export-table-overflow', '');
      });
      const parent = table.closest('.report-table-block') || table.parentElement;
      if (!parent) return;
      limitedTableIndex += 1;
      const tableId = 'export-table-' + idPrefix + '-' + limitedTableIndex;
      table.id = tableId;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'export-table-more';
      button.setAttribute('aria-controls', tableId);
      button.setAttribute('aria-expanded', 'false');
      button.textContent = '查看更多';
      parent.appendChild(button);
    });
    return template.innerHTML;
  }

  function stripShortVideoExportActions(root) {
    root.querySelectorAll('section.wxt-action-section').forEach((section) => {
      section.remove();
    });
    Array.from(root.querySelectorAll('section')).forEach((section) => {
      const className = String(section.className || '').toLowerCase();
      const hasRecommendationClass = /(^|\s)(action|action-section|recommend|advice|建议|recommendation)(\s|$)/.test(className);
      const hasWxtContext = /wxt/.test(className);
      const heading = section.querySelector('.wxt-section-heading h2, .wxt-section-heading h3, h2, h3');
      const headingText = heading && heading.textContent ? heading.textContent.trim() : '';
      const suggestionHeading = /(?:^|\s)(?:操作建议|优化建议|建议清单|建议动作|建议列表|建议项|建议清除|优先动作)(?:\s|$)/i.test(headingText);
      const hasPriorityList = Boolean(section.querySelector('.wxt-priority-actions'));
      const hasRecommendationSection = hasRecommendationClass || (hasWxtContext && /recommend|action/.test(className));
      const hasLegacyAction = section.querySelector('.wxt-priority-actions, .wxt-low-sample-actions');
      if (hasRecommendationSection || hasPriorityList || hasLegacyAction || suggestionHeading) {
        section.remove();
      }
    });
  }

  function safeInlineJson(value) {
    return JSON.stringify(value)
      .replace(/</g, '\\u003c')
      .replace(/>/g, '\\u003e')
      .replace(/&/g, '\\u0026')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');
  }

  function buildXhsInteractiveExportPayload() {
    const analysis = xhsObject(xhsAnalysis);
    const pgy = xhsObject(analysis.pgy);
    const spotlight = xhsObject(analysis.spotlight);
    return {
      schema: 'xhsInteractiveExportV1',
      schemaVersion: 1,
      pgy: {
        sourceAccountId: xhsSourceAccountFilters.pgy,
        facts: xhsArray(pgy.facts),
        dateRange: currentXhsPgyDateRange(analysis, pgy),
        spuName: xhsPgySpuName,
        projectName: xhsPgyProjectName,
        searchKeywordProfile: xhsObject(pgy.searchKeywordProfile),
        searchClassification: xhsObject(pgy.searchClassification),
        scopeKey: analysis.storeId ? 'store:' + String(analysis.storeId) : '*',
        searchFilters: normalizedXhsPgySearchFilters(xhsPgySearchFilters),
        asOf: currentShanghaiDate(),
        coverage: String(pgy.coverage || ''),
      },
      spotlight: {
        sourceAccountId: xhsSourceAccountFilters.juguang,
        daily: xhsArray(spotlight.daily),
        byAccount: xhsArray(spotlight.byAccount),
        mode: xhsJuguangMode,
        groupBy: normalizedXhsGroupBy(xhsPlacementFactsUnavailable(spotlight.daily)),
        filters: {
          accountIds: xhsArray(xhsJuguangFilters.accountIds),
          marketingObjectives: xhsArray(xhsJuguangFilters.marketingObjectives),
          placementTypes: xhsArray(xhsJuguangFilters.placementTypes),
        },
      },
      star: { filters: { ...xhsStarFilters } },
      notes: { filters: { ...xhsNoteFilters }, previewLimit: 20 },
    };
  }

  // Serialized into the standalone HTML export. Keep this function completely
  // self-contained: exported reports have a restrictive CSP and make no network
  // requests, so every filter operates only on the hydrated snapshot below.
  function xhsInteractiveExportRuntime() {
    var snapshotNode = document.querySelector && document.querySelector('#xhs-export-snapshot');
    if (!snapshotNode || typeof window === 'undefined' || !window.XhsReportModel) return;
    var snapshot;
    try {
      snapshot = JSON.parse(snapshotNode.textContent || '{}');
    } catch (error) {
      return;
    }
    if (!snapshot || snapshot.schema !== 'xhsInteractiveExportV1') return;
    var model = window.XhsReportModel;
    var pgyProjectName = String(snapshot.pgy && snapshot.pgy.projectName || '');
    var pgySearchProfileId = String(snapshot.pgy && snapshot.pgy.searchKeywordProfile &&
      snapshot.pgy.searchKeywordProfile.id || '');
    var pgySearchDimensions = ['commercialCategory', 'relevance', 'intent'];
    var pgySearchTotalAttributes = {
      commercialCategory: 'data-xhs-pgy-search-total="commercialCategory"',
      relevance: 'data-xhs-pgy-search-total="relevance"',
      intent: 'data-xhs-pgy-search-total="intent"',
    };
    var pgySearchFilters = pgySearchDimensions.reduce(function (filters, key) {
      filters[key] = String(snapshot.pgy && snapshot.pgy.searchFilters &&
        snapshot.pgy.searchFilters[key] || '');
      return filters;
    }, {});
    var list = function (value) { return Array.isArray(value) ? value : []; };
    var object = function (value) {
      return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    };
    var number = function (value) {
      if (value === null || value === undefined || value === '') return null;
      var parsed = Number(String(value).replace(/[,，¥￥\s]/g, '').replace(/%$/, ''));
      if (!Number.isFinite(parsed)) return null;
      return /%$/.test(String(value)) ? parsed / 100 : parsed;
    };
    var divide = function (top, bottom) {
      var numerator = number(top);
      var denominator = number(bottom);
      return numerator === null || denominator === null || denominator === 0 ? null : numerator / denominator;
    };
    var integer = function (value) {
      var parsed = number(value);
      return parsed === null ? '—' : Math.round(parsed).toLocaleString('zh-CN');
    };
    var searchScore = function (value) {
      var parsed = number(value);
      return parsed === null || parsed < 0 ? '-' : integer(parsed);
    };
    var money = function (value) {
      var parsed = number(value);
      return parsed === null ? '—' : '¥' + parsed.toLocaleString('zh-CN', {
        minimumFractionDigits: 0, maximumFractionDigits: 2,
      });
    };
    var percent = function (value, digits) {
      var parsed = number(value);
      var precision = digits == null ? 1 : Number(digits);
      return parsed === null ? '—' : (parsed * 100).toLocaleString('zh-CN', {
        minimumFractionDigits: precision, maximumFractionDigits: precision,
      }) + '%';
    };
    var compactPercent = function (value) {
      var parsed = number(value);
      return parsed === null ? '—' : (parsed * 100).toLocaleString('zh-CN', {
        minimumFractionDigits: 0, maximumFractionDigits: 2,
      }) + '%';
    };
    var decimal = function (value, digits) {
      var parsed = number(value);
      var precision = digits == null ? 2 : Number(digits);
      return parsed === null ? '—' : parsed.toLocaleString('zh-CN', {
        minimumFractionDigits: precision, maximumFractionDigits: precision,
      });
    };
    var escape = function (value) {
      return String(value == null ? '' : value).replace(/[&<>"']/g, function (character) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character];
      });
    };
    var status = function (kind, copy) {
      var node = document.querySelector('[data-xhs-export-filter-status="' + kind + '"]');
      if (node) node.textContent = copy;
    };
    var nested = function (source, path) {
      return String(path || '').split('.').reduce(function (value, key) {
        return value == null ? null : value[key];
      }, source);
    };
    var setMetric = function (path, value, formatter) {
      Array.from(document.querySelectorAll('[data-xhs-export-metric="' + path + '"]')).forEach(function (node) {
        node.textContent = formatter(value);
      });
    };
    var safeNoteUrl = function (fact) {
      var noteId = String(fact && fact.noteId || '').trim();
      var explicit = String(fact && fact.noteUrl || '').trim();
      try {
        var url = new URL(explicit);
        var match = url.pathname.match(/^\/explore\/([^/]+)\/?$/i);
        var pathNoteId = match ? decodeURIComponent(match[1]) : '';
        var token = String(url.searchParams.get('xsec_token') || '').trim();
        var keys = Array.from(url.searchParams.keys());
        if (url.protocol === 'https:' && url.hostname.toLowerCase() === 'www.xiaohongshu.com' &&
            !url.username && !url.password && !url.hash && noteId && pathNoteId === noteId &&
            token.length >= 8 && url.searchParams.get('xsec_source') === 'pc_pgyexport' &&
            keys.length === 2 && keys.indexOf('xsec_token') >= 0 && keys.indexOf('xsec_source') >= 0) {
          return explicit;
        }
      } catch (error) {}
      return '';
    };

    function renderPgyChart(kind, rows) {
      var root = document.querySelector('[data-xhs-export-pgy-chart="' + kind + '"]');
      if (!root) return;
      var source = list(rows);
      var maximum = Math.max.apply(Math, [1].concat(source.map(function (row) {
        return Math.max(0, number(row && row.noteCount) || 0);
      })));
      var heading = kind === 'monthly' ? '按月发布笔记' : '达人粉丝量级';
      var empty = kind === 'monthly' ? '当前日期范围暂无发布笔记。' : '暂无可用的达人粉丝量级数据。';
      root.innerHTML = '<figcaption>' + heading + '</figcaption>' + (source.length
        ? source.map(function (row) {
          var count = Math.max(0, number(row && row.noteCount) || 0);
          var label = kind === 'monthly' ? row && row.month : row && row.label;
          var suffix = kind === 'followers'
            ? ' <small>平均合作费用 ' + escape(money(row && row.averageCooperationCost)) + '</small>' : '';
          return '<div class="xhs-bar-row" role="listitem"><span class="xhs-bar-label">' +
            escape(label || '未知') + '</span><div class="xhs-bar-track" aria-hidden="true"><i class="xhs-bar-fill" style="--xhs-bar:' +
            Math.max(count ? 3 : 0, count / maximum * 100).toFixed(2) + '%"></i></div><strong class="xhs-chart-value">' +
            escape(integer(count)) + ' 篇' + suffix + '</strong></div>';
        }).join('') : '<p class="xhs-empty-state">' + empty + '</p>');
    }

    function renderPgySearchKeywordNotes(row) {
      var notes = list(row && row.notes);
      if (!notes.length) return '<span class="xhs-muted">暂无笔记明细</span>';
      var rows = notes.map(function (note) {
        var noteUrl = safeNoteUrl(note);
        var title = escape(note && note.title || '未命名笔记');
        var titleMarkup = noteUrl ? '<a class="xhs-note-detail-link" href="' + escape(noteUrl) +
          '" target="_blank" rel="noopener noreferrer">' + title + '</a>' :
          '<span>' + title + '</span><small class="xhs-note-link-unavailable">暂缺平台官方链接</small>';
        return '<tr data-xhs-pgy-search-note-id="' + escape(note && note.noteId || '') + '"><td>' +
          escape(note && note.publishDate || '—') + '</td><td>' + titleMarkup + '</td><td>' +
          integer(note && note.impressions) + '</td><td>' + integer(note && note.reads) + '</td><td>' +
          compactPercent(note && note.clickRate) + '</td><td>' +
          compactPercent(note && note.impressionContribution) + '</td></tr>';
      }).join('');
      return '<details class="xhs-pgy-keyword-notes"><summary>查看 ' + integer(notes.length) +
        ' 篇</summary><div><table><thead><tr><th>发布日期</th><th>笔记</th><th>该词曝光</th>' +
        '<th>该词阅读</th><th>点击率</th><th>曝光贡献</th></tr></thead><tbody>' + rows +
        '</tbody></table></div></details>';
    }

    function pgySearchKeywordTotal(keywords) {
      var rows = list(keywords);
      var impressionsComplete = rows.every(function (row) {
        return number(row && row.impressions) !== null;
      });
      var readsComplete = rows.every(function (row) { return number(row && row.reads) !== null; });
      var impressions = impressionsComplete ? rows.reduce(function (sum, row) {
        return sum + number(row && row.impressions);
      }, 0) : null;
      var reads = readsComplete ? rows.reduce(function (sum, row) {
        return sum + number(row && row.reads);
      }, 0) : null;
      var noteIds = new Set();
      rows.forEach(function (row) {
        list(row && row.notes).forEach(function (note) {
          var noteId = String(note && note.noteId || '');
          if (noteId) noteIds.add(noteId);
        });
      });
      return {
        keywordCount: rows.length,
        impressions: impressions,
        reads: reads,
        clickRate: impressions !== null && reads !== null && impressions > 0 ? reads / impressions : null,
        noteCount: noteIds.size,
      };
    }

    function pgySearchKeywordView(keywords, filters) {
      if (typeof model.filterPgySearchKeywords === 'function') {
        return model.filterPgySearchKeywords(keywords, filters);
      }
      var filtered = list(keywords).filter(function (row) {
        return pgySearchDimensions.every(function (key) {
          return !filters[key] || String(row && row[key] || '') === String(filters[key]);
        });
      });
      return {
        keywords: filtered,
        summaries: typeof model.summarizePgySearchKeywords === 'function'
          ? model.summarizePgySearchKeywords(filtered) : {},
        total: pgySearchKeywordTotal(filtered),
      };
    }

    function syncPgySearchFilterControls(keywords) {
      pgySearchDimensions.forEach(function (key) {
        if (pgySearchFilters[key] && !list(keywords).some(function (row) {
          return String(row && row[key] || '') === pgySearchFilters[key];
        })) pgySearchFilters[key] = '';
      });
      Array.from(document.querySelectorAll('[data-xhs-pgy-search-filter]')).forEach(function (control) {
        var key = String(control.getAttribute('data-xhs-pgy-search-filter') || '');
        if (!pgySearchDimensions.includes(key)) return;
        if (control.hasAttribute('data-xhs-pgy-search-value')) {
          control.setAttribute('aria-pressed', String(
            pgySearchFilters[key] === String(control.getAttribute('data-xhs-pgy-search-value') || '')
          ));
        } else {
          control.value = pgySearchFilters[key];
        }
      });
      var clear = document.querySelector('[data-xhs-pgy-search-clear]');
      if (clear) clear.disabled = !pgySearchDimensions.some(function (key) { return pgySearchFilters[key]; });
    }

    function renderPgySearchSummaryRows(keywords) {
      pgySearchDimensions.forEach(function (key) {
        var facetFilters = Object.assign({}, pgySearchFilters);
        facetFilters[key] = '';
        var facetView = pgySearchKeywordView(keywords, facetFilters);
        var dimension = object(facetView.summaries && facetView.summaries[key]);
        var body = document.querySelector('[data-xhs-export-pgy-search-summary-body="' + key + '"]');
        var rate = document.querySelector('[data-xhs-export-pgy-search-summary-rate="' + key + '"]');
        if (rate) rate.textContent = '整体加权点击率 ' + compactPercent(dimension.totalClickRate);
        if (!body) return;
        var rows = list(dimension.rows).filter(function (row) {
          return (number(row && row.keywordCount) || 0) > 0;
        });
        var totalRow = '<tr class="xhs-total-row" ' + pgySearchTotalAttributes[key] +
          '><th scope="row">可选词汇总</th><td>' + integer(dimension.totalKeywords || 0) + '</td><td>' +
          integer(dimension.totalImpressions) + ' <small>(100%)</small></td><td>' +
          integer(dimension.totalReads) + '</td><td>' + compactPercent(dimension.totalClickRate) +
          '</td><td>' + integer(dimension.totalNoteCount || 0) + '</td></tr>';
        body.innerHTML = totalRow + (rows.length ? rows.map(function (row) {
          var value = String(row && row.value || '未分类');
          return '<tr><th scope="row"><button type="button" class="xhs-pgy-keyword-filter-button" ' +
            'data-xhs-pgy-search-filter="' + escape(key) + '" data-xhs-pgy-search-value="' +
            escape(value) + '" aria-pressed="' + String(pgySearchFilters[key] === value) + '">' +
            escape(value) + '</button></th><td>' +
            integer(row && row.keywordCount) + '</td><td>' + integer(row && row.impressions) +
            ' <small>(' + compactPercent(row && row.exposureShare) + ')</small></td><td>' +
            integer(row && row.reads) + '</td><td>' + compactPercent(row && row.clickRate) +
            '</td><td>' + integer(row && row.noteCount) + '</td></tr>';
        }).join('') : '<tr><td colspan="6">暂无可比较数据。</td></tr>');
      });
    }

    function renderPgySearchKeywordRows(summary) {
      var body = document.querySelector('[data-xhs-export-pgy-search-body]');
      if (!body) return;
      var coverage = object(summary && summary.searchKeywordCoverage);
      var allKeywords = list(summary && summary.searchKeywords);
      syncPgySearchFilterControls(allKeywords);
      var filteredView = pgySearchKeywordView(allKeywords, pgySearchFilters);
      var keywords = list(filteredView.keywords);
      var keywordTotal = object(filteredView.total);
      var searchMetricFormatters = {
        keywordCount: integer,
        noteCount: integer,
        impressions: integer,
        reads: integer,
        clickRate: compactPercent,
      };
      Object.keys(searchMetricFormatters).forEach(function (key) {
        var metric = document.querySelector('[data-xhs-pgy-search-metric="' + key + '"]');
        if (metric) metric.textContent = searchMetricFormatters[key](keywordTotal[key]);
      });
      var total = Math.max(0, number(coverage.totalNoteCount) || 0);
      var covered = Math.max(0, number(coverage.coveredNoteCount) || 0);
      var missing = Math.max(0, total - covered);
      var coverageNode = document.querySelector('[data-xhs-export-pgy-search-coverage]');
      if (coverageNode) coverageNode.textContent = '搜索词采集覆盖 ' + integer(covered) + ' / ' +
        integer(total) + ' 篇';
      var noteNode = document.querySelector('[data-xhs-export-pgy-search-note]');
      if (noteNode) noteNode.textContent = '已展示 ' + integer(keywords.length) + ' / ' +
        integer(allKeywords.length) + ' 个聚合词，按曝光降序排列' + (missing > 0
        ? '；另有 ' + integer(missing) + ' 篇采集失败或来自未采集该字段的旧归档，未计入表内。'
        : '；请求成功但无搜索流量的笔记也计为已覆盖。');
      var emptyCopy = '当前筛选范围暂无搜索关键词数据。';
      if (total === 0) emptyCopy = '当前筛选条件暂无蒲公英笔记数据。';
      else if (covered === 0 && (
        number(coverage.unavailableNoteCount) > 0 || number(coverage.failedNoteCount) > 0
      )) {
        emptyCopy = '旧归档未采集搜索来源词，或当前笔记的搜索词请求均失败。';
      }
      renderPgySearchSummaryRows(allKeywords);
      var keywordRows = keywords.length ? keywords.map(function (row) {
        return '<tr data-xhs-pgy-search-keyword="' + escape(row && row.keyword || '') + '"><th scope="row">' +
          escape(row && row.keyword || '—') + '</th><td>' +
          searchScore(row && row.searchScore) + '</td><td>' +
          escape(row && row.commercialCategory || '待确认') + '</td><td>' +
          escape(row && row.relevance || '待确认') + '</td><td>' +
          escape(row && row.intent || '意图不明确') + '</td><td><span class="xhs-classification-badge" data-source="' +
          escape(row && row.classificationSource || 'rule') + '">' +
          escape({ override: '人工', manual: '人工', fact: '店铺事实', hybrid: '历史联合分类',
            qwen: '历史模型分类', openai: '历史模型分类', rule: '行业规则', heuristic: '行业规则' }[
            String(row && row.classificationSource || '')
          ] || '规则') + '</span>' +
          (row && row.needsReview ? '<small class="xhs-review-required">待复核</small>' : '') +
          '</td><td title="' +
          escape((row && row.classificationReason || '') + '；' + (row && row.intentReason || '')) + '">' +
          escape(row && row.confidence || '低') + ' ' + compactPercent(row && row.confidenceScore) +
          '</td><td>' + integer(row && row.impressions) + '</td><td>' + integer(row && row.reads) +
          '</td><td>' + compactPercent(row && row.clickRate) + '</td><td>' +
          renderPgySearchKeywordNotes(row) + '</td><td>—</td></tr>';
      }).join('') : '<tr><td colspan="12">' + escape(emptyCopy) + '</td></tr>';
      var totalRow = '<tr class="xhs-total-row" data-xhs-pgy-search-total="keywords"><th scope="row">' +
        '当前筛选汇总 · ' + integer(keywordTotal.keywordCount || 0) + ' 个词</th><td>-</td><td colspan="5">' +
        (keywords.length === allKeywords.length ? '全部关键词' : '已按分类维度筛选') + '</td><td>' +
        integer(keywordTotal.impressions) + '</td><td>' + integer(keywordTotal.reads) + '</td><td>' +
        compactPercent(keywordTotal.clickRate) + '</td><td>' + integer(keywordTotal.noteCount || 0) +
        ' 篇</td><td>—</td></tr>';
      body.innerHTML = totalRow + keywordRows;
      syncPgySearchFilterControls(allKeywords);
    }

    function renderPgyNoteRows(summary, dateRange) {
      var body = document.querySelector('[data-xhs-export-pgy-note-body]');
      var projectSelect = document.querySelector('[data-xhs-pgy-project]');
      if (!body || !projectSelect) return;
      var facts = list(summary && summary.facts);
      var projects = Array.from(new Set(facts.map(function (fact) {
        return String(fact && fact.crossDomainProjectName || '');
      }).filter(Boolean))).sort(function (left, right) { return left.localeCompare(right, 'zh-CN'); });
      var requested = pgyProjectName;
      projectSelect.replaceChildren();
      var allOption = document.createElement('option');
      allOption.value = '';
      allOption.textContent = '全部跨域项目';
      projectSelect.appendChild(allOption);
      projects.forEach(function (name) {
        var option = document.createElement('option');
        option.value = name;
        option.textContent = name;
        projectSelect.appendChild(option);
      });
      projectSelect.value = projects.includes(requested) ? requested : '';
      pgyProjectName = String(projectSelect.value || '');
      var selectedProject = String(projectSelect.value || '');
      var filtered = facts.filter(function (fact) {
        return !selectedProject || String(fact && fact.crossDomainProjectName || '') === selectedProject;
      });
      var total = null;
      try {
        total = model.aggregatePgyFacts({
          facts: filtered, dateRange: dateRange, spuName: '', asOf: summary && summary.asOf,
          searchClassification: {
            profileId: pgySearchProfileId,
            classificationArchive: object(snapshot.pgy.searchClassification),
            scopeKey: snapshot.pgy.scopeKey || '*',
          },
        });
        if (['partial', 'unavailable'].includes(String(snapshot.pgy.coverage || ''))) {
          total.costs = { cooperation: null, platformFee: null, total: null };
        }
      } catch (error) {
        total = null;
      }
      renderPgySearchKeywordRows(total);
      var totalCosts = object(total && total.costs);
      var totalMetrics = object(total && total.metrics);
      var totalTaobao = object(total && total.taobao15d);
      var totalRow = total ? '<tr class="xhs-total-row" data-xhs-pgy-note-total><th colspan="8" scope="row">筛选后汇总</th><td>' +
        money(totalCosts.cooperation) + '</td><td>' + money(totalCosts.platformFee) + '</td><td>' + money(totalCosts.total) +
        '</td><td>' + integer(totalMetrics.impressions) + '</td><td>' + integer(totalMetrics.reads) + '</td><td>' +
        integer(totalMetrics.interactions) + '</td><td>' + integer(totalTaobao.offsiteActiveUv) + '</td><td>' +
        money(totalTaobao.offsiteActiveCost) + '</td><td>' + integer(totalTaobao.dealUv) + '</td><td>' +
        integer(totalTaobao.addCartUv) + '</td><td>' + percent(totalTaobao.addCartRate, 2) + '</td><td>' +
        percent(totalTaobao.purchaseRate, 2) + '</td></tr>' : '';
      var rows = filtered.length ? filtered.map(function (fact) {
        var author = object(fact && fact.author);
        var costs = object(fact && fact.costs);
        var metrics = object(fact && fact.metrics);
        var noteUrl = safeNoteUrl(fact);
        var title = escape(fact && fact.title || '未命名笔记');
        var titleMarkup = noteUrl ? '<a class="xhs-note-detail-link" href="' + escape(noteUrl) +
          '" target="_blank" rel="noopener noreferrer">' + title + '</a>' : title;
        return '<tr data-xhs-pgy-note-id="' + escape(fact && fact.noteId || '') + '"><td>' +
          escape(fact && fact.publishDate || '—') + '</td><td><strong>' + titleMarkup + '</strong><small>' +
          escape(fact && fact.noteId || '—') + '</small></td><td>' + escape(fact && fact.crossDomainProjectName || '—') +
          '</td><td>' + escape(fact && fact.spuName || '—') + '</td><td>' + escape(fact && fact.taobaoTaskId || '—') +
          '</td><td>' + escape(fact && fact.taskEndDate || '—') + '</td><td>' + escape(author.name || '—') +
          '</td><td>' + integer(author.followerCount) + '</td><td>' + money(costs.cooperation) + '</td><td>' +
          money(costs.platformFee) + '</td><td>' + money(costs.total) + '</td><td>' + integer(metrics.impressions) +
          '</td><td>' + integer(metrics.reads) + '</td><td>' + integer(metrics.interactions) + '</td><td>' +
          integer(metrics.taobaoOffsiteActiveUv15d) + '</td><td>' + money(metrics.taobaoOffsiteActiveCost15d) +
          '</td><td>' + integer(metrics.taobaoDealUv15d) + '</td><td>' + integer(metrics.taobaoAddCartUv15d) +
          '</td><td>' + percent(metrics.taobaoAddCartRate15d, 2) + '</td><td>' +
          percent(metrics.taobaoPurchaseRate15d, 2) + '</td></tr>';
      }).join('') : '<tr><td colspan="20">当前筛选条件暂无蒲公英笔记数据。</td></tr>';
      body.innerHTML = totalRow + rows;
      var count = document.querySelector('[data-xhs-export-pgy-note-count]');
      if (count) count.textContent = integer(filtered.length) + ' 篇';
    }

    function renderPgy() {
      var source = object(snapshot.pgy);
      var loginAccount = document.querySelector('[data-xhs-source-account="pgy"]');
      var sourceAccountId = loginAccount ? loginAccount.value : source.sourceAccountId;
      var facts = list(source.facts).filter(function (row) { return !sourceAccountId || list(row.sourceAccountIds).includes(sourceAccountId); });
      var spu = document.querySelector('[data-xhs-pgy-spu]');
      var from = document.querySelector('[data-xhs-pgy-date="from"]');
      var to = document.querySelector('[data-xhs-pgy-date="to"]');
      if (!spu || !from || !to || typeof model.aggregatePgyFacts !== 'function') return;
      var dateRange = { from: String(from.value || ''), to: String(to.value || '') };
      var summary;
      try {
        summary = model.aggregatePgyFacts({
          facts: facts, dateRange: dateRange, spuName: String(spu.value || ''), asOf: source.asOf,
          searchClassification: {
            profileId: pgySearchProfileId,
            classificationArchive: object(source.searchClassification),
            scopeKey: source.scopeKey || '*',
          },
        });
      } catch (error) {
        status('pgy', '日期范围无效：' + String(error && error.message || error));
        return;
      }
      if (['partial', 'unavailable'].includes(String(source.coverage || ''))) {
        summary.costs = { cooperation: null, platformFee: null, total: null };
      }
      var formatters = {
        'pgy.noteCount': integer,
        'pgy.starTaskNoteCount': integer,
        'pgy.overdueNoteCount': integer,
        'pgy.costs.cooperation': money,
        'pgy.costs.platformFee': money,
        'pgy.costs.total': money,
        'pgy.metrics.impressions': integer,
        'pgy.metrics.reads': integer,
        'pgy.metrics.interactions': integer,
        'pgy.metrics.readRate': percent,
        'pgy.metrics.engagementRate': percent,
        'pgy.taobao15d.offsiteActiveUv': integer,
        'pgy.taobao15d.offsiteActiveCost': money,
        'pgy.taobao15d.dealUv': integer,
        'pgy.taobao15d.addCartUv': integer,
        'pgy.taobao15d.addCartRate': function (value) { return percent(value, 2); },
        'pgy.taobao15d.purchaseRate': function (value) { return percent(value, 2); },
      };
      Object.keys(formatters).forEach(function (path) {
        setMetric(path, nested(summary, path.replace(/^pgy\./, '')), formatters[path]);
      });
      renderPgyChart('monthly', summary.monthly);
      renderPgyChart('followers', summary.followerTiers);
      renderPgyNoteRows(summary, dateRange);
      status('pgy', '已显示 ' + integer(summary.noteCount) + ' 篇笔记。');
    }

    var pgySpu = document.querySelector('[data-xhs-pgy-spu]');
    var pgyFrom = document.querySelector('[data-xhs-pgy-date="from"]');
    var pgyTo = document.querySelector('[data-xhs-pgy-date="to"]');
    var pgyProject = document.querySelector('[data-xhs-pgy-project]');
    [pgySpu, pgyFrom, pgyTo].forEach(function (control) {
      if (!control || control.disabled) return;
      control.addEventListener('change', function () {
        if (control === pgySpu && pgyProject) {
          pgyProjectName = '';
          pgyProject.value = '';
        }
        renderPgy();
      });
    });
    if (pgyProject && !pgyProject.disabled) pgyProject.addEventListener('change', function () {
      pgyProjectName = String(pgyProject.value || '');
      renderPgy();
    });
    if (typeof document.addEventListener === 'function') document.addEventListener('change', function (event) {
      var control = event.target && event.target.closest &&
        event.target.closest('[data-xhs-pgy-search-filter]');
      if (!control || control.hasAttribute('data-xhs-pgy-search-value') || control.disabled) return;
      var key = String(control.getAttribute('data-xhs-pgy-search-filter') || '');
      if (!pgySearchDimensions.includes(key)) return;
      pgySearchFilters[key] = String(control.value || '');
      renderPgy();
    });
    if (typeof document.addEventListener === 'function') document.addEventListener('click', function (event) {
      var category = event.target && event.target.closest && (
        event.target.closest('[data-xhs-pgy-search-value]') ||
        event.target.closest('[data-xhs-pgy-search-filter][data-xhs-pgy-search-value]')
      );
      if (category && !category.disabled) {
        var key = String(category.getAttribute('data-xhs-pgy-search-filter') || '');
        if (!pgySearchDimensions.includes(key)) return;
        var value = String(category.getAttribute('data-xhs-pgy-search-value') || '');
        pgySearchFilters[key] = pgySearchFilters[key] === value ? '' : value;
        renderPgy();
        return;
      }
      var clear = event.target && event.target.closest &&
        event.target.closest('[data-xhs-pgy-search-clear]');
      if (!clear || clear.disabled) return;
      pgySearchDimensions.forEach(function (key) { pgySearchFilters[key] = ''; });
      renderPgy();
    });

    var spotlight = object(snapshot.spotlight);
    var modeControl = document.querySelector('[data-xhs-juguang-mode]');
    var groupingControls = Array.from(document.querySelectorAll('[data-xhs-juguang-group-by]'));
    var multiGroupBy = list(spotlight.groupBy).slice(0, 3);
    var filterKeys = {
      account: 'accountIds', marketingObjective: 'marketingObjectives', placementType: 'placementTypes',
    };
    function juguangMetricCells(summary, platformRoi) {
      var values = object(summary);
      var spend = object(values.spend);
      var external = object(values.seedingExternal15);
      var conversion = object(values.conversion15);
      return '<td>' + money(spend.total) + '</td><td>' + money(spend.inTask) + '</td><td>' +
        money(spend.outsideTask) + '</td><td>' + money(spend.unknown) + '</td><td>' + integer(values.impressions) +
        '</td><td>' + integer(values.clicks) + '</td><td>' + integer(values.interactions) + '</td><td>' +
        integer(values.seedUsers) + '</td><td>' + integer(values.deepSeedUsers) + '</td><td>' +
        integer(external.activeUv) + '</td><td>' + money(external.calculatedCost) + '</td><td>' +
        integer(conversion.storeVisits) + '</td><td>' + integer(conversion.orders) + '</td><td>' +
        money(conversion.gmv) + '</td><td>' + decimal(conversion.calculatedRoi15, 2) + '</td><td>' +
        decimal(platformRoi == null ? conversion.platformRoi15 : platformRoi, 2) + '</td>';
    }
    function renderJuguang() {
      var body = document.querySelector('[data-xhs-export-juguang-body]');
      if (!body || !modeControl || modeControl.disabled || typeof model.aggregateSpotlight !== 'function') return;
      var checked = groupingControls.filter(function (control) { return control.checked && !control.disabled; })
        .map(function (control) { return control.value; });
      if (!checked.length) {
        var fallback = groupingControls.find(function (control) { return !control.disabled; });
        if (fallback) { fallback.checked = true; checked = [fallback.value]; }
      }
      var groupBy = modeControl.value === 'single' ? checked.slice(0, 1) : checked.slice(0, 3);
      var filters = { accountIds: [], marketingObjectives: [], placementTypes: [] };
      Array.from(document.querySelectorAll('[data-xhs-juguang-filter]')).forEach(function (control) {
        var key = filterKeys[control.getAttribute('data-xhs-juguang-filter')];
        if (key && control.value) filters[key] = [control.value];
      });
      var aggregation;
      try {
        var loginAccount = document.querySelector('[data-xhs-source-account="juguang"]');
        var sourceAccountId = loginAccount ? loginAccount.value : spotlight.sourceAccountId;
        aggregation = model.aggregateSpotlight({ rows: list(spotlight.daily).filter(function (row) {
          return !sourceAccountId || list(row.sourceAccountIds).includes(sourceAccountId);
        }), groupBy: groupBy, filters: filters });
      } catch (error) {
        status('juguang', '分组条件无效：' + String(error && error.message || error));
        return;
      }
      var dimensionLabels = { account: '广告账户', marketingObjective: '营销诉求', placementType: '投放位置' };
      var rows = [];
      var fullAccountScope = groupBy[0] === 'account' && !filters.marketingObjectives.length &&
        !filters.placementTypes.length;
      var visit = function (nodes) {
        list(nodes).forEach(function (node) {
          var level = Math.max(1, number(node && node.level) || 1);
          var platformRoi = null;
          if (fullAccountScope && level === 1 && node && node.dimension === 'account') {
            var account = list(spotlight.byAccount).find(function (row) {
              return String(row && row.key) === String(node && node.key);
            });
            platformRoi = account && account.platformRoi15;
          }
          rows.push('<tr data-xhs-juguang-level="' + level + '"><th scope="row"><span class="xhs-tree-label" style="--xhs-level:' +
            level + '"><small>' + escape(dimensionLabels[node && node.dimension] || '分组') + '</small>' +
            escape(node && (node.label || node.key) || '未知') + '</span></th>' +
            juguangMetricCells(node && node.summary, platformRoi) + '</tr>');
          visit(node && node.children);
        });
      };
      visit(aggregation.groups);
      body.innerHTML = '<tr class="xhs-total-row"><th scope="row">筛选后总计</th>' +
        juguangMetricCells(aggregation.summary, null) + '</tr>' + (rows.join('') ||
        '<tr><td colspan="17">当前筛选条件暂无聚光投放数据。</td></tr>');
      status('juguang', '已按 ' + groupBy.map(function (key) { return dimensionLabels[key] || key; }).join(' → ') +
        ' 展示。');
    }
    if (modeControl && !modeControl.disabled) modeControl.addEventListener('change', function () {
      if (modeControl.value === 'single') {
        multiGroupBy = groupingControls.filter(function (control) { return control.checked; })
          .map(function (control) { return control.value; });
        var first = multiGroupBy[0] || 'account';
        groupingControls.forEach(function (control) { control.checked = control.value === first; });
      } else {
        groupingControls.forEach(function (control) { control.checked = multiGroupBy.includes(control.value); });
      }
      renderJuguang();
    });
    Array.from(document.querySelectorAll('[data-xhs-juguang-filter]')).forEach(function (control) {
      if (!control.disabled) control.addEventListener('change', renderJuguang);
    });
    groupingControls.forEach(function (control) {
      if (control.disabled) return;
      control.addEventListener('change', function () {
        var checked = groupingControls.filter(function (item) { return item.checked && !item.disabled; });
        if (!checked.length) control.checked = true;
        if (modeControl && modeControl.value === 'single') {
          groupingControls.forEach(function (item) { item.checked = item === control; });
        } else {
          multiGroupBy = groupingControls.filter(function (item) { return item.checked && !item.disabled; })
            .slice(0, 3).map(function (item) { return item.value; });
          groupingControls.forEach(function (item) {
            if (!multiGroupBy.includes(item.value)) item.checked = false;
          });
        }
        renderJuguang();
      });
    });

    var starState = Object.assign({ projectId: '', taskId: '' }, object(snapshot.star && snapshot.star.filters));
    var starControls = Array.from(document.querySelectorAll('[data-xhs-star-filter]'));
    var starTaskSummaryDefaults = Array.from(
      document.querySelectorAll('[data-xhs-export-metric^="star.task."]')
    ).map(function (node) {
      return { node: node, text: node.textContent };
    });
    var restoreStarTaskSummary = function () {
      starTaskSummaryDefaults.forEach(function (entry) {
        entry.node.textContent = entry.text;
      });
    };
    var starValue = function (row) {
      try { return JSON.parse(row.getAttribute('data-xhs-star-values') || '{}'); } catch (error) { return {}; }
    };
    var starSum = function (rows, path, available) {
      if (!rows.length) return null;
      var total = 0;
      var observed = false;
      for (var index = 0; index < rows.length; index += 1) {
        var value = number(nested(starValue(rows[index]), path));
        if (value === null) {
          if (!available) return null;
          continue;
        }
        observed = true;
        total += value;
      }
      return observed ? total : null;
    };
    var starAggregate = function (rows, available) {
      var costs = {
        total: starSum(rows, 'costs.total', available),
        creator: starSum(rows, 'costs.creator', available),
        adInTask: starSum(rows, 'costs.adInTask', available),
      };
      var metrics = {};
      ['readUv', 'searchImpressionUv', 'storeVisitUv', 'cartUv', 'orderUv', 'gmv', 'seededProductGmv']
        .forEach(function (key) { metrics[key] = starSum(rows, 'metrics.' + key, available); });
      var derived = {
        visitRate: divide(metrics.storeVisitUv, metrics.readUv),
        visitCost: divide(costs.total, metrics.storeVisitUv),
        addCartRate: divide(metrics.cartUv, metrics.storeVisitUv),
        conversionRate: divide(metrics.orderUv, metrics.storeVisitUv),
        seededProductShare: divide(metrics.seededProductGmv, metrics.gmv),
        storeRoi: divide(metrics.gmv, costs.total),
        taskRoi: divide(metrics.seededProductGmv, costs.total),
        trafficRoi: divide(metrics.gmv, costs.adInTask),
      };
      return { costs: costs, metrics: metrics, derived: derived };
    };
    var starCells = function (aggregate) {
      return [
        money(aggregate.costs.total), money(aggregate.costs.creator), money(aggregate.costs.adInTask),
        integer(aggregate.metrics.readUv), integer(aggregate.metrics.searchImpressionUv),
        integer(aggregate.metrics.storeVisitUv), percent(aggregate.derived.visitRate, 2),
        money(aggregate.derived.visitCost), percent(aggregate.derived.addCartRate, 2),
        percent(aggregate.derived.conversionRate, 2), integer(aggregate.metrics.orderUv),
        money(aggregate.metrics.gmv), money(aggregate.metrics.seededProductGmv),
        percent(aggregate.derived.seededProductShare, 2), decimal(aggregate.derived.storeRoi, 2),
        decimal(aggregate.derived.taskRoi, 2), decimal(aggregate.derived.trafficRoi, 2),
      ];
    };
    var setStarMetrics = function (kind, aggregate) {
      var prefix = 'star.' + kind;
      var formatters = {
        'costs.total': money, 'costs.creator': money, 'costs.adInTask': money,
        'metrics.readUv': integer, 'metrics.searchImpressionUv': integer, 'metrics.storeVisitUv': integer,
        'metrics.orderUv': integer, 'metrics.gmv': money, 'metrics.seededProductGmv': money,
        'derived.visitRate': function (value) { return percent(value, 2); },
        'derived.visitCost': money,
        'derived.addCartRate': function (value) { return percent(value, 2); },
        'derived.conversionRate': function (value) { return percent(value, 2); },
        'derived.seededProductShare': function (value) { return percent(value, 2); },
        'derived.storeRoi': decimal, 'derived.taskRoi': decimal, 'derived.trafficRoi': decimal,
      };
      Object.keys(formatters).forEach(function (path) {
        setMetric(prefix + '.' + path, nested(aggregate, path), formatters[path]);
      });
    };
    var syncStarControls = function () {
      starControls.forEach(function (control) {
        var kind = control.getAttribute('data-xhs-star-filter');
        control.value = kind === 'project' ? starState.projectId : starState.taskId;
        if (kind !== 'task') return;
        Array.from(control.options).forEach(function (option) {
          var projectId = String(option.getAttribute('data-xhs-star-project-id') || '');
          var available = !option.value || !starState.projectId || !projectId || projectId === starState.projectId;
          option.hidden = !available;
          option.disabled = !available;
        });
        if (control.selectedOptions[0] && control.selectedOptions[0].disabled) {
          starState.taskId = '';
          control.value = '';
        }
      });
    };
    function applyStarFilters() {
      if (!starControls.length) return;
      syncStarControls();
      var taskProjectId = '';
      if (starState.taskId) {
        var taskOption = starControls.flatMap(function (control) {
          return control.getAttribute('data-xhs-star-filter') === 'task' ? Array.from(control.options) : [];
        }).find(function (option) { return String(option.value) === String(starState.taskId); });
        taskProjectId = String(taskOption && taskOption.getAttribute('data-xhs-star-project-id') || '');
      }
      ['task', 'project'].forEach(function (kind) {
        var root = document.querySelector('[data-xhs-star-summary-kind="' + kind + '"]');
        if (!root) return;
        var selector = kind === 'task' ? '[data-xhs-star-task][data-xhs-star-values]'
          : '[data-xhs-star-project][data-xhs-star-values]';
        var rows = Array.from(root.querySelectorAll(selector));
        var matches = rows.filter(function (row) {
          var projectId = String(row.getAttribute('data-xhs-star-project-id') || '');
          var identity = String(row.getAttribute(kind === 'task' ? 'data-xhs-star-task' : 'data-xhs-star-project') || '');
          return (!starState.projectId || projectId === starState.projectId) &&
            (!starState.taskId || (kind === 'task' ? identity === starState.taskId : projectId === taskProjectId));
        });
        var matchSet = new Set(matches);
        rows.forEach(function (row) { row.hidden = !matchSet.has(row); });
        var totalRow = root.querySelector('[data-xhs-star-total]');
        var emptyRow = root.querySelector('[data-xhs-star-empty]');
        var aggregate = starAggregate(matches, kind === 'project');
        if (totalRow) {
          totalRow.hidden = matches.length === 0;
          Array.from(totalRow.querySelectorAll('td')).forEach(function (cell, index) {
            cell.textContent = starCells(aggregate)[index] || '—';
          });
        }
        if (emptyRow) emptyRow.hidden = matches.length !== 0;
        if (kind === 'task' && !starState.projectId && !starState.taskId) {
          restoreStarTaskSummary();
        } else {
          setStarMetrics(kind, aggregate);
        }
        if (kind === 'project') {
          setMetric('star.project.count', matches.length, integer);
          setMetric('star.project.taskCount', matches.reduce(function (total, row) {
            return total + (number(row.getAttribute('data-xhs-star-task-count')) || 0);
          }, 0), integer);
        }
        var toggle = root.querySelector('[data-xhs-star-toggle="' + kind + '"]');
        var count = toggle && toggle.querySelector('span');
        if (count) count.textContent = integer(matches.length) + (kind === 'project' ? ' 个项目' : ' 个任务');
        status('star-' + kind, '已筛选 ' + integer(matches.length) + (kind === 'project' ? ' 个项目。' : ' 个任务。'));
      });
    }
    starControls.forEach(function (control) {
      if (control.disabled) return;
      control.addEventListener('change', function () {
        var kind = control.getAttribute('data-xhs-star-filter');
        if (kind === 'project') {
          starState.projectId = String(control.value || '');
          starState.taskId = '';
        } else if (kind === 'task') {
          starState.taskId = String(control.value || '');
        }
        applyStarFilters();
      });
    });

    var noteRows = Array.from(document.querySelectorAll('[data-xhs-export-note-row]'));
    var noteControls = Array.from(document.querySelectorAll('[data-xhs-note-filter],[data-xhs-note-date]'));
    var noteToggle = document.querySelector('[data-xhs-note-toggle]');
    var noteSummary = document.querySelector('.xhs-note-browser-summary');
    var noteTotalRow = document.querySelector('[data-xhs-note-total]');
    var noteEmptyRow = document.querySelector('[data-xhs-export-note-empty]');
    var notesExpanded = false;
    var noteValues = function (row) {
      try { return JSON.parse(row.getAttribute('data-xhs-note-values') || '{}'); } catch (error) { return {}; }
    };
    var sumKnown = function (rows, key) {
      if (!rows.length) return null;
      var total = 0;
      for (var index = 0; index < rows.length; index += 1) {
        var value = number(noteValues(rows[index])[key]);
        if (value === null) return null;
        total += value;
      }
      return total;
    };
    var updateNoteTotal = function (rows) {
      if (!noteTotalRow) return;
      var totals = {};
      ['creator', 'allJuguang', 'total', 'periodTotal', 'inTaskJuguang', 'outsideTaskJuguang',
        'pgyImpressions', 'pgyReads', 'pgyInteractions', 'starReadUv', 'storeVisitUv', 'cartUv',
        'orderUv', 'storeGmv', 'seededProductGmv'].forEach(function (key) {
        totals[key] = sumKnown(rows, key);
      });
      var derived = {
        visitCost: divide(totals.periodTotal, totals.storeVisitUv),
        visitRate: divide(totals.storeVisitUv, totals.starReadUv),
        addCartRate: divide(totals.cartUv, totals.storeVisitUv),
        conversionRate: divide(totals.orderUv, totals.storeVisitUv),
        seededProductShare: divide(totals.seededProductGmv, totals.storeGmv),
        storeRoi: divide(totals.storeGmv, totals.periodTotal),
        taskRoi: divide(totals.seededProductGmv, totals.periodTotal),
        trafficRoi: divide(totals.storeGmv, totals.inTaskJuguang),
      };
      var display = {
        creator: money, allJuguang: money, total: money, periodTotal: money,
        outsideTaskJuguang: money, visitCost: money,
        pgyImpressions: integer, pgyReads: integer, pgyInteractions: integer,
        starReadUv: integer, storeVisitUv: integer,
        visitRate: function (value) { return percent(value, 2); },
        addCartRate: function (value) { return percent(value, 2); },
        conversionRate: function (value) { return percent(value, 2); },
        orderUv: integer, storeGmv: money, seededProductGmv: money,
        seededProductShare: function (value) { return percent(value, 2); },
        storeRoi: decimal, taskRoi: decimal, trafficRoi: decimal,
      };
      Object.keys(display).forEach(function (key) {
        var cell = noteTotalRow.querySelector('[data-xhs-note-total-value="' + key + '"]');
        if (cell) cell.textContent = display[key](Object.prototype.hasOwnProperty.call(derived, key) ? derived[key] : totals[key]);
      });
    };
    var updateTaskOptions = function () {
      var project = document.querySelector('[data-xhs-note-filter="project"]');
      var task = document.querySelector('[data-xhs-note-filter="task"]');
      if (!project || !task) return;
      var selectedProject = String(project.value || '');
      Array.from(task.options).forEach(function (option) {
        var projectId = String(option.getAttribute('data-xhs-note-project-id') || '');
        var available = !option.value || !selectedProject || !projectId || projectId === selectedProject;
        option.hidden = !available;
        option.disabled = !available;
      });
      if (task.selectedOptions[0] && task.selectedOptions[0].disabled) task.value = '';
    };
    function applyNoteFilters() {
      if (!noteRows.length) return;
      var project = document.querySelector('[data-xhs-note-filter="project"]');
      var task = document.querySelector('[data-xhs-note-filter="task"]');
      var spu = document.querySelector('[data-xhs-note-filter="spu"]');
      var from = document.querySelector('[data-xhs-note-date="from"]');
      var to = document.querySelector('[data-xhs-note-date="to"]');
      var matches = noteRows.filter(function (row) {
        var projects = String(row.getAttribute('data-xhs-note-project') || '').split(',').filter(Boolean);
        var tasks = String(row.getAttribute('data-xhs-note-task') || '').split(',').filter(Boolean);
        var publishDate = String(row.getAttribute('data-xhs-note-publish-date') || '');
        return (!project || !project.value || projects.includes(String(project.value))) &&
          (!task || !task.value || tasks.includes(String(task.value))) &&
          (!spu || !spu.value || String(row.getAttribute('data-xhs-note-spu') || '') === String(spu.value)) &&
          (!from || !from.value || publishDate && publishDate >= String(from.value)) &&
          (!to || !to.value || publishDate && publishDate <= String(to.value));
      });
      var previewLimit = Number(snapshot.notes && snapshot.notes.previewLimit) || 20;
      var visibleLimit = notesExpanded ? matches.length : Math.min(previewLimit, matches.length);
      var visibleSet = new Set(matches.slice(0, visibleLimit));
      noteRows.forEach(function (row) { row.hidden = !visibleSet.has(row); });
      if (noteTotalRow) noteTotalRow.hidden = matches.length === 0;
      if (noteEmptyRow) noteEmptyRow.hidden = matches.length !== 0;
      if (noteToggle) {
        noteToggle.hidden = matches.length <= previewLimit;
        noteToggle.textContent = notesExpanded ? '收起' : '查看更多';
        noteToggle.setAttribute('aria-expanded', String(notesExpanded));
      }
      if (noteSummary) {
        if (noteSummary.firstChild && noteSummary.firstChild.nodeType === 3) {
          noteSummary.firstChild.nodeValue = '显示 ' + visibleLimit + ' / ' + matches.length;
        }
        noteSummary.setAttribute('data-xhs-note-visible-count', String(visibleLimit));
        noteSummary.setAttribute('data-xhs-note-total-count', String(matches.length));
      }
      updateNoteTotal(matches);
      status('notes', '已筛选 ' + integer(matches.length) + ' 篇笔记。');
    }
    noteControls.forEach(function (control) {
      if (control.disabled) return;
      control.addEventListener('change', function () {
        if (control.getAttribute('data-xhs-note-filter') === 'project') {
          var task = document.querySelector('[data-xhs-note-filter="task"]');
          if (task) task.value = '';
          updateTaskOptions();
        }
        notesExpanded = false;
        applyNoteFilters();
      });
    });
    Array.from(document.querySelectorAll("[data-xhs-note-toggle]")).forEach(function (button) {
      button.addEventListener('click', function () {
        notesExpanded = button.getAttribute('aria-expanded') !== 'true';
        applyNoteFilters();
      });
    });
    updateTaskOptions();
    Array.from(document.querySelectorAll('[data-xhs-source-account]')).forEach(function (control) {
      control.addEventListener('change', function () {
        if (control.getAttribute('data-xhs-source-account') === 'pgy') renderPgy();
        else renderJuguang();
      });
    });
    renderPgy();
    renderJuguang();
    applyStarFilters();
    applyNoteFilters();
  }

  function cleanXhsExportMarkup(markup) {
    const template = document.createElement('template');
    template.innerHTML = markup;
    template.content.querySelectorAll([
      '[data-xhs-panel="account-overview"]', '[data-xhs-panel="platform-evidence"]',
      '.xhs-source-grid', '.xhs-quality-panel', '.xhs-pgy-keyword-rules',
      '.xhs-panel-heading p', '.xhs-panel-heading > b', '.xhs-control-note',
      '[data-xhs-cost-matching] > p', '.xhs-classification-state',
      '[data-xhs-reclassify]', '.xhs-keyword-correct', '[data-xhs-classification-settings]',
      '[data-xhs-classification-resume]', '[data-xhs-classification-retry-save]',
    ].join(',')).forEach(element => element.remove());
    // Remove explanatory captions, not amounts, data coverage or filter controls.
    template.content.querySelectorAll('.xhs-subsection-heading > span, p').forEach(element => {
      if (/口径|逐级归属|不均摊|技术详情|修复过程|对账|完整性校验/.test(element.textContent || '')) element.remove();
    });
    return template.innerHTML;
  }

  function cleanExportReportCaptions(markup) {
    const template = document.createElement('template');
    template.innerHTML = markup;
    template.content.querySelectorAll('.wxt-report-foot').forEach(element => element.remove());
    template.content.querySelectorAll('p').forEach(element => {
      if (!/口径|技术说明|修复说明/.test(element.textContent || '')) return;
      if (/估算/.test(element.textContent || '')) element.textContent = '估算';
      else element.remove();
    });
    template.content.querySelectorAll('details').forEach(element => {
      const summary = element.querySelector('summary');
      if (summary && /原始字段|技术详情|口径说明/.test(summary.textContent || '')) element.remove();
    });
    template.content.querySelectorAll('td, label').forEach(element => {
      Array.from(element.childNodes || []).forEach(node => {
        if (node.nodeType === 3) node.textContent = String(node.textContent || '')
          .replace(/归因口径/g, '归因方式').replace(/日口径/g, '日');
      });
    });
    return template.innerHTML;
  }

  function buildExportReportDocument(metadata) {
    const meta = metadata && typeof metadata === 'object' ? metadata : {};
    const normalizeEmbeddedBody = (markup, options) => {
      const template = document.createElement('template');
      template.innerHTML = sanitizeExportMarkup(markup);
      const duplicateHeader = template.content.querySelector('.wxt-report-head');
      if (duplicateHeader) duplicateHeader.remove();
      if (options && options.stripShortVideoActions) {
        stripShortVideoExportActions(template.content);
      }
      return applyExportTableLimits(template.innerHTML, options);
    };
    const missingSection = (section) => {
      const platformDiagnostics = XHS_REPORT_SECTION_KEYS.includes(section) &&
        xhsPlatformSelected(section) && xhsStatusBelongsToCurrentReport()
        ? buildXhsSourceCardsMarkup(null, [section])
        : '';
      return platformDiagnostics + '<div class="export-missing"><strong>本模块未生成</strong><p>' +
        escapeHtml(sectionError(section) || '本次任务未选择该平台，或平台未返回可用数据。') + '</p></div>';
    };
    const initialGuangheView = guangheView === 'asset' ? 'asset' : 'channel';
    const guangheViews = sectionHasData('guanghe')
      ? '<div class="export-subnav" role="tablist" aria-label="光合诊断视角">' +
        '<button id="export-guanghe-tab-channel" class="' + (initialGuangheView === 'channel' ? 'active' : '') +
        '" type="button" role="tab" aria-selected="' + (initialGuangheView === 'channel' ? 'true' : 'false') +
        '" aria-controls="export-guanghe-panel-channel" tabindex="' + (initialGuangheView === 'channel' ? '0' : '-1') +
        '" data-export-guanghe-view="channel">渠道视角</button>' +
        '<button id="export-guanghe-tab-asset" class="' + (initialGuangheView === 'asset' ? 'active' : '') +
        '" type="button" role="tab" aria-selected="' + (initialGuangheView === 'asset' ? 'true' : 'false') +
        '" aria-controls="export-guanghe-panel-asset" tabindex="' + (initialGuangheView === 'asset' ? '0' : '-1') +
        '" data-export-guanghe-view="asset">资产视角</button></div>' +
        '<div id="export-guanghe-panel-channel" role="tabpanel" aria-labelledby="export-guanghe-tab-channel"' +
        ' data-export-guanghe-panel="channel"' + (initialGuangheView === 'channel' ? '' : ' hidden') + '>' +
        buildGuangheMarkup('channel', false, { exportMode: true }) + '</div>' +
        '<div id="export-guanghe-panel-asset" role="tabpanel" aria-labelledby="export-guanghe-tab-asset"' +
        ' data-export-guanghe-panel="asset"' + (initialGuangheView === 'asset' ? '' : ' hidden') + '>' +
        buildGuangheMarkup('asset', false, { exportMode: true }) + '</div>'
      : missingSection('guanghe');
    const sections = [
      {
        key: 'flow', index: 1, label: '流量诊断', title: '生意参谋流量诊断',
        subtitle: '最近30个完整自然日 · 内容指标来自光合资产总览',
        hasData: sectionHasData('flow'),
        content: sectionHasData('flow')
          ? applyExportTableLimits(buildFlowMarkup(), { tableIdPrefix: 'flow' }) : missingSection('flow'),
      },
      {
        key: 'guanghe', index: 2, label: '光合渠道诊断', title: '光合渠道诊断',
        subtitle: '渠道视角与资产视角', hasData: sectionHasData('guanghe'), content: guangheViews,
      },
      {
        key: 'wxt', index: 3, label: '万相台报告', title: '万相台营销报告',
        subtitle: '营销场景、花费结构与投放效果', hasData: sectionHasData('wxt'),
        content: sectionHasData('wxt')
          ? normalizeEmbeddedBody(normalizeWxtMarketingMarkup(wxtReport.marketing.markup), {
            tableIdPrefix: 'wxt',
          })
          : missingSection('wxt'),
      },
      {
        key: 'shortVideo', index: 4, label: '短视频诊断', title: '短视频诊断',
        subtitle: '免费内容与付费投放综合诊断', hasData: sectionHasData('shortVideo'),
        content: sectionHasData('shortVideo')
          ? normalizeEmbeddedBody(normalizeWxtShortVideoMarkup(wxtReport.shortVideo.markup), {
            stripShortVideoActions: true,
            tableIdPrefix: 'short-video',
          })
          : missingSection('shortVideo'),
      },
      {
        key: 'dmp', index: 5, label: '内容人群画像', title: '内容人群画像诊断',
        subtitle: '达摩盘 · 年龄与消费能力等级', hasData: sectionHasData('dmp'),
        content: sectionHasData('dmp')
          ? applyExportTableLimits(buildDmpMarkup(), { tableIdPrefix: 'dmp' }) : missingSection('dmp'),
      },
      {
        key: 'adstar', index: 6, label: '淘宝星河', title: '淘宝星河分析报告',
        subtitle: '店铺 → 项目 → 任务汇总 · 笔记独立筛选',
        hasData: sectionHasData('adstar'),
        content: sectionHasData('adstar')
          ? cleanXhsExportMarkup(buildXhsMarkup({ staticExport: true, interactiveExport: true, platform: 'adstar' }))
          : missingSection('adstar'),
      },
      {
        key: 'pgy', index: 7, label: '蒲公英', title: '蒲公英分析报告',
        subtitle: '报备笔记、合作金额、平台服务费与内容表现',
        hasData: sectionHasData('pgy'),
        content: sectionHasData('pgy')
          ? cleanXhsExportMarkup(buildXhsMarkup({ staticExport: true, interactiveExport: true, platform: 'pgy' }))
          : missingSection('pgy'),
      },
      {
        key: 'juguang', index: 8, label: '聚光', title: '聚光分析报告',
        subtitle: '账户 → 营销诉求 → 投放位置 · 星河任务期对齐',
        hasData: sectionHasData('juguang'),
        content: sectionHasData('juguang')
          ? cleanXhsExportMarkup(buildXhsMarkup({ staticExport: true, interactiveExport: true, platform: 'juguang' }))
          : missingSection('juguang'),
      },
    ];
    const firstAvailable = sections.find((section) => section.hasData);
    const requestedSection = activeSection === 'xiaohongshu'
      ? (XHS_REPORT_SECTION_KEYS.find((section) => sectionHasData(section)) || 'adstar')
      : activeSection;
    const initialSection = sectionHasData(requestedSection)
      ? requestedSection
      : (firstAvailable ? firstAvailable.key : sections[0].key);
    const tabs = sections.map((section) => '<button class="export-tab' +
      (section.key === initialSection ? ' active' : '') + (section.hasData ? ' has-data' : ' is-missing') +
      '" id="export-tab-' + section.key + '" type="button" role="tab" aria-selected="' +
      (section.key === initialSection ? 'true' : 'false') + '" aria-controls="export-panel-' + section.key +
      '" tabindex="' + (section.key === initialSection ? '0' : '-1') + '" data-export-section="' + section.key + '">' +
      '<span>' + String(section.index).padStart(2, '0') + '</span><strong>' + section.label + '</strong><small>' +
      (section.hasData ? '已生成' : '未生成') + '</small></button>').join('');
    const panels = sections.map((section) => '<section id="export-panel-' + section.key +
      '" class="export-section" role="tabpanel" aria-labelledby="export-tab-' + section.key +
      '" tabindex="0" data-export-panel="' + section.key + '"' +
      (section.key === initialSection ? '' : ' hidden') + '><header class="export-section-head"><div><span>' +
      String(section.index).padStart(2, '0') + ' / ' + String(sections.length).padStart(2, '0') +
      '</span><h1>' + section.title + '</h1><p>' + section.subtitle +
      '</p></div></header><div class="export-section-body">' + cleanExportReportCaptions(section.content) + '</div></section>').join('');
    const sharedViewerStyles = collectExportViewerStyles();
    const standaloneModuleStyles = sharedViewerStyles || (
      XHS_EXPORT_STYLES + GUANGHE_EXPORT_STYLES + dmpExportStyles()
    );
    const css = '*{box-sizing:border-box}html{min-width:320px}body{margin:0;background:#eef1f5;color:#182230;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC",sans-serif;letter-spacing:0}' +
      'button,select{font:inherit}button:focus-visible,select:focus-visible{outline:3px solid rgba(11,103,209,.28);outline-offset:2px}' +
      '[hidden]{display:none!important}.export-cover{display:flex;max-width:1340px;align-items:flex-end;justify-content:space-between;gap:24px;margin:24px auto 0;padding:24px 28px;background:#fff;border-top:4px solid #0b67d1}.export-cover span{color:#0b67d1;font-size:11px;font-weight:750;letter-spacing:.08em}.export-cover h1{margin:7px 0 5px;font-size:28px}.export-cover p{margin:0;color:#667085;font-size:13px}.export-cover time{color:#667085;font-size:12px;white-space:nowrap}' +
      '.export-shell{display:grid;max-width:1340px;min-height:680px;grid-template-columns:190px minmax(0,1fr);margin:18px auto 28px;overflow:hidden;border:1px solid #dfe4ea;background:#fff}' +
      '.export-index{padding:10px;border-right:1px solid #dfe4ea;background:#f8fafc}.export-tab{display:grid;width:100%;min-height:42px;grid-template-columns:26px minmax(0,1fr) auto;align-items:center;gap:8px;margin:0 0 4px;padding:0 11px;border:0;border-left:3px solid transparent;border-radius:3px;background:transparent;color:#475467;text-align:left;cursor:pointer}.export-tab:hover{background:#eef2f6}.export-tab.active{border-left-color:#0b67d1;background:#eaf2ff;color:#0b67d1}.export-tab>span{color:#98a2b3;font-size:11px;font-weight:750}.export-tab>strong{overflow:hidden;font-size:12px;text-overflow:ellipsis;white-space:nowrap}.export-tab>small{color:#667085;font-size:10px;white-space:nowrap}.export-tab.has-data>small{color:#067647}.export-tab.is-missing{opacity:.72}' +
      '.export-stage{min-width:0;background:#f4f6f8}.export-section{min-width:0}.export-section-head{display:flex;min-height:118px;align-items:flex-end;justify-content:space-between;gap:24px;padding:24px 28px;background:#243b72;color:#fff}.export-section-head span{color:#9ec5ff;font-size:11px;font-weight:750}.export-section-head h1{margin:5px 0 6px;font-size:25px}.export-section-head p{margin:0;color:#dbe7ff;font-size:12px}.export-section-body{padding:18px 0}.export-missing{display:grid;min-height:420px;place-content:center;padding:24px;text-align:center}.export-missing strong{font-size:18px}.export-missing p{max-width:580px;margin:6px 0 0;color:#667085}' +
      '.export-subnav{display:inline-flex;margin:0 18px 18px;overflow:hidden;border:1px solid #b7c7df;border-radius:5px;background:#fff}.export-subnav button{height:34px;padding:0 14px;border:0;border-right:1px solid #b7c7df;background:#fff;color:#475467;cursor:pointer}.export-subnav button:last-child{border-right:0}.export-subnav button.active{background:#0b67d1;color:#fff;font-weight:700}' +
      '.diagnosis-kpis{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));margin:0 18px;border:1px solid #dfe4ea;background:#fff}' +
      '.diagnosis-kpis>div{padding:14px;border-right:1px solid #dfe4ea}.diagnosis-kpis span{display:block;color:#667085;font-size:11px}.diagnosis-kpis strong{display:block;margin-top:5px;font-size:20px}' +
      '.report-table-block{margin:0 18px 22px;overflow:auto;border:1px solid #dfe4ea;background:#fff}.report-table-block table{width:100%;min-width:820px;border-collapse:separate;border-spacing:0}' +
      '.report-table-block th,.report-table-block td{padding:10px 12px;border-right:1px solid #e3eaf4;border-bottom:1px solid #e3eaf4;color:#344054;font-variant-numeric:tabular-nums;text-align:left;white-space:nowrap}.report-table-block th{background:#eef4ff;color:#243b72;font-size:11px;font-weight:750}.report-table-block th:last-child,.report-table-block td:last-child{border-right:0}.report-table-block tbody tr:nth-child(even) td{background:#fbfcff}.report-table-block tbody tr:hover td{background:#f4f8ff}' +
      '.dimension-button{width:22px;height:22px;margin-right:6px;padding:0;border:1px solid #cfd6df;border-radius:3px;background:#fff;color:#475467;cursor:pointer}.dimension-child td:first-child{padding-left:34px;color:#667085}.metric-result.good{color:#067647}.metric-result.watch{color:#a34b00}' +
      '.dimension-child.export-collapsed-child td:first-child{padding-left:30px}.export-table-more{margin:0 18px 18px;display:inline-flex;height:34px;padding:0 16px;border:1px solid #b7c7df;border-radius:4px;background:#fff;color:#475467;cursor:pointer}.export-table-more:hover{background:#f4f8ff}' +
      '.xhs-source-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin:0 18px 18px}.xhs-source-card,.xhs-quality-panel{padding:16px;border:1px solid #dfe4ea;background:#fff}.xhs-source-card h3{margin:4px 0 10px}.xhs-source-card p,.xhs-source-card small{display:block;margin:5px 0;color:#667085;font-size:11px}.xhs-quality-panel{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:12px;margin:0 18px 18px}.xhs-quality-panel h3{margin:4px 0}.xhs-quality-list{grid-column:1/-1;padding:0;list-style:none}.xhs-quality-list li{display:flex;gap:10px;padding:6px 0;border-top:1px solid #edf0f3}.xhs-quality-empty,.xhs-quality-list span{color:#667085;font-size:11px}.xhs-table-heading{display:flex;justify-content:space-between;padding:13px 15px}.xhs-table-heading h3{margin:0}' +
      standaloneModuleStyles +
      sanitizeExportStyles(wxtReport && wxtReport.styles || '') +
      WXT_KPI_LAYOUT_OVERRIDES +
      WXT_CHART_LAYOUT_OVERRIDES +
      WXT_TABLE_LAYOUT_OVERRIDES +
      '.export-section-body{padding:0}.export-section-body>.report-table-block{margin-top:18px}.wxt-report{max-width:1084px!important;margin:0 auto!important}.wxt-report-head{display:none!important}' +
      '@media print{body{background:#fff}.export-cover{margin:0}.export-index{display:none}.export-shell{display:block;margin:0;border:0}.export-section-head{-webkit-print-color-adjust:exact;print-color-adjust:exact}}' +
      '@media(max-width:900px){.export-cover,.export-shell{margin-left:12px;margin-right:12px}.export-shell{grid-template-columns:1fr}.export-index{display:flex;overflow-x:auto;border-right:0;border-bottom:1px solid #dfe4ea}.export-tab{min-width:160px;margin:0 4px 0 0}}' +
      '@media(max-width:620px){.export-cover{align-items:flex-start;flex-direction:column;margin:0;padding:20px 16px}.export-cover h1{font-size:24px}.export-shell{min-height:560px;margin:0;border-right:0;border-left:0}.export-section-head{min-height:0;padding:20px 16px}.export-section-head h1{font-size:21px}.diagnosis-kpis{grid-template-columns:1fr;margin:12px}.report-table-block{margin:12px}.export-subnav{display:flex;margin:0 12px 12px}.export-subnav button{flex:1}}';
    const exportScriptNonce = 'taobao-report-export-v1';
    const exportScriptBody = [
      '(function(){var tabs=Array.from(document.querySelectorAll("[data-export-section]"));',
      'var panels=Array.from(document.querySelectorAll("[data-export-panel]"));',
      'function activate(key,focus){',
      'tabs.forEach(function(tab){var active=tab.dataset.exportSection===key;tab.classList.toggle("active",active);tab.setAttribute("aria-selected",String(active));tab.tabIndex=active?0:-1;if(active&&focus){tab.focus();tab.scrollIntoView({block:"nearest",inline:"nearest"});}});',
      'panels.forEach(function(panel){panel.hidden=panel.dataset.exportPanel!==key;});',
      '}',
      'function moveTab(event,index,items,activateItem){',
      'var next=index;',
      'if(event.key==="ArrowDown"||event.key==="ArrowRight")next=(index+1)%items.length;',
      'else if(event.key==="ArrowUp"||event.key==="ArrowLeft")next=(index+items.length-1)%items.length;',
      'else if(event.key==="Home")next=0;',
      'else if(event.key==="End")next=items.length-1;',
      'else return;event.preventDefault();activateItem(items[next],true);}',
      'tabs.forEach(function(tab,index){tab.addEventListener("click",function(){activate(tab.dataset.exportSection,false);});',
      'tab.addEventListener("keydown",function(event){moveTab(event,index,tabs,function(next,focus){activate(next.dataset.exportSection,focus);});});});',
      'var views=Array.from(document.querySelectorAll("[data-export-guanghe-view]"));',
      'var viewPanels=Array.from(document.querySelectorAll("[data-export-guanghe-panel]"));',
      'function activateView(view,focus){',
      'views.forEach(function(button){var active=button===view;button.classList.toggle("active",active);button.setAttribute("aria-selected",String(active));button.tabIndex=active?0:-1;if(active&&focus)button.focus();});',
      'viewPanels.forEach(function(panel){panel.hidden=panel.dataset.exportGuanghePanel!==view.dataset.exportGuangheView;});',
      '}',
      'views.forEach(function(view,index){view.addEventListener("click",function(){activateView(view,false);});',
      'view.addEventListener("keydown",function(event){moveTab(event,index,views,activateView);});});',
      'document.addEventListener("change",function(event){var select=event.target.closest&&event.target.closest("[data-attribution-select]");if(!select)return;',
      'var root=select.closest("[data-export-panel]")||document;root.querySelectorAll("[data-attribution-report]").forEach(function(node){node.hidden=node.getAttribute("data-attribution-report")!==select.value;});});',
      'var dimensionButtons=Array.from(document.querySelectorAll("[data-expand-view][data-expand-key]"));',
      'function setDimensionState(button){',
      'var rows=Array.prototype.filter.call(document.querySelectorAll("[data-export-parent-view][data-export-parent-key]"),function(row){return row.dataset.exportParentView===button.dataset.expandView&&row.dataset.exportParentKey===button.dataset.expandKey;});',
      'var collapsed=rows.length?rows[0].hidden:true;',
      'button.textContent=collapsed?"+":"−";',
      'button.setAttribute("aria-expanded",String(!collapsed));',
      'var label=button.getAttribute("data-expand-label")||"";',
      'button.setAttribute("aria-label",(collapsed?"展开":"收起")+label+"明细");',
      '}',
      'dimensionButtons.forEach(function(button){',
      'setDimensionState(button);',
      'button.addEventListener("click",function(){',
      'var rows=Array.prototype.filter.call(document.querySelectorAll("[data-export-parent-view][data-export-parent-key]"),function(row){return row.dataset.exportParentView===button.dataset.expandView&&row.dataset.exportParentKey===button.dataset.expandKey;});',
      'if(!rows.length)return;',
      'var collapsed=rows[0].hidden;',
      'rows.forEach(function(row){row.hidden=!collapsed;});',
      'setDimensionState(button);',
      '});',
      '});',
      'Array.from(document.querySelectorAll(".export-table-more")).forEach(function(button){',
      'var table=document.getElementById(button.getAttribute("aria-controls")||"");',
      'if(!table)return;',
      'var rows=Array.prototype.slice.call(table.querySelectorAll("[data-export-table-overflow]"));',
      'if(!rows.length)return;',
      'function setTableExpanded(expanded){',
      'rows.forEach(function(row){row.hidden=!expanded;});',
      'button.textContent=expanded?"收起":"查看更多";',
      'button.setAttribute("aria-expanded",String(expanded));',
      '}',
      'button.addEventListener("click",function(){',
      'setTableExpanded(button.getAttribute("aria-expanded")!=="true");',
      '});',
      '});',
      'function disclosureTarget(button){var id=button.getAttribute("aria-controls")||"";return id?document.getElementById(id):null;}',
      'function setDisclosure(button,expanded){var target=disclosureTarget(button);if(!target)return;target.hidden=!expanded;button.setAttribute("aria-expanded",String(expanded));}',
      'Array.from(document.querySelectorAll("[data-xhs-pgy-note-toggle]")).forEach(function(button){',
      'var target=disclosureTarget(button);if(!target)return;setDisclosure(button,button.getAttribute("aria-expanded")==="true");',
      'button.addEventListener("click",function(){setDisclosure(button,button.getAttribute("aria-expanded")!=="true");});',
      '});',
      'function setStarDisclosure(button,expanded){setDisclosure(button,expanded);if(button.firstChild&&button.firstChild.nodeType===3){button.firstChild.nodeValue=expanded?"收起报表":"查看更多";}}',
      'Array.from(document.querySelectorAll("[data-xhs-star-toggle]")).forEach(function(button){',
      'var target=disclosureTarget(button);if(!target)return;setStarDisclosure(button,button.getAttribute("aria-expanded")==="true");',
      'button.addEventListener("click",function(){setStarDisclosure(button,button.getAttribute("aria-expanded")!=="true");});',
      '});',
      '(' + xhsInteractiveExportRuntime.toString() + ')();',
      '})();'
    ].join('');
    const script = '<script nonce="' + exportScriptNonce + '">' + exportScriptBody + '<\/script>';
    const xhsExportPayload = buildXhsInteractiveExportPayload();
    const xhsPayloadScript = '<script id="xhs-export-snapshot" type="application/json" nonce="' +
      exportScriptNonce + '">' + safeInlineJson(xhsExportPayload) + '<\/script>';
    const xhsModelSource = String(window.XhsReportModel && window.XhsReportModel.standaloneSource || '')
      .replace(/<\/script/gi, '<\\/script');
    const xhsModelScript = xhsModelSource
      ? '<script nonce="' + exportScriptNonce + '">window.XhsReportModel=' + xhsModelSource + ';<\/script>'
      : '';
    const storeName = String(meta.storeName || archiveRun && archiveRun.account && archiveRun.account.storeName || '');
    const accountName = String(meta.accountName || archiveRun && archiveRun.account && (
      archiveRun.account.name || archiveRun.account.usernameMasked
    ) || '');
    const finishedAt = Number(meta.finishedAt || archiveRun && archiveRun.finishedAt || reportData && reportData.finishedAt) || Date.now();
    const generatedAt = formatDateTime(finishedAt);
    const documentTitle = storeName ? storeName + ' - 淘宝内容诊断报告' : '淘宝内容诊断报告';
    const contextCopy = [accountName, generatedAt].filter(Boolean).join(' · ');
    const contentSecurityPolicy = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'nonce-" +
      exportScriptNonce + "'; base-uri 'none'; form-action 'none'";
    const html = '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<meta http-equiv="Content-Security-Policy" content="' + contentSecurityPolicy + '">' +
      '<title>' + escapeHtml(documentTitle) + '</title><style>' + css + '</style></head><body><header class="export-cover"><div><span>TAOBAO CONTENT DIAGNOSIS</span><h1>' +
      escapeHtml(storeName ? storeName + ' · 内容诊断报告' : '淘宝内容诊断报告') +
      '</h1><p>交互式单页报告 · 点击模块查看对应内容</p></div><time>' +
      escapeHtml(contextCopy || '生成于 ' + generatedAt) + '</time></header>' +
      '<main class="export-shell"><nav class="export-index" role="tablist" aria-label="报告模块">' + tabs +
      '</nav><div class="export-stage">' + panels + '</div></main>' + xhsPayloadScript + xhsModelScript + script +
      '</body></html>';
    const datePart = new Date(finishedAt).toISOString().slice(0, 10);
    return {
      html,
      filename: exportFilenamePart(storeName, '淘宝内容诊断报告') + '_' + datePart + '.html',
      hasData: sections.filter((section) => section.hasData).map((section) => section.key),
      runId: String(meta.runId || archiveRun && archiveRun.runId || ''),
    };
  }

  function buildExportFromArchive(run, metadata) {
    const previous = {
      reportStatus, reportData, wxtReport, xhsStatus, xhsAnalysis, archiveRun, activeSection, guangheView,
      xhsNoteFilters: { ...xhsNoteFilters },
      xhsNoteExpanded,
      xhsNoteSnapshotKey,
      xhsStarFilters: { ...xhsStarFilters },
      xhsStarExpanded: { ...xhsStarExpanded },
      xhsStarSnapshotKey,
      xhsPgyDateRange: { ...xhsPgyDateRange },
      xhsSourceAccountFilters: { ...xhsSourceAccountFilters },
      xhsPgySpuName,
      xhsPgyProjectName,
      xhsPgySearchFilters: { ...xhsPgySearchFilters },
      xhsPgyNoteExpanded,
      xhsPgySnapshotKey,
    };
    try {
      applyArchiveRun(run);
      activeSection = String(metadata && metadata.activeSection || 'flow');
      guangheView = metadata && metadata.guangheView === 'asset' ? 'asset' : 'channel';
      return buildExportReportDocument(Object.assign({}, metadata, {
        runId: run.runId,
        storeName: metadata && metadata.storeName || run.account && run.account.storeName || '',
        accountName: metadata && metadata.accountName || run.account && (
          run.account.name || run.account.usernameMasked
        ) || '',
        finishedAt: metadata && metadata.finishedAt || run.finishedAt,
      }));
    } finally {
      reportStatus = previous.reportStatus;
      reportData = previous.reportData;
      wxtReport = previous.wxtReport;
      xhsStatus = previous.xhsStatus;
      xhsAnalysis = previous.xhsAnalysis;
      archiveRun = previous.archiveRun;
      activeSection = previous.activeSection;
      guangheView = previous.guangheView;
      xhsNoteFilters = previous.xhsNoteFilters;
      xhsNoteExpanded = previous.xhsNoteExpanded;
      xhsNoteSnapshotKey = previous.xhsNoteSnapshotKey;
      xhsStarFilters = previous.xhsStarFilters;
      xhsStarExpanded = previous.xhsStarExpanded;
      xhsStarSnapshotKey = previous.xhsStarSnapshotKey;
      xhsPgyDateRange = previous.xhsPgyDateRange;
      xhsSourceAccountFilters = previous.xhsSourceAccountFilters;
      xhsPgySpuName = previous.xhsPgySpuName;
      xhsPgyProjectName = previous.xhsPgyProjectName;
      xhsPgySearchFilters = previous.xhsPgySearchFilters;
      xhsPgyNoteExpanded = previous.xhsPgyNoteExpanded;
      xhsPgySnapshotKey = previous.xhsPgySnapshotKey;
    }
  }

  function downloadExportDocument(result) {
    const blob = new Blob([result.html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = result.filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  function exportReport() {
    downloadExportDocument(buildExportReportDocument({
      activeSection,
      guangheView,
    }));
  }

  window.TaobaoReportExport = Object.freeze({
    version: 1,
    buildFromArchive: buildExportFromArchive,
  });

  const xhsCorrectionDialog = document.getElementById('xhsClassificationCorrectionDialog');
  const xhsCorrectionForm = xhsCorrectionDialog && xhsCorrectionDialog.querySelector(
    '[data-xhs-classification-correction-form]'
  );
  if (xhsCorrectionDialog && xhsCorrectionForm) {
    xhsCorrectionDialog.querySelectorAll('[data-xhs-classification-correction-cancel]')
      .forEach((button) => button.addEventListener('click', closeXhsKeywordCorrection));
    xhsCorrectionForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const saveButton = xhsCorrectionForm.querySelector('[data-xhs-classification-correction-save]');
      const errorNode = xhsCorrectionForm.querySelector('[data-xhs-classification-correction-error]');
      if (saveButton && saveButton.disabled) return;
      if (saveButton) saveButton.disabled = true;
      if (errorNode) errorNode.textContent = '';
      try {
        await saveXhsKeywordCorrection(xhsCorrectionForm);
      } catch (error) {
        if (errorNode) errorNode.textContent = String(error && error.message || error || '保存失败');
      } finally {
        if (saveButton) saveButton.disabled = false;
      }
    });
  }

  document.getElementById('refreshReportBtn').addEventListener('click', loadReport);
  document.getElementById('exportReportBtn').addEventListener('click', exportReport);
  document.getElementById('clearReportBtn').addEventListener('click', async () => {
    if (!window.confirm('确定清空当前内容诊断报告和生成进度吗？')) return;
    try {
      await requestBridge('clearStorage', { keys: STORAGE_KEYS });
      reportStatus = {};
      reportData = null;
      wxtReport = null;
      xhsStatus = {};
      xhsAnalysis = null;
      xhsNoteFilters = { projectId: '', taskId: '', spuName: '', from: '', to: '' };
      xhsNoteExpanded = false;
      xhsNoteSnapshotKey = '';
      xhsStarFilters = { projectId: '', taskId: '' };
      xhsStarExpanded = { project: false, task: false };
      xhsStarSnapshotKey = '';
      xhsPgyDateRange = { from: '', to: '' };
      xhsPgySpuName = '';
      xhsPgyProjectName = '';
      xhsPgySearchFilters = {
        commercialCategory: '', relevance: '', intent: '',
        classificationSource: '', reviewRequired: null,
      };
      xhsPgyNoteExpanded = false;
      xhsPgySnapshotKey = '';
      activeSection = 'flow';
      transientNotice = '当前内容诊断报告已清空。';
      render();
    } catch (error) {
      transientNotice = '清空失败：' + error.message;
      renderNotice();
    }
  });

  document.getElementById('reportIndex').addEventListener('click', (event) => {
    const button = event.target.closest('[data-section]');
    if (!button) return;
    activeSection = button.getAttribute('data-section') || 'flow';
    showActiveSection(true);
  });

  document.querySelectorAll('[data-guanghe-view]').forEach((button) => {
    button.addEventListener('click', () => {
      guangheView = button.getAttribute('data-guanghe-view') || 'channel';
      renderGuanghe();
    });
  });

  document.getElementById('guangheReport').addEventListener('click', (event) => {
    const button = event.target.closest('[data-expand-view]');
    if (!button) return;
    const view = button.getAttribute('data-expand-view');
    const key = button.getAttribute('data-expand-key');
    if (!expanded[view] || !key) return;
    if (expanded[view].has(key)) expanded[view].delete(key);
    else expanded[view].add(key);
    renderGuanghe();
  });

  const xhsPgyReport = document.getElementById('pgyReport') || document.getElementById('xhsReport');
  if (xhsPgyReport) xhsPgyReport.addEventListener("change", (event) => {
    const spu = event.target && event.target.closest && event.target.closest('[data-xhs-pgy-spu]');
    const project = event.target && event.target.closest && event.target.closest('[data-xhs-pgy-project]');
    const date = event.target && event.target.closest && event.target.closest('[data-xhs-pgy-date]');
    const keywordFilter = event.target && event.target.closest &&
      event.target.closest('select[data-xhs-pgy-search-filter]');
    const sourceFilter = event.target && event.target.closest &&
      event.target.closest('[data-xhs-classification-source]');
    const reviewOnly = event.target && event.target.closest &&
      event.target.closest('[data-xhs-review-only]');
    if (!spu && !project && !date && !keywordFilter && !sourceFilter && !reviewOnly) return;
    if ((spu || project || date || keywordFilter || sourceFilter || reviewOnly).disabled) return;
    const analysis = xhsObject(xhsAnalysis);
    currentXhsPgyDateRange(analysis, xhsObject(analysis.pgy));
    if (keywordFilter) {
      const key = keywordFilter.getAttribute('data-xhs-pgy-search-filter');
      if (!XHS_PGY_SEARCH_DIMENSIONS.some((dimension) => dimension.key === key)) return;
      xhsPgySearchFilters = { ...xhsPgySearchFilters, [key]: String(keywordFilter.value || '') };
      renderXhs();
      return;
    }
    if (sourceFilter) {
      xhsPgySearchFilters = {
        ...xhsPgySearchFilters,
        classificationSource: String(sourceFilter.value || ''),
      };
      renderXhs();
      return;
    }
    if (reviewOnly) {
      xhsPgySearchFilters = {
        ...xhsPgySearchFilters,
        reviewRequired: reviewOnly.checked ? true : null,
      };
      renderXhs();
      return;
    }
    if (spu) {
      xhsPgySpuName = String(spu.value || '');
      xhsPgyProjectName = '';
      renderXhs();
      return;
    }
    if (project) {
      xhsPgyProjectName = String(project.value || '');
      renderXhs();
      return;
    }
    const boundary = date.getAttribute('data-xhs-pgy-date');
    if (!['from', 'to'].includes(boundary)) return;
    xhsPgyDateRange = {
      ...xhsPgyDateRange,
      [boundary]: String(date.value || ''),
    };
    renderXhs();
  });

  if (xhsPgyReport) xhsPgyReport.addEventListener("click", (event) => {
    const settingsAction = event.target && event.target.closest && event.target.closest(
      '[data-xhs-classification-save],[data-xhs-classification-save-run],[data-xhs-qwen-save],[data-xhs-qwen-delete]'
    );
    if (settingsAction && !settingsAction.disabled) {
      const panel = settingsAction.closest('[data-xhs-classification-settings]');
      const message = panel.querySelector('[data-xhs-settings-message]');
      if (!canEditXhsClassification()) return;
      settingsAction.disabled = true;
      (async () => {
        if (settingsAction.hasAttribute('data-xhs-qwen-save') || settingsAction.hasAttribute('data-xhs-qwen-delete')) {
          const input = panel.querySelector('[data-xhs-qwen-key]');
          const remove = settingsAction.hasAttribute('data-xhs-qwen-delete');
          const key = input.value.trim();
          input.value = '';
          if (!remove && !key) throw new Error('请输入千问 API 密钥。');
          const response = await window.fetch('/api/qwen-settings', { method: remove ? 'DELETE' : 'PUT',
            credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
            ...(remove ? {} : { body: JSON.stringify({ apiKey: key }) }) });
          if (!response.ok) throw new Error('密钥保存失败，请检查权限或重新登录。');
          message.textContent = remove ? '密钥已清除。' : '密钥已安全保存。';
        } else {
          await saveXhsClassificationSettings(panel, settingsAction.hasAttribute('data-xhs-classification-save-run'));
          const next = xhsPgyReport.querySelector('[data-xhs-settings-message]');
          if (next) next.textContent = '设置已保存。';
        }
      })().catch(error => { message.textContent = String(error && error.message || '保存失败，请重试。'); })
        .finally(() => { settingsAction.disabled = false; });
      return;
    }
    const resume = event.target && event.target.closest && event.target.closest('[data-xhs-classification-resume]');
    if (resume && !resume.disabled) { runXhsSearchClassification(false, true); return; }
    const retrySave = event.target && event.target.closest && event.target.closest('[data-xhs-classification-retry-save]');
    if (retrySave && canEditXhsClassification() && xhsClassificationPendingPatch) {
      const pending = xhsClassificationPendingPatch;
      if (pending.identity !== xhsClassificationIdentity(xhsAnalysis, xhsObject(xhsAnalysis).pgy)) return;
      retrySave.disabled = true;
      requestBridge('patchXhsSearchClassification', pending.patch, 45000).then(() => {
        if (xhsClassificationPendingPatch !== pending) return;
        xhsClassificationArchiveSaveFailed = false; xhsClassificationPendingPatch = null; renderXhs();
      }).catch(() => { retrySave.disabled = false; });
      return;
    }
    const category = event.target && event.target.closest && event.target.closest(
      '[data-xhs-pgy-search-filter][data-xhs-pgy-search-value]'
    );
    const clear = event.target && event.target.closest && event.target.closest('[data-xhs-pgy-search-clear]');
    const reclassify = event.target && event.target.closest && event.target.closest('[data-xhs-reclassify]');
    const correction = event.target && event.target.closest &&
      event.target.closest('[data-xhs-correct-keyword]');
    if (correction && !correction.disabled) {
      openXhsKeywordCorrection(correction.getAttribute('data-xhs-correct-keyword'));
      return;
    }
    if (reclassify && !reclassify.disabled) {
      runXhsSearchClassification(true);
      return;
    }
    if (category && !category.disabled) {
      const key = category.getAttribute('data-xhs-pgy-search-filter');
      if (!XHS_PGY_SEARCH_DIMENSIONS.some((dimension) => dimension.key === key)) return;
      const value = String(category.getAttribute('data-xhs-pgy-search-value') || '');
      xhsPgySearchFilters = {
        ...xhsPgySearchFilters,
        [key]: xhsPgySearchFilters[key] === value ? '' : value,
      };
      renderXhs();
      return;
    }
    if (clear && !clear.disabled) {
          xhsPgySearchFilters = {
            commercialCategory: '', relevance: '', intent: '',
            classificationSource: '', reviewRequired: null,
          };
      renderXhs();
      return;
    }
    const toggle = event.target && event.target.closest && event.target.closest('[data-xhs-pgy-note-toggle]');
    if (!toggle || toggle.disabled) return;
    xhsPgyNoteExpanded = !xhsPgyNoteExpanded;
    renderXhs();
  });

  document.addEventListener('change', event => {
    const control = event.target && event.target.closest && event.target.closest('[data-xhs-source-account]');
    if (!control) return;
    const platform = control.getAttribute('data-xhs-source-account');
    if (!['pgy', 'juguang'].includes(platform)) return;
    xhsSourceAccountFilters[platform] = String(control.value || '');
    renderXhs();
  });

  const xhsNoteReport = document.getElementById('adstarReport') || document.getElementById('xhsReport');
  if (xhsNoteReport) xhsNoteReport.addEventListener("change", (event) => {
    const filter = event.target && event.target.closest && event.target.closest('[data-xhs-note-filter]');
    const date = event.target && event.target.closest && event.target.closest('[data-xhs-note-date]');
    if (!filter && !date) return;
    if (filter) {
      const kind = filter.getAttribute('data-xhs-note-filter');
      if (kind === 'project') {
        xhsNoteFilters.projectId = String(filter.value || '');
        xhsNoteFilters.taskId = '';
      } else if (kind === 'task') {
        xhsNoteFilters.taskId = String(filter.value || '');
      } else if (kind === 'spu') {
        xhsNoteFilters.spuName = String(filter.value || '');
      } else {
        return;
      }
    } else {
      const boundary = date.getAttribute('data-xhs-note-date');
      if (!['from', 'to'].includes(boundary)) return;
      xhsNoteFilters[boundary] = String(date.value || '');
    }
    xhsNoteExpanded = false;
    renderXhs();
  });

  if (xhsNoteReport) xhsNoteReport.addEventListener("click", (event) => {
    const toggle = event.target && event.target.closest && event.target.closest('[data-xhs-note-toggle]');
    if (!toggle) return;
    xhsNoteExpanded = !xhsNoteExpanded;
    renderXhs();
  });

  const xhsStarReport = document.getElementById('adstarReport') || document.getElementById('xhsReport');
  if (xhsStarReport) xhsStarReport.addEventListener("change", (event) => {
    const filter = event.target && event.target.closest && event.target.closest('[data-xhs-star-filter]');
    if (!filter || filter.disabled) return;
    const kind = filter.getAttribute('data-xhs-star-filter');
    if (kind === 'project') {
      xhsStarFilters.projectId = String(filter.value || '');
      xhsStarFilters.taskId = '';
    } else if (kind === 'task') {
      xhsStarFilters.taskId = String(filter.value || '');
    } else {
      return;
    }
    renderXhs();
  });

  if (xhsStarReport) xhsStarReport.addEventListener("click", (event) => {
    const toggle = event.target && event.target.closest && event.target.closest('[data-xhs-star-toggle]');
    if (!toggle || toggle.disabled) return;
    const kind = toggle.getAttribute('data-xhs-star-toggle');
    if (!['project', 'task'].includes(kind)) return;
    xhsStarExpanded[kind] = !xhsStarExpanded[kind];
    renderXhs();
  });

  const xhsJuguangReport = document.getElementById('juguangReport') || document.getElementById('xhsReport');
  if (xhsJuguangReport) xhsJuguangReport.addEventListener("change", (event) => {
    const control = event.target && event.target.closest && event.target.closest(
      '[data-xhs-juguang-mode],[data-xhs-juguang-filter],[data-xhs-juguang-group-by]'
    );
    if (!control) return;
    if (control.hasAttribute('data-xhs-juguang-mode')) {
      if (control.value === 'single') {
        if (xhsJuguangGroupBy.length > 1) xhsJuguangMultiGroupBy = xhsJuguangGroupBy.slice();
        xhsJuguangMode = 'single';
        xhsJuguangGroupBy = [xhsJuguangGroupBy[0] || 'account'];
      } else {
        xhsJuguangMode = 'multi';
        xhsJuguangGroupBy = xhsJuguangMultiGroupBy.slice();
      }
      renderXhs();
      return;
    }
    if (control.hasAttribute('data-xhs-juguang-filter')) {
      const dimension = control.getAttribute('data-xhs-juguang-filter');
      const filterKey = {
        account: 'accountIds',
        marketingObjective: 'marketingObjectives',
        placementType: 'placementTypes',
      }[dimension];
      if (!filterKey) return;
      xhsJuguangFilters[filterKey] = control.value === '' ? [] : [control.value];
      renderXhs();
      return;
    }
    const dimension = control.getAttribute('data-xhs-juguang-group-by');
    if (!['account', 'marketingObjective', 'placementType'].includes(dimension)) return;
    if (xhsJuguangMode === 'single') {
      xhsJuguangGroupBy = [dimension];
    } else if (control.checked) {
      xhsJuguangGroupBy = xhsJuguangGroupBy.concat(dimension)
        .filter((value, index, values) => values.indexOf(value) === index).slice(0, 3);
      xhsJuguangMultiGroupBy = xhsJuguangGroupBy.slice();
    } else {
      xhsJuguangGroupBy = xhsJuguangGroupBy.filter((value) => value !== dimension);
      if (!xhsJuguangGroupBy.length) xhsJuguangGroupBy = ['account'];
      xhsJuguangMultiGroupBy = xhsJuguangGroupBy.slice();
    }
    renderXhs();
  });

  render();
  if (!BUILDER_MODE) {
    Promise.resolve(window.TaobaoCloudSync && window.TaobaoCloudSync.ready)
      .catch(() => null)
      .then(() => requestBridge('ping', {}, 2500))
      .then((response) => {
        updateConnection(
          Boolean(response && response.connected),
          response && response.version || '',
          '',
          response && response.capabilities
        );
        return loadReport();
      }).catch((error) => {
        updateConnection(false, '', error.message);
        document.getElementById('reportNotice').textContent = '请在 Chrome 扩展管理页重载“淘宝内容诊断插件”，再刷新本页。';
      });
  }
})();
