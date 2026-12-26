/**
 * Customer Hosting Actions
 * POST /api/dashboard/hosting/[id]/actions
 *
 * Actions:
 *   changePackage       — enqueues a HOSTING_CHANGE_PACKAGE job
 *   requestCancellation — creates a support ticket + notification for admin
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { changeHostingPackage } from "@/lib/provisioning";

type Ctx = { params: Promise<{ id: string }> };

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("changePackage"), newPackageId: z.string().cuid() }),
  z.object({ action: z.literal("requestCancellation"), reason: z.string().max(2000).optional() }),
]);

export async function POST(req: NextRequest, ctx: Ctx) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });

  const { id } = await ctx.params;

  // Load account ensuring it belongs to this user
  const account = await prisma.hostingAccount.findFirst({
    where: { id, userId: session.user.id },
    include: { package: true },
  });
  if (!account) return NextResponse.json({ error: "Hosting account not found" }, { status: 404 });

  let body: unknown;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }

  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });

  const data = parsed.data;

  switch (data.action) {
    case "changePackage": {
      if (account.status !== "ACTIVE") {
        return NextResponse.json({ error: "Only active accounts can change package" }, { status: 400 });
      }
      if (!account.username) {
        return NextResponse.json({ error: "Account not yet provisioned in cPanel" }, { status: 400 });
      }

      const newPkg = await prisma.hostingPackage.findFirst({
        where: { id: data.newPackageId, isActive: true },
      });
      if (!newPkg) return NextResponse.json({ error: "Package not found or inactive" }, { status: 404 });
      if (!newPkg.cPanelPackageName) {
        return NextResponse.json({ error: "Selected package has no cPanel package name configured. Contact support." }, { status: 400 });
      }

      try {
        await changeHostingPackage({
          accountId: account.id,
          newPackageId: newPkg.id,
          whmPackageName: newPkg.cPanelPackageName,
        });
      } catch (err) {
        return NextResponse.json({ error: err instanceof Error ? err.message : "Package change failed" }, { status: 500 });
      }

      await prisma.auditLog.create({
        data: {
          userId: session.user.id,
          action: "hosting.changePackage",
          resource: "HostingAccount",
          resourceId: account.id,
          details: `Changed from ${account.package.name} to ${newPkg.name}`,
        },
      });

      return NextResponse.json({ success: true, message: `Package change to ${newPkg.name} has been queued.` });
    }

    case "requestCancellation": {
      // Check there's no pending cancellation already
      const existing = await prisma.supportTicket.findFirst({
        where: {
          userId: session.user.id,
          serviceType: "HOSTING",
          serviceId: account.id,
          status: { in: ["OPEN", "IN_PROGRESS"] },
          category: "CANCELLATION",
        },
      });
      if (existing) {
        return NextResponse.json({ error: "A cancellation request is already open for this account." }, { status: 409 });
      }

      const count = await prisma.supportTicket.count();
      const ticketNumber = `TKT-${String(count + 1).padStart(6, "0")}`;

      await prisma.supportTicket.create({
        data: {
          ticketNumber,
          userId: session.user.id,
          subject: `Cancellation request: ${account.domain}`,
          category: "CANCELLATION",
          priority: "MEDIUM",
          status: "OPEN",
          serviceType: "HOSTING",
          serviceId: account.id,
          replies: {
            create: {
              userId: session.user.id,
              message: data.reason
                ? `Cancellation requested.\n\nReason: ${data.reason}`
                : "Customer has requested cancellation of this hosting service.",
            },
          },
        },
      });

      await prisma.notification.create({
        data: {
          userId: session.user.id,
          type: "INFO",
          title: `Cancellation request submitted: ${account.domain}`,
          message: "Your cancellation request has been received. Our team will review it and contact you.",
          link: "/dashboard/support",
        },
      });

      await prisma.auditLog.create({
        data: {
          userId: session.user.id,
          action: "hosting.requestCancellation",
          resource: "HostingAccount",
          resourceId: account.id,
          details: data.reason ?? "No reason given",
        },
      });

      return NextResponse.json({ success: true, message: "Cancellation request submitted. Our team will contact you." });
    }
  }
}
