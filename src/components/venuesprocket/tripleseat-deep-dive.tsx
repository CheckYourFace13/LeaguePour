import Link from "next/link";
import { VS_COMPARE_DATA } from "@/lib/seo/vs-compare-data";
import { TRIPLESEAT_FACTS, VENDOR_FACTS_CHECKED_ISO, VENDOR_FACTS_CHECKED_ON } from "@/lib/seo/vs-vendor-facts";

/**
 * Extra sections for /compare/tripleseat only. Every Tripleseat statement comes from
 * TRIPLESEAT_FACTS (read from tripleseat.com on VENDOR_FACTS_CHECKED_ON); alternatives reuse the
 * descriptions already on each comparison page or the verified vendor facts.
 */
const alternatives: { slug: string; name: string; text: string }[] = [
  {
    slug: "perfect-venue",
    name: "Perfect Venue",
    text: "Private event software built for restaurants and bars. Its published pricing starts at $199 per location per month billed annually, and its pricing FAQ describes a free version.",
  },
  {
    slug: "event-temple",
    name: "Event Temple",
    text: "Aimed at hotels and event venues. Its pricing page starts at $249 a month, billed annually with a one-year minimum term.",
  },
  {
    slug: "planning-pod",
    name: "Planning Pod",
    text: "A broader event-planning toolkit that adds floor plans, seating charts, registration and budgeting. Pricing is not published on its site.",
  },
  { slug: "honeybook", name: "HoneyBook", text: VS_COMPARE_DATA.honeybook?.competitorBestFor ?? "" },
  { slug: "caterease", name: "Caterease", text: VS_COMPARE_DATA.caterease?.competitorBestFor ?? "" },
];

const differences = [
  {
    title: "Price and commitment",
    body: "VenueSprocket has a Free plan, then Starter at $29 a month and Pro at $79 a month, and you can sign up without a demo. Tripleseat lists a starting price of $375 per venue per month and routes buyers to a demo.",
  },
  {
    title: "Scope",
    body: "VenueSprocket covers inquiry, proposal, typed e-signature contract, deposit and BEO. It has no floor plans, self-serve direct booking, venue marketplace listing, room-by-room availability, POS integration or two-way calendar sync. Its calendar link is a one-way subscription for Google Calendar, Outlook or Apple Calendar.",
  },
  {
    title: "Payments",
    body: "VenueSprocket collects the deposit through Stripe on your own connected account and takes no percentage. Only the deposit is collected online: there are no payment schedules or balance tracking, which Tripleseat's Payments feature does handle.",
  },
  {
    title: "Team size",
    body: "VenueSprocket assumes one person or a small team working from one venue login, with reminder emails when a lead, proposal, contract or deposit is waiting. Tripleseat is built for sales teams, with shared discussion threads, team groups and lead routing.",
  },
];

