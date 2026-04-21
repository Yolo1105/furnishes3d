"use client";

// When the user lands on /planner?project=<id>, compare against the
// currently-loaded project. If they differ, show a small banner
// nudging them to the viewer's project picker — because the picker
// lives in LeftSidebar (viewer-only), we can't trigger a full load
// from this page without duplicating your load pipeline.
//
// Harmless no-op if there's no query param or the ids match.

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, X } from "lucide-react";
import { useStore } from "@/lib/store";

export function DeepLinkBanner() {
  const currentProjectId = useStore((s) => s.currentProjectId);
  const [queryProjectId, setQueryProjectId] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      const pid = url.searchParams.get("project");
      if (pid) setQueryProjectId(pid);
    } catch {}
  }, []);

  if (!queryProjectId) return null;
  if (dismissed) return null;
  if (currentProjectId === queryProjectId) return null;

  return (
    <div
      className="fixed rounded"
      style={{
        top: 58,
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: 30,
        background: "#FFF5ED",
        border: "1px solid #EAC7A4",
        padding: "6px 10px",
        boxShadow: "0 2px 8px rgba(0,0,0,0.06)",
        display: "flex",
        alignItems: "center",
        gap: 8,
      }}
    >
      <span
        style={{ fontSize: 11, color: "#5C4A3A", fontWeight: 500 }}
      >
        Open project{" "}
        <span className="font-mono" style={{ color: "#8F7F6E" }}>
          {queryProjectId.length > 18
            ? `${queryProjectId.slice(0, 14)}…`
            : queryProjectId}
        </span>
      </span>
      <Link
        href="/"
        className="no-focus-ring flex items-center gap-1 rounded"
        style={{
          padding: "2px 8px",
          fontSize: 10,
          fontWeight: 600,
          color: "#FDF8F3",
          background: "#e7551a",
          border: "1px solid #e7551a",
          textDecoration: "none",
        }}
      >
        Switch in viewer
        <ArrowRight className="h-2.5 w-2.5" />
      </Link>
      <button
        onClick={() => setDismissed(true)}
        className="no-focus-ring rounded hover:bg-[#F5ECE2]"
        title="Dismiss"
        style={{
          padding: 2,
          color: "#ADA093",
          background: "transparent",
          border: "none",
          cursor: "pointer",
        }}
      >
        <X className="h-2.5 w-2.5" />
      </button>
    </div>
  );
}
