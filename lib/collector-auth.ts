import { timingSafeEqual } from "node:crypto";
import { appSecret } from "./secrets.ts";

export async function collectorAllowed(req: Request): Promise<boolean> {
  const want = await appSecret("collector_key");
  const got = req.headers.get("x-gfx-collector-key") ?? "";
  if (want.length < 24 || got.length !== want.length) return false;
  return timingSafeEqual(Buffer.from(got), Buffer.from(want));
}
