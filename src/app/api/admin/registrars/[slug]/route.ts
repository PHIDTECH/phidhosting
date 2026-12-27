/**
 * Admin API — Registrar actions
 *
 * POST /api/admin/registrars/[slug]
 *   body: { action: "testConnection" | "syncDomains" }
 */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { testSpaceshipConnection, listSpaceshipDomains } from "@/lib/spaceship";
import { getRodlineAccount, listRodlineDomains } from "@/lib/rodline";

const ALLOWED = ["SUPER_ADMIN", "ADMIN", "HOSTING_MANAGER"];

type Ctx = { params: Promise<{ slug: string }> };

interface RemoteDomain {
  name: string;
  registeredAt?: Date;
  expiresAt?: Date;
}

function parseDate(v?: string): Date | undefined {
  if (!v) return undefined;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

async function fetchRemoteDomains(slug: string): Promise<{ ok: boolean; error?: string; domains: RemoteDomain[] }> {
  if (slug === "spaceship") {
    const all: RemoteDomain[] = [];
    let skip = 0;
    for (;;) {
      const r = await listSpaceshipDomains(100, skip);
      if (!r.success) return { ok: false, error: r.error, domains: [] };
      const items = r.domains ?? [];
      for (const d of items) {
        const name = (d.name ?? d.unicodeName ?? "").toLowerCase();
        if (name) all.push({ name, registeredAt: parseDate(d.registrationDate), expiresAt: parseDate(d.expirationDate) });
      }
      if (items.length < 100) break;
      skip += 100;
      if (skip > 5000) break;
    }
    return { ok: true, domains: all };
  }

  if (slug === "rodline") {
    const r = await listRodlineDomains();
    if (!r.success) return { ok: false, error: r.error, domains: [] };
    const all: RemoteDomain[] = [];
    for (const d of r.domains ?? []) {
      const name = (d.domain ?? d.name ?? "").toLowerCase();
      if (name) all.push({ name, registeredAt: parseDate(d.registration_date), expiresAt: parseDate(d.expiry_date ?? d.expires_at ?? d.expiry) });
    }
    return { ok: true, domains: all };
  }

  return { ok: false, error: `No domain-list integration for registrar "${slug}"`, domains: [] };
}

export async function POST(req: NextRequest, ctx: Ctx) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  if (!ALLOWED.includes(session.user.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { slug } = await ctx.params;
  const { action } = (await req.json()) as { action?: string };

  const registrar = await prisma.registrar.findUnique({ where: { slug } });
  if (!registrar) return NextResponse.json({ error: "Registrar not found" }, { status: 404 });

  if (action === "testConnection") {
    if (slug === "spaceship") {
      const r = await testSpaceshipConnection();
      return r.success
        ? NextResponse.json({ success: true, message: `Connected — ${r.domainCount ?? 0} domain${r.domainCount !== 1 ? "s" : ""} in account` })
        : NextResponse.json({ success: false, error: r.error ?? "Connection failed" }, { status: 502 });
    }
    if (slug === "rodline") {
      const r = await getRodlineAccount();
      return r.success
        ? NextResponse.json({ success: true, message: `Connected — balance ${r.balance ?? "?"} ${r.currency ?? ""}${r.status ? ` (${r.status})` : ""}` })
        : NextResponse.json({ success: false, error: r.error ?? "Connection failed" }, { status: 502 });
    }
    return NextResponse.json({ error: `No test integration for registrar "${slug}"` }, { status: 400 });
  }

  if (action === "syncDomains") {
    const remote = await fetchRemoteDomains(slug);
    if (!remote.ok) return NextResponse.json({ success: false, error: remote.error ?? "Failed to list domains" }, { status: 502 });

    let matched = 0;
    const unmatched: string[] = [];
    const now = Date.now();

    for (const rd of remote.domains) {
      const local = await prisma.domain.findFirst({ where: { domainName: rd.name }, select: { id: true } });
      if (!local) { unmatched.push(rd.name); continue; }
      await prisma.domain.update({
        where: { id: local.id },
        data: {
          registrarId: registrar.id,
          ...(rd.registeredAt ? { registrationDate: rd.registeredAt } : {}),
          ...(rd.expiresAt ? { expiryDate: rd.expiresAt, status: rd.expiresAt.getTime() < now ? "EXPIRED" : "ACTIVE" } : {}),
        },
      });
      matched++;
    }

    await prisma.auditLog.create({
      data: {
        userId: session.user.id, action: "registrar.sync", resource: "Registrar", resourceId: registrar.id,
        details: `Synced ${remote.domains.length} domains from ${slug}: ${matched} matched, ${unmatched.length} unmatched`,
      },
    });

    const parts = [`${matched} matched/updated`];
    if (unmatched.length) parts.push(`${unmatched.length} not in local DB`);
    return NextResponse.json({
      success: true,
      message: `Synced ${remote.domains.length} registrar domain${remote.domains.length !== 1 ? "s" : ""}: ${parts.join(", ")}`,
      details: { total: remote.domains.length, matched, unmatched },
    });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
