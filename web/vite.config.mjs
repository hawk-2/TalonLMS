import { defineConfig, loadEnv } from "vite";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);

function readConfig() {
  const file = new URL("../talon.config.json", import.meta.url);
  if (!existsSync(file)) return { signinProxy: { wispUrl: "wss://anura.pro/" } };
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return { signinProxy: { wispUrl: "wss://anura.pro/" } };
  }
}

function signinProxyAssets() {
  const sj = dirname(require.resolve("@mercuryworkshop/scramjet"));
  const ctl = dirname(require.resolve("@mercuryworkshop/scramjet-controller"));
  const files = new Map([
    ["/signin-proxy/scramjet/scramjet.js", join(sj, "scramjet.js")],
    ["/signin-proxy/scramjet/scramjet.js.map", join(sj, "scramjet.js.map")],
    ["/signin-proxy/scramjet/scramjet.wasm", join(sj, "scramjet.wasm")],
    ["/signin-proxy/controller/controller.api.js", join(ctl, "controller.api.js")],
    ["/signin-proxy/controller/controller.api.js.map", join(ctl, "controller.api.js.map")],
    ["/signin-proxy/controller/controller.inject.js", join(ctl, "controller.inject.js")],
    ["/signin-proxy/controller/controller.inject.js.map", join(ctl, "controller.inject.js.map")],
    ["/signin-proxy/controller/controller.sw.js", join(ctl, "controller.sw.js")],
    ["/signin-proxy/controller/controller.sw.js.map", join(ctl, "controller.sw.js.map")],
  ]);
  const types = { ".js": "text/javascript; charset=utf-8", ".map": "application/json; charset=utf-8", ".wasm": "application/wasm" };
  return {
    name: "talon-signin-proxy-assets",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url || "").split("?")[0];
        if (url === "/signin-proxy/config.json") {
          const config = readConfig();
          const wisp = config?.signinProxy?.wispUrl || "wss://anura.pro/";
          res.setHeader("content-type", "application/json; charset=utf-8");
          res.setHeader("cache-control", "no-store");
          res.end(JSON.stringify({ wisp }));
          return;
        }
        if (url === "/signin-proxy" || url === "/signin-proxy/") {
          res.statusCode = 302;
          res.setHeader("location", "/signin-proxy/index.html" + ((req.url || "").includes("?") ? (req.url || "").slice((req.url || "").indexOf("?")) : ""));
          res.end();
          return;
        }
        // Vite serves /signin-proxy/index.html as the app index in some setups; serve the proxy page explicitly.
        if (url === "/signin-proxy/index.html") {
          res.setHeader("content-type", "text/html; charset=utf-8");
          res.setHeader("cache-control", "no-store");
          res.end(readFileSync(new URL("./signin-proxy/index.html", import.meta.url)));
          return;
        }
        if (url === "/signin-proxy/main.ts" || url === "/signin-proxy/sw.js") {
          // let Vite handle module / static file transform
          // but sw.js is an emitted/static asset; serve it directly
          if (url === "/signin-proxy/sw.js") {
            res.setHeader("content-type", "text/javascript; charset=utf-8");
            res.setHeader("service-worker-allowed", "/");
            res.end(readFileSync(new URL("./signin-proxy/sw.js", import.meta.url)));
            return;
          }
          return next();
        }
        const file = files.get(url);
        if (!file) return next();
        res.setHeader("content-type", types[url.slice(url.lastIndexOf("."))] || "application/octet-stream");
        res.setHeader("service-worker-allowed", "/");
        res.end(readFileSync(file));
      });
    },
    generateBundle() {
      const config = readConfig();
      const wisp = config?.signinProxy?.wispUrl || "wss://anura.pro/";
      this.emitFile({ type: "asset", fileName: "signin-proxy/config.json", source: JSON.stringify({ wisp }) });
      for (const [url, file] of files) {
        this.emitFile({ type: "asset", fileName: url.replace(/^\//, ""), source: readFileSync(file) });
      }
      this.emitFile({ type: "asset", fileName: "signin-proxy/sw.js", source: readFileSync(new URL("./signin-proxy/sw.js", import.meta.url)) });
    },
  };
}

// Compile shared mobile sources with the web settings, even without Expo installed.
export default defineConfig(({ mode }) => {
  const { VITE_TALON_GATEWAY = "https://talon-hawk2.fly.dev" } = loadEnv(mode, fileURLToPath(new URL(".", import.meta.url)));
  const proxy = { target: VITE_TALON_GATEWAY, changeOrigin: true };
  return {
    // The shared code reads Expo's build-time variables, which don't exist in a browser.
    define: {
      "process.env.EXPO_PUBLIC_TALON_PREVIEW": '""',
      "process.env.EXPO_PUBLIC_TALON_PREVIEW_AT": "null",
    },
    esbuild: {
      tsconfigRaw: readFileSync(new URL("../tsconfig.json", import.meta.url), "utf8"),
    },
    plugins: [signinProxyAssets()],
    build: {
      rollupOptions: {
        input: {
          main: fileURLToPath(new URL("./index.html", import.meta.url)),
          signinProxy: fileURLToPath(new URL("./signin-proxy/index.html", import.meta.url)),
        },
      },
    },
    server: {
	  allowedHosts: ["arclinux.li-pollux.ts.net", "localhost"],
      proxy: {
        "^/api/blackbaud/signin/(start|finish|renew)$": proxy,
        "^/api/snapshot$": proxy,
        "^/api/blackbaud/assignment$": proxy,
        "^/v1/": proxy,
        "^/lmspec\\.": proxy,
      },
    },
  };
});
