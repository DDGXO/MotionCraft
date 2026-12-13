"use strict";

// Owner identity from the mc_uid cookie; new visitors get a fresh id.

const { createId } = require("./helpers.cjs");

function ownerFromCookie(req) {
  for (const part of String(req.headers.cookie || "").split(";")) {
    const entry = part.trim();
    if (!entry.startsWith("mc_uid=")) continue;
    const value = decodeURIComponent(entry.slice("mc_uid=".length));
    if (/^[A-Za-z0-9_-]{10,64}$/.test(value)) return value;
  }
  return "u" + createId(20);
}

module.exports = { ownerFromCookie };
