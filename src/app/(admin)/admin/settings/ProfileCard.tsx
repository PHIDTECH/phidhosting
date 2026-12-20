"use client";
import { useState } from "react";
import { signOut } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { UserCog, KeyRound } from "lucide-react";

export function ProfileCard({ initialName, initialEmail }: { initialName: string; initialEmail: string }) {
  const [account, setAccount] = useState({ name: initialName, email: initialEmail, currentPassword: "" });
  const [accountState, setAccountState] = useState<{ loading: boolean; error: string; ok: string }>({ loading: false, error: "", ok: "" });

  const [pw, setPw] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [pwState, setPwState] = useState<{ loading: boolean; error: string; ok: string }>({ loading: false, error: "", ok: "" });

  const emailChanged = account.email.trim().toLowerCase() !== initialEmail.toLowerCase();

  async function saveAccount(e: React.FormEvent) {
    e.preventDefault();
    setAccountState({ loading: true, error: "", ok: "" });
    try {
      const res = await fetch("/api/admin/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(account),
      });
      const data = await res.json();
      if (!res.ok) {
        setAccountState({ loading: false, error: data.error || "Update failed.", ok: "" });
        return;
      }
      if (data.emailChanged) {
        setAccountState({ loading: false, error: "", ok: "Email updated — signing you out to log in with the new address…" });
        setTimeout(() => signOut({ callbackUrl: "/login" }), 1500);
        return;
      }
      setAccountState({ loading: false, error: "", ok: "Profile updated." });
      setAccount((p) => ({ ...p, currentPassword: "" }));
    } catch {
      setAccountState({ loading: false, error: "Request failed. Please try again.", ok: "" });
    }
  }

  async function savePassword(e: React.FormEvent) {
    e.preventDefault();
    if (pw.newPassword !== pw.confirm) {
      setPwState({ loading: false, error: "New passwords do not match.", ok: "" });
      return;
    }
    setPwState({ loading: true, error: "", ok: "" });
    try {
      const res = await fetch("/api/dashboard/profile/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: pw.currentPassword, newPassword: pw.newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPwState({ loading: false, error: data.error || "Password change failed.", ok: "" });
        return;
      }
      setPwState({ loading: false, error: "", ok: "Password changed — signing you out…" });
      setTimeout(() => signOut({ callbackUrl: "/login" }), 1500);
    } catch {
      setPwState({ loading: false, error: "Request failed. Please try again.", ok: "" });
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm flex items-center gap-2">
          <UserCog className="h-4 w-4 text-brand-600" />
          My Account
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-8">
        <form onSubmit={saveAccount} className="space-y-4">
          {accountState.error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg p-3">{accountState.error}</p>}
          {accountState.ok && <p className="text-sm text-green-700 bg-green-50 border border-green-200 rounded-lg p-3">{accountState.ok}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="Display name" value={account.name} onChange={(e) => setAccount((p) => ({ ...p, name: e.target.value }))} required />
            <Input label="Email address" type="email" value={account.email} onChange={(e) => setAccount((p) => ({ ...p, email: e.target.value }))} required />
          </div>
          {emailChanged && (
            <div className="max-w-sm">
              <Input
                label="Current password (required to change email)"
                type="password"
                value={account.currentPassword}
                onChange={(e) => setAccount((p) => ({ ...p, currentPassword: e.target.value }))}
                required
              />
              <p className="text-xs text-slate-400 mt-1">You will be signed out and must log in with the new address.</p>
            </div>
          )}
          <Button type="submit" loading={accountState.loading}>Save Account</Button>
        </form>

        <form onSubmit={savePassword} className="space-y-4 border-t border-slate-100 pt-6">
          <h3 className="text-sm font-medium text-slate-700 flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-brand-600" />
            Change Password
          </h3>
          {pwState.error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg p-3">{pwState.error}</p>}
          {pwState.ok && <p className="text-sm text-green-700 bg-green-50 border border-green-200 rounded-lg p-3">{pwState.ok}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Input label="Current password" type="password" value={pw.currentPassword} onChange={(e) => setPw((p) => ({ ...p, currentPassword: e.target.value }))} required />
            <Input label="New password" type="password" value={pw.newPassword} onChange={(e) => setPw((p) => ({ ...p, newPassword: e.target.value }))} required />
            <Input label="Confirm new password" type="password" value={pw.confirm} onChange={(e) => setPw((p) => ({ ...p, confirm: e.target.value }))} required />
          </div>
          <p className="text-xs text-slate-400">At least 8 characters with uppercase, lowercase and a number. All sessions are revoked on change.</p>
          <Button type="submit" loading={pwState.loading}>Change Password</Button>
        </form>
      </CardContent>
    </Card>
  );
}
