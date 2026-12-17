import type { Metadata } from "next";
import { VsHeader } from "@/components/venuesprocket/vs-header";
import { VsFooter } from "@/components/venuesprocket/vs-footer";
import { VsSiteJsonLd } from "@/components/venuesprocket/vs-site-json-ld";
import { VenueSprocketGoogleTags } from "@/components/venuesprocket/vs-google-tags";
import { vsBrandMetadata } from "@/lib/vs-metadata";

/**
 * CDN freshness for every VenueSprocket page. Without this, Next marks static pages
 * `s-maxage=31536000` (one year), and Hostinger's CDN keeps those copies per edge. Its purge
 * (hosting_cache_clear, which only accepts leaguepour.com) does not evict venuesprocket.com
 * entries, so after the 2026-12-17 deploy some edges kept serving pages up to a day old. A
 * 5-minute revalidate makes Next send `s-maxage=300, stale-while-revalidate=...` instead, so
 * every edge refetches within minutes of a deploy. The lowest revalidate across a route's
 * layouts and pages wins, so this applies to every page under app/venuesprocket.
 */
export const revalidate = 300;

export const metadata: Metadata = {
  // applicationName, keywords, and a cleared canonical - see vs-metadata.ts for why every VS
  // route needs these set explicitly.
  ...vsBrandMetadata,
  // absolute, not default: a layout's own title.default is still wrapped by the PARENT template
  // (the root layout's "%s | LeaguePour"), which is what any VS page without its own title -
  // including the [...missing] 404 after hydration - showed as its tab title and og:title.
  title: {
    absolute: "VenueSprocket | Private Event Booking Software for Venues",
    template: "%s | VenueSprocket",
  },
  description:
    "VenueSprocket helps restaurants, breweries, bars, and event spaces book private events, send proposals, sign contracts, collect deposits, and create BEOs.",
  openGraph: {
    siteName: "VenueSprocket", images: [{ url: "/venuesprocket/opengraph-image", alt: "VenueSprocket - private event management software" }],
    type: "website",
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
  },
  // OG/Twitter share image comes from app/venuesprocket/opengraph-image.tsx.
  // Nested path directly, not a rewritten root path - see manifest.webmanifest/route.ts's comment.
  manifest: "/venuesprocket/manifest.webmanifest",
};

export default function VenueSprocketLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen flex flex-col bg-vs-bg text-vs-text font-sans">
      <VenueSprocketGoogleTags />
      <VsSiteJsonLd />
      <VsHeader />
      <main className="flex-1">{children}</main>
      <VsFooter />
    </div>
  );
}
