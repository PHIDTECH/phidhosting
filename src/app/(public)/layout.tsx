import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { prisma } from "@/lib/prisma";

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const logoSetting = await prisma.systemSetting
    .findUnique({ where: { key: "site.logo" } })
    .catch(() => null);
  const logoUrl = logoSetting?.value || null;

  return (
    <>
      <Navbar logoUrl={logoUrl} />
      <main>{children}</main>
      <Footer logoUrl={logoUrl} />
    </>
  );
}
