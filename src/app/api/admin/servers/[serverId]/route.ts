/**
 * Admin API — Server actions
 *
 * POST /api/admin/servers/[serverId]
 *   body: { action: "testConnection" }
 *
 * PATCH /api/admin/servers/[serverId]
 *   body: editable server fields; apiToken rotates WhmServerConfig
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { encryptSecret } from "@/lib/crypto";
import { testWhmConnection, syncWhmAccounts } from "@/lib/whm";
import { testMailcowConnection, syncMailcowServer } from "@/lib/mailcow";

const ALLOWED = ["SUPER_ADMIN", "ADMIN", "HOSTING_MANAGER"];

type Ctx = { params: Promise<{ serverId: string }> };

export async function POST(req: NextRequest, ctx: Ctx) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  if (!ALLOWED.includes(session.user.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { serverId } = await ctx.params;
  const { action, createCustomers } = (await req.json()) as { action?: string; createCustomers?: boolean };

  if (action === "testConnection") {
    const result = await testWhmConnection(serverId);
    return result.success
      ? NextResponse.json({ success: true, message: `Connected — ${result.accountCount ?? 0} accounts visible` })
      : NextResponse.json({ success: false, error: result.error ?? "Connection failed" }, { status: 502 });
  }

  if (action === "syncAccounts") {
    const result = await syncWhmAccounts(serverId, { createCustomers: !!createCustomers });
    if (!result.success) {
      return NextResponse.json({ success: false, error: result.error ?? "Sync failed" }, { status: 502 });
    }
    const parts = [`${result.imported} imported`, `${result.updated} refreshed`];
    if (result.customersCreated) parts.push(`${result.customersCreated} customer${result.customersCreated !== 1 ? "s" : ""} created`);
    if (result.unmatched.length) parts.push(`${result.unmatched.length} unmatched`);
    if (result.noPackage.length) parts.push(`${result.noPackage.length} missing package`);
    return NextResponse.json({
      success: true,
      message: `Synced ${result.total} WHM account${result.total !== 1 ? "s" : ""}: ${parts.join(", ")}`,
      details: result,
    });
  }

  if (action === "testMailcow") {
    const result = await testMailcowConnection(serverId);
    return result.success
      ? NextResponse.json({ success: true, message: `Connected — ${result.domainCount ?? 0} domain${result.domainCount !== 1 ? "s" : ""}, ${result.mailboxCount ?? 0} mailboxes` })
      : NextResponse.json({ success: false, error: result.error ?? "Connection failed" }, { status: 502 });
  }

  if (action === "syncMailcow") {
    const result = await syncMailcowServer(serverId);
    if (!result.success) {
      return NextResponse.json({ success: false, error: result.error ?? "Sync failed" }, { status: 502 });
    }
    const parts = [`${result.matchedServices} domain${result.matchedServices !== 1 ? "s" : ""} matched`, `${result.mailboxesSynced} mailboxes synced`];
    if (result.servicesCreated) parts.push(`${result.servicesCreated} service${result.servicesCreated !== 1 ? "s" : ""} created`);
    if (result.unmatchedDomains.length) parts.push(`${result.unmatchedDomains.length} unmatched`);
    return NextResponse.json({
      success: true,
      message: `Synced ${result.domains} Mailcow domain${result.domains !== 1 ? "s" : ""}: ${parts.join(", ")}`,
      details: result,
    });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}

const patchSchema = z.object({
  kind: z.enum(["hosting", "mail"]),
  name: z.string().min(2).max(100).optional(),
  hostname: z.string().min(3).max(255).optional(),
  ipAddress: z.string().max(45).optional().or(z.literal("")),
  apiUrl: z.preprocess(
    (v) => typeof v === "string" && v.trim() && !/^https?:\/\//i.test(v.trim()) ? `https://${v.trim()}` : v,
    z.string().trim().url("Enter a full URL like https://host.example.com").optional().or(z.literal(""))
  ),
  username: z.string().max(100).optional().or(z.literal("")),
  apiToken: z.string().max(2000).optional().or(z.literal("")),
  mailApiKey: z.string().max(2000).optional().or(z.literal("")),
  status: z.enum(["ACTIVE", "MAINTENANCE", "OFFLINE"]).optional(),
  isSandbox: z.boolean().optional(),
  verifySsl: z.boolean().optional(),
  maxAccounts: z.coerce.number().int().positive().optional(),
  notes: z.string().max(1000).optional().or(z.literal("")),
});

export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
    if (!ALLOWED.includes(session.user.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const { serverId } = await ctx.params;
    const data = patchSchema.parse(await req.json());
    const { kind, apiToken, mailApiKey, ...fields } = data;

    const update: Record<string, unknown> = {};
    if (fields.name !== undefined) update.name = fields.name;
    if (fields.hostname !== undefined) update.hostname = fields.hostname;
    if (fields.apiUrl !== undefined) update.apiUrl = fields.apiUrl || null;
    if (fields.status !== undefined) update.status = fields.status;
    if (fields.isSandbox !== undefined) update.isSandbox = fields.isSandbox;
    if (fields.notes !== undefined) update.notes = fields.notes || null;

    if (kind === "hosting") {
      if (fields.ipAddress !== undefined) update.ipAddress = fields.ipAddress || null;
      if (fields.username !== undefined) update.username = fields.username || null;
      if (fields.maxAccounts !== undefined) update.maxAccounts = fields.maxAccounts;

      const server = await prisma.hostingServer.update({ where: { id: serverId }, data: update });

      // Upsert WHM config if credentials changed
      const needsConfig = fields.apiUrl !== undefined || fields.username !== undefined || fields.verifySsl !== undefined || apiToken;
      if (needsConfig) {
        const whmApiUrl = fields.apiUrl || server.apiUrl;
        const whmUsername = fields.username || server.username;
        if (whmApiUrl && whmUsername) {
          let whmPort = 2087;
          try { const u = new URL(whmApiUrl); if (u.port) whmPort = parseInt(u.port, 10); } catch { }
          const updateData = {
            whmApiUrl, whmPort, whmUsername,
            ...(fields.verifySsl !== undefined ? { verifySsl: fields.verifySsl } : {}),
            ...(apiToken ? { encryptedApiToken: encryptSecret(apiToken) } : {}),
          };
          await prisma.whmServerConfig.upsert({
            where: { serverId },
            update: updateData,
            create: { serverId, ...updateData, encryptedApiToken: apiToken ? encryptSecret(apiToken) : "", verifySsl: fields.verifySsl ?? true, connectionStatus: "UNKNOWN", createdBy: session.user.id },
          });
        }
      }

      await prisma.auditLog.create({
        data: { userId: session.user.id, action: "server.update.hosting", resource: "HostingServer", resourceId: serverId, details: `Updated ${server.hostname}${apiToken ? " + rotated API token" : ""}` },
      });
      return NextResponse.json({ success: true, server });
    }

    const server = await prisma.mailServer.update({ where: { id: serverId }, data: update });
    if (mailApiKey) {
      await prisma.mailServer.update({ where: { id: serverId }, data: { notes: `enc:${encryptSecret(mailApiKey)}` } });
    }

    await prisma.auditLog.create({
      data: { userId: session.user.id, action: "server.update.mail", resource: "MailServer", resourceId: serverId, details: `Updated ${server.hostname}` },
    });
    return NextResponse.json({ success: true, server });
  } catch (err) {
    if (err instanceof z.ZodError) return NextResponse.json({ error: err.issues[0]?.message ?? "Invalid input" }, { status: 400 });
    console.error("[Admin servers PATCH]", err);
    return NextResponse.json({ error: "Failed to update server." }, { status: 500 });
  }
}
