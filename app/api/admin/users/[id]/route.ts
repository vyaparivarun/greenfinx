import { ObjectId } from "mongodb";
import { db } from "@/lib/db.ts";
import { requireAdmin } from "@/lib/admin.ts";
import { fail, json } from "@/lib/http.ts";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return fail("Not allowed.", 403);
  const { id } = await ctx.params;
  if (!ObjectId.isValid(id)) return fail("Not found.", 404);
  const body = await req.json().catch(() => null);
  const status = { approve: "active", suspend: "suspended", reopen: "pending" }[body?.action as string];
  if (!status) return fail("Unknown action.");
  const r = await (await db()).collection("users").updateOne(
    { _id: new ObjectId(id) },
    { $set: { status, reviewedBy: admin.email, reviewedAt: new Date() } },
  );
  if (!r.matchedCount) return fail("Not found.", 404);
  return json({ ok: true, status });
}
