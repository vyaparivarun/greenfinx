import { db } from "@/lib/db.ts";
import { requireAdmin } from "@/lib/admin.ts";
import { loadLibrary } from "@/lib/library.ts";
import { evaluate, type TestCase } from "@/lib/evaluate.ts";
import { fail, json } from "@/lib/http.ts";

export async function POST() {
  if (!(await requireAdmin())) return fail("Not allowed.", 403);
  const d = await db();
  const cases = (await d.collection("test_cases").find({}).toArray()) as unknown as TestCase[];
  if (!cases.length) return fail("The test set is empty. Add checked PIs with their known fair cost first.");
  const result = evaluate(cases, await loadLibrary(d));
  await d.collection("eval_runs").insertOne({ at: new Date(), cases: result.cases, meanAbsErrorPct: result.meanAbsErrorPct, withinTenPct: result.withinTenPct, labelAgreement: result.labelAgreement });
  return json(result);
}
