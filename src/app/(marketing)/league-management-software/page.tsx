import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { applyManagedMetadata } from "@/lib/gravyblock-managed";
import { ACTIVE_COMPETITION_LIMITS_BY_PLAN, formatUsdCents, PLAN_DEFINITIONS } from "@/lib/pricing";
import { LP_FREE_ACTIVE_COMPETITIONS } from "@/lib/entitlements/lp-capacity";
import { PLATFORM_FEE_BPS, PLAYER_SERVICE_FEE_CENTS } from "@/lib/stripe/connect-fees";
import {
  buildBreadcrumbJsonLd,
  buildFaqPageJsonLd,
  buildWebPageJsonLd,
  safeJsonLd,
} from "@/lib/seo/json-ld-builders";

const PATH = "/league-management-software";
const TITLE = "League Management Software for Bars and Breweries | LeaguePour";
const DESCRIPTION =
  "Run a recurring bar league with online signup, QR registration, automatic round robin schedules, live standings, a TV scoreboard and Stripe entry fees.";

export async function generateMetadata(): Promise<Metadata> {
  return applyManagedMetadata(PATH, {
    title: { absolute: TITLE },
    description: DESCRIPTION,
    alternates: { canonical: PATH },
    openGraph: {
      siteName: "LeaguePour",
      images: [{ url: "/opengraph-image", alt: "LeaguePour - venue competition software for bars" }],
      title: "League management software for bars and breweries",
      description: DESCRIPTION,
      url: PATH,
    },
    robots: { index: true, follow: true },
  });
}

// Fee example derived from the same constants checkout uses, so the copy can't drift from billing.
const EXAMPLE_ENTRY_CENTS = 1000;
const PLATFORM_FEE_PCT = PLATFORM_FEE_BPS / 100;
const SERVICE_FEE = formatUsdCents(PLAYER_SERVICE_FEE_CENTS);
const EXAMPLE_PLAYER_PAYS = formatUsdCents(EXAMPLE_ENTRY_CENTS + PLAYER_SERVICE_FEE_CENTS);
const EXAMPLE_VENUE_GETS = formatUsdCents(EXAMPLE_ENTRY_CENTS - (EXAMPLE_ENTRY_CENTS * PLATFORM_FEE_BPS) / 10000);
const STARTER_PRICE = formatUsdCents(PLAN_DEFINITIONS[0].monthlyCents).replace(".00", "");
const PLAN_LIMITS = PLAN_DEFINITIONS.map((p) => {
  const limit = ACTIVE_COMPETITION_LIMITS_BY_PLAN[p.plan];
  return `${p.name} ${Number.isFinite(limit) ? limit : "unlimited"}`;
}).join(", ");

const faqs = [
  {
    q: "Can LeaguePour run a double elimination league or playoff?",
    a: "Not automatically inside a venue competition. Competitions generate single elimination brackets and round robin schedules; anything else runs by hand with the Custom format. The free double elimination bracket generator on our tools page is a standalone planning tool that is not connected to registrations, payments or standings.",
  },
  {
    q: "Do players need to download an app?",
    a: "No. Players open the competition page from a link or by scanning the QR code, create a free player account and register from their phone's browser.",
  },
  {
    q: "What does it cost to run a league?",
    a: `A new venue can run ${LP_FREE_ACTIVE_COMPETITIONS} competition at a time without a subscription. Paid plans start at ${STARTER_PRICE} a month and differ only in how many competitions can run at once. Paid entries add a ${SERVICE_FEE} player service fee and a ${PLATFORM_FEE_PCT}% platform fee; free events have neither.`,
  },
];

const jsonLd = [
  buildWebPageJsonLd({ name: "League management software for bars and breweries", description: DESCRIPTION, path: PATH }),
  buildBreadcrumbJsonLd([
    { name: "Home", path: "/" },
    { name: "League management software", path: PATH },
  ]),
  buildFaqPageJsonLd(faqs),
];

const link = "font-semibold text-lp-accent hover:underline";

