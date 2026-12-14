import { currentUser } from "@/lib/auth.ts";
import { db } from "@/lib/db.ts";
import { fail, json } from "@/lib/http.ts";

// What the price library and the PI database hold, for the page's "Price library" panel.
export async function GET() {
  if (!(await currentUser())) return fail("Please sign in.", 401);
  const d = await db();
  const [library, runs, byState] = await Promise.all([
    d.collection("price_points").aggregate([
      { $match: { rejected: { $ne: true } } },
      { $group: { _id: "$category", count: { $sum: 1 }, latest: { $max: "$observedAt" }, sources: { $addToSet: "$sourceName" } } },
      { $sort: { _id: 1 } },
    ]).toArray(),
    d.collection("collector_runs").find({}, { projection: { _id: 0 } }).sort({ at: -1 }).limit(10).toArray(),
    d.collection("pi_lines").aggregate([
      { $match: { category: "panel", unit: "per_wp", unitPrice: { $gt: 0 } } },
      { $group: { _id: "$state", avgPerWp: { $avg: "$unitPrice" }, lines: { $sum: 1 }, installers: { $addToSet: "$epcName" } } },
      { $project: { avgPerWp: 1, lines: 1, installers: { $size: "$installers" } } },
      { $sort: { lines: -1 } }, { $limit: 15 },
    ]).toArray(),
  ]);
  return json({ library, runs, panelPriceByState: byState });
}
