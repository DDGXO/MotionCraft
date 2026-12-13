// Client side of the addon import and export contracts.
//
// The core editor only opens and saves MotionCraft native project
// documents. External preset documents are translated by an installed
// addon that declares an "import-file" capability, and a native
// project is written back to preset XML by an addon that declares an
// "export-file" capability; these helpers find such an addon and ask
// the server to run it. Without one, the caller gets a clear error
// instead of a half-opened project or a silent export.

export function looksLikeExternalXml(text) {
  return /<scene[\s>]|<element[\s>]/.test(String(text || ''));
}

let addonListPromise = null;

async function installedAddons(force = false) {
  if (force) addonListPromise = null;
  if (!addonListPromise) {
    addonListPromise = fetch('/api/addons', { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : { addons: [] }))
      .then((payload) => {
        const addons = payload.addons || [];
        console.log(
          '[ADDON] installed addons from /api/addons: '
          + (addons.length
            ? addons.map((addon) => `${addon.id}[${addon.status || 'enabled'}:`
              + `${(addon.capabilities || [])
                .map((capability) => capability.type).join(',')}]`).join(' ')
            : 'none'),
        );
        return addons;
      })
      .catch((error) => {
        console.log(`[ADDON] /api/addons fetch failed: ${error.message}`);
        return [];
      });
  }
  return addonListPromise;
}

// A page session can outlive an addon install or a server restart:
// the cached list may predate the capability being looked for. When
// the cached list has no match, refetch once before giving up.
async function findAddonByCapability(type) {
  // Only an enabled addon may run: installed-but-unapproved, disabled,
  // incompatible, and integrity-failed addons are never picked.
  const matches = (addons) => addons.find((addon) => (!addon.status || addon.status === 'enabled')
    && (addon.capabilities || [])
      .some((capability) => capability.type === type)) || null;
  const cached = matches(await installedAddons());
  if (cached) return cached;
  console.log(`[ADDON] no ${type} addon in cached list, refetching /api/addons`);
  return matches(await installedAddons(true));
}

export function forgetAddonList() {
  addonListPromise = null;
}

export async function findImportFileAddon() {
  return findAddonByCapability('import-file');
}

// File-picker accept list for opening a project: the native document
// type plus whatever the installed import addon declares in its
// manifest. The core names no external format of its own; without an
// addon the picker offers native projects only.
export const NATIVE_PROJECT_ACCEPT = '.json,application/json';

function importFileAcceptLists(addons) {
  return addons
    .filter((addon) => (!addon.status || addon.status === 'enabled'))
    .flatMap((addon) => (addon.capabilities || [])
      .filter((capability) => capability.type === 'import-file' && capability.accept)
      .map((capability) => capability.accept));
}

export async function projectFileAccept() {
  let acceptLists = importFileAcceptLists(await installedAddons());
  if (!acceptLists.length) {
    // Same stale-cache guard as findAddonByCapability: the cached
    // list may predate an addon install.
    acceptLists = importFileAcceptLists(await installedAddons(true));
  }
  const parts = [NATIVE_PROJECT_ACCEPT, ...acceptLists]
    .join(',')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  return [...new Set(parts)].join(',');
}

// Whether a file name / MIME type matches an HTML accept list, using
// the same rules as a file input: ".ext" entries match the name
// suffix, "type/subtype" entries match the MIME type exactly, and
// "type/*" entries match any subtype. Drag-and-drop and URL routing
// use this with projectFileAccept(), so the core routes native
// project files plus whatever an installed import addon declares in
// its manifest, and names no external format of its own.
export function matchesAcceptList(name, type, accept) {
  const lowerName = String(name || '').toLowerCase();
  const lowerType = String(type || '').split(';')[0].trim().toLowerCase();
  return String(accept || '')
    .split(',')
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean)
    .some((part) => {
      if (part.startsWith('.')) return lowerName.endsWith(part);
      if (!lowerType || !part.includes('/')) return false;
      if (part.endsWith('/*')) return lowerType.startsWith(part.slice(0, -1));
      return lowerType === part;
    });
}

// Point a file input at projectFileAccept() once the addon list is
// known. The input starts on the native accept list, so it stays
// usable before (or without) an answer from the server.
export function applyProjectFileAccept(input) {
  if (!input) return;
  input.accept = NATIVE_PROJECT_ACCEPT;
  projectFileAccept()
    .then((accept) => { input.accept = accept; })
    .catch(() => {});
}

