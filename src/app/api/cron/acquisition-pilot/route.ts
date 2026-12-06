import { NextResponse } from "next/server";
import { runJob } from "@/lib/job-runs";
import { withScheduledSlot } from "@/lib/job-claims";
import { pollDeliveryEvents, runPilot } from "@/lib/acquisition/pilot";

export const runtime = "nodejs";

/**
 * Limited outreach pilot (src/lib/acquisition/pilot.ts), weekdays 16:30 UTC (10:30 CST / 11:30 CDT,
 * inside the 9-16 Chicago sending window). Polls delivery events for recent pilot sends, then sends
 * at most 5 per brand / 10 total per day - but only if every hard gate passes; otherwise it records
 * the exact blocker and sends nothing. CRON_SECRET required; one execution per slot.
 */
async function handle(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return NextResponse.json({ ok: false, error: "CRON_SECRET is not configured." }, { status: 500 });
  const url = new URL(request.url);
  const given = url.searchParams.get("secret") ?? request.headers.get("authorization")?.replace("Bearer ", "");
  if (given !== secret) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const delivery = await pollDeliveryEvents().catch((err) => ({ error: String(err) }));
  const outcome = await runJob("acquisition-pilot", async () => {
    const r = await runPilot();
    return { status: r.status === "sent" ? ("success" as const) : r.status === "failure" ? ("failure" as const) : ("skipped" as const), detail: r.detail.slice(0, 900), result: r };
  });
  console.log("[acquisition-pilot]", JSON.stringify({ delivery, outcome }).slice(0, 900));
  return NextResponse.json({ ok: true, delivery, ...outcome });
}

export const GET = withScheduledSlot("acquisition-pilot", handle);
