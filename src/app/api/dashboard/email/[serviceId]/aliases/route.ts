/**
 * Dashboard API — Alias management
 *
 * GET    /api/dashboard/email/[serviceId]/aliases — list aliases
 * POST   /api/dashboard/email/[serviceId]/aliases — create alias
 * DELETE /api/dashboard/email/[serviceId]/aliases — delete alias (body: { aliasId })
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { createAlias, deleteAlias, listAliases } from "@/lib/mailcow";

type Ctx = { params: Promise<{ serviceId: string }> };

async function getOwnedService(userId: string, serviceId: string) {
  return prisma.emailService.findFirst({ where: { id: serviceId, userId } });
}

export async function GET(_req: NextRequest, ctx: Ctx) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  const { serviceId } = await ctx.params;
  const service = await getOwnedService(session.user.id, serviceId);
  if (!service) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const result = await listAliases(service.domain);
  return result.success
    ? NextResponse.json({ aliases: result.aliases ?? [], sandbox: result.sandbox })
    : NextResponse.json({ error: result.error }, { status: 502 });
}

const createSchema = z.object({
  address: z.string().email("Invalid alias address"),
  goto: z.string().email("Invalid destination address"),
});

export async function POST(req: NextRequest, ctx: Ctx) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });

  if (!rateLimit(`alias:${session.user.id}`, 20, 60 * 1000).allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const { serviceId } = await ctx.params;
  const service = await getOwnedService(session.user.id, serviceId);
  if (!service) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (service.status !== "ACTIVE") return NextResponse.json({ error: "Email service is not active" }, { status: 400 });

  const { address, goto } = createSchema.parse(await req.json());

  // Address domain must match the service domain
  if (!address.endsWith(`@${service.domain}`)) {
    return NextResponse.json({ error: `Alias address must be @${service.domain}` }, { status: 400 });
  }

  const result = await createAlias(address, goto);
  if (!result.success) return NextResponse.json({ error: result.error ?? "Mailcow error" }, { status: 502 });

  return NextResponse.json({ success: true, aliasId: result.aliasId }, { status: 201 });
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  const { serviceId } = await ctx.params;
  const service = await getOwnedService(session.user.id, serviceId);
  if (!service) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const { aliasId } = (await req.json()) as { aliasId?: number };
  if (!aliasId) return NextResponse.json({ error: "aliasId required" }, { status: 400 });

  const result = await deleteAlias(aliasId);
  return result.success
    ? NextResponse.json({ success: true })
    : NextResponse.json({ error: result.error }, { status: 502 });
}
