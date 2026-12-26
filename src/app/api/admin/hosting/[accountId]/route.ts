/**
 * Admin API — Hosting account actions
 *
 * POST /api/admin/hosting/[accountId]
 *   body: { action: "suspend" | "unsuspend" | "terminate", reason?: string }
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { suspendWhmAccount, unsuspendWhmAccount, terminateWhmAccount, createWhmSession } from "@/lib/whm";

const ALLOWED = ["SUPER_ADMIN", "ADMIN", "HOSTING_MANAGER"];

type Ctx = { params: Promise<{ accountId: string }> };

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("suspend"), reason: z.string().max(500).optional() }),
  z.object({ action: z.literal("unsuspend") }),
  z.object({ action: z.literal("terminate") }),
  z.object({ action: z.literal("sso") }),
]);

export async function POST(req: NextRequest, ctx: Ctx) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  if (!ALLOWED.includes(session.user.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { accountId } = await ctx.params;

  const account = await prisma.hostingAccount.findUnique({
    where: { id: accountId },
    include: { server: true },
  });
  if (!account) return NextResponse.json({ error: "Account not found" }, { status: 404 });

  const body = schema.parse(await req.json());

  switch (body.action) {
    case "suspend": {
      if (!account.username) return NextResponse.json({ error: "No cPanel username on this account" }, { status: 400 });
      const result = await suspendWhmAccount(account.username, body.reason ?? "Suspended by admin", account.serverId ?? undefined);
      if (!result.success) return NextResponse.json({ error: result.error ?? "WHM error" }, { status: 502 });

      await prisma.hostingAccount.update({
        where: { id: accountId },
        data: { status: "SUSPENDED", suspendedAt: new Date(), suspendReason: body.reason ?? null },
      });
      await prisma.auditLog.create({
        data: {
          userId: session.user.id, action: "hosting.suspend", resource: "HostingAccount", resourceId: accountId,
          details: `Suspended ${account.domain} (${account.username}): ${body.reason ?? "no reason"}`,
        },
      });
      return NextResponse.json({ success: true, message: `${account.domain} suspended.` });
    }

    case "unsuspend": {
      if (!account.username) return NextResponse.json({ error: "No cPanel username on this account" }, { status: 400 });
      const result = await unsuspendWhmAccount(account.username, account.serverId ?? undefined);
      if (!result.success) return NextResponse.json({ error: result.error ?? "WHM error" }, { status: 502 });

      await prisma.hostingAccount.update({
        where: { id: accountId },
        data: { status: "ACTIVE", suspendedAt: null, suspendReason: null },
      });
      await prisma.auditLog.create({
        data: {
          userId: session.user.id, action: "hosting.unsuspend", resource: "HostingAccount", resourceId: accountId,
          details: `Unsuspended ${account.domain} (${account.username})`,
        },
      });
      return NextResponse.json({ success: true, message: `${account.domain} unsuspended.` });
    }

    case "terminate": {
      if (!account.username) {
        // No cPanel account provisioned — just mark terminated in DB
        await prisma.hostingAccount.update({ where: { id: accountId }, data: { status: "TERMINATED" } });
        return NextResponse.json({ success: true, message: "Marked as terminated (no cPanel account to remove)." });
      }
      const result = await terminateWhmAccount(account.username, account.serverId ?? undefined);
      if (!result.success) return NextResponse.json({ error: result.error ?? "WHM error" }, { status: 502 });

      await prisma.hostingAccount.update({ where: { id: accountId }, data: { status: "TERMINATED" } });
      await prisma.auditLog.create({
        data: {
          userId: session.user.id, action: "hosting.terminate", resource: "HostingAccount", resourceId: accountId,
          details: `Terminated ${account.domain} (${account.username})`,
        },
      });
      return NextResponse.json({ success: true, message: `${account.domain} terminated and cPanel account removed.` });
    }

    case "sso": {
      if (!account.username) return NextResponse.json({ error: "No cPanel username on this account" }, { status: 400 });
      const result = await createWhmSession(account.username, account.serverId ?? undefined);
      if (!result.success || !result.loginUrl) {
        return NextResponse.json({ error: result.error ?? "Could not create cPanel session" }, { status: 502 });
      }
      await prisma.auditLog.create({
        data: {
          userId: session.user.id, action: "hosting.sso", resource: "HostingAccount", resourceId: accountId,
          details: `Admin cPanel login for ${account.domain} (${account.username})`,
        },
      });
      return NextResponse.json({ success: true, loginUrl: result.loginUrl });
    }
  }
}
