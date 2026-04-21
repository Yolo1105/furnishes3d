/**
 * TopNav tests — verify the four tabs render and keyboard shortcuts fire.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { TopNav } from "@/components/shared/TopNav";

// Mock next/navigation since the test env doesn't provide it
const pushSpy = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: pushSpy }),
}));

describe("TopNav", () => {
  beforeEach(() => {
    pushSpy.mockClear();
  });

  it("renders all five tabs", () => {
    const { container } = render(<TopNav />);
    const text = container.textContent || "";
    expect(text).toContain("Viewer");
    expect(text).toContain("Generate");
    expect(text).toContain("Studio");
    expect(text).toContain("Planner");
    expect(text).toContain("Budget");
  });

  it("renders keyboard shortcut hints", () => {
    const { container } = render(<TopNav />);
    const text = container.textContent || "";
    expect(text).toContain("1");
    expect(text).toContain("2");
    expect(text).toContain("3");
    expect(text).toContain("4");
    expect(text).toContain("5");
  });

  it("navigates on number key press", () => {
    render(<TopNav />);
    fireEvent.keyDown(window, { key: "2" });
    expect(pushSpy).toHaveBeenCalledWith("/generate");
  });

  it("ignores number keys when input is focused", () => {
    const input = document.createElement("input");
    document.body.appendChild(input);
    render(<TopNav />);
    fireEvent.keyDown(input, { key: "3" });
    expect(pushSpy).not.toHaveBeenCalled();
    input.remove();
  });

  it("ignores keys with modifiers to preserve user shortcuts", () => {
    render(<TopNav />);
    fireEvent.keyDown(window, { key: "1", ctrlKey: true });
    expect(pushSpy).not.toHaveBeenCalled();
  });
});
