"use strict";

// Project API: list, save, open document, password lock, delete, and
// project media uploads.

const fs = require("node:fs");
const path = require("node:path");
const { PROJECTS, MB, CONTENT_TYPES } = require("./config.cjs");
const {
  isValidId, safeName, hashText, createId, readBody, readJson, sendJson, sendFile,
} = require("./helpers.cjs");
const {
  projectFolder, projectFile, legacySceneFile, readMeta, saveMeta, touchMeta,
} = require("./storage.cjs");
const { translateViaInstalledAddon } = require("./addon.cjs");

function passwordMatches(meta, password) {
  return hashText((meta.passwordSalt || "") + String(password || "")) === meta.passwordHash;
}

function isNativeProjectDocument(value) {
  return Boolean(
    value && typeof value === "object"
    && value.format === "motioncraft-project"
    && (Number(value.version) === 1 || Number(value.version) === 2)
    && value.canvas && typeof value.canvas === "object"
    && value.timeline && typeof value.timeline === "object"
    && Array.isArray(value.layers),
  );
}

// Stored project size for the home list: the project document plus its
// uploaded media. Metadata (including the cached thumbnail) is excluded,
// so the number tracks the project itself rather than its preview.
function projectSizeBytes(id) {
  let total = 0;
  const addFile = (filePath) => {
    try { total += fs.statSync(filePath).size; } catch { /* missing file */ }
  };
  addFile(projectFile(id));
  if (!total) addFile(legacySceneFile(id));
  const uploadsFolder = path.join(projectFolder(id), "uploads");
  const walk = (folder, depth) => {
    if (depth > 4) return;
    let entries = [];
    try { entries = fs.readdirSync(folder, { withFileTypes: true }); }
    catch { return; }
    for (const entry of entries) {
      const entryPath = path.join(folder, entry.name);
      if (entry.isDirectory()) walk(entryPath, depth + 1);
      else if (entry.isFile()) addFile(entryPath);
    }
  };
  walk(uploadsFolder, 0);
  return total;
}

function summarizeProject(id, meta) {
  let { width, height, fps } = meta;
  if (!width || !height) {
    try {
      const document = JSON.parse(fs.readFileSync(projectFile(id), "utf8"));
      width = Number(document.canvas?.width) || width;
      height = Number(document.canvas?.height) || height;
      fps = Number(document.timeline?.framesPerSecond) || fps;
    } catch {
      try {
        const xml = fs.readFileSync(legacySceneFile(id), "utf8");
        width = Number(xml.match(/width="(\d+)"/)?.[1]) || width;
        height = Number(xml.match(/height="(\d+)"/)?.[1]) || height;
        fps = Number(xml.match(/fps="(\d+)"/)?.[1]) || fps;
      } catch { /* default size below is used */ }
    }
  }
  return {
    id, name: meta.name || "Untitled Project",
    lastSeen: meta.lastSeen || 0, updatedAt: meta.updatedAt || 0,
    hasPassword: Boolean(meta.passwordHash),
    width: width || 720, height: height || 1280, fps: fps || 30,
    sizeBytes: projectSizeBytes(id),
    thumb: meta.thumb || null,
  };
}

async function saveProject(req, res, uid, requestedId) {
  try {
    const body = await readJson(req, 60 * MB);
    const id = requestedId || (isValidId(body.id) ? body.id : createId(22));
    const meta = readMeta(id) || { createdAt: Date.now(), owner: uid };
    if (requestedId && meta.passwordHash && meta.owner !== uid
        && !passwordMatches(meta, req.headers["x-mc-pass"] || body.password)) {
      return sendJson(res, 403, { error: "forbidden" });
    }
    meta.name = String(body.name || meta.name || "Untitled Project").slice(0, 200);
    if (requestedId) {
      if (body.width) meta.width = Number(body.width);
      if (body.height) meta.height = Number(body.height);
      if (body.fps) meta.fps = Number(body.fps);
    } else {
      meta.width = Number(body.width) || 720;
      meta.height = Number(body.height) || 1280;
      meta.fps = Number(body.fps) || 30;
    }
    if (typeof body.thumb === "string") meta.thumb = body.thumb.slice(0, 300000);
    if (requestedId && typeof body.password === "string" && body.password) {
      meta.passwordSalt = meta.passwordSalt || createId(12);
      meta.passwordHash = hashText(meta.passwordSalt + body.password);
    }
    if (requestedId && Array.isArray(body.uploads)) meta.uploads = body.uploads.slice(0, 500);
    const hasDocument = Object.prototype.hasOwnProperty.call(body, "project");
    if (hasDocument && !isNativeProjectDocument(body.project)) {
      return sendJson(res, 400, { error: "invalid_project_document" });
    }
    meta.lastSeen = Date.now();
    meta.updatedAt = Date.now();
    fs.mkdirSync(projectFolder(id), { recursive: true });
    if (hasDocument) {
      fs.writeFileSync(projectFile(id), JSON.stringify(body.project));
      // The native document now holds the whole project, so the
      // pre-native file is removed instead of being kept as a second,
      // stale copy.
      try { fs.rmSync(legacySceneFile(id), { force: true }); } catch { /* kept for next save */ }
    }
    saveMeta(id, meta);
    return sendJson(res, 200, { ok: true, id, updatedAt: meta.updatedAt });
  } catch (e) {
    if (requestedId && e instanceof SyntaxError) return sendJson(res, 400, { error: "invalid_json" });
    return sendJson(res, 500, { error: "save_failed", message: e.message });
  }
}

