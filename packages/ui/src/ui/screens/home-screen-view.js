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

// Addon import buttons are rendered from the installed addon manifest;
// nothing is hardcoded in the UI. Installing an addon shows its button,
// removing it hides the button.
async function renderAddonImports() {
  const container = document.getElementById('mc-home-addon-imports');
  if (!container) return;
  container.innerHTML = '';
  let addons = [];
  try {
    const response = await fetch('/api/addons');
    if (response.ok) addons = (await response.json()).addons || [];
  } catch { addons = []; }
  // The main project picker offers the native type plus whatever an
  // installed import addon declares in its manifest.
  const projectPicker = document.getElementById('mc-home-import-file');
  if (projectPicker) {
    const declared = addons.flatMap((addon) => (addon.capabilities || [])
      .filter((capability) => capability.type === 'import-file' && capability.accept)
      .map((capability) => capability.accept));
    const parts = ['.json,application/json', ...declared]
      .join(',').split(',').map((part) => part.trim()).filter(Boolean);
    projectPicker.accept = [...new Set(parts)].join(',');
  }
  for (const addon of addons) {
    for (const capability of addon.capabilities || []) {
      if (capability.type === 'import-file') {
        const row = document.createElement('div');
        row.className = 'mc-import-input-wrap mc-addon-import-wrap';
        row.dataset.addonId = addon.id;
        const label = document.createElement('label');
        label.className = 'mc-import-file-btn mc-addon-import-file-btn';
        label.textContent = capability.buttonLabel;
        label.title = capability.label;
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
        const removeButton = document.createElement('button');
        removeButton.className = 'mc-addon-remove-btn';
        removeButton.textContent = 'Remove';
        removeButton.title = `Remove addon ${addon.name}`;
        removeButton.addEventListener('click', async () => {
          try {
            const response = await fetch('/api/addons/uninstall', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: addon.id }),
            });
            const data = await response.json().catch(() => null);
            if (!response.ok) throw new Error(data?.error || `HTTP ${response.status}`);
            setImportStatus(`Addon ${addon.name} removed.`, 'info');
            renderAddonImports();
          } catch (error) {
            setImportStatus(`Failed to remove addon: ${error.message}`, 'error');
          }
        });
        row.append(label, removeButton);
        container.appendChild(row);
        continue;
      }
      if (capability.type !== 'import-link') continue;
      const row = document.createElement('div');
      row.className = 'mc-import-input-wrap mc-addon-import-wrap';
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
      const removeButton = document.createElement('button');
      removeButton.className = 'mc-addon-remove-btn';
      removeButton.textContent = 'Remove';
      removeButton.title = `Remove addon ${addon.name}`;
      removeButton.addEventListener('click', async () => {
        try {
          const response = await fetch('/api/addons/uninstall', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: addon.id }),
          });
          const data = await response.json().catch(() => null);
          if (!response.ok) throw new Error(data?.error || `HTTP ${response.status}`);
          setImportStatus(`Addon ${addon.name} removed.`, 'info');
          renderAddonImports();
        } catch (error) {
          setImportStatus(`Failed to remove addon: ${error.message}`, 'error');
        }
      });
      row.append(input, button, removeButton);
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
    setImportStatus(`Addon ${data.addon.name} installed.`, 'info');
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
      <div class="mc-import-input-wrap">
        <input type="url" id="mc-home-motioncraft-link" class="mc-import-input" placeholder="Paste a project link, /project/<id>, or Drive" autocapitalize="off" spellcheck="false">
        <button id="mc-home-btn-import-link" class="mc-import-btn">Open</button>
      </div>
      <div id="mc-home-addon-imports"></div>
      <div class="mc-import-actions">
        <label class="mc-import-file-btn">Choose project file
          <input type="file" id="mc-home-import-file" accept=".json,.mcproject,.mctemplate,application/json" hidden>
        </label>
        <label class="mc-import-file-btn">Install addon (.zip)
          <input type="file" id="mc-home-install-addon" accept=".zip,application/zip" hidden>
        </label>
      </div>
      <div id="mc-home-import-status" class="mc-import-status" style="display:none;"></div>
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
