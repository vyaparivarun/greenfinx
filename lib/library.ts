import type { Db } from "mongodb";
import { SEED_POINTS } from "./seed-data.ts";
import { dedupeKey } from "./ingest.ts";
import type { PricePoint } from "./types.ts";

// Loads the price library: everything seen in the last 400 days, plus the hand-checked
// starting prices that aren't already stored.
export async function loadLibrary(d: Db): Promise<PricePoint[]> {
  const since = new Date(Date.now() - 400 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  const rows = (await d
    .collection("price_points")
    .find({ observedAt: { $gte: since } }, { projection: { _id: 0, createdAt: 0 } })
    .sort({ observedAt: -1 })
    .limit(5000)
    .toArray()) as unknown as (PricePoint & { dedupeKey?: string })[];
  const have = new Set(rows.map((r) => r.dedupeKey ?? dedupeKey(r)));
  const seeds = SEED_POINTS.filter((p) => !have.has(dedupeKey(p)));
  return [...rows.map(({ dedupeKey: _k, ...p }) => p as PricePoint), ...seeds];
}
