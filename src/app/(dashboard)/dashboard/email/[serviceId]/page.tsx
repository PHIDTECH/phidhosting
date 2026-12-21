"use client";
import React, { useEffect, useState, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import { Mail, Plus, Trash2, Key, ArrowLeft, Copy, AlertCircle, ExternalLink, Loader2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// ── types ─────────────────────────────────────────────────────────────────────
interface Mailbox {
  id: string; fullEmail: string; localPart: string; domain: string;
  quotaGB: number; usedMB: number; status: string; active: boolean;
}
interface Alias { id: number; address: string; goto: string; active: number; }

// ── helpers ───────────────────────────────────────────────────────────────────
function usageBar(usedMB: number, quotaGB: number) {
  const pct = Math.min(100, (usedMB / (quotaGB * 1024)) * 100);
  const color = pct > 90 ? "bg-red-500" : pct > 70 ? "bg-orange-400" : "bg-brand-500";
  return (
    <div className="flex items-center gap-2 text-xs text-slate-500">
      <div className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="shrink-0">{usedMB < 1024 ? `${usedMB} MB` : `${(usedMB / 1024).toFixed(1)} GB`} / {quotaGB} GB</span>
    </div>
  );
}

export default function EmailServiceDetailPage() {
  const params = useParams();
  const router = useRouter();
  const serviceId = params.serviceId as string;

  // ── state ──
  const [loading, setLoading] = useState(true);
  const [mbLoading, setMbLoading] = useState(false);
  const [aliasLoading, setAliasLoading] = useState(false);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");

  const [mailboxData, setMailboxData] = useState<{ mailboxes: Mailbox[]; used: number; limit: number; domain: string; sandbox: boolean } | null>(null);
  const [aliases, setAliases] = useState<Alias[]>([]);

  // create mailbox form
  const [showCreate, setShowCreate] = useState(false);
  const [newMb, setNewMb] = useState({ localPart: "", displayName: "", password: "", quotaGB: "1" });

  // change password modal
  const [pwTarget, setPwTarget] = useState<string | null>(null);
  const [newPw, setNewPw] = useState("");

  // create alias form
  const [showAlias, setShowAlias] = useState(false);
  const [newAlias, setNewAlias] = useState({ address: "", goto: "" });

  // webmail SSO
  const [webmailLoading, setWebmailLoading] = useState(false);

  const fetchMailboxes = useCallback(async () => {
    const r = await fetch(`/api/dashboard/email/${serviceId}/mailboxes`);
    if (r.ok) setMailboxData(await r.json());
    setLoading(false);
  }, [serviceId]);

  const fetchAliases = useCallback(async () => {
    const r = await fetch(`/api/dashboard/email/${serviceId}/aliases`);
    if (r.ok) { const d = await r.json(); setAliases(d.aliases ?? []); }
  }, [serviceId]);

  useEffect(() => { fetchMailboxes(); fetchAliases(); }, [fetchMailboxes, fetchAliases]);

  const flash = (msg: string, isError = false) => {
    if (isError) setError(msg); else setOk(msg);
    setTimeout(() => { setError(""); setOk(""); }, 4000);
  };

  // ── create mailbox ──
  const handleCreateMailbox = async (e: React.FormEvent) => {
    e.preventDefault(); setMbLoading(true);
    const r = await fetch(`/api/dashboard/email/${serviceId}/mailboxes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create", ...newMb, quotaGB: parseFloat(newMb.quotaGB) }),
    });
    const d = await r.json();
    if (!r.ok) { flash(d.error || "Failed to create mailbox", true); }
    else { flash(`Mailbox ${newMb.localPart}@${mailboxData?.domain} created.`); setShowCreate(false); setNewMb({ localPart: "", displayName: "", password: "", quotaGB: "1" }); fetchMailboxes(); }
    setMbLoading(false);
  };

  // ── delete mailbox ──
  const handleDeleteMailbox = async (email: string) => {
    if (!confirm(`Delete ${email}? All emails will be permanently lost.`)) return;
    setMbLoading(true);
    const r = await fetch(`/api/dashboard/email/${serviceId}/mailboxes`, {
      method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }),
    });
    const d = await r.json();
    if (!r.ok) flash(d.error || "Failed to delete mailbox", true);
    else { flash("Mailbox deleted."); fetchMailboxes(); }
    setMbLoading(false);
  };

  // ── change password ──
  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault(); if (!pwTarget) return; setMbLoading(true);
    const r = await fetch(`/api/dashboard/email/${serviceId}/mailboxes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "change_password", email: pwTarget, password: newPw }),
    });
    const d = await r.json();
    if (!r.ok) flash(d.error || "Failed to change password", true);
    else { flash("Password changed."); setPwTarget(null); setNewPw(""); }
    setMbLoading(false);
  };

  // ── create alias ──
  const handleCreateAlias = async (e: React.FormEvent) => {
    e.preventDefault(); setAliasLoading(true);
    const address = newAlias.address.includes("@") ? newAlias.address : `${newAlias.address}@${mailboxData?.domain}`;
    const r = await fetch(`/api/dashboard/email/${serviceId}/aliases`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ address, goto: newAlias.goto }),
    });
    const d = await r.json();
    if (!r.ok) flash(d.error || "Failed to create alias", true);
    else { flash("Alias created."); setShowAlias(false); setNewAlias({ address: "", goto: "" }); fetchAliases(); }
    setAliasLoading(false);
  };

  // ── delete alias ──
  const handleDeleteAlias = async (aliasId: number, address: string) => {
    if (!confirm(`Delete alias ${address}?`)) return;
    setAliasLoading(true);
    const r = await fetch(`/api/dashboard/email/${serviceId}/aliases`, {
      method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ aliasId }),
    });
    const d = await r.json();
    if (!r.ok) flash(d.error || "Failed to delete alias", true);
    else { flash("Alias deleted."); fetchAliases(); }
    setAliasLoading(false);
  };

  // ── open webmail via SSO ──
  const handleOpenWebmail = async () => {
    setWebmailLoading(true);
    const r = await fetch(`/api/dashboard/email/${serviceId}/webmail`);
    const d = await r.json();
    if (!r.ok) {
      flash(d.error || "Could not open webmail", true);
    } else {
      window.open(d.url, "_blank", "noopener,noreferrer");
    }
    setWebmailLoading(false);
  };

  if (loading) return <div className="py-24 text-center text-slate-400 text-sm">Loading…</div>;

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <button onClick={() => router.back()} className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-600 mb-2">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Email Hosting
          </button>
          <h1 className="font-heading text-xl font-bold text-slate-900">
            {mailboxData?.domain ?? "Email Service"}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {mailboxData?.used ?? 0} / {mailboxData?.limit ?? "—"} mailboxes used
            {mailboxData?.sandbox && <span className="ml-2 badge-orange">Sandbox</span>}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={handleOpenWebmail} disabled={webmailLoading}>
            {webmailLoading
              ? <Loader2 className="h-4 w-4 animate-spin" />
              : <ExternalLink className="h-4 w-4" />}
            Open Webmail
          </Button>
          <Button size="sm" onClick={() => setShowCreate(true)} disabled={mailboxData ? mailboxData.used >= mailboxData.limit : true}>
            <Plus className="h-4 w-4" /> New Mailbox
          </Button>
        </div>
      </div>

      {/* Feedback */}
      {error && <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-700 flex items-center gap-2"><AlertCircle className="h-4 w-4 shrink-0" />{error}</div>}
      {ok && <div className="rounded-lg bg-green-50 border border-green-200 p-3 text-sm text-green-700">{ok}</div>}

      {/* Create mailbox form */}
      {showCreate && (
        <Card className="border-brand-200">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm">Create Mailbox</CardTitle>
              <button type="button" onClick={() => setShowCreate(false)} className="text-xs text-slate-400 hover:text-slate-600">Cancel</button>
            </div>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateMailbox} className="space-y-3">
              <div className="flex gap-2 items-end">
                <div className="flex-1">
                  <Input label="Username" placeholder="info" value={newMb.localPart}
                    onChange={(e) => setNewMb((p) => ({ ...p, localPart: e.target.value.toLowerCase() }))} required />
                </div>
                <div className="pb-0.5 text-sm text-slate-500 font-mono">@{mailboxData?.domain}</div>
              </div>
              <Input label="Display name" placeholder="Info Desk" value={newMb.displayName}
                onChange={(e) => setNewMb((p) => ({ ...p, displayName: e.target.value }))} />
              <Input label="Password" type="password" value={newMb.password}
                onChange={(e) => setNewMb((p) => ({ ...p, password: e.target.value }))} required autoComplete="new-password" />
              <Input label="Quota (GB)" type="number" min="0.1" max="50" step="0.1" value={newMb.quotaGB}
                onChange={(e) => setNewMb((p) => ({ ...p, quotaGB: e.target.value }))} />
              <div className="flex gap-2">
                <Button type="submit" size="sm" loading={mbLoading}>Create</Button>
                <Button type="button" size="sm" variant="outline" onClick={() => setShowCreate(false)}>Cancel</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Change password modal */}
      {pwTarget && (
        <Card className="border-orange-200">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm">Change Password — {pwTarget}</CardTitle>
              <button type="button" onClick={() => { setPwTarget(null); setNewPw(""); }} className="text-xs text-slate-400 hover:text-slate-600">Cancel</button>
            </div>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleChangePassword} className="flex gap-3 items-end">
              <div className="flex-1">
                <Input label="New password" type="password" value={newPw}
                  onChange={(e) => setNewPw(e.target.value)} required autoComplete="new-password" />
              </div>
              <Button type="submit" size="sm" loading={mbLoading}>Change</Button>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Mailboxes */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2">
            <Mail className="h-4 w-4 text-brand-600" /> Mailboxes
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {!mailboxData?.mailboxes.length ? (
            <div className="text-center py-10 text-slate-400 text-sm">
              No mailboxes yet. Create your first mailbox above.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {mailboxData.mailboxes.map((mb) => (
                <div key={mb.id} className="flex items-center gap-4 px-5 py-3.5">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-slate-900 text-sm truncate">{mb.fullEmail}</span>
                      <span className={mb.active ? "badge-green" : "badge-red"} style={{ fontSize: "10px" }}>
                        {mb.active ? "Active" : "Inactive"}
                      </span>
                    </div>
                    <div className="mt-1.5 max-w-xs">{usageBar(mb.usedMB, mb.quotaGB)}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => { navigator.clipboard.writeText(mb.fullEmail); flash("Copied!"); }}
                      className="text-slate-400 hover:text-slate-600 p-1"
                      title="Copy email address"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => { setPwTarget(mb.fullEmail); setShowCreate(false); }}
                      className="text-slate-400 hover:text-brand-600 p-1"
                      title="Change password"
                    >
                      <Key className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => handleDeleteMailbox(mb.fullEmail)}
                      className="text-slate-400 hover:text-red-600 p-1"
                      title="Delete mailbox"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Aliases */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">Email Aliases</CardTitle>
            <Button size="sm" variant="outline" onClick={() => setShowAlias(true)}>
              <Plus className="h-3.5 w-3.5" /> Add Alias
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {showAlias && (
            <form onSubmit={handleCreateAlias} className="mb-4 p-3 rounded-lg border border-slate-200 bg-slate-50 space-y-2">
              <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">New Alias</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input label={`Alias address (@${mailboxData?.domain})`} placeholder="sales"
                  value={newAlias.address} onChange={(e) => setNewAlias((p) => ({ ...p, address: e.target.value }))} required />
                <Input label="Deliver to (destination)" placeholder="info@yourdomain.com"
                  value={newAlias.goto} onChange={(e) => setNewAlias((p) => ({ ...p, goto: e.target.value }))} required />
              </div>
              <div className="flex gap-2">
                <Button type="submit" size="sm" loading={aliasLoading}>Create Alias</Button>
                <Button type="button" size="sm" variant="outline" onClick={() => setShowAlias(false)}>Cancel</Button>
              </div>
            </form>
          )}
          {!aliases.length ? (
            <p className="text-sm text-slate-400 text-center py-4">No aliases configured.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {aliases.map((alias) => (
                <div key={alias.id} className="flex items-center justify-between py-2.5 text-sm">
                  <div>
                    <span className="font-mono text-slate-800">{alias.address}</span>
                    <span className="text-slate-400 mx-2">→</span>
                    <span className="text-slate-600">{alias.goto}</span>
                  </div>
                  <button onClick={() => handleDeleteAlias(alias.id, alias.address)}
                    className="text-slate-400 hover:text-red-600 p-1" title="Delete alias">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

    </div>
  );
}
