"use client";
import React, { useState } from "react";
import { CreditCard, Loader2, AlertCircle, Phone } from "lucide-react";

interface Props {
  invoiceId: string;
  label?: string;
  /** Whether the user already has a phone number stored on their profile */
  hasPhone?: boolean;
}

export function PayButton({ invoiceId, label = "Pay now", hasPhone = true }: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [phone, setPhone] = useState("");
  // Don't show the phone box until Pay is clicked and we know it's needed
  const [showPhone, setShowPhone] = useState(false);
  const needsPhone = !hasPhone;

  const handlePay = async () => {
    // If the user has no phone stored, show the input first; then validate on second click
    if (needsPhone && !showPhone) {
      setShowPhone(true);
      setError("");
      return;
    }

    // Validate the entered phone before hitting the API
    if (showPhone) {
      const digits = phone.replace(/\D/g, "");
      if (digits.length < 9) {
        setError("Enter a valid Tanzanian phone number, e.g. 0712 345 678 or 255712345678.");
        return;
      }
    }

    setLoading(true);
    setError("");
    try {
      const body: Record<string, string> = { invoiceId };
      if (showPhone && phone.trim()) body.buyerPhone = phone.trim();

      const res = await fetch("/api/payments/selcom/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json() as { paymentUrl?: string; error?: string; success?: boolean };

      if (res.ok && data.paymentUrl) {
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

      // If we get a "phone missing" error and no prompt was shown, reveal the phone box
      const errMsg: string = data.error ?? "Payment gateway is not available. Please contact support or try again later.";
      if (!showPhone && errMsg.toLowerCase().includes("phone")) {
        setShowPhone(true);
        setError("Please enter your phone number to continue.");
      } else {
        setError(errMsg);
      }
    } catch {
      setError("Network error. Please check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col items-end gap-1.5">
      {showPhone && (
        <div className="flex flex-col items-end gap-1 w-full">
          <p className="text-xs text-slate-500 text-right">Your account has no phone number. Enter it to pay:</p>
          <div className="flex items-center gap-1.5">
            <Phone className="h-3.5 w-3.5 text-slate-400 shrink-0" />
            <input
              type="tel"
              value={phone}
              onChange={(e) => { setPhone(e.target.value); setError(""); }}
              placeholder="e.g. 0712 345 678"
              autoFocus
              className="text-xs border border-slate-300 rounded px-2 py-1 w-40 focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
          </div>
        </div>
      )}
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
