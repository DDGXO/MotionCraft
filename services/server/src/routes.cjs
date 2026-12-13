"use strict";

// Routes other than the project API: project page, shape/effect
// definitions from the index, preset list, projects from links, the addon system (list,
// install from zip, uninstall, import, export, and media via addons),
// and static files. Legacy URLs are mapped to the new package layout
// so the editor does not change.

const fs = require("node:fs");
const path = require("node:path");
const {
  ROOT_DIR, WEB_DIR, EFFECTS_DATA_DIR, ASSETS_DIR, CONTENT_TYPES,
} = require("./config.cjs");
const { sendJson, sendFile, readBody, readJson } = require("./helpers.cjs");
const { projectFromLink } = require("./link.cjs");
const {
  MAX_ZIP_BYTES, isLocalRequest, installAddon, listAddons, uninstallAddon,
  approveAddon, enableAddon, disableAddon, unloadAddon, listContributions,
  importViaAddon, importFileViaAddon, exportFileViaAddon, mediaViaAddon,
} = require("./addon.cjs");

let effectIndex = null;
function loadEffectIndex() {
  if (!effectIndex) {
    try { effectIndex = JSON.parse(fs.readFileSync(path.join(EFFECTS_DATA_DIR, "effect-index.json"), "utf8")); }
    catch { effectIndex = {}; }
  }
  return effectIndex;
}

function xmlFromIndex(res, folder, file, header, errorCode) {
  if (file) {
    const filePath = path.join(EFFECTS_DATA_DIR, folder, file);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      return sendFile(res, filePath, "application/xml", "no-store", { [header]: file });
    }
  }
  return sendJson(res, 404, { error: errorCode });
}

const CATALOG_FILES = new Set([
  "effect-categories.json", "effect-index.json", "effects-catalog.json",
  "fonts-catalog.json", "project-presets.json", "shape-catalog.json",
  "shape-index.json",
]);

// Map of URL paths to physical package folders.
function staticFilePath(pathname) {
  const routes = [
    ["/partials/", path.join(WEB_DIR, "partials")],
    ["/src/ui/", path.join(ROOT_DIR, "packages", "ui", "src", "ui")],
    ["/src/catalog/", path.join(ROOT_DIR, "packages", "effects", "src", "catalog")],
    ["/src/effects/", path.join(ROOT_DIR, "packages", "effects", "src")],
    ["/src/io/", path.join(ROOT_DIR, "packages", "engine", "src", "io")],
    ["/src/core/easing/", path.join(ROOT_DIR, "packages", "format", "src", "core", "easing")],
    ["/src/core/geometry/", path.join(ROOT_DIR, "packages", "format", "src", "core", "geometry")],
    ["/src/core/scene/", path.join(ROOT_DIR, "packages", "format", "src", "core", "scene")],
    ["/src/core/native/", path.join(ROOT_DIR, "packages", "format", "src", "core", "native")],
    ["/src/core/", path.join(ROOT_DIR, "packages", "engine", "src", "core")],
    ["/src/", path.join(WEB_DIR, "src")],
    ["/effects/", path.join(EFFECTS_DATA_DIR, "effects")],
    ["/shapes/", path.join(EFFECTS_DATA_DIR, "shapes")],
    ["/icons/", path.join(ASSETS_DIR, "icons")],
    ["/preset/", path.join(ASSETS_DIR, "preset")],
  ];
  for (const [prefix, folder] of routes) {
    if (pathname.startsWith(prefix)) {
      const rest = pathname.slice(prefix.length);
      const filePath = path.resolve(folder, rest);
      if (filePath !== folder && !filePath.startsWith(folder + path.sep)) return null;
      return filePath;
    }
  }
  if (pathname === "/index.html" || pathname === "/preview.html") {
    return path.join(WEB_DIR, pathname.slice(1));
  }
  const name = pathname.slice(1);
  if (CATALOG_FILES.has(name)) return path.join(EFFECTS_DATA_DIR, name);
  return null;
}

