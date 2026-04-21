/**
 * Playwright config for super-studio E2E tests.
 *
 * Not installed by default to keep `npm install` fast. Install with:
 *   npm install --save-dev @playwright/test
 *   npx playwright install chromium
 *
 * Then run:
 *   npx playwright test
 */

// @ts-expect-error playwright/test not in package.json by default
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 90_000,
  fullyParallel: false, // scene store is global; tests can interfere
  retries: 1,
  workers: 1,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: "http://localhost:3000",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { browserName: "chromium" },
    },
  ],
  webServer: {
    command: "npm run dev",
    url: "http://localhost:3000",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
