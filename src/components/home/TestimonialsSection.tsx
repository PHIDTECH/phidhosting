import React from "react";
import Link from "next/link";
import { Globe, Server, Mail, Shield } from "lucide-react";
import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";

async function _getStats() {
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const [tldCount, activeHosting, activeEmail, activeDomains, monitorRows] = await Promise.all([
    prisma.domainExtension.count({ where: { isActive: true } }),
    prisma.hostingAccount.count({ where: { status: "ACTIVE" } }),
    prisma.emailService.count({ where: { status: "ACTIVE" } }),
    prisma.domain.count({ where: { status: "ACTIVE" } }),
    prisma.serverMonitorRecord.findMany({
      where: { checkedAt: { gte: thirtyDaysAgo } },
      select: { status: true },
    }),
  ]);

  // Real uptime over the last 30 days from server monitor checks
  let uptime = "99.9%";
  if (monitorRows.length >= 10) {
    const up = monitorRows.filter((r) => r.status === "UP" || r.status === "OK").length;
    uptime = `${((up / monitorRows.length) * 100).toFixed(1)}%`;
  }

  return {
    tlds: tldCount > 0 ? `${tldCount}+` : "27+",
    services: activeHosting + activeEmail + activeDomains,
    uptime,
  };
}

const getStats = unstable_cache(_getStats, ["home-platform-stats"], { revalidate: 3600 });

export async function TestimonialsSection() {
  const s = await getStats().catch(() => ({ tlds: "27+", services: 0, uptime: "99.9%" }));

  const stats = [
    { icon: Globe, value: s.tlds, label: "Domain extensions", sub: ".co.tz, .com, .net, .africa and more" },
    { icon: Server, value: s.services > 0 ? `${s.services}` : "NVMe", label: s.services > 0 ? "Active services running" : "SSD infrastructure", sub: s.services > 0 ? "Hosting, email and domains under management" : "Fast storage on every hosting plan" },
    { icon: Mail, value: "24/7", label: "Ticket support", sub: "Technical help whenever you need it" },
    { icon: Shield, value: s.uptime, label: s.uptime === "99.9%" ? "Uptime commitment" : "Uptime (last 30 days)", sub: "Measured across our hosting platform" },
  ];

  return (
    <section className="section bg-[#0d1b2e]">
      <div className="container">
        <div className="text-center mb-12">
          <p className="text-xs font-semibold uppercase tracking-widest text-brand-400 mb-3">
            By the numbers
          </p>
          <h2 className="font-heading text-3xl font-bold text-white mb-3">
            Trusted by businesses across Tanzania.
          </h2>
          <p className="text-slate-400 max-w-xl mx-auto text-sm">
            We&apos;re a local hosting provider committed to reliable, affordable infrastructure for Tanzanian businesses and organisations.
          </p>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-10">
          {stats.map((s) => (
            <div key={s.label} className="rounded-lg border border-white/10 bg-white/5 p-5 text-center">
              <s.icon className="h-6 w-6 text-brand-400 mx-auto mb-3" />
              <p className="text-3xl font-bold text-white mb-1">{s.value}</p>
              <p className="text-sm font-medium text-slate-200">{s.label}</p>
              <p className="text-xs text-slate-500 mt-0.5">{s.sub}</p>
            </div>
          ))}
        </div>

        <div className="text-center">
          <Link
            href="/register"
            className="inline-flex items-center gap-2 rounded-md bg-brand-600 hover:bg-brand-700 px-6 py-3 text-sm font-semibold text-white transition-colors"
          >
            Get started today
          </Link>
          <p className="text-xs text-slate-500 mt-3">No credit card required. Free account setup.</p>
        </div>
      </div>
    </section>
  );
}
