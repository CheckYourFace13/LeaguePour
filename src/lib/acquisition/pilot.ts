/**
 * The ONE controlled path for first-contact prospect email (owner-authorized limited pilot,
 * 2026-12-05). Every other cold-email path (the old LP/VS lanes and the per-prospect Send button)
 * is routed through `coldEmailBlockers()` and cannot send while any gate fails.
 *
 * Pilot rules: ELIGIBLE prospects only (requalify.ts), first contact only, no follow-ups; at most
 * 5 per brand and 10 in total per day counting EVERY automated sender; weekdays 9:00-16:00 in the
 * recipient's local time (America/Chicago for these Illinois businesses); 90-day recipient/domain
 * cooldown across all lanes; auto-pause on any complaint or a bounce rate >= 3% (min 2 bounces) over
 * recent pilot sends; owner emergency stop.
 *
 * Hard gates (all must pass, or nothing is sent and the exact blocker is reported):
 *  1. provider-terms: the sending provider's terms permit first-contact B2B email. Resend's
 *     Acceptable Use Policy (checked 2026-12-05) does NOT: "Sending to unsolicited recipients is
 *     not permitted on Resend" and it prohibits "unsolicited messages of any kind, including cold
 *     outreach" (https://resend.com/legal/acceptable-use). Resend is the only configured
 *     provider, so this gate fails until the owner chooses a provider whose terms allow it.
 *  2. sender-domain: each brand's From domain is verified in the provider (Resend domains API).
 *  3. postal-address: OUTREACH_POSTAL_ADDRESS is set (rendered in every footer).
 *  4. unsubscribe: the production end-to-end unsubscribe self-test passed (link + one-click).
 *  5. bounce-complaint-feed: a Resend webhook secret is configured, and delivery events are also
 *     polled for every pilot send.
 */
import { prisma } from "@/lib/db";
import { getBoolSetting, getSetting, setSetting } from "@/lib/app-settings";
import { BRAND_INFO, chicagoDay, domainOf, type AcqBrand } from "./program";
import { renderEmail, unsubscribeUrl } from "./drafts";
import { ensureAcquisitionTable } from "./store";

export const PILOT_PER_BRAND_DAILY = 5;
export const PILOT_TOTAL_DAILY = 10;
export const PILOT_HOURS = { start: 9, end: 16 } as const; // recipient local, weekdays
export const PILOT_COOLDOWN_DAYS = 90;
export const PILOT_ENABLED_KEY = "acq_pilot_enabled"; // owner emergency stop: "false" stops all sending
export const PILOT_AUTOPAUSE_KEY = "acq_pilot_auto_paused"; // set with a reason by the bounce/complaint monitor
export const UNSUB_SELFTEST_KEY = "acq_unsub_selftest_passed_at";

/** Provider terms assessment (static, sourced). Only a provider marked permitted can carry the pilot. */
export const PROVIDER_TERMS: Record<string, { permitsFirstContactB2B: boolean; source: string; checked: string; note: string }> = {
  resend: {
    permitsFirstContactB2B: false,
    source: "https://resend.com/legal/acceptable-use",
    checked: "2026-12-05",
    note: 'Resend AUP: "Sending to unsolicited recipients is not permitted on Resend"; it prohibits "unsolicited messages of any kind, including cold outreach" and requires explicit opt-in.',
  },
};
export const OUTREACH_PROVIDER = "resend";

export type Gate = { id: string; ok: boolean; detail: string };

async function resendDomainsVerified(): Promise<Gate> {
  const want: Record<AcqBrand, { key: string | undefined; domain: string }> = {
    lp: { key: process.env.RESEND_API_KEY?.trim(), domain: "leaguepour.com" },
    vs: { key: process.env.RESEND_VS_API_KEY?.trim(), domain: "venuesprocket.com" },
  };
  const notes: string[] = [];
  let ok = true;
  for (const b of ["lp", "vs"] as AcqBrand[]) {
    const { key, domain } = want[b];
    if (!key) {
      ok = false;
      notes.push(`${domain}: no API key`);
      continue;
    }
    try {
      const res = await fetch("https://api.resend.com/domains", { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(10_000) });
      if (!res.ok) {
        ok = false;
        notes.push(`${domain}: domains API HTTP ${res.status} (key cannot list domains)`);
        continue;
      }
      const data = (await res.json()) as { data?: { name?: string; status?: string }[] };
      const row = data.data?.find((d) => d.name === domain);
      if (row?.status === "verified") notes.push(`${domain}: verified`);
      else {
        ok = false;
        notes.push(`${domain}: ${row ? row.status : "not found"}`);
      }
    } catch (err) {
      ok = false;
      notes.push(`${domain}: check failed (${err instanceof Error ? err.message : String(err)})`);
    }
  }
  return { id: "sender-domain", ok, detail: notes.join("; ") };
}

