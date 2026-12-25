import { NextResponse } from "next/server";
import { readFile } from "fs/promises";
import path from "path";

export const dynamic = "force-dynamic";

const UPLOADS_DIR = path.join(process.cwd(), "uploads");

const TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  svg: "image/svg+xml",
  ico: "image/x-icon",
  gif: "image/gif",
};

/** Serve files uploaded at runtime — public/ only serves build-time assets. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ file: string[] }> }
) {
  const { file } = await params;
  const rel = file?.join("/") ?? "";

  // Path traversal guard
  const resolved = path.resolve(UPLOADS_DIR, rel);
  if (!rel || !resolved.startsWith(UPLOADS_DIR + path.sep)) {
    return new NextResponse("Not found", { status: 404 });
  }

  const ext = resolved.split(".").pop()?.toLowerCase() ?? "";
  const contentType = TYPES[ext];
  if (!contentType) {
    return new NextResponse("Not found", { status: 404 });
  }

  try {
    const buf = await readFile(resolved);
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": contentType,
        // Filenames contain a timestamp — safe to cache immutably
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
}
