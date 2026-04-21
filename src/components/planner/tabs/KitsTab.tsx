"use client";

import { useState } from "react";
import { Sparkles, ChevronDown, ChevronRight } from "lucide-react";
import { KITS, placeKit, type Kit } from "@/lib/catalog/kits";

export function KitsTab() {
  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div
        className="border-b"
        style={{ padding: "10px 12px", borderColor: "#E8DDD0" }}
      >
        <div
          style={{
            fontSize: 11,
            fontWeight: 500,
            color: "#5C4A3A",
            marginBottom: 2,
          }}
        >
          Starter kits
        </div>
        <div
          style={{ fontSize: 10, color: "#ADA093", lineHeight: 1.5 }}
        >
          One-click bundles. Missing items are skipped based on your catalog.
        </div>
      </div>

      {/* Kit list */}
      <div
        className="panel-scroll flex-1 overflow-y-auto"
        style={{ padding: "8px" }}
      >
        {KITS.map((kit) => (
          <KitCard key={kit.id} kit={kit} />
        ))}
      </div>
    </div>
  );
}

function KitCard({ kit }: { kit: Kit }) {
  const [expanded, setExpanded] = useState(false);
  const [placing, setPlacing] = useState(false);

  const handlePlace = async () => {
    if (placing) return;
    setPlacing(true);
    try {
      await placeKit(kit);
    } finally {
      setPlacing(false);
    }
  };

  return (
    <div
      className="mb-2 rounded border"
      style={{
        borderColor: "#E8DDD0",
        background: "#FFFFFF",
      }}
    >
      {/* Header */}
      <div style={{ padding: "10px 12px" }}>
        <div
          className="flex items-baseline justify-between"
          style={{ marginBottom: 4 }}
        >
          <span
            style={{ fontSize: 12, fontWeight: 600, color: "#5C4A3A" }}
          >
            {kit.name}
          </span>
          <span
            className="font-mono"
            style={{
              fontSize: 10,
              color: "#e7551a",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            ${kit.priceMin.toLocaleString()}–${kit.priceMax.toLocaleString()}
          </span>
        </div>
        <div
          style={{
            fontSize: 10,
            color: "#ADA093",
            lineHeight: 1.5,
            marginBottom: 8,
          }}
        >
          {kit.description}
        </div>

        {/* Actions */}
        <div className="flex gap-1.5">
          <button
            onClick={handlePlace}
            disabled={placing}
            className="no-focus-ring flex flex-1 items-center justify-center gap-1.5 rounded transition"
            style={{
              padding: "6px 10px",
              fontSize: 11,
              fontWeight: 500,
              background: placing ? "#F5ECE2" : "#e7551a",
              color: placing ? "#ADA093" : "#FDF8F3",
              border: "1px solid",
              borderColor: placing ? "#E8DDD0" : "#e7551a",
              cursor: placing ? "wait" : "pointer",
            }}
          >
            <Sparkles className="h-3 w-3" />
            {placing ? "Placing…" : "Place kit"}
          </button>
          <button
            onClick={() => setExpanded((e) => !e)}
            className="no-focus-ring flex items-center gap-1 rounded hover:bg-[#F5ECE2]"
            style={{
              padding: "6px 10px",
              fontSize: 11,
              fontWeight: 500,
              color: "#5C4A3A",
              background: "transparent",
              border: "1px solid #E8DDD0",
              cursor: "pointer",
            }}
          >
            {expanded ? (
              <ChevronDown className="h-3 w-3" />
            ) : (
              <ChevronRight className="h-3 w-3" />
            )}
            {kit.slots.length} items
          </button>
        </div>
      </div>

      {/* Slot preview */}
      {expanded && (
        <div
          className="border-t"
          style={{
            borderColor: "#E8DDD0",
            padding: "8px 12px",
            background: "#FDF8F3",
          }}
        >
          {kit.slots.map((slot, i) => (
            <div
              key={i}
              className="flex items-center gap-1.5"
              style={{ padding: "2px 0" }}
            >
              <span
                style={{
                  width: 4,
                  height: 4,
                  borderRadius: "50%",
                  background: "#e7551a",
                  flexShrink: 0,
                }}
              />
              <span
                style={{
                  fontSize: 10,
                  color: "#5C4A3A",
                  lineHeight: 1.5,
                }}
              >
                {slot.hint}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
