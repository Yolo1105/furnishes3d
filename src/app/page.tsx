"use client";
import dynamic from "next/dynamic";
import { RouteErrorBoundary } from "@/components/shared/RouteErrorBoundary";

const InteriorViewer = dynamic(
  () => import("@/components/viewer/InteriorViewer"),
  { ssr: false }
);

export default function Home() {
  return (
    <RouteErrorBoundary routeName="Viewer">
      <main className="relative h-full w-full">
        <InteriorViewer />
      </main>
    </RouteErrorBoundary>
  );
}
