"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";
import { Sparkles, Send, X, Check, XCircle } from "lucide-react";
import { toast } from "sonner";
import { buildSceneContext, validateActions } from "@/lib/ai/validate";
import type { AIAction, AIResponse } from "@/lib/ai/schema";

export function AIPanel() {
  const open = useStore((s) => s.aiPanelOpen);
  const setOpen = useStore((s) => s.setAiPanelOpen);
  const messages = useStore((s) => s.aiChatMessages);
  const pushMessage = useStore((s) => s.pushChatMessage);
  const pending = useStore((s) => s.aiPendingPlan);
  const setPending = useStore((s) => s.setPendingPlan);
  const furniture = useStore((s) => s.furniture);
  const selectedId = useStore((s) => s.selectedId);
  const roomMeta = useStore((s) => s.roomMeta);
  const updateFurniture = useStore((s) => s.updateFurniture);
  const removeFurniture = useStore((s) => s.removeFurniture);
  const duplicateFurniture = useStore((s) => s.duplicateFurniture);
  const pushSnapshot = useStore((s) => s.pushSnapshot);

  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);

  const send = async () => {
    if (!input.trim() || sending) return;
    const userText = input.trim();
    setInput("");
    pushMessage({ role: "user", content: userText, timestamp: Date.now() });
    setSending(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: userText,
          context: buildSceneContext(furniture, selectedId, roomMeta),
          history: messages.slice(-6),
        }),
      });
      if (!res.ok) {
        toast.error(`HTTP ${res.status}`);
        return;
      }
      const data: AIResponse = await res.json();
      const { valid, rejected } = validateActions(data.actions, furniture);
      pushMessage({ role: "assistant", content: data.reply, timestamp: Date.now() });
      if (valid.length > 0) {
        setPending({ reply: data.reply, actions: valid });
        if (rejected.length) toast.warning(`Skipped ${rejected.length} invalid action(s)`);
      }
    } catch (e) {
      toast.error(`Request failed: ${(e as Error).message}`);
    } finally {
      setSending(false);
    }
  };

  const accept = () => {
    if (!pending) return;
    pushSnapshot();
    // Fix #18: use updateFurniture which has wrapper sync + collision awareness
    for (const a of pending.actions as AIAction[]) {
      if (a.type === "move") updateFurniture(a.id, { x: a.x, z: a.z });
      else if (a.type === "rotate") updateFurniture(a.id, { rotation: a.rotation });
      else if (a.type === "delete") removeFurniture(a.id);
      else if (a.type === "duplicate") duplicateFurniture(a.id);
      else if (a.type === "setVisibility") updateFurniture(a.id, { visible: a.visible });
    }
    toast.success(`Applied ${pending.actions.length} action(s)`);
    setPending(null);
  };

  if (!open) {
    return (
      <button onClick={() => setOpen(true)}
        className="no-focus-ring absolute bottom-4 right-4 flex h-10 w-10 items-center justify-center rounded-full shadow-lg transition hover:scale-105"
        style={{ background: "#e7551a", color: "#fff" }}>
        <Sparkles className="h-5 w-5" />
      </button>
    );
  }

  return (
    <div className="absolute bottom-4 right-4 flex w-80 flex-col rounded-xl border shadow-xl"
      style={{ background: "#FDF8F3", borderColor: "#E8DDD0", maxHeight: 480 }}>
      <div className="flex items-center justify-between border-b px-3 py-2" style={{ borderColor: "#E8DDD0" }}>
        <span className="flex items-center gap-1.5 text-[11px] font-semibold" style={{ color: "#5C4A3A" }}>
          <Sparkles className="h-3 w-3" style={{ color: "#e7551a" }} /> AI Assistant
        </span>
        <button onClick={() => setOpen(false)} className="no-focus-ring rounded p-1 hover:bg-[#F5ECE2]" style={{ color: "#ADA093" }}>
          <X className="h-3 w-3" />
        </button>
      </div>

      <div className="panel-scroll flex-1 overflow-y-auto px-3 py-2 space-y-2" style={{ minHeight: 120, maxHeight: 300 }}>
        {messages.map((m, i) => (
          <div key={i} className={`text-[11px] ${m.role === "user" ? "text-right" : ""}`}>
            <span className="inline-block rounded-lg px-2 py-1"
              style={{
                background: m.role === "user" ? "#e7551a" : "#F5ECE2",
                color: m.role === "user" ? "#fff" : "#5C4A3A",
                maxWidth: "85%",
              }}>
              {m.content}
            </span>
          </div>
        ))}
        {pending && (
          <div className="rounded-lg border p-2" style={{ borderColor: "#e7551a", background: "#FFF5ED" }}>
            <div className="mb-1 text-[10px] font-semibold" style={{ color: "#e7551a" }}>
              Proposed {pending.actions.length} action(s)
            </div>
            <ul className="mb-2 text-[10px]" style={{ color: "#5C4A3A" }}>
              {pending.actions.slice(0, 5).map((a: any, i: number) => (
                <li key={i} className="font-mono">
                  • {a.type} {a.id}{a.type === "move" ? ` → (${a.x?.toFixed(1)},${a.z?.toFixed(1)})` : ""}
                </li>
              ))}
            </ul>
            <div className="flex gap-2">
              <button onClick={accept}
                className="no-focus-ring flex flex-1 items-center justify-center gap-1 rounded-md px-3 py-1.5 transition"
                style={{ background: "transparent", border: "1px solid #e7551a", color: "#e7551a", fontSize: 11, fontWeight: 500, cursor: "pointer" }}>
                <Check className="h-3 w-3" /> Accept
              </button>
              <button onClick={() => setPending(null)}
                className="no-focus-ring flex flex-1 items-center justify-center gap-1 rounded-md px-3 py-1.5 transition"
                style={{ background: "transparent", border: "1px solid #E8DDD0", color: "#5C4A3A", fontSize: 11, fontWeight: 500, cursor: "pointer" }}>
                <XCircle className="h-3 w-3" /> Reject
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 border-t px-3 py-2" style={{ borderColor: "#E8DDD0" }}>
        <input value={input} onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && send()}
          placeholder="sofa against back wall, table in center…"
          className="no-focus-ring flex-1 rounded border px-2 py-1.5 text-[11px]"
          style={{ borderColor: "#E8DDD0", background: "#fff", color: "#5C4A3A" }} />
        <button onClick={send} disabled={sending}
          className="no-focus-ring rounded p-1.5 transition disabled:opacity-40"
          style={{ background: "#e7551a", color: "#fff", cursor: "pointer" }}>
          <Send className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}
