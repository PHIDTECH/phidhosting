"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Globe, Server, Mail, CheckCircle, AlertTriangle, Tag,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

type Ext = {
  id: string;
  tld: string;
  registrationPrice: number;
  renewalPrice: number;
  transferPrice: number | null;
  currency: string;
  isActive: boolean;
  isFeatured: boolean;
};

type PriceRow = {
  id: string;
  billingPeriod: string;
  price: number;
  compareAtPrice: number | null;
  currency: string;
  isActive: boolean;
};

type HostingPkg = {
  id: string;
  name: string;
  slug: string;
  shortDescription: string | null;
  storageGB: number;
  bandwidthGB: number | null;
  maxWebsites: number;
  maxEmailAccounts: number | null;
  maxDatabases: number | null;
  maxSubdomains: number | null;
  features: string[];
  isFeatured: boolean;
  isActive: boolean;
  prices: PriceRow[];
};

type EmailPkg = {
  id: string;
  name: string;
  slug: string;
  shortDescription: string | null;
  maxMailboxes: number;
  mailboxQuotaGB: number;
  features: string[];
  isFeatured: boolean;
  isActive: boolean;
  prices: PriceRow[];
};

const PERIOD_LABELS: Record<string, string> = {
  MONTHLY: "Monthly",
  QUARTERLY: "Quarterly",
  SEMI_ANNUALLY: "Semi-Annual",
  ANNUALLY: "Annual",
  BIENNIALLY: "2 Years",
};

const num = (v: string) => (v === "" ? 0 : parseFloat(v));
const intOrNull = (v: string) => (v === "" ? null : parseInt(v, 10));

