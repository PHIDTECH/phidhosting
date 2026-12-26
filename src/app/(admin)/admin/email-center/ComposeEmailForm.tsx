"use client";
import React, { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Send, Loader2 } from "lucide-react";

export function ComposeEmailForm({ customerCount, emailEnabled }: { customerCount: number; emailEnabled: boolean }) {
  const [to, setTo] = useState<"single" | "all">("single");
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setResult(null);
    try {
      const res = await fetch("/api/admin/email-center/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to, email: to === "single" ? email : undefined, subject, body }),
      });
      const data = await res.json() as { success?: boolean; message?: string; error?: string };
      setResult({ ok: !!data.success, message: data.success ? (data.message ?? "Email sent!") : (data.error ?? "Failed to send.") });
    } catch {
      setResult({ ok: false, message: "Network error. Please try again." });
    }
    setLoading(false);
  };

  return (
    <Card>
      <CardContent className="pt-6">
        <form onSubmit={handleSubmit} className="space-y-4 max-w-2xl">
          {/* Recipient */}
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Recipient</label>
            <div className="flex gap-3 mb-3">
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input type="radio" checked={to === "single"} onChange={() => setTo("single")} /> Single customer
              </label>
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input type="radio" checked={to === "all"} onChange={() => setTo("all")} /> All customers ({customerCount})
              </label>
            </div>
            {to === "single" && (
              <input
                type="email"
                required
                placeholder="customer@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input w-full"
              />
            )}
            {to === "all" && (
              <div className="rounded bg-orange-50 border border-orange-200 px-3 py-2 text-xs text-orange-700">
                This will send to all <strong>{customerCount}</strong> active customers. Use with caution.
              </div>
            )}
          </div>

          {/* Subject */}
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Subject</label>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Email subject..."
              className="input w-full"
            />
          </div>

          {/* Body */}
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Message (plain text)</label>
            <textarea
              required
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={8}
              placeholder="Your message here..."
              className="input w-full font-mono text-sm"
            />
          </div>

          {result && (
            <div className={`rounded px-3 py-2 text-sm ${result.ok ? "bg-green-50 text-green-700 border border-green-200" : "bg-red-50 text-red-700 border border-red-200"}`}>
              {result.message}
            </div>
          )}

          <Button type="submit" disabled={loading || !emailEnabled} className="flex items-center gap-2">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            {loading ? "Sending…" : "Send Email"}
          </Button>

          {!emailEnabled && (
            <p className="text-xs text-slate-400">Email sending is disabled — configure SMTP2GO_API_KEY or SMTP_HOST first.</p>
          )}
        </form>
      </CardContent>
    </Card>
  );
}
