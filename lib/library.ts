import type { Db } from "mongodb";
import { SEED_POINTS } from "./seed-data.ts";
import type { PricePoint } from "./types.ts";

// Loads the price library: everything seen in the last 400 days, plus the seed prices.
export async function loadLibrary(d: Db): Promise<PricePoint[]> {
  const since = new Date(Date.now() - 400 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  const rows = await d
    .collection("price_points")
    .find({ observedAt: { $gte: since } }, { projection: { _id: 0, dedupeKey: 0, createdAt: 0 } })
    .sort({ observedAt: -1 })
    .limit(5000)
    .toArray();
  return rows.length ? (rows as unknown as PricePoint[]) : SEED_POINTS;
}
