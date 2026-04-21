/**
 * Smoke test for /studio route.
 * Verifies the route file exists, imports the Studio component, and
 * wraps it in the director-studio-scope div.
 */
import { describe, it, expect } from "vitest";
import * as fs from "fs";
import * as path from "path";

describe("/studio route", () => {
  const routeFile = path.resolve(__dirname, "../src/app/studio/page.tsx");

  it("exists at the expected path", () => {
    expect(fs.existsSync(routeFile)).toBe(true);
  });

  it("uses dynamic import to avoid SSR", () => {
    const content = fs.readFileSync(routeFile, "utf8");
    expect(content).toContain("dynamic");
    expect(content).toContain("ssr: false");
  });

  it("wraps StudioPage in director-studio-scope", () => {
    const content = fs.readFileSync(routeFile, "utf8");
    expect(content).toContain("director-studio-scope");
  });

  it("imports StudioPage from components/studio", () => {
    const content = fs.readFileSync(routeFile, "utf8");
    expect(content).toContain("@/components/studio/StudioPage");
  });
});
