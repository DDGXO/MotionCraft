"use strict";

// MotionCraft server: serves the application files, stores user
// projects in the storage folder, and bridges project retrieval from links.
// The work is split across the src/ folder by responsibility; this file
// is only a thin facade that wires the routes and starts the server.

const fs = require("node:fs");
const http = require("node:http");
const { STORE_DIR, PROJECTS, PORT } = require("./src/config.cjs");
const { sendJson } = require("./src/helpers.cjs");
const { ownerFromCookie } = require("./src/cookie.cjs");
const { cleanExpiredProjects } = require("./src/storage.cjs");
const { handleProjectApi } = require("./src/project.cjs");
const { handleRoute } = require("./src/routes.cjs");

fs.mkdirSync(PROJECTS, { recursive: true });
process.on("uncaughtException", (e) => console.error("[uncaught error]", e?.message));
process.on("unhandledRejection", (e) => console.error("[unhandled rejection]", e?.message));

cleanExpiredProjects();
setInterval(cleanExpiredProjects, 60 * 60 * 1000).unref();

const server = http.createServer(async (req, res) => {
  const requestUrl = new URL(req.url, "http://localhost");
  let pathname = decodeURIComponent(requestUrl.pathname);
  const query = requestUrl.searchParams;
  if (pathname === "/") pathname = "/index.html";

  try {
    if (pathname.startsWith("/api/") || pathname.startsWith("/uploads/")) {
      const uid = ownerFromCookie(req);
      res.setHeader("Set-Cookie", `mc_uid=${uid}; Path=/; Max-Age=31536000; SameSite=Lax`);
      if (await handleProjectApi(req, res, pathname, query, uid)) return;
    }

    await handleRoute(req, res, pathname, query);
  } catch (e) {
    try { sendJson(res, 500, { error: "server_error", message: e.message }); }
    catch { /* connection already closed */ }
  }
});

server.listen(PORT, () => {
  console.log(`MotionCraft running at http://localhost:${PORT}/ (storage: ${STORE_DIR})`);
});
