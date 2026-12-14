import { db, ensureIndexes } from "@/lib/db.ts";
import { hashPassword, isAdminEmail, startSession } from "@/lib/auth.ts";
import { cleanText, fail, json, validEmail } from "@/lib/http.ts";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const name = cleanText(body?.name, 80);
  const org = cleanText(body?.org, 120);
  const password = typeof body?.password === "string" ? body.password : "";
  if (!validEmail(email)) return fail("Enter a valid email address.");
  if (name.length < 2) return fail("Enter your name.");
  if (org.length < 2) return fail("Enter your institution's name.");
  const rbi = cleanText(body?.rbiRegNo, 40);
  if (password.length < 10 || password.length > 200) return fail("Use a password of at least 10 characters.");
  const d = await db();
  await ensureIndexes(d);
  if (await d.collection("users").findOne({ email })) return fail("An account with this email already exists. Sign in instead.", 409);
  const res = await d.collection("users").insertOne({
    email, name, org, rbiRegNo: rbi || null, passwordHash: await hashPassword(password), status: isAdminEmail(email) ? "active" : "pending", createdAt: new Date(), failedLogins: 0,
  });
  await startSession(String(res.insertedId));
  return json({ ok: true });
}
