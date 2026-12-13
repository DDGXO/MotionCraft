"use strict";

// Project retrieval from links: local projects, Google Drive, and
// direct URLs. Only MotionCraft native documents are returned. An
// external preset document found at a link is translated by the
// installed preset support addon when one is present; otherwise the
// link is rejected with a pointer to that addon.

const fs = require("node:fs");
const http = require("node:http");
const https = require("node:https");
const path = require("node:path");
const { isValidId } = require("./helpers.cjs");
const { projectFile, legacySceneFile } = require("./storage.cjs");
const { isNativeProjectDocument } = require("./project.cjs");
const { translateViaInstalledAddon } = require("./addon.cjs");

function fetchText(url, redirects = 0) {
  if (redirects > 5) return Promise.reject(new Error("Too many redirects"));
  return new Promise((resolve, reject) => {
    const client = url.startsWith("https:") ? https : http;
    const request = client.get(url, { headers: { "User-Agent": "MotionCraft/0.0.1" } }, (response) => {
      const location = response.headers.location;
      if (response.statusCode >= 300 && response.statusCode < 400 && location) {
        response.resume();
        resolve(fetchText(new URL(location, url).toString(), redirects + 1));
        return;
      }
      let body = "";
      response.on("data", (chunk) => { body += chunk; });
      response.on("end", () => resolve(body));
    });
    request.on("error", reject);
    request.setTimeout(30000, () => {
      request.destroy();
      reject(new Error("Request timeout while fetching project"));
    });
  });
}

const looksLikeScene = (text) => /<scene[\s>]|<element[\s>]/i.test(text);

function nativeDocumentFromText(text) {
  const trimmed = String(text || "").trim();
  if (!trimmed.startsWith("{")) return null;
  try {
    const parsed = JSON.parse(trimmed);
    return isNativeProjectDocument(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

async function resultFromText(text, baseName) {
  const document = nativeDocumentFromText(text);
  if (document) {
    return { project: document, projectName: `${baseName}.json`, media: [] };
  }
  if (looksLikeScene(text)) {
    const translated = await translateViaInstalledAddon(text, `${baseName}.xml`);
    if (translated) return translated;
    throw new Error(
      "This link holds an external preset file. Install the bundled "
      + "preset support addon (addon/preset) to open it.",
    );
  }
  return null;
}

async function projectFromLink(url) {
  if (!url) throw new Error("URL cannot be empty");
  const link = url.trim();

  const local = link.match(/\/project\/([A-Za-z0-9_-]{16,64})/);
  if (local && isValidId(local[1])) {
    if (fs.existsSync(projectFile(local[1]))) {
      const document = nativeDocumentFromText(
        fs.readFileSync(projectFile(local[1]), "utf8"),
      );
      if (document) {
        return { project: document, projectName: `${local[1]}.json`, media: [] };
      }
    }
    if (fs.existsSync(legacySceneFile(local[1]))) {
      const text = fs.readFileSync(legacySceneFile(local[1]), "utf8");
      const translated = await translateViaInstalledAddon(text, `${local[1]}.xml`);
      if (translated) return translated;
      throw new Error(
        "This project was saved before the native format. Install the "
        + "bundled preset support addon (addon/preset) to open it.",
      );
    }
    throw new Error("Local project not found");
  }

  const drive = link.match(/(?:\/file\/d\/|id=|\/open\?id=)([a-zA-Z0-9_-]{25,})/);
  if (drive) {
    const text = await fetchText(`https://docs.google.com/uc?export=download&id=${drive[1]}`);
    const result = await resultFromText(text, `drive-${drive[1]}`);
    if (!result) throw new Error("Google Drive file is not a valid MotionCraft project");
    return result;
  }

  if (!/^https?:\/\//i.test(link)) {
    throw new Error("Unsupported project link format; provide a direct project URL or local project URL");
  }
  let text = null;
  try { text = await fetchText(link); } catch { text = null; }
  let name = "preset";
  try {
    name = path.basename(new URL(link).pathname).replace(/\.[^.]+$/, "") || name;
  } catch { /* default name is used */ }
  const result = text ? await resultFromText(text, name) : null;
  if (!result) {
    throw new Error("Link does not contain a project. Install an import addon if this link needs one.");
  }
  return result;
}

module.exports = { fetchText, looksLikeScene, projectFromLink };
