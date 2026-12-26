import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { Mail, Send, FileText, Clock, CheckCircle2, XCircle, Settings2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ComposeEmailForm } from "./ComposeEmailForm";
import { EmailProviderSettings } from "./EmailProviderSettings";
import { getMailConfig } from "@/lib/mailer";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Email Center" };

const ALLOWED = ["SUPER_ADMIN", "ADMIN"];

export default async function EmailCenterPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!ALLOWED.includes(session.user.role)) redirect("/admin");

  const [templates, recentNotifications, customerCount, mailCfg, dbKeyRow] = await Promise.all([
    prisma.notificationTemplate.findMany({ orderBy: { name: "asc" } }),
    prisma.notification.findMany({
      orderBy: { createdAt: "desc" },
      take: 20,
      include: { user: { select: { email: true, name: true } } },
    }),
    prisma.user.count({ where: { role: "CUSTOMER", status: "ACTIVE" } }),
    getMailConfig(),
    prisma.systemSetting.findUnique({ where: { key: "smtp2go_api_key" }, select: { value: true } }),
  ]);

  const keySource = dbKeyRow?.value ? "database" : process.env.SMTP2GO_API_KEY ? "environment" : "none";
  const smtp2goConfigured = !!mailCfg.smtp2goKey;
  const smtpConfigured = !!process.env.SMTP_HOST;
  const emailEnabled = smtp2goConfigured || smtpConfigured;

  return (
    <div className="space-y-8 max-w-7xl">
      <div>
        <h1 className="font-heading text-2xl font-bold text-slate-900">Email Center</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Send transactional emails, manage templates, and view delivery history.
        </p>
      </div>

      {/* Provider status */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardContent className="pt-4 pb-4 flex items-center gap-3">
            {smtp2goConfigured
              ? <CheckCircle2 className="h-6 w-6 text-green-500 flex-shrink-0" />
              : <XCircle className="h-6 w-6 text-slate-300 flex-shrink-0" />}
            <div>
              <p className="text-sm font-semibold text-slate-800">SMTP2GO</p>
              <p className="text-xs text-slate-500">{smtp2goConfigured ? `API key configured (${keySource})` : "Not configured — add key below"}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 pb-4 flex items-center gap-3">
            {smtpConfigured
              ? <CheckCircle2 className="h-6 w-6 text-green-500 flex-shrink-0" />
              : <XCircle className="h-6 w-6 text-slate-300 flex-shrink-0" />}
            <div>
              <p className="text-sm font-semibold text-slate-800">SMTP Fallback</p>
              <p className="text-xs text-slate-500">{smtpConfigured ? "SMTP_HOST configured" : "Not configured"}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 pb-4 flex items-center gap-3">
            <Mail className="h-6 w-6 text-brand-500 flex-shrink-0" />
            <div>
              <p className="text-sm font-semibold text-slate-800">Active Customers</p>
              <p className="text-xs text-slate-500">{customerCount} customer{customerCount !== 1 ? "s" : ""} to reach</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {!emailEnabled && (
        <div className="rounded-lg border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-800">
          <strong>No email provider configured.</strong> Set <code>SMTP2GO_API_KEY</code> (recommended) or{" "}
          <code>SMTP_HOST</code> in your environment variables to enable email sending.
        </div>
      )}

      {/* Provider settings */}
      <section>
        <h2 className="font-heading font-semibold text-slate-800 flex items-center gap-2 mb-4">
          <Settings2 className="h-5 w-5 text-brand-600" />
          Email Provider Settings
        </h2>
        <EmailProviderSettings
          hasKey={smtp2goConfigured}
          keySource={keySource}
          sender={mailCfg.sender}
          replyTo={mailCfg.replyTo ?? ""}
          notifyEmail={mailCfg.notifyEmail ?? ""}
        />
      </section>

      {/* Compose */}
      <section>
        <h2 className="font-heading font-semibold text-slate-800 flex items-center gap-2 mb-4">
          <Send className="h-5 w-5 text-brand-600" />
          Compose Email
        </h2>
        <ComposeEmailForm customerCount={customerCount} emailEnabled={emailEnabled} />
      </section>

      {/* Templates */}
      <section>
        <h2 className="font-heading font-semibold text-slate-800 flex items-center gap-2 mb-4">
          <FileText className="h-5 w-5 text-purple-600" />
          Notification Templates
        </h2>
        {templates.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-slate-400">
              No notification templates found. Templates are managed in the database.
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardContent className="p-0">
              <div className="table-container border-0">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Slug</th>
                      <th>Name</th>
                      <th>Subject</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {templates.map((t) => (
                      <tr key={t.id}>
                        <td className="font-mono text-xs text-slate-500">{t.slug}</td>
                        <td className="font-medium text-slate-900">{t.name}</td>
                        <td className="text-sm text-slate-600">{t.subject}</td>
                        <td>
                          <span className={t.isActive ? "badge-green" : "badge-gray"}>
                            {t.isActive ? "Active" : "Inactive"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        )}
      </section>

      {/* Recent in-app notifications */}
      <section>
        <h2 className="font-heading font-semibold text-slate-800 flex items-center gap-2 mb-4">
          <Clock className="h-5 w-5 text-slate-500" />
          Recent In-App Notifications (last 20)
        </h2>
        <Card>
          <CardContent className="p-0">
            {recentNotifications.length === 0 ? (
              <div className="text-center py-10 text-sm text-slate-400">No notifications yet.</div>
            ) : (
              <div className="table-container border-0">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Customer</th>
                      <th>Type</th>
                      <th>Title</th>
                      <th>Read</th>
                      <th>Sent</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {recentNotifications.map((n) => (
                      <tr key={n.id}>
                        <td>
                          <p className="text-sm">{n.user.name ?? "—"}</p>
                          <p className="text-xs text-slate-400">{n.user.email}</p>
                        </td>
                        <td><span className="badge-blue text-xs">{n.type}</span></td>
                        <td className="text-sm">{n.title}</td>
                        <td className="text-center">
                          {n.isRead
                            ? <CheckCircle2 className="h-4 w-4 text-green-500 mx-auto" />
                            : <div className="h-2 w-2 rounded-full bg-brand-500 mx-auto" />}
                        </td>
                        <td className="text-xs text-slate-500">
                          {new Date(n.createdAt).toLocaleString("en-TZ", { timeZone: "Africa/Dar_es_Salaam" })}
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
