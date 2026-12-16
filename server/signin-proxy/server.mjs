import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const dir = fileURLToPath(new URL(".", import.meta.url));
const pub = join(dir, "public");
const port = Number(process.env.PORT || 8788);
const wisp = process.env.TALON_WISP_URL || "wss://anura.pro/";

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".wasm": "application/wasm",
  ".map": "application/json; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

const pkg = (name, file) => join(dir, "node_modules", name, file);
const files = new Map([
  ["/scramjet/scramjet.js", pkg("@mercuryworkshop/scramjet", "dist/scramjet.js")],
  ["/scramjet/scramjet.wasm", pkg("@mercuryworkshop/scramjet", "dist/scramjet.wasm")],
  ["/scramjet/scramjet.js.map", pkg("@mercuryworkshop/scramjet", "dist/scramjet.js.map")],
  ["/controller/controller.api.js", pkg("@mercuryworkshop/scramjet-controller", "dist/controller.api.js")],
  ["/controller/controller.api.js.map", pkg("@mercuryworkshop/scramjet-controller", "dist/controller.api.js.map")],
  ["/controller/controller.inject.js", pkg("@mercuryworkshop/scramjet-controller", "dist/controller.inject.js")],
  ["/controller/controller.inject.js.map", pkg("@mercuryworkshop/scramjet-controller", "dist/controller.inject.js.map")],
  ["/controller/controller.sw.js", pkg("@mercuryworkshop/scramjet-controller", "dist/controller.sw.js")],
  ["/controller/controller.sw.js.map", pkg("@mercuryworkshop/scramjet-controller", "dist/controller.sw.js.map")],
]);

const send = (body, path, status = 200) =>
  new Response(body, {
    status,
    headers: {
      "content-type": types[extname(path)] || "application/octet-stream",
      "cache-control": path.endsWith(".html") ? "no-store" : "public, max-age=3600",
      "cross-origin-opener-policy": "same-origin-allow-popups",
      "cross-origin-resource-policy": "same-origin",
      "x-content-type-options": "nosniff",
      "service-worker-allowed": "/",
    },
  });

Bun.serve({
  port,
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/healthz") return new Response("ok");
    if (url.pathname === "/config.json") {
      return send(JSON.stringify({ wisp }), "/config.json");
    }
    const mapped = files.get(url.pathname);
    const safe = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.(\/|\\|$))+/, "");
    const file = mapped || join(pub, safe === "/" ? "/index.html" : safe);
    if (!mapped && !file.startsWith(pub)) return new Response("not found", { status: 404 });
    try {
      return send(await readFile(file), file);
    } catch {
      if (!mapped && !extname(safe)) {
        try {
          return send(await readFile(join(pub, "index.html")), "/index.html");
        } catch {}
      }
      return new Response("not found", { status: 404 });
    }
  },
});

console.log(`signin-proxy listening on :${port}`);
