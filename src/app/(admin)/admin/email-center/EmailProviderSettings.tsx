"use client";
import React, { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Loader2, Save } from "lucide-react";

interface Props {
  hasKey: boolean;
  keySource: string;
  sender: string;
  replyTo: string;
  notifyEmail: string;
}

export function EmailProviderSettings({ hasKey, keySource, sender, replyTo, notifyEmail }: Props) {
  const [apiKey, setApiKey] = useState("");
  const [senderVal, setSenderVal] = useState(sender);
  const [replyToVal, setReplyToVal] = useState(replyTo);
  const [notifyVal, setNotifyVal] = useState(notifyEmail);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setResult(null);
    try {
      const res = await fetch("/api/admin/email-center/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ smtp2goApiKey: apiKey, sender: senderVal, replyTo: replyToVal, notifyEmail: notifyVal }),
      });
      const data = await res.json() as { success?: boolean; message?: string; error?: string };
      setResult({ ok: !!data.success, message: data.success ? (data.message ?? "Saved.") : (data.error ?? "Failed to save.") });
      if (data.success) setApiKey("");
    } catch {
      setResult({ ok: false, message: "Network error. Please try again." });
    }
    setLoading(false);
  };

  return (
    <Card>
      <CardContent className="pt-6">
        <form onSubmit={handleSubmit} className="space-y-4 max-w-2xl">
          {/* SMTP2GO API key */}
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">SMTP2GO API Key</label>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={hasKey ? "••••••••  (saved — leave blank to keep)" : "Paste your SMTP2GO API key"}
              autoComplete="off"
              className="input w-full font-mono text-sm"
            />
            <p className="text-xs text-slate-400 mt-1">
              {hasKey
                ? `Key configured (source: ${keySource}). Paste a new key to rotate.`
                : <>Get a key at <span className="font-mono">app.smtp2go.com → Settings → API Keys</span>. Stored encrypted in the database.</>}
            </p>
          </div>

          {/* Sender */}
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Sender Address</label>
            <input
              type="text"
              value={senderVal}
              onChange={(e) => setSenderVal(e.target.value)}
              placeholder="PHIDHOSTING <noreply@phidhosting.com>"
              className="input w-full"
            />
            <p className="text-xs text-slate-400 mt-1">
              The sender domain/address must be verified in SMTP2GO (Sender Domains or Verified Senders) or emails will be rejected.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Reply-To */}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Reply-To (optional)</label>
              <input
                type="email"
                value={replyToVal}
                onChange={(e) => setReplyToVal(e.target.value)}
                placeholder="support@phidhosting.com"
                className="input w-full"
              />
            </div>
            {/* Notify inbox */}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Notification Inbox (optional)</label>
              <input
                type="email"
                value={notifyVal}
                onChange={(e) => setNotifyVal(e.target.value)}
                placeholder="admin@phidhosting.com"
                className="input w-full"
              />
            </div>
          </div>

          {result && (
            <div className={`rounded px-3 py-2 text-sm ${result.ok ? "bg-green-50 text-green-700 border border-green-200" : "bg-red-50 text-red-700 border border-red-200"}`}>
              {result.message}
            </div>
          )}

          <Button type="submit" disabled={loading} className="flex items-center gap-2">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {loading ? "Saving…" : "Save Settings"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