async function handleProjectApi(req, res, pathname, query, uid) {
  if (pathname === "/api/projects") {
    if (req.method === "POST") return saveProject(req, res, uid, null);
    let ids = [];
    try { ids = fs.readdirSync(PROJECTS); } catch { /* no projects yet */ }
    const projects = [];
    for (const id of ids) {
      const meta = readMeta(id);
      if (!meta) continue;
      if (process.env.MC_MULTIUSER && meta.owner && meta.owner !== uid) continue;
      projects.push(summarizeProject(id, meta));
    }
    projects.sort((a, b) => b.lastSeen - a.lastSeen);
    return sendJson(res, 200, { uid, projects: projects });
  }

  const parts = pathname.split("/").filter(Boolean);
  if (parts[0] === "api" && parts[1] === "project" && isValidId(parts[2])) {
    const id = parts[2];
    const rest = parts.slice(3).join("/");
    const meta = readMeta(id);

    if (req.method === "GET" && rest === "") {
      if (!meta) return sendJson(res, 404, { error: "not_found" });
      return sendJson(res, 200, {
        id, name: meta.name || "Untitled Project",
        hasPassword: Boolean(meta.passwordHash), owner: meta.owner === uid,
        updatedAt: meta.updatedAt || 0, uploads: meta.uploads || [],
      });
    }
    if (req.method === "GET" && (rest === "document" || rest === "scene")) {
      if (!meta) return sendJson(res, 404, { error: "not_found" });
      if (meta.passwordHash && !passwordMatches(meta, req.headers["x-mc-pass"])) {
        return sendJson(res, 401, { error: "need_password" });
      }
      touchMeta(id);
      if (fs.existsSync(projectFile(id))) {
        return sendFile(res, projectFile(id), "application/json");
      }
      // Not yet migrated: the stored file is left exactly as it is and
      // translated on the way out by the installed preset support
      // addon. The next save stores the native format.
      if (fs.existsSync(legacySceneFile(id))) {
        const text = fs.readFileSync(legacySceneFile(id), "utf8");
        try {
          const translated = await translateViaInstalledAddon(text, `${id}.xml`);
          if (translated) return sendJson(res, 200, translated.project);
        } catch (e) {
          return sendJson(res, 400, { error: e.message || "Preset translation failed" });
        }
        return sendJson(res, 409, {
          error: "This project was saved before the native format. "
            + "Install the bundled Preset Support addon from addon/preset/preset-support (zip that folder on the home page) to open it.",
        });
      }
      return sendJson(res, 404, { error: "document_missing" });
    }
    if (req.method === "POST" && rest === "unlock") {
      if (!meta) return sendJson(res, 404, { error: "not_found" });
      try {
        const body = JSON.parse((await readBody(req, 64 * 1024)).toString("utf8") || "{}");
        const matches = passwordMatches(meta, body.password);
        if (matches) touchMeta(id);
        return sendJson(res, matches ? 200 : 403, matches ? { ok: true } : { error: "wrong_password" });
      } catch { return sendJson(res, 400, { error: "bad_request" }); }
    }
    if (req.method === "POST" && rest === "") return saveProject(req, res, uid, id);
    if (req.method === "DELETE" && rest === "") {
      try {
        fs.rmSync(projectFolder(id), { recursive: true, force: true });
        return sendJson(res, 200, { ok: true, id });
      } catch (e) { return sendJson(res, 500, { error: "delete_failed", message: e.message }); }
    }
    if (req.method === "POST" && rest === "upload") {
      if (!meta) return sendJson(res, 404, { error: "not_found" });
      try {
        const name = safeName(query.get("name") || "upload.dat");
        const body = await readBody(req, 200 * MB);
        const folder = path.join(projectFolder(id), "uploads");
        fs.mkdirSync(folder, { recursive: true });
        fs.writeFileSync(path.join(folder, name), body);
        meta.lastSeen = Date.now();
        saveMeta(id, meta);
        return sendJson(res, 200, { ok: true, url: `/uploads/${id}/${encodeURIComponent(name)}`, name: name });
      } catch (e) { return sendJson(res, 500, { error: "upload_failed", message: e.message }); }
    }
    return false;
  }

  if (pathname.startsWith("/uploads/") && req.method === "GET") {
    const id = parts[1];
    const name = parts.slice(2).join("/");
    if (!isValidId(id) || !name) return sendJson(res, 404, { error: "not_found" });
    const root = path.join(projectFolder(id), "uploads");
    const filePath = path.join(root, path.basename(name));
    if (!filePath.startsWith(root) || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      return sendJson(res, 404, { error: "not_found" });
    }
    const contentType = CONTENT_TYPES.get(path.extname(filePath).toLowerCase()) || "application/octet-stream";
    return sendFile(res, filePath, contentType, "public, max-age=31536000, immutable", {}, req);
  }
  return false;
}

module.exports = { passwordMatches, summarizeProject, saveProject, handleProjectApi, isNativeProjectDocument };