const fmt = (n: number, currency: string) =>
  `${currency} ${n.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;

/** Same presentation as the storefront cards: "TZS 99,000/yr · ≈ 8,250/mo · Save 21,000" */
function previewText(pr: PriceRow): string {
  const suffix = pr.billingPeriod === "MONTHLY" ? "mo" : "yr";
  const parts = [`${fmt(pr.price, pr.currency)}/${suffix}`];
  if (pr.billingPeriod === "ANNUALLY") {
    parts.push(`≈ ${fmt(Math.round(pr.price / 12), pr.currency)}/mo`);
  }
  if (pr.compareAtPrice && pr.compareAtPrice > pr.price) {
    parts.push(`Save ${fmt(pr.compareAtPrice - pr.price, pr.currency)}`);
  }
  return parts.join("  ·  ");
}

function MoneyInput({
  value,
  onChange,
  placeholder,
}: {
  value: number | null;
  onChange: (n: number | null) => void;
  placeholder?: string;
}) {
  return (
    <input
      type="number"
      min="0"
      step="0.01"
      value={value ?? ""}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value === "" ? null : num(e.target.value))}
      className="w-24 rounded-md border border-gray-300 px-2 py-1.5 text-sm focus:border-brand-500 focus:outline-none"
    />
  );
}

function IntInput({
  value,
  onChange,
  placeholder,
}: {
  value: number | null;
  onChange: (n: number | null) => void;
  placeholder?: string;
}) {
  return (
    <input
      type="number"
      min="0"
      step="1"
      value={value ?? ""}
      placeholder={placeholder}
      onChange={(e) => onChange(intOrNull(e.target.value))}
      className="w-20 rounded-md border border-gray-300 px-2 py-1.5 text-sm focus:border-brand-500 focus:outline-none"
    />
  );
}

function CurrencyInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <input
      type="text"
      maxLength={3}
      value={value}
      onChange={(e) => onChange(e.target.value.toUpperCase())}
      className="w-16 rounded-md border border-gray-300 px-2 py-1.5 text-sm uppercase focus:border-brand-500 focus:outline-none"
    />
  );
}

function TextInput({
  value,
  onChange,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  className?: string;
}) {
  return (
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`rounded-md border border-gray-300 px-2 py-1.5 text-sm focus:border-brand-500 focus:outline-none ${className ?? ""}`}
    />
  );
}

function FeaturesEditor({
  value,
  onChange,
}: {
  value: string[];
  onChange: (v: string[]) => void;
}) {
  return (
    <textarea
      value={value.join("\n")}
      onChange={(e) => onChange(e.target.value.split("\n"))}
      onBlur={(e) => onChange(e.target.value.split("\n").map((s) => s.trim()).filter(Boolean))}
      rows={Math.min(Math.max(value.length, 4), 16)}
      className="w-full rounded-md border border-gray-300 px-2 py-1.5 font-mono text-xs leading-relaxed focus:border-brand-500 focus:outline-none"
      placeholder="One feature per line — shown as bullet points on the site"
    />
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] font-medium uppercase tracking-wide text-gray-500">{label}</span>
      {children}
    </label>
  );
}

export function PricingClient({
  extensions: initExts,
  hostingPackages: initHosting,
  emailPackages: initEmail,
}: {
  extensions: Ext[];
  hostingPackages: HostingPkg[];
  emailPackages: EmailPkg[];
}) {
  const router = useRouter();
  const [extensions, setExtensions] = useState(initExts);
  const [hosting, setHosting] = useState(initHosting);
  const [email, setEmail] = useState(initEmail);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState("");

  const setExt = (id: string, patch: Partial<Ext>) =>
    setExtensions((xs) => xs.map((x) => (x.id === id ? { ...x, ...patch } : x)));

  const setHostingPkg = (id: string, patch: Partial<HostingPkg>) =>
    setHosting((xs) => xs.map((x) => (x.id === id ? { ...x, ...patch } : x)));

  const setEmailPkg = (id: string, patch: Partial<EmailPkg>) =>
    setEmail((xs) => xs.map((x) => (x.id === id ? { ...x, ...patch } : x)));

  const setHostingPrice = (priceId: string, patch: Partial<PriceRow>) =>
    setHosting((xs) =>
      xs.map((p) => ({
        ...p,
        prices: p.prices.map((pr) => (pr.id === priceId ? { ...pr, ...patch } : pr)),
      }))
    );

  const setEmailPrice = (priceId: string, patch: Partial<PriceRow>) =>
    setEmail((xs) =>
      xs.map((p) => ({
        ...p,
        prices: p.prices.map((pr) => (pr.id === priceId ? { ...pr, ...patch } : pr)),
      }))
    );

  async function handleSave() {
    setSaving(true);
    setSaveError("");
    try {
      const res = await fetch("/api/admin/pricing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          extensions: extensions.map((e) => ({
            id: e.id,
            registrationPrice: e.registrationPrice,
            renewalPrice: e.renewalPrice,
            transferPrice: e.transferPrice,
            currency: e.currency,
            isActive: e.isActive,
            isFeatured: e.isFeatured,
          })),
          hostingPackages: hosting.map((p) => ({
            id: p.id,
            name: p.name,
            shortDescription: p.shortDescription,
            storageGB: p.storageGB,
            bandwidthGB: p.bandwidthGB,
            maxWebsites: p.maxWebsites,
            maxEmailAccounts: p.maxEmailAccounts,
            maxDatabases: p.maxDatabases,
            maxSubdomains: p.maxSubdomains,
            features: p.features,
            isFeatured: p.isFeatured,
            isActive: p.isActive,
          })),
          emailPackages: email.map((p) => ({
            id: p.id,
            name: p.name,
            shortDescription: p.shortDescription,
            maxMailboxes: p.maxMailboxes,
            mailboxQuotaGB: p.mailboxQuotaGB,
            features: p.features,
            isFeatured: p.isFeatured,
            isActive: p.isActive,
          })),
          hostingPrices: hosting.flatMap((p) =>
            p.prices.map((pr) => ({
              id: pr.id,
              price: pr.price,
              compareAtPrice: pr.compareAtPrice,
              currency: pr.currency,
              isActive: pr.isActive,
            }))
          ),
          emailPrices: email.flatMap((p) =>
            p.prices.map((pr) => ({
              id: pr.id,
              price: pr.price,
              compareAtPrice: pr.compareAtPrice,
              currency: pr.currency,
              isActive: pr.isActive,
            }))
          ),
        }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || "Save failed");
      }
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
      router.refresh();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  }

  const PriceTable = ({
    prices,
    onChange,
  }: {
    prices: PriceRow[];
    onChange: (priceId: string, patch: Partial<PriceRow>) => void;
  }) => (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left text-xs text-gray-500">
            <th className="py-1 pr-3 font-medium">Period</th>
            <th className="py-1 pr-3 font-medium">Price</th>
            <th className="py-1 pr-3 font-medium">Compare-at</th>
            <th className="py-1 pr-3 font-medium">Currency</th>
            <th className="py-1 pr-3 font-medium">Shown on site as</th>
            <th className="py-1 font-medium">Active</th>
          </tr>
        </thead>
        <tbody>
          {prices.map((pr) => (
            <tr key={pr.id} className="border-b last:border-0">
              <td className="py-2 pr-3 whitespace-nowrap text-gray-700">
                {PERIOD_LABELS[pr.billingPeriod] || pr.billingPeriod}
              </td>
              <td className="py-2 pr-3">
                <MoneyInput
                  value={pr.price}
                  onChange={(n) => onChange(pr.id, { price: n ?? 0 })}
                />
              </td>
              <td className="py-2 pr-3">
                <MoneyInput
                  value={pr.compareAtPrice}
                  placeholder="—"
                  onChange={(n) => onChange(pr.id, { compareAtPrice: n })}
                />
              </td>
              <td className="py-2 pr-3">
                <CurrencyInput
                  value={pr.currency}
                  onChange={(v) => onChange(pr.id, { currency: v })}
                />
              </td>
              <td className="py-2 pr-3 whitespace-nowrap text-xs font-medium text-brand-700">
                {previewText(pr)}
              </td>
              <td className="py-2">
                <input
                  type="checkbox"
                  checked={pr.isActive}
                  onChange={(e) => onChange(pr.id, { isActive: e.target.checked })}
                  className="h-4 w-4 accent-brand-600"
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="flex items-center gap-2 font-heading text-2xl font-bold text-navy-900">
            <Tag className="h-6 w-6 text-brand-600" /> Pricing
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            Edit packages and prices shown on the homepage, pricing page, and checkout.
          </p>
        </div>
        <Button onClick={handleSave} disabled={saving}>
          {saving ? "Saving…" : saved ? "Saved ✓" : "Save all changes"}
        </Button>
      </div>

      {saveError && (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertTriangle className="h-4 w-4" /> {saveError}
        </div>
      )}
      {saved && (
        <div className="flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
          <CheckCircle className="h-4 w-4" /> Updated — live on the site immediately.
        </div>
      )}

      {/* ── Hosting packages ─────────────────────────────── */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Server className="h-4 w-4 text-brand-600" /> Hosting Packages
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-8">
          {hosting.map((p) => (
            <div key={p.id} className={p.isActive ? "" : "opacity-50"}>
              <div className="mb-3 flex flex-wrap items-end gap-x-4 gap-y-3">
                <Field label="Plan name">
                  <TextInput
                    value={p.name}
                    onChange={(v) => setHostingPkg(p.id, { name: v })}
                    className="w-44 font-semibold"
                  />
                </Field>
                <Field label="Tagline">
                  <TextInput
                    value={p.shortDescription ?? ""}
                    onChange={(v) => setHostingPkg(p.id, { shortDescription: v })}
                    className="w-64"
                  />
                </Field>
                <Field label="Storage (GB)">
                  <IntInput
                    value={p.storageGB}
                    onChange={(n) => setHostingPkg(p.id, { storageGB: n ?? 0 })}
                  />
                </Field>
                <Field label="Bandwidth (GB, blank=∞ )">
                  <IntInput
                    value={p.bandwidthGB}
                    placeholder="∞"
                    onChange={(n) => setHostingPkg(p.id, { bandwidthGB: n })}
                  />
                </Field>
                <Field label="Websites">
                  <IntInput
                    value={p.maxWebsites}
                    onChange={(n) => setHostingPkg(p.id, { maxWebsites: n ?? 0 })}
                  />
                </Field>
                <Field label="Email accts">
                  <IntInput
                    value={p.maxEmailAccounts}
                    placeholder="∞"
                    onChange={(n) => setHostingPkg(p.id, { maxEmailAccounts: n })}
                  />
                </Field>
                <Field label="Databases">
                  <IntInput
                    value={p.maxDatabases}
                    placeholder="∞"
                    onChange={(n) => setHostingPkg(p.id, { maxDatabases: n })}
                  />
                </Field>
                <Field label="Subdomains">
                  <IntInput
                    value={p.maxSubdomains}
                    placeholder="∞"
                    onChange={(n) => setHostingPkg(p.id, { maxSubdomains: n })}
                  />
                </Field>
                <label className="flex items-center gap-1.5 pb-1 text-xs text-gray-600">
                  <input
                    type="checkbox"
                    checked={p.isFeatured}
                    onChange={(e) => setHostingPkg(p.id, { isFeatured: e.target.checked })}
                    className="h-4 w-4 accent-brand-600"
                  />
                  Most Popular
                </label>
                <label className="flex items-center gap-1.5 pb-1 text-xs text-gray-600">
                  <input
                    type="checkbox"
                    checked={p.isActive}
                    onChange={(e) => setHostingPkg(p.id, { isActive: e.target.checked })}
                    className="h-4 w-4 accent-brand-600"
                  />
                  Active
                </label>
              </div>
              <div className="mb-3">
                <Field label="Feature bullets (one per line)">
                  <FeaturesEditor
                    value={p.features}
                    onChange={(v) => setHostingPkg(p.id, { features: v })}
                  />
                </Field>
              </div>
              <PriceTable prices={p.prices} onChange={setHostingPrice} />
            </div>
          ))}
        </CardContent>
      </Card>

      {/* ── Email packages ───────────────────────────────── */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Mail className="h-4 w-4 text-brand-600" /> Email Packages
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-8">
          {email.map((p) => (
            <div key={p.id} className={p.isActive ? "" : "opacity-50"}>
              <div className="mb-3 flex flex-wrap items-end gap-x-4 gap-y-3">
                <Field label="Plan name">
                  <TextInput
                    value={p.name}
                    onChange={(v) => setEmailPkg(p.id, { name: v })}
                    className="w-44 font-semibold"
                  />
                </Field>
                <Field label="Tagline">
                  <TextInput
                    value={p.shortDescription ?? ""}
                    onChange={(v) => setEmailPkg(p.id, { shortDescription: v })}
                    className="w-72"
                  />
                </Field>
                <Field label="Mailboxes">
                  <IntInput
                    value={p.maxMailboxes}
                    onChange={(n) => setEmailPkg(p.id, { maxMailboxes: n ?? 0 })}
                  />
                </Field>
                <Field label="Quota (GB/mailbox)">
                  <IntInput
                    value={p.mailboxQuotaGB}
                    onChange={(n) => setEmailPkg(p.id, { mailboxQuotaGB: n ?? 0 })}
                  />
                </Field>
                <label className="flex items-center gap-1.5 pb-1 text-xs text-gray-600">
                  <input
                    type="checkbox"
                    checked={p.isFeatured}
                    onChange={(e) => setEmailPkg(p.id, { isFeatured: e.target.checked })}
                    className="h-4 w-4 accent-brand-600"
                  />
                  Most Popular
                </label>
                <label className="flex items-center gap-1.5 pb-1 text-xs text-gray-600">
                  <input
                    type="checkbox"
                    checked={p.isActive}
                    onChange={(e) => setEmailPkg(p.id, { isActive: e.target.checked })}
                    className="h-4 w-4 accent-brand-600"
                  />
                  Active
                </label>
              </div>
              <div className="mb-3">
                <Field label="Feature bullets (one per line)">
                  <FeaturesEditor
                    value={p.features}
                    onChange={(v) => setEmailPkg(p.id, { features: v })}
                  />
                </Field>
              </div>
              <PriceTable prices={p.prices} onChange={setEmailPrice} />
            </div>
          ))}
        </CardContent>
      </Card>

      {/* ── Domain extensions ────────────────────────────── */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Globe className="h-4 w-4 text-brand-600" /> Domain Extensions (TLDs)
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-gray-500">
                  <th className="py-1 pr-3 font-medium">TLD</th>
                  <th className="py-1 pr-3 font-medium">Registration</th>
                  <th className="py-1 pr-3 font-medium">Renewal</th>
                  <th className="py-1 pr-3 font-medium">Transfer</th>
                  <th className="py-1 pr-3 font-medium">Currency</th>
                  <th className="py-1 pr-3 font-medium">Shown on site as</th>
                  <th className="py-1 pr-3 font-medium">Featured</th>
                  <th className="py-1 font-medium">Active</th>
                </tr>
              </thead>
              <tbody>
                {extensions.map((e) => (
                  <tr key={e.id} className="border-b last:border-0">
                    <td className="py-2 pr-3 font-mono font-semibold text-navy-900">
                      {e.tld}
                    </td>
                    <td className="py-2 pr-3">
                      <MoneyInput
                        value={e.registrationPrice}
                        onChange={(n) => setExt(e.id, { registrationPrice: n ?? 0 })}
                      />
                    </td>
                    <td className="py-2 pr-3">
                      <MoneyInput
                        value={e.renewalPrice}
                        onChange={(n) => setExt(e.id, { renewalPrice: n ?? 0 })}
                      />
                    </td>
                    <td className="py-2 pr-3">
                      <MoneyInput
                        value={e.transferPrice}
                        placeholder="—"
                        onChange={(n) => setExt(e.id, { transferPrice: n })}
                      />
                    </td>
                    <td className="py-2 pr-3">
                      <CurrencyInput
                        value={e.currency}
                        onChange={(v) => setExt(e.id, { currency: v })}
                      />
                    </td>
                    <td className="py-2 pr-3 whitespace-nowrap text-xs font-medium text-brand-700">
                      {fmt(e.registrationPrice, e.currency)}/yr
                    </td>
                    <td className="py-2 pr-3">
                      <input
                        type="checkbox"
                        checked={e.isFeatured}
                        onChange={(ev) => setExt(e.id, { isFeatured: ev.target.checked })}
                        className="h-4 w-4 accent-brand-600"
                      />
                    </td>
                    <td className="py-2">
                      <input
                        type="checkbox"
                        checked={e.isActive}
                        onChange={(ev) => setExt(e.id, { isActive: ev.target.checked })}
                        className="h-4 w-4 accent-brand-600"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
