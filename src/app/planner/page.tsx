"use client";
import dynamic from "next/dynamic";
import { RouteErrorBoundary } from "@/components/shared/RouteErrorBoundary";

const PlannerShell = dynamic(
  () =>
    import("@/components/planner/PlannerShell").then((m) => ({
      default: m.PlannerShell,
    })),
  { ssr: false }
);

export default function PlannerPage() {
  return (
    <RouteErrorBoundary routeName="Planner">
      <main className="relative h-full w-full">
        <PlannerShell />
      </main>
    </RouteErrorBoundary>
  );
}
