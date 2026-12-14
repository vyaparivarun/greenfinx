import { db, ensureIndexes } from "@/lib/db.ts";
import { collectorAllowed } from "@/lib/collector-auth.ts";
import { dedupeKey, htmlToText, implausible, readPricesFromPage, toPricePoint } from "@/lib/ingest.ts";
import { fail, json } from "@/lib/http.ts";
import type { PricePoint, SourceKind } from "@/lib/types.ts";

export const maxDuration = 300;
const KINDS: SourceKind[] = ["report", "brand", "retailer", "marketplace", "index"];

// Called by the n8n collectors: one fetched page per call.
export async function POST(req: Request) {
  if (!(await collectorAllowed(req))) return fail("Not allowed.", 401);
  const body = await req.json().catch(() => null);
  const sourceName = typeof body?.sourceName === "string" ? body.sourceName.slice(0, 80) : "";
  const sourceUrl = typeof body?.sourceUrl === "string" && /^https:\/\//.test(body.sourceUrl) ? body.sourceUrl.slice(0, 500) : null;
  const sourceKind = KINDS.includes(body?.sourceKind) ? (body.sourceKind as SourceKind) : null;
  const content = typeof body?.content === "string" ? body.content : "";
  if (!sourceName || !sourceKind || content.length < 50) return fail("Send sourceName, sourceKind and the page content.");

  const d = await db();
  await ensureIndexes(d);
  const at = new Date().toISOString().slice(0, 10);
  const text = /<\w+[^>]*>/.test(content) ? htmlToText(content) : content.slice(0, 60000);
  const run = { at: new Date(), sourceName, sourceUrl, found: 0, kept: 0, rejected: 0, error: null as string | null };
  try {
    const items = await readPricesFromPage(text, `${sourceName} (${sourceKind}) ${sourceUrl ?? ""}`);
    run.found = items.length;
    for (const it of items) {
      const p = toPricePoint(it, { name: sourceName, url: sourceUrl, kind: sourceKind, at });
      if (!p) { run.rejected++; continue; }
      const reason = implausible(p);
      const doc: PricePoint & { dedupeKey: string; createdAt: Date } = { ...p, rejected: Boolean(reason), rejectReason: reason, dedupeKey: dedupeKey(p), createdAt: new Date() };
      await d.collection("price_points").updateOne({ dedupeKey: doc.dedupeKey }, { $setOnInsert: doc }, { upsert: true });
      if (reason) run.rejected++; else run.kept++;
    }
  } catch (e) {
    run.error = e instanceof Error ? e.message.slice(0, 300) : "Unknown error";
  }
  await d.collection("collector_runs").insertOne(run);
  return json(run, run.error ? 502 : 200);
}
