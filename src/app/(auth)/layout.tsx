import React from "react";
import Link from "next/link";
import { BrandLogo } from "@/components/layout/BrandLogo";
import { prisma } from "@/lib/prisma";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const logoSetting = await prisma.systemSetting
    .findUnique({ where: { key: "site.logo" } })
    .catch(() => null);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <div className="flex justify-center py-8">
        <Link href="/" className="flex items-center gap-2 font-heading font-bold text-xl text-navy-900">
          <BrandLogo initialUrl={logoSetting?.value} />
        </Link>
      </div>
      <div className="flex-1 flex items-center justify-center px-4 pb-12">
        {children}
      </div>
      <div className="text-center py-6 text-xs text-slate-400">
        © {new Date().getFullYear()} PHIDHOSTING. All rights reserved.
      </div>
    </div>
  );
}
