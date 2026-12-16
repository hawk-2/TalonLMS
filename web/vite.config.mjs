import { defineConfig, loadEnv } from "vite";
import { readFileSync } from "node:fs";

// Compile shared mobile sources with the web settings, even without Expo installed.
export default defineConfig(({ mode }) => {
  const { VITE_TALON_GATEWAY = "https://talon-hawk2.fly.dev" } = loadEnv(mode, new URL(".", import.meta.url).pathname);
  const proxy = { target: VITE_TALON_GATEWAY, changeOrigin: true };
  return {
    esbuild: {
      tsconfigRaw: readFileSync(new URL("../tsconfig.json", import.meta.url), "utf8"),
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
