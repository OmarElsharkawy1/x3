import { defineConfig, devices } from "@playwright/test";

/**
 * Browser tests: the real app on a phone-sized screen, against the local emulators.
 *
 *   npm run test:e2e        (starts the emulators and the app, needs Java)
 *
 * One worker: every test shares the emulator's one player list, and starts it from empty.
 */
export default defineConfig({
  testDir: "tests/e2e",
  workers: 1,
  timeout: 30_000,
  expect: { timeout: 8_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: {
    ...devices["iPhone 13"],
    defaultBrowserType: "chromium",
    browserName: "chromium",
    baseURL: "http://127.0.0.1:5199",
    actionTimeout: 8_000,
    trace: process.env.CI ? "retain-on-failure" : "off",
  },
  webServer: {
    command: "npx vite --port 5199 --strictPort --host 127.0.0.1",
    url: "http://127.0.0.1:5199",
    // Its own project in the emulators, so these can run beside the rules tests and a dev server.
    env: { VITE_USE_EMULATORS: "true", VITE_FIREBASE_PROJECT_ID: "demo-x3-e2e", VITE_FIREBASE_API_KEY: "demo-key" },
    reuseExistingServer: !process.env.CI,
  },
});
