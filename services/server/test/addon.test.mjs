import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { createAddonSystem } = require('../src/addon.cjs');
const {
  validateManifest, satisfiesRange, isSemver,
} = require('../src/addon-manifest.cjs');

const repoRoot = path.join(
  path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

// Minimal stored-method zip writer so tests install through the same
// path a user zip takes.
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function makeZip(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const nameBuffer = Buffer.from(name, 'utf8');
    const data = Buffer.isBuffer(content) ? content : Buffer.from(content);
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuffer.length, 26);
    locals.push(local, nameBuffer, data);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuffer.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuffer);
    offset += local.length + nameBuffer.length + data.length;
  }
  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, end]);
}

function tempSystem(options = {}) {
  const addonDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-addons-'));
  return {
    addonDir,
    system: createAddonSystem({ addonDir, hostVersion: '0.0.1', ...options }),
  };
}

const baseManifest = (overrides = {}) => ({
  schemaVersion: 1,
  id: 'sample-addon',
  name: 'Sample Addon',
  version: '1.2.0',
  category: 'tools',
  entry: 'handler.cjs',
  engines: { motioncraft: '>=0.0.1 <1.0.0', api: '^1.0.0' },
  permissions: ['import-file', 'export-file', 'storage', 'contributions'],
  capabilities: [
    { type: 'import-file', id: 'sample-import', label: 'Import sample',
      buttonLabel: 'Import', accept: '.sample' },
    { type: 'export-file', id: 'sample-export', label: 'Export sample',
      buttonLabel: 'Export', accept: '.sample' },
  ],
  contributions: [
    { kind: 'menu', id: 'sample-menu', slot: 'home', priority: 5,
      label: 'Sample menu', capabilityId: 'sample-import' },
  ],
  ...overrides,
});

const sampleHandler = `"use strict";
module.exports = {
  activate(api) {
    globalThis.__mcAddonOrder = [];
    api.onDispose(() => globalThis.__mcAddonOrder.push('first'));
    api.contributions.register({
      kind: 'tool', id: 'sample-tool', slot: 'toolbar', priority: 20,
      label: 'Sample tool',
    });
    api.contributions.register({
      kind: 'effect-provider', id: 'sample-effect', slot: 'effects',
      priority: 1, label: 'Sample effect',
    });
    api.contributions.register({
      kind: 'render-pass', id: 'sample-pass', slot: 'render',
      priority: 30, label: 'Sample pass',
    });
    api.contributions.register({
      kind: 'panel', id: 'sample-panel', slot: 'inspector',
      priority: 7, label: 'Sample panel',
    });
    api.onDispose(() => globalThis.__mcAddonOrder.push('last'));
    api.storage.set('activated', true);
  },
  importFile({ text, api }) {
    api.storage.set('lastImport', text.length);
    return {
      project: { format: 'motioncraft-project', version: 2, layers: [] },
      projectName: 'sample.json',
    };
  },
  exportFile({ project }) {
    return { xml: '<scene title="' + (project.title || 'x') + '" />',
      fileName: 'sample.xml', stats: {}, warnings: [] };
  },
};
`;

function addonZip(manifest, handler = sampleHandler, extra = {}) {
  return makeZip({
    'manifest.json': JSON.stringify(manifest),
    'handler.cjs': handler,
    ...extra,
  });
}

test('semver and ranges', () => {
  assert.equal(isSemver('1.2.3'), true);
  assert.equal(isSemver('1.2'), false);
  assert.equal(isSemver('v1.2.3'), false);
  assert.equal(satisfiesRange('0.0.1', '>=0.0.1 <1.0.0'), true);
  assert.equal(satisfiesRange('1.0.0', '>=0.0.1 <1.0.0'), false);
  assert.equal(satisfiesRange('1.4.2', '^1.2.0'), true);
  assert.equal(satisfiesRange('2.0.0', '^1.2.0'), false);
  assert.equal(satisfiesRange('0.2.9', '^0.2.0'), true);
  assert.equal(satisfiesRange('0.3.0', '^0.2.0'), false);
  assert.equal(satisfiesRange('1.2.9', '~1.2.0'), true);
  assert.equal(satisfiesRange('1.3.0', '~1.2.0'), false);
  assert.equal(satisfiesRange('3.1.0', '1.x || >=3.0.0'), true);
  assert.equal(satisfiesRange('2.0.0', '*'), true);
  assert.equal(satisfiesRange('1.2.3', 'not-a-range'), false);
});

