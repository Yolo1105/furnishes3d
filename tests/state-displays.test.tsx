/**
 * Tests for shared loading/empty state primitives (Polish Turn 2).
 * Verifies they render with expected content and respond to props.
 */
import { describe, it, expect, vi } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { LoadingState, EmptyState } from "@/components/shared/StateDisplays";

describe("LoadingState", () => {
  it("renders with default label", () => {
    const { container } = render(<LoadingState />);
    expect(container.textContent).toContain("Loading…");
  });

  it("renders with custom label and sublabel", () => {
    const { container } = render(
      <LoadingState label="Generating scene…" sublabel="This may take 30s" />
    );
    expect(container.textContent).toContain("Generating scene…");
    expect(container.textContent).toContain("This may take 30s");
  });

  it("renders spinner svg", () => {
    const { container } = render(<LoadingState />);
    expect(container.querySelector("svg")).toBeTruthy();
  });

  it("supports inline size", () => {
    const { container } = render(<LoadingState size="inline" label="…" />);
    expect(container.textContent).toContain("…");
  });
});

describe("EmptyState", () => {
  it("renders title + description", () => {
    const { container } = render(
      <EmptyState title="Nothing here yet" description="Start by generating a scene" />
    );
    expect(container.textContent).toContain("Nothing here yet");
    expect(container.textContent).toContain("Start by generating a scene");
  });

  it("renders CTA button that fires onClick", () => {
    const onClick = vi.fn();
    const { container } = render(
      <EmptyState
        title="No scenes yet"
        action={{ label: "Generate now", onClick }}
      />
    );
    const btn = container.querySelector("button");
    expect(btn).toBeTruthy();
    expect(btn!.textContent).toBe("Generate now");
    fireEvent.click(btn!);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("renders secondary action as link", () => {
    const { container } = render(
      <EmptyState
        title="No items"
        secondaryAction={{ label: "Learn more", href: "/docs" }}
      />
    );
    const link = container.querySelector("a");
    expect(link).toBeTruthy();
    expect(link!.textContent).toBe("Learn more");
    expect(link!.getAttribute("href")).toBe("/docs");
  });

  it("uses CSS variables for theming (cross-scope compatibility)", () => {
    const { container } = render(<EmptyState title="Test" />);
    const html = container.innerHTML;
    // Should reference CSS variables so Studio's different tokens apply automatically
    expect(html).toContain("var(--");
  });
});
