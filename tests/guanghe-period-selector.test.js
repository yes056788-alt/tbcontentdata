const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(ROOT, 'page-hook.js'), 'utf8');

function loadPeriodHelpers(domConfig) {
  const start = source.indexOf('    function channelSleep(ms) {');
  const end = source.indexOf('    async function selectChannelForRequest(channel) {', start);
  assert.ok(start >= 0 && end > start, 'period helper slice missing');
  const slice = source.slice(start, end);

  const elements = domConfig.elements || [];
  const styles = domConfig.styles || new Map();

  function matchesSelector(el, selector) {
    return selector.split(',').some((part) => {
      const s = part.trim();
      if (s === 'div[class*="radioBtn"]') {
        return el.tagName === 'DIV' && String(el.className || '').includes('radioBtn');
      }
      if (s === 'div,span') return el.tagName === 'DIV' || el.tagName === 'SPAN';
      if (s.startsWith('[')) {
        const m = s.match(/^\[role="([^"]+)"\]$/);
        return m ? el.getAttribute('role') === m[1] : false;
      }
      return el.tagName.toLowerCase() === s.toLowerCase();
    });
  }

  const context = vm.createContext({
    Array,
    Boolean,
    Date,
    Error,
    Map,
    Math,
    Number,
    Object,
    Promise,
    Set,
    String,
    setTimeout,
    location: domConfig.location || { pathname: '/page/unify/asset-overview' },
    document: {
      body: domConfig.body || { tagName: 'BODY', children: [] },
      querySelectorAll(selector) {
        return elements.filter((el) => matchesSelector(el, selector));
      },
    },
    window: {
      getComputedStyle(el) {
        return styles.get(el) || {
          display: 'inline-flex',
          visibility: 'visible',
          opacity: '1',
          color: 'rgb(51, 51, 51)',
          borderTopColor: 'rgb(217, 217, 217)',
          backgroundColor: 'rgb(255, 255, 255)',
        };
      },
    },
  });

  vm.runInContext(
    slice + '\nglobalThis.helpers = { periodControl, selectedPeriod, selectPeriod, periodFromDateRangeText };',
    context,
    { filename: 'guanghe-period-helpers.js' }
  );
  return context.helpers;
}

function makeEl(tag, opts = {}) {
  const attrs = Object.assign({}, opts.attrs || {});
  const el = {
    tagName: tag.toUpperCase(),
    id: opts.id || '',
    className: opts.className || '',
    textContent: opts.text || '',
    children: opts.children || [],
    parentElement: opts.parent || null,
    checked: Boolean(opts.checked),
    rect: opts.rect || { width: 48, height: 28 },
    clicks: 0,
    getBoundingClientRect() { return this.rect; },
    getAttribute(name) { return Object.prototype.hasOwnProperty.call(attrs, name) ? attrs[name] : null; },
    setAttribute(name, val) { attrs[name] = String(val); },
    contains(other) {
      let cur = other;
      while (cur) {
        if (cur === this) return true;
        cur = cur.parentElement;
      }
      return false;
    },
    closest(selector) {
      let cur = this;
      while (cur) {
        if (selector.includes('#gh-channel-panel') && cur.id === 'gh-channel-panel') return cur;
        cur = cur.parentElement;
      }
      return null;
    },
    querySelector(sel) {
      if (sel === 'input[type="radio"]') return this._radio || null;
      return null;
    },
    click() {
      this.clicks += 1;
      if (opts.onClick) opts.onClick(this);
    },
  };
  return el;
}

test('finds and switches 30日 in redesigned Fusion Next radio-button bar without radioBtn class', async () => {
  const container = makeEl('div', { className: 'next-radio-group-button', rect: { width: 260, height: 32 } });
  const labels = ['日', '7日', '30日', '自定义', '更多'].map((text) => {
    const label = makeEl('label', {
      className: text === '7日' ? 'next-radio-wrapper checked' : 'next-radio-wrapper',
      text,
      parent: container,
      onClick(self) {
        for (const item of labels) {
          item.className = item === self ? 'next-radio-wrapper checked' : 'next-radio-wrapper';
          item._radio.checked = item === self;
        }
      },
    });
    label._radio = makeEl('input', { attrs: { type: 'radio' }, checked: text === '7日', parent: label });
    const span = makeEl('span', { className: 'next-radio-label', text, parent: label });
    label.children = [label._radio, span];
    return label;
  });
  container.children = labels;
  const panel = makeEl('div', { id: 'gh-channel-panel' });
  const decoy = makeEl('span', { text: '30日', parent: panel });

  const all = [container, panel, decoy, ...labels, ...labels.flatMap((l) => l.children)];
  const helpers = loadPeriodHelpers({ elements: all });

  assert.equal(helpers.selectedPeriod(), '7日');
  assert.equal(helpers.periodControl('30日'), labels[2]);
  await helpers.selectPeriod('30日');
  assert.equal(helpers.selectedPeriod(), '30日');
  assert.ok(labels[2].clicks >= 1);
});

test('detects active period via unique computed style when CSS module classes are obfuscated', () => {
  const group = makeEl('div', { className: 'x_grp_9f', rect: { width: 220, height: 30 } });
  const items = ['日', '7日', '30日', '自定义'].map((text) =>
    makeEl('div', { className: 'x_item_1a', text, parent: group })
  );
  group.children = items;
  const styles = new Map();
  styles.set(items[1], {
    display: 'inline-flex',
    visibility: 'visible',
    opacity: '1',
    color: 'rgb(255, 102, 0)',
    borderTopColor: 'rgb(255, 102, 0)',
    backgroundColor: 'rgb(255, 245, 235)',
  });

  const helpers = loadPeriodHelpers({ elements: [group, ...items], styles });
  assert.equal(helpers.selectedPeriod(), '7日');
  assert.equal(helpers.periodControl('30日'), items[2]);
});

