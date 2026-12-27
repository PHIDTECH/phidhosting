/**
 * Admin API — Staff member management (SUPER_ADMIN only)
 *
 * PATCH  /api/admin/staff/[userId]  — update name/email/phone/role/status,
 *                                     optional password reset, replace extra permissions
 * DELETE /api/admin/staff/[userId]  — remove a staff account and related records
 */
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/password";

const ALL_ROLES = ["SUPER_ADMIN", "ADMIN", "HOSTING_MANAGER", "FINANCE", "SUPPORT", "CUSTOMER"] as const;
const PERMISSIONS = [
  "customers.view", "customers.edit",
  "domains.view", "domains.manage",
  "hosting.view", "hosting.manage",
  "email.view", "email.manage",
  "finance.view", "finance.manage",
  "support.view", "support.reply",
  "servers.view", "servers.manage",
  "audit.view", "settings.manage",
] as const;

type Ctx = { params: Promise<{ userId: string }> };

const patchSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  email: z.string().email().toLowerCase().optional(),
  phone: z.string().max(20).optional().or(z.literal("")),
  role: z.enum(ALL_ROLES).optional(),
  status: z.enum(["ACTIVE", "SUSPENDED"]).optional(),
  password: z.string().min(8).regex(
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/,
    "Password must contain uppercase, lowercase and number"
  ).optional().or(z.literal("")),
  permissions: z.array(z.enum(PERMISSIONS)).optional(),
});

export async function PATCH(req: NextRequest, ctx: Ctx) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  if (session.user.role !== "SUPER_ADMIN") {
    return NextResponse.json({ error: "Only Super Admins can edit staff." }, { status: 403 });
  }

  const { userId } = await ctx.params;
  const target = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true, email: true } });
  if (!target) return NextResponse.json({ error: "Staff member not found" }, { status: 404 });

  try {
    const data = patchSchema.parse(await req.json());
    const isSelf = userId === session.user.id;

    // Lockout guards
    if (isSelf && ((data.role && data.role !== "SUPER_ADMIN") || data.status === "SUSPENDED")) {
      return NextResponse.json({ error: "You cannot demote or suspend your own account." }, { status: 400 });
    }
    if (!isSelf && target.role === "SUPER_ADMIN" && ((data.role && data.role !== "SUPER_ADMIN") || data.status === "SUSPENDED")) {
      const admins = await prisma.user.count({ where: { role: "SUPER_ADMIN", status: "ACTIVE" } });
      if (admins <= 1) {
        return NextResponse.json({ error: "Cannot remove the last active Super Admin." }, { status: 400 });
      }
    }

    if (data.email && data.email !== target.email) {
      const taken = await prisma.user.findUnique({ where: { email: data.email } });
      if (taken) return NextResponse.json({ error: "An account with this email already exists." }, { status: 409 });
    }
    if (data.phone) {
      const taken = await prisma.user.findFirst({ where: { phone: data.phone, id: { not: userId } } });
      if (taken) return NextResponse.json({ error: "This phone number is already registered." }, { status: 409 });
    }

    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          ...(data.name ? { name: data.name } : {}),
          ...(data.email ? { email: data.email } : {}),
          ...(data.phone !== undefined ? { phone: data.phone || null } : {}),
          ...(data.role ? { role: data.role } : {}),
          ...(data.status ? { status: data.status } : {}),
          ...(data.password ? { passwordHash: await hashPassword(data.password), passwordChangedAt: new Date() } : {}),
        },
      });

      if (data.permissions !== undefined) {
        await tx.staffPermission.deleteMany({ where: { userId } });
        if (data.permissions.length) {
          await tx.staffPermission.createMany({
            data: data.permissions.map((p) => ({ userId, permission: p, grantedBy: session.user.id })),
          });
        }
      }
    });

    await prisma.auditLog.create({
      data: {
        userId: session.user.id, action: "staff.update", resource: "User", resourceId: userId,
        details: `Updated staff ${data.email ?? target.email}${data.password ? " — password rotated" : ""}${data.role ? ` — role ${data.role}` : ""}${data.status ? ` — status ${data.status}` : ""}`,
      },
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.issues[0]?.message ?? "Invalid input" }, { status: 400 });
    }
    console.error("[Admin staff PATCH]", err);
    return NextResponse.json({ error: "Failed to update staff member." }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  if (session.user.role !== "SUPER_ADMIN") {
    return NextResponse.json({ error: "Only Super Admins can delete staff." }, { status: 403 });
  }

  const { userId } = await ctx.params;
  if (userId === session.user.id) {
    return NextResponse.json({ error: "You cannot delete your own account." }, { status: 400 });
  }

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true, email: true, name: true } });
  if (!user) return NextResponse.json({ error: "Staff member not found" }, { status: 404 });

  if (user.role === "SUPER_ADMIN") {
    const admins = await prisma.user.count({ where: { role: "SUPER_ADMIN" } });
    if (admins <= 1) {
      return NextResponse.json({ error: "Cannot delete the last Super Admin." }, { status: 400 });
    }
  }

  try {
    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const hostingIds = (await tx.hostingAccount.findMany({ where: { userId }, select: { id: true } })).map((a) => a.id);
      const emailIds = (await tx.emailService.findMany({ where: { userId }, select: { id: true } })).map((e) => e.id);
      const orderIds = (await tx.order.findMany({ where: { userId }, select: { id: true } })).map((o) => o.id);

      await tx.paymentTransaction.deleteMany({ where: { payment: { userId } } });
      await tx.payment.deleteMany({ where: { userId } });
      await tx.renewal.deleteMany({ where: { subscription: { userId } } });
      await tx.subscription.deleteMany({ where: { userId } });

      if (hostingIds.length) await tx.provisioningJob.updateMany({ where: { hostingAccountId: { in: hostingIds } }, data: { hostingAccountId: null } });
      if (emailIds.length) await tx.provisioningJob.updateMany({ where: { emailServiceId: { in: emailIds } }, data: { emailServiceId: null } });
      if (orderIds.length) await tx.provisioningJob.updateMany({ where: { orderId: { in: orderIds } }, data: { orderId: null } });

      await tx.hostingAccount.deleteMany({ where: { userId } });
      await tx.emailService.deleteMany({ where: { userId } });
      await tx.domain.deleteMany({ where: { userId } });
      await tx.invoice.deleteMany({ where: { userId } });
      await tx.order.deleteMany({ where: { userId } });

      await tx.supportTicket.updateMany({ where: { assignedTo: userId }, data: { assignedTo: null } });
      await tx.supportTicket.deleteMany({ where: { userId } });

      await tx.auditLog.updateMany({ where: { userId }, data: { userId: null } });
      await tx.smsLog.updateMany({ where: { sentById: userId }, data: { sentById: null } });
      await tx.smsLog.updateMany({ where: { recipientId: userId }, data: { recipientId: null } });

      await tx.user.delete({ where: { id: userId } });
    });
  } catch (err) {
    console.error("[Admin staff DELETE]", err);
    return NextResponse.json({ error: "Failed to delete staff member." }, { status: 500 });
  }

  await prisma.auditLog.create({
    data: { userId: session.user.id, action: "staff.delete", resource: "User", resourceId: userId, details: `Deleted staff account ${user.email}${user.name ? ` (${user.name})` : ""}` },
  });
  return NextResponse.json({ success: true, message: `Staff account ${user.email} deleted.` });
}
