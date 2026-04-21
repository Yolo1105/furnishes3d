"use client";

/**
 * /studio route — restores Room Director's original three-tab Studio
 * workspace (Generate / Arrange / Room) inside super-studio.
 *
 * Phase 2 decisions:
 *   - Studio renders under `.director-studio-scope` so its RD-native
 *     UI tokens (primary/card/muted CSS vars) take precedence over
 *     super-studio's cream defaults. This keeps visual fidelity with
 *     Room Director's original look while leaving every other route
 *     untouched.
 *   - StudioPage uses its own `useDirectorSceneStore` (renamed from
 *     RD's `useSceneStore`). This store deliberately coexists with
 *     the main `useStore` — they don't auto-sync. Navigation between
 *     Viewer/Studio is done via the imperative scene bridge (Turn 10).
 *   - The component is dynamically imported to avoid pulling WebGL code
 *     into the initial page bundle; matches the pattern of /generate.
 */

import dynamic from "next/dynamic";
import { RouteErrorBoundary } from "@/components/shared/RouteErrorBoundary";
import { StudioAutoBridge } from "@/components/studio/StudioAutoBridge";

const StudioPage = dynamic(
  () => import("@/components/studio/StudioPage").then((m) => ({ default: m.StudioPage })),
  { ssr: false, loading: () => <StudioLoading /> }
);

function StudioLoading() {
  return (
    <div className="flex h-full w-full items-center justify-center bg-[#FDF8F3]">
      <div className="text-sm text-[#8A7461]">Loading Studio…</div>
    </div>
  );
}

export default function StudioRoutePage() {
  return (
    <RouteErrorBoundary routeName="Studio">
      <div className="director-studio-scope h-full w-full">
        <StudioAutoBridge />
        <StudioPage />
      </div>
    </RouteErrorBoundary>
  );
}
