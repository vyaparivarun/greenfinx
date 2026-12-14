import { db } from "@/lib/db.ts";
import { requireAdmin } from "@/lib/admin.ts";
import { isFreeEmail } from "@/lib/auth.ts";
import { fail, json } from "@/lib/http.ts";

export async function GET() {
  if (!(await requireAdmin())) return fail("Not allowed.", 403);
  const rows = await (await db()).collection("users")
    .find({}, { projection: { passwordHash: 0, failedLogins: 0, lockedUntil: 0 } })
    .sort({ createdAt: -1 }).limit(200).toArray();
  return json({ users: rows.map((u) => ({ id: String(u._id), email: u.email, name: u.name, org: u.org, rbiRegNo: u.rbiRegNo ?? null, status: u.status, freeEmail: isFreeEmail(u.email), createdAt: u.createdAt })) });
}
