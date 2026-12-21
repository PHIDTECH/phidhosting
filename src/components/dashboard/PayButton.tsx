"use client";
import React, { useState } from "react";
import { CreditCard, Loader2, AlertCircle } from "lucide-react";

interface Props {
  invoiceId: string;
  label?: string;
}

export function PayButton({ invoiceId, label = "Pay now" }: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handlePay = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/payments/selcom/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invoiceId }),
      });
      const data = await res.json() as { paymentUrl?: string; error?: string; success?: boolean };

      if (res.ok && data.paymentUrl) {
        // Redirect to Selcom checkout page
        window.location.href = data.paymentUrl;
        return;
      }

      // Show the actual error — do NOT silently fall through to dev-pay in
      // production. dev-pay is only reached in local dev when no credentials
      // are configured at all.
      const isDevMode =
        typeof window !== "undefined" &&
        (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1");

      if (isDevMode) {
        const dev = await fetch("/api/payments/dev-pay", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ invoiceId }),
        });
        if (dev.ok) {
          window.location.reload();
          return;
        }
      }

      setError(
        data.error ||
          "Payment gateway is not available. Please contact support or try again later."
      );
    } catch {
      setError("Network error. Please check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col items-end gap-1.5">
      <button
        onClick={handlePay}
        disabled={loading}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 border border-brand-700 rounded px-3 py-1.5 transition-colors"
      >
        {loading ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <CreditCard className="h-3.5 w-3.5" />
        )}
        {loading ? "Opening…" : label}
      </button>
      {error && (
        <p className="flex items-start gap-1 text-xs text-red-600 max-w-[16rem] text-right">
          <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
          {error}
        </p>
      )}
    </div>
  );
}