test('strict manifest schema rejects invalid manifests with reasons', () => {
  assert.throws(() => validateManifest(baseManifest({ version: '1.2' })),
    /version must be semantic/);
  assert.throws(() => validateManifest(baseManifest({ surprise: true })),
    /unknown field "surprise"/);
  assert.throws(
    () => validateManifest(baseManifest({ permissions: ['root-access'] })),
    /unknown permission/);
  assert.throws(
    () => validateManifest(baseManifest({ permissions: ['storage'] })),
    /needs the "import-file" permission/);
  const noPermissions = baseManifest();
  delete noPermissions.permissions;
  assert.throws(() => validateManifest(noPermissions),
    /permissions is required/);
  assert.throws(
    () => validateManifest(baseManifest({
      engines: { motioncraft: 'whenever' } })),
    /not a valid version range/);
  assert.throws(
    () => validateManifest(baseManifest({
      contributions: [{ kind: 'widget', id: 'x-widget', slot: 'home',
        label: 'X' }] })),
    /contribution kind must be/);
  assert.throws(
    () => validateManifest(baseManifest({
      dependencies: { 'sample-addon': '*' } })),
    /must not reference the addon itself/);
  // Legacy manifest without the new fields stays readable.
  const legacy = validateManifest({
    id: 'legacy-addon', name: 'Legacy', version: '0.1.0',
    category: 'tools', entry: 'handler.cjs',
    capabilities: [{ type: 'import-file', id: 'legacy-import',
      label: 'Import', buttonLabel: 'Import' }],
  });
  assert.deepEqual(legacy.permissions, ['import-file']);
});

test('install waits for approval, then lifecycle runs end to end', async () => {
  const { system } = tempSystem();
  const installed = await system.installAddon(addonZip(baseManifest()));
  assert.equal(installed.status, 'pending-approval');
  assert.equal(installed.requiresApproval, true);
  assert.match(installed.hash, /^[0-9a-f]{64}$/);

  // Unapproved code never loads.
  await assert.rejects(
    system.importFileViaAddon('sample-addon', 'data', 'x.sample'),
    /approved "import-file" permission/);
  assert.deepEqual(await system.listContributions(), []);

  const approved = await system.approveAddon('sample-addon');
  assert.equal(approved.status, 'enabled');
  const imported = await system.importFileViaAddon(
    'sample-addon', 'hello', 'x.sample');
  assert.equal(imported.project.format, 'motioncraft-project');
  const exported = await system.exportFileViaAddon(
    'sample-addon', { title: 'Demo', layers: [] }, 'demo.xml');
  assert.match(exported.xml, /<scene/);

  // Declarative + runtime contributions, priority order, slot filter.
  const all = await system.listContributions();
  assert.deepEqual(all.map((entry) => entry.id), [
    'sample-pass', 'sample-tool', 'sample-panel', 'sample-menu',
    'sample-effect',
  ]);
  assert.deepEqual(
    (await system.listContributions({ kind: 'panel' }))
      .map((entry) => entry.slot),
    ['inspector']);

  // Disable cleans registrations up in reverse order.
  const disabled = await system.disableAddon('sample-addon');
  assert.equal(disabled.status, 'disabled');
  assert.deepEqual(globalThis.__mcAddonOrder, ['last', 'first']);
  assert.deepEqual(await system.listContributions(), []);
  await assert.rejects(
    system.importFileViaAddon('sample-addon', 'data', 'x.sample'),
    /cannot load: disabled/);

  // Approval is kept, so re-enable and unload both work.
  assert.equal((await system.enableAddon('sample-addon')).status, 'enabled');
  assert.equal((await system.listContributions()).length, 5);
  assert.equal((await system.unloadAddon('sample-addon')).status, 'disabled');
  assert.deepEqual(await system.listContributions(), []);

  const removed = await system.uninstallAddon('sample-addon');
  assert.equal(removed.removed, true);
  assert.deepEqual(system.listAddons(), []);
});

test('partial approval gates each capability separately', async () => {
  const { system } = tempSystem();
  await system.installAddon(addonZip(baseManifest()));
  const approved = await system.approveAddon(
    'sample-addon', ['import-file', 'storage', 'contributions']);
  assert.equal(approved.status, 'enabled');
  assert.equal(approved.requiresApproval, true);
  await system.importFileViaAddon('sample-addon', 'data', 'x.sample');
  await assert.rejects(
    system.exportFileViaAddon('sample-addon', { layers: [] }, 'x.xml'),
    /approved "export-file" permission/);
});

test('tampered package fails integrity and refuses to load', async () => {
  const { addonDir, system } = tempSystem();
  await system.installAddon(addonZip(baseManifest()));
  await system.approveAddon('sample-addon');
  await system.disableAddon('sample-addon');
  fs.appendFileSync(
    path.join(addonDir, 'sample-addon', 'handler.cjs'), '\n// tampered\n');
  const listed = system.listAddons();
  assert.equal(listed[0].status, 'integrity-failed');
  assert.match(listed[0].statusReason, /SHA-256 mismatch/);
  await assert.rejects(system.enableAddon('sample-addon'),
    /SHA-256 mismatch/);
});

test('host and API version ranges are enforced at install', async () => {
  const { system } = tempSystem();
  await assert.rejects(
    system.installAddon(addonZip(baseManifest({
      engines: { motioncraft: '>=9.0.0' } }))),
    /requires MotionCraft >=9\.0\.0, this host is 0\.0\.1/);
  await assert.rejects(
    system.installAddon(addonZip(baseManifest({
      engines: { api: '^2.0.0' } }))),
    /requires addon API \^2\.0\.0/);
});

