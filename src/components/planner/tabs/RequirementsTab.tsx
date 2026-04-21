"use client";

import { usePlannerStore } from "@/lib/store/planner-store";
import { PRESETS, findPreset } from "@/lib/presets";
import {
  MUST_INCLUDE_CATEGORIES,
  OPTIONAL_INCLUDE_CATEGORIES,
  type BedAgainstWall,
} from "@/lib/store/requirements-slice";

// Inches <-> cm for the walkway slider (UI shows both).
function cmToInches(cm: number): number {
  return Math.round(cm / 2.54);
}

export function RequirementsTab() {
  const presetName = usePlannerStore((s) => s.presetName);
  const mustInclude = usePlannerStore((s) => s.mustInclude);
  const optionalInclude = usePlannerStore((s) => s.optionalInclude);
  const walkwayMinCm = usePlannerStore((s) => s.walkwayMinCm);
  const doorClearance = usePlannerStore((s) => s.doorClearance);
  const windowAccess = usePlannerStore((s) => s.windowAccess);
  const bedAgainstWall = usePlannerStore((s) => s.bedAgainstWall);
  const flowVsStorage = usePlannerStore((s) => s.flowVsStorage);
  const opennessVsCozy = usePlannerStore((s) => s.opennessVsCozy);

  const setPreset = usePlannerStore((s) => s.setPreset);
  const setMustInclude = usePlannerStore((s) => s.setMustInclude);
  const setOptionalInclude = usePlannerStore((s) => s.setOptionalInclude);
  const setWalkwayMinCm = usePlannerStore((s) => s.setWalkwayMinCm);
  const setDoorClearance = usePlannerStore((s) => s.setDoorClearance);
  const setWindowAccess = usePlannerStore((s) => s.setWindowAccess);
  const setBedAgainstWall = usePlannerStore((s) => s.setBedAgainstWall);
  const setFlowVsStorage = usePlannerStore((s) => s.setFlowVsStorage);
  const setOpennessVsCozy = usePlannerStore((s) => s.setOpennessVsCozy);
  const hydrateRequirements = usePlannerStore((s) => s.hydrateRequirements);
  const resetRequirements = usePlannerStore((s) => s.resetRequirements);

  const handleApplyPreset = (presetId: string) => {
    const preset = findPreset(presetId);
    if (!preset) return;
    hydrateRequirements({ presetName: presetId, ...preset.values });
  };

  return (
    <div className="flex h-full flex-col">
      <div
        className="panel-scroll flex-1 overflow-y-auto"
        style={{ padding: "12px 14px" }}
      >
        {/* Presets */}
        <Section title="Presets">
          <div className="flex flex-wrap gap-1">
            {PRESETS.map((p) => {
              const active = presetName === p.id;
              return (
                <button
                  key={p.id}
                  onClick={() => handleApplyPreset(p.id)}
                  className="no-focus-ring rounded"
                  title={p.description}
                  style={{
                    padding: "4px 8px",
                    fontSize: 10,
                    fontWeight: 500,
                    color: active ? "#FDF8F3" : "#5C4A3A",
                    background: active ? "#e7551a" : "#F5ECE2",
                    border: "1px solid",
                    borderColor: active ? "#e7551a" : "#E8DDD0",
                    cursor: "pointer",
                  }}
                >
                  {p.name}
                </button>
              );
            })}
          </div>
          {presetName === null && (
            <div
              style={{
                marginTop: 6,
                fontSize: 10,
                color: "#ADA093",
                fontStyle: "italic",
              }}
            >
              Custom (preset cleared by your edits)
            </div>
          )}
        </Section>

        {/* Must include */}
        <Section title="Must include">
          {MUST_INCLUDE_CATEGORIES.map((key) => (
            <SwitchRow
              key={key}
              label={capitalize(key)}
              checked={!!mustInclude[key]}
              onChange={(v) => setMustInclude(key, v)}
            />
          ))}
          <div
            style={{
              marginTop: 8,
              marginBottom: 4,
              fontSize: 9,
              color: "#ADA093",
              textTransform: "uppercase",
              letterSpacing: "0.05em",
            }}
          >
            Optional
          </div>
          {OPTIONAL_INCLUDE_CATEGORIES.map((key) => (
            <SwitchRow
              key={key}
              label={capitalize(key)}
              checked={!!optionalInclude[key]}
              onChange={(v) => setOptionalInclude(key, v)}
            />
          ))}
        </Section>

        {/* Rules */}
        <Section title="Rules">
          <div style={{ marginBottom: 10 }}>
            <div
              className="flex items-baseline justify-between"
              style={{ marginBottom: 4 }}
            >
              <span style={{ fontSize: 11, color: "#5C4A3A" }}>
                Walkway minimum
              </span>
              <span
                className="font-mono"
                style={{
                  fontSize: 11,
                  color: "#e7551a",
                  fontWeight: 500,
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {walkwayMinCm} cm · {cmToInches(walkwayMinCm)}″
              </span>
            </div>
            <input
              type="range"
              min={60}
              max={120}
              step={5}
              value={walkwayMinCm}
              onChange={(e) => setWalkwayMinCm(Number(e.target.value))}
              className="no-focus-ring"
              style={{
                width: "100%",
                accentColor: "#e7551a",
                cursor: "pointer",
              }}
            />
            <div
              className="flex justify-between"
              style={{ marginTop: 2, fontSize: 9, color: "#ADA093" }}
            >
              <span>60 cm</span>
              <span>120 cm</span>
            </div>
          </div>

          <SwitchRow
            label="Door clearance"
            checked={doorClearance}
            onChange={setDoorClearance}
          />
          <SwitchRow
            label="Window access"
            checked={windowAccess}
            onChange={setWindowAccess}
          />

          <div
            className="flex items-center justify-between"
            style={{ padding: "4px 0" }}
          >
            <span style={{ fontSize: 11, color: "#5C4A3A" }}>
              Bed against wall
            </span>
            <select
              value={bedAgainstWall}
              onChange={(e) =>
                setBedAgainstWall(e.target.value as BedAgainstWall)
              }
              className="no-focus-ring"
              style={{
                fontSize: 11,
                color: "#5C4A3A",
                background: "#FDF8F3",
                border: "1px solid #E8DDD0",
                borderRadius: 4,
                padding: "2px 6px",
                fontFamily: "inherit",
              }}
            >
              <option value="prefer">Prefer</option>
              <option value="required">Required</option>
              <option value="off">Off</option>
            </select>
          </div>
        </Section>

        {/* Priorities */}
        <Section title="Priorities">
          <PrioritySlider
            leftLabel="Flow"
            rightLabel="Storage"
            value={flowVsStorage}
            onChange={setFlowVsStorage}
          />
          <PrioritySlider
            leftLabel="Open"
            rightLabel="Cozy"
            value={opennessVsCozy}
            onChange={setOpennessVsCozy}
          />
          <div
            style={{
              marginTop: 6,
              fontSize: 10,
              color: "#ADA093",
              lineHeight: 1.5,
            }}
          >
            Priorities re-weight the overall score in the Health tab.
          </div>
        </Section>

        {/* Reset */}
        <div style={{ marginTop: 8 }}>
          <button
            onClick={() => resetRequirements()}
            className="no-focus-ring rounded"
            style={{
              padding: "4px 10px",
              fontSize: 10,
              fontWeight: 500,
              color: "#ADA093",
              background: "transparent",
              border: "1px solid #E8DDD0",
              cursor: "pointer",
            }}
          >
            Reset to defaults
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Subcomponents ────────────────────────────────────────────────────

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div
      style={{
        marginBottom: 18,
        paddingBottom: 14,
        borderBottom: "1px solid #E8DDD0",
      }}
    >
      <div
        style={{
          fontSize: 10,
          color: "#ADA093",
          textTransform: "uppercase",
          letterSpacing: "0.05em",
          marginBottom: 8,
          fontWeight: 600,
        }}
      >
        {title}
      </div>
      {children}
    </div>
  );
}

function SwitchRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label
      className="flex items-center justify-between"
      style={{ padding: "4px 0", cursor: "pointer" }}
    >
      <span style={{ fontSize: 11, color: "#5C4A3A" }}>{label}</span>
      <button
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className="no-focus-ring"
        style={{
          width: 28,
          height: 16,
          borderRadius: 8,
          background: checked ? "#e7551a" : "#E8DDD0",
          border: "none",
          position: "relative",
          cursor: "pointer",
          transition: "background 0.15s",
        }}
      >
        <span
          style={{
            position: "absolute",
            top: 2,
            left: checked ? 14 : 2,
            width: 12,
            height: 12,
            borderRadius: "50%",
            background: "#FDF8F3",
            transition: "left 0.15s",
          }}
        />
      </button>
    </label>
  );
}

function PrioritySlider({
  leftLabel,
  rightLabel,
  value,
  onChange,
}: {
  leftLabel: string;
  rightLabel: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <div style={{ marginBottom: 10 }}>
      <div
        className="flex justify-between"
        style={{ fontSize: 10, color: "#5C4A3A", marginBottom: 2 }}
      >
        <span style={{ fontWeight: value < 50 ? 600 : 400 }}>{leftLabel}</span>
        <span style={{ fontWeight: value > 50 ? 600 : 400 }}>{rightLabel}</span>
      </div>
      <input
        type="range"
        min={0}
        max={100}
        step={5}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="no-focus-ring"
        style={{
          width: "100%",
          accentColor: "#e7551a",
          cursor: "pointer",
        }}
      />
    </div>
  );
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
