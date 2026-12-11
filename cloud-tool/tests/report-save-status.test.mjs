import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import test from 'node:test';

test('cloud report status only confirms checked server copies and exposes retry', async () => {
  const source = await readFile(new URL('../public/cloud-team-navigation.js', import.meta.url), 'utf8');
  const events = new Map();
  let panel;
  let retries = 0;
  const node = () => ({ dataset: {}, children: [], handlers: {}, setAttribute() {},
    append(...items) { this.children.push(...items); },
    addEventListener(type, fn) { this.handlers[type] = fn; } });
  const window = { addEventListener(type, fn) { events.set(type, fn); },
    TaobaoCloudSync: { getState: () => ({}), start: async () => { retries++; } } };
  window.top = window;
  const document = { querySelector: selector => selector === '.cloud-team-topbar' ? {} : null,
    getElementById: () => null, createElement: node,
    body: { appendChild(value) { panel = value; } } };
  vm.runInNewContext(source, { window, document, requestAnimationFrame() {} });
  const [label, retry] = panel.children;
  const render = detail => events.get('taobao-cloud-sync')({ detail });
  assert.match(label.textContent, /正在核对/);
  render({ runSave: { checked: true, confirmed: 4, pending: 1 } });
  assert.match(label.textContent, /1 份报告未保存/);
  assert.equal(retry.hidden, false);
  await retry.handlers.click();
  assert.equal(retries, 1);
  render({ runSave: { checked: true, confirmed: 5, pending: 0 } });
  assert.match(label.textContent, /5 份报告已保存到服务器/);
  assert.equal(retry.hidden, true);
  render({ runSave: { checked: false, confirmed: 5, pending: 0 } });
  assert.doesNotMatch(label.textContent, /已保存到服务器/);
  render({ lastError: 'offline', runSave: null });
  assert.match(label.textContent, /尚未确认/);
  assert.equal(retry.hidden, false);
});
