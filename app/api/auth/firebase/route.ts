import { db } from "@/lib/db.ts";
import { startSession } from "@/lib/auth.ts";
import { verifyFirebaseToken } from "@/lib/firebase-auth.ts";
import { fail, json } from "@/lib/http.ts";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const idToken = body && typeof body.idToken === "string" ? body.idToken : "";
  if (!idToken || idToken.length > 5000) return fail("Sign-in didn't complete. Please try again.");
  let p;
  try {
    p = await verifyFirebaseToken(idToken);
  } catch (e) {
    console.error("firebase sign-in rejected", e instanceof Error ? e.message : e);
    return fail("Sign-in couldn't be confirmed. Please try again.", 401);
  }
  const users = (await db()).collection("users");
  const now = new Date();
  const res = await users.findOneAndUpdate(
    { email: p.email },
    {
      $set: { name: p.name, picture: p.picture, firebaseUid: p.uid, signInProvider: p.provider, lastLoginAt: now, status: "active" },
      $setOnInsert: { email: p.email, org: "", createdAt: now },
    },
    { upsert: true, returnDocument: "after" },
  );
  if (!res) return fail("Sign-in didn't complete. Please try again.", 500);
  await startSession(String(res._id));
  return json({ ok: true });
}