/** Evaluates every hard gate. `checkDomains` calls the provider; the dashboard passes false to stay cheap. */
export async function pilotGates(opts: { checkDomains?: boolean } = {}): Promise<Gate[]> {
  const terms = PROVIDER_TERMS[OUTREACH_PROVIDER];
  const gates: Gate[] = [
    {
      id: "provider-terms",
      ok: terms.permitsFirstContactB2B,
      detail: terms.permitsFirstContactB2B ? `${OUTREACH_PROVIDER} permits first-contact B2B email` : `${OUTREACH_PROVIDER} does not permit it (${terms.note} ${terms.source}, checked ${terms.checked})`,
    },
  ];
  gates.push(opts.checkDomains === false ? { id: "sender-domain", ok: false, detail: "not checked on this page (run the gate check)" } : await resendDomainsVerified());
  const postal = process.env.OUTREACH_POSTAL_ADDRESS?.trim();
  gates.push({ id: "postal-address", ok: !!postal, detail: postal ? `set: ${postal}` : "OUTREACH_POSTAL_ADDRESS is not set" });
  const unsub = await getSetting(UNSUB_SELFTEST_KEY, "");
  gates.push({ id: "unsubscribe", ok: !!unsub, detail: unsub ? `production self-test passed ${unsub}` : "production unsubscribe self-test has not passed" });
  const webhook = !!(process.env.RESEND_WEBHOOK_SECRET?.trim() || process.env.RESEND_VS_WEBHOOK_SECRET?.trim());
  const webhookRuns = await prisma.jobRun.count({ where: { job: "resend-webhook-suppress" } }).catch(() => 0);
  gates.push({
    id: "bounce-complaint-feed",
    ok: webhook,
    detail: `${webhook ? "webhook signing secret configured" : "no Resend webhook secret configured"}; ${webhookRuns} suppression event(s) processed so far; pilot sends are also polled for delivery events`,
  });
  return gates;
}

/** Why cold email cannot be sent right now (empty = allowed). Used by every sending path. */
export async function coldEmailBlockers(opts: { checkDomains?: boolean } = {}): Promise<string[]> {
  const blockers: string[] = [];
  if (!(await getBoolSetting(PILOT_ENABLED_KEY, true))) blockers.push("Emergency stop is on");
  const paused = await getSetting(PILOT_AUTOPAUSE_KEY, "");
  if (paused) blockers.push(`Auto-paused: ${paused}`);
  for (const g of await pilotGates(opts)) if (!g.ok) blockers.push(`${g.id}: ${g.detail}`);
  return blockers;
}

// ── Caps, hours, cooldown ────────────────────────────────────────────────────

export function withinSendingHours(now: Date): boolean {
  const day = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", weekday: "short" }).format(now);
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hour: "numeric", hourCycle: "h23" }).format(now));
  return !["Sat", "Sun"].includes(day) && hour >= PILOT_HOURS.start && hour < PILOT_HOURS.end;
}

/** Automated cold sends today (Chicago day) across EVERY lane: pilot + old LP + old VS. */
export async function sentToday(now: Date): Promise<{ lp: number; vs: number; total: number }> {
  const since = new Date(now.getTime() - 30 * 60 * 60 * 1000);
  const today = chicagoDay(now);
  const [prospects, lpLane, vsLane] = await Promise.all([
    prisma.acquisitionProspect.findMany({ where: { sentAt: { gte: since } }, select: { brand: true, sentAt: true } }),
    prisma.outreachContact.findMany({ where: { emailSentAt: { gte: since } }, select: { emailSentAt: true } }),
    prisma.outreachContact.findMany({ where: { vsEmailSentAt: { gte: since } }, select: { vsEmailSentAt: true } }),
  ]);
  const lp = prospects.filter((p) => p.brand === "lp" && p.sentAt && chicagoDay(p.sentAt) === today).length + lpLane.filter((c) => c.emailSentAt && chicagoDay(c.emailSentAt) === today).length;
  const vs = prospects.filter((p) => p.brand === "vs" && p.sentAt && chicagoDay(p.sentAt) === today).length + vsLane.filter((c) => c.vsEmailSentAt && chicagoDay(c.vsEmailSentAt) === today).length;
  return { lp, vs, total: lp + vs };
}

