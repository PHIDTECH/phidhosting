/**
 * PHIDHOSTING Lifecycle Cron Endpoint
 * POST /api/cron
 *
 * Protected by CRON_SECRET environment variable.
 * Call this endpoint every hour from a server-side cron job or Vercel Cron.
 *
 * Example cron on Linux/server:
 *   0 * * * * curl -s -X POST https://phidhosting.com/api/cron \
 *     -H "Authorization: Bearer $CRON_SECRET"
 *
 * What this does each run:
 *  1. Sends renewal reminder notifications for accounts due in 14/7/3/1 days
 *  2. Auto-suspends accounts that have exceeded their grace period after expiry
 *  3. Retries FAILED provisioning jobs that are under maxAttempts
 *  4. Generates renewal invoices for accounts approaching due date (14 days out)
 */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { suspendHostingAccount, processProvisioningJob } from "@/lib/provisioning";
import { sendInvoiceEmail } from "@/lib/mailer";

const REMINDER_DAYS = [14, 7, 3, 1];

function daysFromNow(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(23, 59, 59, 999);
  return d;
}

function startOfDay(d: Date) {
  const c = new Date(d);
  c.setHours(0, 0, 0, 0);
  return c;
}

export async function POST(req: NextRequest) {
  // Authorization
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const auth = req.headers.get("authorization");
    if (auth !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const results: Record<string, number> = {
    reminders_sent: 0,
    invoices_created: 0,
    accounts_suspended: 0,
    jobs_retried: 0,
    errors: 0,
  };

  // ── 1. Renewal reminders ─────────────────────────────────────────────────
  for (const days of REMINDER_DAYS) {
    const windowEnd = daysFromNow(days);
    const windowStart = startOfDay(windowEnd);

    const expiring = await prisma.hostingAccount.findMany({
      where: {
        status: "ACTIVE",
        expiryDate: { gte: windowStart, lte: windowEnd },
      },
      include: { user: { select: { id: true, email: true, name: true } } },
    });

    for (const account of expiring) {
      // Check if reminder already sent for this day bucket
      const reminderKey = `renewal_reminder_${account.id}_${days}d`;
      const existing = await prisma.notification.findFirst({
        where: { userId: account.userId, link: `/dashboard/hosting/${account.id}`, title: { contains: `${days} day` } },
      });
      if (existing) continue;

      try {
        await prisma.notification.create({
          data: {
            userId: account.userId,
            type: "WARNING",
            title: `Hosting renewal due in ${days} day${days === 1 ? "" : "s"}: ${account.domain}`,
            message: `Your hosting for ${account.domain} expires on ${account.expiryDate?.toISOString().slice(0, 10) ?? "soon"}. Renew now to avoid interruption.`,
            link: `/dashboard/hosting/${account.id}`,
          },
        });
        results.reminders_sent++;
      } catch { results.errors++; }
    }
  }

  // ── 2. Generate renewal invoices (14 days before due) ───────────────────
  const invoiceWindow = daysFromNow(14);
  const invoiceWindowStart = startOfDay(invoiceWindow);

  const needsInvoice = await prisma.hostingAccount.findMany({
    where: {
      status: "ACTIVE",
      expiryDate: { gte: invoiceWindowStart, lte: invoiceWindow },
    },
    include: {
      user: { select: { id: true, email: true } },
      package: { include: { pricing: true } },
      subscription: { include: { renewals: { orderBy: { createdAt: "desc" }, take: 1 } } },
    },
  });

  for (const account of needsInvoice) {
    if (!account.subscription) continue;
    // Check if renewal invoice already exists
    const existingRenewal = await prisma.renewal.findFirst({
      where: {
        subscriptionId: account.subscription.id,
        status: { in: ["PENDING", "INVOICED"] },
        dueDate: { gte: new Date() },
      },
    });
    if (existingRenewal) continue;

    const price = account.package.pricing.find(
      (p) => p.billingPeriod === account.billingPeriod && p.isActive
    );
    if (!price) continue;

    try {
      // Generate invoice number
      const count = await prisma.invoice.count();
      const invoiceNumber = `INV-${String(count + 1).padStart(6, "0")}`;

      const dueDate = account.expiryDate ? new Date(account.expiryDate) : daysFromNow(14);

      const invoice = await prisma.invoice.create({
        data: {
          invoiceNumber,
          userId: account.userId,
          status: "UNPAID",
          currency: price.currency,
          subtotal: price.price,
          total: price.price,
          dueDate,
          notes: `Renewal for ${account.domain} (${account.billingPeriod})`,
          items: {
            create: {
              description: `Hosting renewal — ${account.package.name} for ${account.domain}`,
              quantity: 1,
              unitPrice: price.price,
              total: price.price,
            },
          },
        },
      });

      await prisma.renewal.create({
        data: {
          subscriptionId: account.subscription.id,
          dueDate,
          status: "INVOICED",
          amount: price.price,
          currency: price.currency,
          invoiceId: invoice.id,
          notes: `Auto-generated renewal invoice`,
        },
      });

      await prisma.notification.create({
        data: {
          userId: account.userId,
          type: "BILLING",
          title: `Renewal invoice issued: ${account.domain}`,
          message: `Invoice ${invoiceNumber} for ${price.currency} ${price.price.toFixed(2)} issued. Due by ${dueDate.toISOString().slice(0, 10)}.`,
          link: "/dashboard/invoices",
        },
      });

      sendInvoiceEmail(invoice.id).catch((e) =>
        console.error("[Cron] invoice email failed:", e)
      );

      results.invoices_created++;
    } catch { results.errors++; }
  }

  // ── 3. Auto-suspend expired accounts ────────────────────────────────────
  const now = new Date();
  const expired = await prisma.hostingAccount.findMany({
    where: { status: "ACTIVE", expiryDate: { lt: now } },
    include: { server: { include: { automationSetting: true } } },
  });

  for (const account of expired) {
    const grace = account.server?.automationSetting?.expiryGracePeriodDays ?? 7;
    const autoSuspend = account.server?.automationSetting?.autoSuspendOnExpiry ?? true;
    if (!autoSuspend) continue;

    const expiryDate = account.expiryDate ? new Date(account.expiryDate) : new Date(0);
    const daysPastExpiry = Math.floor((now.getTime() - expiryDate.getTime()) / 86400000);

    if (daysPastExpiry >= grace) {
      try {
        await suspendHostingAccount(account.id, `Auto-suspended after ${daysPastExpiry} days past expiry`);
        results.accounts_suspended++;
      } catch { results.errors++; }
    }
  }

  // ── 4. Retry failed provisioning jobs ────────────────────────────────────
  const retryJobs = await prisma.provisioningJob.findMany({
    where: { status: "FAILED" },
    select: { id: true, attempts: true, maxAttempts: true, type: true },
    take: 20,
  });

  for (const job of retryJobs) {
    if (job.attempts < job.maxAttempts) {
      try {
        await prisma.provisioningJob.update({
          where: { id: job.id },
          data: { status: "PENDING" },
        });
        await processProvisioningJob(job.id);
        results.jobs_retried++;
      } catch { results.errors++; }
    }
  }

  console.info("[Cron] Run complete:", results);
  return NextResponse.json({ ok: true, timestamp: new Date().toISOString(), results });
}

// Allow GET for health check (no secret required)
export async function GET() {
  return NextResponse.json({ ok: true, endpoint: "/api/cron", description: "PHIDHOSTING lifecycle cron — POST with Bearer token to run" });
}
