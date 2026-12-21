"use client";
import React, { useState } from "react";
import { Wifi, WifiOff, Loader2 } from "lucide-react";

export function TestConnectionButton({ serverId }: { serverId: string }) {
  const [state, setState] = useState<"idle" | "loading" | "ok" | "error">("idle");
  const [msg, setMsg] = useState("");

  const test = async () => {
    setState("loading");
    const r = await fetch(`/api/admin/servers/${serverId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "testConnection" }),
    });
    const d = await r.json();
    if (r.ok && d.success) { setState("ok"); setMsg(d.message ?? "Connected"); }
    else { setState("error"); setMsg(d.error ?? "Connection failed"); }
    setTimeout(() => setState("idle"), 5000);
  };

  return (
    <button
      onClick={test}
      disabled={state === "loading"}
      className={`flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded border transition-colors ${
        state === "ok" ? "border-green-200 text-green-700 bg-green-50" :
        state === "error" ? "border-red-200 text-red-700 bg-red-50" :
        "border-slate-200 text-slate-600 hover:bg-slate-50"
      }`}
    >
      {state === "loading" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> :
       state === "ok" ? <Wifi className="h-3.5 w-3.5" /> :
       state === "error" ? <WifiOff className="h-3.5 w-3.5" /> :
       <Wifi className="h-3.5 w-3.5" />}
      {state === "idle" ? "Test Connection" : state === "loading" ? "Testing…" : msg}
    </button>
  );
}
