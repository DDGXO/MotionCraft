"use strict";

// MotionCraft addon system: user-made addons are installed from zip,
// their manifest is validated, and their capabilities are registered
// with the UI. The main server stays generic and knows nothing about
// addon internals; the addon handler does the work and the UI only
// draws buttons from the manifest.

const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const { ADDON_DIR, MB } = require("./config.cjs");

const MAX_ZIP_BYTES = 10 * MB;
const MAX_ENTRIES = 200;
const MAX_TOTAL_BYTES = 50 * MB;
const MAX_FILE_BYTES = 20 * MB;
const ALLOWED_EXTENSIONS = new Set([".cjs", ".js", ".mjs", ".json", ".md", ".txt"]);
const ID_PATTERN = /^[a-z0-9][a-z0-9-]{2,63}$/;

function isLocalRequest(req) {
  const address = req.socket?.remoteAddress || "";
  return address === "127.0.0.1" || address === "::1" || address === "::ffff:127.0.0.1";
}

function isValidText(value, maxLength) {
  return typeof value === "string" && value.trim().length > 0 && value.length <= maxLength;
}

function validateManifest(manifest) {
  if (!manifest || typeof manifest !== "object") throw new Error("Invalid addon manifest");
  if (!ID_PATTERN.test(manifest.id || "")) throw new Error("Addon manifest: invalid id");
  if (!isValidText(manifest.name, 80)) throw new Error("Addon manifest: name is required");
  if (!isValidText(manifest.version, 32)) throw new Error("Addon manifest: version is required");
  if (!ID_PATTERN.test(manifest.category || "")) throw new Error("Addon manifest: invalid category");
  if (manifest.description !== undefined && !isValidText(manifest.description, 300)) {
    throw new Error("Addon manifest: invalid description");
  }
  const entry = String(manifest.entry || "");
  if (!entry.endsWith(".cjs") || entry.includes("..") || path.isAbsolute(entry)) {
    throw new Error("Addon manifest: entry must be a .cjs file inside the addon");
  }
  if (!Array.isArray(manifest.capabilities) || !manifest.capabilities.length
      || manifest.capabilities.length > 8) {
    throw new Error("Addon manifest: capabilities must contain 1 to 8 entries");
  }
  for (const capability of manifest.capabilities) {
    if (capability?.type !== "import-link" && capability?.type !== "import-file"
        && capability?.type !== "export-file") {
      throw new Error("Addon manifest: only import-link, import-file, and export-file capabilities are supported");
    }
    if (!ID_PATTERN.test(capability.id || "")) throw new Error("Addon manifest: invalid capability id");
    if (!isValidText(capability.label, 80)) throw new Error("Addon manifest: capability label is required");
    if (capability.type === "import-link"
        && !isValidText(capability.placeholder, 120)) {
      throw new Error("Addon manifest: capability placeholder is required");
    }
    if (!isValidText(capability.buttonLabel, 32)) throw new Error("Addon manifest: capability buttonLabel is required");
    if (capability.accept !== undefined && !isValidText(capability.accept, 120)) {
      throw new Error("Addon manifest: capability accept is invalid");
    }
  }
  return manifest;
}

function publicManifest(manifest) {
  return {
    id: manifest.id,
    name: manifest.name,
    version: manifest.version,
    category: manifest.category,
    description: manifest.description || "",
    capabilities: manifest.capabilities.map((k) => ({
      type: k.type, id: k.id, label: k.label,
      placeholder: k.placeholder || "", buttonLabel: k.buttonLabel,
      accept: k.accept || "",
    })),
  };
}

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

function addonFolder(id) {
  if (!ID_PATTERN.test(id || "")) throw new Error("Invalid addon id");
  return path.join(ADDON_DIR, id);
}

function clearRequireCache(folder) {
  for (const key of Object.keys(require.cache)) {
    if (key.startsWith(folder + path.sep)) delete require.cache[key];
  }
}

function installAddon(buf) {
  const files = extractAddonZip(buf);
  if (!files["manifest.json"]) throw new Error("Addon zip does not contain manifest.json at its root");
  let manifest;
  try { manifest = JSON.parse(files["manifest.json"].toString("utf8")); }
  catch { throw new Error("Addon manifest.json is not valid JSON"); }
  validateManifest(manifest);
  if (!files[manifest.entry]) throw new Error(`Addon zip does not contain entry ${manifest.entry}`);

  fs.mkdirSync(ADDON_DIR, { recursive: true });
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
  } catch (e) {
    fs.rmSync(staging, { recursive: true, force: true });
    throw e;
  }
  return publicManifest(manifest);
}

function readInstalledManifest(id) {
  const filePath = path.join(addonFolder(id), "manifest.json");
  if (!fs.existsSync(filePath)) {
    console.log(`[ADDON] manifest not found: ${filePath}`);
    return null;
  }
  try { return validateManifest(JSON.parse(fs.readFileSync(filePath, "utf8"))); }
  catch (error) {
    console.log(`[ADDON] manifest rejected: ${filePath}: ${error.message}`);
    return null;
  }
}

