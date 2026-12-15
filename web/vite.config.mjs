import { defineConfig } from "vite";
import { readFileSync } from "node:fs";

// Compile shared mobile sources with the web settings, even without Expo installed.
export default defineConfig({
  esbuild: {
    tsconfigRaw: readFileSync(new URL("../tsconfig.json", import.meta.url), "utf8"),
  },
});