async function handleRoute(req, res, pathname, query) {
  const requestStartedAt = Date.now();
  res.on("finish", () => {
    console.log(
      `[HTTP] ${req.method} ${pathname} -> ${res.statusCode} `
      + `(${Date.now() - requestStartedAt}ms)`,
    );
  });
  if (pathname === "/project" || pathname.startsWith("/project/")) {
    const rest = pathname.replace(/^\/project(\/[A-Za-z0-9_-]{8,64})?/, "");
    if (/\.[a-z0-9]+$/i.test(rest)) pathname = rest.startsWith("/") ? rest : "/" + rest;
    else return sendFile(res, path.join(WEB_DIR, "index.html"), "text/html");
  }

  if (pathname === "/api/shape-xml") {
    const id = query.get("id");
    let file = null;
    if (id) {
      try {
        const index = JSON.parse(fs.readFileSync(path.join(EFFECTS_DATA_DIR, "shape-index.json"), "utf8"));
        file = index[id] || null;
      } catch { /* a broken index is treated as not found */ }
    }
    return xmlFromIndex(res, "shapes", file, "X-Shape-File", "shape_xml_not_found");
  }

  if (pathname === "/api/presets") {
    const folder = path.join(ASSETS_DIR, "preset");
    const presets = fs.existsSync(folder)
      ? fs.readdirSync(folder).filter((f) => /\.json$/i.test(f)) : [];
    return sendJson(res, 200, { presets });
  }

  if (pathname === "/preset" || pathname === "/preset/") {
    const folder = path.join(ASSETS_DIR, "preset");
    const entries = fs.existsSync(folder) ? fs.readdirSync(folder) : [];
    const escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
    const links = entries.map((f) => `<li><a href="${encodeURIComponent(f)}">${escapeHtml(f)}</a></li>`).join("");
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
    res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Preset MotionCraft</title></head><body><h1>Preset MotionCraft</h1><ul>${links}</ul></body></html>`);
    return true;
  }

  if (pathname === "/api/effect-xml") {
    const id = query.get("id");
    let file = null;
    if (id) {
      const index = loadEffectIndex();
      file = index[id] || null;
    }
    return xmlFromIndex(res, "effects", file, "X-Effect-File", "effect_xml_not_found");
  }

  if (pathname === "/api/project-link" || pathname === "/api/project-xml"
      || pathname === "/api/drive-project" || pathname === "/api/drive-xml") {
    const isDrive = pathname.startsWith("/api/drive-");
    try {
      const result = await projectFromLink(query.get("url"));
      if (!isDrive) return sendJson(res, 200, result);
      return sendJson(res, 200, {
        name: result.projectName, projectName: result.projectName,
        project: result.project, media: result.media || [],
      });
    } catch (e) {
      const message = isDrive
        ? "Failed to fetch project from Google Drive" : "Failed to load project";
      return sendJson(res, 400, { error: e.message || message });
    }
  }

  if (pathname === "/api/addons" && req.method === "GET") {
    return sendJson(res, 200, { addons: listAddons() });
  }

  if (pathname === "/api/addons/install" && req.method === "POST") {
    if (!isLocalRequest(req)) return sendJson(res, 403, { error: "Addons can only be installed from this device" });
    try {
      const addon = await installAddon(await readBody(req, MAX_ZIP_BYTES));
      return sendJson(res, 200, { addon, addons: listAddons() });
    } catch (e) {
      return sendJson(res, 400, { error: e.message || "Failed to install addon" });
    }
  }

  if (pathname === "/api/addons/uninstall" && req.method === "POST") {
    if (!isLocalRequest(req)) return sendJson(res, 403, { error: "Addons can only be uninstalled from this device" });
    try {
      const body = await readJson(req, 64 * 1024);
      await uninstallAddon(body.id);
      return sendJson(res, 200, { addons: listAddons() });
    } catch (e) {
      return sendJson(res, 400, { error: e.message || "Failed to uninstall addon" });
    }
  }

  // Permission approval and lifecycle transitions change what code may
  // run, so they are local-only like install and uninstall.
  const lifecycleRoutes = {
    "/api/addons/approve": (body) => approveAddon(body.id, body.permissions),
    "/api/addons/enable": (body) => enableAddon(body.id),
    "/api/addons/disable": (body) => disableAddon(body.id),
    "/api/addons/unload": (body) => unloadAddon(body.id),
  };
  if (lifecycleRoutes[pathname] && req.method === "POST") {
    if (!isLocalRequest(req)) return sendJson(res, 403, { error: "Addons can only be managed from this device" });
    try {
      const body = await readJson(req, 64 * 1024);
      const addon = await lifecycleRoutes[pathname](body);
      return sendJson(res, 200, { addon, addons: listAddons() });
    } catch (e) {
      return sendJson(res, 400, { error: e.message || "Addon action failed" });
    }
  }

  if (pathname === "/api/addons/contributions" && req.method === "GET") {
    try {
      const contributions = await listContributions({
        kind: query.get("kind") || undefined,
        slot: query.get("slot") || undefined,
      });
      return sendJson(res, 200, { contributions });
    } catch (e) {
      return sendJson(res, 400, { error: e.message || "Failed to list contributions" });
    }
  }

  if (pathname === "/api/addon-import") {
    try {
      const result = await importViaAddon(
        query.get("addon"), query.get("url"), query.get("project"));
      return sendJson(res, 200, result);
    } catch (e) {
      return sendJson(res, 400, { error: e.message || "Addon import failed" });
    }
  }

  if (pathname === "/api/addon-import-file" && req.method === "POST") {
    const importStartedAt = Date.now();
    console.log(
      `[IMPORT] request: addon=${query.get("addon")} name=${query.get("name")}`,
    );
    try {
      const raw = await readBody(req, MAX_ZIP_BYTES);
      console.log(`[IMPORT] body read: ${raw.length} bytes`);
      let text = raw.toString("utf8");
      let fallback = null;
      if ((req.headers["content-type"] || "").includes("application/json")) {
        const body = JSON.parse(text || "{}");
        text = body.text || "";
        fallback = body.fallback || null;
      }
      const result = await importFileViaAddon(
        query.get("addon"), text, query.get("name"), fallback);
      console.log(
        `[IMPORT] done: ${query.get("name")} -> `
        + `${result.project.layers.length} layers (${Date.now() - importStartedAt}ms)`,
      );
      return sendJson(res, 200, result);
    } catch (e) {
      console.log(
        `[IMPORT] failed: ${query.get("name")}: ${e.message} `
        + `(${Date.now() - importStartedAt}ms)`,
      );
      return sendJson(res, 400, { error: e.message || "Addon file import failed" });
    }
  }

  if (pathname === "/api/addon-export-file" && req.method === "POST") {
    const exportStartedAt = Date.now();
    const clockTime = () => {
      const now = new Date();
      const pad = (value, width = 2) => String(value).padStart(width, "0");
      return `${pad(now.getHours())}:${pad(now.getMinutes())}:`
        + `${pad(now.getSeconds())}.${pad(now.getMilliseconds(), 3)}`;
    };
    const step = (message) => {
      console.log(
        `[EXPORT] ${clockTime()} ${message} `
        + `(+${Date.now() - exportStartedAt}ms)`,
      );
    };
    step(`request: addon=${query.get("addon")} name=${query.get("name")}`);
    try {
      const raw = await readBody(req, MAX_ZIP_BYTES);
      step(`body read: ${raw.length} bytes`);
      const body = JSON.parse(raw.toString("utf8") || "{}");
      const project = body.project || body;
      step(
        `project parsed: "${project.title || ""}" `
        + `${(project.layers || []).length} layers`,
      );
      const result = await exportFileViaAddon(
        query.get("addon"), project, query.get("name"));
      step(
        `done: ${result.fileName} (${result.xml.length} chars, `
        + `${result.warnings.length} warning(s))`,
      );
      return sendJson(res, 200, result);
    } catch (e) {
      step(`failed: ${query.get("name")}: ${e.message}`);
      return sendJson(res, 400, { error: e.message || "Addon file export failed" });
    }
  }

  if (pathname === "/api/addon-media") {
    try {
      const { content, contentType } = await mediaViaAddon(
        query.get("addon"), query.get("pid"), query.get("name"));
      res.writeHead(200, {
        "Content-Type": contentType || "application/octet-stream",
        "Cache-Control": "public, max-age=86400",
      });
      res.end(content);
      return true;
    } catch (e) {
      return sendJson(res, 404, { error: e.message || "Addon media not found" });
    }
  }

  const filePath = staticFilePath(pathname);
  if (filePath && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    const extension = path.extname(filePath).toLowerCase();
    const contentType = CONTENT_TYPES.get(extension) || "application/octet-stream";
    return sendFile(res, filePath, contentType, "no-store", {}, req);
  }
  return sendJson(res, 404, { error: "not_found", path: pathname });
}

module.exports = { loadEffectIndex, xmlFromIndex, handleRoute, staticFilePath };
