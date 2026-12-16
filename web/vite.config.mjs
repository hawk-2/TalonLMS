import { defineConfig, loadEnv } from "vite";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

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
      this.emitFile({ type: "asset", fileName: "signin-proxy/index.html", source: readFileSync(new URL("./signin-proxy/index.html", import.meta.url)) });
    },
  };
}

// Compile shared mobile sources with the web settings, even without Expo installed.
export default defineConfig(({ mode }) => {
  const { VITE_TALON_GATEWAY = "https://talon-hawk2.fly.dev" } = loadEnv(mode, new URL(".", import.meta.url).pathname);
  const proxy = { target: VITE_TALON_GATEWAY, changeOrigin: true };
  return {
    esbuild: {
      tsconfigRaw: readFileSync(new URL("../tsconfig.json", import.meta.url), "utf8"),
    },
    plugins: [signinProxyAssets()],
    build: {
      rollupOptions: {
        input: {
          main: new URL("./index.html", import.meta.url).pathname,
          signinProxy: new URL("./signin-proxy/index.html", import.meta.url).pathname,
        },
      },
    },
    server: {
	  allowedHosts: ["arclinux.li-pollux.ts.net", "localhost"],
      proxy: {
        "^/api/blackbaud/signin/(start|finish|renew)$": proxy,
        "^/api/snapshot$": proxy,
        "^/api/blackbaud/assignment$": proxy,
        "^/api/ai/chat$": proxy,
        "^/lmspec\\.": proxy,
      },
    },
  };
});
