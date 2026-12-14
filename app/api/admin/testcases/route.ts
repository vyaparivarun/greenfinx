import { ObjectId } from "mongodb";
import { db } from "@/lib/db.ts";
import { requireAdmin } from "@/lib/admin.ts";
import { cleanText, fail, json } from "@/lib/http.ts";

// Adds a checked PI to the accuracy test set, with the fair cost you know to be right.
export async function POST(req: Request) {
  if (!(await requireAdmin())) return fail("Not allowed.", 403);
  const body = await req.json().catch(() => null);
  const id = typeof body?.checkId === "string" && ObjectId.isValid(body.checkId) ? new ObjectId(body.checkId) : null;
  const fair = Number(body?.fairTotalExGst);
  if (!id || !(fair > 0)) return fail("Send the check and its known fair cost before GST.");
  const d = await db();
  const c = await d.collection("checks").findOne({ _id: id });
  if (!c?.pi) return fail("This check has no stored PI lines.", 404);
  await d.collection("test_cases").updateOne(
    { checkId: id },
    { $set: { checkId: id, pi: c.pi, inputs: c.inputs ?? {}, fairTotalExGst: fair, note: cleanText(body?.note, 300), at: new Date() } },
    { upsert: true },
  );
  return json({ ok: true, count: await d.collection("test_cases").countDocuments() });
}
