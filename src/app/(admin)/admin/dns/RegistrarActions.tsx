"use client";
import React, { useState } from "react";
import { Wifi, WifiOff, Loader2, RefreshCw } from "lucide-react";

type State = "idle" | "testing" | "syncing" | "ok" | "error";

export function RegistrarActions({ slug }: { slug: string }) {
  const [state, setState] = useState<State>("idle");
  const [msg, setMsg] = useState("");
  const [unmatched, setUnmatched] = useState<string[]>([]);

  const call = async (action: "testConnection" | "syncDomains") => {
    setState(action === "testConnection" ? "testing" : "syncing");
    setUnmatched([]);
    try {
      const r = await fetch(`/api/admin/registrars/${slug}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const d = await r.json() as { success?: boolean; message?: string; error?: string; details?: { unmatched?: string[] } };
      if (r.ok && d.success) {
        setState("ok");
        setMsg(d.message ?? "Done");
        if (d.details?.unmatched?.length) setUnmatched(d.details.unmatched);
      } else {
        setState("error");
        setMsg(d.error ?? "Failed");
      }
    } catch {
      setState("error");
      setMsg("Network error");
    }
    setTimeout(() => { if (state !== "syncing") setState((s) => (s === "syncing" ? s : "idle")); }, 8000);
  };

  const busy = state === "testing" || state === "syncing";

  return (
    <div className="w-full space-y-1.5">
      <div className="flex items-center gap-2">
        <button
          onClick={() => call("testConnection")}
          disabled={busy}
          className="flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50"
        >
          {state === "testing" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wifi className="h-3.5 w-3.5" />}
          {state === "testing" ? "Testing…" : "Test Connection"}
        </button>
        <button
          onClick={() => call("syncDomains")}
          disabled={busy}
          className="flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50"
        >
          {state === "syncing" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          {state === "syncing" ? "Syncing…" : "Sync Domains"}
        </button>
      </div>
      {msg && state !== "idle" && (
        <div className={`flex items-start gap-1.5 rounded px-2 py-1.5 text-xs ${
          state === "error" ? "bg-red-50 text-red-700 border border-red-200" : "bg-green-50 text-green-700 border border-green-200"
        }`}>
          {state === "error" ? <WifiOff className="h-3.5 w-3.5 mt-0.5 flex-shrink-0" /> : null}
          <span>{msg}</span>
        </div>
      )}
      {unmatched.length > 0 && (
        <div className="rounded bg-amber-50 border border-amber-200 px-2 py-1.5 text-xs text-amber-800">
          <strong>Not in local DB:</strong> {unmatched.slice(0, 10).join(", ")}{unmatched.length > 10 ? ` +${unmatched.length - 10} more` : ""}
        </div>
      )}
    </div>
  );
}
