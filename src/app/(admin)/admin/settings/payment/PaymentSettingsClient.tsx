"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  CreditCard, RefreshCw, CheckCircle, XCircle, Eye, EyeOff,
  Landmark, Globe, AlertTriangle, Info,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

type Values = Record<string, string>;

export function PaymentSettingsClient({ initialValues }: { initialValues: Values }) {
  const router = useRouter();
  const [values, setValues] = useState<Values>(initialValues);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [showSecret, setShowSecret] = useState(false);
  const [showKey, setShowKey] = useState(false);

  const set = (key: string, val: string) =>
    setValues((v) => ({ ...v, [key]: val }));

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSaveError("");
    try {
      const res = await fetch("/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ settings: values }),
      });
      if (!res.ok) throw new Error("Save failed");
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
      router.refresh();
    } catch {
      setSaveError("Failed to save. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  async function handleTest() {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch("/api/admin/settings/payment/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          apiKey: values["selcom.api_key"],
          apiSecret: values["selcom.api_secret"],
          vendorId: values["selcom.vendor_id"],
          sandbox: values["selcom.sandbox"] === "true",
        }),
      });
      const data = await res.json() as { success: boolean; message: string };
      setTestResult(data);
    } catch {
      setTestResult({ success: false, message: "Network error — could not reach Selcom." });
    } finally {
      setTesting(false);
    }
  }

  const isSandbox = values["selcom.sandbox"] === "true";
  const hasCredentials =
    values["selcom.api_key"] && values["selcom.api_secret"] && values["selcom.vendor_id"];

  return (
    <div className="space-y-6 max-w-3xl">
      {/* Header */}
      <div>
        <h1 className="font-heading text-2xl font-bold text-slate-900">Payment Gateway</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Configure Selcom Checkout API credentials and currency exchange rates.
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-6">

        {/* ── Selcom credentials ─────────────────────────────────── */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-brand-600" />
              Selcom API Credentials
            </CardTitle>
            <p className="text-xs text-slate-400 mt-0.5">
              Get these from your{" "}
              <a
                href="https://merchants.selcom.net/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-brand-600 hover:underline"
              >
                Selcom merchant portal
              </a>
              . API Keys → Create Key.
            </p>
          </CardHeader>
          <CardContent className="space-y-4">

            {/* Sandbox toggle */}
            <div className="flex items-center justify-between p-3 rounded-lg bg-amber-50 border border-amber-200">
              <div>
                <p className="text-sm font-medium text-amber-800">
                  {isSandbox ? "Sandbox Mode (testing)" : "Production Mode (live payments)"}
                </p>
                <p className="text-xs text-amber-600 mt-0.5">
                  {isSandbox
                    ? "No real charges. Switch to production when ready to go live."
                    : "Real payments will be processed. Make sure credentials are correct."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => set("selcom.sandbox", isSandbox ? "false" : "true")}
                className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                  isSandbox ? "bg-amber-400" : "bg-green-500"
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                    isSandbox ? "translate-x-0" : "translate-x-5"
                  }`}
                />
              </button>
            </div>

            {/* API Key */}
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                API Key
              </label>
              <div className="relative">
                <input
                  type={showKey ? "text" : "password"}
                  value={values["selcom.api_key"] ?? ""}
                  onChange={(e) => set("selcom.api_key", e.target.value)}
                  placeholder="Your Selcom API key"
                  className="input w-full pr-10 font-mono text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowKey(!showKey)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {/* API Secret */}
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                API Secret
              </label>
              <div className="relative">
                <input
                  type={showSecret ? "text" : "password"}
                  value={values["selcom.api_secret"] ?? ""}
                  onChange={(e) => set("selcom.api_secret", e.target.value)}
                  placeholder="Your Selcom API secret"
                  className="input w-full pr-10 font-mono text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowSecret(!showSecret)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Never share your API secret. It is stored server-side only.
              </p>
            </div>

            {/* Vendor ID */}
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Vendor / Merchant ID
              </label>
              <input
                type="text"
                value={values["selcom.vendor_id"] ?? ""}
                onChange={(e) => set("selcom.vendor_id", e.target.value)}
                placeholder="e.g. PHIDHOSTING"
                className="input w-full font-mono text-sm"
              />
              <p className="text-xs text-slate-400 mt-1">
                The merchant ID allocated to you by Selcom (found in your merchant portal).
              </p>
            </div>

            {/* Webhook secret */}
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Webhook Secret <span className="text-slate-400 font-normal">(optional)</span>
              </label>
              <input
                type="text"
                value={values["selcom.webhook_secret"] ?? ""}
                onChange={(e) => set("selcom.webhook_secret", e.target.value)}
                placeholder="Random string appended to callback URL"
                className="input w-full font-mono text-sm"
              />
              <p className="text-xs text-slate-400 mt-1">
                If set, the callback URL registered with Selcom will include{" "}
                <code className="bg-slate-100 px-1 rounded">?secret=…</code> and the webhook will
                reject calls without it.
              </p>
            </div>

            {/* Test connection */}
            <div className="pt-2 border-t border-slate-100">
              <div className="flex items-center gap-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleTest}
                  disabled={testing || !hasCredentials}
                  loading={testing}
                >
                  <RefreshCw className={`h-4 w-4 mr-2 ${testing ? "animate-spin" : ""}`} />
                  {testing ? "Testing…" : "Test Connection"}
                </Button>
                {!hasCredentials && (
                  <span className="text-xs text-slate-400">
                    Fill in API key, secret and vendor ID first.
                  </span>
                )}
              </div>

              {testResult && (
                <div
                  className={`mt-3 flex items-start gap-2 rounded-lg p-3 text-sm ${
                    testResult.success
                      ? "bg-green-50 border border-green-200 text-green-700"
                      : "bg-red-50 border border-red-200 text-red-700"
                  }`}
                >
                  {testResult.success ? (
                    <CheckCircle className="h-4 w-4 mt-0.5 shrink-0" />
                  ) : (
                    <XCircle className="h-4 w-4 mt-0.5 shrink-0" />
                  )}
                  <span>{testResult.message}</span>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* ── Supported payment methods info ─────────────────────── */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm flex items-center gap-2">
              <Globe className="h-4 w-4 text-brand-600" />
              Supported Payment Methods
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                { icon: "📱", label: "Tanzania Mobile Money", detail: "M-Pesa, Airtel Money, Tigo Pesa, Halo Pesa, TTCL, Zantel EzyPesa" },
                { icon: "💳", label: "International Cards", detail: "Visa & Mastercard — worldwide, requires billing address" },
                { icon: "🏦", label: "Mobile QR Payments", detail: "Selcom QR code, Mastercard QR" },
                { icon: "🌍", label: "Currencies", detail: "TZS (default) · USD accepted by Selcom Checkout" },
              ].map((m) => (
                <div key={m.label} className="flex items-start gap-3 p-3 rounded-lg bg-slate-50 border border-slate-100">
                  <span className="text-xl">{m.icon}</span>
                  <div>
                    <p className="text-sm font-medium text-slate-700">{m.label}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{m.detail}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-3 flex items-start gap-2 text-xs text-slate-500 bg-blue-50 border border-blue-100 rounded-lg p-3">
              <Info className="h-4 w-4 text-blue-500 shrink-0 mt-0.5" />
              <span>
                Selcom Checkout handles all payment processing. Customers are redirected to the
                Selcom-hosted payment page and returned after completion. No card data ever touches
                PHIDHOSTING servers.
              </span>
            </div>
          </CardContent>
        </Card>

        {/* ── Exchange rates ─────────────────────────────────────── */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm flex items-center gap-2">
              <Landmark className="h-4 w-4 text-brand-600" />
              Currency Exchange Rates
            </CardTitle>
            <p className="text-xs text-slate-400 mt-0.5">
              All prices are stored in <strong>TZS</strong>. Customers outside Tanzania who pay in
              another currency will see amounts converted at these rates. Update manually or wire an
              automatic feed.
            </p>
          </CardHeader>
          <CardContent className="space-y-3">
            {[
              { key: "exchange.USD_TZS", label: "1 USD =", suffix: "TZS", flag: "🇺🇸" },
              { key: "exchange.EUR_TZS", label: "1 EUR =", suffix: "TZS", flag: "🇪🇺" },
              { key: "exchange.GBP_TZS", label: "1 GBP =", suffix: "TZS", flag: "🇬🇧" },
              { key: "exchange.KES_TZS", label: "1 KES =", suffix: "TZS", flag: "🇰🇪" },
              { key: "exchange.ZAR_TZS", label: "1 ZAR =", suffix: "TZS", flag: "🇿🇦" },
            ].map((r) => (
              <div key={r.key} className="flex items-center gap-3">
                <span className="text-lg w-6 shrink-0">{r.flag}</span>
                <span className="text-sm text-slate-600 w-20 shrink-0">{r.label}</span>
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  value={values[r.key] ?? ""}
                  onChange={(e) => set(r.key, e.target.value)}
                  className="input w-36"
                />
                <span className="text-sm text-slate-500">{r.suffix}</span>
              </div>
            ))}

            <div className="pt-3 border-t border-slate-100">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0" />
                <p className="text-xs text-slate-500">
                  Selcom Checkout natively accepts <strong>TZS</strong> and <strong>USD</strong>.
                  For TZ customers, amounts go in TZS as-is. For international customers, the TZS
                  amount is converted to USD using the USD → TZS rate above and submitted as USD.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* ── Save button ────────────────────────────────────────── */}
        <div className="flex items-center gap-4 py-2">
          <Button type="submit" disabled={saving} loading={saving}>
            {saving ? "Saving…" : "Save Settings"}
          </Button>
          {saved && (
            <span className="flex items-center gap-1.5 text-sm text-green-600 font-medium">
              <CheckCircle className="h-4 w-4" />
              Saved successfully
            </span>
          )}
          {saveError && (
            <span className="flex items-center gap-1.5 text-sm text-red-600">
              <XCircle className="h-4 w-4" />
              {saveError}
            </span>
          )}
        </div>
      </form>
    </div>
  );
}
