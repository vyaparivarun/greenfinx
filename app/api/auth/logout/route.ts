import { endSession } from "@/lib/auth.ts";
import { json } from "@/lib/http.ts";

export async function POST() {
  await endSession();
  return json({ ok: true });
}
