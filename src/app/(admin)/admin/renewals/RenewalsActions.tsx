"use client";
import React, { useState } from "react";
import { RefreshCw, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export function RenewalsActions() {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  const runCron = async () => {
    setLoading(true);
    setResult(null);
    try {
      const secret = process.env.NEXT_PUBLIC_CRON_SECRET; // won't work without it — just show the curl
      const res = await fetch("/api/cron", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${secret ?? ""}`,
          "Content-Type": "application/json",
        },
      });
      const data = await res.json() as { ok?: boolean; results?: Record<string, number>; error?: string };
      if (data.ok) {
        const r = data.results ?? {};
        setResult(`Done — ${r.reminders_sent ?? 0} reminders sent, ${r.invoices_created ?? 0} invoices created, ${r.accounts_suspended ?? 0} suspended, ${r.jobs_retried ?? 0} jobs retried.`);
      } else {
        setResult(data.error ?? "Cron run failed — check server logs. Make sure CRON_SECRET is set.");
      }
    } catch {
      setResult("Could not reach /api/cron. Run it server-side with the CRON_SECRET header.");
    }
    setLoading(false);
  };

  return (
    <div className="flex items-center gap-3">
      <Button onClick={runCron} disabled={loading} variant="outline" size="sm" className="flex items-center gap-2">
        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
        Run Lifecycle Cron
      </Button>
      {result && (
        <span className="text-xs text-slate-600 max-w-md">{result}</span>
      )}
    </div>
  );
}