/** Auto-pause on any complaint, or bounce rate >= 3% with at least 2 bounces, over the last 100 pilot sends. */
export async function evaluateAutoPause(): Promise<string | null> {
  const recent = await prisma.acquisitionProspect.findMany({ where: { sentAt: { not: null } }, orderBy: { sentAt: "desc" }, take: 100, select: { status: true, deliveryStatus: true } });
  if (recent.length === 0) return null;
  const complaints = recent.filter((r) => r.status === "COMPLAINED" || r.deliveryStatus === "complained").length;
  const bounces = recent.filter((r) => r.status === "BOUNCED" || r.deliveryStatus === "bounced").length;
  if (complaints > 0) return `${complaints} complaint(s) in the last ${recent.length} sends`;
  if (bounces >= 2 && bounces / recent.length >= 0.03) return `${bounces} bounces in the last ${recent.length} sends`;
  return null;
}

export type PilotResult = { status: "sent" | "skipped" | "blocked" | "failure"; sent: number; detail: string; blockers: string[] };

type Transport = (msg: { from: string; to: string; replyTo: string; subject: string; html: string; text: string; headers: Record<string, string>; idempotencyKey: string; brand: AcqBrand }) => Promise<{ ok: boolean; id?: string; status?: number; error?: string }>;

const resendTransport: Transport = async (m) => {
  const key = (m.brand === "vs" ? process.env.RESEND_VS_API_KEY : process.env.RESEND_API_KEY)?.trim();
  if (!key) return { ok: false, error: "API key missing" };
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": m.idempotencyKey },
    body: JSON.stringify({ from: m.from, to: [m.to], reply_to: m.replyTo, subject: m.subject, html: m.html, text: m.text, headers: m.headers }),
    signal: AbortSignal.timeout(30_000),
  });
  const data = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
  return res.ok ? { ok: true, id: data.id } : { ok: false, status: res.status, error: data.message ?? `HTTP ${res.status}` };
};

/**
 * One pilot pass: sends to ELIGIBLE prospects within caps and hours, only if no blocker exists.
 * Tests may inject a transport and skip gates; production always evaluates every gate.
 */
