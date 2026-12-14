import { currentUser } from "@/lib/auth.ts";
import { appSecret } from "@/lib/secrets.ts";
import { fail, json } from "@/lib/http.ts";

// Shows the collector key to an admin, to paste once into the n8n credential.
export async function GET() {
  const user = await currentUser();
  if (user?.role !== "admin") return fail("Not allowed.", 403);
  return json({ key: await appSecret("collector_key"), header: "x-gfx-collector-key" });
}
