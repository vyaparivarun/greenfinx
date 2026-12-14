import { db } from "@/lib/db.ts";
import { readPi } from "@/lib/extract.ts";
import { loadLibrary } from "@/lib/library.ts";
import { buildVerdict } from "@/lib/verdict.ts";
import { normaliseBrand } from "@/lib/parts.ts";
import { SAMPLE_PI_BASE64 } from "@/lib/sample-pi.ts";
import { SAMPLE_PI_READ } from "@/lib/sample-pi-read.ts";
import { APP_VERSION } from "@/lib/version.ts";
import { json } from "@/lib/http.ts";

export const maxDuration = 300;

// A worked example on a made-up PI. The AI reads it once per app version; the result is cached.
export async function GET() {
  const d = await db();
  const cache = d.collection<{ _id: string; version: string; pi: unknown; at: Date }>("app_config");
  let row = await cache.findOne({ _id: "sample_pi" });
  try {
    if (!row || row.version !== APP_VERSION) {
      const pi = await readPi({ data: Buffer.from(SAMPLE_PI_BASE64, "base64"), mediaType: "application/pdf", filename: "sample-pi.pdf" });
      pi.lines.forEach((l) => { l.brand = normaliseBrand(l.brand); });
      await cache.updateOne({ _id: "sample_pi" }, { $set: { version: APP_VERSION, pi, at: new Date() } }, { upsert: true });
      row = { _id: "sample_pi", version: APP_VERSION, pi, at: new Date() };
    }
  } catch (e) {
    // No AI connected yet (or it failed): show the price check on the lines typed in by hand.
    console.error("sample read failed, using pre-filled lines", e instanceof Error ? e.message : e);
    const verdict = buildVerdict(SAMPLE_PI_READ, await loadLibrary(d), { asOf: new Date() });
    return json({
      id: "sample", header: SAMPLE_PI_READ.header, verdict, createdAt: new Date(), sample: true, prefilled: true,
      readNotes: ["The AI reader isn't connected yet, so this sample's lines were typed in by hand. Everything after reading (prices, flags, verdict) ran for real."],
    });
  }
  const pi = row.pi as Parameters<typeof buildVerdict>[0];
  const verdict = buildVerdict(pi, await loadLibrary(d), { asOf: new Date() });
  return json({ id: "sample", header: pi.header, readNotes: pi.readNotes ?? [], verdict, createdAt: row.at, sample: true });
}
