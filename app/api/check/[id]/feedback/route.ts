import { ObjectId } from "mongodb";
import { currentUser } from "@/lib/auth.ts";
import { db } from "@/lib/db.ts";
import { cleanText, fail, json } from "@/lib/http.ts";

// "Was this result right?" from the credit manager, kept for learning.
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return fail("Please sign in.", 401);
  const { id } = await ctx.params;
  if (!ObjectId.isValid(id)) return fail("Not found.", 404);
  const body = await req.json().catch(() => null);
  const rating = body?.rating === "right" || body?.rating === "wrong" ? body.rating : null;
  if (!rating) return fail("Choose right or wrong.");
  const d = await db();
  const check = await d.collection("checks").findOne({ _id: new ObjectId(id), userId: user.id }, { projection: { _id: 1 } });
  if (!check) return fail("Not found.", 404);
  await d.collection("feedback").updateOne(
    { checkId: check._id, userId: user.id },
    { $set: { rating, note: cleanText(body?.note, 1000), at: new Date() } },
    { upsert: true },
  );
  return json({ ok: true });
}
