import type { MetadataRoute } from "next";
import { prisma } from "@/lib/prisma";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = (process.env.NEXT_PUBLIC_APP_URL || "https://phidhosting.com").replace(/\/+$/, "");

  const staticPages = [
    { path: "", priority: 1.0 },
    { path: "/hosting", priority: 0.9 },
    { path: "/email-hosting", priority: 0.9 },
    { path: "/domains", priority: 0.9 },
    { path: "/domain-transfer", priority: 0.7 },
    { path: "/pricing", priority: 0.8 },
    { path: "/about", priority: 0.6 },
    { path: "/contact", priority: 0.7 },
    { path: "/support", priority: 0.6 },
    { path: "/faq", priority: 0.6 },
  ];

  // Published legal/content pages
  const pages = await prisma.contentPage
    .findMany({ where: { status: "PUBLISHED" }, select: { slug: true, updatedAt: true } })
    .catch(() => []);

  return [
    ...staticPages.map((p) => ({
      url: `${base}${p.path}`,
      lastModified: new Date(),
      changeFrequency: "weekly" as const,
      priority: p.priority,
    })),
    ...pages.map((p) => ({
      url: `${base}/${p.slug}`,
      lastModified: p.updatedAt,
      changeFrequency: "yearly" as const,
      priority: 0.4,
    })),
  ];
}
