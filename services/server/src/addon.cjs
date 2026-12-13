"use strict";

// MotionCraft addon system, modelled on modloader platforms:
//
// - Strict manifest schema (addon-manifest.cjs): identity, semver,
//   host/API version ranges, granular permissions, dependencies,
//   conflicts, capabilities, and declarative contributions.
// - Install records the SHA-256 of the package contents; the hash is
//   verified again before any addon code is loaded, so a package that
//   changed on disk outside the install endpoint is refused.
// - No addon code runs before the user approves its permissions.
//   Approval and enable state persist in .addon-state.json beside the
//   installed folders; per-addon JSON storage (quota-bound, isolated)
//   lives in .storage/<id>.json.
// - Lifecycle: install -> approve -> enable (load + activate +
//   register contributions) -> disable (deactivate, then clean up
//   every registration in reverse order) -> unload (drop the module
//   from the require cache) -> uninstall.
// - Contributions (menu, panel, tool, effect-provider, render-pass)
//   carry a slot and priority and are registered declaratively from
//   the manifest or at runtime through the activation API; both are
//   removed when the addon is disabled or unloaded.
//
// Permissions gate the host APIs an addon may use and are shown to the
// user for approval; they are not a sandbox. An approved handler runs
// in the server process, which is why approval and integrity checks
// happen before the handler module is ever required.
//
// Addons that were already installed before the state file existed
// are migrated once (hash recorded, declared permissions approved,
// enabled) so an upgrade does not silently break a working install.
// Anything installed or dropped in afterwards needs approval.

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const { ADDON_DIR, MB, MOTIONCRAFT_VERSION } = require("./config.cjs");
const {
  ID_PATTERN, SLOT_PATTERN, ADDON_API_VERSION, CONTRIBUTION_KINDS,
  satisfiesRange, validateManifest, engineMismatch, publicManifest,
} = require("./addon-manifest.cjs");

const MAX_ZIP_BYTES = 10 * MB;
const MAX_ENTRIES = 200;
const MAX_TOTAL_BYTES = 50 * MB;
const MAX_FILE_BYTES = 20 * MB;
const DEFAULT_STORAGE_QUOTA_BYTES = 1 * MB;
const ALLOWED_EXTENSIONS = new Set([".cjs", ".js", ".mjs", ".json", ".md", ".txt"]);
const STORAGE_KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

function isLocalRequest(req) {
  const address = req.socket?.remoteAddress || "";
  return address === "127.0.0.1" || address === "::1" || address === "::ffff:127.0.0.1";
}

