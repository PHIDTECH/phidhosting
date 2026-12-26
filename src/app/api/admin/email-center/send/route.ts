/**
 * Admin Email Center — Send email
 * POST /api/admin/email-center/send
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sendMail } from "@/lib/mailer";

const ALLOWED = ["SUPER_ADMIN", "ADMIN"];

const schema = z.object({
  to: z.enum(["single", "all"]),
  email: z.string().email().optional(),
  subject: z.string().min(1).max(200),
  body: z.string().min(1).max(10000),
});

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  if (!ALLOWED.includes(session.user.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  try {
    const data = schema.parse(await req.json());

    const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
<h2 style="color:#1e3a5f">Message from PHIDHOSTING</h2>
<div style="white-space:pre-line;color:#374151;line-height:1.65">${data.body.replace(/</g, "&lt;").replace(/>/g, "&gt;")}</div>
<hr style="margin:24px 0;border:none;border-top:1px solid #e5e7eb">
<p style="font-size:12px;color:#9ca3af">PHIDHOSTING.COM — support@phidhosting.com</p>
</div>`;

    if (data.to === "single") {
      if (!data.email) return NextResponse.json({ error: "Email address required for single recipient" }, { status: 400 });
      const sent = await sendMail({ to: data.email, subject: data.subject, html });
      if (!sent) return NextResponse.json({ error: "No email provider configured. Set SMTP2GO_API_KEY or SMTP_HOST." }, { status: 503 });

      await prisma.auditLog.create({
        data: { userId: session.user.id, action: "email.send.single", resource: "Email", details: `Sent to ${data.email}: ${data.subject}` },
      });
      return NextResponse.json({ success: true, message: `Email sent to ${data.email}` });
    }

    // Send to all active customers
    const customers = await prisma.user.findMany({
      where: { role: "CUSTOMER", status: "ACTIVE" },
      select: { email: true },
    });

    let sent = 0;
    let failed = 0;
    for (const c of customers) {
      const ok = await sendMail({ to: c.email, subject: data.subject, html });
      if (ok) sent++; else failed++;
      // Small delay to avoid rate-limiting
      await new Promise((r) => setTimeout(r, 100));
    }

    await prisma.auditLog.create({
      data: { userId: session.user.id, action: "email.send.all", resource: "Email", details: `Bulk send: ${data.subject} — ${sent} sent, ${failed} failed` },
    });
    return NextResponse.json({ success: true, message: `Sent to ${sent} customer${sent !== 1 ? "s" : ""}${failed ? `, ${failed} failed` : ""}.` });
  } catch (err) {
    if (err instanceof z.ZodError) return NextResponse.json({ error: err.issues[0]?.message }, { status: 400 });
    console.error("[EmailCenter]", err);
    return NextResponse.json({ error: "Failed to send email." }, { status: 500 });
  }
}
