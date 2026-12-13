"use strict";

// MotionCraft server configuration: package, data, and port locations.
// The physical layout follows the large-project pattern (apps/packages/
// services/assets/data); legacy URLs are mapped to the new locations in routes.cjs.

const fs = require("node:fs");
const path = require("node:path");

const ROOT_DIR = path.join(__dirname, "..", "..", "..");
// Host version addons declare compatibility against (engines.motioncraft).
const MOTIONCRAFT_VERSION = (() => {
  try {
    return JSON.parse(
      fs.readFileSync(path.join(ROOT_DIR, "package.json"), "utf8")).version;
  } catch { return "0.0.1"; }
})();
const WEB_DIR = path.join(ROOT_DIR, "apps", "web");
const EFFECTS_DATA_DIR = path.join(ROOT_DIR, "packages", "effects", "data");
const ASSETS_DIR = path.join(ROOT_DIR, "assets");
const STORE_DIR = process.env.MC_STORAGE || path.join(ROOT_DIR, "data", "storage");
const PROJECTS = path.join(STORE_DIR, "projects");
const PORT = Number(process.env.MC_PORT) || 3000;
const ADDON_DIR = process.env.MC_ADDON_DIR || path.join(ROOT_DIR, "addon", "installed");
const DAY_MS = 24 * 60 * 60 * 1000;
const MB = 1024 * 1024;

const CONTENT_TYPES = new Map(Object.entries({
  ".css": "text/css", ".gif": "image/gif", ".html": "text/html",
  ".jpeg": "image/jpeg", ".jpg": "image/jpeg", ".js": "text/javascript",
  ".json": "application/json", ".m4a": "audio/mp4", ".mov": "video/quicktime",
  ".mp3": "audio/mpeg", ".mp4": "video/mp4", ".png": "image/png",
  ".svg": "image/svg+xml", ".wav": "audio/wav", ".webm": "video/webm",
  ".webp": "image/webp", ".xml": "application/xml",
}));

module.exports = {
  ROOT_DIR, WEB_DIR, EFFECTS_DATA_DIR, ASSETS_DIR,
  STORE_DIR, PROJECTS, PORT, ADDON_DIR, MOTIONCRAFT_VERSION,
  DAY_MS, MB, CONTENT_TYPES,
};
