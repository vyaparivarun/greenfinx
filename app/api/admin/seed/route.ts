import { db, ensureIndexes } from "@/lib/db.ts";
import { collectorAllowed } from "@/lib/collector-auth.ts";
import { currentUser } from "@/lib/auth.ts";
import { dedupeKey } from "@/lib/ingest.ts";
import { SEED_POINTS } from "@/lib/seed-data.ts";
import { fail, json } from "@/lib/http.ts";

// Loads the hand-checked starting prices into the library. Safe to run again.
export async function POST(req: Request) {
  const user = await currentUser();
  if (!(await collectorAllowed(req)) && user?.role !== "admin") return fail("Not allowed.", 401);
  const d = await db();
  await ensureIndexes(d);
  let added = 0;
  for (const p of SEED_POINTS) {
    const key = dedupeKey(p);
    const r = await d.collection("price_points").updateOne({ dedupeKey: key }, { $setOnInsert: { ...p, dedupeKey: key, createdAt: new Date() } }, { upsert: true });
    if (r.upsertedCount) added++;
  }
  return json({ added, total: SEED_POINTS.length });
}
