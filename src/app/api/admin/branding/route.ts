import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { writeFile, mkdir } from "fs/promises";
import path from "path";

const ADMIN_ROLES = ["SUPER_ADMIN", "ADMIN"];
const MAX_BYTES = 2 * 1024 * 1024; // 2 MB
const ALLOWED: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/svg+xml": "svg",
  "image/x-icon": "ico",
  "image/vnd.microsoft.icon": "ico",
};

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user || !ADMIN_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file provided" }, { status: 400 });
  }

  const ext = ALLOWED[file.type];
  if (!ext) {
    return NextResponse.json(
      { error: "Unsupported file type — use PNG, JPG, WebP, SVG or ICO" },
      { status: 400 }
    );
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "File too large — max 2 MB" }, { status: 400 });
  }

  // Stored outside public/ — Next only serves public assets that exist at
  // build time; /uploads/* is served by src/app/uploads/[...file]/route.ts
  const uploadsDir = path.join(process.cwd(), "uploads");
  await mkdir(uploadsDir, { recursive: true });

  const filename = `logo-${Date.now()}.${ext}`;
  await writeFile(path.join(uploadsDir, filename), Buffer.from(await file.arrayBuffer()));

  const url = `/uploads/${filename}`;
  await prisma.systemSetting.upsert({
    where: { key: "site.logo" },
    update: { value: url, updatedBy: session.user.id },
    create: {
      key: "site.logo",
      value: url,
      group: "branding",
      isPublic: true,
      label: "Site Logo",
      description: "Displayed in the site header and footer",
      updatedBy: session.user.id,
    },
  });

  await prisma.auditLog.create({
    data: {
      userId: session.user.id,
      action: "branding.logo_upload",
      resource: "SystemSetting",
      details: `Uploaded site logo ${filename}`,
    },
  });

  return NextResponse.json({ success: true, url });
}

export async function DELETE() {
  const session = await auth();
  if (!session?.user || !ADMIN_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await prisma.systemSetting.updateMany({
    where: { key: "site.logo" },
    data: { value: "", updatedBy: session.user.id },
  });

  return NextResponse.json({ success: true });
}
