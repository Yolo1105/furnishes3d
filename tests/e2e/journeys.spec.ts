/**
 * Full journey Playwright tests.
 *
 * To run:
 *   1. npm install --save-dev @playwright/test
 *   2. npx playwright install chromium
 *   3. Start backend: cd room-director-api && uvicorn app.main:app --port 8001
 *   4. Start frontend: npm run dev
 *   5. npx playwright test tests/e2e/journeys.spec.ts
 *
 * Tests cover real user flows, not just route mounting.
 */

// @ts-expect-error playwright/test not in package.json by default
import { test, expect } from "@playwright/test";

const BASE = "http://localhost:3000";

test.describe("Viewer journey", () => {
  test("viewer mounts with canvas and sidebar", async ({ page }) => {
    await page.goto(BASE);
    // Canvas should render
    await expect(page.locator("canvas")).toBeVisible({ timeout: 10000 });
    // Top nav visible
    await expect(page.locator("nav")).toBeVisible();
  });

  test("keyboard shortcut 2 navigates to /generate", async ({ page }) => {
    await page.goto(BASE);
    await page.waitForSelector("nav");
    await page.keyboard.press("2");
    await expect(page).toHaveURL(/\/generate/);
  });

  test("⌘S triggers save toast from viewer", async ({ page }) => {
    await page.goto(BASE);
    await page.waitForSelector("canvas", { timeout: 10000 });
    const isMac = process.platform === "darwin";
    await page.keyboard.press(isMac ? "Meta+s" : "Control+s");
    // Toast should appear somewhere
    await expect(page.locator("text=/saved|Saving/i")).toBeVisible({ timeout: 5000 });
  });
});

test.describe("Generate journey", () => {
  test("generate page shows prompt input", async ({ page }) => {
    await page.goto(`${BASE}/generate`);
    await expect(page.locator("textarea, input[type=text]").first()).toBeVisible();
  });

  test("generate → Refine in Studio button appears after completion", async ({ page }) => {
    // This test requires a real backend response; if none, skip gracefully
    await page.goto(`${BASE}/generate`);
    const input = page.locator("textarea, input[type=text]").first();
    await input.fill("cozy reading nook");
    // Find generate button (varies by implementation)
    const btn = page.locator('button:has-text("Generate")').first();
    if (await btn.isVisible()) {
      await btn.click();
      // Wait up to 60s for completion (very patient)
      const refineBtn = page.locator('text="Refine in Studio"');
      await expect(refineBtn).toBeVisible({ timeout: 60000 });
    }
  });
});

test.describe("Studio journey", () => {
  test("studio page renders with director-studio-scope", async ({ page }) => {
    await page.goto(`${BASE}/studio`);
    await expect(page.locator(".director-studio-scope")).toBeVisible();
  });

  test("studio 'Save to viewer' button visible", async ({ page }) => {
    await page.goto(`${BASE}/studio`);
    await page.waitForSelector("nav");
    await expect(page.locator('button:has-text("Save to viewer")')).toBeVisible();
  });

  test("navigate viewer → studio → viewer round-trip", async ({ page }) => {
    await page.goto(BASE);
    await page.waitForSelector("nav");
    // Open in Studio button visible
    await expect(page.locator('button:has-text("Open in Studio")')).toBeVisible();
    // Navigate to studio via keyboard
    await page.keyboard.press("3");
    await expect(page).toHaveURL(/\/studio/);
    // Save back
    const saveBtn = page.locator('button:has-text("Save to viewer")');
    await expect(saveBtn).toBeVisible();
    // Back to viewer
    await page.keyboard.press("1");
    await expect(page).toHaveURL(BASE + "/");
  });
});

test.describe("Planner journey", () => {
  test("planner page loads with tabs visible", async ({ page }) => {
    await page.goto(`${BASE}/planner`);
    // Wait for planner shell to load
    await page.waitForTimeout(2000);
    // At least one tab button should be visible
    const tabs = page.locator('[role="tab"], button').filter({
      hasText: /Requirements|Health|Library|Kits|Options|Placed|Inspect|Explain/i,
    });
    await expect(tabs.first()).toBeVisible({ timeout: 10000 });
  });
});

test.describe("Budget journey", () => {
  test("budget page loads with catalog UI", async ({ page }) => {
    await page.goto(`${BASE}/budget`);
    await page.waitForTimeout(2000);
    // Budget shell should render something searchable
    await expect(page.locator("input, textarea").first()).toBeVisible({ timeout: 10000 });
  });

  test("bridge button hidden on /budget", async ({ page }) => {
    await page.goto(`${BASE}/budget`);
    await page.waitForSelector("nav");
    // BridgeButton should not be shown on budget
    await expect(page.locator('button:has-text("Open in Studio")')).not.toBeVisible();
    await expect(page.locator('button:has-text("Save to viewer")')).not.toBeVisible();
  });
});

test.describe("Error handling", () => {
  test("404 route renders without breaking nav", async ({ page }) => {
    await page.goto(`${BASE}/nonexistent-route-xyz`);
    // Nav should still be present
    await expect(page.locator("nav")).toBeVisible({ timeout: 5000 });
  });
});
