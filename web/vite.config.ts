import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";

/** The parts of the sign-in proxy that have to be files of their own. */
function signInFiles(): Plugin {
  const require = createRequire(import.meta.url);
  const folder = (name: string) => dirname(require.resolve(name));
  const proxy = folder("@mercuryworkshop/scramjet");
  const controller = folder("@mercuryworkshop/scramjet-controller");
  const files = () =>
    new Map<string, string | Buffer>([
      ...["scramjet.js", "scramjet.wasm"].map(
        (name) => [`signin/proxy/${name}`, readFileSync(join(proxy, name))] as const,
      ),
      ...["controller.api.js", "controller.inject.js", "controller.sw.js"].map(
        (name) => [`signin/proxy/${name}`, readFileSync(join(controller, name))] as const,
      ),
      // Empty means this copy can't link Blackbaud from a hosted page.
      ["signin/config.json", JSON.stringify({ relay: process.env.TALON_RELAY ?? "" })],
    ]);
  const type = (name: string) =>
    name.endsWith(".js")
      ? "text/javascript"
      : name.endsWith(".wasm")
        ? "application/wasm"
        : "application/json";
  return {
    name: "sign-in-files",
    generateBundle() {
      for (const [fileName, source] of files()) this.emitFile({ type: "asset", fileName, source });
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const name = (request.url ?? "").split("?")[0]!.slice(1);
        const file = files().get(name);
        if (file === undefined) return next();
        response.setHeader("content-type", type(name));
        response.end(file);
      });
    },
  };
}

export default defineConfig({
  plugins: [signInFiles()],
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, "index.html"),
        signin: resolve(import.meta.dirname, "signin/index.html"),
      },
    },
  },
});
