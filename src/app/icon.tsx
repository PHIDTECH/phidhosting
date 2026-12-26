import { ImageResponse } from "next/og";
import { readFile } from "fs/promises";
import path from "path";
import { prisma } from "@/lib/prisma";

// Always resolve the current uploaded logo — no rebuild needed on logo change.
export const dynamic = "force-dynamic";

export const size = { width: 64, height: 64 };
export const contentType = "image/png";

const MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

export default async function Icon() {
  try {
    const setting = await prisma.systemSetting.findUnique({
      where: { key: "site.logo" },
    });

    if (setting?.value) {
      // setting.value is like "/uploads/logo-xxx.png" — file lives in <root>/uploads/
      const rel = setting.value.replace(/^\/+/, "");
      const filePath = path.join(process.cwd(), rel);
      const ext = path.extname(filePath).toLowerCase();

      // Same traversal guard as the uploads route handler
      if (rel.startsWith("uploads/") && MIME[ext]) {
        const bytes = await readFile(filePath);
        return new Response(new Uint8Array(bytes), {
          headers: {
            "Content-Type": MIME[ext],
            "Cache-Control": "public, max-age=300, must-revalidate",
          },
        });
      }
    }
  } catch {
    // fall through to default icon
  }

  // Default: PHIDHOSTING brand badge
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          background: "#1d4ed8",
          color: "white",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 28,
          fontWeight: 800,
          borderRadius: 12,
        }}
      >
        PH
      </div>
    ),
    { ...size }
  );
}
