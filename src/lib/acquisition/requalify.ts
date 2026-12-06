/**
 * Strict automatic re-qualification (replaces per-prospect owner approval). Every unsent prospect
 * (QUEUED, legacy APPROVED, ELIGIBLE) is re-checked against hard rules; it becomes ELIGIBLE for the
 * outreach pilot or HELD with a concrete reason. Nothing here sends email.
 *
 * Rules (all must pass for ELIGIBLE):
 *  - a published business email on the business's own website domain, with a role-based local
 *    part (info@, events@, ...). Free-mail inboxes, personal-looking addresses and form/phone-only
 *    prospects are held;
 *  - a business website (not a shared platform host) and a public source page with evidence;
 *  - verified within the last 60 days;
 *  - a US (Illinois-region) business: non-US recipients are excluded;
 *  - not a customer, never contacted before by any brand or lane (first contact only), not
 *    unsubscribed / bounced / complained anywhere, and not a duplicate of another prospect;
 *  - the personalized draft passes the forbidden-claim gate.
 */
import { prisma } from "@/lib/db";
import { isPlausibleEmail } from "@/lib/outreach-email";
import { draftProblems } from "./drafts";
import { businessKeys, domainOf, isSharedHost } from "./program";
import { ensureAcquisitionTable } from "./store";

export const STALE_DAYS = 60;
const US_STATES = new Set("AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC".split(" "));
const FREE_MAIL = /@(gmail|yahoo|hotmail|outlook|aol|icloud|me|live|msn|comcast|att|sbcglobal|proton|protonmail)\./i;
const ROLE_LOCAL = /^(info|events?|event-?sales|privateevents|private-?events|parties|party|hello|contact|booking|bookings|reservations?|catering|taproom|bar|office|manager|sales|leagues?|play|inquiries|team|banquets?|store|help|restaurant|general|chicagoevents|sales-?events|[a-z]+\.parties)$/i;

export type Verdict = { eligible: true } | { eligible: false; reason: string };

type P = {
  id: string; brand: string; name: string; state: string; website: string | null; sourceUrl: string; sourceNote: string;
  email: string | null; contactRoute: string; verifiedAt: Date; draftSubject: string; draftBody: string; relevance: string; createdAt: Date;
};

type Context = {
  customerKeys: Set<string>;
  contactedEmails: Map<string, string>;
  contactedDomains: Map<string, string>;
  optedOutEmails: Set<string>;
  optedOutDomains: Set<string>;
};

