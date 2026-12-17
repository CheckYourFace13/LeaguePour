import type { Metadata } from "next";
import Link from "next/link";
import { applyManagedMetadata } from "@/lib/gravyblock-managed";
import { COMPARE_PAGES } from "@/lib/seo/compare-pages";
import { buildBreadcrumbJsonLd, buildItemListJsonLd, safeJsonLd } from "@/lib/seo/json-ld-builders";

const TITLE = "Compare LeaguePour With Other Ways to Run Bar Competitions";
const DESCRIPTION =
  "Honest comparisons of LeaguePour with Challonge, bracket generators, spreadsheets, Facebook Events, Eventbrite and general tournament software, including when another option is enough.";

export async function generateMetadata(): Promise<Metadata> {
  return applyManagedMetadata("/compare", {
    title: { absolute: `${TITLE} | LeaguePour` },
    description: DESCRIPTION,
    alternates: { canonical: "/compare" },
    openGraph: {
      siteName: "LeaguePour",
      images: [{ url: "/opengraph-image", alt: "LeaguePour - venue competition software for bars" }],
      title: "Compare LeaguePour with other options",
      description: DESCRIPTION,
      url: "/compare",
    },
    robots: { index: true, follow: true },
  });
}

const jsonLd = [
  buildBreadcrumbJsonLd([
    { name: "Home", path: "/" },
    { name: "Compare", path: "/compare" },
  ]),
  buildItemListJsonLd({
    name: "LeaguePour comparisons",
    description: DESCRIPTION,
    path: "/compare",
    items: COMPARE_PAGES.map((p) => ({ name: p.title, url: `/compare/${p.slug}` })),
  }),
];

const pickers = [
  {
    need: "You just need matchups drawn for one night",
    answer: (
      <>
        A free bracket tool is enough, including our own{" "}
        <Link href="/tools" className="font-semibold text-lp-accent hover:underline">free bracket and schedule generators</Link>.
        No account needed.
      </>
    ),
  },
  {
    need: "You want people to hear about the night",
    answer: <>Keep posting on social media. Point the post at a signup page so interest turns into a registration list.</>,
  },
  {
    need: "You run the same competition every week or every season",
    answer: (
      <>
        That is what LeaguePour is for: signup, entry fees, schedules, scores and standings in one place. See{" "}
        <Link href="/league-management-software" className="font-semibold text-lp-accent hover:underline">how a league runs on LeaguePour</Link>.
      </>
    ),
  },
];

export default function CompareHubPage() {
  return (
    <>
      {jsonLd.map((graph, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(graph) }} />
      ))}
      <div className="mx-auto max-w-5xl px-4 py-16 md:px-6 md:py-20">
        <p className="lp-kicker text-lp-accent">Compare</p>
        <h1 className="mt-2 font-display text-4xl font-bold leading-tight md:text-5xl">
          How LeaguePour compares
        </h1>
        <p className="mt-5 max-w-3xl text-lg leading-relaxed text-lp-muted">
          LeaguePour is built for one job: helping bars, breweries and other venues run competitions
          that players sign up for, pay for and come back to. Plenty of tools overlap with part of that
          job. These comparisons say plainly what each alternative does well and when it is all you need.
        </p>

        <div className="mt-12 grid gap-5 sm:grid-cols-2">
          {COMPARE_PAGES.map((p) => (
            <Link
              key={p.slug}
              href={`/compare/${p.slug}`}
              className="group flex flex-col rounded-2xl border border-lp-border bg-lp-surface/40 p-6 transition-colors hover:border-lp-accent"
            >
              <h2 className="font-display text-xl font-bold text-lp-text group-hover:text-lp-accent">
                LeaguePour vs {p.shortName}
              </h2>
              <p className="mt-2 flex-1 text-sm leading-relaxed text-lp-text-soft">{p.hubSummary}</p>
              <span className="mt-4 text-sm font-semibold text-lp-accent">Read the comparison →</span>
            </Link>
          ))}
        </div>

        <section className="mt-16 rounded-2xl border border-lp-border bg-lp-surface/40 p-7">
          <h2 className="font-display text-2xl font-bold text-lp-text">A quick way to choose</h2>
          <dl className="mt-5 space-y-5">
            {pickers.map((p) => (
              <div key={p.need}>
                <dt className="font-semibold text-lp-text">{p.need}</dt>
                <dd className="mt-1 text-sm leading-relaxed text-lp-text-soft">{p.answer}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="mt-12">
          <h2 className="font-display text-2xl font-bold text-lp-text">What LeaguePour does not do yet</h2>
          <p className="mt-3 max-w-3xl leading-relaxed text-lp-text-soft">
            Inside a venue competition, LeaguePour generates single elimination brackets and round robin
            schedules automatically. Double elimination, Swiss, ladder and pool play are not automated;
            you can run them by hand with the Custom format. If an automated format we lack is essential,
            a dedicated bracket tool may suit you better.{" "}
            <Link href="/features/tournaments" className="font-semibold text-lp-accent hover:underline">
              See what is live and what is planned
            </Link>
            .
          </p>
        </section>

        <div className="mt-12 flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <Link href="/league-management-software" className="font-semibold text-lp-accent hover:underline">League management software →</Link>
          <Link href="/pricing" className="font-semibold text-lp-accent hover:underline">Pricing →</Link>
          <Link href="/how-it-works" className="font-semibold text-lp-accent hover:underline">How it works →</Link>
          <Link href="/signup/venue" className="font-semibold text-lp-accent hover:underline">Start hosting events →</Link>
        </div>
      </div>
    </>
  );
}
