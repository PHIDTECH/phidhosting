import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import Link from "next/link";
import { format, differenceInDays } from "date-fns";
import { RefreshCw, AlertTriangle, CheckCircle2, Clock } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { RenewalsActions } from "./RenewalsActions";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Renewals" };

const ALLOWED = ["SUPER_ADMIN", "ADMIN", "HOSTING_MANAGER", "FINANCE"];

export default async function AdminRenewalsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; type?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!ALLOWED.includes(session.user.role)) redirect("/admin");

  const { status, type } = await searchParams;
  const now = new Date();
  const in30 = new Date(now);
  in30.setDate(in30.getDate() + 30);

  // Upcoming / expiring hosting accounts
  const expiringAccounts = await prisma.hostingAccount.findMany({
    where: {
      status: { in: ["ACTIVE", "SUSPENDED"] },
      expiryDate: { lte: in30 },
    },
    orderBy: { expiryDate: "asc" },
    include: {
      user: { select: { name: true, email: true } },
      package: { select: { name: true } },
      server: { select: { name: true } },
      subscription: { include: { renewals: { orderBy: { createdAt: "desc" }, take: 1 } } },
    },
  });

  // Pending renewals from Renewal table
  const renewals = await prisma.renewal.findMany({
    where: status ? { status } : { status: { in: ["PENDING", "INVOICED"] } },
    orderBy: { dueDate: "asc" },
    take: 100,
    include: {
      subscription: {
        include: {
          hostingAccount: { include: { user: { select: { name: true, email: true } }, package: { select: { name: true } } } },
          domain: { include: { user: { select: { name: true, email: true } } } },
          emailService: { include: { user: { select: { name: true, email: true } } } },
        },
      },
    },
  });

  // Overview stats
  const [totalActive, totalSuspended, overdueCount] = await Promise.all([
    prisma.hostingAccount.count({ where: { status: "ACTIVE" } }),
    prisma.hostingAccount.count({ where: { status: "SUSPENDED" } }),
    prisma.hostingAccount.count({ where: { status: "ACTIVE", expiryDate: { lt: now } } }),
  ]);

  return (
    <div className="space-y-8 max-w-7xl">
      <div>
        <h1 className="font-heading text-2xl font-bold text-slate-900">Renewals &amp; Lifecycle</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Monitor expiring services, pending renewals, and suspended accounts.
        </p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard label="Active Hosting" value={totalActive} color="green" />
        <StatCard label="Suspended" value={totalSuspended} color="red" />
        <StatCard label="Overdue (past expiry)" value={overdueCount} color="orange" />
        <StatCard label="Expiring ≤ 30 days" value={expiringAccounts.length} color="blue" />
      </div>

      {/* Cron trigger */}
      <div className="flex items-center gap-4">
        <RenewalsActions />
        <p className="text-xs text-slate-400">
          Run the lifecycle cron to send reminders, generate invoices, and auto-suspend expired accounts.
          Requires <code>CRON_SECRET</code> to be set.
        </p>
      </div>

      {/* Expiring accounts */}
      <section>
        <h2 className="font-heading font-semibold text-slate-800 flex items-center gap-2 mb-4">
          <AlertTriangle className="h-5 w-5 text-orange-500" />
          Expiring / Overdue Accounts (next 30 days)
        </h2>
        <Card>
          <CardContent className="p-0">
            {expiringAccounts.length === 0 ? (
              <div className="text-center py-10 text-sm text-slate-400">
                <CheckCircle2 className="h-8 w-8 mx-auto mb-2 text-green-400" />
                No accounts expiring in the next 30 days.
              </div>
            ) : (
              <div className="table-container border-0">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Customer</th>
                      <th>Domain</th>
                      <th>Package</th>
                      <th>Expiry</th>
                      <th>Days Left</th>
                      <th>Status</th>
                      <th>Renewal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {expiringAccounts.map((a) => {
                      const daysLeft = a.expiryDate ? differenceInDays(new Date(a.expiryDate), now) : null;
                      const hasRenewal = (a.subscription?.renewals?.length ?? 0) > 0;
                      return (
                        <tr key={a.id}>
                          <td>
                            <p className="text-sm font-medium">{a.user.name ?? "—"}</p>
                            <p className="text-xs text-slate-400">{a.user.email}</p>
                          </td>
                          <td className="font-medium text-sm">{a.domain}</td>
                          <td className="text-sm">{a.package.name}</td>
                          <td className="text-sm">
                            {a.expiryDate ? format(new Date(a.expiryDate), "dd MMM yyyy") : "—"}
                          </td>
                          <td>
                            <span className={`font-semibold text-sm ${
                              daysLeft === null ? "text-slate-400" :
                              daysLeft < 0 ? "text-red-600" :
                              daysLeft <= 7 ? "text-orange-600" :
                              "text-slate-700"
                            }`}>
                              {daysLeft === null ? "—" : daysLeft < 0 ? `${Math.abs(daysLeft)}d overdue` : `${daysLeft}d`}
                            </span>
                          </td>
                          <td>
                            <span className={a.status === "ACTIVE" ? "badge-green" : "badge-red"}>{a.status}</span>
                          </td>
                          <td>
                            {hasRenewal
                              ? <span className="badge-blue text-xs">Invoice Sent</span>
                              : <span className="text-xs text-slate-400">No invoice</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </section>

      {/* Renewal records */}
      <section>
        <h2 className="font-heading font-semibold text-slate-800 flex items-center gap-2 mb-4">
          <Clock className="h-5 w-5 text-slate-500" />
          Renewal Records
        </h2>
        <form method="get" className="flex gap-3 mb-4">
          <select name="status" defaultValue={status ?? ""} className="input w-40">
            <option value="">All</option>
            {["PENDING","INVOICED","PAID","COMPLETED","FAILED","SKIPPED"].map(s => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <button type="submit" className="btn-primary">Filter</button>
          {status && <Link href="/admin/renewals" className="btn-outline">Clear</Link>}
        </form>
        <Card>
          <CardContent className="p-0">
            {renewals.length === 0 ? (
              <div className="text-center py-10 text-sm text-slate-400">No renewal records found.</div>
            ) : (
              <div className="table-container border-0">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Service</th>
                      <th>Customer</th>
                      <th>Due Date</th>
                      <th>Amount</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {renewals.map((r) => {
                      const sub = r.subscription;
                      const serviceName = sub.hostingAccount?.domain ?? sub.domain?.domainName ?? sub.emailService?.domain ?? "—";
                      const user = sub.hostingAccount?.user ?? sub.domain?.user ?? sub.emailService?.user;
                      return (
                        <tr key={r.id}>
                          <td className="font-medium text-sm">{serviceName}</td>
                          <td>
                            <p className="text-sm">{user?.name ?? "—"}</p>
                            <p className="text-xs text-slate-400">{user?.email}</p>
                          </td>
                          <td className="text-sm">{format(new Date(r.dueDate), "dd MMM yyyy")}</td>
                          <td className="text-sm font-medium">{r.currency} {r.amount.toFixed(2)}</td>
                          <td>
                            <span className={
                              r.status === "PAID" || r.status === "COMPLETED" ? "badge-green" :
                              r.status === "FAILED" ? "badge-red" :
                              r.status === "INVOICED" ? "badge-blue" : "badge-gray"
                            }>{r.status}</span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  );
}

function StatCard({ label, value, color }: { label: string; value: number; color: "green" | "red" | "orange" | "blue" }) {
  const colorMap = { green: "text-green-600", red: "text-red-600", orange: "text-orange-600", blue: "text-blue-600" };
  return (
    <Card>
      <CardContent className="pt-4 pb-4 text-center">
        <p className={`text-2xl font-bold ${colorMap[color]}`}>{value}</p>
        <p className="text-xs text-slate-500 mt-1">{label}</p>
      </CardContent>
    </Card>
  );
}
