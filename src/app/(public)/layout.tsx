import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { WhatsAppFloat } from "@/components/layout/WhatsAppFloat";
import { prisma } from "@/lib/prisma";

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const logoSetting = await prisma.systemSetting
    .findUnique({ where: { key: "site.logo" } })
    .catch(() => null);
  const logoUrl = logoSetting?.value || null;
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "https://phidhosting.com").replace(/\/+$/, "");

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    name: "PHIDHOSTING",
    url: appUrl,
    telephone: "+255744741874",
    email: "support@phidhosting.com",
    ...(logoUrl ? { logo: `${appUrl}${logoUrl}`, image: `${appUrl}${logoUrl}` } : {}),
    address: {
      "@type": "PostalAddress",
      addressCountry: "TZ",
    },
    contactPoint: {
      "@type": "ContactPoint",
      telephone: "+255744741874",
      contactType: "customer service",
      availableLanguage: ["en", "sw"],
    },
    priceRange: "TZS",
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <Navbar logoUrl={logoUrl} />
      <main>{children}</main>
      <Footer logoUrl={logoUrl} />
      <WhatsAppFloat />
    </>
  );
}
