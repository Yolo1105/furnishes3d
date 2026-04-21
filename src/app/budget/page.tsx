"use client";

import { BudgetShell } from "@/components/budget/BudgetShell";
import { RouteErrorBoundary } from "@/components/shared/RouteErrorBoundary";

export default function BudgetPage() {
  return (
    <RouteErrorBoundary routeName="Budget">
      <main className="h-full w-full overflow-hidden">
        <BudgetShell />
      </main>
    </RouteErrorBoundary>
  );
}
