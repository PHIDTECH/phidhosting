"use client";
import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { PauseCircle, PlayCircle, Trash2, Loader2, ExternalLink } from "lucide-react";

interface Props {
  accountId: string;
  domain: string;
  status: string;
  username: string | null;
}

export function HostingAccountActions({ accountId, domain, status, username }: Props) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const act = async (action: string, extra: Record<string, unknown> = {}) => {
    setLoading(true); setError("");
    const r = await fetch(`/api/admin/hosting/${accountId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...extra }),
    });
    const d = await r.json();
    if (!r.ok) setError(d.error ?? "Action failed");
    else router.refresh();
    setLoading(false);
  };

  const suspend = () => {
    const reason = prompt(`Suspend ${domain}? Enter reason (optional):`);
    if (reason === null) return; // cancelled
    act("suspend", { reason });
  };

  const terminate = () => {
    if (!confirm(`PERMANENTLY terminate ${domain}${username ? ` (cPanel: ${username})` : ""}?\n\nThis removes the cPanel account and cannot be undone.`)) return;
    act("terminate");
  };

  const cpanel = async () => {
    setLoading(true); setError("");
    const r = await fetch(`/api/admin/hosting/${accountId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "sso" }),
    });
    const d = await r.json() as { loginUrl?: string; error?: string };
    if (r.ok && d.loginUrl) window.open(d.loginUrl, "_blank", "noopener");
    else setError(d.error ?? "SSO failed");
    setLoading(false);
  };

  return (
    <div className="flex items-center gap-1.5">
      {error && <span className="text-xs text-red-600 mr-1">{error}</span>}
      {loading && <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" />}

      {username && status === "ACTIVE" && (
        <button onClick={cpanel} disabled={loading}
          className="text-xs text-slate-500 hover:text-brand-700 border border-slate-200 rounded px-2 py-1 flex items-center gap-1 hover:border-brand-300 transition-colors disabled:opacity-40"
          title="Log in to this cPanel account">
          <ExternalLink className="h-3 w-3" /> cPanel
        </button>
      )}

      {status === "ACTIVE" && (
        <button onClick={suspend} disabled={loading}
          className="text-xs text-slate-500 hover:text-orange-600 border border-slate-200 rounded px-2 py-1 flex items-center gap-1 hover:border-orange-300 transition-colors disabled:opacity-40"
          title="Suspend account">
          <PauseCircle className="h-3 w-3" /> Suspend
        </button>
      )}

      {status === "SUSPENDED" && (
        <button onClick={() => act("unsuspend")} disabled={loading}
          className="text-xs text-slate-500 hover:text-green-700 border border-slate-200 rounded px-2 py-1 flex items-center gap-1 hover:border-green-300 transition-colors disabled:opacity-40"
          title="Reactivate account">
          <PlayCircle className="h-3 w-3" /> Unsuspend
        </button>
      )}

      {!["TERMINATED", "CANCELLED"].includes(status) && (
        <button onClick={terminate} disabled={loading}
          className="text-xs text-slate-500 hover:text-red-600 border border-slate-200 rounded px-2 py-1 flex items-center gap-1 hover:border-red-300 transition-colors disabled:opacity-40"
          title="Terminate account">
          <Trash2 className="h-3 w-3" /> Terminate
        </button>
      )}
    </div>
  );
}
