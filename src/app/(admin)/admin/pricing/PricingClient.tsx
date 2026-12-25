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

type Pkg = { id: string; name: string; slug: string; prices: PriceRow[] };

const PERIOD_LABELS: Record<string, string> = {
  MONTHLY: "Monthly",
  QUARTERLY: "Quarterly",
  SEMI_ANNUALLY: "Semi-Annual",
  ANNUALLY: "Annual",
  BIENNIALLY: "2 Years",
};

const num = (v: string) => (v === "" ? 0 : parseFloat(v));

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
      className="w-28 rounded-md border border-gray-300 px-2 py-1.5 text-sm focus:border-brand-500 focus:outline-none"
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

export function PricingClient({
  extensions: initExts,
  hostingPackages: initHosting,
  emailPackages: initEmail,
}: {
  extensions: Ext[];
  hostingPackages: Pkg[];
  emailPackages: Pkg[];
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

  const setPkgPrice = (
    list: Pkg[],
    setList: (f: (xs: Pkg[]) => Pkg[]) => void,
    priceId: string,
    patch: Partial<PriceRow>
  ) =>
    setList((xs) =>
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

  const PackageSection = ({
    title,
    icon: Icon,
    packages,
    setList,
  }: {
    title: string;
    icon: React.ElementType;
    packages: Pkg[];
    setList: (f: (xs: Pkg[]) => Pkg[]) => void;
  }) => (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Icon className="h-4 w-4 text-brand-600" /> {title}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        {packages.map((p) => (
          <div key={p.id}>
            <p className="mb-2 text-sm font-semibold text-navy-900">
              {p.name} <span className="font-normal text-gray-400">/{p.slug}</span>
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-gray-500">
                    <th className="py-1 pr-3 font-medium">Period</th>
                    <th className="py-1 pr-3 font-medium">Price</th>
                    <th className="py-1 pr-3 font-medium">Compare-at</th>
                    <th className="py-1 pr-3 font-medium">Currency</th>
                    <th className="py-1 font-medium">Active</th>
                  </tr>
                </thead>
                <tbody>
                  {p.prices.map((pr) => (
                    <tr key={pr.id} className="border-b last:border-0">
                      <td className="py-2 pr-3 text-gray-700">
                        {PERIOD_LABELS[pr.billingPeriod] || pr.billingPeriod}
                      </td>
                      <td className="py-2 pr-3">
                        <MoneyInput
                          value={pr.price}
                          onChange={(n) =>
                            setPkgPrice(packages, setList, pr.id, { price: n ?? 0 })
                          }
                        />
                      </td>
                      <td className="py-2 pr-3">
                        <MoneyInput
                          value={pr.compareAtPrice}
                          placeholder="—"
                          onChange={(n) =>
                            setPkgPrice(packages, setList, pr.id, { compareAtPrice: n })
                          }
                        />
                      </td>
                      <td className="py-2 pr-3">
                        <CurrencyInput
                          value={pr.currency}
                          onChange={(v) =>
                            setPkgPrice(packages, setList, pr.id, { currency: v })
                          }
                        />
                      </td>
                      <td className="py-2">
                        <input
                          type="checkbox"
                          checked={pr.isActive}
                          onChange={(e) =>
                            setPkgPrice(packages, setList, pr.id, {
                              isActive: e.target.checked,
                            })
                          }
                          className="h-4 w-4 accent-brand-600"
                        />
                      </td>
                    </tr>
                  ))}
                  {p.prices.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-2 text-xs text-gray-400">
                        No price rows — add them via the seed script.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="flex items-center gap-2 font-heading text-2xl font-bold text-navy-900">
            <Tag className="h-6 w-6 text-brand-600" /> Pricing
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            Edit prices shown on the homepage, pricing page, and checkout.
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
          <CheckCircle className="h-4 w-4" /> Prices updated — live immediately.
        </div>
      )}

      <PackageSection
        title="Hosting Packages"
        icon={Server}
        packages={hosting}
        setList={setHosting}
      />

      <PackageSection
        title="Email Packages"
        icon={Mail}
        packages={email}
        setList={setEmail}
      />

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
                        onChange={(n) =>
                          setExt(e.id, { registrationPrice: n ?? 0 })
                        }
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
                    <td className="py-2 pr-3">
                      <input
                        type="checkbox"
                        checked={e.isFeatured}
                        onChange={(ev) =>
                          setExt(e.id, { isFeatured: ev.target.checked })
                        }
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
