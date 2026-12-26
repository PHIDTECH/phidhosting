"use client";
import { useEffect, useState } from "react";

/**
 * Brand logo used by Navbar + Footer.
 * Renders the server-provided URL immediately, then refreshes from
 * /api/site-config on mount — so uploads appear on statically
 * prerendered pages without a rebuild.
 */
export function BrandLogo({ initialUrl }: { initialUrl?: string | null }) {
  const [url, setUrl] = useState(initialUrl ?? null);

  useEffect(() => {
    fetch("/api/site-config")
      .then((r) => r.json())
      .then((d) => setUrl(d.logoUrl ?? null))
      .catch(() => {});
  }, []);

  if (url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={url}
        alt="PHIDHOSTING"
        className="h-9 w-9 rounded-lg object-contain"
      />
    );
  }

  return (
    <>
      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600">
        <span className="text-white text-xs font-bold">PH</span>
      </div>
      PHIDHOSTING
    </>
  );
}
