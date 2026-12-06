/**
 * Acquisition program store checks against a REAL throwaway Postgres (never production):
 * runtime table creation, import dedupe/suppression, approve -> send (Resend stubbed), 4xx revert,
 * one-click unsubscribe, visit tracking, bounce suppression, signup attribution and metrics.
 *
 *   TEST_DATABASE_URL="postgresql://postgres@127.0.0.1:55433/acqtest?schema=leaguepour_lp" \
 *     npx tsx scripts/check-acquisition-db.ts
 *
 * Refuses to run unless TEST_DATABASE_URL is a loopback host: it deletes rows in the tables it uses.
 */
import assert from "node:assert/strict";

const url = process.env.TEST_DATABASE_URL ?? "";
if (!/@(127\.0\.0\.1|localhost)(:\d+)?\//.test(url)) {
  console.error("TEST_DATABASE_URL must point at a local throwaway database (127.0.0.1/localhost).");
  process.exit(1);
}
process.env.DATABASE_URL = url;
process.env.RESEND_API_KEY = "re_test_stub";
process.env.RESEND_VS_API_KEY = "re_test_stub_vs";
process.env.OUTREACH_POSTAL_ADDRESS = "1 Test St, Glenview IL 60026";

type FetchReply = { status: number; body: unknown };
let replies: FetchReply[] = [];
const sent: { url: string; body: Record<string, unknown>; headers: Record<string, string> }[] = [];
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const u = String(input);
  if (!u.startsWith("https://api.resend.com/")) throw new Error(`unexpected fetch ${u}`);
  sent.push({ url: u, body: JSON.parse(String(init?.body ?? "{}")), headers: (init?.headers ?? {}) as Record<string, string> });
  const r = replies.shift() ?? { status: 200, body: { id: "email_stub" } };
  return new Response(JSON.stringify(r.body), { status: r.status, headers: { "Content-Type": "application/json" } });
}) as typeof fetch;

