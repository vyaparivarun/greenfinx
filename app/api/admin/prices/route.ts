import { db, ensureIndexes } from "@/lib/db.ts";
import { requireAdmin } from "@/lib/admin.ts";
import { dedupeKey, implausible, PRICE_CATEGORIES, toPricePoint } from "@/lib/ingest.ts";
import { normaliseBrand } from "@/lib/parts.ts";
import { cleanText, fail, json } from "@/lib/http.ts";
import type { SourceKind } from "@/lib/types.ts";

const KINDS: SourceKind[] = ["report", "brand", "retailer", "marketplace", "index"];
const UNITS = ["per_item", "per_wp", "per_m", "per_kg", "per_kw"] as const;
const n = (v: unknown) => (v === "" || v == null ? null : Number.isFinite(Number(v)) ? Number(v) : null);

// A price read by a person (for example from a distributor's list), with its source and date.
export async function POST(req: Request) {
  const admin = await requireAdmin();
  if (!admin) return fail("Not allowed.", 403);
  const b = await req.json().catch(() => null);
  if (!PRICE_CATEGORIES.includes(b?.category)) return fail("Choose a part.");
  if (!UNITS.includes(b?.priceUnit)) return fail("Choose a price unit.");
  if (!KINDS.includes(b?.sourceKind)) return fail("Choose the kind of source.");
  const observedAt = typeof b?.observedAt === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.observedAt) ? b.observedAt : null;
  const sourceName = cleanText(b?.sourceName, 80);
  if (!observedAt || !sourceName || !(Number(b?.price) > 0)) return fail("Enter the price, the source and the date it was seen.");
  const p = toPricePoint(
    {
      category: b.category, brand: normaliseBrand(b.brand), model: cleanText(b.model, 120) || null,
      panelWp: n(b.panelWp), panelTech: ["topcon", "perc", "hjt", "poly"].includes(b.panelTech) ? b.panelTech : null,
      dcr: b.dcr === "yes" ? true : b.dcr === "no" ? false : null, inverterKw: n(b.inverterKw), inverterPhase: b.inverterPhase === "3" ? 3 : b.inverterPhase === "1" ? 1 : null,
      cableSqmm: n(b.cableSqmm), cableCores: n(b.cableCores), packCount: n(b.packCount), lengthMetres: n(b.lengthMetres),
      price: Number(b.price), priceIncludesGst: Boolean(b.priceIncludesGst), priceUnit: b.priceUnit,
    },
    { name: sourceName, url: typeof b.sourceUrl === "string" && /^https:\/\//.test(b.sourceUrl) ? b.sourceUrl.slice(0, 500) : null, kind: b.sourceKind, at: observedAt },
  );
  if (!p) return fail("Not enough detail to work out a unit price (add the wattage, size or length).");
  const reason = implausible(p);
  const d = await db();
  await ensureIndexes(d);
  const doc = { ...p, rejected: Boolean(reason), rejectReason: reason, dedupeKey: dedupeKey(p), createdAt: new Date(), addedBy: admin.email, note: cleanText(b.note, 200) || p.note };
  await d.collection("price_points").updateOne({ dedupeKey: doc.dedupeKey }, { $set: doc }, { upsert: true });
  return json({ ok: true, priceExGst: p.priceExGst, unit: p.unit, rejected: Boolean(reason), reason });
}