export async function runPilot(now = new Date(), opts: { transport?: Transport; skipGatesForTest?: boolean } = {}): Promise<PilotResult> {
  await ensureAcquisitionTable();
  const auto = await evaluateAutoPause();
  if (auto && !(await getSetting(PILOT_AUTOPAUSE_KEY, ""))) await setSetting(PILOT_AUTOPAUSE_KEY, `${auto} (${now.toISOString().slice(0, 10)})`);
  const blockers = opts.skipGatesForTest ? (auto ? [`Auto-paused: ${auto}`] : []) : await coldEmailBlockers();
  if (blockers.length) return { status: "blocked", sent: 0, detail: `Blocked: ${blockers[0]}`, blockers };
  if (!withinSendingHours(now)) return { status: "skipped", sent: 0, detail: "Outside weekday 9:00-16:00 Chicago", blockers: [] };
  const postal = process.env.OUTREACH_POSTAL_ADDRESS?.trim();
  if (!postal) return { status: "blocked", sent: 0, detail: "Blocked: postal address missing", blockers: ["postal-address"] };

  const counts = await sentToday(now);
  const room = { lp: Math.max(0, PILOT_PER_BRAND_DAILY - counts.lp), vs: Math.max(0, PILOT_PER_BRAND_DAILY - counts.vs) };
  let totalRoom = Math.max(0, PILOT_TOTAL_DAILY - counts.total);
  if (totalRoom === 0 || room.lp + room.vs === 0) return { status: "skipped", sent: 0, detail: `Daily caps reached (LP ${counts.lp}, VS ${counts.vs}, total ${counts.total})`, blockers: [] };

  const cooldownSince = new Date(now.getTime() - PILOT_COOLDOWN_DAYS * 24 * 60 * 60 * 1000);
  const eligible = await prisma.acquisitionProspect.findMany({ where: { status: "ELIGIBLE", sentAt: null }, orderBy: [{ relevance: "asc" }, { createdAt: "asc" }], take: 200 });
  const transport = opts.transport ?? resendTransport;
  let sent = 0;
  const errors: string[] = [];
  for (const p of eligible) {
    const brand = p.brand as AcqBrand;
    if (totalRoom === 0) break;
    if (room[brand] === 0 || !p.email) continue;
    // Cooldown and first-contact, re-checked at send time across all lanes and brands.
    const d = domainOf(p.website);
    const prior = await prisma.acquisitionProspect.findFirst({
      where: { id: { not: p.id }, sentAt: { gte: cooldownSince }, OR: [{ email: { equals: p.email, mode: "insensitive" } }, ...(d ? [{ website: { contains: d, mode: "insensitive" as const } }] : [])] },
      select: { id: true },
    });
    const lane = await prisma.outreachContact.findFirst({
      where: { OR: [{ email: { equals: p.email, mode: "insensitive" } }, ...(d ? [{ website: { contains: d, mode: "insensitive" as const } }] : [])], AND: [{ OR: [{ emailSentAt: { not: null } }, { vsEmailSentAt: { not: null } }, { status: { in: ["NOT_INTERESTED", "BOUNCED", "COMPLAINED"] } }] }] },
      select: { id: true },
    });
    if (prior || lane) {
      await prisma.acquisitionProspect.update({ where: { id: p.id }, data: { status: "HELD", holdReason: "Contacted or suppressed in another lane (found at send time)" } });
      continue;
    }
    const claim = await prisma.acquisitionProspect.updateMany({ where: { id: p.id, status: "ELIGIBLE", sentAt: null }, data: { status: "SENT", sentAt: now, sendError: null } });
    if (claim.count !== 1) continue;
    const { html, text } = renderEmail({ brand, name: p.name, body: p.draftBody, token: p.token, postalAddress: postal });
    const unsub = unsubscribeUrl(brand, p.token);
    let r: Awaited<ReturnType<Transport>>;
    try {
      r = await transport({
        from: BRAND_INFO[brand].from, to: p.email, replyTo: BRAND_INFO[brand].replyTo, subject: p.draftSubject, html, text,
        headers: { "List-Unsubscribe": `<${unsub}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" }, idempotencyKey: `acq-${p.id}`, brand,
      });
    } catch (err) {
      r = { ok: false, error: `outcome unknown: ${err instanceof Error ? err.message : String(err)}` };
    }
    if (r.ok) {
      await prisma.acquisitionProspect.update({ where: { id: p.id }, data: { resendId: r.id ?? null } });
      sent++;
      room[brand]--;
      totalRoom--;
    } else if (r.status && r.status >= 400 && r.status < 500) {
      await prisma.acquisitionProspect.update({ where: { id: p.id }, data: { status: "HELD", sentAt: null, holdReason: `Provider rejected the message: ${r.error}`.slice(0, 300) } });
      errors.push(r.error ?? "rejected");
    } else {
      // Unknown outcome: stays SENT (never risk a duplicate first contact).
      await prisma.acquisitionProspect.update({ where: { id: p.id }, data: { sendError: (r.error ?? "unknown").slice(0, 300) } });
      errors.push(r.error ?? "unknown");
      break;
    }
  }
  return { status: errors.length && sent === 0 ? "failure" : sent ? "sent" : "skipped", sent, detail: `sent ${sent}${errors.length ? `; errors: ${errors.slice(0, 2).join("; ")}` : ""}`, blockers: [] };
}

/** Polls the provider for delivery events of recent pilot sends and suppresses bounces/complaints. */
export async function pollDeliveryEvents(opts: { fetchEvent?: (id: string, brand: AcqBrand) => Promise<string | null> } = {}): Promise<{ checked: number; bounced: number; complained: number }> {
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const rows = await prisma.acquisitionProspect.findMany({ where: { sentAt: { gte: since }, resendId: { not: null } }, select: { id: true, brand: true, email: true, resendId: true, deliveryStatus: true }, take: 100 });
  const fetchEvent =
    opts.fetchEvent ??
    (async (id: string, brand: AcqBrand) => {
      const key = (brand === "vs" ? process.env.RESEND_VS_API_KEY : process.env.RESEND_API_KEY)?.trim();
      if (!key) return null;
      const res = await fetch(`https://api.resend.com/emails/${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(10_000) });
      if (!res.ok) return null;
      return ((await res.json()) as { last_event?: string }).last_event ?? null;
    });
  const out = { checked: 0, bounced: 0, complained: 0 };
  for (const r of rows) {
    if (r.deliveryStatus === "bounced" || r.deliveryStatus === "complained") continue;
    const ev = await fetchEvent(r.resendId!, r.brand as AcqBrand).catch(() => null);
    out.checked++;
    if (!ev || ev === r.deliveryStatus) continue;
    const terminal = ev === "bounced" ? "BOUNCED" : ev === "complained" ? "COMPLAINED" : null;
    await prisma.acquisitionProspect.update({ where: { id: r.id }, data: { deliveryStatus: ev, ...(terminal ? { status: terminal } : {}) } });
    if (terminal && r.email) {
      await prisma.outreachContact.updateMany({ where: { email: { equals: r.email, mode: "insensitive" } }, data: { status: terminal, vsStatus: terminal } }).catch(() => {});
      if (terminal === "BOUNCED") out.bounced++;
      else out.complained++;
    }
  }
  return out;
}
