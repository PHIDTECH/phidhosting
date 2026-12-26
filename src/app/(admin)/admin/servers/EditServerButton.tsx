"use client";
import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Pencil, X, Loader2 } from "lucide-react";

const inputCls = "w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500";

interface ServerEditData {
  id: string;
  kind: "hosting" | "mail";
  name: string;
  hostname: string;
  ipAddress?: string | null;
  apiUrl?: string | null;
  username?: string | null;
  status: string;
  isSandbox: boolean;
  verifySsl?: boolean;
  maxAccounts?: number | null;
  notes?: string | null;
}

export function EditServerButton({ server }: { server: ServerEditData }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    name: server.name,
    hostname: server.hostname,
    ipAddress: server.ipAddress ?? "",
    apiUrl: server.apiUrl ?? "",
    username: server.username ?? "",
    apiToken: "",
    mailApiKey: "",
    status: server.status,
    isSandbox: server.isSandbox,
    verifySsl: server.verifySsl ?? true,
    maxAccounts: server.maxAccounts != null ? String(server.maxAccounts) : "",
    notes: server.notes ?? "",
  });

  const set = (k: keyof typeof form, v: string | boolean) =>
    setForm((p) => ({ ...p, [k]: v }));

  const save = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/admin/servers/${server.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: server.kind,
          ...form,
          apiToken: form.apiToken || undefined,
          mailApiKey: form.mailApiKey || undefined,
          maxAccounts: form.maxAccounts ? Number(form.maxAccounts) : undefined,
        }),
      });
      const data = await res.json() as { error?: string };
      if (!res.ok) setError(data.error ?? "Update failed");
      else { setOpen(false); router.refresh(); }
    } catch {
      setError("Request failed.");
    }
    setLoading(false);
  };

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-50"
      >
        <Pencil className="h-3.5 w-3.5" /> Edit
      </button>
    );
  }

  return (
    <div className="mt-3 rounded-lg border border-brand-200 bg-brand-50/30 p-4 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-slate-800 text-sm">Edit {server.name}</h3>
        <button onClick={() => setOpen(false)} className="text-slate-400 hover:text-slate-600"><X className="h-4 w-4" /></button>
      </div>

      {error && <div className="rounded bg-red-50 border border-red-200 p-2 text-xs text-red-700">{error}</div>}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Input label="Name" value={form.name} onChange={(e) => set("name", e.target.value)} />
        <Input label="Hostname" value={form.hostname} onChange={(e) => set("hostname", e.target.value)} />
        {server.kind === "hosting" && (
          <>
            <Input label="IP address" value={form.ipAddress} onChange={(e) => set("ipAddress", e.target.value)} />
            <Input label="WHM username" value={form.username} onChange={(e) => set("username", e.target.value)} />
          </>
        )}
        <Input label={server.kind === "hosting" ? "API URL" : "Mailcow URL"} value={form.apiUrl} onChange={(e) => set("apiUrl", e.target.value)} />
        {server.kind === "hosting" && (
          <Input label="Max accounts" type="number" value={form.maxAccounts} onChange={(e) => set("maxAccounts", e.target.value)} />
        )}
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1.5">Status</label>
          <select value={form.status} onChange={(e) => set("status", e.target.value)} className={inputCls}>
            <option value="ACTIVE">Active</option>
            <option value="MAINTENANCE">Maintenance</option>
            <option value="OFFLINE">Offline</option>
          </select>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2">
        <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
          {server.kind === "hosting" ? "Rotate WHM API Token" : "Rotate Mailcow API Key"}
        </p>
        <Input
          label={server.kind === "hosting" ? "New WHM API token (leave blank to keep current)" : "New Mailcow API key (leave blank to keep current)"}
          type="password"
          value={server.kind === "hosting" ? form.apiToken : form.mailApiKey}
          onChange={(e) => set(server.kind === "hosting" ? "apiToken" : "mailApiKey", e.target.value)}
          placeholder="Paste new token/key..."
          autoComplete="new-password"
        />
        <p className="text-xs text-slate-400">Stored encrypted. Never shown again.</p>
      </div>

      <label className="flex items-center gap-2 text-sm text-slate-600 cursor-pointer">
        <input type="checkbox" checked={form.isSandbox} onChange={(e) => set("isSandbox", e.target.checked)} className="rounded border-slate-300" />
        Sandbox mode (no live provisioning)
      </label>

      {server.kind === "hosting" && (
        <label className="flex items-center gap-2 text-sm text-slate-600 cursor-pointer">
          <input type="checkbox" checked={form.verifySsl} onChange={(e) => set("verifySsl", e.target.checked)} className="rounded border-slate-300" />
          Verify WHM TLS certificate (uncheck for self-signed cPanel certs)
        </label>
      )}

      <div>
        <label className="block text-sm font-medium text-slate-700 mb-1.5">Notes</label>
        <textarea value={form.notes} onChange={(e) => set("notes", e.target.value)} rows={2} className={inputCls} />
      </div>

      <div className="flex gap-2">
        <Button size="sm" onClick={save} disabled={loading}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save Changes"}
        </Button>
        <Button size="sm" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </div>
  );
}
