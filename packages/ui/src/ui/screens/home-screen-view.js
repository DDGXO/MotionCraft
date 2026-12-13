import { loadIntoEditor } from './home-navigation.js';
import { loadHomeProjects } from './home-projects.js';
import { openNewProjectModal } from './home-new-project.js';

function importLog(message) {
  console.log(`[IMPORT] ${message}`);
}

function setImportStatus(message, kind) {
  importLog(message);
  const status = document.getElementById('mc-home-import-status');
  if (!status) return;
  status.textContent = message;
  status.className = `mc-import-status ${kind}`;
  status.style.display = 'block';
}

async function importFromHome(link, addonId = null) {
  if (!link) {
    setImportStatus(addonId ? 'Enter a link first.' : 'Enter a project link, /project/<id>, or Drive link first.', 'error');
    return;
  }
  setImportStatus('Fetching project...', 'info');
  try {
    if (!window.MC?.loadPreset) return;
    await loadIntoEditor(link, 'Imported Preset', addonId ? { addon: addonId } : null);
    const status = document.getElementById('mc-home-import-status');
    if (status) status.style.display = 'none';
  } catch (error) {
    setImportStatus(`Failed to load: ${error.message}`, 'error');
  }
}

async function importAddonFile(file, addonId) {
  if (!file) return;
  const startedAt = Date.now();
  setImportStatus(`Reading ${file.name} (${file.size} bytes)...`, 'info');
  try {
    const text = await file.text();
    setImportStatus(`Translating ${file.name} (${text.length} chars)...`, 'info');
    const params = new URLSearchParams({ addon: addonId, name: file.name });
    const response = await fetch(`/api/addon-import-file?${params.toString()}`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      body: text,
      signal: AbortSignal.timeout(30000),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.project) {
      throw new Error(data?.error || `HTTP ${response.status}`);
    }
    importLog(
      `translated ${file.name}: ${data.project.layers.length} layers `
      + `(${Date.now() - startedAt}ms)`,
    );
    setImportStatus(`Opening ${file.name} in editor...`, 'info');
    if (!window.MC?.loadPreset) return;
    const nativeFile = new File(
      [JSON.stringify(data.project)],
      data.projectName || 'imported-project.json',
      { type: 'application/json' },
    );
    await loadIntoEditor(nativeFile, 'Imported Preset');
    importLog(`opened ${file.name} (${Date.now() - startedAt}ms total)`);
    const status = document.getElementById('mc-home-import-status');
    if (status) status.style.display = 'none';
  } catch (error) {
    const reason = error.name === 'TimeoutError'
      ? 'translator did not answer within 30s'
      : error.message;
    setImportStatus(`Failed to load ${file.name}: ${reason}`, 'error');
  }
}

async function importProjectFile(file) {
  if (!file) return;
  const startedAt = Date.now();
  setImportStatus(`Reading ${file.name} (${file.size} bytes)...`, 'info');
  try {
    if (!window.MC?.loadPreset) return;
    setImportStatus(`Opening ${file.name} in editor...`, 'info');
    await loadIntoEditor(file, 'Imported Preset');
    importLog(`opened ${file.name} (${Date.now() - startedAt}ms total)`);
    const status = document.getElementById('mc-home-import-status');
    if (status) status.style.display = 'none';
  } catch (error) {
    setImportStatus(`Failed to load ${file.name}: ${error.message}`, 'error');
  }
}

// Addon UI is rendered from the installed addon manifests; nothing is
// hardcoded. An addon only shows its capability buttons while it is
// enabled: a fresh install first asks the user to approve the
// permissions it declared, and no addon code runs before that.
const ADDON_PERMISSION_LABELS = {
  'import-file': 'Import files you pick into projects',
  'export-file': 'Export projects to files',
  'import-link': 'Fetch and import projects from links',
  media: 'Serve its package media to the editor',
  network: 'Reach the network from the server',
  storage: 'Keep up to 1 MB of its own JSON storage',
  contributions: 'Add menus, panels, tools, effects, or render passes',
};

