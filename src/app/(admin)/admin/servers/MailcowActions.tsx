"use client";
import React, { useState } from "react";
import { Wifi, WifiOff, Loader2, RefreshCw } from "lucide-react";

type State = "idle" | "testing" | "syncing" | "ok" | "error";

export function MailcowActions({ serverId }: { serverId: string }) {
  const [state, setState] = useState<State>("idle");
  const [msg, setMsg] = useState("");
  const [unmatched, setUnmatched] = useState<string[]>([]);

  const call = async (action: "testMailcow" | "syncMailcow") => {
    setState(action === "testMailcow" ? "testing" : "syncing");
    setUnmatched([]);
    try {
      const r = await fetch(`/api/admin/servers/${serverId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const d = await r.json() as { success?: boolean; message?: string; error?: string; details?: { unmatchedDomains?: string[] } };
      if (r.ok && d.success) {
        setState("ok");
        setMsg(d.message ?? "Done");
        if (d.details?.unmatchedDomains?.length) setUnmatched(d.details.unmatchedDomains);
      } else {
        setState("error");
        setMsg(d.error ?? "Failed");
      }
    } catch {
      setState("error");
      setMsg("Network error");
    }
  };

  const busy = state === "testing" || state === "syncing";

  return (
    <div className="w-full space-y-1.5">
      <div className="flex items-center gap-2">
        <button
          onClick={() => call("testMailcow")}
          disabled={busy}
          className={`flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded border transition-colors ${
            state === "ok" ? "border-green-200 text-green-700 bg-green-50" :
            state === "error" ? "border-red-200 text-red-700 bg-red-50" :
            "border-slate-200 text-slate-600 hover:bg-slate-50"
          } disabled:opacity-50`}
        >
          {state === "testing" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> :
           state === "error" ? <WifiOff className="h-3.5 w-3.5" /> : <Wifi className="h-3.5 w-3.5" />}
          {state === "testing" ? "Testing…" : "Test Connection"}
        </button>
        <button
          onClick={() => call("syncMailcow")}
          disabled={busy}
          className="flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50"
        >
          {state === "syncing" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          {state === "syncing" ? "Syncing…" : "Sync Mailboxes"}
        </button>
      </div>
      {msg && state !== "idle" && (
        <div className={`rounded px-2 py-1.5 text-xs ${
          state === "error" ? "bg-red-50 text-red-700 border border-red-200" : "bg-green-50 text-green-700 border border-green-200"
        }`}>
          {msg}
        </div>
      )}
      {unmatched.length > 0 && (
        <div className="rounded bg-amber-50 border border-amber-200 px-2 py-1.5 text-xs text-amber-800">
          <strong>Mailcow domains with no local email service:</strong> {unmatched.join(", ")} — create the email service first, then sync again.
        </div>
      )}
    </div>
  );
}
