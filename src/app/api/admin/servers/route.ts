import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { encryptSecret } from "@/lib/crypto";

const ALLOWED_ROLES = ["SUPER_ADMIN", "ADMIN", "HOSTING_MANAGER"];

const schema = z.object({
  kind: z.enum(["hosting", "mail"]),
  name: z.string().min(2).max(100),
  hostname: z.string().min(3).max(255),
  ipAddress: z.string().max(45).optional().or(z.literal("")),
  apiUrl: z.preprocess(
    (v) => typeof v === "string" && v.trim() && !/^https?:\/\//i.test(v.trim()) ? `https://${v.trim()}` : v,
    z.string().trim().url("Enter a full URL like https://host.example.com").optional().or(z.literal(""))
  ),
  username: z.string().max(100).optional().or(z.literal("")),
  // WHM API token (optional — stored encrypted in WhmServerConfig)
  apiToken: z.string().max(2000).optional().or(z.literal("")),
  // Mailcow API key (optional — stored encrypted in server notes for now)
  mailApiKey: z.string().max(2000).optional().or(z.literal("")),
  status: z.enum(["ACTIVE", "MAINTENANCE", "OFFLINE"]).default("ACTIVE"),
  isSandbox: z.boolean().default(true),
  maxAccounts: z.coerce.number().int().positive().optional(),
  notes: z.string().max(1000).optional().or(z.literal("")),
});

export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
    if (!ALLOWED_ROLES.includes(session.user.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const data = schema.parse(await req.json());
    const { kind, apiToken, mailApiKey, ...fields } = data;

    const clean = {
      name: fields.name,
      hostname: fields.hostname,
      apiUrl: fields.apiUrl || null,
      status: fields.status,
      isSandbox: fields.isSandbox,
      notes: fields.notes || null,
    };

    if (kind === "hosting") {
      const server = await prisma.hostingServer.create({
        data: {
          ...clean,
          ipAddress: fields.ipAddress || null,
          username: fields.username || null,
          maxAccounts: fields.maxAccounts ?? null,
        },
      });

      // Store WHM API token encrypted in WhmServerConfig if provided
      if (apiToken && fields.apiUrl && fields.username) {
        const encryptedApiToken = encryptSecret(apiToken);
        // Parse port from URL if present, default 2087
        let whmPort = 2087;
        try {
          const u = new URL(fields.apiUrl);
          if (u.port) whmPort = parseInt(u.port, 10);
        } catch { /* use default */ }

        await prisma.whmServerConfig.create({
          data: {
            serverId: server.id,
            whmApiUrl: fields.apiUrl,
            whmPort,
            whmUsername: fields.username,
            encryptedApiToken,
            verifySsl: true,
            connectionStatus: "UNKNOWN",
            createdBy: session.user.id,
          },
        });
      }

      await prisma.auditLog.create({
        data: {
          userId: session.user.id,
          action: "server.create.hosting",
          resource: "HostingServer",
          resourceId: server.id,
          details: `Added WHM server ${fields.hostname}${apiToken ? " with API token" : ""}`,
        },
      });

      return NextResponse.json({ success: true, server }, { status: 201 });
    }

    // Mail server
    const server = await prisma.mailServer.create({
      data: {
        ...clean,
        // Store Mailcow API key in notes if no dedicated field, or ignore for now
      },
    });

    // If Mailcow API key provided, store encrypted in notes temporarily
    // (a dedicated MailServerConfig can be added later)
    if (mailApiKey) {
      const encryptedKey = encryptSecret(mailApiKey);
      await prisma.mailServer.update({
        where: { id: server.id },
        data: { notes: `enc:${encryptedKey}` },
      });
    }

    await prisma.auditLog.create({
      data: {
        userId: session.user.id,
        action: "server.create.mail",
        resource: "MailServer",
        resourceId: server.id,
        details: `Added Mailcow server ${fields.hostname}`,
      },
    });

    return NextResponse.json({ success: true, server }, { status: 201 });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.issues[0]?.message ?? "Invalid input" }, { status: 400 });
    }
    console.error("[Admin servers]", err);
    return NextResponse.json({ error: "Failed to add server." }, { status: 500 });
  }
}
