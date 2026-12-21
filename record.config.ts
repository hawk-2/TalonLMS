import { defineConfig } from "@playwright/test";

// Records one clip per video scene at laptop and phone size: `bun run record`.
// Clips land in recordings/<device>-<scene>.webm.
// NO_VIDEO=1 checks that every scene plays through without recording.
const video = process.env.NO_VIDEO ? "off" : "on";

export default defineConfig({
  testDir: "./web/record",
  testMatch: "*.record.ts",
  outputDir: "recordings/.raw",
  workers: 2,
  timeout: 60_000,
  use: {
    baseURL: "http://127.0.0.1:4173",
    browserName: "chromium",
    timezoneId: "America/New_York",
    actionTimeout: 10_000,
    colorScheme: "light",
    launchOptions: {
      slowMo: 120,
      ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
    },
  },
  projects: [
    {
      name: "laptop",
      use: {
        viewport: { width: 1280, height: 800 },
        video: { mode: video, size: { width: 1280, height: 800 } },
      },
    },
    {
      name: "phone",
      use: {
        viewport: { width: 390, height: 844 },
        video: { mode: video, size: { width: 390, height: 844 } },
      },
    },
  ],
  webServer: {
    command: "bun run --cwd web preview --host 127.0.0.1 --port 4173 --strictPort",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: false,
  },
});