export function TripleseatDeepDive() {
  return (
    <>
      <section aria-labelledby="tripleseat-offers" className="mb-16">
        <h2 id="tripleseat-offers" className="font-display text-2xl font-bold text-vs-text mb-4">
          What Tripleseat offers for private event booking and inquiry management
        </h2>
        <p className="text-vs-text-soft leading-relaxed mb-6">
          Tripleseat is event sales and management software for restaurants, hotels, catering companies and event
          venues. Its own feature pages describe a workflow that runs from the first inquiry to payment. Below is what
          it describes, split into what every package includes and what is sold as a package option or add-on.
        </p>

        <div className="mb-8 rounded-2xl border-2 border-vs-accent/30 bg-vs-surface-2 p-6">
          <p className="text-xs font-bold uppercase tracking-wide text-vs-muted mb-2">Published price</p>
          <p className="text-vs-text">
            <span className="font-display text-2xl font-bold">{TRIPLESEAT_FACTS.startingPrice}</span>{" "}
            {TRIPLESEAT_FACTS.priceUnit}, starting price
          </p>
          <p className="mt-2 text-sm leading-relaxed text-vs-text-soft">
            Source:{" "}
            <a href={TRIPLESEAT_FACTS.pricingSource} rel="nofollow noopener" target="_blank" className="font-semibold text-vs-accent hover:underline">
              Tripleseat packages page
            </a>
            , checked <time dateTime={VENDOR_FACTS_CHECKED_ISO}>{VENDOR_FACTS_CHECKED_ON}</time>. The same page says every plan
            includes unlimited users, integrations and full feature access. No free plan is advertised, and the page
            doesn&apos;t list prices for add-ons.
          </p>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          <div>
            <h3 className="font-display text-lg font-bold text-vs-text mb-3">Included in every Tripleseat package</h3>
            <ul className="space-y-4">
              {TRIPLESEAT_FACTS.builtIn.map((f) => (
                <li key={f.name} className="rounded-xl border border-vs-border bg-vs-surface p-4">
                  <p className="font-semibold text-vs-text">{f.name}</p>
                  <p className="mt-1 text-sm leading-relaxed text-vs-text-soft">{f.body}</p>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="font-display text-lg font-bold text-vs-text mb-3">Package options and add-ons</h3>
            <ul className="space-y-4">
              {TRIPLESEAT_FACTS.optional.map((f) => (
                <li key={f.name} className="rounded-xl border border-dashed border-vs-border p-4">
                  <p className="font-semibold text-vs-text">{f.name}</p>
                  <p className="mt-1 text-sm leading-relaxed text-vs-text-soft">{f.body}</p>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-sm leading-relaxed text-vs-text-soft">
              The packages page also lists Insights and Tickets as add-ons, and a separate Tripleseat Hotels package with
              PMS integration, room blocks and multi-day events.
            </p>
          </div>
        </div>
        <p className="mt-4 text-xs text-vs-muted">
          Feature descriptions summarize{" "}
          <a href={TRIPLESEAT_FACTS.featuresSource} rel="nofollow noopener" target="_blank" className="underline hover:text-vs-accent">
            Tripleseat&apos;s feature pages
          </a>{" "}
          as of {VENDOR_FACTS_CHECKED_ON}. Confirm current details with Tripleseat.
        </p>
      </section>

      <section aria-labelledby="tripleseat-alternatives" className="mb-16">
        <h2 id="tripleseat-alternatives" className="font-display text-2xl font-bold text-vs-text mb-4">
          Best Tripleseat alternatives
        </h2>
        <p className="text-vs-text-soft leading-relaxed mb-6">
          No single tool replaces Tripleseat for every venue. Start from the part of Tripleseat you actually use, then
          look at the tool built for that job. Each link opens our side-by-side comparison.
        </p>
        <ul className="grid gap-4 md:grid-cols-2">
          {alternatives.map((a) => (
            <li key={a.slug} className="rounded-xl border border-vs-border bg-vs-surface p-5">
              <Link href={`/compare/${a.slug}`} className="font-semibold text-vs-accent hover:underline">
                VenueSprocket vs {a.name}
              </Link>
              <p className="mt-1 text-sm leading-relaxed text-vs-text-soft">{a.text}</p>
            </li>
          ))}
          <li className="rounded-xl border-2 border-vs-accent/30 bg-vs-surface-2 p-5">
            <Link href="/pricing" className="font-semibold text-vs-accent hover:underline">
              VenueSprocket
            </Link>
            <p className="mt-1 text-sm leading-relaxed text-vs-text-soft">
              Inquiry, proposal, e-signature contract, Stripe deposit and BEO for one independent restaurant, bar,
              brewery or taproom, starting on a Free plan.
            </p>
          </li>
        </ul>
        <p className="mt-4 text-sm text-vs-text-soft">
          See all of these side by side on the{" "}
          <Link href="/compare" className="font-semibold text-vs-accent hover:underline">
            comparison hub
          </Link>
          .
        </p>
      </section>

      <section aria-labelledby="tripleseat-differences" className="mb-16">
        <h2 id="tripleseat-differences" className="font-display text-2xl font-bold text-vs-text mb-4">
          How VenueSprocket differs from Tripleseat
        </h2>
        <dl className="grid gap-4 md:grid-cols-2">
          {differences.map((d) => (
            <div key={d.title} className="rounded-xl border border-vs-border bg-vs-surface p-5">
              <dt className="font-semibold text-vs-text">{d.title}</dt>
              <dd className="mt-1 text-sm leading-relaxed text-vs-text-soft">{d.body}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}