test('periodFromDateRangeText parses 1-day, 7-day and 30-day date spans accurately', () => {
  const helpers = loadPeriodHelpers({ elements: [] });
  assert.equal(helpers.periodFromDateRangeText('2026.12.10 - 2026.12.10'), '日');
  assert.equal(helpers.periodFromDateRangeText('2026.12.04 - 2026.12.10'), '7日');
  assert.equal(helpers.periodFromDateRangeText('2026.11.11 - 2026.12.10'), '30日');
});

test('content-script resolves waitForChannelSnapshot immediately on GH_CHANNEL_DIAGNOSIS_ERROR without hanging', async () => {
  const contentScript = fs.readFileSync(path.join(ROOT, 'content-script.js'), 'utf8');
  assert.match(contentScript, /notifyChannelDiagnosisWaiters\(\{\s*ok:\s*false,\s*message:\s*errorMessage\s*\}\)/);
  assert.match(contentScript, /notifyChannelDiagnosisWaiters\(\{\s*ok:\s*true,\s*snapshot,\s*metricsOnly\s*\}\)/);
  const startWait = contentScript.indexOf('function waitForChannelSnapshot(');
  const endWait = contentScript.indexOf('function createChannelDiagnosisButton(', startWait);
  assert.ok(startWait > 0 && endWait > startWait);

  const waiters = new Set();
  const sandbox = {
    channelDiagnosisWaiters: waiters,
    channelBusinessMetricsComplete: () => true,
    channelSnapshotComplete: () => true,
    chrome: {
      runtime: {},
      storage: { local: { get: () => {} } },
    },
    setInterval,
    clearInterval,
    Date,
  };
  vm.runInNewContext(contentScript.slice(startWait, endWait) + '\nthis.waitForChannelSnapshot = waitForChannelSnapshot;', sandbox);

  const startedAt = Date.now();
  const pending = sandbox.waitForChannelSnapshot('k1', 120000, false);
  assert.equal(waiters.size, 1);
  for (const notify of Array.from(waiters)) {
    notify({ ok: false, message: '未找到光合资产总览的“30日”统计周期。' });
  }
  const result = await pending;
  assert.equal(result.ok, false);
  assert.equal(result.message, '未找到光合资产总览的“30日”统计周期。');
  assert.ok(Date.now() - startedAt < 500, 'should settle immediately instead of waiting for 120s timeout');
});

test('background propagates cancellation signal and timeouts into guanghe, wxt and dmp runners', () => {
  const background = fs.readFileSync(path.join(ROOT, 'background.js'), 'utf8');
  assert.match(background, /sendSycmFrameMessage\(tabId,\s*frame\.frameId,\s*request,\s*\{\s*timeoutMs:\s*145000,\s*signal,\s*\}\)/);
  assert.match(background, /runBusinessDefenseGuanghe\(\{\s*metricsOnly:\s*false,\s*signal\s*\}\)/);
  assert.match(background, /prepareContentDiagnosisWxtTab\('marketing',\s*signal\)/);
  assert.match(background, /runContentDiagnosisWxtSection\(wxtTabId,\s*runId,\s*'shortVideo',\s*signal\)/);
  assert.match(background, /达摩盘实时取数超时/);
});

test('selectPeriod fails fast with permission denied when redirected to sonToCreator', async () => {
  const helpers = loadPeriodHelpers({
    elements: [],
    location: { pathname: '/page/settled/sonToCreator' },
    body: { tagName: 'BODY', children: [], innerText: '当前子账号无运营权限' },
  });
  const startedAt = Date.now();
  await assert.rejects(() => helpers.selectPeriod('30日'), /无运营权限/);
  assert.ok(Date.now() - startedAt < 500, 'should fail immediately instead of waiting 25s');
});

test('guanghe protocol uses isolated TBCD channel and ignores foreign extension messages', () => {
  const pageHook = fs.readFileSync(path.join(ROOT, 'page-hook.js'), 'utf8');
  const contentScript = fs.readFileSync(path.join(ROOT, 'content-script.js'), 'utf8');
  const background = fs.readFileSync(path.join(ROOT, 'background.js'), 'utf8');
  assert.match(pageHook, /window\.__tbcdGhPageHookProtocol === PAGE_HOOK_PROTOCOL && window\.__tbcdGhPageHookV1/);
  assert.match(pageHook, /window\.__tbcdGhHook = \{/);
  assert.match(pageHook, /TBCD_GH_CHANNEL_DIAGNOSIS_REQUEST/);
  assert.match(pageHook, /TBCD_GH_FETCH_ALL_CONTENT_REQUEST/);
  assert.match(contentScript, /type:\s*'TBCD_GH_CHANNEL_DIAGNOSIS_REQUEST'/);
  assert.match(contentScript, /type === 'TBCD_GH_CHANNEL_DIAGNOSIS_DATA'/);
  assert.match(contentScript, /event\.data\.source !== 'tbcd-gh-v1'/);
  assert.match(contentScript, /Number\(snapshot\.ts\) >= startedAt/);
  assert.match(background, /sendTabMessageWithRetry\(tabId,\s*request,\s*150000,\s*\{\s*frameId:\s*0\s*\},\s*signal\)/);
});
