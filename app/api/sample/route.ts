import { db } from "@/lib/db.ts";
import { readPi } from "@/lib/extract.ts";
import { loadLibrary } from "@/lib/library.ts";
import { buildVerdict } from "@/lib/verdict.ts";
import { normaliseBrand } from "@/lib/parts.ts";
import { SAMPLE_PI_BASE64 } from "@/lib/sample-pi.ts";
import { SAMPLE_PI_READ } from "@/lib/sample-pi-read.ts";
import { SAMPLE_LUMP_READ } from "@/lib/sample-lump.ts";
import { cleanSpec, cleanSplit } from "@/lib/spec-input.ts";
import { APP_VERSION } from "@/lib/version.ts";
import { json } from "@/lib/http.ts";
import type { ExtractedPi, Split, SystemSpec } from "@/lib/types.ts";

export const maxDuration = 300;

// Two made-up PIs to try the checker on: an itemised one (read by the AI once per version when
// it is connected) and a lump-sum one like most real PIs. Nothing here is saved per user.
async function itemisedPi(): Promise<{ pi: ExtractedPi; prefilled: boolean; at: Date }> {
  const d = await db();
  const cache = d.collection<{ _id: string; version: string; pi: ExtractedPi; at: Date }>("app_config");
  const row = await cache.findOne({ _id: "sample_pi" });
  if (row && row.version === APP_VERSION) return { pi: row.pi, prefilled: false, at: row.at };
  try {
    const pi = await readPi({ data: Buffer.from(SAMPLE_PI_BASE64, "base64"), mediaType: "application/pdf", filename: "sample-pi.pdf" });
    pi.lines.forEach((l) => { l.brand = normaliseBrand(l.brand); });
    await cache.updateOne({ _id: "sample_pi" }, { $set: { version: APP_VERSION, pi, at: new Date() } }, { upsert: true });
    return { pi, prefilled: false, at: new Date() };
  } catch (e) {
    console.error("sample read failed, using pre-filled lines", e instanceof Error ? e.message : e);
    return { pi: SAMPLE_PI_READ, prefilled: true, at: new Date() };
  }
}

async function run(kind: string, spec: Partial<SystemSpec>, split: Split) {
  const d = await db();
  const lump = kind === "lump";
  const { pi, prefilled, at } = lump ? { pi: SAMPLE_LUMP_READ, prefilled: true, at: new Date() } : await itemisedPi();
  const verdict = buildVerdict(pi, await loadLibrary(d), { asOf: new Date(), spec, split });
  return json({
    id: `sample-${lump ? "lump" : "itemised"}`, sampleKind: lump ? "lump" : "itemised", header: pi.header, verdict, createdAt: at, sample: true, prefilled, split,
    file: lump ? "/sample-pi-lumpsum.pdf" : "/sample-pi.pdf",
    readNotes: prefilled ? ["This sample's lines were typed in by hand, so it works without the AI reader. Everything after reading (prices, flags, verdict) ran for real."] : pi.readNotes ?? [],
  });
}

export async function GET(req: Request) {
  return run(new URL(req.url).searchParams.get("kind") ?? "itemised", {}, {});
}

// Fill in the sample's missing details to see the check change. Nothing is stored.
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  return run(body?.kind === "lump" ? "lump" : "itemised", cleanSpec(body?.spec), cleanSplit(body?.split));
}
