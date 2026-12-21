"use client";
import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw, Lock, Unlock, AlertCircle } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

interface Props {
  domainId: string;
  domainName: string;
  status: string;
  autoRenew: boolean;
  transferLocked: boolean;
  expiryDate: string | null;
  registrarSlug: string | null;
}

export function DomainActions({
  domainId,
  domainName,
  status,
  autoRenew,
  transferLocked,
  registrarSlug,
}: Props) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");

  const flash = (msg: string, isError = false) => {
    if (isError) setError(msg); else setOk(msg);
    setTimeout(() => { setError(""); setOk(""); }, 4000);
  };

  const patch = async (body: Record<string, unknown>) => {
    setLoading(true);
    setError(""); setOk("");
    const r = await fetch(`/api/dashboard/domains/${domainId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const d = await r.json();
    if (!r.ok) flash(d.error ?? "Action failed", true);
    else { flash(d.message ?? "Updated."); router.refresh(); }
    setLoading(false);
  };

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">Domain Actions</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {error && (
          <div className="flex items-center gap-2 rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0" />{error}
          </div>
        )}
        {ok && (
          <div className="rounded-lg bg-green-50 border border-green-200 p-3 text-sm text-green-700">{ok}</div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Auto-renew toggle */}
          <div className="rounded-lg border border-slate-200 p-4">
            <div className="flex items-center justify-between mb-1.5">
              <div className="flex items-center gap-2 text-sm font-medium text-slate-800">
                <RefreshCw className="h-4 w-4 text-brand-500" /> Auto-Renew
              </div>
              <span className={autoRenew ? "badge-green" : "badge-gray"}>{autoRenew ? "On" : "Off"}</span>
            </div>
            <p className="text-xs text-slate-400 mb-3">
              {autoRenew ? "Domain will renew automatically before expiry." : "Domain will NOT auto-renew — renewal is manual."}
            </p>
            <Button size="sm" variant="outline" loading={loading}
              onClick={() => patch({ action: "setAutoRenew", autoRenew: !autoRenew })}>
              {autoRenew ? "Disable" : "Enable"} Auto-Renew
            </Button>
          </div>

          {/* Transfer lock */}
          <div className="rounded-lg border border-slate-200 p-4">
            <div className="flex items-center justify-between mb-1.5">
              <div className="flex items-center gap-2 text-sm font-medium text-slate-800">
                {transferLocked ? <Lock className="h-4 w-4 text-green-500" /> : <Unlock className="h-4 w-4 text-orange-500" />}
                Transfer Lock
              </div>
              <span className={transferLocked ? "badge-green" : "badge-orange"}>
                {transferLocked ? "Locked" : "Unlocked"}
              </span>
            </div>
            <p className="text-xs text-slate-400 mb-3">
              {transferLocked
                ? "Transfer lock prevents unauthorised registrar transfers."
                : "Transfer lock is off — domain can be transferred away."}
            </p>
            <Button size="sm" variant="outline" loading={loading}
              onClick={() => patch({ action: "setTransferLock", locked: !transferLocked })}>
              {transferLocked ? "Unlock" : "Lock"} Transfer
            </Button>
          </div>
        </div>

        {/* EPP code — only for unlocked domains via Spaceship/Rodline */}
        {!transferLocked && registrarSlug && (
          <EppSection domainId={domainId} domainName={domainName} registrarSlug={registrarSlug} />
        )}

        {/* Renew notice */}
        {status === "ACTIVE" && (
          <div className="rounded-lg border border-slate-100 bg-slate-50 p-4 text-sm text-slate-600">
            <p className="font-medium mb-1">Domain Renewal</p>
            <p className="text-xs text-slate-400">
              To renew this domain, place a new renewal order from the{" "}
              <a href="/domains" className="text-brand-600 hover:underline">Domains page</a>.
              Your domain will be renewed for one year from its current expiry date.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function EppSection({ domainId, domainName, registrarSlug }: { domainId: string; domainName: string; registrarSlug: string }) {
  const [loading, setLoading] = useState(false);
  const [eppCode, setEppCode] = useState<string | null>(null);
  const [error, setError] = useState("");

  const fetchEpp = async () => {
    setLoading(true); setError("");
    const r = await fetch(`/api/dashboard/domains/${domainId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "getEppCode" }),
    });
    const d = await r.json();
    if (!r.ok) setError(d.error ?? "Failed to get EPP code");
    else setEppCode(d.eppCode ?? "Contact support");
    setLoading(false);
  };

  return (
    <div className="rounded-lg border border-orange-200 bg-orange-50 p-4">
      <p className="text-sm font-medium text-orange-800 mb-1">Transfer Authorization Code (EPP)</p>
      <p className="text-xs text-slate-500 mb-3">
        You need this code to transfer <strong>{domainName}</strong> to another registrar.
      </p>
      {error && <p className="text-xs text-red-600 mb-2">{error}</p>}
      {eppCode ? (
        <div className="flex items-center gap-2">
          <code className="font-mono text-sm bg-white border border-orange-200 rounded px-3 py-1.5 select-all">
            {eppCode}
          </code>
          <button onClick={() => { navigator.clipboard.writeText(eppCode); }}
            className="text-xs text-slate-500 hover:text-slate-700">Copy</button>
        </div>
      ) : (
        <Button size="sm" variant="outline" loading={loading} onClick={fetchEpp}>
          Get EPP Code
        </Button>
      )}
    </div>
  );
}
