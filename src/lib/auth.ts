import NextAuth from "next-auth";
import { PrismaAdapter } from "@auth/prisma-adapter";
import Credentials from "next-auth/providers/credentials";
import { prisma } from "@/lib/prisma";
import { verifyPassword, hashPassword, needsRehash } from "@/lib/password";
import { rateLimit, recordFailure, clearFailures, clientIp } from "@/lib/rate-limit";
import { z } from "zod";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

// 5 failed attempts per email within 15 min → locked out for the window.
const LOGIN_MAX_FAILURES = 5;
const LOGIN_LOCK_MS = 15 * 60 * 1000;

async function auditAuth(
  action: string,
  userId: string | null,
  details: string,
  req?: Request
) {
  try {
    await prisma.auditLog.create({
      data: {
        userId: userId ?? undefined,
        action,
        resource: "auth",
        details,
        ipAddress: req ? clientIp(req) : undefined,
        userAgent: req?.headers.get("user-agent")?.slice(0, 255),
      },
    });
  } catch {
    // never let audit logging break authentication
  }
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma),
  session: { strategy: "jwt" },
  pages: {
    signIn: "/login",
    error: "/login",
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = (user as { role?: string }).role;
        token.emailVerified = (user as { emailVerified?: Date | null }).emailVerified;
        // Record when this token was last validated against the DB.
        token.lastChecked = Math.floor(Date.now() / 1000);
      }
      return token;
    },
    async session({ session, token }) {
      if (!token) return session;

      session.user.id = token.id as string;
      session.user.role = token.role as string;
      session.user.emailVerified = token.emailVerified as Date | null;

      // Re-check user status at most once every 5 minutes to avoid a DB hit
      // on every single page navigation while still revoking banned/suspended
      // users and sessions issued before a password change.
      const CHECK_INTERVAL_S = 5 * 60;
      const lastChecked = (token.lastChecked as number | undefined) ?? 0;
      const now = Math.floor(Date.now() / 1000);

      if (token.id && now - lastChecked >= CHECK_INTERVAL_S) {
        try {
          const user = await prisma.user.findUnique({
            where: { id: token.id as string },
            select: { passwordChangedAt: true, status: true },
          });
          const issuedAt = (token.iat as number) * 1000;
          if (
            !user ||
            user.status === "SUSPENDED" ||
            user.status === "BANNED" ||
            (user.passwordChangedAt && user.passwordChangedAt.getTime() > issuedAt)
          ) {
            return null as unknown as typeof session;
          }
          // Update lastChecked on the token so the next check is deferred.
          token.lastChecked = now;
        } catch (err) {
          // DB error — do not invalidate the session; log and continue.
          console.error("[Auth] session DB check failed, keeping existing session:", err);
        }
      }

      return session;
    },
  },
  providers: [
    Credentials({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials, req) {
        const parsed = loginSchema.safeParse(credentials);
        if (!parsed.success) return null;

        const { email, password } = parsed.data;
        const ip = req ? clientIp(req) : "unknown";

        // Throttle per IP + per account before doing any work.
        if (!rateLimit(`login:ip:${ip}`, 30, LOGIN_LOCK_MS).allowed) return null;
        if (!rateLimit(`login:lock:${email}`, LOGIN_MAX_FAILURES + 2, LOGIN_LOCK_MS).allowed) {
          return null;
        }

        const user = await prisma.user.findUnique({
          where: { email },
          select: {
            id: true,
            email: true,
            name: true,
            passwordHash: true,
            role: true,
            status: true,
            emailVerified: true,
          },
        });

        if (!user || !user.passwordHash) {
          recordFailure(`login:email:${email}`, LOGIN_MAX_FAILURES, LOGIN_LOCK_MS);
          return null;
        }
        if (user.status === "SUSPENDED" || user.status === "BANNED") {
          auditAuth("auth.login.blocked", user.id, `Login blocked — account ${user.status}`, req).catch(() => {});
          return null;
        }

        const passwordMatch = await verifyPassword(user.passwordHash, password);
        if (!passwordMatch) {
          const locked = recordFailure(`login:email:${email}`, LOGIN_MAX_FAILURES, LOGIN_LOCK_MS);
          auditAuth(
            "auth.login.failed",
            user.id,
            locked ? "Failed login — account temporarily locked" : "Failed login — bad password",
            req
          ).catch(() => {});
          return null;
        }

        clearFailures(`login:email:${email}`);

        // Transparent migration: upgrade legacy bcrypt hashes to argon2id.
        if (needsRehash(user.passwordHash)) {
          hashPassword(password)
            .then((hash) =>
              prisma.user.update({ where: { id: user.id }, data: { passwordHash: hash } })
            )
            .catch(() => {});
        }

        auditAuth("auth.login.success", user.id, `Login (${user.role})`, req).catch(() => {});

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          emailVerified: user.emailVerified,
        };
      },
    }),
  ],
});
