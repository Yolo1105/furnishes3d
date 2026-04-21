"use client";

/**
 * ViewerWelcomeCard — a contextual welcome for truly-new users.
 *
 * Shown when:
 *   - No project is currently loaded (currentProjectId is null)
 *   - No projects exist in IDB yet
 *   - The user hasn't dismissed this welcome before
 *
 * Design: floating card in the center of the viewer, with 3 clear "start here"
 * paths (Generate / Plan / Continue). The viewer still renders behind so the
 * user sees the 3D canvas — the card is the "what to do next" signpost.
 *
 * Dismissed state persists to localStorage so returning users don't see it.
 */

import React, { useEffect, useState } from "react";
import { Wand2, ListChecks, ArrowRight, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { listProjects } from "@/lib/projects/projectStore";

const DISMISS_KEY = "super-studio-welcome-dismissed-v1";

export function ViewerWelcomeCard() {
  const [show, setShow] = useState(false);
  const currentProjectId = useStore((s) => s.currentProjectId);
  const furnitureCount = useStore((s) => s.furniture.length);

  useEffect(() => {
    let cancelled = false;

    async function check() {
      // Never show if a project is loaded or scene has custom furniture
      if (currentProjectId || furnitureCount > 0) {
        setShow(false);
        return;
      }

      // User explicitly dismissed
      try {
        if (localStorage.getItem(DISMISS_KEY)) {
          setShow(false);
          return;
        }
      } catch {
        // fine
      }

      // Only show if they have no saved projects either
      try {
        const projects = await listProjects();
        if (!cancelled) setShow(projects.length === 0);
      } catch {
        if (!cancelled) setShow(true); // Err on showing
      }
    }

    check();
    return () => {
      cancelled = true;
    };
  }, [currentProjectId, furnitureCount]);

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // fine
    }
    setShow(false);
  };

  if (!show) return null;

  return (
    <div
      className="pointer-events-none absolute inset-0 flex items-center justify-center"
      style={{ zIndex: 50 }}
    >
      <div
        className="pointer-events-auto"
        style={{
          background: "rgba(253,248,243,0.96)",
          border: "1px solid #E8DDD0",
          borderRadius: 8,
          boxShadow: "0 4px 20px rgba(61,47,34,0.1)",
          backdropFilter: "blur(4px)",
          padding: 22,
          maxWidth: 380,
          color: "#5C4A3A",
        }}
      >
        <div className="flex items-start justify-between" style={{ marginBottom: 12 }}>
          <div>
            <div
              style={{
                fontSize: 10,
                textTransform: "uppercase",
                letterSpacing: "0.08em",
                color: "#C4915A",
                marginBottom: 4,
              }}
            >
              Super Studio
            </div>
            <h2 style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>
              Design a room in four steps
            </h2>
          </div>
          <button
            type="button"
            onClick={dismiss}
            aria-label="Dismiss welcome"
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

        <p
          style={{
            fontSize: 12,
            lineHeight: 1.55,
            color: "#8A7461",
            margin: 0,
            marginBottom: 16,
          }}
        >
          Generate a room with AI, edit it in 3D, check layout with Health
          validation, and optimize your basket against a 91k-piece catalog.
        </p>

        <div className="flex flex-col gap-1.5">
          <StartOption
            href="/generate"
            icon={<Wand2 size={13} />}
            title="Generate a room with AI"
            subtitle="Describe it in plain language"
          />
          <StartOption
            href="/planner"
            icon={<ListChecks size={13} />}
            title="Plan an arrangement"
            subtitle="Work from the existing apartment"
          />
        </div>

        <div style={{ fontSize: 10, color: "#ADA093", marginTop: 14, textAlign: "center" }}>
          Press <kbd style={{ fontFamily: "ui-monospace, monospace" }}>1–5</kbd>{" "}
          anytime to switch routes ·{" "}
          <kbd style={{ fontFamily: "ui-monospace, monospace" }}>?</kbd> for
          analytics
        </div>
      </div>
    </div>
  );
}

function StartOption({
  href,
  icon,
  title,
  subtitle,
}: {
  href: string;
  icon: React.ReactNode;
  title: string;
  subtitle: string;
}) {
  return (
    <a
      href={href}
      className="flex items-center gap-3 rounded border"
      style={{
        borderColor: "#E8DDD0",
        background: "white",
        padding: "10px 12px",
        textDecoration: "none",
        color: "#5C4A3A",
        transition: "background 120ms",
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.background = "#FDF8F3";
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.background = "white";
      }}
    >
      <div
        style={{
          width: 26,
          height: 26,
          borderRadius: 4,
          background: "#F5ECE2",
          color: "#C4915A",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        {icon}
      </div>
      <div className="flex-1">
        <div style={{ fontSize: 12, fontWeight: 500 }}>{title}</div>
        <div style={{ fontSize: 10, color: "#ADA093", marginTop: 1 }}>
          {subtitle}
        </div>
      </div>
      <ArrowRight size={13} style={{ color: "#ADA093" }} />
    </a>
  );
}
