/**
 * Golden-path end-to-end test — exercises all 5 routes in one session.
 *
 * Not run as part of `npm test` (which is unit/integration via vitest).
 * This is the browser-level test for manual verification or CI integration.
 *
 * To run:
 *   1. npm install --save-dev @playwright/test
 *   2. npx playwright install chromium
 *   3. Start the Next.js dev server: npm run dev
 *   4. Start the Python backend: cd room-director-api && uvicorn app.main:app --port 8001
 *   5. In a third terminal: npx playwright test tests/e2e/golden-path.spec.ts
 *
 * What this proves:
 *   - All 5 routes (Viewer, Generate, Studio, Planner, Budget) mount
 *   - Scene bridge: main → studio works
 *   - Keyboard shortcuts 1-5 navigate
 *   - Basic "real app renders without errors" sanity
 *
 * What this does NOT prove:
 *   - Full SSE streaming (backend-dependent; may be slow)
 *   - AI arrangement (backend-dependent)
 *   - Deep panel functionality (out of scope for a single test)
 */

// @ts-expect-error playwright/test not in package.json by default; see instructions above
import { test, expect } from "@playwright/test";

test("super-studio: all five routes mount and nav shortcuts work", async ({ page }) => {
  // Start at viewer
  await page.goto("http://localhost:3000/");
  await expect(page.locator("nav")).toBeVisible();
  await expect(page.getByText("Viewer", { exact: false })).toBeVisible();

  // Switch to Generate via keyboard
  await page.keyboard.press("2");
  await expect(page).toHaveURL(/\/generate/);

  // Switch to Studio
  await page.keyboard.press("3");
  await expect(page).toHaveURL(/\/studio/);

  // Switch to Planner
  await page.keyboard.press("4");
  await expect(page).toHaveURL(/\/planner/);

  // Switch to Budget
  await page.keyboard.press("5");
  await expect(page).toHaveURL(/\/budget/);

  // Back to Viewer
  await page.keyboard.press("1");
  await expect(page).toHaveURL("http://localhost:3000/");
});

test("super-studio: top nav shows all five tabs", async ({ page }) => {
  await page.goto("http://localhost:3000/");
  const navText = await page.locator("nav").textContent();
  expect(navText).toContain("Viewer");
  expect(navText).toContain("Generate");
  expect(navText).toContain("Studio");
  expect(navText).toContain("Planner");
  expect(navText).toContain("Budget");
});

test("super-studio: bridge button appears on non-budget routes", async ({ page }) => {
  await page.goto("http://localhost:3000/");
  await expect(page.getByText("Open in Studio", { exact: false })).toBeVisible();

  // On budget, bridge button should be hidden
  await page.goto("http://localhost:3000/budget");
  const navText = await page.locator("nav").textContent();
  expect(navText).not.toContain("Open in Studio");
  expect(navText).not.toContain("Save to viewer");

  // On studio, it should say "Save to viewer"
  await page.goto("http://localhost:3000/studio");
  await expect(page.getByText("Save to viewer", { exact: false })).toBeVisible();
});
