"use client";

import { useState, useEffect } from "react";
import { X, ChevronRight, ChevronLeft, MousePointer, Move, RotateCw, Palette, Footprints, Play } from "lucide-react";

const STEPS = [
  { title: "Select Items", icon: <MousePointer className="h-5 w-5" />,
    desc: "Click any furniture item in the 3D view or the sidebar list to select it. A blue wireframe outline will appear around the selected item." },
  { title: "Move Furniture", icon: <Move className="h-5 w-5" />,
    desc: "Drag the red/green arrows on the selected item to reposition it. You can also drag items directly on the 2D floor plan at the bottom of the sidebar." },
  { title: "Rotate Items", icon: <RotateCw className="h-5 w-5" />,
    desc: "Press R to rotate the selected item by 90°, or drag the cyan rotation ring around it. The 2D plan updates in real-time." },
  { title: "Customize Materials", icon: <Palette className="h-5 w-5" />,
    desc: "With an item selected, use the material swatches in the right panel to change its appearance. Choose from wood, fabric, metal, marble, and leather finishes." },
  { title: "Walk Mode", icon: <Footprints className="h-5 w-5" />,
    desc: "Click \"Walk\" in the sidebar to explore your design in first person. Use WASD to move and mouse to look around. Press Escape to exit." },
  { title: "Guided Tour", icon: <Play className="h-5 w-5" />,
    desc: "Click \"Start Walk Tour\" for an automated camera tour through your apartment — entrance to rooms and back. Use the playback bar to control speed." },
];

const STORAGE_KEY = "interior-studio-tutorial-seen";

let _forceShow: (() => void) | null = null;
export function showTutorialModal() { _forceShow?.(); }

export function TutorialModal() {
  const [visible, setVisible] = useState(false);
  const [step, setStep] = useState(0);

  useEffect(() => {
    _forceShow = () => { setStep(0); setVisible(true); };
    if (typeof window === "undefined") return;
    if (!localStorage.getItem(STORAGE_KEY)) setVisible(true);
    return () => { _forceShow = null; };
  }, []);

  const dismiss = () => { setVisible(false); localStorage.setItem(STORAGE_KEY, "1"); };

  if (!visible) return null;
  const s = STEPS[step];

  return (
    <>
      <div className="fixed inset-0 z-[100] bg-black/40" onClick={dismiss} />
      <div className="fixed left-1/2 top-1/2 z-[101] w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-xl border shadow-2xl"
        style={{ background: "#FDF8F3", borderColor: "#E8DDD0" }}>
        <div className="flex items-center justify-between border-b px-5 py-3" style={{ borderColor: "#E8DDD0" }}>
          <span style={{ fontSize: 14, fontWeight: 600, color: "#5C4A3A" }}>Welcome to Interior Studio</span>
          <button onClick={dismiss} className="no-focus-ring rounded p-1 hover:bg-[#F5ECE2]" style={{ color: "#ADA093" }}>
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="px-5 py-5">
          <div className="mb-4 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg" style={{ background: "#FFF5ED", color: "#e7551a" }}>
              {s.icon}
            </div>
            <div>
              <div style={{ fontSize: 13, fontWeight: 600, color: "#5C4A3A" }}>{s.title}</div>
              <div style={{ fontSize: 10, color: "#ADA093" }}>Step {step + 1} of {STEPS.length}</div>
            </div>
          </div>
          <p style={{ fontSize: 12, color: "#5C4A3A", lineHeight: 1.6 }}>{s.desc}</p>
        </div>
        <div className="flex items-center justify-between border-t px-5 py-3" style={{ borderColor: "#E8DDD0" }}>
          <div className="flex gap-1">
            {STEPS.map((_, i) => (
              <div key={i} style={{ width: 8, height: 8, borderRadius: "50%", background: i === step ? "#e7551a" : "#E8DDD0" }} />
            ))}
          </div>
          <div className="flex gap-2">
            {step > 0 && (
              <button onClick={() => setStep(step - 1)} className="no-focus-ring flex items-center gap-1 rounded-md px-3 py-1.5 transition"
                style={{ border: "1px solid #E8DDD0", background: "transparent", color: "#5C4A3A", fontSize: 11, fontWeight: 500, cursor: "pointer" }}>
                <ChevronLeft className="h-3 w-3" /> Back
              </button>
            )}
            {step < STEPS.length - 1 ? (
              <button onClick={() => setStep(step + 1)} className="no-focus-ring flex items-center gap-1 rounded-md px-3 py-1.5 transition"
                style={{ border: "1px solid #e7551a", background: "#e7551a", color: "#fff", fontSize: 11, fontWeight: 500, cursor: "pointer" }}>
                Next <ChevronRight className="h-3 w-3" />
              </button>
            ) : (
              <button onClick={dismiss} className="no-focus-ring rounded-md px-4 py-1.5 transition"
                style={{ background: "#e7551a", color: "#fff", fontSize: 11, fontWeight: 500, cursor: "pointer", border: "none" }}>
                Got it!
              </button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