/** Pure rule check for one prospect (exported for tests). */
export function judge(p: P, ctx: Context, now: Date): Verdict {
  const hold = (reason: string): Verdict => ({ eligible: false, reason });
  if (!US_STATES.has((p.state ?? "").toUpperCase())) return hold("Not a US business (non-US recipients are excluded)");
  if (p.contactRoute !== "email" || !p.email) return hold("No published business email (contact form or phone only)");
  const email = p.email.toLowerCase();
  if (!isPlausibleEmail(email)) return hold("Email address is malformed");
  if (FREE_MAIL.test(email)) return hold("Free-mail inbox, not an address on the business's own domain");
  const site = domainOf(p.website);
  if (!site || isSharedHost(site)) return hold("No verified business website");
  const [local, emailDomain] = email.split("@");
  if (emailDomain !== site && !emailDomain.endsWith(`.${site}`) && !site.endsWith(`.${emailDomain}`)) return hold("Email domain differs from the business website domain");
  if (!ROLE_LOCAL.test(local)) return hold("Address may belong to a person, not a business role inbox");
  if (!/^https?:\/\//.test(p.sourceUrl) || p.sourceNote.trim().length < 10) return hold("No public evidence page recorded");
  if (now.getTime() - p.verifiedAt.getTime() > STALE_DAYS * 24 * 60 * 60 * 1000) return hold(`Stale: verified more than ${STALE_DAYS} days ago`);
  for (const k of businessKeys({ name: p.name, city: null, website: p.website })) if (ctx.customerKeys.has(k)) return hold("Already a customer");
  if (ctx.optedOutEmails.has(email) || ctx.optedOutDomains.has(site)) return hold("Opted out, bounced or complained before");
  const prior = ctx.contactedEmails.get(email) ?? ctx.contactedDomains.get(site);
  if (prior) return hold(`Already contacted (${prior}); first contact only`);
  const problems = draftProblems({ subject: p.draftSubject, body: p.draftBody });
  if (problems.length) return hold(`Draft failed the claim check: ${problems[0]}`);
  if (!p.draftBody.includes(p.name)) return hold("Draft is not personalized to this business");
  return { eligible: true };
}

export type RequalifyResult = { checked: number; eligible: number; held: number; reasons: Record<string, number> };

export async function requalifyAll(now = new Date()): Promise<RequalifyResult> {
  await ensureAcquisitionTable();
  const [venues, contacts, prospects] = await Promise.all([
    prisma.venue.findMany({ select: { name: true, city: true, websiteUrl: true } }),
    prisma.outreachContact.findMany({ select: { email: true, website: true, status: true, vsStatus: true, emailSentAt: true, vsEmailSentAt: true } }),
    prisma.acquisitionProspect.findMany(),
  ]);
  const ctx: Context = { customerKeys: new Set(), contactedEmails: new Map(), contactedDomains: new Map(), optedOutEmails: new Set(), optedOutDomains: new Set() };
  for (const v of venues) for (const k of businessKeys({ name: v.name, city: null, website: v.websiteUrl })) if (k.startsWith("d:")) ctx.customerKeys.add(k);
  const note = (when: Date | null, lane: string) => `${lane} ${when ? when.toISOString().slice(0, 10) : "earlier"}`;
  for (const c of contacts) {
    const e = c.email?.toLowerCase();
    const d = domainOf(c.website);
    const optedOut = ["NOT_INTERESTED", "BOUNCED", "COMPLAINED"].includes(c.status) || ["NOT_INTERESTED", "BOUNCED", "COMPLAINED"].includes(c.vsStatus ?? "");
    if (optedOut) {
      if (e) ctx.optedOutEmails.add(e);
      if (d && !isSharedHost(d)) ctx.optedOutDomains.add(d);
    }
    const sent = c.emailSentAt ? note(c.emailSentAt, "LeaguePour outreach") : c.vsEmailSentAt ? note(c.vsEmailSentAt, "VenueSprocket outreach") : null;
    if (sent) {
      if (e) ctx.contactedEmails.set(e, sent);
      if (d && !isSharedHost(d)) ctx.contactedDomains.set(d, sent);
    }
  }
  for (const p of prospects) {
    const e = p.email?.toLowerCase();
    const d = domainOf(p.website);
    if (["UNSUBSCRIBED", "BOUNCED", "COMPLAINED"].includes(p.status)) {
      if (e) ctx.optedOutEmails.add(e);
      if (d && !isSharedHost(d)) ctx.optedOutDomains.add(d);
    }
    if (p.sentAt) {
      if (e) ctx.contactedEmails.set(e, note(p.sentAt, "acquisition email"));
      if (d && !isSharedHost(d)) ctx.contactedDomains.set(d, note(p.sentAt, "acquisition email"));
    }
  }

  const candidates = prospects
    .filter((p) => ["QUEUED", "APPROVED", "ELIGIBLE", "HELD"].includes(p.status))
    .sort((a, b) => (a.relevance === b.relevance ? a.createdAt.getTime() - b.createdAt.getTime() : a.relevance === "high" ? -1 : 1));
  const claimedDomains = new Map<string, string>();
  const result: RequalifyResult = { checked: 0, eligible: 0, held: 0, reasons: {} };
  for (const p of candidates) {
    result.checked++;
    let v = judge(p, ctx, now);
    const d = domainOf(p.website);
    if (v.eligible && d) {
      const owner = claimedDomains.get(d);
      if (owner) v = { eligible: false, reason: `Duplicate business (also queued as a ${owner} prospect)` };
      else claimedDomains.set(d, p.brand === "lp" ? "LeaguePour" : "VenueSprocket");
    }
    const status = v.eligible ? "ELIGIBLE" : "HELD";
    const holdReason = v.eligible ? null : v.reason;
    if (v.eligible) result.eligible++;
    else {
      result.held++;
      const key = holdReason!.replace(/\(.*\)/, "").replace(/: .*/, "").trim();
      result.reasons[key] = (result.reasons[key] ?? 0) + 1;
    }
    if (p.status !== status || p.holdReason !== holdReason) {
      await prisma.acquisitionProspect.update({ where: { id: p.id }, data: { status, holdReason } });
    }
  }
  return result;
}
