"use strict";

// User project storage in the storage folder: file locations, metadata,
// and removal of expired projects.

const fs = require("node:fs");
const path = require("node:path");
const { PROJECTS, DAY_MS } = require("./config.cjs");

const projectFolder = (id) => path.join(PROJECTS, id);
const metaFile = (id) => path.join(projectFolder(id), "meta.json");
const projectFile = (id) => path.join(projectFolder(id), "project.json");
// Projects saved before the native format still hold this file. It is
// only ever read (the client translates it on open) and removed once
// the project has been saved back in the native format.
const legacySceneFile = (id) => path.join(projectFolder(id), "scene.xml");

function readMeta(id) {
  try { return JSON.parse(fs.readFileSync(metaFile(id), "utf8")); }
  catch { return null; }
}

function saveMeta(id, meta) {
  fs.mkdirSync(projectFolder(id), { recursive: true });
  fs.writeFileSync(metaFile(id), JSON.stringify(meta));
}

function touchMeta(id) {
  const meta = readMeta(id);
  if (meta) { meta.lastSeen = Date.now(); saveMeta(id, meta); }
}

// Projects untouched for more than a day are removed, checked hourly.
function cleanExpiredProjects() {
  let removed = 0;
  let ids = [];
  try { ids = fs.readdirSync(PROJECTS); } catch { return 0; }
  for (const id of ids) {
    const meta = readMeta(id);
    const lastSeenAt = meta?.lastSeen || meta?.createdAt || 0;
    if (Date.now() - lastSeenAt <= DAY_MS) continue;
    try { fs.rmSync(projectFolder(id), { recursive: true, force: true }); removed++; }
    catch { /* locked folders are left for the next check */ }
  }
  if (removed) console.log(`[storage] ${removed} expired projects removed`);
  return removed;
}

module.exports = {
  projectFolder, metaFile, projectFile, legacySceneFile,
  readMeta, saveMeta, touchMeta, cleanExpiredProjects,
};
