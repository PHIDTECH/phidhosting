import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { encryptSecret, maskSecret } from "@/lib/crypto";
import { clientIp } from "@/lib/rate-limit";

const ALLOWED_ROLES = ["SUPER_ADMIN", "ADMIN"];

const schema = z.object({
  name: z.string().min(2).max(100),
  slug: z.string().min(2).max(50).regex(/^[a-z0-9-]+$/, "Lowercase letters, numbers and dashes only"),
  type: z.string().min(2).max(50),
  apiEndpoint: z.preprocess(
    (v) => typeof v === "string" && v.trim() && !/^https?:\/\//i.test(v.trim()) ? `https://${v.trim()}` : v,
    z.string().trim().url("Enter a full URL like https://spaceship.dev/api/v1").optional().or(z.literal(""))
  ),
  apiKey: z.string().trim().max(255).optional().or(z.literal("")),
  apiSecret: z.string().trim().max(255).optional().or(z.literal("")),
  isActive: z.boolean().default(true),
  isSandbox: z.boolean().default(true),
  supportsTransfer: z.boolean().default(true),
  supportsDns: z.boolean().default(false),
  notes: z.string().max(1000).optional().or(z.literal("")),
});

export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  if (!ALLOWED_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const registrars = await prisma.registrar.findMany({ orderBy: { name: "asc" } });
  return NextResponse.json({
    registrars: registrars.map(({ apiSecretEnc, ...r }) => ({
      ...r,
      apiKeyMasked: r.apiKey ? maskSecret(r.apiKey) : null,
      hasSecret: Boolean(apiSecretEnc),
    })),
  });
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  if (!ALLOWED_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const data = schema.parse(await req.json());
    const existing = await prisma.registrar.findUnique({ where: { slug: data.slug } });

    const fields = {
      name: data.name,
      type: data.type,
      apiEndpoint: data.apiEndpoint || null,
      ...(data.apiKey ? { apiKey: data.apiKey } : {}),
      // Secret is replaced only when a new value is submitted —
      // blank means "keep the stored credential".
      ...(data.apiSecret ? { apiSecretEnc: encryptSecret(data.apiSecret) } : {}),
      isActive: data.isActive,
      isSandbox: data.isSandbox,
      supportsTransfer: data.supportsTransfer,
      supportsDns: data.supportsDns,
      notes: data.notes || null,
    };

    const registrar = existing
      ? await prisma.registrar.update({ where: { slug: data.slug }, data: fields })
      : await prisma.registrar.create({ data: { slug: data.slug, ...fields } });

    await prisma.auditLog.create({
      data: {
        userId: session.user.id,
        action: existing ? "registrar.update" : "registrar.create",
        resource: "Registrar",
        resourceId: registrar.id,
        details: existing
          ? `Updated registrar ${data.name} (${data.slug})${data.apiSecret ? " — API secret rotated" : ""}`
          : `Added registrar ${data.name} (${data.slug})`,
        ipAddress: clientIp(req),
        userAgent: req.headers.get("user-agent")?.slice(0, 255),
      },
    });

    const { apiSecretEnc: _omit, ...safe } = registrar;
    return NextResponse.json({ success: true, updated: Boolean(existing), registrar: safe }, { status: existing ? 200 : 201 });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.issues[0]?.message ?? "Invalid input" }, { status: 400 });
    }
    console.error("[Admin registrars]", err);
    return NextResponse.json({ error: "Failed to save registrar." }, { status: 500 });
  }
}
