import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { format } from "date-fns";
import {
  Server, CheckCircle2, XCircle, Clock, Activity, List, AlertTriangle,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TestConnectionButton } from "../servers/TestConnectionButton";
import { SyncAccountsButton } from "../servers/SyncAccountsButton";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "WHM Integration" };

const ALLOWED = ["SUPER_ADMIN", "ADMIN", "HOSTING_MANAGER"];

function statusDot(s: string) {
  if (s === "CONNECTED") return "text-green-500";
  if (s === "ERROR") return "text-red-500";
  return "text-slate-400";
}

export default async function WhmIntegrationPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!ALLOWED.includes(session.user.role)) redirect("/admin");

  const servers = await prisma.hostingServer.findMany({
    orderBy: { name: "asc" },
    include: {
      whmConfig: true,
      _count: { select: { hostingAccounts: true } },
      whmApiLogs: { orderBy: { createdAt: "desc" }, take: 5 },
      monitorRecords: { orderBy: { checkedAt: "desc" }, take: 1 },
    },
  });

  const recentLogs = await prisma.whmApiLog.findMany({
    orderBy: { createdAt: "desc" },
    take: 50,
    include: { server: { select: { name: true } } },
  });

  const jobStats = await prisma.provisioningJob.groupBy({
    by: ["status"],
    _count: { id: true },
    where: { type: { startsWith: "HOSTING" } },
  });

  const jobMap: Record<string, number> = {};
  for (const s of jobStats) jobMap[s.status] = s._count.id;

  return (
    <div className="space-y-8 max-w-7xl">
      <div>
        <h1 className="font-heading text-2xl font-bold text-slate-900">WHM Integration</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Real-time status of WHM/cPanel server connections, API health, and provisioning activity.
        </p>
      </div>

      {/* Provisioning job summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: "Completed", key: "COMPLETED", color: "text-green-600" },
          { label: "Processing", key: "PROCESSING", color: "text-blue-600" },
          { label: "Failed", key: "FAILED", color: "text-red-600" },
          { label: "Pending", key: "PENDING", color: "text-orange-600" },
        ].map(({ label, key, color }) => (
          <Card key={key}>
            <CardContent className="pt-4 pb-4 text-center">
              <p className={`text-2xl font-bold ${color}`}>{jobMap[key] ?? 0}</p>
              <p className="text-xs text-slate-500 mt-1">{label} Jobs</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* WHM Servers */}
      <section>
        <h2 className="font-heading font-semibold text-slate-800 flex items-center gap-2 mb-4">
          <Server className="h-5 w-5 text-purple-600" />
          WHM Server Status
        </h2>
        {servers.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center text-slate-400 text-sm">
              No hosting servers configured. <a href="/admin/servers" className="text-brand-600 hover:underline">Add a server</a>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {servers.map((s) => {
              const cfg = s.whmConfig;
              const monitor = s.monitorRecords[0];
              const hasToken = !!cfg?.encryptedApiToken;
              return (
                <Card key={s.id}>
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-sm">{s.name}</CardTitle>
                      <div className="flex items-center gap-2">
                        <span className={`text-xs font-medium ${statusDot(cfg?.connectionStatus ?? "UNKNOWN")}`}>
                          {cfg?.connectionStatus ?? "UNKNOWN"}
                        </span>
                        <span className={s.status === "ACTIVE" ? "badge-green" : "badge-gray"}>{s.status}</span>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="text-sm space-y-2">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Hostname</span>
                      <span className="font-mono text-xs text-slate-700">{s.hostname}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">API Credentials</span>
                      <span className={hasToken ? "text-green-600 flex items-center gap-1" : "text-red-500 flex items-center gap-1"}>
                        {hasToken ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
                        {hasToken ? "Configured" : "Missing"}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Accounts</span>
                      <span className="font-medium">{s._count.hostingAccounts}</span>
                    </div>
                    {cfg?.lastTestedAt && (
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500">Last Tested</span>
                        <span className="text-xs text-slate-600">
                          {format(new Date(cfg.lastTestedAt), "dd MMM HH:mm")}
                        </span>
                      </div>
                    )}
                    {cfg?.lastError && (
                      <div className="flex items-start gap-2 text-xs text-red-600 bg-red-50 rounded px-2 py-1">
                        <AlertTriangle className="h-3.5 w-3.5 mt-0.5 flex-shrink-0" />
                        {cfg.lastError}
                      </div>
                    )}
                    {monitor && (
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500">Last Check</span>
                        <span className={`text-xs ${monitor.status === "ONLINE" ? "text-green-600" : "text-red-600"}`}>
                          {monitor.status} — {format(new Date(monitor.checkedAt), "dd MMM HH:mm")}
                        </span>
                      </div>
                    )}
                    <div className="pt-2 border-t border-slate-100 flex items-start gap-2">
                      <TestConnectionButton serverId={s.id} />
                      <SyncAccountsButton serverId={s.id} />
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* Recent WHM API Logs */}
      <section>
        <h2 className="font-heading font-semibold text-slate-800 flex items-center gap-2 mb-4">
          <Activity className="h-5 w-5 text-slate-500" />
          Recent WHM API Calls
        </h2>
        <Card>
          <CardContent className="p-0">
            {recentLogs.length === 0 ? (
              <div className="text-center py-10 text-sm text-slate-400">
                <List className="h-8 w-8 mx-auto mb-2 opacity-30" />
                No API calls logged yet.
              </div>
            ) : (
              <div className="table-container border-0">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Server</th>
                      <th>Operation</th>
                      <th>Status</th>
                      <th>Duration</th>
                      <th>Error</th>
                      <th>Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {recentLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="text-xs text-slate-500">{log.server.name}</td>
                        <td className="font-mono text-xs">{log.operation}</td>
                        <td>
                          <span className={log.requestStatus === "SUCCESS" ? "badge-green" : "badge-red"}>
                            {log.requestStatus}
                          </span>
                        </td>
                        <td className="text-xs text-slate-500">{log.durationMs != null ? `${log.durationMs}ms` : "—"}</td>
                        <td className="text-xs text-red-600 max-w-[200px] truncate">{log.errorMessage ?? ""}</td>
                        <td className="text-xs text-slate-400 whitespace-nowrap">
                          {format(new Date(log.createdAt), "dd MMM HH:mm")}
                        </td>
                      </tr>
                    ))}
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
