import { defineConfig } from "@playwright/test";
import { BASE_URL, DATA_DIR, E2E_PORT, POLL_MS } from "./e2e/env";

export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/global-setup.ts",
  timeout: 30_000,
  expect: { timeout: 5_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  // Tracing is per actor (named trace-<actor>.zip, kept on failure); see e2e/fixtures/actors.ts.
  use: { baseURL: BASE_URL, trace: "off" },
  // No per-engine projects: each test spawns its own actors on the engine each one needs
  // (see e2e/fixtures/actors.ts), so one test can mix Chromium, Firefox and WebKit.
  projects: [{ name: "e2e" }],
  webServer: {
    // The real production build and the real JSONL store, in their own folders.
    command: "npm run build && npm start",
    url: BASE_URL,
    reuseExistingServer: false,
    timeout: 180_000,
    stdout: "pipe",
    env: {
      PORT: String(E2E_PORT),
      DATA_STORE: "jsonl",
      DATA_DIR,
      NEXT_DIST_DIR: ".next-e2e",
      NEXT_PUBLIC_LIVE_POLL_MS: String(POLL_MS),
      NEXT_TELEMETRY_DISABLED: "1",
    },
  },
});
