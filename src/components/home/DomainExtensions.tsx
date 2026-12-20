"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { formatCurrency } from "@/lib/utils";

const extensions = [
  { tld: ".com", desc: "Global standard" },
  { tld: ".co.tz", desc: "Tanzania identity" },
  { tld: ".net", desc: "Network services" },
  { tld: ".org", desc: "Organisations" },
  { tld: ".or.tz", desc: "TZ organisations" },
  { tld: ".biz", desc: "Business" },
  { tld: ".info", desc: "Information" },
  { tld: ".ac.tz", desc: "Academic TZ" },
];

export function DomainExtensions() {
  const [prices, setPrices] = useState<Record<string, { price: number; currency: string }>>({});

  useEffect(() => {
    fetch("/api/domains/extensions")
      .then((r) => r.json())
      .then((d) => {
        const map: Record<string, { price: number; currency: string }> = {};
        for (const e of d.extensions ?? []) {
          map[e.tld] = { price: e.registrationPrice, currency: e.currency };
        }
        setPrices(map);
      })
      .catch(() => {});
  }, []);

  return (
    <section className="section bg-white">
      <div className="container">
        <div className="text-center mb-12">
          <h2 className="font-heading text-3xl sm:text-4xl font-bold text-slate-900 mb-4">
            Register Your Perfect Domain
          </h2>
          <p className="text-lg text-slate-500 max-w-xl mx-auto">
            Choose from popular international domains and local Tanzanian extensions.
          </p>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-4 mb-10">
          {extensions.map((ext) => (
            <Link
              key={ext.tld}
              href={`/domains?tld=${ext.tld.replace(".", "")}`}
              className="card p-4 text-center hover:border-brand-300 hover:shadow-md transition-all group"
            >
              <div className="font-heading font-bold text-xl text-brand-700 group-hover:text-brand-800 mb-1">
                {ext.tld}
              </div>
              <div className="text-xs font-semibold text-slate-900 mb-0.5">
                {prices[ext.tld] ? formatCurrency(prices[ext.tld].price, prices[ext.tld].currency) : "—"}
              </div>
              <div className="text-xs text-slate-400">{ext.desc}</div>
            </Link>
          ))}
        </div>
        <div className="text-center">
          <Link
            href="/domains"
            className="inline-flex items-center gap-2 text-brand-600 font-semibold hover:text-brand-700 text-sm"
          >
            View all domain extensions <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </section>
  );
}
