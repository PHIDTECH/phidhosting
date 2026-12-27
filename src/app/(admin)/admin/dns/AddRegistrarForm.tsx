"use client";
import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Plus, Pencil } from "lucide-react";

const inputCls =
  "w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500";

type RegistrarInit = {
  name: string;
  slug: string;
  type: string;
  apiEndpoint: string;
  apiKey: string;         // masked value from server (shown read-only as hint)
  hasSecret: boolean;
  isActive: boolean;
  isSandbox: boolean;
  supportsTransfer: boolean;
  supportsDns: boolean;
  notes: string;
};

function emptyForm(): RegistrarInit {
  return {
    name: "", slug: "", type: "api", apiEndpoint: "",
    apiKey: "", hasSecret: false,
    isActive: true, isSandbox: true, supportsTransfer: true,
    supportsDns: false, notes: "",
  };
}

type Mode = "closed" | "add" | "edit";

export function AddRegistrarForm({ existing }: { existing?: RegistrarInit }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("closed");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");

  // form fields — secret fields always start blank (never round-tripped)
  const [form, setForm] = useState(() =>
    existing ? { ...existing } : emptyForm()
  );
  const [newApiKey, setNewApiKey] = useState("");
  const [newApiSecret, setNewApiSecret] = useState("");

  const isEdit = mode === "edit" || Boolean(existing && mode !== "closed");

  function openAdd() {
    setForm(emptyForm());
    setNewApiKey("");
    setNewApiSecret("");
    setError("");
    setOk("");
    setMode("add");
  }
  function openEdit() {
    setForm(existing ? { ...existing } : emptyForm());
    setNewApiKey("");
    setNewApiSecret("");
    setError("");
    setOk("");
    setMode("edit");
  }
  function close() { setMode("closed"); setError(""); setOk(""); }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setOk("");
    setLoading(true);
    try {
      const res = await fetch("/api/admin/registrars", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          apiKey: newApiKey,             // blank = keep stored; form.apiKey is masked
          apiSecret: newApiSecret,       // blank = keep stored; non-blank = replace
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to save registrar.");
      } else {
        setOk(data.updated ? "Registrar updated." : "Registrar added.");
        setTimeout(() => { close(); router.refresh(); }, 800);
      }
    } catch {
      setError("Request failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  if (mode === "closed") {
    return (
      <Button onClick={openAdd} size="sm">
        <Plus className="h-4 w-4" />
        Add Registrar
      </Button>
    );
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">
            {isEdit ? `Edit Registrar${form.name ? ` — ${form.name}` : ""}` : "Add Registrar"}
          </CardTitle>
          <button type="button" onClick={close} className="text-xs text-slate-400 hover:text-slate-600">
            Cancel
          </button>
        </div>
      </CardHeader>
      <CardContent>
        {error && (
          <div className="mb-4 rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-700">{error}</div>
        )}
        {ok && (
          <div className="mb-4 rounded-lg bg-green-50 border border-green-200 p-3 text-sm text-green-700">{ok}</div>
        )}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="Registrar name" placeholder="Spaceship" value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} required />
            <Input label="Slug" placeholder="spaceship" value={form.slug}
              onChange={(e) => setForm((p) => ({ ...p, slug: e.target.value.toLowerCase() }))}
              required readOnly={isEdit} />
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Type</label>
              <select value={form.type} onChange={(e) => setForm((p) => ({ ...p, type: e.target.value }))} className={inputCls}>
                <option value="api">API (automated)</option>
                <option value="manual">Manual</option>
                <option value="registry">Registry direct</option>
              </select>
            </div>
            <Input label="API endpoint" placeholder={form.slug === "rodline" ? "https://rodlinehost.com/api/reseller/v1" : "https://spaceship.dev/api/v1"}
              value={form.apiEndpoint}
              onChange={(e) => setForm((p) => ({ ...p, apiEndpoint: e.target.value }))} />
          </div>

          {/* Credentials section */}
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
            <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">API Credentials</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Input
                  label="API key"
                  placeholder={isEdit && form.apiKey ? `Current: ${form.apiKey}` : "Paste API key"}
                  value={newApiKey}
                  onChange={(e) => setNewApiKey(e.target.value)}
                  autoComplete="off"
                />
                {isEdit && form.apiKey && !newApiKey && (
                  <p className="text-xs text-slate-400 mt-1">Current key: <span className="font-mono">{form.apiKey}</span> — leave blank to keep</p>
                )}
              </div>
              <div>
                <Input
                  label="API secret"
                  type="password"
                  placeholder={isEdit && form.hasSecret ? "Secret stored — leave blank to keep" : "Paste API secret"}
                  value={newApiSecret}
                  onChange={(e) => setNewApiSecret(e.target.value)}
                  autoComplete="new-password"
                />
                {isEdit && form.hasSecret && !newApiSecret && (
                  <p className="text-xs text-slate-400 mt-1">Secret is stored encrypted — leave blank to keep it</p>
                )}
              </div>
            </div>
            <p className="text-xs text-slate-400">
              Credentials are stored encrypted and masked in the UI. The secret is never shown after saving.
            </p>
          </div>

          <div className="flex flex-wrap gap-6">
            {[
              { key: "isActive" as const, label: "Active" },
              { key: "isSandbox" as const, label: "Sandbox mode" },
              { key: "supportsTransfer" as const, label: "Supports transfers" },
              { key: "supportsDns" as const, label: "Supports DNS management" },
            ].map(({ key, label }) => (
              <label key={key} className="flex items-center gap-2 text-sm text-slate-600 cursor-pointer">
                <input type="checkbox" checked={form[key] as boolean}
                  onChange={(e) => setForm((p) => ({ ...p, [key]: e.target.checked }))}
                  className="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                />
                {label}
              </label>
            ))}
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Notes</label>
            <textarea value={form.notes} onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
              rows={2} className={inputCls} />
          </div>

          <div className="flex gap-3">
            <Button type="submit" loading={loading}>
              {isEdit ? "Save Changes" : "Add Registrar"}
            </Button>
            <Button type="button" variant="outline" onClick={close}>Cancel</Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

/** Standalone Edit button placed on each registrar card. */
export function EditRegistrarButton({ registrar }: { registrar: RegistrarInit }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [newApiKey, setNewApiKey] = useState("");
  const [newApiSecret, setNewApiSecret] = useState("");
  const [form, setForm] = useState({ ...registrar });

  if (!open) {
    return (
      <button onClick={() => setOpen(true)}
        className="text-xs text-brand-600 hover:text-brand-700 flex items-center gap-1 font-medium">
        <Pencil className="h-3 w-3" /> Edit
      </button>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setOk("");
    setLoading(true);
    try {
      const res = await fetch("/api/admin/registrars", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          apiKey: newApiKey,             // blank = keep stored; registrar.apiKey is masked
          apiSecret: newApiSecret,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to update registrar.");
      } else {
        setOk("Saved.");
        setTimeout(() => { setOpen(false); router.refresh(); }, 800);
      }
    } catch {
      setError("Request failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card className="mt-2 border-brand-200">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm">Edit — {registrar.name}</CardTitle>
          <button type="button" onClick={() => setOpen(false)} className="text-xs text-slate-400 hover:text-slate-600">Cancel</button>
        </div>
      </CardHeader>
      <CardContent>
        {error && <div className="mb-3 rounded bg-red-50 border border-red-200 p-2 text-xs text-red-700">{error}</div>}
        {ok && <div className="mb-3 rounded bg-green-50 border border-green-200 p-2 text-xs text-green-700">{ok}</div>}
        <form onSubmit={handleSubmit} className="space-y-3">
          <Input label="Registrar name" value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} required />
          <Input label="API endpoint" placeholder={registrar.slug === "rodline" ? "https://rodlinehost.com/api/reseller/v1" : "https://spaceship.dev/api/v1"} value={form.apiEndpoint}
            onChange={(e) => setForm((p) => ({ ...p, apiEndpoint: e.target.value }))} />
          <div className="rounded border border-slate-200 bg-slate-50 p-3 space-y-2">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">API Credentials</p>
            <Input label="API key"
              placeholder={registrar.apiKey ? `Current: ${registrar.apiKey}` : "Paste API key"}
              value={newApiKey} onChange={(e) => setNewApiKey(e.target.value)} autoComplete="off" />
            {registrar.apiKey && !newApiKey &&
              <p className="text-xs text-slate-400">Current: <span className="font-mono">{registrar.apiKey}</span> — blank keeps it</p>}
            <Input label="API secret" type="password"
              placeholder={registrar.hasSecret ? "Secret stored — leave blank to keep" : "Paste API secret"}
              value={newApiSecret} onChange={(e) => setNewApiSecret(e.target.value)} autoComplete="new-password" />
            {registrar.hasSecret && !newApiSecret &&
              <p className="text-xs text-slate-400">Secret is stored encrypted — leave blank to keep it</p>}
          </div>
          <div className="flex flex-wrap gap-4 text-sm">
            {([["isActive","Active"],["isSandbox","Sandbox"],["supportsTransfer","Transfers"],["supportsDns","DNS"]] as const).map(([k,l]) => (
              <label key={k} className="flex items-center gap-1.5 cursor-pointer text-slate-600">
                <input type="checkbox" checked={form[k] as boolean}
                  onChange={(e) => setForm((p) => ({ ...p, [k]: e.target.checked }))}
                  className="rounded border-slate-300" />
                {l}
              </label>
            ))}
          </div>
          <div className="flex gap-2">
            <Button type="submit" size="sm" loading={loading}>Save Changes</Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
