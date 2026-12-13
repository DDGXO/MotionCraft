"use strict";

// Small shared helpers: ids, hashing, safe names, reading request
// bodies, and sending JSON / file responses.

const crypto = require("node:crypto");
const fs = require("node:fs");
const { MB } = require("./config.cjs");

const isValidId = (id) => /^[A-Za-z0-9_-]{16,64}$/.test(id || "");
const safeName = (name) => String(name || "").replace(/[\\/:*?"<>|]/g, "_").slice(0, 180);
const hashText = (text) => crypto.createHash("sha256").update(String(text)).digest("hex");

function createId(length = 22) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  return [...crypto.randomBytes(length)].map((b) => alphabet[b % alphabet.length]).join("");
}

function readBody(req, limit = 200 * MB) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) { reject(new Error("body too large")); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

async function readJson(req, limit) {
  return JSON.parse((await readBody(req, limit)).toString("utf8"));
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(payload));
  return true;
}

function sendFile(res, filePath, contentType, cacheControl = "no-store", extraHeaders = {}, req = null) {
  const size = fs.statSync(filePath).size;
  const headers = {
    "Content-Type": contentType,
    "Cache-Control": cacheControl,
    "Accept-Ranges": "bytes",
    ...extraHeaders,
  };
  const range = req?.headers?.range?.match(/^bytes=(\d*)-(\d*)$/);
  if (range && (range[1] || range[2])) {
    let start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    let end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start > end || start >= size) {
      res.writeHead(416, { "Content-Range": `bytes */${size}` });
      res.end();
      return true;
    }
    res.writeHead(206, {
      ...headers,
      "Content-Range": `bytes ${start}-${end}/${size}`,
      "Content-Length": end - start + 1,
    });
    fs.createReadStream(filePath, { start, end }).pipe(res);
    return true;
  }
  res.writeHead(200, { ...headers, "Content-Length": size });
  fs.createReadStream(filePath).pipe(res);
  return true;
}

module.exports = {
  isValidId, safeName, hashText, createId, readBody, readJson, sendJson, sendFile,
};