test('dependencies and conflicts are checked at install and enable', async () => {
  const { system } = tempSystem();
  const dependent = baseManifest({
    id: 'dependent-addon', name: 'Dependent',
    dependencies: { 'sample-addon': '^1.0.0' },
    contributions: [],
  });
  await assert.rejects(system.installAddon(addonZip(dependent)),
    /requires addon sample-addon .* not installed/);

  await system.installAddon(addonZip(baseManifest()));
  await system.installAddon(addonZip(dependent));
  await assert.rejects(system.approveAddon('dependent-addon'),
    /requires addon sample-addon to be enabled first/);
  await system.approveAddon('sample-addon');
  assert.equal(
    (await system.approveAddon('dependent-addon')).status, 'enabled');
  await assert.rejects(system.disableAddon('sample-addon'),
    /cannot be disabled while dependent-addon/);
  await assert.rejects(system.uninstallAddon('sample-addon'),
    /cannot be removed while dependent-addon/);

  const conflicting = baseManifest({
    id: 'conflicting-addon', name: 'Conflicting',
    conflicts: { 'sample-addon': '*' },
    contributions: [],
  });
  await assert.rejects(system.installAddon(addonZip(conflicting)),
    /conflicts with installed addon sample-addon/);
});

test('storage is quota-bound and isolated per addon', async () => {
  const { system } = tempSystem({ storageQuotaBytes: 200 });
  await system.installAddon(addonZip(baseManifest()));
  await system.approveAddon('sample-addon');
  const other = baseManifest({
    id: 'other-addon', name: 'Other', contributions: [],
    permissions: ['import-file', 'export-file', 'storage'],
  });
  const otherHandler = `"use strict";
module.exports = {
  activate(api) {
    globalThis.__mcOtherStorage = api.storage.get('activated');
    try {
      api.storage.set('blob', 'x'.repeat(500));
      globalThis.__mcQuotaError = null;
    } catch (error) {
      globalThis.__mcQuotaError = error.message;
    }
  },
  importFile() {
    return { project: { format: 'motioncraft-project', version: 2,
      layers: [] } };
  },
};
`;
  await system.installAddon(addonZip(other, otherHandler));
  await system.approveAddon('other-addon');
  // sample-addon stored activated=true; other-addon cannot see it.
  assert.equal(globalThis.__mcOtherStorage, null);
  assert.match(globalThis.__mcQuotaError, /storage quota exceeded/);
});

function presetZip() {
  const folder = path.join(repoRoot, 'addon', 'preset', 'preset-support');
  const files = {};
  const visit = (dir, prefix) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) visit(path.join(dir, entry.name), relative);
      else files[relative] = fs.readFileSync(path.join(dir, entry.name));
    }
  };
  visit(folder, '');
  return makeZip(files);
}

const presetFixture = `<scene title="Fixture" width="720" height="1280" bgcolor="#ff102030" totalTime="8000" fps="30">
  <shape id="shape1" label="Box" startTime="0" endTime="8000" fillType="color" s=".rect">
    <property name="size" type="vec2" value="100,100" />
    <fillColor value="#ff3366ff" />
    <transform>
      <location value="360,640,0" />
      <scale value="1,1" /><rotation value="0" /><opacity value="1" />
    </transform>
  </shape>
</scene>`;

test('preset-support import and export survive the new system', async () => {
  const { system } = tempSystem();
  const installed = await system.installAddon(presetZip());
  assert.equal(installed.id, 'preset-support');
  assert.equal(installed.status, 'pending-approval');
  assert.deepEqual(installed.permissions,
    ['import-file', 'export-file', 'contributions']);
  await system.approveAddon('preset-support');
  const imported = await system.importFileViaAddon(
    'preset-support', presetFixture, 'fixture.xml');
  assert.equal(imported.project.layers.length, 1);
  const exported = await system.exportFileViaAddon(
    'preset-support', imported.project, 'fixture.xml');
  assert.match(exported.xml, /<scene/);
  const contributions = await system.listContributions({ slot: 'export' });
  assert.deepEqual(contributions.map((entry) => entry.id),
    ['preset-export-panel']);
});

test('pre-existing installed addon is migrated, not broken', async () => {
  const { addonDir, system } = tempSystem();
  const source = path.join(repoRoot, 'addon', 'preset', 'preset-support');
  fs.cpSync(source, path.join(addonDir, 'preset-support'),
    { recursive: true });
  const listed = system.listAddons();
  assert.equal(listed[0].status, 'enabled');
  assert.equal(listed[0].legacy, true);
  const imported = await system.importFileViaAddon(
    'preset-support', presetFixture, 'fixture.xml');
  assert.equal(imported.project.layers.length, 1);
  // A folder dropped in after the state file exists needs approval.
  const dropped = baseManifest({ id: 'dropped-addon', name: 'Dropped' });
  const droppedFolder = path.join(addonDir, 'dropped-addon');
  fs.mkdirSync(droppedFolder);
  fs.writeFileSync(path.join(droppedFolder, 'manifest.json'),
    JSON.stringify(dropped));
  fs.writeFileSync(path.join(droppedFolder, 'handler.cjs'), sampleHandler);
  const relisted = system.listAddons();
  assert.equal(
    relisted.find((addon) => addon.id === 'dropped-addon').status,
    'pending-approval');
});
