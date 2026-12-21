import { auth } from "@/lib/auth";
import { redirect, notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import Link from "next/link";
import { format, differenceInDays } from "date-fns";
import { Globe, ArrowLeft, Clock, AlertCircle, Shield, RefreshCw, Server } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DomainActions } from "./DomainActions";
import type { Metadata } from "next";

export async function generateMetadata({ params }: { params: Promise<{ domainName: string }> }): Promise<Metadata> {
  const { domainName } = await params;
  return { title: `Domain — ${decodeURIComponent(domainName)}` };
}

export default async function DomainDetailPage({
  params,
}: {
  params: Promise<{ domainName: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const { domainName } = await params;
  const name = decodeURIComponent(domainName);

  const domain = await prisma.domain.findFirst({
    where: { domainName: name, userId: session.user.id },
    include: {
      extension: true,
      registrar: { select: { name: true, slug: true } },
      dnsRecords: { where: { isActive: true }, orderBy: { type: "asc" } },
    },
  });

  if (!domain) notFound();

  const now = new Date();
  const daysLeft = domain.expiryDate ? differenceInDays(new Date(domain.expiryDate), now) : null;
  const expiring = daysLeft !== null && daysLeft <= 60 && daysLeft > 0;
  const expired = daysLeft !== null && daysLeft <= 0;

  const nameservers = domain.nameservers
    ? domain.nameservers.split(",").map((s) => s.trim()).filter(Boolean)
    : [];

  return (
    <div className="space-y-6 max-w-3xl">
      {/* Back */}
      <div>
        <Link href="/dashboard/domains"
          className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-600 mb-3">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Domains
        </Link>
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-brand-50 p-2.5">
              <Globe className="h-5 w-5 text-brand-600" />
            </div>
            <div>
              <h1 className="font-heading text-xl font-bold text-slate-900">{domain.domainName}</h1>
              <p className="text-xs text-slate-400 mt-0.5">
                {domain.registrar?.name ?? "Unknown registrar"} &middot; {domain.tld}
              </p>
            </div>
          </div>
          <span className={
            domain.status === "ACTIVE" ? "badge-green" :
            domain.status === "PENDING" ? "badge-blue" :
            domain.status === "EXPIRED" ? "badge-red" : "badge-gray"
          }>
            {domain.status.replace(/_/g, " ")}
          </span>
        </div>
      </div>

      {/* Expiry warning */}
      {(expiring || expired) && (
        <div className={`flex items-start gap-3 rounded-lg p-4 border ${expired ? "bg-red-50 border-red-200" : "bg-orange-50 border-orange-200"}`}>
          <AlertCircle className={`h-4 w-4 mt-0.5 shrink-0 ${expired ? "text-red-500" : "text-orange-500"}`} />
          <div>
            <p className={`text-sm font-medium ${expired ? "text-red-700" : "text-orange-700"}`}>
              {expired ? "Domain has expired" : `Expires in ${daysLeft} day${daysLeft !== 1 ? "s" : ""}`}
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              {expired ? "Contact support to restore this domain." : "Renew before expiry to avoid interruption."}
            </p>
          </div>
        </div>
      )}

      {/* Overview */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Domain Details</CardTitle>
        </CardHeader>
        <CardContent className="divide-y divide-slate-100 text-sm">
          {[
            { label: "Domain name", value: domain.domainName },
            { label: "Status", value: domain.status.replace(/_/g, " ") },
            { label: "Registrar", value: domain.registrar?.name ?? "—" },
            { label: "Registration date", value: domain.registrationDate ? format(new Date(domain.registrationDate), "dd MMM yyyy") : "—" },
            { label: "Expiry date", value: domain.expiryDate ? (
              <span className={expired ? "text-red-600 font-medium" : expiring ? "text-orange-600" : ""}>
                {format(new Date(domain.expiryDate), "dd MMM yyyy")}
                {daysLeft !== null && ` (${daysLeft > 0 ? `${daysLeft}d left` : "expired"})`}
              </span>
            ) : "—" },
            { label: "Auto-renew", value: (
              <span className={domain.autoRenew ? "badge-green" : "badge-gray"}>
                {domain.autoRenew ? "Enabled" : "Disabled"}
              </span>
            ) },
            { label: "Transfer lock", value: (
              <span className={domain.transferLocked ? "badge-green" : "badge-orange"}>
                {domain.transferLocked ? "Locked" : "Unlocked"}
              </span>
            ) },
            { label: "Privacy protection", value: (
              <span className={domain.privacyProtection ? "badge-green" : "badge-gray"}>
                {domain.privacyProtection ? "Active" : "Off"}
              </span>
            ) },
            { label: "Registrant email", value: domain.registrantEmail ?? "—" },
            { label: "Registrant name", value: domain.registrantName ?? "—" },
          ].map(({ label, value }) => (
            <div key={label} className="flex items-center justify-between py-2.5">
              <span className="text-slate-500">{label}</span>
              <span className="font-medium text-slate-800 text-right">{value}</span>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Nameservers */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm flex items-center gap-1.5">
              <Server className="h-4 w-4 text-slate-500" /> Nameservers
            </CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          {nameservers.length === 0 ? (
            <p className="text-sm text-slate-400">No nameservers recorded.</p>
          ) : (
            <div className="space-y-1.5">
              {nameservers.map((ns, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="text-xs text-slate-400 w-4">{i + 1}.</span>
                  <code className="text-sm text-slate-700 font-mono">{ns}</code>
                </div>
              ))}
            </div>
          )}
          <p className="text-xs text-slate-400 mt-3">
            To point this domain to PHIDHOSTING servers, use our nameservers:
            <span className="font-mono ml-1">ns1.phidhosting.com</span> &amp;{" "}
            <span className="font-mono">ns2.phidhosting.com</span>
          </p>
        </CardContent>
      </Card>

      {/* DNS Records */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center gap-1.5">
            <Shield className="h-4 w-4 text-slate-500" /> DNS Records
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {domain.dnsRecords.length === 0 ? (
            <p className="text-sm text-slate-400 px-5 py-4">No DNS records stored locally.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50">
                    <th className="px-4 py-2 text-left font-semibold text-slate-500">Type</th>
                    <th className="px-4 py-2 text-left font-semibold text-slate-500">Name</th>
                    <th className="px-4 py-2 text-left font-semibold text-slate-500">Value</th>
                    <th className="px-4 py-2 text-left font-semibold text-slate-500">TTL</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {domain.dnsRecords.map((rec) => (
                    <tr key={rec.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2">
                        <span className="inline-block rounded bg-slate-100 px-1.5 py-0.5 font-mono font-semibold text-slate-700">
                          {rec.type}
                        </span>
                      </td>
                      <td className="px-4 py-2 font-mono text-slate-700 max-w-[150px] truncate">{rec.name}</td>
                      <td className="px-4 py-2 font-mono text-slate-600 max-w-[250px] truncate">{rec.value}</td>
                      <td className="px-4 py-2 text-slate-400">{rec.ttl}s</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Actions */}
      <DomainActions
        domainId={domain.id}
        domainName={domain.domainName}
        status={domain.status}
        autoRenew={domain.autoRenew}
        transferLocked={domain.transferLocked}
        expiryDate={domain.expiryDate?.toISOString() ?? null}
        registrarSlug={domain.registrar?.slug ?? null}
      />
    </div>
  );
}
