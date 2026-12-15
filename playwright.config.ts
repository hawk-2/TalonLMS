import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./web/tests",
  use: {
    baseURL: "http://localhost:5187",
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  webServer: {
    env: { TALON_WEB_PORT: "5187", VITE_MERLIN_WEB_URL: "http://localhost:5187/fixture" },
    command: "bun run dev",
    url: "http://localhost:5187",
    reuseExistingServer: !process.env.CI,
  },
});