function clockTime(date = new Date()) {
  const pad = (value, width = 2) => String(value).padStart(width, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:`
    + `${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`;
}

// --- Package extraction and integrity ---------------------------------

function extractAddonZip(buf) {
  if (buf.length > MAX_ZIP_BYTES) throw new Error("Addon zip too large, limit is 10 MB");
  let endOffset = -1;
  for (let i = buf.length - 22; i >= 0; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { endOffset = i; break; }
  }
  if (endOffset === -1) throw new Error("Addon file is not a valid ZIP");
  const entryCount = buf.readUInt16LE(endOffset + 10);
  if (entryCount > MAX_ENTRIES) throw new Error("Addon zip contains too many files");
  let p = buf.readUInt32LE(endOffset + 16);
  const files = {};
  let total = 0;
  for (let e = 0; e < entryCount; e++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("Addon zip is corrupt");
    const method = buf.readUInt16LE(p + 10);
    const compressedSize = buf.readUInt32LE(p + 20);
    const nameLength = buf.readUInt16LE(p + 28);
    const extraLength = buf.readUInt16LE(p + 30);
    const commentLength = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLength);
    p += 46 + nameLength + extraLength + commentLength;
    if (!name || name.endsWith("/")) continue;
    if (name.includes("\\") || name.startsWith("/") || name.split("/").includes("..")) {
      throw new Error(`Addon zip: unsafe file name (${name})`);
    }
    if (!ALLOWED_EXTENSIONS.has(path.extname(name).toLowerCase())) {
      throw new Error(`Addon zip: file type not allowed (${name})`);
    }
    const localNameLength = buf.readUInt16LE(localOffset + 26);
    const localExtraLength = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const compressed = buf.subarray(dataStart, dataStart + compressedSize);
    let content;
    if (method === 0) content = Buffer.from(compressed);
    else if (method === 8) content = zlib.inflateRawSync(compressed);
    else throw new Error("Addon zip: unsupported compression method");
    if (content.length > MAX_FILE_BYTES) throw new Error(`Addon zip: file too large (${name})`);
    total += content.length;
    if (total > MAX_TOTAL_BYTES) throw new Error("Addon zip: total content too large");
    files[name] = content;
  }
  return files;
}

// SHA-256 over the sorted file list: relative path, NUL, bytes, NUL.
// The same digest is computed from the zip at install time and from
// the folder at load time, so any added, removed, or edited file
// changes it.
function hashFileMap(files) {
  const hash = crypto.createHash("sha256");
  for (const name of Object.keys(files).sort()) {
    hash.update(name, "utf8");
    hash.update("\0");
    hash.update(files[name]);
    hash.update("\0");
  }
  return hash.digest("hex");
}

function hashFolder(folder) {
  const files = {};
  const visit = (dir, prefix) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isSymbolicLink()) {
        throw new Error(`addon package contains a symbolic link (${relative})`);
      }
      if (entry.isDirectory()) visit(full, relative);
      else if (entry.isFile()) files[relative] = fs.readFileSync(full);
    }
  };
  visit(folder, "");
  return hashFileMap(files);
}

// --- The addon system ---------------------------------------------------

function createAddonSystem(options = {}) {
  const addonDir = options.addonDir || ADDON_DIR;
  const hostVersion = options.hostVersion || MOTIONCRAFT_VERSION;
  const apiVersion = options.apiVersion || ADDON_API_VERSION;
  const storageQuotaBytes = options.storageQuotaBytes
    || DEFAULT_STORAGE_QUOTA_BYTES;
  const stateFile = path.join(addonDir, ".addon-state.json");
  const storageDir = path.join(addonDir, ".storage");
  // id -> { manifest, handler, api, disposers, contributions: Map }
  const runtime = new Map();
  // `${addonId}:${contributionId}` -> contribution record
  const contributions = new Map();

  function log(message) {
    console.log(`[ADDON] ${clockTime()} ${message}`);
  }

  function addonFolder(id) {
    if (!ID_PATTERN.test(id || "")) throw new Error("Invalid addon id");
    return path.join(addonDir, id);
  }

  function clearRequireCache(folder) {
    for (const key of Object.keys(require.cache)) {
      if (key.startsWith(folder + path.sep)) delete require.cache[key];
    }
  }

  // Persisted approval/enable/hash state. A corrupt state file fails
  // closed: every addon falls back to pending approval.
  function readState() {
    if (!fs.existsSync(stateFile)) {
      return { existed: false, state: { version: 1, addons: {} } };
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(stateFile, "utf8"));
      if (!parsed || typeof parsed !== "object"
          || !parsed.addons || typeof parsed.addons !== "object") {
        throw new Error("state file has no addons object");
      }
      return { existed: true, state: parsed };
    } catch (error) {
      log(`state file unreadable (${error.message}); `
        + "all addons require approval again");
      return { existed: true, state: { version: 1, addons: {} } };
    }
  }

  function writeState(state) {
    fs.mkdirSync(addonDir, { recursive: true });
    const staging = `${stateFile}.tmp-${process.pid}`;
    fs.writeFileSync(staging, `${JSON.stringify(state, null, 2)}\n`);
    fs.renameSync(staging, stateFile);
  }

  function scanInstalled() {
    if (!fs.existsSync(addonDir)) return [];
    return fs.readdirSync(addonDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && ID_PATTERN.test(entry.name))
      .map((entry) => {
        const folder = path.join(addonDir, entry.name);
        const manifestPath = path.join(folder, "manifest.json");
        if (!fs.existsSync(manifestPath)) {
          return { id: entry.name, folder, manifest: null,
            error: "manifest.json is missing" };
        }
        try {
          const manifest = validateManifest(
            JSON.parse(fs.readFileSync(manifestPath, "utf8")));
          if (manifest.id !== entry.name) {
            return { id: entry.name, folder, manifest: null,
              error: `manifest id "${manifest.id}" does not match folder "${entry.name}"` };
          }
          return { id: entry.name, folder, manifest, error: null };
        } catch (error) {
          return { id: entry.name, folder, manifest: null,
            error: error.message };
        }
      });
  }

  // First run with no state file: addons already on disk predate the
  // approval system, so record their hash and keep them working.
  function migrateLegacy(scan, state, stateExisted) {
    if (stateExisted) return false;
    let changed = false;
    for (const entry of scan) {
      if (!entry.manifest || state.addons[entry.id]) continue;
      state.addons[entry.id] = {
        hash: hashFolder(entry.folder),
        approvedPermissions: [...entry.manifest.permissions],
        enabled: true,
        legacy: true,
        installedAt: null,
        updatedAt: new Date().toISOString(),
      };
      changed = true;
      log(`migrated pre-existing addon ${entry.id} `
        + `${entry.manifest.version}: hash recorded, permissions `
        + `[${entry.manifest.permissions.join(", ")}] approved, enabled`);
    }
    if (changed) writeState(state);
    return changed;
  }

  function statusOf(entry, stateEntry) {
    const manifest = entry.manifest;
    const approved = stateEntry?.approvedPermissions || [];
    const base = {
      enabled: false,
      requiresApproval: manifest.permissions
        .some((permission) => !approved.includes(permission)),
      approvedPermissions: [...approved],
      hash: stateEntry?.hash || null,
      legacy: Boolean(stateEntry?.legacy),
    };
    const mismatch = engineMismatch(manifest, hostVersion, apiVersion);
    if (mismatch) {
      return { ...base, status: "incompatible",
        statusReason: `Addon ${manifest.id} ${manifest.version} ${mismatch}` };
    }
    if (!stateEntry) {
      return { ...base, status: "pending-approval",
        statusReason: "Waiting for permission approval" };
    }
    let actualHash = null;
    try { actualHash = hashFolder(entry.folder); } catch (error) {
      return { ...base, status: "integrity-failed",
        statusReason: `Addon package cannot be verified: ${error.message}` };
    }
    if (actualHash !== stateEntry.hash) {
      return { ...base, status: "integrity-failed",
        statusReason: "Addon package changed since install "
          + "(SHA-256 mismatch); reinstall it to approve the new package" };
    }
    if (!approved.length && manifest.permissions.length) {
      return { ...base, status: "pending-approval",
        statusReason: "Waiting for permission approval" };
    }
    if (!stateEntry.enabled) {
      return { ...base, status: "disabled", statusReason: "" };
    }
    return { ...base, enabled: true, status: "enabled", statusReason: "" };
  }

  function describe(entry, state) {
    if (!entry.manifest) {
      log(`manifest rejected: ${entry.id}: ${entry.error}`);
      return {
        id: entry.id, name: entry.id, version: "", category: "",
        description: "", capabilities: [], contributions: [],
        permissions: [], approvedPermissions: [], dependencies: {},
        conflicts: {}, engines: {}, enabled: false,
        requiresApproval: false, hash: null, legacy: false,
        status: "invalid", statusReason: entry.error,
      };
    }
    return {
      ...publicManifest(entry.manifest),
      ...statusOf(entry, state.addons[entry.id]),
    };
  }

  function listAddons() {
    const startedAt = Date.now();
    const { existed, state } = readState();
    const scan = scanInstalled();
    migrateLegacy(scan, state, existed);
    const addons = scan.map((entry) => describe(entry, state));
    log(`listing ${addonDir}: `
      + (addons.length
        ? addons.map((addon) => `${addon.id}@${addon.version || "?"}`
          + `[${addon.status}]`).join(" ")
        : "none installed")
      + ` (${Date.now() - startedAt}ms)`);
    return addons;
  }

  function findEntry(id) {
    addonFolder(id); // validates the id shape
    const { existed, state } = readState();
    const scan = scanInstalled();
    migrateLegacy(scan, state, existed);
    const entry = scan.find((candidate) => candidate.id === id);
    if (!entry) throw new Error(`Addon ${id} is not installed`);
    if (!entry.manifest) {
      throw new Error(`Addon ${id} manifest rejected: ${entry.error}`);
    }
    return { entry, scan, state };
  }

  // --- Dependencies and conflicts --------------------------------------

  function checkInstallRelations(manifest, scan) {
    const installed = new Map(scan.filter((entry) => entry.manifest)
      .map((entry) => [entry.id, entry.manifest]));
    for (const [id, range] of Object.entries(manifest.dependencies)) {
      const dependency = installed.get(id);
      if (!dependency) {
        throw new Error(`Addon ${manifest.id} requires addon ${id} `
          + `(${range}), which is not installed`);
      }
      if (!satisfiesRange(dependency.version, range)) {
        throw new Error(`Addon ${manifest.id} requires addon ${id} `
          + `${range}, but ${dependency.version} is installed`);
      }
    }
    for (const [id, range] of Object.entries(manifest.conflicts)) {
      const conflicting = installed.get(id);
      if (conflicting && satisfiesRange(conflicting.version, range)) {
        throw new Error(`Addon ${manifest.id} conflicts with installed `
          + `addon ${id} ${conflicting.version} (conflict range ${range})`);
      }
    }
    for (const other of installed.values()) {
      if (other.id === manifest.id) continue;
      const conflictRange = other.conflicts[manifest.id];
      if (conflictRange && satisfiesRange(manifest.version, conflictRange)) {
        throw new Error(`Installed addon ${other.id} conflicts with `
          + `addon ${manifest.id} ${manifest.version} `
          + `(conflict range ${conflictRange})`);
      }
      const dependencyRange = other.dependencies[manifest.id];
      if (dependencyRange
          && !satisfiesRange(manifest.version, dependencyRange)) {
        throw new Error(`Installed addon ${other.id} requires addon `
          + `${manifest.id} ${dependencyRange}; version `
          + `${manifest.version} would break it`);
      }
    }
  }

  function checkEnableRelations(manifest, scan, state) {
    const byId = new Map(scan.map((entry) => [entry.id, entry]));
    const statusFor = (id) => {
      const entry = byId.get(id);
      if (!entry || !entry.manifest) return null;
      return statusOf(entry, state.addons[id]);
    };
    for (const [id, range] of Object.entries(manifest.dependencies)) {
      const entry = byId.get(id);
      if (!entry || !entry.manifest) {
        throw new Error(`Addon ${manifest.id} requires addon ${id} `
          + `(${range}), which is not installed`);
      }
      if (!satisfiesRange(entry.manifest.version, range)) {
        throw new Error(`Addon ${manifest.id} requires addon ${id} `
          + `${range}, but ${entry.manifest.version} is installed`);
      }
      const status = statusFor(id);
      if (status.status !== "enabled") {
        throw new Error(`Addon ${manifest.id} requires addon ${id} `
          + `to be enabled first (it is ${status.status})`);
      }
    }
    for (const [id, range] of Object.entries(manifest.conflicts)) {
      const entry = byId.get(id);
      if (entry?.manifest
          && satisfiesRange(entry.manifest.version, range)
          && statusFor(id).status === "enabled") {
        throw new Error(`Addon ${manifest.id} conflicts with enabled `
          + `addon ${id} ${entry.manifest.version}`);
      }
    }
    for (const entry of scan) {
      if (!entry.manifest || entry.id === manifest.id) continue;
      const conflictRange = entry.manifest.conflicts[manifest.id];
      if (conflictRange
          && satisfiesRange(manifest.version, conflictRange)
          && statusFor(entry.id).status === "enabled") {
        throw new Error(`Enabled addon ${entry.id} conflicts with `
          + `addon ${manifest.id} ${manifest.version}`);
      }
    }
  }

  function enabledDependents(id, scan, state) {
    return scan.filter((entry) => entry.manifest && entry.id !== id
      && id in entry.manifest.dependencies
      && statusOf(entry, state.addons[entry.id]).status === "enabled")
      .map((entry) => entry.id);
  }

  // --- Per-addon storage -------------------------------------------------
  // One JSON file per addon, bound by closure to that addon id: there
  // is no parameter that could address another addon's storage.

  function storageFile(id) {
    return path.join(storageDir, `${id}.json`);
  }

  function readStorage(id) {
    const file = storageFile(id);
    if (!fs.existsSync(file)) return {};
    try {
      const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("storage root is not an object");
      }
      return parsed;
    } catch (error) {
      const aside = `${file}.corrupt-${Date.now()}`;
      try { fs.renameSync(file, aside); } catch { /* keep going empty */ }
      log(`storage for ${id} unreadable (${error.message}); `
        + `moved aside to ${path.basename(aside)}, starting empty`);
      return {};
    }
  }

  function createStorage(id, approvedPermissions) {
    const requirePermission = () => {
      if (!approvedPermissions.includes("storage")) {
        throw new Error(`Addon ${id} does not have the approved `
          + "\"storage\" permission");
      }
    };
    const checkKey = (key) => {
      if (typeof key !== "string" || !STORAGE_KEY_PATTERN.test(key)) {
        throw new Error(`Invalid storage key ${JSON.stringify(key)}`);
      }
    };
    const writeAll = (data) => {
      const text = JSON.stringify(data);
      const bytes = Buffer.byteLength(text, "utf8");
      if (bytes > storageQuotaBytes) {
        throw new Error(`Addon ${id} storage quota exceeded: `
          + `${bytes} bytes over the ${storageQuotaBytes} byte limit`);
      }
      fs.mkdirSync(storageDir, { recursive: true });
      const staging = `${storageFile(id)}.tmp-${process.pid}`;
      fs.writeFileSync(staging, text);
      fs.renameSync(staging, storageFile(id));
      return bytes;
    };
    return {
      get(key) {
        requirePermission();
        checkKey(key);
        const value = readStorage(id)[key];
        return value === undefined ? null : structuredClone(value);
      },
      set(key, value) {
        requirePermission();
        checkKey(key);
        let serialized;
        try { serialized = JSON.stringify(value); } catch {
          throw new Error(`Storage value for "${key}" is not JSON-serializable`);
        }
        if (serialized === undefined) {
          throw new Error(`Storage value for "${key}" is not JSON-serializable`);
        }
        const data = readStorage(id);
        data[key] = JSON.parse(serialized);
        const bytes = writeAll(data);
        log(`storage ${id} set "${key}" (${bytes}/${storageQuotaBytes} bytes)`);
      },
      delete(key) {
        requirePermission();
        checkKey(key);
        const data = readStorage(id);
        if (!(key in data)) return false;
        delete data[key];
        writeAll(data);
        return true;
      },
      keys() {
        requirePermission();
        return Object.keys(readStorage(id)).sort();
      },
      clear() {
        requirePermission();
        writeAll({});
      },
      usage() {
        requirePermission();
        const file = storageFile(id);
        return {
          bytes: fs.existsSync(file) ? fs.statSync(file).size : 0,
          quotaBytes: storageQuotaBytes,
          keys: Object.keys(readStorage(id)).length,
        };
      },
    };
  }

  // --- Contributions -----------------------------------------------------

  function validateRuntimeContribution(addonId, contribution) {
    if (!contribution || typeof contribution !== "object"
        || Array.isArray(contribution)) {
      throw new Error(`Addon ${addonId} contribution must be an object`);
    }
    if (!CONTRIBUTION_KINDS.has(contribution.kind)) {
      throw new Error(`Addon ${addonId} contribution kind must be menu, `
        + `panel, tool, effect-provider, or render-pass, got `
        + JSON.stringify(contribution.kind));
    }
    if (!ID_PATTERN.test(contribution.id || "")) {
      throw new Error(`Addon ${addonId} contribution id is invalid`);
    }
    if (!SLOT_PATTERN.test(contribution.slot || "")) {
      throw new Error(`Addon ${addonId} contribution `
        + `"${contribution.id}" slot is invalid`);
    }
    const priority = contribution.priority ?? 0;
    if (!Number.isInteger(priority) || priority < -1000 || priority > 1000) {
      throw new Error(`Addon ${addonId} contribution `
        + `"${contribution.id}" priority must be an integer from -1000 to 1000`);
    }
    const label = contribution.label || "";
    if (typeof label !== "string" || label.length > 80
        || (["menu", "panel", "tool"].includes(contribution.kind)
          && !label.trim())) {
      throw new Error(`Addon ${addonId} contribution `
        + `"${contribution.id}" label is required for kind ${contribution.kind}`);
    }
    return {
      addonId,
      kind: contribution.kind,
      id: contribution.id,
      slot: contribution.slot,
      priority,
      label,
      capabilityId: contribution.capabilityId || null,
    };
  }

  function registerContribution(record, source, scope) {
    const key = `${record.addonId}:${record.id}`;
    if (contributions.has(key)) {
      throw new Error(`Addon ${record.addonId} contribution `
        + `"${record.id}" is already registered`);
    }
    const stored = { ...record, source };
    contributions.set(key, stored);
    scope.contributions.set(record.id, stored);
    let disposed = false;
    const dispose = () => {
      if (disposed) return;
      disposed = true;
      contributions.delete(key);
      scope.contributions.delete(record.id);
      log(`contribution removed: ${record.addonId} ${record.kind} `
        + `"${record.id}" slot ${record.slot}`);
    };
    scope.disposers.push(dispose);
    log(`contribution registered: ${record.addonId} ${record.kind} `
      + `"${record.id}" slot ${record.slot} priority ${record.priority} `
      + `(${source})`);
    return dispose;
  }

  async function listContributions(filter = {}) {
    const startedAt = Date.now();
    // Enabled addons register their contributions when loaded; after a
    // server restart nothing is loaded yet, so load them on demand.
    const { existed, state } = readState();
    const scan = scanInstalled();
    migrateLegacy(scan, state, existed);
    for (const entry of scan) {
      if (!entry.manifest || runtime.has(entry.id)) continue;
      if (statusOf(entry, state.addons[entry.id]).status !== "enabled") {
        continue;
      }
      try { await loadAddon(entry.id); } catch (error) {
        log(`loading ${entry.id} for contributions failed: ${error.message}`);
      }
    }
    const records = [...contributions.values()]
      .filter((record) => (!filter.kind || record.kind === filter.kind)
        && (!filter.slot || record.slot === filter.slot))
      .sort((a, b) => b.priority - a.priority
        || a.addonId.localeCompare(b.addonId)
        || a.id.localeCompare(b.id))
      .map((record) => ({ ...record }));
    log(`contributions listed: ${records.length} `
      + `(kind=${filter.kind || "any"} slot=${filter.slot || "any"}, `
      + `${Date.now() - startedAt}ms)`);
    return records;
  }

  // --- Lifecycle ---------------------------------------------------------

  function createApi(entry, stateEntry, scope) {
    const approved = stateEntry.approvedPermissions || [];
    return {
      addon: { id: entry.id, version: entry.manifest.version },
      host: { version: hostVersion, apiVersion },
      permissions: {
        list: () => [...approved],
        has: (permission) => approved.includes(permission),
      },
      storage: createStorage(entry.id, approved),
      contributions: {
        register(contribution) {
          if (!approved.includes("contributions")) {
            throw new Error(`Addon ${entry.id} does not have the approved `
              + "\"contributions\" permission");
          }
          return registerContribution(
            validateRuntimeContribution(entry.id, contribution),
            "runtime", scope);
        },
        list: () => [...scope.contributions.values()]
          .map((record) => ({ ...record })),
      },
      // Resource scope: anything registered here is cleaned up in
      // reverse registration order when the addon is disabled.
      onDispose(dispose) {
        if (typeof dispose !== "function") {
          throw new Error("onDispose expects a function");
        }
        scope.disposers.push(dispose);
        return dispose;
      },
      log(message) {
        log(`${entry.id}: ${message}`);
      },
    };
  }

  async function cleanupScope(id, scope) {
    const disposers = [...scope.disposers].reverse();
    scope.disposers.length = 0;
    for (const dispose of disposers) {
      try { await dispose(); } catch (error) {
        log(`cleanup for ${id} failed: ${error.message}`);
      }
    }
  }

  // Verify, require, activate, register contributions. Callers gate
  // this on approval + enabled state; the checks repeat here so no
  // path loads unapproved or tampered code.
  async function loadAddon(id) {
    if (runtime.has(id)) return runtime.get(id);
    const startedAt = Date.now();
    const { entry, scan, state } = findEntry(id);
    const stateEntry = state.addons[id];
    const status = statusOf(entry, stateEntry);
    if (status.status !== "enabled") {
      throw new Error(`Addon ${id} cannot load: ${status.status}`
        + (status.statusReason ? ` (${status.statusReason})` : ""));
    }
    checkEnableRelations(entry.manifest, scan, state);
    log(`loading ${id} ${entry.manifest.version} `
      + `(sha256 ${stateEntry.hash.slice(0, 12)}... verified)`);
    const scope = { disposers: [], contributions: new Map() };
    const api = createApi(entry, stateEntry, scope);
    try {
      for (const contribution of entry.manifest.contributions) {
        registerContribution(
          validateRuntimeContribution(id, contribution), "manifest", scope);
      }
      clearRequireCache(entry.folder);
      const handler = require(path.join(entry.folder, entry.manifest.entry));
      if (!handler || typeof handler !== "object") {
        throw new Error(`Addon ${id} handler must export an object`);
      }
      const loaded = { manifest: entry.manifest, handler, api, ...scope };
      runtime.set(id, loaded);
      if (typeof handler.activate === "function") {
        await handler.activate(api);
      }
      log(`loaded ${id} ${entry.manifest.version}: `
        + `${scope.contributions.size} contribution(s) `
        + `(${Date.now() - startedAt}ms)`);
      return loaded;
    } catch (error) {
      runtime.delete(id);
      await cleanupScope(id, scope);
      clearRequireCache(entry.folder);
      log(`load failed for ${id}: ${error.message} `
        + `(${Date.now() - startedAt}ms)`);
      throw error;
    }
  }

  async function disableRuntime(id, { force = false } = {}) {
    const loaded = runtime.get(id);
    if (!loaded) return false;
    const startedAt = Date.now();
    if (typeof loaded.handler.deactivate === "function") {
      try { await loaded.handler.deactivate(); } catch (error) {
        log(`deactivate for ${id} failed: ${error.message}`);
      }
    }
    await cleanupScope(id, loaded);
    runtime.delete(id);
    log(`disabled ${id}: registrations cleaned up in reverse order `
      + `(${Date.now() - startedAt}ms)`);
    return true;
  }

  async function approveAddon(id, permissions) {
    const { entry, state } = findEntry(id);
    const declared = entry.manifest.permissions;
    const approved = permissions === undefined ? [...declared] : permissions;
    if (!Array.isArray(approved)
        || approved.some((permission) => !declared.includes(permission))) {
      throw new Error(`Approved permissions for ${id} must be a subset `
        + `of the declared permissions [${declared.join(", ")}]`);
    }
    const stateEntry = state.addons[id] || {
      hash: hashFolder(entry.folder),
      approvedPermissions: [],
      enabled: false,
      installedAt: null,
    };
    stateEntry.approvedPermissions = [...new Set(approved)];
    stateEntry.updatedAt = new Date().toISOString();
    state.addons[id] = stateEntry;
    writeState(state);
    log(`permissions approved for ${id}: `
      + `[${stateEntry.approvedPermissions.join(", ")}] `
      + `of declared [${declared.join(", ")}]`);
    if (!stateEntry.approvedPermissions.length && declared.length) {
      return describe(entry, state);
    }
    return enableAddon(id);
  }

  async function enableAddon(id) {
    const startedAt = Date.now();
    const { entry, scan, state } = findEntry(id);
    const stateEntry = state.addons[id];
    if (!stateEntry
        || (!stateEntry.approvedPermissions?.length
          && entry.manifest.permissions.length)) {
      throw new Error(`Addon ${id} is waiting for permission approval; `
        + "approve its permissions before enabling it");
    }
    const mismatch = engineMismatch(entry.manifest, hostVersion, apiVersion);
    if (mismatch) {
      throw new Error(`Addon ${id} ${entry.manifest.version} ${mismatch}`);
    }
    if (hashFolder(entry.folder) !== stateEntry.hash) {
      stateEntry.enabled = false;
      writeState(state);
      throw new Error(`Addon ${id} package changed since install `
        + "(SHA-256 mismatch); reinstall it to approve the new package");
    }
    checkEnableRelations(entry.manifest, scan, state);
    const wasEnabled = stateEntry.enabled;
    stateEntry.enabled = true;
    stateEntry.updatedAt = new Date().toISOString();
    writeState(state);
    try {
      await loadAddon(id);
    } catch (error) {
      stateEntry.enabled = wasEnabled;
      writeState(state);
      throw error;
    }
    log(`enabled ${id} ${entry.manifest.version} `
      + `(${Date.now() - startedAt}ms)`);
    return describe(entry, state);
  }

  async function disableAddon(id) {
    const { entry, scan, state } = findEntry(id);
    const dependents = enabledDependents(id, scan, state);
    if (dependents.length) {
      throw new Error(`Addon ${id} cannot be disabled while `
        + `${dependents.join(", ")} depend(s) on it; disable those first`);
    }
    await disableRuntime(id);
    const stateEntry = state.addons[id];
    if (stateEntry) {
      stateEntry.enabled = false;
      stateEntry.updatedAt = new Date().toISOString();
      writeState(state);
    }
    log(`addon ${id} is disabled (approval kept for re-enable)`);
    return describe(entry, state);
  }

  async function unloadAddon(id) {
    const { entry, scan, state } = findEntry(id);
    const dependents = enabledDependents(id, scan, state);
    if (dependents.length) {
      throw new Error(`Addon ${id} cannot be unloaded while `
        + `${dependents.join(", ")} depend(s) on it; disable those first`);
    }
    await disableRuntime(id);
    clearRequireCache(entry.folder);
    const stateEntry = state.addons[id];
    if (stateEntry) {
      stateEntry.enabled = false;
      stateEntry.updatedAt = new Date().toISOString();
      writeState(state);
    }
    log(`unloaded ${id}: module dropped from the require cache`);
    return describe(entry, state);
  }

  async function installAddon(buf) {
    const startedAt = Date.now();
    const files = extractAddonZip(buf);
    if (!files["manifest.json"]) {
      throw new Error("Addon zip does not contain manifest.json at its root");
    }
    let rawManifest;
    try { rawManifest = JSON.parse(files["manifest.json"].toString("utf8")); }
    catch { throw new Error("Addon manifest.json is not valid JSON"); }
    let manifest;
    try { manifest = validateManifest(rawManifest); } catch (error) {
      log(`install rejected: ${error.message}`);
      throw error;
    }
    const mismatch = engineMismatch(manifest, hostVersion, apiVersion);
    if (mismatch) {
      const error = new Error(
        `Addon ${manifest.id} ${manifest.version} ${mismatch}`);
      log(`install rejected: ${error.message}`);
      throw error;
    }
    if (!files[manifest.entry]) {
      throw new Error(`Addon zip does not contain entry ${manifest.entry}`);
    }
    const hash = hashFileMap(files);
    log(`installing ${manifest.id} ${manifest.version}: `
      + `${Object.keys(files).length} file(s), sha256 ${hash.slice(0, 12)}..., `
      + `permissions [${manifest.permissions.join(", ")}]`);

    const { existed, state } = readState();
    const scan = scanInstalled();
    migrateLegacy(scan, state, existed);
    checkInstallRelations(manifest, scan);

    // Replacing a loaded addon: tear the old runtime down first so no
    // stale registrations survive into the new package.
    if (runtime.has(manifest.id)) await disableRuntime(manifest.id);
    const previous = state.addons[manifest.id];
    const sameArtifact = previous && previous.hash === hash;

    fs.mkdirSync(addonDir, { recursive: true });
    const destination = addonFolder(manifest.id);
    const staging = `${destination}.tmp-${process.pid}-${Date.now()}`;
    fs.mkdirSync(staging, { recursive: true });
    try {
      for (const [name, content] of Object.entries(files)) {
        const filePath = path.join(staging, name);
        fs.mkdirSync(path.dirname(filePath), { recursive: true });
        fs.writeFileSync(filePath, content);
      }
      clearRequireCache(destination);
      fs.rmSync(destination, { recursive: true, force: true });
      fs.renameSync(staging, destination);
    } catch (error) {
      fs.rmSync(staging, { recursive: true, force: true });
      throw error;
    }

    state.addons[manifest.id] = {
      hash,
      // Reinstalling the identical artifact keeps its approval; any
      // change needs the user to approve the new package again.
      approvedPermissions: sameArtifact
        ? [...previous.approvedPermissions] : [],
      enabled: sameArtifact ? Boolean(previous.enabled) : false,
      legacy: sameArtifact ? Boolean(previous.legacy) : false,
      installedAt: previous?.installedAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    writeState(state);
    const entry = { id: manifest.id, folder: destination, manifest };
    const described = describe(entry, state);
    log(`installed ${manifest.id} ${manifest.version}: status `
      + `${described.status} (${Date.now() - startedAt}ms)`);
    return described;
  }

  async function uninstallAddon(id) {
    // Removal must also work for an addon whose manifest is invalid,
    // so this scans directly instead of going through findEntry.
    addonFolder(id);
    const { existed, state } = readState();
    const scan = scanInstalled();
    migrateLegacy(scan, state, existed);
    const entry = scan.find((candidate) => candidate.id === id);
    if (!entry) throw new Error(`Addon ${id} is not installed`);
    const dependents = scan
      .filter((candidate) => candidate.manifest && candidate.id !== id
        && id in candidate.manifest.dependencies)
      .map((candidate) => candidate.id);
    if (dependents.length) {
      throw new Error(`Addon ${id} cannot be removed while `
        + `${dependents.join(", ")} depend(s) on it; remove those first`);
    }
    await disableRuntime(id, { force: true });
    clearRequireCache(entry.folder);
    fs.rmSync(entry.folder, { recursive: true, force: true });
    delete state.addons[id];
    writeState(state);
    fs.rmSync(storageFile(id), { force: true });
    log(`uninstalled ${id}: package, state, and storage removed`);
    return { id, removed: true };
  }

  // --- Handler invocation ------------------------------------------------

  async function ensureHandler(id, method, permission) {
    const { entry, state } = findEntry(id);
    const approved = state.addons[id]?.approvedPermissions || [];
    if (permission && !approved.includes(permission)) {
      throw new Error(`Addon ${id} does not have the approved `
        + `"${permission}" permission`);
    }
    const loaded = await loadAddon(id);
    if (typeof loaded.handler[method] !== "function") {
      throw new Error(`Addon handler does not provide ${method}`);
    }
    return loaded;
  }

  // An import addon hands the editor a MotionCraft native project
  // document: { project, projectName, media, projects }. Raw external
  // XML is not accepted here; translating it is the addon's job.
  function normalizeAddonResult(result) {
    if (!result || typeof result !== "object") {
      throw new Error("Addon did not return a project");
    }
    const document = result.project || result.document || result.scene || null;
    const isNative = document && typeof document === "object"
      && document.format === "motioncraft-project"
      && (Number(document.version) === 1 || Number(document.version) === 2)
      && Array.isArray(document.layers);
    if (!isNative) {
      throw new Error("Addon did not return a MotionCraft native project document");
    }
    return {
      project: document,
      projectName: result.projectName || result.xmlName || "imported-project.json",
      media: Array.isArray(result.media) ? result.media : [],
      projects: Array.isArray(result.projects) ? result.projects : [],
      packageId: result.packageId || null,
      sourceName: result.sourceName || result.xmlName || null,
      meta: result.meta || null,
    };
  }

  async function importViaAddon(id, url, project) {
    if (!url) throw new Error("Import link is empty");
    const loaded = await ensureHandler(id, "importLink", "import-link");
    const result = await loaded.handler.importLink(
      { url, project: project || null, api: loaded.api });
    return normalizeAddonResult(result);
  }

  async function importFileViaAddon(id, text, filename, fallback) {
    if (!text) throw new Error("Import file is empty");
    const startedAt = Date.now();
    console.log(`[IMPORT] addon ${id} translating ${filename} (${text.length} chars)`);
    const loaded = await ensureHandler(id, "importFile", "import-file");
    const result = await loaded.handler.importFile({
      text, filename: filename || "preset.xml",
      fallback: fallback || null, api: loaded.api,
    });
    const normalized = normalizeAddonResult(result);
    console.log(
      `[IMPORT] addon ${id} translated ${filename}: `
      + `${normalized.project.layers.length} layers (${Date.now() - startedAt}ms)`,
    );
    return normalized;
  }

  function normalizeAddonExportResult(result, fallbackName) {
    if (!result || typeof result !== "object"
        || typeof result.xml !== "string" || !result.xml.trim()) {
      throw new Error("Addon did not return an exported file");
    }
    const baseName = String(result.fileName || fallbackName || "preset")
      .replace(/\.[^.]+$/, "");
    return {
      xml: result.xml,
      fileName: `${baseName}.xml`,
      stats: result.stats && typeof result.stats === "object" ? result.stats : {},
      warnings: Array.isArray(result.warnings) ? result.warnings : [],
    };
  }

  async function exportFileViaAddon(id, project, filename) {
    if (!project || typeof project !== "object") {
      throw new Error("Export project is empty");
    }
    const startedAt = Date.now();
    const step = (message) => {
      console.log(
        `[EXPORT] ${clockTime()} addon ${id} ${message} `
        + `(+${Date.now() - startedAt}ms)`,
      );
    };
    step(
      `writing "${project.title || filename || "preset"}" `
      + `(${(project.layers || []).length} layers)`,
    );
    const loaded = await ensureHandler(id, "exportFile", "export-file");
    const result = await loaded.handler.exportFile(
      { project, filename: filename || "preset.xml", api: loaded.api });
    const normalized = normalizeAddonExportResult(result, filename);
    step(
      `wrote ${normalized.fileName}: ${normalized.xml.length} chars, `
      + `${normalized.warnings.length} warning(s)`,
    );
    return normalized;
  }

  function findImportFileAddonId() {
    const addon = listAddons().find((entry) => entry.status === "enabled"
      && (entry.capabilities || [])
        .some((capability) => capability.type === "import-file"));
    return addon ? addon.id : null;
  }

  async function translateViaInstalledAddon(text, filename) {
    const id = findImportFileAddonId();
    if (!id) return null;
    return importFileViaAddon(id, text, filename, null);
  }

  async function mediaViaAddon(id, pid, name) {
    const loaded = await ensureHandler(id, "media", "media");
    return loaded.handler.media({ pid, name, api: loaded.api });
  }

  return {
    addonDir, hostVersion, apiVersion, storageQuotaBytes,
    installAddon, listAddons, uninstallAddon,
    approveAddon, enableAddon, disableAddon, unloadAddon, loadAddon,
    listContributions,
    importViaAddon, importFileViaAddon, exportFileViaAddon, mediaViaAddon,
    findImportFileAddonId, translateViaInstalledAddon,
  };
}

const defaultSystem = createAddonSystem();

module.exports = {
  MAX_ZIP_BYTES, DEFAULT_STORAGE_QUOTA_BYTES, isLocalRequest,
  createAddonSystem, extractAddonZip, hashFileMap, hashFolder,
  installAddon: defaultSystem.installAddon,
  listAddons: defaultSystem.listAddons,
  uninstallAddon: defaultSystem.uninstallAddon,
  approveAddon: defaultSystem.approveAddon,
  enableAddon: defaultSystem.enableAddon,
  disableAddon: defaultSystem.disableAddon,
  unloadAddon: defaultSystem.unloadAddon,
  loadAddon: defaultSystem.loadAddon,
  listContributions: defaultSystem.listContributions,
  importViaAddon: defaultSystem.importViaAddon,
  importFileViaAddon: defaultSystem.importFileViaAddon,
  exportFileViaAddon: defaultSystem.exportFileViaAddon,
  mediaViaAddon: defaultSystem.mediaViaAddon,
  findImportFileAddonId: defaultSystem.findImportFileAddonId,
  translateViaInstalledAddon: defaultSystem.translateViaInstalledAddon,
};
