"use client";
import React, { Suspense, useState, useEffect, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import {
  Search, CheckCircle2, XCircle, Loader2, ArrowRight, Globe,
  ShoppingCart, AlertCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/utils";
import Link from "next/link";

const ALL_TLDS = [
  { tld: ".com", desc: "Global standard" },
  { tld: ".co.tz", desc: "Tanzania identity" },
  { tld: ".net", desc: "Network services" },
  { tld: ".org", desc: "Organisations" },
  { tld: ".or.tz", desc: "TZ organisations" },
  { tld: ".ac.tz", desc: "Academic TZ" },
  { tld: ".go.tz", desc: "Government TZ" },
  { tld: ".biz", desc: "Business" },
  { tld: ".info", desc: "Information" },
];

interface ExtInfo {
  tld: string;
  registrationPrice: number;
  renewalPrice: number | null;
  transferPrice: number | null;
  currency: string;
  isFeatured: boolean;
  eligibilityReq: string | null;
}

interface CheckResult {
  domain: string;
  tld: string;
  available: boolean;
  supported: boolean;
  sandbox?: boolean;
  registrationPrice?: number;
  renewalPrice?: number;
  currency?: string;
  eligibilityReq?: string;
  message?: string;
}

export default function DomainsPage() {
  return (
    <Suspense fallback={null}>
      <DomainsPageInner />
    </Suspense>
  );
}

function DomainsPageInner() {
  const searchParams = useSearchParams();
  const initialSearch = searchParams.get("search") || "";

  const [query, setQuery] = useState(initialSearch);
  const [input, setInput] = useState(initialSearch);
  const [results, setResults] = useState<CheckResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [cart, setCart] = useState<string[]>([]);
  const [extensions, setExtensions] = useState<ExtInfo[]>([]);

  useEffect(() => {
    fetch("/api/domains/extensions")
      .then((r) => r.json())
      .then((d) => setExtensions(d.extensions ?? []))
      .catch(() => {});
  }, []);

  const checkDomain = useCallback(async (domain: string) => {
    const name = domain.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/$/, "");
    if (!name) return;

    setLoading(true);
    setResults([]);

    const hasTld = name.includes(".");
    const tlds = (extensions.length ? extensions.map((e) => e.tld) : ALL_TLDS.map((e) => e.tld))
      .filter((t) => t !== ".go.tz" && t !== ".ac.tz");
    const domainsToCHeck = hasTld ? [name] : tlds.map((t) => name + t);

    try {
      const checks = await Promise.all(
        domainsToCHeck.map((d) =>
          fetch(`/api/domains/check?domain=${encodeURIComponent(d)}`).then((r) => r.json())
        )
      );
      setResults(checks);
    } catch {
      setResults([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialSearch) {
      checkDomain(initialSearch);
    }
  }, [initialSearch, checkDomain]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setQuery(input);
    checkDomain(input);
  };

  const toggleCart = (domain: string) => {
    setCart((prev) =>
      prev.includes(domain) ? prev.filter((d) => d !== domain) : [...prev, domain]
    );
  };

  return (
    <div>
      {/* Hero */}
      <section className="gradient-hero py-16 lg:py-24">
        <div className="container">
          <div className="mx-auto max-w-3xl text-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-brand-400/30 bg-brand-500/10 px-4 py-1.5 text-sm text-brand-300 mb-6">
              <Globe className="h-4 w-4" />
              Domain Registration
            </div>
            <h1 className="font-heading text-4xl sm:text-5xl font-bold text-white mb-4">
              Find Your Perfect Domain
            </h1>
            <p className="text-slate-300 text-lg mb-10">
              Search from hundreds of domain extensions. Register your brand online today.
            </p>

            <form onSubmit={handleSubmit} className="mx-auto max-w-2xl">
              <div className="flex flex-col sm:flex-row gap-3 p-2 rounded-2xl bg-white/10 backdrop-blur border border-white/20 shadow-xl">
                <div className="flex-1 relative">
                  <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-400" />
                  <input
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Search for your domain name..."
                    className="w-full h-12 pl-12 pr-4 rounded-xl bg-white text-slate-900 placeholder-slate-400 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-brand-500/40"
                  />
                </div>
                <Button
                  type="submit"
                  size="lg"
                  loading={loading}
                  className="sm:w-auto w-full h-12 rounded-xl font-semibold"
                >
                  Search
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </form>
          </div>
        </div>
      </section>

      {/* Results */}
      {(loading || results.length > 0) && (
        <section className="py-10 bg-slate-50">
          <div className="container max-w-4xl">
            {loading ? (
              <div className="text-center py-16">
                <Loader2 className="h-8 w-8 mx-auto animate-spin text-brand-600 mb-3" />
                <p className="text-slate-500 text-sm">Checking domain availability…</p>
              </div>
            ) : (
              <>
                <h2 className="font-heading font-bold text-xl text-slate-900 mb-6">
                  Results for &quot;{query}&quot;
                </h2>
                <div className="space-y-3">
                  {results.map((r) => (
                    <div
                      key={r.domain}
                      className={`card p-4 flex items-center justify-between gap-4 ${
                        r.available ? "border-accent-200 bg-accent-50/30" : ""
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {r.available ? (
                          <CheckCircle2 className="h-5 w-5 text-accent-600 shrink-0" />
                        ) : (
                          <XCircle className="h-5 w-5 text-slate-400 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <p className={`font-semibold text-sm ${r.available ? "text-slate-900" : "text-slate-400 line-through"}`}>
                            {r.domain}
                          </p>
                          {r.available && r.eligibilityReq && (
                            <p className="text-xs text-orange-600 mt-0.5 flex items-center gap-1">
                              <AlertCircle className="h-3 w-3" />
                              {r.eligibilityReq}
                            </p>
                          )}
                          {!r.available && (
                            <p className="text-xs text-slate-400 mt-0.5">Not available</p>
                          )}
                        </div>
                      </div>
                      {r.available && r.registrationPrice ? (
                        <div className="flex items-center gap-4 shrink-0">
                          <div className="text-right hidden sm:block">
                            <p className="font-bold text-slate-900">
                              {formatCurrency(r.registrationPrice, r.currency || "TZS")}
                            </p>
                            <p className="text-xs text-slate-400">/year</p>
                          </div>
                          <Button
                            size="sm"
                            variant={cart.includes(r.domain) ? "default" : "outline"}
                            onClick={() => toggleCart(r.domain)}
                            className="gap-2"
                          >
                            <ShoppingCart className="h-4 w-4" />
                            {cart.includes(r.domain) ? "Added" : "Add to Cart"}
                          </Button>
                        </div>
                      ) : (
                        <span className="badge-gray shrink-0">Taken</span>
                      )}
                    </div>
                  ))}
                </div>

                {cart.length > 0 && (
                  <div className="mt-6 p-4 rounded-xl bg-brand-50 border border-brand-200 flex items-center justify-between gap-4">
                    <div>
                      <p className="font-semibold text-brand-900 text-sm">
                        {cart.length} domain{cart.length > 1 ? "s" : ""} selected
                      </p>
                      <p className="text-xs text-brand-600 mt-0.5">{cart.join(", ")}</p>
                    </div>
                    <Link href={`/checkout?type=domain&domains=${cart.join(",")}`}>
                      <Button size="sm">
                        Continue to Checkout
                        <ArrowRight className="h-4 w-4" />
                      </Button>
                    </Link>
                  </div>
                )}
              </>
            )}
          </div>
        </section>
      )}

      {/* All TLD Pricing */}
      <section className="section bg-white" id="extensions">
        <div className="container">
          <div className="text-center mb-12">
            <h2 className="font-heading text-3xl sm:text-4xl font-bold text-slate-900 mb-4">
              Domain Extensions & Pricing
            </h2>
            <p className="text-lg text-slate-500 max-w-xl mx-auto">
              Choose from popular international and local Tanzanian domain extensions.
            </p>
          </div>

          <div className="overflow-x-auto max-w-5xl mx-auto card">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left">
                  <th className="px-5 py-4 font-semibold text-slate-900">Extension</th>
                  <th className="px-5 py-4 font-semibold text-slate-900">Registration</th>
                  <th className="px-5 py-4 font-semibold text-slate-900">Renewal</th>
                  <th className="px-5 py-4 font-semibold text-slate-900">Transfer</th>
                </tr>
              </thead>
              <tbody>
                {(extensions.length ? extensions : ALL_TLDS.map((e) => ({
                  tld: e.tld,
                  registrationPrice: 0,
                  renewalPrice: null,
                  transferPrice: null,
                  currency: "TZS",
                  isFeatured: false,
                  eligibilityReq: null,
                }))).map((ext) => (
                  <tr key={ext.tld} className="border-b border-slate-50 last:border-0 hover:bg-slate-50/60 align-top">
                    <td className="px-5 py-3.5">
                      <span className="font-heading font-bold text-lg text-brand-700">{ext.tld}</span>
                      {ext.eligibilityReq && (
                        <p className="text-xs text-amber-600 mt-0.5 max-w-[220px]">
                          {ext.eligibilityReq}
                        </p>
                      )}
                    </td>
                    <td className="px-5 py-3.5 font-semibold text-slate-900 whitespace-nowrap">
                      {ext.registrationPrice ? formatCurrency(ext.registrationPrice, ext.currency) : "—"}
                      <span className="block text-xs font-normal text-slate-400">/year</span>
                    </td>
                    <td className="px-5 py-3.5 text-slate-700 whitespace-nowrap">
                      {ext.renewalPrice != null ? formatCurrency(ext.renewalPrice, ext.currency) : "—"}
                      <span className="block text-xs text-slate-400">/year</span>
                    </td>
                    <td className="px-5 py-3.5 text-slate-700 whitespace-nowrap">
                      {ext.transferPrice != null ? formatCurrency(ext.transferPrice, ext.currency) : "—"}
                      <span className="block text-xs text-slate-400">one-time</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="text-center text-xs text-slate-400 mt-6">
            All prices are per year in TZS unless stated otherwise, exclusive of any applicable taxes
            (e.g. VAT where charged by the registry). Extensions marked with eligibility notes
            may require supporting documents.
          </p>
        </div>
      </section>

      {/* Transparency: transfer, ownership, reselling */}
      <section className="section-sm bg-slate-50 border-t border-slate-100">
        <div className="container max-w-4xl">
          <h2 className="font-heading text-2xl font-bold text-slate-900 text-center mb-8">
            Good to Know Before You Register
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            {[
              {
                title: "Domain Ownership",
                desc: "Domains are registered in your name — you are the legal registrant and can manage, renew, or transfer your domain at any time through your PHIDHOSTING dashboard.",
              },
              {
                title: "Transferring a Domain",
                desc: "To transfer a domain to PHIDHOSTING: unlock it at your current provider, get the EPP/authorization code, and place a transfer order. Transfers add 1 year of registration. Domains cannot be transferred within 60 days of a new registration or previous transfer.",
              },
              {
                title: "How We Register Domains",
                desc: "PHIDHOSTING registers international domains (.com, .net, .org…) through accredited domain registrars on your behalf. Tanzania domains (.co.tz, .or.tz…) are registered with the tzNIC registry — some require proof of Tanzanian presence or business registration.",
              },
            ].map((item) => (
              <div key={item.title} className="card p-5">
                <h3 className="font-heading font-bold text-slate-900 mb-2">{item.title}</h3>
                <p className="text-xs text-slate-500 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="section-sm bg-brand-600 text-white">
        <div className="container text-center">
          <h2 className="font-heading text-2xl sm:text-3xl font-bold text-white mb-3">
            Ready to claim your domain?
          </h2>
          <p className="text-brand-200 mb-8">Create a free account and register your domain in minutes.</p>
          <div className="flex flex-wrap justify-center gap-4">
            <Link href="/register">
              <Button variant="secondary" size="lg" className="font-semibold">
                Get Started Free
              </Button>
            </Link>
            <Link href="/hosting">
              <Button variant="outline" size="lg" className="border-white/30 bg-white/10 text-white hover:bg-white/20 font-semibold">
                Also Need Hosting?
              </Button>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
