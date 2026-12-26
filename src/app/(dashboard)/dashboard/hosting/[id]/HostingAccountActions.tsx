"use client";
import React, { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { RefreshCw, Package, XCircle, Loader2, ChevronDown } from "lucide-react";

interface OtherPackage {
  id: string;
  name: string;
  cPanelPackageName: string | null;
  price: number | null;
  currency: string;
}

export function HostingAccountActions({
  accountId,
  status,
  currentPackageId,
  otherPackages,
}: {
  accountId: string;
  status: string;
  currentPackageId: string;
  otherPackages: OtherPackage[];
}) {
  const [showChangePackage, setShowChangePackage] = useState(false);
  const [showCancel, setShowCancel] = useState(false);
  const [selectedPackageId, setSelectedPackageId] = useState("");
  const [cancelReason, setCancelReason] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  const callAction = async (action: string, body: Record<string, unknown> = {}) => {
    setLoading(true);
    setResult(null);
    try {
      const res = await fetch(`/api/dashboard/hosting/${accountId}/actions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...body }),
      });
      const data = await res.json() as { success?: boolean; message?: string; error?: string };
      setResult({ ok: !!data.success, message: data.success ? (data.message ?? "Done.") : (data.error ?? "Action failed.") });
      if (data.success) {
        setTimeout(() => window.location.reload(), 1500);
      }
    } catch {
      setResult({ ok: false, message: "Network error. Please try again." });
    }
    setLoading(false);
  };

  const isActive = status === "ACTIVE";

  return (
    <Card>
      <CardContent className="pt-4 pb-4 space-y-3">
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Account Actions</p>

        {/* Change Package */}
        {isActive && otherPackages.length > 0 && (
          <div>
            <button
              onClick={() => setShowChangePackage(!showChangePackage)}
              className="flex items-center justify-between w-full text-sm text-slate-700 hover:text-slate-900 py-1"
            >
              <span className="flex items-center gap-2"><Package className="h-4 w-4" /> Change Package</span>
              <ChevronDown className={`h-4 w-4 transition-transform ${showChangePackage ? "rotate-180" : ""}`} />
            </button>
            {showChangePackage && (
              <div className="mt-2 space-y-2 pl-6">
                <select
                  value={selectedPackageId}
                  onChange={(e) => setSelectedPackageId(e.target.value)}
                  className="input w-full text-sm"
                >
                  <option value="">Select package…</option>
                  {otherPackages.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}{p.price != null ? ` — ${p.currency} ${p.price.toFixed(2)}/period` : ""}
                    </option>
                  ))}
                </select>
                <Button
                  size="sm"
                  disabled={!selectedPackageId || loading}
                  onClick={() => callAction("changePackage", { newPackageId: selectedPackageId })}
                  className="w-full"
                >
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Confirm Change"}
                </Button>
              </div>
            )}
          </div>
        )}

        {/* Request Cancellation */}
        <div>
          <button
            onClick={() => setShowCancel(!showCancel)}
            className="flex items-center justify-between w-full text-sm text-red-600 hover:text-red-700 py-1"
          >
            <span className="flex items-center gap-2"><XCircle className="h-4 w-4" /> Request Cancellation</span>
            <ChevronDown className={`h-4 w-4 transition-transform ${showCancel ? "rotate-180" : ""}`} />
          </button>
          {showCancel && (
            <div className="mt-2 space-y-2 pl-6">
              <p className="text-xs text-slate-500">
                Your service will remain active until the current billing period ends.
                A cancellation request will be submitted for admin review.
              </p>
              <textarea
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Reason for cancellation (optional)…"
                rows={3}
                className="input w-full text-sm"
              />
              <Button
                size="sm"
                variant="destructive"
                disabled={loading}
                onClick={() => callAction("requestCancellation", { reason: cancelReason })}
                className="w-full"
              >
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Submit Cancellation Request"}
              </Button>
            </div>
          )}
        </div>

        {/* Support */}
        <a
          href="/dashboard/support/new"
          className="flex items-center gap-2 text-sm text-brand-600 hover:text-brand-700 py-1"
        >
          <RefreshCw className="h-4 w-4" /> Open Support Ticket
        </a>

        {result && (
          <div className={`rounded px-3 py-2 text-xs ${result.ok ? "bg-green-50 text-green-700 border border-green-200" : "bg-red-50 text-red-700 border border-red-200"}`}>
            {result.message}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
