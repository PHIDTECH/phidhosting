"use client";
import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Pencil, Trash2 } from "lucide-react";

const inputCls =
  "w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500";

const ROLES = [
  { value: "SUPER_ADMIN", label: "Super Admin" },
  { value: "ADMIN", label: "Administrator" },
  { value: "HOSTING_MANAGER", label: "Hosting Manager" },
  { value: "FINANCE", label: "Finance" },
  { value: "SUPPORT", label: "Support" },
];

const PERMISSIONS = [
  "customers.view", "customers.edit",
  "domains.view", "domains.manage",
  "hosting.view", "hosting.manage",
  "email.view", "email.manage",
  "finance.view", "finance.manage",
  "support.view", "support.reply",
  "servers.view", "servers.manage",
  "audit.view", "settings.manage",
];

export interface StaffRow {
  id: string;
  name: string | null;
  email: string;
  phone: string | null;
  role: string;
  status: string;
  permissions: string[];
}

export function StaffActions({ user, isSelf }: { user: StaffRow; isSelf: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [confirming, setConfirming] = useState(false);

  const [form, setForm] = useState({
    name: user.name ?? "",
    email: user.email,
    phone: user.phone ?? "",
    role: user.role,
    status: user.status,
    password: "",
    permissions: new Set(user.permissions),
  });

  const toggle = (p: string) =>
    setForm((f) => {
      const next = new Set(f.permissions);
      next.has(p) ? next.delete(p) : next.add(p);
      return { ...f, permissions: next };
    });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(""); setOk(""); setLoading(true);
    try {
      const res = await fetch(`/api/admin/staff/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name,
          email: form.email,
          phone: form.phone,
          role: form.role,
          status: form.status,
          ...(form.password ? { password: form.password } : {}),
          permissions: [...form.permissions],
        }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || "Update failed.");
      else {
        setOk("Saved.");
        setTimeout(() => { setOpen(false); router.refresh(); }, 700);
      }
    } catch {
      setError("Request failed.");
    } finally {
      setLoading(false);
    }
  };

  const remove = async () => {
    setError(""); setLoading(true);
    try {
      const res = await fetch(`/api/admin/staff/${user.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) { setError(data.error || "Delete failed."); setConfirming(false); }
      else router.refresh();
    } catch {
      setError("Request failed.");
    } finally {
      setLoading(false);
    }
  };

  if (!open) {
    return (
      <div className="flex items-center gap-1">
        <button
          onClick={() => setOpen(true)}
          title="Edit staff member"
          className="p-1.5 rounded hover:bg-slate-100 text-slate-400 hover:text-brand-600 transition-colors"
        >
          <Pencil className="h-4 w-4" />
        </button>
        {!isSelf && (
          confirming ? (
            <span className="flex items-center gap-1 text-xs">
              <button onClick={remove} disabled={loading}
                className="px-2 py-1 rounded bg-red-600 text-white font-medium hover:bg-red-700 disabled:opacity-50">
                {loading ? "…" : "Confirm"}
              </button>
              <button onClick={() => setConfirming(false)} className="px-1.5 py-1 text-slate-400 hover:text-slate-600">
                Cancel
              </button>
            </span>
          ) : (
            <button
              onClick={() => setConfirming(true)}
              title="Delete staff member"
              className="p-1.5 rounded hover:bg-red-50 text-slate-400 hover:text-red-600 transition-colors"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )
        )}
      </div>
    );
  }

  return (
    <div className="mt-2 rounded-lg border border-brand-200 bg-slate-50 p-4 space-y-3 min-w-[420px]">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-slate-700">Edit — {user.email}</p>
        <button type="button" onClick={() => setOpen(false)} className="text-xs text-slate-400 hover:text-slate-600">Close</button>
      </div>
      {error && <div className="rounded bg-red-50 border border-red-200 p-2 text-xs text-red-700">{error}</div>}
      {ok && <div className="rounded bg-green-50 border border-green-200 p-2 text-xs text-green-700">{ok}</div>}
      <form onSubmit={save} className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input label="Name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} required />
          <Input label="Email" type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} required />
          <Input label="Phone" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} />
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Role</label>
            <select value={form.role} onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))} className={inputCls}>
              {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Status</label>
            <select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))} className={inputCls}>
              <option value="ACTIVE">Active</option>
              <option value="SUSPENDED">Suspended</option>
            </select>
          </div>
          <Input label="New password (optional)" type="password" value={form.password}
            onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
            placeholder="Leave blank to keep current" autoComplete="new-password" />
        </div>
        <div>
          <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-2">Extra permissions</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {PERMISSIONS.map((p) => (
              <label key={p} className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                <input type="checkbox" checked={form.permissions.has(p)} onChange={() => toggle(p)}
                  className="rounded border-slate-300 text-brand-600 focus:ring-brand-500" />
                {p}
              </label>
            ))}
          </div>
        </div>
        <div className="flex gap-2">
          <Button type="submit" size="sm" loading={loading}>Save Changes</Button>
          <Button type="button" size="sm" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
        </div>
      </form>
    </div>
  );
}
