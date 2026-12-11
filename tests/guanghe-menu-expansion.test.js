const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const source = fs.readFileSync(path.join(__dirname, '..', 'background.js'), 'utf8');
const start = source.indexOf('async function clickGuangheMenuItem(');
const end = source.indexOf('async function waitForGuangheAssetOverview(', start);

// Model the platform's submenu: only its title handles expansion; its enclosing
// li intentionally has no click handler. Events bubble upward, never downward.
function environment({ expanded = false, revealAfter = 240, broken = false, titleClass = 'ant-menu-submenu-title' } = {}) {
  let now = 0;
  let revealAt = Infinity;
  const clicks = [];
  const nodes = [];
  function element(tagName, className, textContent, parentElement, onClick) {
    const node = {
      tagName, className, textContent, parentElement, children: [], hidden: false,
      getBoundingClientRect() {
        return { width: 180, height: this.hidden ? 0 : 36 };
      },
      closest(selector) {
        for (let current = this; current; current = current.parentElement) {
          if (selector.split(',').some((part) => {
            const classMatch = part.match(/^\[class\*="([^"]+)"\]$/);
            if (classMatch) return current.className.includes(classMatch[1]);
            return part.toUpperCase() === current.tagName;
          })) return current;
        }
        return null;
      },
      scrollIntoView() {},
      setAttribute() {},
      click() {
        clicks.push(this);
        for (let current = this; current; current = current.parentElement) {
          if (current.onClick) current.onClick();
        }
      },
      onClick,
    };
    nodes.push(node);
    if (parentElement) parentElement.children.push(node);
    return node;
  }
  const outer = element('LI', 'ant-menu-submenu', '内容数据资产总览');
  const title = element('DIV', titleClass, '内容数据', outer, () => {
    if (expanded) expanded = false;
    else if (!broken) revealAt = now + revealAfter;
  });
  const label = element('SPAN', '', '内容数据', title);
  const submenu = element('DIV', 'submenu', '资产总览', outer);
  const asset = element('A', '', '资产总览', submenu);
  const context = vm.createContext({
    Date: { now: () => now },
    setTimeout(callback, delay) {
      now += delay;
      if (now >= revealAt) expanded = true;
      queueMicrotask(callback);
    },
    async waitMilliseconds(delay) { now += delay; },
    getComputedStyle(node) {
      return { display: 'block', visibility: 'visible', overflowY: node === submenu ? 'hidden' : 'visible' };
    },
    document: {
      querySelectorAll() {
        submenu.hidden = !expanded;
        // Child can retain its box while an ancestor clips it to zero height.
        return nodes;
      },
    },
    location: { href: 'https://xstore.insights.1688.com/' },
    BUSINESS_DEFENSE_GH_URL: 'https://creator.guanghe.taobao.com/',
    sortGuangheFrames: (frames) => frames,
    isGuangheFramePermissionError: () => false,
    chrome: {
      webNavigation: { async getAllFrames() { return [{ frameId: 3 }]; } },
      scripting: { async executeScript({ func, args }) { return [{ result: await func(...args) }]; } },
    },
  });
  vm.runInContext(source.slice(start, end), context);
  return { context, clicks, title, label, asset, time: () => now };
}

test('clicks the submenu title and waits for asset overview before continuing', async () => {
  const env = environment();
  const result = await env.context.clickGuangheMenuItem(1, '内容数据', 15000, 'menu', '资产总览');
  assert.equal(result.clicked, true);
  assert.deepEqual(env.clicks, [env.title]);
  assert.equal(env.time(), 240);
  await env.context.clickGuangheMenuItem(1, '资产总览', 15000);
  assert.deepEqual(env.clicks, [env.title, env.asset]);
});

test('an expanded submenu stays open and is not toggled again', async () => {
  const env = environment({ expanded: true });
  const result = await env.context.clickGuangheMenuItem(1, '内容数据', 15000, 'menu', '资产总览');
  assert.equal(result.alreadyExpanded, true);
  assert.equal(env.clicks.length, 0);
});

test('unknown title class still clicks the leaf label so expansion receives the event', async () => {
  const env = environment({ titleClass: 'new-platform-heading' });
  await env.context.clickGuangheMenuItem(1, '内容数据', 15000, 'menu', '资产总览');
  assert.deepEqual(env.clicks, [env.label]);
});

test('a menu that never expands must not report success or click the hidden asset', async () => {
  const env = environment({ broken: true });
  await assert.rejects(env.context.clickGuangheMenuItem(1, '内容数据', 7000, 'menu', '资产总览'), /未找到/);
  assert.ok(env.clicks.every((target) => target === env.title));
});
