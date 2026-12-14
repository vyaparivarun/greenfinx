import { googleClientId } from "@/lib/google.ts";
import { json } from "@/lib/http.ts";

export const dynamic = "force-dynamic";

// What the sign-in screen needs. The Google client ID is public by design.
export async function GET() {
  return json({ googleClientId: googleClientId() || null });
}