async function addonAction(addon, action, body = {}) {
  const startedAt = Date.now();
  console.log(`[ADDON] ${action} ${addon.id} requested`);
  const response = await fetch(`/api/addons/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: addon.id, ...body }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || `HTTP ${response.status}`);
  console.log(
    `[ADDON] ${action} ${addon.id} done: ${data.addon?.status || 'removed'} `
    + `(${Date.now() - startedAt}ms)`,
  );
  return data;
}

function addonButton(label, title, onClick, variant = '') {
  const button = document.createElement('button');
  button.className = `mc-addon-action-btn ${variant}`.trim();
  button.textContent = label;
  button.title = title;
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      await onClick();
    } catch (error) {
      setImportStatus(`Addon action failed: ${error.message}`, 'error');
      button.disabled = false;
    }
  });
  return button;
}

function renderAddonApproval(addon, container) {
  const card = document.createElement('div');
  card.className = 'mc-addon-card mc-addon-approval';
  card.dataset.addonId = addon.id;
  const heading = document.createElement('div');
  heading.className = 'mc-addon-card-title';
  heading.textContent = `${addon.name} ${addon.version} asks for permission`;
  const note = document.createElement('div');
  note.className = 'mc-addon-card-note';
  note.textContent = 'Nothing from this addon runs until you approve. '
    + 'Uncheck anything you do not want to allow.';
  card.append(heading, note);
  const unapproved = (addon.permissions || [])
    .filter((permission) => !(addon.approvedPermissions || [])
      .includes(permission));
  const checkboxes = unapproved.map((permission) => {
    const row = document.createElement('label');
    row.className = 'mc-addon-permission';
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = true;
    checkbox.value = permission;
    const text = document.createElement('span');
    text.textContent = ADDON_PERMISSION_LABELS[permission] || permission;
    row.append(checkbox, text);
    card.appendChild(row);
    return checkbox;
  });
  const actions = document.createElement('div');
  actions.className = 'mc-addon-card-actions';
  actions.appendChild(addonButton(
    'Approve and enable', `Approve permissions for ${addon.name}`,
    async () => {
      const approved = [
        ...(addon.approvedPermissions || []),
        ...checkboxes.filter((box) => box.checked).map((box) => box.value),
      ];
      const data = await addonAction(addon, 'approve',
        { permissions: approved });
      setImportStatus(
        data.addon.status === 'enabled'
          ? `Addon ${addon.name} enabled.`
          : `Addon ${addon.name}: ${data.addon.statusReason || data.addon.status}`,
        'info');
      renderAddonImports();
    }));
  actions.appendChild(addonButton(
    'Remove', `Remove addon ${addon.name}`, async () => {
      await addonAction(addon, 'uninstall');
      setImportStatus(`Addon ${addon.name} removed.`, 'info');
      renderAddonImports();
    }));
  card.appendChild(actions);
  container.appendChild(card);
}

function renderAddonManagementRow(addon, container) {
  const card = document.createElement('article');
  card.className = 'mc-addon-item';
  card.dataset.addonId = addon.id;
  card.dataset.status = addon.status;

  const main = document.createElement('div');
  main.className = 'mc-addon-item-main';
  const head = document.createElement('div');
  head.className = 'mc-addon-item-head';
  const title = document.createElement('span');
  title.className = 'mc-addon-item-name';
  title.textContent = addon.name;
  const version = document.createElement('span');
  version.className = 'mc-addon-item-version';
  version.textContent = addon.version || '';
  const status = document.createElement('span');
  status.className = 'mc-addon-item-status';
  status.textContent = addon.status === 'enabled'
    ? 'Enabled'
    : addon.status.replace(/-/g, ' ');
  head.append(title, version, status);
  main.appendChild(head);

  const description = addon.description || addon.statusReason;
  if (description) {
    const note = document.createElement('p');
    note.className = 'mc-addon-item-desc';
    note.textContent = description;
    note.title = description;
    main.appendChild(note);
  }
  if (addon.description && addon.statusReason) {
    const reason = document.createElement('p');
    reason.className = 'mc-addon-item-reason';
    reason.textContent = addon.statusReason;
    main.appendChild(reason);
  }
  card.appendChild(main);

  const actions = document.createElement('div');
  actions.className = 'mc-addon-item-actions';
  if (addon.status === 'disabled') {
    actions.appendChild(addonButton(
      'Enable', `Enable addon ${addon.name}`, async () => {
        await addonAction(addon, 'enable');
        setImportStatus(`Addon ${addon.name} enabled.`, 'info');
        renderAddonImports();
      }, 'is-primary'));
  }
  if (addon.status === 'enabled') {
    actions.appendChild(addonButton(
      'Disable', `Disable addon ${addon.name}`, async () => {
        await addonAction(addon, 'disable');
        setImportStatus(`Addon ${addon.name} disabled.`, 'info');
        renderAddonImports();
      }));
  }
  actions.appendChild(addonButton(
    'Remove', `Remove addon ${addon.name}`, async () => {
      await addonAction(addon, 'uninstall');
      setImportStatus(`Addon ${addon.name} removed.`, 'info');
      renderAddonImports();
    }, 'is-danger'));
  card.appendChild(actions);
  container.appendChild(card);
}

async function renderAddonImports() {
  const container = document.getElementById('mc-home-addon-imports');
  if (!container) return;
  container.innerHTML = '';
  const actionTiles = document.getElementById('mc-home-addon-actions');
  if (actionTiles) actionTiles.innerHTML = '';
  let addons = [];
  try {
    const response = await fetch('/api/addons');
    if (response.ok) addons = (await response.json()).addons || [];
  } catch { addons = []; }
  console.log(
    '[ADDON] home addons: '
    + (addons.length
      ? addons.map((addon) => `${addon.id}[${addon.status}]`).join(' ')
      : 'none'),
  );
  // The main project picker offers the native type plus whatever an
  // enabled import addon declares in its manifest.
  const projectPicker = document.getElementById('mc-home-import-file');
  if (projectPicker) {
    const declared = addons
      .filter((addon) => !addon.status || addon.status === 'enabled')
      .flatMap((addon) => (addon.capabilities || [])
        .filter((capability) => capability.type === 'import-file' && capability.accept)
        .map((capability) => capability.accept));
    const parts = ['.json,application/json', ...declared]
      .join(',').split(',').map((part) => part.trim()).filter(Boolean);
    projectPicker.accept = [...new Set(parts)].join(',');
  }
  for (const addon of addons) {
    addon.status = addon.status || 'enabled';
    if (addon.status === 'pending-approval') {
      renderAddonApproval(addon, container);
      continue;
    }
    renderAddonManagementRow(addon, container);
    if (addon.status === 'enabled' && addon.requiresApproval) {
      renderAddonApproval(addon, container);
    }
    if (addon.status !== 'enabled') continue;
    for (const capability of addon.capabilities || []) {
      if (capability.type === 'import-file') {
        const label = document.createElement('label');
        label.className = 'mc-home-file-btn mc-addon-import-file-btn';
        label.dataset.addonId = addon.id;
        label.title = capability.label || addon.name;
        label.textContent = capability.buttonLabel;
        const picker = document.createElement('input');
        picker.type = 'file';
        picker.className = 'mc-addon-import-file';
        if (capability.accept) picker.accept = capability.accept;
        picker.hidden = true;
        picker.addEventListener('change', (event) => {
          importAddonFile(event.target.files?.[0], addon.id);
          event.target.value = '';
        });
        label.appendChild(picker);
        (actionTiles || container).appendChild(label);
        continue;
      }
      if (capability.type !== 'import-link') continue;
      const row = document.createElement('div');
      row.className = 'mc-import-input-wrap mc-addon-link-row';
      row.dataset.addonId = addon.id;
      const input = document.createElement('input');
      input.type = 'url';
      input.className = 'mc-import-input mc-addon-import-input';
      input.placeholder = capability.placeholder;
      input.setAttribute('aria-label', capability.label);
      input.autocapitalize = 'off';
      input.spellcheck = false;
      const button = document.createElement('button');
      button.className = 'mc-import-btn mc-addon-import-btn';
      button.textContent = capability.buttonLabel;
      button.title = capability.label;
      button.addEventListener('click', () => importFromHome(input.value.trim(), addon.id));
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') importFromHome(input.value.trim(), addon.id);
      });
      row.append(input, button);
      container.appendChild(row);
    }
  }
}

async function installAddonFile(file) {
  if (!file) return;
  setImportStatus(`Installing addon ${file.name}...`, 'info');
  try {
    const response = await fetch('/api/addons/install', { method: 'POST', body: file });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error(data?.error || `HTTP ${response.status}`);
    setImportStatus(
      data.addon.status === 'pending-approval'
        ? `Addon ${data.addon.name} installed. Approve its permissions below to enable it.`
        : `Addon ${data.addon.name} installed.`,
      'info');
    renderAddonImports();
  } catch (error) {
    setImportStatus(`Failed to install addon: ${error.message}`, 'error');
  }
}

export function setupHomeScreen() {
  if (document.getElementById('mc-home-screen')) return;
  const home = document.createElement('div');
  home.id = 'mc-home-screen';
  home.innerHTML = `
    <header class="mc-home-header">
      <div class="mc-home-brand">
        <img src="/icons/icon-095.svg" alt="MotionCraft" class="mc-home-logo-svg">
      </div>
      <div class="mc-home-heading">
        <h1>Your projects</h1>
        <p>Pick up where you left off, or start something new.</p>
      </div>
      <button id="mc-home-new-btn" class="mc-home-new-btn">+ New project</button>
    </header>
    <div class="mc-home-import-bar" id="mc-home-import-bar">
      <section class="mc-home-open" aria-label="Open a project">
        <div class="mc-import-input-wrap">
          <input type="url" id="mc-home-motioncraft-link" class="mc-import-input" placeholder="Paste a project link, /project/<id>, or Drive" autocapitalize="off" spellcheck="false">
          <button id="mc-home-btn-import-link" class="mc-import-btn">Open</button>
        </div>
        <div class="mc-home-file-actions">
          <label class="mc-home-file-btn" title="MotionCraft project or template">Choose project file
            <input type="file" id="mc-home-import-file" accept=".json,.mcproject,.mctemplate,application/json" hidden>
          </label>
          <div id="mc-home-addon-actions" class="mc-home-file-actions-addon"></div>
        </div>
        <div id="mc-home-import-status" class="mc-import-status" style="display:none;"></div>
      </section>
      <section class="mc-home-addons" aria-label="Addons">
        <div class="mc-home-addons-head">
          <h2>Addons</h2>
          <label class="mc-addon-install-btn">Install addon (.zip)
            <input type="file" id="mc-home-install-addon" accept=".zip,application/zip" hidden>
          </label>
        </div>
        <div id="mc-home-addon-imports"></div>
      </section>
    </div>
    <main class="mc-home-content" id="mc-home-content">
      <div id="mc-home-project-list" class="mc-project-grid"></div>
    </main>
    <button id="mc-home-fab" class="mc-home-fab" title="Create New Project">
      <img src="/icons/icon-003.svg" alt="Create Project">
    </button>`;
  document.body.appendChild(home);

  const importButton = home.querySelector('#mc-home-btn-import-link');
  const importInput = home.querySelector('#mc-home-motioncraft-link');
  importButton?.addEventListener('click', () => importFromHome(importInput.value.trim()));
  importInput?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') importFromHome(importInput.value.trim());
  });
  home.querySelector('#mc-home-import-file')?.addEventListener('change', (event) => {
    importProjectFile(event.target.files?.[0]);
    event.target.value = '';
  });
  home.querySelector('#mc-home-install-addon')?.addEventListener('change', (event) => {
    installAddonFile(event.target.files?.[0]);
    event.target.value = '';
  });
  renderAddonImports();
  home.querySelector('#mc-home-new-btn')?.addEventListener('click', openNewProjectModal);
  loadHomeProjects();
  home.querySelector('#mc-home-fab')?.addEventListener('click', openNewProjectModal);
}

export function updateTabIndicator(button) {
  const indicator = document.getElementById('mc-home-tab-indicator');
  if (!indicator || !button) return;
  indicator.style.left = `${button.offsetLeft}px`;
  indicator.style.width = `${button.offsetWidth}px`;
}
