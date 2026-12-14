import { timingSafeEqual } from "node:crypto";

export function collectorAllowed(req: Request): boolean {
  const want = process.env.COLLECTOR_KEY ?? "";
  const got = req.headers.get("x-gfx-collector-key") ?? "";
  if (want.length < 24 || got.length !== want.length) return false;
  return timingSafeEqual(Buffer.from(got), Buffer.from(want));
}
