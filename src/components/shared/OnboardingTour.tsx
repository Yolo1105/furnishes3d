"use client";

/**
 * OnboardingTour — 5-step modal tour shown on first visit.
 *
 * Walks new users through the five routes and the main concept (scene
 * bridge). State persists in localStorage so the tour only appears once.
 *
 * Design:
 * - Card centered over a dim backdrop, non-blocking to browser chrome
 * - Keyboard: ←/→ to navigate, Esc to dismiss
 * - Progress dots at bottom
 * - "Skip" button top-right for users who want to explore on their own
 * - Final step has "Got it" CTA
 *
 * To reset the tour (useful in dev), remove key `super-studio-onboarding-v1`
 * from localStorage.
 */

import React, { useEffect, useState, useCallback } from "react";
import { X, ArrowLeft, ArrowRight } from "lucide-react";

const STORAGE_KEY = "super-studio-onboarding-v1";

type Step = {
  title: string;
  body: string;
  accent?: string; // route name to show in header
};

const STEPS: Step[] = [
  {
    title: "Welcome to Super Studio",
    body: "One app for designing, refining, and budgeting interior spaces. Five routes, one unified workflow.",
  },
  {
    title: "Viewer — your 3D canvas",
    accent: "Viewer",
    body: "The home tab shows your apartment in 3D. Click furniture to select, drag to move, R to rotate. The Health panel on the right gives ambient validation as you work.",
  },
  {
    title: "Generate — text to 3D room",
    accent: "Generate",
    body: "Describe a room in plain English and watch the AI build it piece by piece. Once done, you can open the result in the Viewer or refine it in Studio.",
  },
  {
    title: "Studio — iterative refinement",
    accent: "Studio",
    body: "The full Room Director workspace. Three tabs (Generate/Arrange/Room) and eight advanced panels for critique, what-if, color correction, and more. Your Viewer scene follows you into Studio automatically — use '← Save to viewer' to send changes back when you're done.",
  },
  {
    title: "Planner + Budget — plan and ship",
    accent: "Planner · Budget",
    body: "Planner gives you requirements-aware arrangements and a Health validator. Budget optimizes a furniture basket against a 91k-piece catalog. Press 1–5 anytime to switch routes, ⌘S to save from anywhere.",
  },
];

export function OnboardingTour() {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);

  // On mount, check localStorage
  useEffect(() => {
    try {
      const done = localStorage.getItem(STORAGE_KEY);
      if (!done) setOpen(true);
    } catch {
      // localStorage may be disabled
    }
  }, []);

  const dismiss = useCallback(() => {
    try {
      localStorage.setItem(STORAGE_KEY, "1");
    } catch {
      // fine
    }
    setOpen(false);
  }, []);

  const next = useCallback(() => {
    if (step < STEPS.length - 1) {
      setStep((s) => s + 1);
    } else {
      dismiss();
    }
  }, [step, dismiss]);

  const prev = useCallback(() => {
    setStep((s) => Math.max(0, s - 1));
  }, []);

  // Keyboard nav
  useEffect(() => {
    if (!open) return;
    const handle = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        dismiss();
      } else if (e.key === "ArrowRight" || e.key === "Enter") {
        e.preventDefault();
        next();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        prev();
      }
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [open, next, prev, dismiss]);

  if (!open) return null;

  const current = STEPS[step];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1000,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "rgba(61, 47, 34, 0.35)",
        backdropFilter: "blur(2px)",
        padding: 20,
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) dismiss();
      }}
    >
      <div
        style={{
          background: "#FDF8F3",
          border: "1px solid #E8DDD0",
          borderRadius: 8,
          boxShadow: "0 4px 20px rgba(61,47,34,0.15)",
          width: "100%",
          maxWidth: 440,
          padding: 24,
          color: "#5C4A3A",
        }}
      >
        {/* Header */}
        <div className="flex items-start justify-between" style={{ marginBottom: 14 }}>
          <div style={{ fontSize: 10, textTransform: "uppercase", letterSpacing: "0.08em", color: "#ADA093" }}>
            {current.accent ?? `Step ${step + 1} of ${STEPS.length}`}
          </div>
          <button
            type="button"
            onClick={dismiss}
            aria-label="Skip tour"
            style={{
              background: "transparent",
              border: "none",
              cursor: "pointer",
              color: "#ADA093",
              padding: 2,
            }}
          >
            <X size={14} />
          </button>
        </div>

        {/* Content */}
        <h2
          id="onboarding-title"
          style={{ fontSize: 16, fontWeight: 600, margin: 0, marginBottom: 10 }}
        >
          {current.title}
        </h2>
        <p style={{ fontSize: 12, lineHeight: 1.55, color: "#5C4A3A", margin: 0, marginBottom: 22 }}>
          {current.body}
        </p>

        {/* Progress + nav */}
        <div className="flex items-center justify-between">
          <div className="flex gap-1.5">
            {STEPS.map((_, i) => (
              <span
                key={i}
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: "50%",
                  background: i === step ? "#C4915A" : "#E8DDD0",
                  transition: "background 120ms",
                }}
              />
            ))}
          </div>

          <div className="flex items-center gap-2">
            {step > 0 && (
              <button
                type="button"
                onClick={prev}
                className="flex items-center gap-1 rounded border px-2.5 py-1 text-xs font-medium"
                style={{
                  borderColor: "#E8DDD0",
                  background: "white",
                  color: "#5C4A3A",
                }}
              >
                <ArrowLeft size={12} /> Back
              </button>
            )}
            <button
              type="button"
              onClick={next}
              className="flex items-center gap-1 rounded px-3 py-1 text-xs font-medium"
              style={{
                background: "#C4915A",
                color: "#FDF8F3",
              }}
            >
              {step === STEPS.length - 1 ? "Got it" : "Next"}
              {step < STEPS.length - 1 && <ArrowRight size={12} />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Programmatic reset — useful for a "Show tour again" button in settings. */
export function resetOnboarding(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // fine
  }
}
