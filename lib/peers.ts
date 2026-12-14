import type { Db, ObjectId } from "mongodb";
import { median } from "./pricing.ts";
import { segmentKey, CUSTOMER_LABEL } from "./system.ts";
import { sizeBand } from "./catalog.ts";
import type { SystemCheck, SystemSpec } from "./types.ts";

// Similar PIs checked before: same kind of site and size band. Needs at least 3 to say anything.
export async function findPeers(d: Db, spec: SystemSpec, exclude?: ObjectId): Promise<SystemCheck["peers"]> {
  const seg = segmentKey(spec);
  if (!seg || !spec.customerType || !spec.systemKw) return null;
  const rows = await d.collection("checks")
    .find({ segment: seg, systemPerKw: { $gt: 0 }, ...(exclude ? { _id: { $ne: exclude } } : {}) }, { projection: { systemPerKw: 1 } })
    .sort({ createdAt: -1 }).limit(200).toArray();
  if (rows.length < 3) return null;
  const band = sizeBand(spec.systemKw);
  return {
    count: rows.length,
    medianPerKw: median(rows.map((r) => r.systemPerKw as number)),
    segment: `${CUSTOMER_LABEL[spec.customerType]}, ${band === "small" ? "under 10 kW" : band === "medium" ? "10–100 kW" : "over 100 kW"}`,
  };
}
