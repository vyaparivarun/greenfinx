import { firebaseConfig } from "@/lib/firebase-auth.ts";
import { json } from "@/lib/http.ts";

export const dynamic = "force-dynamic";

// What the sign-in screen needs. Firebase web config values are public by design.
export async function GET() {
  return json({ firebase: firebaseConfig() });
}