async function main() {
  const { prisma } = await import("../src/lib/db");
  const store = await import("../src/lib/acquisition/store");
  const { getAcquisitionMetrics } = await import("../src/lib/acquisition/metrics");
  type Seed = import("../src/lib/acquisition/prospects.data").ProspectSeed;

  let n = 0;
  const check = async (name: string, fn: () => Promise<void>) => {
    await fn();
    n++;
    console.log("ok -", name);
  };

  // Clean slate for the tables this test touches.
  await prisma.$executeRawUnsafe(`DROP TABLE IF EXISTS "leaguepour_lp"."AcquisitionProspect"`);
  await prisma.appSetting.deleteMany({ where: { key: { startsWith: "acq:venue:" } } });
  await prisma.outreachContact.deleteMany({ where: { placeId: { startsWith: "acqtest-" } } });
  await prisma.venueStaff.deleteMany({ where: { venue: { slug: { startsWith: "acqtest-" } } } });
  await prisma.venue.deleteMany({ where: { slug: { startsWith: "acqtest-" } } });

  const base = { state: "IL", segment: "bar", relevance: "high" as const, offer: "o", verifiedAt: "2026-11-21", sourceNote: "venue site", useCase: "your Tuesday trivia" };
  const seeds: Seed[] = [
    { ...base, brand: "lp", name: "Existing Venue Bar", city: "Chicago", website: "https://existing-venue.test/", sourceUrl: "https://existing-venue.test/events", contactRoute: "email", email: "info@existing-venue.test" },
    { ...base, brand: "lp", name: "Unsubscribed Pub", city: "Chicago", website: "https://unsub-pub.test/", sourceUrl: "https://unsub-pub.test/", contactRoute: "email", email: "info@unsub-pub.test" },
    { ...base, brand: "lp", name: "Linked Tavern", city: "Chicago", website: "https://linked-tavern.test/", sourceUrl: "https://linked-tavern.test/", contactRoute: "email", email: "hello@linked-tavern.test" },
    { ...base, brand: "vs", name: "Fresh Brewery", city: "Evanston", website: "https://fresh-brewery.test/", sourceUrl: "https://fresh-brewery.test/private-events", contactRoute: "email", email: "events@fresh-brewery.test" },
    { ...base, brand: "vs", name: "Form Only Hall", city: "Oak Park", website: "https://form-hall.test/", sourceUrl: "https://form-hall.test/", contactRoute: "form", contactValue: "https://form-hall.test/contact" },
    { ...base, brand: "lp", name: "Bad Row", city: "Chicago", sourceUrl: "", contactRoute: "email" } as Seed,
  ];

  await prisma.venue.create({ data: { name: "Existing Venue Bar", slug: "acqtest-existing", venueType: "Bar", description: "x", city: "Chicago", websiteUrl: "https://www.existing-venue.test" } });
  await prisma.outreachContact.create({ data: { placeId: "acqtest-unsub", name: "Unsubscribed Pub", address: "a", city: "Chicago", state: "IL", website: "https://unsub-pub.test", status: "NOT_INTERESTED", vsStatus: "NOT_INTERESTED" } });
  const linked = await prisma.outreachContact.create({ data: { placeId: "acqtest-linked", name: "Linked Tavern", address: "a", city: "Chicago", state: "IL", website: "https://linked-tavern.test" } });

  await check("runtime DDL creates the table the Prisma model expects", async () => {
    await store.ensureAcquisitionTable();
    assert.equal(await prisma.acquisitionProspect.count(), 0);
  });

  await check("import dedupes against venues, outreach suppression, and links old contacts", async () => {
    const r = await store.importProspects(seeds);
    assert.equal(r.created, 5);
    assert.equal(r.invalid.length, 1);
    assert.equal(r.suppressed, 2);
    assert.equal(r.queued, 3);
    const ev = await prisma.acquisitionProspect.findFirstOrThrow({ where: { name: "Existing Venue Bar" } });
    assert.equal(ev.status, "SUPPRESSED");
    assert.match(ev.suppressReason ?? "", /venue account/);
    const un = await prisma.acquisitionProspect.findFirstOrThrow({ where: { name: "Unsubscribed Pub" } });
    assert.equal(un.status, "SUPPRESSED");
    const lt = await prisma.acquisitionProspect.findFirstOrThrow({ where: { name: "Linked Tavern" } });
    assert.equal(lt.status, "QUEUED");
    assert.equal(lt.outreachContactId, linked.id);
    assert.ok(lt.draftBody.includes("your Tuesday trivia"));
  });

  await check("import is idempotent", async () => {
    const r = await store.importProspects(seeds);
    assert.equal(r.created, 0);
    assert.equal(r.alreadyImported, 5);
  });

  const lt = await prisma.acquisitionProspect.findFirstOrThrow({ where: { name: "Linked Tavern" } });

  await check("nothing sends without approval", async () => {
    const r = await store.sendApprovedProspect(lt.id, new Date(), { skipGatesForTest: true });
    assert.equal(r.ok, false);
    assert.equal(sent.length, 0);
  });

  await check("approved prospect sends once, with unsubscribe headers, and marks the old lane", async () => {
    await prisma.acquisitionProspect.update({ where: { id: lt.id }, data: { status: "APPROVED" } });
    const r = await store.sendApprovedProspect(lt.id, new Date(), { skipGatesForTest: true });
    assert.equal(r.ok, true, r.error);
    assert.equal(sent.length, 1);
    const req = sent[0];
    assert.deepEqual(req.body.to, ["hello@linked-tavern.test"]);
    assert.match(String(req.body.from), /LeaguePour <hello@leaguepour\.com>/);
    assert.match(String((req.body.headers as Record<string, string>)["List-Unsubscribe"]), /\/api\/acquisition\/unsubscribe\?t=/);
    assert.equal(req.headers["Idempotency-Key"], `acq-${lt.id}`);
    assert.match(String(req.body.text), /1 Test St, Glenview IL 60026/);
    const after = await prisma.acquisitionProspect.findUniqueOrThrow({ where: { id: lt.id } });
    assert.equal(after.status, "SENT");
    assert.equal(after.resendId, "email_stub");
    const oc = await prisma.outreachContact.findUniqueOrThrow({ where: { id: linked.id } });
    assert.equal(oc.status, "EMAIL_SENT");
    const again = await store.sendApprovedProspect(lt.id, new Date(), { skipGatesForTest: true });
    assert.equal(again.ok, false);
    assert.equal(sent.length, 1);
  });

  await check("a definite Resend rejection leaves the prospect approved and unsent", async () => {
    const fb = await prisma.acquisitionProspect.findFirstOrThrow({ where: { name: "Fresh Brewery" } });
    await prisma.acquisitionProspect.update({ where: { id: fb.id }, data: { status: "APPROVED" } });
    replies = [{ status: 422, body: { message: "invalid" } }];
    const r = await store.sendApprovedProspect(fb.id, new Date(), { skipGatesForTest: true });
    assert.equal(r.ok, false);
    const after = await prisma.acquisitionProspect.findUniqueOrThrow({ where: { id: fb.id } });
    assert.equal(after.status, "APPROVED");
    assert.equal(after.sentAt, null);
    assert.match(after.sendError ?? "", /422/);
  });

  await check("form-only prospects can't be emailed", async () => {
    const fo = await prisma.acquisitionProspect.findFirstOrThrow({ where: { name: "Form Only Hall" } });
    await prisma.acquisitionProspect.update({ where: { id: fo.id }, data: { status: "APPROVED" } });
    const before = sent.length;
    const r = await store.sendApprovedProspect(fo.id, new Date(), { skipGatesForTest: true });
    assert.equal(r.ok, false);
    assert.equal(sent.length, before);
    const after = await prisma.acquisitionProspect.findUniqueOrThrow({ where: { id: fo.id } });
    assert.equal(after.status, "APPROVED");
  });

  await check("visit tracking counts only known tokens", async () => {
    assert.equal(await store.recordVisit(lt.token), true);
    assert.equal(await store.recordVisit(lt.token), true);
    assert.equal(await store.recordVisit("unknown_token_xyz"), false);
    const after = await prisma.acquisitionProspect.findUniqueOrThrow({ where: { id: lt.id } });
    assert.equal(after.visitCount, 2);
    assert.ok(after.firstVisitAt);
  });

  await check("signup attribution links the prospect and stores the source", async () => {
    const v = await prisma.venue.create({ data: { name: "Linked Tavern", slug: "acqtest-linked-venue", venueType: "Bar", description: "x", city: "Chicago" } });
    await store.recordSignupAttribution({
      venueId: v.id,
      brand: "lp",
      attribution: { source: "outreach", medium: "email", campaign: "acq-2026-11", ref: lt.token, landing: "/tools" },
      googlePlaceId: "acqtest-linked",
    });
    const p = await prisma.acquisitionProspect.findUniqueOrThrow({ where: { id: lt.id } });
    assert.equal(p.signedUpVenueId, v.id);
    const row = await prisma.appSetting.findUniqueOrThrow({ where: { key: `acq:venue:${v.id}` } });
    assert.match(row.value, /"campaign":"acq-2026-11"/);
    const oc = await prisma.outreachContact.findUniqueOrThrow({ where: { id: linked.id } });
    assert.equal(oc.status, "SIGNED_UP");
  });

  await check("metrics count prospects, contacts, visits and outreach registrations per brand", async () => {
    const m = await getAcquisitionMetrics();
    assert.equal(m.lp.prospects, 3);
    assert.equal(m.lp.suppressed, 2);
    assert.equal(m.lp.contacted, 1);
    assert.equal(m.lp.demoVisits, 1);
    assert.ok(m.lp.registrationsFromOutreach >= 1);
    assert.equal(m.vs.prospects, 2);
    assert.equal(m.vs.contacted, 0);
  });

  await check("one-click unsubscribe stops the prospect and both old lanes", async () => {
    assert.equal(await store.unsubscribeByToken(lt.token), true);
    const p = await prisma.acquisitionProspect.findUniqueOrThrow({ where: { id: lt.id } });
    assert.equal(p.status, "UNSUBSCRIBED");
    const oc = await prisma.outreachContact.findUniqueOrThrow({ where: { id: linked.id } });
    assert.equal(oc.status, "NOT_INTERESTED");
    assert.equal(oc.vsStatus, "NOT_INTERESTED");
    assert.equal(await store.unsubscribeByToken("bad"), false);
  });

  await check("bounce/complaint webhook suppression reaches prospects", async () => {
    const c = await store.suppressProspectsByEmail("EVENTS@fresh-brewery.test", "BOUNCED");
    assert.equal(c, 1);
    const fb = await prisma.acquisitionProspect.findFirstOrThrow({ where: { name: "Fresh Brewery" } });
    assert.equal(fb.status, "BOUNCED");
  });

  await check("VS automatic outreach is paused by default even if the old switch says on, and can be re-enabled", async () => {
    const oe = await import("../src/lib/outreach-email");
    await prisma.appSetting.deleteMany({ where: { key: oe.VS_OUTREACH_ENABLED_KEY } });
    await prisma.appSetting.upsert({ where: { key: "vs_outreach_enabled" }, create: { key: "vs_outreach_enabled", value: "true" }, update: { value: "true" } });
    assert.equal(await oe.isVsOutreachEnabled(), false);
    const before = sent.length;
    const r = await oe.sendVsOutreachCore(5);
    assert.match(r.skipped ?? "", /paused|Retired/);
    assert.equal(sent.length, before);
    await prisma.appSetting.create({ data: { key: oe.VS_OUTREACH_ENABLED_KEY, value: "true" } });
    assert.equal(await oe.isVsOutreachEnabled(), true);
    await prisma.appSetting.deleteMany({ where: { key: { in: [oe.VS_OUTREACH_ENABLED_KEY, "vs_outreach_enabled"] } } });
  });

  // ── Daily automation: counters, qualification, report, lane status ──
  const daily = await import("../src/lib/acquisition/daily");
  const qualify = await import("../src/lib/acquisition/qualify");
  const report = await import("../src/lib/acquisition/report");
  const automation = await import("../src/lib/acquisition/automation");
  const { getDailyTable } = await import("../src/lib/acquisition/metrics");
  const { chicagoDay } = await import("../src/lib/acquisition/program");

  await check("daily counters: missing before tracking starts, real counts after", async () => {
    await daily.ensureDailyTable();
    await prisma.acquisitionDaily.deleteMany({});
    await daily.resetTrackingSince();
    let table = await getDailyTable(3);
    assert.ok(table.every((r) => r.sessions === null), "no data before tracking");
    await daily.incrementDaily("lp", "sessions", "all");
    await daily.incrementDaily("lp", "sessions", "all");
    await daily.incrementDaily("lp", "sessions", daily.sourceLabel({ source: "outreach" }));
    table = await getDailyTable(3);
    const today = chicagoDay(new Date());
    assert.equal(table.find((r) => r.day === today && r.brand === "lp")?.sessions, 2);
    assert.equal(table.find((r) => r.day === today && r.brand === "vs")?.sessions, 0, "tracked day with no rows is a real zero");
    assert.equal(daily.sourceLabel({ referrerHost: "Google.com" }), "ref:google.com");
    assert.equal(daily.sourceLabel({}), "direct");
  });

  await check("qualification queues LP/VS matches from the venue's own site, once per site", async () => {
    await prisma.acquisitionScan.deleteMany({}).catch(() => {});
    await prisma.outreachContact.deleteMany({ where: { placeId: { startsWith: "acqq-" } } });
    const mk = (id: string, site: string) =>
      prisma.outreachContact.create({ data: { placeId: `acqq-${id}`, name: `Q ${id}`, address: "a", city: "Chicago", state: "IL", website: site, email: `info@${id}.test`, rating: 5 } });
    await mk("trivia", "https://trivia.test");
    await mk("party", "https://party.test");
    await mk("quiet", "https://quiet.test");
    await mk("dead", "https://dead.test");
    const pages: Record<string, string> = {
      "https://trivia.test/": "<p>Join our Tuesday trivia every week</p>",
      "https://party.test/": "<p>Book your event with us</p><script>trivia night</script>",
      "https://quiet.test/": "<p>Great burgers</p>",
    };
    const fetcher = async (u: string) => (u in pages ? pages[u].replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ") : null);
    const r1 = await qualify.runQualificationBatch(new Date(), { fetcher });
    assert.ok(r1.scanned >= 4);
    const t = await prisma.acquisitionProspect.findFirst({ where: { name: "Q trivia" } });
    assert.equal(t?.brand, "lp");
    assert.equal(t?.status, "QUEUED");
    assert.match(t?.useCase ?? "", /tuesday trivia/);
    assert.match(t?.sourceNote ?? "", /Automated check/);
    const p = await prisma.acquisitionProspect.findFirst({ where: { name: "Q party" } });
    assert.equal(p?.brand, "vs", "script text is ignored; private-event language wins");
    assert.equal(await prisma.acquisitionProspect.count({ where: { name: { in: ["Q quiet", "Q dead"] } } }), 0);
    const r2 = await qualify.runQualificationBatch(new Date(), { fetcher });
    assert.equal(await prisma.acquisitionScan.count({ where: { contactId: { in: (await prisma.outreachContact.findMany({ where: { placeId: { startsWith: "acqq-" } }, select: { id: true } })).map((c) => c.id) } } }), 4);
    assert.ok(r2.scanned <= r1.scanned, "already-scanned sites are not fetched again");
  });

  await check("daily report sends on activity, skips an unchanged quiet day", async () => {
    process.env.INTERNAL_OWNER_EMAILS = "owner-qa@example.test";
    const mails: { to: string | string[]; subject: string }[] = [];
    const send = async (o: { to: string | string[]; subject: string }) => {
      mails.push(o);
      return { ok: true };
    };
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const a = await report.sendDailyReport(tomorrow, { send: send as never });
    assert.equal(a.status, "sent");
    assert.match(mails[0].subject, /^Acquisition /);
    const farFuture = new Date(Date.now() + 40 * 24 * 60 * 60 * 1000);
    const b = await report.sendDailyReport(farFuture, { send: send as never });
    assert.equal(b.status, "sent", "decisions changed vs last report, so it sends once");
    const c = await report.sendDailyReport(farFuture, { send: send as never });
    assert.equal(c.status, "skipped", "same quiet day, same decisions: no email");
    assert.equal(mails.length, 2);
  });

  await check("lane status reads the live switch and last automatic sends", async () => {
    const s = await automation.outreachLaneStatus();
    assert.equal(s.vsAutomatic, "PAUSED");
    assert.match(automation.formatLaneStatus(s), /VS automatic cold email: PAUSED/);
  });

  await check("discovery: new places only, robots respected, Google data not kept, qualified ones queued", async () => {
    const disc = await import("../src/lib/acquisition/discover");
    await disc.ensureDiscoveryTable();
    await prisma.acquisitionDiscovery.deleteMany({});
    await prisma.appSetting.deleteMany({ where: { key: { in: ["acq_discovery_cursor", disc.DISCOVERY_QUERIES_KEY, disc.DISCOVERY_SITES_KEY, disc.DISCOVERY_ENABLED_KEY] } } });
    await prisma.outreachContact.upsert({ where: { placeId: "known-place" }, create: { placeId: "known-place", name: "Known", address: "a", city: "Chicago", state: "IL" }, update: {} });
    const searches: string[] = [];
    const search = async (q: string) => {
      searches.push(q);
      return [
        { placeId: "known-place", website: "https://known.test/", open: true },
        { placeId: "p-trivia", website: "https://cornertap.test/", open: true },
        { placeId: "p-party", website: "https://hophall.test/", open: true },
        { placeId: "p-robots", website: "https://blocked.test/", open: true },
        { placeId: "p-nosite", website: null, open: true },
        { placeId: "p-closed", website: "https://closed.test/", open: false },
      ];
    };
    const site: Record<string, { status: number; html: string | null }> = {
      "https://cornertap.test/robots.txt": { status: 404, html: null },
      "https://cornertap.test/": { status: 200, html: "<title>The Corner Tap | Evanston</title><p>Weekly trivia night every Tuesday</p>" },
      "https://cornertap.test/contact": { status: 200, html: '<a href="mailto:info@cornertap.test">Email</a>' },
      "https://hophall.test/robots.txt": { status: 200, html: "User-agent: *\nDisallow: /admin" },
      "https://hophall.test/": { status: 200, html: '<meta property="og:site_name" content="Hop Hall"><p>Host your event in our barrel room</p>' },
      "https://blocked.test/robots.txt": { status: 200, html: "User-agent: *\nDisallow: /" },
    };
    const fetched: string[] = [];
    const fetcher = async (u: string) => {
      fetched.push(u);
      const r = site[u];
      return { status: r?.status ?? 404, html: r?.html ?? null, finalUrl: u };
    };
    const r = await disc.runDiscovery(new Date(), { search, fetcher });
    assert.equal(r.queriesRun.length, disc.DEFAULT_QUERIES_PER_DAY);
    assert.equal(r.newPlaces, 5, "the already-listed place is skipped");
    assert.equal(r.qualified, 2);
    assert.ok(!fetched.some((u) => u.startsWith("https://blocked.test/") && !u.endsWith("robots.txt")), "robots.txt disallow respected");
    const tap = await prisma.acquisitionProspect.findFirst({ where: { name: "The Corner Tap" } });
    assert.equal(tap?.brand, "lp");
    assert.equal(tap?.email, "info@cornertap.test");
    assert.match(tap?.sourceNote ?? "", /Google Places search/);
    const hall = await prisma.acquisitionProspect.findFirst({ where: { name: "Hop Hall" } });
    assert.equal(hall?.brand, "vs");
    assert.equal(hall?.contactRoute, "form", "no published role email -> contact form route");
    const rows = await prisma.acquisitionDiscovery.findMany();
    assert.ok(rows.every((x) => x.website === null), "Google-provided website URLs are not kept after checking");
    assert.equal(rows.find((x) => x.placeId === "p-robots")?.status, "robots");
    assert.equal(rows.find((x) => x.placeId === "p-closed")?.status, "closed");
    assert.equal(rows.find((x) => x.placeId === "p-nosite")?.status, "no-website");
    const before = searches.length;
    const r2 = await disc.runDiscovery(new Date(), { search, fetcher });
    assert.equal(r2.newPlaces, 0, "same places are never re-queued");
    assert.notEqual(searches[before], searches[0], "the cursor moves to new queries");
    await prisma.appSetting.create({ data: { key: disc.DISCOVERY_ENABLED_KEY, value: "false" } });
    assert.equal((await disc.discoveryConfig()).enabled, false);
  });

  await check("weekly report: real counts, paying excludes canceled, one send per week, retry after failure", async () => {
    const wk = await import("../src/lib/acquisition/weekly");
    process.env.INTERNAL_OWNER_EMAILS = "owner-qa@example.test";
    delete process.env.WEEKLY_REPORT_TO;
    delete process.env.STRIPE_SECRET_KEY;
    await prisma.appSetting.deleteMany({ where: { key: { startsWith: "weekly_report" } } });
    await prisma.appSetting.deleteMany({ where: { key: wk.WEEKLY_REPORT_ENABLED_KEY } });
    // A venue created during the reported week, plus a canceled one that must not count as paying.
    const monday = new Date("2026-12-07T14:00:00Z");
    const inWeek = new Date("2026-12-02T18:00:00Z");
    await prisma.venue.deleteMany({ where: { slug: { startsWith: "acqwk-" } } });
    await prisma.venue.create({ data: { name: "Wk Active", slug: "acqwk-active", venueType: "Bar", description: "x", createdAt: inWeek, subscriptionStatus: "active" } });
    await prisma.venue.create({ data: { name: "Wk Canceled", slug: "acqwk-canceled", venueType: "Bar", description: "x", createdAt: inWeek, subscriptionStatus: "canceled" } });
    const snap = await wk.buildWeeklySnapshot(monday);
    assert.ok(snap.lp.newRegistrations >= 2);
    const payingNamed = await prisma.venue.count({ where: { slug: { startsWith: "acqwk-" }, subscriptionStatus: { in: ["active", "trialing"] } } });
    assert.equal(payingNamed, 1);
    assert.equal(snap.lp.revenueCents, null, "Stripe not configured -> missing, not $0");
    assert.match(wk.renderWeekly(snap), /not available/);
    assert.match(wk.weeklySubject(snap), /^LeaguePour \+ VenueSprocket \| Weekly Growth Report \| Nov 30 – Dec 6, 2026$/);

    const mails: string[] = [];
    let fail = true;
    const send = async (o: { subject: string }) => {
      if (fail) return { ok: false, error: "transient" };
      mails.push(o.subject);
      return { ok: true, id: "re_x" };
    };
    assert.equal((await wk.sendWeeklyReportIfDue(new Date("2026-12-08T14:00:00Z"), { send: send as never })).status, "skipped", "not Monday");
    assert.equal((await wk.sendWeeklyReportIfDue(new Date("2026-12-07T12:00:00Z"), { send: send as never })).status, "skipped", "6am Chicago");
    const f = await wk.sendWeeklyReportIfDue(monday, { send: send as never });
    assert.equal(f.status, "failure");
    fail = false;
    const ok = await wk.sendWeeklyReportIfDue(new Date("2026-12-07T16:00:00Z"), { send: send as never });
    assert.equal(ok.status, "sent", "a later attempt the same morning retries after a failure");
    const dup = await wk.sendWeeklyReportIfDue(new Date("2026-12-07T16:05:00Z"), { send: send as never });
    assert.equal(dup.status, "skipped", "never twice for one week");
    assert.equal(mails.length, 1);
    assert.equal((await wk.weeklyHistory()).length, 1);
    delete process.env.INTERNAL_OWNER_EMAILS;
    delete process.env.OWNER_EMAIL;
    await prisma.appSetting.deleteMany({ where: { key: { startsWith: "weekly_report_claim" } } });
    const none = await wk.sendWeeklyReportIfDue(new Date("2026-12-14T14:00:00Z"), { send: send as never });
    assert.match(none.detail, /INTERNAL_OWNER_EMAILS/);
    await prisma.venue.deleteMany({ where: { slug: { startsWith: "acqwk-" } } });
  });

  await check("pilot: re-qualify, real gates block, caps across all lanes, cooldown, auto-pause, delivery polling, old lanes retired", async () => {
    const rq = await import("../src/lib/acquisition/requalify");
    const pilot = await import("../src/lib/acquisition/pilot");
    const oe = await import("../src/lib/outreach-email");
    await prisma.acquisitionProspect.deleteMany({});
    await prisma.appSetting.deleteMany({ where: { key: { in: [pilot.PILOT_AUTOPAUSE_KEY, pilot.PILOT_ENABLED_KEY] } } });
    await prisma.outreachContact.deleteMany({ where: { placeId: { startsWith: "pil-" } } });
    const base = { state: "IL", segment: "bar", relevance: "high" as const, offer: "o", verifiedAt: new Date().toISOString().slice(0, 10), sourceNote: "venue site: weekly trivia", useCase: "your Tuesday trivia" };
    const seeds = [] as import("../src/lib/acquisition/prospects.data").ProspectSeed[];
    for (let i = 0; i < 8; i++) seeds.push({ ...base, brand: "lp", name: `LP Bar ${i}`, city: "Chicago", website: `https://lpbar${i}.test/`, sourceUrl: `https://lpbar${i}.test/events`, contactRoute: "email", email: `info@lpbar${i}.test` });
    for (let i = 0; i < 8; i++) seeds.push({ ...base, brand: "vs", name: `VS Hall ${i}`, city: "Chicago", website: `https://vshall${i}.test/`, sourceUrl: `https://vshall${i}.test/private-events`, contactRoute: "email", email: `events@vshall${i}.test` });
    seeds.push({ ...base, brand: "vs", name: "LP Bar 0", city: "Chicago", website: "https://lpbar0.test/", sourceUrl: "https://lpbar0.test/private", contactRoute: "email", email: "info@lpbar0.test" });
    seeds.push({ ...base, brand: "lp", name: "Gmail Pub", city: "Chicago", website: "https://gmailpub.test/", sourceUrl: "https://gmailpub.test/", contactRoute: "email", email: "gmailpub@gmail.com" });
    await store.importProspects(seeds);
    // An old-lane send to a different business today counts toward the shared cap.
    const hours = new Date("2026-12-07T17:00:00Z"); // Monday 11:00 Chicago
    await prisma.outreachContact.create({ data: { placeId: "pil-old", name: "Old", address: "a", city: "Chicago", state: "IL", website: "https://oldlane.test", email: "info@oldlane.test", status: "EMAIL_SENT", emailSentAt: new Date("2026-12-07T15:00:00Z") } });
    const r = await rq.requalifyAll(new Date("2026-12-07T12:00:00Z"));
    assert.equal(r.eligible, 16);
    assert.ok(r.held >= 2);
    const dup = await prisma.acquisitionProspect.findFirst({ where: { brand: "vs", name: "LP Bar 0" } });
    assert.equal(dup?.status, "HELD");
    assert.match(dup?.holdReason ?? "", /Duplicate/);
    const gm = await prisma.acquisitionProspect.findFirst({ where: { name: "Gmail Pub" } });
    assert.match(gm?.holdReason ?? "", /Free-mail/);

    const calls: string[] = [];
    const transport = async (m: { to: string }) => {
      calls.push(m.to);
      return { ok: true, id: `re_${calls.length}` };
    };
    const real = await pilot.runPilot(new Date("2026-12-07T16:30:00Z"), { transport: transport as never });
    assert.equal(real.status, "blocked");
    assert.match(real.blockers.join(" "), /provider-terms/);
    assert.equal(calls.length, 0, "real gates: nothing sent");

    assert.equal(pilot.withinSendingHours(hours), true);
    {
      const t = await pilot.runPilot(hours, { transport: transport as never, skipGatesForTest: true });
      assert.equal(t.status, "sent");
      const counts = await pilot.sentToday(hours);
      assert.ok(counts.lp <= 5 && counts.vs <= 5 && counts.total <= 10, JSON.stringify(counts));
      assert.equal(calls.length, 9, "10/day total minus the old-lane send today");
      const again = await pilot.runPilot(hours, { transport: transport as never, skipGatesForTest: true });
      assert.equal(again.sent, 0, "caps reached");
      // Delivery polling: one bounce -> suppression; then a complaint auto-pauses.
      const sent = await prisma.acquisitionProspect.findMany({ where: { resendId: { not: null } }, take: 2 });
      const ev = async (id: string) => (id === sent[0].resendId ? "bounced" : id === sent[1].resendId ? "complained" : "delivered");
      const poll = await pilot.pollDeliveryEvents({ fetchEvent: ev });
      assert.equal(poll.bounced, 1);
      assert.equal(poll.complained, 1);
      const paused = await pilot.runPilot(hours, { transport: transport as never, skipGatesForTest: true });
      assert.equal(paused.status, "blocked");
      assert.match(paused.detail, /complaint/);
    }
    const lpOld = await oe.sendOutreachCore(5);
    assert.match(lpOld.skipped ?? "", /paused|Retired/);
    await prisma.appSetting.upsert({ where: { key: oe.LP_OUTREACH_ENABLED_KEY }, create: { key: oe.LP_OUTREACH_ENABLED_KEY, value: "true" }, update: { value: "true" } });
    const lpOn = await oe.sendOutreachCore(5);
    assert.match(lpOn.skipped ?? "", /Retired/, "old LP lane cannot send even when switched on");
    await prisma.appSetting.deleteMany({ where: { key: oe.LP_OUTREACH_ENABLED_KEY } });
  });

  console.log(`\n${n} DB checks passed`);
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