export default function LeagueManagementSoftwarePage() {
  return (
    <>
      {jsonLd.map((graph, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(graph) }} />
      ))}
      <article className="mx-auto max-w-3xl px-4 py-16 md:px-6 md:py-20">
        <p className="lp-kicker text-lp-accent">League management software</p>
        <h1 className="mt-2 font-display text-4xl font-bold leading-tight md:text-5xl">
          Run a weekly league without the spreadsheet
        </h1>
        <p className="mt-5 text-lg leading-relaxed text-lp-muted">
          A league is a promise to the same group of players, week after week. LeaguePour gives bars,
          breweries and local organizers one place to take signups, collect entry fees, publish the
          schedule, record scores and show standings, so the person running the night can spend it with
          the players instead of a clipboard.
        </p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Button asChild size="lg">
            <Link href="/signup/venue">Start hosting events</Link>
          </Button>
          <Button asChild size="lg" variant="secondary">
            <Link href="/how-it-works">See how it works</Link>
          </Button>
        </div>

        <div className="mt-14 space-y-10 leading-relaxed text-lp-text-soft">
          <section>
            <h2 className="font-display text-2xl font-bold text-lp-text">Signup that fills itself</h2>
            <p className="mt-3">
              The venue creates the league once: game, dates, entry fee, rules, an optional waiver and a
              participant cap. Players register from a public competition page as individuals, as a team
              with a captain, or by inviting their roster. When the cap is reached, signup closes on its
              own. Owners, managers and staff each get their own login, and every plan includes unlimited
              staff accounts.
            </p>
          </section>

          <section>
            <h2 className="font-display text-2xl font-bold text-lp-text">Schedules and formats</h2>
            <p className="mt-3">
              Choose <strong className="text-lp-text">Round robin</strong> and LeaguePour builds the full
              schedule from your registrations, so every team plays every other team once, round by round,
              with byes handled for odd numbers. <strong className="text-lp-text">Single elimination</strong>{" "}
              builds a bracket instead. <strong className="text-lp-text">Custom</strong> is for any other
              format you run by hand. Rounds are numbered rather than dated, so you decide which night each
              round is played. Not sure which to pick? Read{" "}
              <Link href="/guides/round-robin-vs-single-elimination" className={link}>round robin vs single elimination</Link>.
            </p>
          </section>

          <section>
            <h2 className="font-display text-2xl font-bold text-lp-text">Scores, standings and the TV</h2>
            <p className="mt-3">
              Staff enter results from the venue dashboard. Standings recalculate straight away using 3
              points for a win, 1 for a tie and 0 for a loss, with total wins as the tiebreaker. Players
              check them on the public page without logging in, and a{" "}
              <Link href="/bar-league-standings" className={link}>TV scoreboard</Link> view refreshes every
              30 seconds and shows the signup QR code for anyone watching from the bar.
            </p>
          </section>

          <section>
            <h2 className="font-display text-2xl font-bold text-lp-text">QR codes, public pages and sharing</h2>
            <p className="mt-3">
              Every competition gets a public page and a printable QR code for tables and the bar. Your
              venue also gets a hub page listing all of its competitions, and players can add the league
              to their calendar with one tap. Share the link on social media, in your newsletter or on your
              Google Business Profile.
            </p>
          </section>

          <section>
            <h2 className="font-display text-2xl font-bold text-lp-text">Entry fees through your own Stripe account</h2>
            <p className="mt-3">
              Connect Stripe and players pay when they register. Payments are charged on your own Stripe
              account and paid out on your Stripe schedule. On a {formatUsdCents(EXAMPLE_ENTRY_CENTS)} entry,
              the player pays {EXAMPLE_PLAYER_PAYS} (including the {SERVICE_FEE} service fee) and the venue
              receives {EXAMPLE_VENUE_GETS} before Stripe&apos;s processing fee. Free leagues work too, with
              no payment step. More detail is in the{" "}
              <Link href="/guides/how-to-collect-entry-fees-at-your-bar" className={link}>entry fee guide</Link>.
            </p>
          </section>

          <section className="rounded-2xl border border-lp-border bg-lp-surface/40 p-7">
            <h2 className="font-display text-2xl font-bold text-lp-text">Example: an eight-week Thursday dart league</h2>
            <ol className="mt-4 list-decimal space-y-3 pl-5">
              <li>
                <strong className="text-lp-text">Set it up.</strong> Create a Round robin competition for
                teams of two, cap it at 8 teams, set a {formatUsdCents(EXAMPLE_ENTRY_CENTS)} entry fee and
                note &quot;Every Thursday, 8 weeks&quot; as the recurring rule.
              </li>
              <li>
                <strong className="text-lp-text">Fill it.</strong> Print the QR code for the dartboard
                area and post the link. Captains register and pay; signup closes at the eighth team.
              </li>
              <li>
                <strong className="text-lp-text">Publish the schedule.</strong> Eight teams produce 7
                rounds of 4 matches. Play one round each Thursday for weeks one to seven.
              </li>
              <li>
                <strong className="text-lp-text">Run each night.</strong> Staff enter scores as matches
                finish, the TV scoreboard updates and players check standings on their phones.
              </li>
              <li>
                <strong className="text-lp-text">Finish the season.</strong> Use week eight for finals,
                run by hand or as a separate single elimination competition the top teams sign up for.
              </li>
              <li>
                <strong className="text-lp-text">Go again.</strong> Duplicate &amp; relaunch copies the
                league as a draft with fresh signup dates, and an email campaign tells your opted-in
                players that the next season is open.
              </li>
            </ol>
          </section>

          <section>
            <h2 className="font-display text-2xl font-bold text-lp-text">What LeaguePour does not do</h2>
            <ul className="mt-3 list-disc space-y-2 pl-5">
              <li>
                Double elimination, Swiss, ladder and pool play are not automated inside competitions. The{" "}
                <Link href="/tools/double-elimination-bracket-generator" className={link}>free double elimination bracket generator</Link>{" "}
                is a standalone planning tool with no link to signups, payments or standings.
              </li>
              <li>The recurring rule is a label for players; it does not create new competitions automatically.</li>
              <li>Brackets are seeded in registration order, not from past standings.</li>
              <li>There is no waitlist and no check-in feature. The registration list doubles as a check-in sheet.</li>
              <li>Campaigns are sent by email only; text messages are not supported.</li>
            </ul>
          </section>

          <section>
            <h2 className="font-display text-2xl font-bold text-lp-text">Free tools and paid plans</h2>
            <p className="mt-3">
              The <Link href="/tools" className={link}>free tools</Link> (bracket generators, a round robin
              schedule generator and a standings calculator) need no account. To run leagues with signups
              and payments, a new venue can have {LP_FREE_ACTIVE_COMPETITIONS} competition running at a time
              without subscribing. Paid plans include every feature and differ only in how many competitions
              run at once ({PLAN_LIMITS}). Drafts and finished competitions never count. See{" "}
              <Link href="/pricing" className={link}>pricing</Link> for current prices.
            </p>
          </section>

          <section>
            <h2 className="font-display text-2xl font-bold text-lp-text">Leagues by game</h2>
            <p className="mt-3">
              The same workflow runs{" "}
              <Link href="/dart-league-software" className={link}>dart leagues</Link>,{" "}
              <Link href="/pool-league-management" className={link}>pool leagues</Link>,{" "}
              <Link href="/cornhole-tournament-software" className={link}>cornhole</Link>,{" "}
              <Link href="/shuffleboard-league-software" className={link}>shuffleboard</Link>,{" "}
              <Link href="/euchre-tournament-software" className={link}>euchre</Link> and{" "}
              <Link href="/bar-trivia-software" className={link}>trivia</Link>. For one-night events rather
              than seasons, see <Link href="/features/tournaments" className={link}>tournament features</Link>,
              and to weigh other options, read our <Link href="/compare" className={link}>comparisons</Link>.
            </p>
          </section>

          <section>
            <h2 className="font-display text-2xl font-bold text-lp-text">Questions</h2>
            <div className="mt-4 space-y-3">
              {faqs.map((f) => (
                <details key={f.q} className="rounded-xl border border-lp-border bg-lp-surface/40 px-5 py-4">
                  <summary className="cursor-pointer list-none font-semibold text-lp-text [&::-webkit-details-marker]:hidden">
                    {f.q}
                  </summary>
                  <p className="mt-3 text-sm leading-relaxed">{f.a}</p>
                </details>
              ))}
            </div>
          </section>
        </div>

        <div className="mt-14 flex flex-col gap-3 sm:flex-row">
          <Button asChild size="lg">
            <Link href="/signup/venue">Start hosting events</Link>
          </Button>
          <Button asChild size="lg" variant="secondary">
            <Link href="/pricing">See pricing</Link>
          </Button>
        </div>
      </article>
    </>
  );
}
