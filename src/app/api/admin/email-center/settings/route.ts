/**
 * Admin Email Center — Email provider settings
 *
 * GET /api/admin/email-center/settings  → current config (API key never returned)
 * PUT /api/admin/email-center/settings  → save SMTP2GO key / sender / reply-to / notify email
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { encryptSecret } from "@/lib/crypto";

const ALLOWED = ["SUPER_ADMIN", "ADMIN"];

async function upsert(key: string, value: string, label: string) {
  await prisma.systemSetting.upsert({
    where: { key },
    update: { value },
    create: { key, value, group: "email", label },
  });
}

export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  if (!ALLOWED.includes(session.user.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const rows = await prisma.systemSetting.findMany({
    where: { key: { in: ["smtp2go_api_key", "smtp_from", "smtp_reply_to", "notify_email"] } },
    select: { key: true, value: true },
  });
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));

  return NextResponse.json({
    hasKey: !!map.smtp2go_api_key || !!process.env.SMTP2GO_API_KEY,
    keySource: map.smtp2go_api_key ? "database" : process.env.SMTP2GO_API_KEY ? "environment" : "none",
    sender: map.smtp_from || process.env.SMTP_FROM || "PHIDHOSTING <noreply@phidhosting.com>",
    replyTo: map.smtp_reply_to || "",
    notifyEmail: map.notify_email || "",
  });
}

const putSchema = z.object({
  smtp2goApiKey: z.string().max(500).optional().or(z.literal("")),
  sender: z.string().max(200).optional().or(z.literal("")),
  replyTo: z.string().max(200).optional().or(z.literal("")),
  notifyEmail: z.string().max(200).optional().or(z.literal("")),
});

export async function PUT(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
    if (!ALLOWED.includes(session.user.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const data = putSchema.parse(await req.json());

    if (data.smtp2goApiKey) {
      await upsert("smtp2go_api_key", encryptSecret(data.smtp2goApiKey), "SMTP2GO API Key (encrypted)");
    }
    if (data.sender) await upsert("smtp_from", data.sender, "Sender address");
    if (data.replyTo !== undefined) await upsert("smtp_reply_to", data.replyTo, "Reply-To address");
    if (data.notifyEmail !== undefined) await upsert("notify_email", data.notifyEmail, "Notification inbox");

    await prisma.auditLog.create({
      data: { userId: session.user.id, action: "email.settings.update", resource: "SystemSetting", details: `Updated email provider settings${data.smtp2goApiKey ? " + rotated SMTP2GO key" : ""}` },
    });
    return NextResponse.json({ success: true, message: "Email settings saved." });
  } catch (err) {
    if (err instanceof z.ZodError) return NextResponse.json({ error: err.issues[0]?.message ?? "Invalid input" }, { status: 400 });
    console.error("[EmailCenter settings]", err);
    return NextResponse.json({ error: "Failed to save settings." }, { status: 500 });
  }
}