// Translate one external preset document through the installed addon.
// Returns native project document text ready for sceneFromProjectText.
export async function translateExternalProjectText(text, filename = '', fallback = null) {
  const startedAt = Date.now();
  console.log(`[IMPORT] translate start: ${filename} (${text.length} chars)`);
  const addon = await findImportFileAddon();
  console.log(`[IMPORT] translate addon: ${addon ? addon.id : 'none installed'}`);
  if (!addon) {
    throw new Error(
      `${filename || 'project'}: external preset file. `
      + 'Install the bundled preset support addon (addon/preset) to open it.',
    );
  }
  const params = new URLSearchParams({ addon: addon.id, name: filename || 'preset.xml' });
  let response;
  try {
    response = await fetch(`/api/addon-import-file?${params.toString()}`, {
      method: 'POST',
      headers: { 'Content-Type': fallback ? 'application/json' : 'text/plain; charset=utf-8' },
      body: fallback ? JSON.stringify({ text, fallback }) : text,
      signal: AbortSignal.timeout(30000),
    });
  } catch (error) {
    const reason = error.name === 'TimeoutError'
      ? 'translator did not answer within 30s'
      : error.message;
    console.log(`[IMPORT] translate request failed: ${filename}: ${reason}`);
    throw new Error(`${filename}: ${reason}`);
  }
  console.log(
    `[IMPORT] translate response: HTTP ${response.status} (${Date.now() - startedAt}ms)`,
  );
  let payload = null;
  try { payload = await response.json(); } catch { /* handled below */ }
  if (!response.ok || !payload || !payload.project) {
    const reason = (payload && payload.error) || `Addon import failed (HTTP ${response.status})`;
    console.log(`[IMPORT] translate failed: ${filename}: ${reason}`);
    throw new Error(reason);
  }
  console.log(
    `[IMPORT] translate done: ${filename} -> ${payload.project.layers.length} layers `
    + `(${Date.now() - startedAt}ms)`,
  );
  return {
    text: JSON.stringify(payload.project),
    name: payload.projectName || filename.replace(/\.[^.]+$/, '') + '.json',
    media: payload.media || [],
  };
}

export async function findExportFileAddon() {
  return findAddonByCapability('export-file');
}

function exportClockTime(date = new Date()) {
  const pad = (value, width = 2) => String(value).padStart(width, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:`
    + `${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`;
}

// Write one native project document as preset XML through the
// installed addon. Returns { xml, fileName, stats, warnings } ready
// for the caller to download. Every step logs with clock time and
// elapsed duration, in the same shape as the [IMPORT] logs.
export async function exportNativeProjectXml(project, filename = '') {
  const startedAt = Date.now();
  const step = (message) => {
    console.log(
      `[EXPORT] ${exportClockTime()} ${message} `
      + `(+${Date.now() - startedAt}ms)`,
    );
  };
  const title = (project && project.title) || filename || 'preset';
  step(
    `export start: "${title}" `
    + `${(project && project.layers ? project.layers.length : 0)} layers`,
  );
  const addon = await findExportFileAddon();
  step(`export addon: ${addon ? addon.id : 'none installed'}`);
  if (!addon) {
    throw new Error(
      'Preset XML export needs the bundled preset support addon '
      + '(addon/preset) installed.',
    );
  }
  const params = new URLSearchParams({
    addon: addon.id,
    name: filename || `${title}.xml`,
  });
  let response;
  try {
    response = await fetch(`/api/addon-export-file?${params.toString()}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project }),
      signal: AbortSignal.timeout(30000),
    });
  } catch (error) {
    const reason = error.name === 'TimeoutError'
      ? 'exporter did not answer within 30s'
      : error.message;
    step(`export request failed: "${title}": ${reason}`);
    throw new Error(`${title}: ${reason}`);
  }
  step(`export response: HTTP ${response.status}`);
  let payload = null;
  try { payload = await response.json(); } catch { /* handled below */ }
  if (!response.ok || !payload || !payload.xml) {
    const reason = (payload && payload.error)
      || `Addon export failed (HTTP ${response.status})`;
    step(`export failed: "${title}": ${reason}`);
    throw new Error(reason);
  }
  for (const warning of payload.warnings || []) {
    step(`export warning: ${warning}`);
  }
  step(
    `export done: ${payload.fileName || filename} `
    + `(${payload.xml.length} chars, `
    + `${(payload.warnings || []).length} warning(s))`,
  );
  return {
    xml: payload.xml,
    fileName: payload.fileName || filename || 'preset.xml',
    stats: payload.stats || {},
    warnings: payload.warnings || [],
  };
}

// Contributions registered by enabled addons, highest priority first.
// Editor surfaces (menus, panels, tools, effect providers, render
// passes) query their slot here instead of hardcoding addon entries;
// a contribution disappears on its own when the addon is disabled.
export async function fetchAddonContributions(kind = '', slot = '') {
  const startedAt = Date.now();
  const params = new URLSearchParams();
  if (kind) params.set('kind', kind);
  if (slot) params.set('slot', slot);
  try {
    const response = await fetch(
      `/api/addons/contributions?${params.toString()}`,
      { cache: 'no-store' });
    const payload = response.ok ? await response.json() : null;
    const contributions = payload?.contributions || [];
    console.log(
      `[ADDON] contributions kind=${kind || 'any'} slot=${slot || 'any'}: `
      + `${contributions.length} (${Date.now() - startedAt}ms)`,
    );
    return contributions;
  } catch (error) {
    console.log(`[ADDON] contributions fetch failed: ${error.message}`);
    return [];
  }
}
