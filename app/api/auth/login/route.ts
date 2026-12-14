import { db } from "@/lib/db.ts";
import { checkPassword, startSession } from "@/lib/auth.ts";
import { fail, json } from "@/lib/http.ts";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (!email || !password) return fail("Enter your email and password.");
  const users = (await db()).collection("users");
  const u = await users.findOne({ email });
  const bad = "That email and password don't match.";
  if (!u || !u.passwordHash) return fail(bad, 401);
  if (u.lockedUntil && u.lockedUntil > new Date()) return fail("Too many attempts. Try again in 15 minutes.", 429);
  if (!(await checkPassword(password, u.passwordHash))) {
    const failed = (u.failedLogins ?? 0) + 1;
    await users.updateOne({ _id: u._id }, { $set: failed >= 5 ? { failedLogins: 0, lockedUntil: new Date(Date.now() + 15 * 60000) } : { failedLogins: failed } });
    return fail(bad, 401);
  }
  if (u.status === "suspended") return fail("This account is suspended.", 403);
  await users.updateOne({ _id: u._id }, { $set: { failedLogins: 0, lastLoginAt: new Date() }, $unset: { lockedUntil: "" } });
  await startSession(String(u._id));
  return json({ ok: true });
}
