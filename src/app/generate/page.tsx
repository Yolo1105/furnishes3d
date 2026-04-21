"use client";

import dynamic from "next/dynamic";
import { PromptComposer } from "@/components/generate/PromptComposer";
import { RouteErrorBoundary } from "@/components/shared/RouteErrorBoundary";

// Preview canvas loads dynamically (WebGL only works client-side).
const GeneratePreview = dynamic(
  () =>
    import("@/components/generate/GeneratePreview").then((m) => ({
      default: m.GeneratePreview,
    })),
  { ssr: false }
);

export default function GeneratePage() {
  return (
    <RouteErrorBoundary routeName="Generate">
      <main className="flex h-full w-full overflow-hidden">
        {/* Left rail: prompt + controls */}
        <aside className="h-full w-80 flex-shrink-0 overflow-y-auto border-r border-[#E8DDD0] bg-[#FDF8F3]">
          <div className="border-b border-[#E8DDD0] px-4 py-3">
            <a href="/" className="text-[11px] text-[#8A7461] hover:text-[#5C4A3A]">
              ← Back to viewer
            </a>
            <h1 className="mt-1 text-sm font-medium text-[#5C4A3A]">Generate</h1>
          </div>
          <PromptComposer />
        </aside>

        {/* Right: live 3D preview */}
        <div className="flex-1">
          <GeneratePreview />
        </div>
      </main>
    </RouteErrorBoundary>
  );
}