function listAddons() {
  if (!fs.existsSync(ADDON_DIR)) {
    console.log(`[ADDON] addon folder not found: ${ADDON_DIR}`);
    return [];
  }
  const addons = fs.readdirSync(ADDON_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && ID_PATTERN.test(entry.name))
    .map((entry) => readInstalledManifest(entry.name))
    .filter(Boolean)
    .map(publicManifest);
  console.log(
    `[ADDON] listing ${ADDON_DIR}: `
    + (addons.length
      ? addons.map((addon) => `${addon.id}[${addon.capabilities
        .map((capability) => capability.type).join(",")}]`).join(" ")
      : "none installed"),
  );
  return addons;
}

function uninstallAddon(id) {
  const folder = addonFolder(id);
  if (!fs.existsSync(folder)) throw new Error("Addon is not installed");
  clearRequireCache(folder);
  fs.rmSync(folder, { recursive: true, force: true });
  return { id, removed: true };
}

const addonMtimeById = new Map();

function addonSourceMtime(folder) {
  let newest = 0;
  const visit = (dir) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) visit(full);
      else if (/\.(cjs|js|json)$/.test(entry.name)) {
        try { newest = Math.max(newest, fs.statSync(full).mtimeMs); } catch {}
      }
    }
  };
  visit(folder);
  return newest;
}

function getAddonHandler(id, method) {
  const manifest = readInstalledManifest(id);
  if (!manifest) throw new Error("Addon is not installed");
  // Installed addon files can be updated in place (sync/reinstall
  // without the install endpoint); a plain require() would keep
  // serving the stale translator until server restart. Drop the
  // require cache whenever any addon source file changed on disk.
  const folder = addonFolder(id);
  const mtime = addonSourceMtime(folder);
  if (addonMtimeById.get(id) !== mtime) {
    clearRequireCache(folder);
    addonMtimeById.set(id, mtime);
  }
  const handler = require(path.join(folder, manifest.entry));
  if (!handler || typeof handler[method] !== "function") {
    throw new Error(`Addon handler does not provide ${method}`);
  }
  return handler;
}

// An import addon hands the editor a MotionCraft native project
// document: { project, projectName, media, projects }. The document may
// also arrive under the `document` or `scene` key when it is a native
// document. Raw external XML is not accepted here; translating it is
// the addon's job, so the core never sees an external schema.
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
  const result = await getAddonHandler(id, "importLink")
    .importLink({ url, project: project || null });
  return normalizeAddonResult(result);
}

async function importFileViaAddon(id, text, filename, fallback) {
  if (!text) throw new Error("Import file is empty");
  const startedAt = Date.now();
  console.log(`[IMPORT] addon ${id} translating ${filename} (${text.length} chars)`);
  const result = await getAddonHandler(id, "importFile")
    .importFile({ text, filename: filename || "preset.xml", fallback: fallback || null });
  const normalized = normalizeAddonResult(result);
  console.log(
    `[IMPORT] addon ${id} translated ${filename}: `
    + `${normalized.project.layers.length} layers (${Date.now() - startedAt}ms)`,
  );
  return normalized;
}

function clockTime(date = new Date()) {
  const pad = (value, width = 2) => String(value).padStart(width, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:`
    + `${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`;
}

// An export addon receives a MotionCraft native project document and
// hands back a file for the editor to download: { xml, fileName,
// stats, warnings }. The core never builds the external schema
// itself; writing it is the addon's job, as with import.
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
  const result = await getAddonHandler(id, "exportFile")
    .exportFile({ project, filename: filename || "preset.xml" });
  const normalized = normalizeAddonExportResult(result, filename);
  step(
    `wrote ${normalized.fileName}: ${normalized.xml.length} chars, `
    + `${normalized.warnings.length} warning(s)`,
  );
  return normalized;
}

function findImportFileAddonId() {
  const addon = listAddons().find((entry) => (entry.capabilities || [])
    .some((capability) => capability.type === "import-file"));
  return addon ? addon.id : null;
}

// Translate a stored external document through whichever import-file
// addon is installed. Returns null when none is installed.
async function translateViaInstalledAddon(text, filename) {
  const id = findImportFileAddonId();
  if (!id) return null;
  return importFileViaAddon(id, text, filename, null);
}

async function mediaViaAddon(id, pid, name) {
  const handler = getAddonHandler(id, "media");
  if (typeof handler.media !== "function") throw new Error("Addon does not provide media");
  return handler.media({ pid, name: name });
}

module.exports = {
  MAX_ZIP_BYTES, isLocalRequest, installAddon, listAddons, uninstallAddon,
  importViaAddon, importFileViaAddon, exportFileViaAddon, mediaViaAddon,
  findImportFileAddonId, translateViaInstalledAddon,
};
