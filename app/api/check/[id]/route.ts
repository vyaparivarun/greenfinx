import { ObjectId } from "mongodb";
import { currentUser } from "@/lib/auth.ts";
import { db } from "@/lib/db.ts";
import { fail, json } from "@/lib/http.ts";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return fail("Please sign in.", 401);
  const { id } = await ctx.params;
  if (!ObjectId.isValid(id)) return fail("Not found.", 404);
  const c = await (await db()).collection("checks").findOne({ _id: new ObjectId(id), userId: user.id });
  if (!c) return fail("Not found.", 404);
  return json({ id, header: c.header, readNotes: c.readNotes, verdict: c.verdict, createdAt: c.createdAt, fileName: c.fileName });
}
