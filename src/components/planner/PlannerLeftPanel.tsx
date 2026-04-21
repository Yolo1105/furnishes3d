"use client";

import { useState } from "react";
import { KitsTab } from "./tabs/KitsTab";
import { LibraryTab } from "./tabs/LibraryTab";
import { OptionsTab } from "./tabs/OptionsTab";
import { PlacedTab } from "./tabs/PlacedTab";

type LeftTab = "kits" | "library" | "placed" | "options";

const TABS: ReadonlyArray<{ id: LeftTab; label: string }> = [
  { id: "kits", label: "Kits" },
  { id: "library", label: "Library" },
  { id: "placed", label: "Placed" },
  { id: "options", label: "Options" },
];

export function PlannerLeftPanel() {
  const [active, setActive] = useState<LeftTab>("kits");

  return (
    <aside
      className="flex h-full flex-col border-r"
      style={{
        width: 280,
        minWidth: 280,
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
        {active === "kits" && <KitsTab />}
        {active === "library" && <LibraryTab />}
        {active === "placed" && <PlacedTab />}
        {active === "options" && <OptionsTab />}
      </div>
    </aside>
  );
}
