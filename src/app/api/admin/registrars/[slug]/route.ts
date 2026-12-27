/**
 * Admin API — Registrar actions
 *
 * POST /api/admin/registrars/[slug]
 *   body: { action: "testConnection" | "syncDomains" }
 */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { testSpaceshipConnection, listSpaceshipDomains, getSpaceshipTransferInfo } from "@/lib/spaceship";
import { getRodlineAccount, listRodlineDomains, getRodlineDomain } from "@/lib/rodline";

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
      if (!name) continue;
      // The list payload's fields are unreliable (it reported the expiry under
      // registration_date) — GET /domains/{domain} is authoritative per the module spec.
      const detail = await getRodlineDomain(name);
      const dd = (detail.domain ?? {}) as { expiry_date?: string; registration_date?: string; created_at?: string };
      all.push({
        name,
        expiresAt: parseDate(dd.expiry_date ?? d.expiry_date ?? d.expires_at ?? d.expiry),
        registeredAt: parseDate(dd.registration_date ?? dd.created_at),
      });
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
  const { action, domain } = (await req.json()) as { action?: string; domain?: string };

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
    let imported = 0;
    const unmatched: string[] = [];
    const now = Date.now();

    for (const rd of remote.domains) {
      const status = rd.expiresAt && rd.expiresAt.getTime() < now ? "EXPIRED" : "ACTIVE";

      const local = await prisma.domain.findFirst({ where: { domainName: rd.name }, select: { id: true } });
      if (local) {
        await prisma.domain.update({
          where: { id: local.id },
          data: {
            registrarId: registrar.id,
            ...(rd.registeredAt ? { registrationDate: rd.registeredAt } : {}),
            ...(rd.expiresAt ? { expiryDate: rd.expiresAt, status } : {}),
          },
        });
        matched++;
        continue;
      }

      // Not in DB — resolve an owner via the matching hosting account or email service
      const owner =
        (await prisma.hostingAccount.findFirst({ where: { domain: rd.name }, select: { user: { select: { id: true, email: true } } } })) ??
        (await prisma.emailService.findFirst({ where: { domain: rd.name }, select: { user: { select: { id: true, email: true } } } }));

      if (!owner) { unmatched.push(rd.name); continue; }

      await prisma.domain.create({
        data: {
          userId: owner.user.id,
          domainName: rd.name,
          tld: rd.name.split(".").slice(1).join("."),
          registrarId: registrar.id,
          status,
          registrationDate: rd.registeredAt ?? null,
          expiryDate: rd.expiresAt ?? null,
          registrantEmail: owner.user.email,
        },
      });
      imported++;
    }

    await prisma.auditLog.create({
      data: {
        userId: session.user.id, action: "registrar.sync", resource: "Registrar", resourceId: registrar.id,
        details: `Synced ${remote.domains.length} domains from ${slug}: ${matched} updated, ${imported} imported, ${unmatched.length} unmatched`,
      },
    });

    const parts = [`${matched} updated`, `${imported} imported`];
    if (unmatched.length) parts.push(`${unmatched.length} unlinked`);
    return NextResponse.json({
      success: true,
      message: `Synced ${remote.domains.length} registrar domain${remote.domains.length !== 1 ? "s" : ""}: ${parts.join(", ")}`,
      details: { total: remote.domains.length, matched, imported, unmatched },
    });
  }

  if (action === "transferStatus") {
    if (!domain) return NextResponse.json({ error: "Domain is required" }, { status: 400 });
    const d = domain.trim().toLowerCase();
    if (slug === "spaceship") {
      const r = await getSpaceshipTransferInfo(d);
      if (!r.success) return NextResponse.json({ success: false, error: r.error ?? "Transfer lookup failed" }, { status: 502 });
      return NextResponse.json({ success: true, domain: d, transfer: r.transfer });
    }
    if (slug === "rodline") {
      const r = await getRodlineDomain(d);
      if (!r.success) return NextResponse.json({ success: false, error: r.error ?? "Domain lookup failed" }, { status: 502 });
      return NextResponse.json({ success: true, domain: d, transfer: r.domain });
    }
    return NextResponse.json({ error: `Transfer status not supported for registrar "${slug}"` }, { status: 400 });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
