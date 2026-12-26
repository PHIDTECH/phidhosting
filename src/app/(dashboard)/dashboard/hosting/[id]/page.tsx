import { auth } from "@/lib/auth";
import { redirect, notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import Link from "next/link";
import { format } from "date-fns";
import {
  Server, ArrowLeft, ExternalLink, RefreshCw, AlertTriangle,
  HardDrive, Wifi, Mail, Database, Globe, Shield, Clock,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { HostingAccountActions } from "./HostingAccountActions";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Hosting Details" };

function statusBadge(status: string) {
  const map: Record<string, string> = {
    ACTIVE: "badge-green", PENDING: "badge-blue", PROVISIONING: "badge-blue",
    SUSPENDED: "badge-red", CANCELLED: "badge-gray", EXPIRED: "badge-red", TERMINATED: "badge-gray",
  };
  return map[status] ?? "badge-gray";
}

function billingLabel(period: string) {
  const map: Record<string, string> = {
    MONTHLY: "Monthly", QUARTERLY: "Quarterly", SEMI_ANNUALLY: "Semi-Annual",
    ANNUALLY: "Annual", BIENNIALLY: "2 Years", TRIENNIALLY: "3 Years",
  };
  return map[period] ?? period;
}

export default async function HostingDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const { id } = await params;

  const account = await prisma.hostingAccount.findFirst({
    where: { id, userId: session.user.id },
    include: {
      package: { include: { pricing: true } },
      server: true,
      provisioningJobs: {
        orderBy: { createdAt: "desc" },
        take: 5,
        include: { logs: { orderBy: { createdAt: "desc" }, take: 3 } },
      },
      subscription: true,
    },
  });

  if (!account) notFound();

  const price = account.package.pricing.find(
    (p) => p.billingPeriod === account.billingPeriod && p.isActive
  );

  const daysUntilExpiry = account.expiryDate
    ? Math.ceil((new Date(account.expiryDate).getTime() - Date.now()) / 86400000)
    : null;

  const expiryWarning = daysUntilExpiry !== null && daysUntilExpiry <= 14 && account.status === "ACTIVE";

  // Other available packages on the same server (for upgrade/downgrade)
  const otherPackages = await prisma.hostingPackage.findMany({
    where: {
      isActive: true,
      id: { not: account.packageId },
      ...(account.server ? { OR: [{ serverId: account.server.id }, { serverId: null }] } : {}),
    },
    include: { pricing: { where: { billingPeriod: account.billingPeriod, isActive: true } } },
    orderBy: { sortOrder: "asc" },
    take: 10,
  });

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Header */}
      <div className="flex items-center gap-4">
        <Link href="/dashboard/hosting" className="text-slate-400 hover:text-slate-600 transition-colors">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div className="flex-1">
          <h1 className="font-heading text-2xl font-bold text-slate-900">{account.domain}</h1>
          <p className="text-sm text-slate-500">{account.package.name}</p>
        </div>
        <span className={statusBadge(account.status)}>{account.status}</span>
      </div>

      {/* Expiry warning */}
      {expiryWarning && (
        <div className="rounded-lg border border-orange-200 bg-orange-50 px-4 py-3 flex items-center gap-3 text-sm text-orange-800">
          <AlertTriangle className="h-4 w-4 flex-shrink-0" />
          Your hosting expires in <strong>{daysUntilExpiry} day{daysUntilExpiry === 1 ? "" : "s"}</strong>.
          Renew now to avoid interruption.
          <Link href="/dashboard/invoices" className="ml-auto font-semibold underline whitespace-nowrap">View Invoice</Link>
        </div>
      )}

      {account.status === "SUSPENDED" && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 flex items-center gap-3 text-sm text-red-800">
          <AlertTriangle className="h-4 w-4 flex-shrink-0" />
          <div>
            <strong>Account suspended.</strong>{account.suspendReason ? ` Reason: ${account.suspendReason}` : ""}
            {" "}To reactivate, please settle any outstanding invoices.
          </div>
          <Link href="/dashboard/invoices" className="ml-auto font-semibold underline whitespace-nowrap">Pay Invoice</Link>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Service Details */}
        <div className="md:col-span-2 space-y-6">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                <Server className="h-4 w-4 text-brand-600" /> Service Details
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <Row label="Domain" value={account.domain} />
              <Row label="Package" value={account.package.name} />
              <Row label="Billing Cycle" value={billingLabel(account.billingPeriod)} />
              {price && <Row label="Renewal Price" value={`${price.currency} ${price.price.toFixed(2)}`} />}
              <Row
                label="Registered"
                value={account.startDate ? format(new Date(account.startDate), "dd MMM yyyy") : "Pending"}
              />
              <Row
                label="Next Due Date"
                value={account.expiryDate
                  ? <span className={expiryWarning ? "text-orange-600 font-semibold" : ""}>
                      {format(new Date(account.expiryDate), "dd MMM yyyy")}
                    </span>
                  : "—"}
              />
              {account.server && <Row label="Server" value={account.server.name} />}
              {account.username && <Row label="cPanel Username" value={<code className="font-mono bg-slate-100 px-1 rounded">{account.username}</code>} />}
            </CardContent>
          </Card>

          {/* Resource Usage */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                <HardDrive className="h-4 w-4 text-purple-600" /> Resource Limits
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-4 text-sm">
              <ResourceStat
                icon={<HardDrive className="h-4 w-4" />}
                label="Disk Storage"
                used={account.storageUsedMB != null ? `${(account.storageUsedMB / 1024).toFixed(1)} GB used` : null}
                limit={`${account.package.storageGB} GB`}
              />
              <ResourceStat
                icon={<Wifi className="h-4 w-4" />}
                label="Bandwidth"
                used={account.bandwidthUsedMB != null ? `${(account.bandwidthUsedMB / 1024).toFixed(1)} GB used` : null}
                limit={account.package.bandwidthGB ? `${account.package.bandwidthGB} GB / mo` : "Unlimited"}
              />
              <ResourceStat
                icon={<Globe className="h-4 w-4" />}
                label="Websites"
                limit={`${account.package.maxWebsites}`}
              />
              <ResourceStat
                icon={<Mail className="h-4 w-4" />}
                label="Email Accounts"
                limit={account.package.maxEmailAccounts != null ? `${account.package.maxEmailAccounts}` : "Unlimited"}
              />
              <ResourceStat
                icon={<Database className="h-4 w-4" />}
                label="Databases"
                limit={account.package.maxDatabases != null ? `${account.package.maxDatabases}` : "Unlimited"}
              />
              <ResourceStat
                icon={<Shield className="h-4 w-4" />}
                label="Free SSL"
                limit={account.package.sslIncluded ? "Included" : "Not included"}
              />
            </CardContent>
          </Card>

          {/* Provisioning history */}
          {account.provisioningJobs.length > 0 && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                  <Clock className="h-4 w-4 text-slate-500" /> Recent Activity
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {account.provisioningJobs.map((job) => (
                  <div key={job.id} className="flex items-center justify-between gap-2 py-1 border-b border-slate-50 last:border-0">
                    <span className="text-slate-600">{job.type.replace(/_/g, " ")}</span>
                    <span className={`font-medium ${job.status === "COMPLETED" ? "text-green-600" : job.status === "FAILED" ? "text-red-600" : "text-blue-600"}`}>
                      {job.status}
                    </span>
                    <span className="text-slate-400">{format(new Date(job.createdAt), "dd MMM HH:mm")}</span>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>

        {/* Actions sidebar */}
        <div className="space-y-4">
          {/* cPanel access */}
          {account.status === "ACTIVE" && account.username && (
            <Card>
              <CardContent className="pt-4 pb-4">
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3">Quick Access</p>
                <a
                  href={`/api/dashboard/hosting/${account.id}/cpanel`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-primary w-full flex items-center justify-center gap-2 text-sm"
                >
                  <ExternalLink className="h-4 w-4" />
                  Open cPanel
                </a>
              </CardContent>
            </Card>
          )}

          {account.status === "PROVISIONING" && (
            <Card>
              <CardContent className="pt-4 pb-4 text-center text-sm text-slate-500">
                <RefreshCw className="h-6 w-6 animate-spin mx-auto mb-2 text-blue-500" />
                Your hosting is being provisioned. This usually takes a few minutes.
              </CardContent>
            </Card>
          )}

          {/* Account actions */}
          <HostingAccountActions
            accountId={account.id}
            status={account.status}
            currentPackageId={account.packageId}
            otherPackages={otherPackages.map((p) => ({
              id: p.id,
              name: p.name,
              cPanelPackageName: p.cPanelPackageName,
              price: p.pricing[0]?.price ?? null,
              currency: p.pricing[0]?.currency ?? "USD",
            }))}
          />
        </div>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <span className="text-slate-500 shrink-0">{label}</span>
      <span className="font-medium text-slate-800 text-right">{value}</span>
    </div>
  );
}

function ResourceStat({ icon, label, used, limit }: {
  icon: React.ReactNode; label: string; used?: string | null; limit: string;
}) {
  return (
    <div className="flex items-start gap-2">
      <span className="text-slate-400 mt-0.5">{icon}</span>
      <div>
        <p className="font-medium text-slate-700">{label}</p>
        {used && <p className="text-xs text-slate-500">{used}</p>}
        <p className="text-xs text-slate-400">{limit}</p>
      </div>
    </div>
  );
}
