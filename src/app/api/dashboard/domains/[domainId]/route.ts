/**
 * Dashboard API — Domain actions (customer-owned)
 *
 * PATCH /api/dashboard/domains/[domainId]
 *   body: { action: "setAutoRenew" | "setTransferLock" | "getEppCode", ... }
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { rateLimit, clientIp } from "@/lib/rate-limit";

type Ctx = { params: Promise<{ domainId: string }> };

async function getOwnedDomain(userId: string, domainId: string) {
  return prisma.domain.findFirst({
    where: { id: domainId, userId },
    include: { registrar: { select: { slug: true, name: true } } },
  });
}

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("setAutoRenew"), autoRenew: z.boolean() }),
  z.object({ action: z.literal("setTransferLock"), locked: z.boolean() }),
  z.object({ action: z.literal("getEppCode") }),
]);

export async function PATCH(req: NextRequest, ctx: Ctx) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });

  if (!rateLimit(`domain-action:${session.user.id}`, 20, 60 * 1000).allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const { domainId } = await ctx.params;
  const domain = await getOwnedDomain(session.user.id, domainId);
  if (!domain) return NextResponse.json({ error: "Domain not found" }, { status: 404 });

  const body = schema.parse(await req.json());

  switch (body.action) {
    case "setAutoRenew": {
      await prisma.domain.update({ where: { id: domainId }, data: { autoRenew: body.autoRenew } });
      await prisma.auditLog.create({
        data: {
          userId: session.user.id, action: "domain.setAutoRenew", resource: "Domain", resourceId: domainId,
          details: `Auto-renew ${body.autoRenew ? "enabled" : "disabled"} for ${domain.domainName}`,
        },
      });
      return NextResponse.json({ message: `Auto-renew ${body.autoRenew ? "enabled" : "disabled"}.` });
    }

    case "setTransferLock": {
      await prisma.domain.update({ where: { id: domainId }, data: { transferLocked: body.locked } });
      await prisma.auditLog.create({
        data: {
          userId: session.user.id, action: "domain.setTransferLock", resource: "Domain", resourceId: domainId,
          details: `Transfer lock ${body.locked ? "enabled" : "disabled"} for ${domain.domainName}`,
        },
      });
      return NextResponse.json({ message: `Transfer lock ${body.locked ? "enabled" : "disabled"}.` });
    }

    case "getEppCode": {
      if (domain.transferLocked) {
        return NextResponse.json({ error: "Unlock transfer first to get EPP code" }, { status: 400 });
      }

      const slug = domain.registrar?.slug ?? "";

      // Spaceship EPP — not yet exposed in the client but placeholder for future
      // RodLine EPP — not currently documented as available
      // For now: return the registrar domain ID as a note or inform support
      if (slug === "spaceship" || slug === "rodline") {
        // Store a note in audit log that EPP was requested
        await prisma.auditLog.create({
          data: {
            userId: session.user.id, action: "domain.eppRequested", resource: "Domain", resourceId: domainId,
            details: `EPP code requested for ${domain.domainName} via ${slug}`,
          },
        });
        return NextResponse.json({
          eppCode: null,
          message: "EPP codes must be retrieved from the registrar panel. Contact support and reference your domain for assistance.",
        });
      }

      return NextResponse.json({ error: "EPP not available for this registrar" }, { status: 400 });
    }
  }
}
