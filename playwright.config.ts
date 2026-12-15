import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./web/tests",
  use: {
    baseURL: "http://localhost:5173",
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  webServer: {
    command: "npm run dev",
    url: "http://localhost:5173",
    reuseExistingServer: !process.env.CI,
  },
});
