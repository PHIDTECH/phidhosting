/**
 * Dashboard API — Mailbox management for a customer's email service
 *
 * GET  /api/dashboard/email/[serviceId]/mailboxes — list mailboxes
 * POST /api/dashboard/email/[serviceId]/mailboxes — create mailbox
 * DELETE /api/dashboard/email/[serviceId]/mailboxes — delete mailbox (body: { email })
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import {
  createMailbox,
  deleteMailbox,
  listMailboxes,
  changeMailboxPassword,
} from "@/lib/mailcow";

type Ctx = { params: Promise<{ serviceId: string }> };

async function getOwnedService(userId: string, serviceId: string) {
  return prisma.emailService.findFirst({
    where: { id: serviceId, userId },
    include: { package: true, mailboxes: true },
  });
}

// ── GET — list mailboxes ──────────────────────────────────────────────────────
export async function GET(_req: NextRequest, ctx: Ctx) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });

  const { serviceId } = await ctx.params;
  const service = await getOwnedService(session.user.id, serviceId);
  if (!service) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // DB records + live Mailcow usage (best-effort)
  const liveResult = await listMailboxes(service.domain);
  const liveMap = new Map(
    (liveResult.mailboxes ?? []).map((m) => [m.username, m])
  );

  const mailboxes = service.mailboxes.map((mb) => {
    const live = liveMap.get(mb.fullEmail);
    return {
      id: mb.id,
      fullEmail: mb.fullEmail,
      localPart: mb.localPart,
      domain: mb.domain,
      quotaGB: mb.quotaGB,
      usedMB: live ? Math.round(live.quota_used / 1024 / 1024) : (mb.usedMB ?? 0),
      status: mb.status,
      active: live ? live.active === 1 : mb.status === "active",
      createdAt: mb.createdAt,
    };
  });

  return NextResponse.json({
    mailboxes,
    used: mailboxes.length,
    limit: service.package.maxMailboxes,
    domain: service.domain,
    sandbox: liveResult.sandbox ?? false,
  });
}

// ── POST — create mailbox or change password ──────────────────────────────────
const createSchema = z.object({
  action: z.enum(["create", "change_password"]).default("create"),
  localPart: z.string().min(1).max(64).regex(/^[a-z0-9._+-]+$/i, "Invalid local part").optional(),
  displayName: z.string().min(1).max(100).optional(),
  password: z.string().min(8).max(128),
  quotaGB: z.number().min(0.1).max(50).default(1),
  email: z.string().email().optional(),  // for change_password
});

export async function POST(req: NextRequest, ctx: Ctx) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });

  if (!rateLimit(`mailbox:${session.user.id}`, 10, 60 * 1000).allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const { serviceId } = await ctx.params;
  const service = await getOwnedService(session.user.id, serviceId);
  if (!service) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (service.status !== "ACTIVE") return NextResponse.json({ error: "Email service is not active" }, { status: 400 });

  const body = createSchema.parse(await req.json());

  // ── change password ──
  if (body.action === "change_password") {
    if (!body.email) return NextResponse.json({ error: "email required" }, { status: 400 });
    const mb = service.mailboxes.find((m) => m.fullEmail === body.email);
    if (!mb) return NextResponse.json({ error: "Mailbox not found" }, { status: 404 });

    const result = await changeMailboxPassword(body.email, body.password);
    if (!result.success) return NextResponse.json({ error: result.error ?? "Failed to change password" }, { status: 502 });
    return NextResponse.json({ success: true });
  }

  // ── create mailbox ──
  if (!body.localPart) return NextResponse.json({ error: "localPart required" }, { status: 400 });

  if (service.mailboxes.length >= service.package.maxMailboxes) {
    return NextResponse.json(
      { error: `Mailbox limit reached (${service.package.maxMailboxes} max on your plan)` },
      { status: 400 }
    );
  }

  const fullEmail = `${body.localPart.toLowerCase()}@${service.domain}`;
  const existing = service.mailboxes.find((m) => m.fullEmail === fullEmail);
  if (existing) return NextResponse.json({ error: "Mailbox already exists" }, { status: 409 });

  const quotaMB = Math.round((body.quotaGB ?? 1) * 1024);

  const result = await createMailbox({
    localPart: body.localPart.toLowerCase(),
    domain: service.domain,
    displayName: body.displayName ?? body.localPart,
    password: body.password,
    quotaMB,
  });
  if (!result.success) return NextResponse.json({ error: result.error ?? "Mailcow error" }, { status: 502 });

  const mailbox = await prisma.mailbox.create({
    data: {
      emailServiceId: serviceId,
      localPart: body.localPart.toLowerCase(),
      domain: service.domain,
      fullEmail,
      quotaGB: body.quotaGB ?? 1,
      status: "active",
    },
  });

  await prisma.auditLog.create({
    data: {
      userId: session.user.id,
      action: "mailbox.create",
      resource: "Mailbox",
      resourceId: mailbox.id,
      details: `Created mailbox ${fullEmail}`,
    },
  });

  return NextResponse.json({ success: true, mailbox }, { status: 201 });
}

// ── DELETE — delete mailbox ───────────────────────────────────────────────────
export async function DELETE(req: NextRequest, ctx: Ctx) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });

  const { serviceId } = await ctx.params;
  const service = await getOwnedService(session.user.id, serviceId);
  if (!service) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const { email } = (await req.json()) as { email?: string };
  if (!email) return NextResponse.json({ error: "email required" }, { status: 400 });

  const mb = service.mailboxes.find((m) => m.fullEmail === email);
  if (!mb) return NextResponse.json({ error: "Mailbox not found" }, { status: 404 });

  const result = await deleteMailbox(email);
  if (!result.success) return NextResponse.json({ error: result.error ?? "Mailcow error" }, { status: 502 });

  await prisma.mailbox.delete({ where: { id: mb.id } });

  await prisma.auditLog.create({
    data: {
      userId: session.user.id,
      action: "mailbox.delete",
      resource: "Mailbox",
      resourceId: mb.id,
      details: `Deleted mailbox ${email}`,
    },
  });

  return NextResponse.json({ success: true });
}
