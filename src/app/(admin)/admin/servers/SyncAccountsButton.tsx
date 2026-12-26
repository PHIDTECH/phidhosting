"use client";
import React, { useState } from "react";
import { RefreshCw, Loader2, CheckCircle2, AlertTriangle } from "lucide-react";

interface SyncDetails {
  unmatched?: string[];
  noPackage?: string[];
}

export function SyncAccountsButton({ serverId }: { serverId: string }) {
  const [state, setState] = useState<"idle" | "loading" | "ok" | "error">("idle");
  const [msg, setMsg] = useState("");
  const [details, setDetails] = useState<SyncDetails | null>(null);
  const [createCustomers, setCreateCustomers] = useState(true);

  const sync = async () => {
    setState("loading");
    setDetails(null);
    try {
      const r = await fetch(`/api/admin/servers/${serverId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "syncAccounts", createCustomers }),
      });
      const d = await r.json() as { success?: boolean; message?: string; error?: string; details?: SyncDetails };
      if (r.ok && d.success) {
        setState("ok");
        setMsg(d.message ?? "Synced");
        setDetails(d.details ?? null);
      } else {
        setState("error");
        setMsg(d.error ?? "Sync failed");
      }
    } catch {
      setState("error");
      setMsg("Network error");
    }
  };

  return (
    <div className="flex-1 min-w-0">
      <button
        onClick={sync}
        disabled={state === "loading"}
        className={`flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded border transition-colors w-full ${
          state === "ok" ? "border-green-200 text-green-700 bg-green-50" :
          state === "error" ? "border-red-200 text-red-700 bg-red-50" :
          "border-slate-200 text-slate-600 hover:bg-slate-50"
        }`}
      >
        {state === "loading" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> :
         state === "ok" ? <CheckCircle2 className="h-3.5 w-3.5" /> :
         state === "error" ? <AlertTriangle className="h-3.5 w-3.5" /> :
         <RefreshCw className="h-3.5 w-3.5" />}
        {state === "idle" ? "Sync Accounts from WHM" : state === "loading" ? "Syncing…" : msg}
      </button>
      <label className="flex items-center gap-1.5 mt-1.5 text-xs text-slate-500 cursor-pointer select-none">
        <input
          type="checkbox"
          checked={createCustomers}
          onChange={(e) => setCreateCustomers(e.target.checked)}
          className="rounded"
        />
        Auto-create customers for unmatched emails
      </label>
      {state === "ok" && details && (details.unmatched?.length || details.noPackage?.length) ? (
        <div className="mt-2 rounded bg-amber-50 border border-amber-200 px-2 py-1.5 text-xs text-amber-800 space-y-1">
          {details.unmatched && details.unmatched.length > 0 && (
            <p><strong>No customer account for:</strong> {details.unmatched.join("; ")} — create the customer first, then sync again.</p>
          )}
          {details.noPackage && details.noPackage.length > 0 && (
            <p><strong>No matching package:</strong> {details.noPackage.join("; ")} — map the WHM plan to a hosting package.</p>
          )}
        </div>
      ) : null}
    </div>
  );
}
