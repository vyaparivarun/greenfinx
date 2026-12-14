import { db } from "@/lib/db.ts";
import { readPi } from "@/lib/extract.ts";
import { loadLibrary } from "@/lib/library.ts";
import { buildVerdict } from "@/lib/verdict.ts";
import { normaliseBrand } from "@/lib/parts.ts";
import { SAMPLE_PI_BASE64 } from "@/lib/sample-pi.ts";
import { APP_VERSION } from "@/lib/version.ts";
import { fail, json } from "@/lib/http.ts";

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
    console.error("sample read failed", e);
    return fail("The sample couldn't be read just now.", 502);
  }
  const pi = row.pi as Parameters<typeof buildVerdict>[0];
  const verdict = buildVerdict(pi, await loadLibrary(d), { asOf: new Date() });
  return json({ id: "sample", header: pi.header, readNotes: pi.readNotes ?? [], verdict, createdAt: row.at, sample: true });
}
