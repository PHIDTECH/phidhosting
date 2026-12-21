"use client";
import React, { useState } from "react";
import { ExternalLink, Loader2 } from "lucide-react";

export function WebmailButton({ serviceId }: { serviceId: string }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const open = async () => {
    setLoading(true); setError("");
    const r = await fetch(`/api/dashboard/email/${serviceId}/webmail`);
    const d = await r.json();
    if (!r.ok) {
      setError(d.error || "Failed");
      setTimeout(() => setError(""), 4000);
    } else {
      window.open(d.url, "_blank", "noopener,noreferrer");
    }
    setLoading(false);
  };

  return (
    <div>
      <button
        onClick={open}
        disabled={loading}
        className="flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-brand-600 border border-slate-200 rounded px-2.5 py-1 whitespace-nowrap hover:border-brand-300 transition-colors disabled:opacity-50"
        title="Open webmail"
      >
        {loading
          ? <Loader2 className="h-3 w-3 animate-spin" />
          : <ExternalLink className="h-3 w-3" />}
        Webmail
      </button>
      {error && <p className="text-xs text-red-500 mt-0.5">{error}</p>}
    </div>
  );
}
