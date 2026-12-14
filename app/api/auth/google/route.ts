import { db } from "@/lib/db.ts";
import { startSession } from "@/lib/auth.ts";
import { verifyGoogleToken } from "@/lib/google.ts";
import { fail, json } from "@/lib/http.ts";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const credential = body && typeof body.credential === "string" ? body.credential : "";
  if (!credential || credential.length > 4000) return fail("Sign-in didn't complete. Please try again.");
  let p;
  try {
    p = await verifyGoogleToken(credential);
  } catch (e) {
    console.error("google sign-in rejected", e instanceof Error ? e.message : e);
    return fail("Google sign-in couldn't be confirmed. Please try again.", 401);
  }
  const users = (await db()).collection("users");
  const now = new Date();
  const res = await users.findOneAndUpdate(
    { email: p.email },
    {
      $set: { name: p.name, picture: p.picture, googleSub: p.sub, lastLoginAt: now, status: "active" },
      $setOnInsert: { email: p.email, org: "", createdAt: now },
    },
    { upsert: true, returnDocument: "after" },
  );
  if (!res) return fail("Sign-in didn't complete. Please try again.", 500);
  await startSession(String(res._id));
  return json({ ok: true });
}
