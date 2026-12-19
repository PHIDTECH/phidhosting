import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { hashPassword, verifyPassword } from "@/lib/password";
import { rateLimit, clientIp } from "@/lib/rate-limit";

const schema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).regex(
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/,
    "Password must contain uppercase, lowercase and a number"
  ),
});

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const data = schema.parse(body);

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { passwordHash: true },
    });

    if (!user?.passwordHash) {
      return NextResponse.json({ error: "No password set on this account." }, { status: 400 });
    }

    // Throttle current-password checks — this is an online guessing oracle.
    if (!rateLimit(`pwchange:${session.user.id}`, 10, 15 * 60 * 1000).allowed) {
      return NextResponse.json({ error: "Too many attempts. Try again later." }, { status: 429 });
    }

    const match = await verifyPassword(user.passwordHash, data.currentPassword);
    if (!match) {
      return NextResponse.json({ error: "Current password is incorrect." }, { status: 400 });
    }

    const newHash = await hashPassword(data.newPassword);
    await prisma.$transaction([
      prisma.user.update({
        where: { id: session.user.id },
        data: { passwordHash: newHash, passwordChangedAt: new Date() },
      }),
      prisma.session.deleteMany({ where: { userId: session.user.id } }),
    ]);

    await prisma.auditLog.create({
      data: {
        userId: session.user.id,
        action: "auth.password.changed",
        resource: "auth",
        details: "Password changed via dashboard",
        ipAddress: clientIp(req),
      },
    }).catch(() => {});

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
    }
    console.error("Password change error:", error);
    return NextResponse.json({ error: "Password change failed." }, { status: 500 });
  }
}
