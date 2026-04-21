"use client";

import { useState } from "react";
import { ExplainTab } from "./tabs/ExplainTab";
import { HealthTab } from "./tabs/HealthTab";
import { InspectTab } from "./tabs/InspectTab";
import { RequirementsTab } from "./tabs/RequirementsTab";

type RightTab = "requirements" | "health" | "inspect" | "explain";

const TABS: ReadonlyArray<{ id: RightTab; label: string }> = [
  { id: "requirements", label: "Requirements" },
  { id: "health", label: "Health" },
  { id: "inspect", label: "Inspect" },
  { id: "explain", label: "Explain" },
];

export function PlannerRightPanel() {
  const [active, setActive] = useState<RightTab>("health");

  return (
    <aside
      className="flex h-full flex-col border-l"
      style={{
        width: 320,
        minWidth: 320,
        background: "#FDF8F3",
        borderColor: "#E8DDD0",
      }}
    >
      {/* Tab strip */}
      <div className="flex border-b" style={{ borderColor: "#E8DDD0" }}>
        {TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActive(tab.id)}
            className="no-focus-ring flex-1 transition-colors"
            style={{
              padding: "10px 4px",
              fontSize: 11,
              fontWeight: 500,
              color: active === tab.id ? "#5C4A3A" : "#ADA093",
              background: "transparent",
              border: "none",
              borderBottom:
                active === tab.id
                  ? "2px solid #e7551a"
                  : "2px solid transparent",
              cursor: "pointer",
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Active tab body */}
      <div className="panel-scroll flex-1 overflow-hidden">
        {active === "requirements" && <RequirementsTab />}
        {active === "health" && <HealthTab />}
        {active === "inspect" && <InspectTab />}
        {active === "explain" && <ExplainTab />}
      </div>
    </aside>
  );
}
