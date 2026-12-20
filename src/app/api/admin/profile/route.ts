import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { verifyPassword } from "@/lib/password";
import { rateLimit, clientIp } from "@/lib/rate-limit";

const STAFF_ROLES = ["SUPER_ADMIN", "ADMIN", "FINANCE", "SUPPORT", "HOSTING_MANAGER"];

const schema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(255),
  currentPassword: z.string().min(1).optional(),
});

export async function PATCH(req: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!STAFF_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const data = schema.parse(await req.json());

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { email: true, passwordHash: true },
    });
    if (!user) {
      return NextResponse.json({ error: "Account not found." }, { status: 404 });
    }

    const email = data.email.toLowerCase();
    const emailChanged = email !== user.email.toLowerCase();

    if (emailChanged) {
      // Changing the login identity is a sensitive operation:
      // require re-authentication and throttle the password oracle.
      if (!rateLimit(`admin:profile:${session.user.id}`, 10, 15 * 60 * 1000).allowed) {
        return NextResponse.json({ error: "Too many attempts. Try again later." }, { status: 429 });
      }
      const ok = user.passwordHash && data.currentPassword
        ? await verifyPassword(user.passwordHash, data.currentPassword)
        : false;
      if (!ok) {
        return NextResponse.json(
          { error: "Enter your current password to change the email address." },
          { status: 400 }
        );
      }
      const taken = await prisma.user.findUnique({ where: { email }, select: { id: true } });
      if (taken) {
        return NextResponse.json({ error: "That email address is already in use." }, { status: 409 });
      }
    }

    await prisma.$transaction([
      prisma.user.update({
        where: { id: session.user.id },
        data: {
          name: data.name,
          // New login identity must be re-verified; bumping passwordChangedAt
          // invalidates all existing sessions so the user signs in fresh.
          ...(emailChanged
            ? { email, emailVerified: null, passwordChangedAt: new Date() }
            : {}),
        },
      }),
      ...(emailChanged
        ? [prisma.session.deleteMany({ where: { userId: session.user.id } })]
        : []),
    ]);

    await prisma.auditLog.create({
      data: {
        userId: session.user.id,
        action: emailChanged ? "admin.profile.email_changed" : "admin.profile.updated",
        resource: "User",
        resourceId: session.user.id,
        details: emailChanged
          ? `Admin changed email to ${email}`
          : "Admin updated profile name",
        ipAddress: clientIp(req),
        userAgent: req.headers.get("user-agent")?.slice(0, 255),
      },
    }).catch(() => {});

    return NextResponse.json({ success: true, emailChanged });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.issues[0]?.message ?? "Invalid input" }, { status: 400 });
    }
    console.error("[Admin profile]", err);
    return NextResponse.json({ error: "Update failed." }, { status: 500 });
  }
}
