const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require('node:path').join(__dirname, '../web-tool/task.js'), 'utf8');
const start = source.indexOf('  async function startCurrentTask() {');
const end = source.indexOf('\n  async function ', start + 1);

for (const previousCapabilities of [[], ['xhsExplicitLogoutV1']]) {
test('vault XHS launch rejects an extension without immediate logout before confirmation or collection: ' + previousCapabilities.join(), async () => {
  let confirmationCount = 0;
  const context = vm.createContext({
    currentTaskStarting: false, connected: true, selectedStoreId: 'store',
    renderStatus() {}, storeById: () => ({ id: 'store', name: 'Fixture' }),
    selectedPlatforms: () => ['pgy', 'juguang'], validatePlatformCapabilities() {},
    selectedCredentialMode: () => 'vault', accountSession: { unlocked: true },
    bridgeCapabilities: new Set(['xhsAnalysis', 'xhsMultiLoginAccountsV1', 'xhsVaultFreshLoginV1', ...previousCapabilities]),
    $: () => ({ value: '2030-01-01' }),
    window: { confirm() { confirmationCount++; return false; } },
  });
  vm.runInContext(source.slice(start, end) + '\nglobalThis.startTask = startCurrentTask;', context);
  await assert.rejects(context.startTask(), /升级|重载|2\.37\.63/);
  assert.equal(confirmationCount, 0);
  assert.equal(context.currentTaskStarting, false);
});
}
