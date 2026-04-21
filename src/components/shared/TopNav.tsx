"use client";

/**
 * TopNav — global navigation bar shown on all routes.
 *
 * Four tabs: Viewer, Generate, Planner, Budget.
 * Keyboard shortcuts: 1, 2, 3, 4 switch routes (when no input focused).
 *
 * Occupies 40px at the top; each route's main content is responsible for
 * laying out under it (we use position:fixed so the bar doesn't push
 * content down on pages that need full viewport like the viewer canvas).
 */

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { Home, Wand2, Sparkles, ListChecks, DollarSign, FolderOpen } from "lucide-react";
import { SaveStateIndicator } from "@/components/shared/SaveStateIndicator";
import { useProjectDrawer } from "@/components/shared/ProjectDrawerProvider";

const NAV_ITEMS = [
  { path: "/",         label: "Viewer",   Icon: Home,       key: "1" },
  { path: "/generate", label: "Generate", Icon: Wand2,      key: "2" },
  { path: "/studio",   label: "Studio",   Icon: Sparkles,   key: "3" },
  { path: "/planner",  label: "Planner",  Icon: ListChecks, key: "4" },
  { path: "/budget",   label: "Budget",   Icon: DollarSign, key: "5" },
] as const;

export function TopNav() {
  const pathname = usePathname();
  const router = useRouter();

  // Track page_view on route changes
  useEffect(() => {
    if (!pathname) return;
    import("@/lib/telemetry").then(({ track }) => {
      track({ name: "page_view", props: { route: pathname } });
    });
  }, [pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Ignore when the user is typing in an input or editor
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const tag = target.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target.isContentEditable
      ) return;

      // Ignore if a modifier is held other than Shift (preserve user shortcuts)
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const item = NAV_ITEMS.find((n) => n.key === e.key);
      if (item) {
        e.preventDefault();
        router.push(item.path);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);

  return (
    <nav
      className="fixed inset-x-0 top-0 z-50 flex items-center gap-0.5 border-b px-2"
      style={{
        height: 40,
        background: "#FDF8F3",
        borderColor: "#E8DDD0",
        fontSize: 12,
        color: "#5C4A3A",
      }}
    >
      <div
        className="mr-3 flex items-center gap-1.5 px-2 font-medium"
        style={{ color: "#8A7461" }}
      >
        <span
          className="inline-block rounded-full"
          style={{
            width: 8,
            height: 8,
            background: "linear-gradient(135deg, #C4915A, #E0A845)",
          }}
        />
        <span>Super Studio</span>
      </div>

      <ProjectsButton />

      {NAV_ITEMS.map(({ path, label, Icon, key }) => {
        const active = pathname === path;
        return (
          <Link
            key={path}
            href={path}
            className="flex items-center gap-1.5 rounded px-2.5 py-1.5 transition-colors"
            style={{
              background: active ? "#F0E1CD" : "transparent",
              color: active ? "#5C4A3A" : "#8A7461",
              fontWeight: active ? 500 : 400,
            }}
          >
            <Icon style={{ width: 13, height: 13 }} />
            <span>{label}</span>
            <span
              className="ml-1 rounded"
              style={{
                background: active ? "rgba(196,145,90,0.2)" : "rgba(173,160,147,0.15)",
                fontSize: 10,
                padding: "0 4px",
                color: active ? "#5C4A3A" : "#ADA093",
                fontFamily: "ui-monospace, monospace",
              }}
            >
              {key}
            </span>
          </Link>
        );
      })}

      <div className="ml-auto flex items-center gap-3 pr-2">
        <SaveStateIndicator />
        <BridgeButton pathname={pathname} router={router} />
        <KeyHint />
      </div>
    </nav>
  );
}

/** Context-aware bridge button shown in TopNav.
 *  On /, /planner, or /generate: "Open in Studio →"
 *  On /studio: "Save back to viewer ←"
 *  Hidden on /budget (budget doesn't have scene state).
 */
function BridgeButton({
  pathname,
  router,
}: {
  pathname: string | null;
  router: ReturnType<typeof useRouter>;
}) {
  const handleOpenInStudio = async () => {
    const { openInStudio } = await import("@/lib/bridge/sceneBridge");
    const { toast } = await import("sonner");
    if (openInStudio()) {
      toast.success("Scene sent to Studio");
      router.push("/studio");
    } else {
      toast.info("Nothing to send — load or generate a scene first");
    }
  };

  const handleSaveBackToViewer = async () => {
    const { saveBackToViewer } = await import("@/lib/bridge/sceneBridge");
    const { toast } = await import("sonner");
    if (saveBackToViewer()) {
      toast.success("Scene saved back to viewer");
      router.push("/");
    } else {
      toast.info("Studio has no scene to send");
    }
  };

  if (pathname === "/budget") return null;

  if (pathname === "/studio") {
    return (
      <button
        type="button"
        onClick={handleSaveBackToViewer}
        className="rounded border px-2 py-1 text-[11px] font-medium"
        style={{
          borderColor: "#C4915A",
          color: "#5C4A3A",
          background: "white",
        }}
      >
        ← Save to viewer
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleOpenInStudio}
      className="rounded border px-2 py-1 text-[11px] font-medium"
      style={{
        borderColor: "#C4915A",
        color: "#5C4A3A",
        background: "white",
      }}
    >
      Open in Studio →
    </button>
  );
}

function KeyHint() {
  return (
    <span style={{ fontSize: 10, color: "#ADA093" }}>
      Press 1–5 to switch
    </span>
  );
}

/** ProjectsButton — opens the global project drawer (⌘O also works). */
function ProjectsButton() {
  const { toggle } = useProjectDrawer();
  return (
    <button
      type="button"
      onClick={toggle}
      className="mr-2 flex items-center gap-1.5 rounded px-2 py-1 text-[11px] font-medium"
      style={{
        background: "transparent",
        color: "#8A7461",
        border: "1px solid #E8DDD0",
      }}
      title="Open projects drawer (⌘O)"
    >
      <FolderOpen style={{ width: 12, height: 12 }} />
      <span>Projects</span>
    </button>
  );
}
