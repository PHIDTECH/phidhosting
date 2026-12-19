import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { notifyPasswordChanged } from "@/lib/notifications";
import { hashPassword, hashToken } from "@/lib/password";
import { rateLimit, clientIp } from "@/lib/rate-limit";

const schema = z.object({
  token: z.string().min(1),
  password: z.string().min(8).regex(
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/,
    "Password must contain uppercase, lowercase and number"
  ),
});

export async function POST(req: NextRequest) {
  try {
    const ip = clientIp(req);
    if (!rateLimit(`reset:ip:${ip}`, 15, 15 * 60 * 1000).allowed) {
      return NextResponse.json({ error: "Too many requests. Try again later." }, { status: 429 });
    }

    const body = await req.json();
    const { token, password } = schema.parse(body);

    // Tokens are stored hashed — compare hash-to-hash.
    const reset = await prisma.passwordReset.findUnique({ where: { token: hashToken(token) } });

    if (!reset || reset.used || new Date(reset.expires) < new Date()) {
      return NextResponse.json(
        { error: "This reset link is invalid or has expired. Please request a new one." },
        { status: 400 }
      );
    }

    const passwordHash = await hashPassword(password);
    const now = new Date();

    await prisma.$transaction([
      prisma.user.update({
        where: { id: reset.userId },
        data: { passwordHash, passwordChangedAt: now },
      }),
      prisma.passwordReset.update({
        where: { id: reset.id },
        data: { used: true },
      }),
      // Drop any adapter sessions for this user (JWTs are revoked via passwordChangedAt).
      prisma.session.deleteMany({ where: { userId: reset.userId } }),
    ]);

    notifyPasswordChanged(reset.userId).catch(() => {});
    await prisma.auditLog.create({
      data: {
        userId: reset.userId,
        action: "auth.password_reset.completed",
        resource: "auth",
        details: "Password reset via token",
        ipAddress: ip,
      },
    }).catch(() => {});

    return NextResponse.json({ success: true, message: "Password updated successfully." });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
    }
    console.error("Reset password error:", error);
    return NextResponse.json({ error: "Password reset failed. Please try again." }, { status: 500 });
  }
}
