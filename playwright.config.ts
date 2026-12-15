import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./web/tests",
  use: {
    baseURL: "http://localhost:5187",
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  webServer: {
    env: { VITE_MERLIN_WEB_URL: "http://localhost:5187/fixture" },
    command: "npm run dev -- --port 5187",
    url: "http://localhost:5187",
    reuseExistingServer: !process.env.CI,
  },
});
