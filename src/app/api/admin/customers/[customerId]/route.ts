/**
 * Admin API — Customer management
 *
 * DELETE /api/admin/customers/[customerId]
 *   Hard-deletes a customer and all their local records (hosting accounts,
 *   domains, invoices, orders, tickets, etc.). cPanel accounts in WHM are
 *   NOT touched — terminate those separately first if needed.
 */
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const ALLOWED = ["SUPER_ADMIN", "ADMIN"];

type Ctx = { params: Promise<{ customerId: string }> };

export async function DELETE(req: NextRequest, ctx: Ctx) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  if (!ALLOWED.includes(session.user.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { customerId } = await ctx.params;

  if (customerId === session.user.id) {
    return NextResponse.json({ error: "You cannot delete your own account." }, { status: 400 });
  }

  const user = await prisma.user.findUnique({ where: { id: customerId }, select: { id: true, role: true, email: true, name: true } });
  if (!user) return NextResponse.json({ error: "Customer not found" }, { status: 404 });
  if (user.role !== "CUSTOMER") {
    return NextResponse.json({ error: "Only customer accounts can be deleted here. Use Staff & Roles for staff." }, { status: 400 });
  }

  try {
    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // FK targets that don't cascade — collect ids first
      const hostingIds = (await tx.hostingAccount.findMany({ where: { userId: customerId }, select: { id: true } })).map((a) => a.id);
      const emailIds = (await tx.emailService.findMany({ where: { userId: customerId }, select: { id: true } })).map((e) => e.id);
      const orderIds = (await tx.order.findMany({ where: { userId: customerId }, select: { id: true } })).map((o) => o.id);

      // Payments (transactions first — no cascade), then financial docs
      await tx.paymentTransaction.deleteMany({ where: { payment: { userId: customerId } } });
      await tx.payment.deleteMany({ where: { userId: customerId } });
      await tx.renewal.deleteMany({ where: { subscription: { userId: customerId } } });
      await tx.subscription.deleteMany({ where: { userId: customerId } });

      // Detach provisioning jobs so service/order deletes don't hit FK restricts
      if (hostingIds.length) await tx.provisioningJob.updateMany({ where: { hostingAccountId: { in: hostingIds } }, data: { hostingAccountId: null } });
      if (emailIds.length) await tx.provisioningJob.updateMany({ where: { emailServiceId: { in: emailIds } }, data: { emailServiceId: null } });
      if (orderIds.length) await tx.provisioningJob.updateMany({ where: { orderId: { in: orderIds } }, data: { orderId: null } });

      // Services
      await tx.hostingAccount.deleteMany({ where: { userId: customerId } });
      await tx.emailService.deleteMany({ where: { userId: customerId } });
      await tx.domain.deleteMany({ where: { userId: customerId } });

      // Financial records
      await tx.invoice.deleteMany({ where: { userId: customerId } });
      await tx.order.deleteMany({ where: { userId: customerId } });

      // Support — unassign tickets assigned TO this user, delete their own
      await tx.supportTicket.updateMany({ where: { assignedTo: customerId }, data: { assignedTo: null } });
      await tx.supportTicket.deleteMany({ where: { userId: customerId } });

      // Anonymise audit/SMS trails (userId nullable — keep the records)
      await tx.auditLog.updateMany({ where: { userId: customerId }, data: { userId: null } });
      await tx.smsLog.updateMany({ where: { sentById: customerId }, data: { sentById: null } });
      await tx.smsLog.updateMany({ where: { recipientId: customerId }, data: { recipientId: null } });

      // Everything else on User cascades (sessions, accounts, tokens,
      // password resets, profile, notifications, staff permissions)
      await tx.user.delete({ where: { id: customerId } });
    });
  } catch (err) {
    console.error("[Admin customers DELETE]", err);
    return NextResponse.json({ error: "Failed to delete customer." }, { status: 500 });
  }

  await prisma.auditLog.create({
    data: { userId: session.user.id, action: "customer.delete", resource: "User", resourceId: customerId, details: `Deleted customer ${user.email}${user.name ? ` (${user.name})` : ""}` },
  });
  return NextResponse.json({ success: true, message: `Customer ${user.email} deleted.` });
}
