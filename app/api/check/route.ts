import { ObjectId } from "mongodb";
import { createHash } from "node:crypto";
import { currentUser } from "@/lib/auth.ts";
import { db, ensureIndexes } from "@/lib/db.ts";
import { readPi } from "@/lib/extract.ts";
import { loadLibrary } from "@/lib/library.ts";
import { buildVerdict } from "@/lib/verdict.ts";
import { fail, json } from "@/lib/http.ts";
import type { ExtractedPi } from "@/lib/types.ts";
import { normaliseBrand } from "@/lib/parts.ts";
import { APP_VERSION } from "@/lib/version.ts";
import { pickModel } from "@/lib/model.ts";
import { deriveSpec, segmentKey } from "@/lib/system.ts";
import { findPeers } from "@/lib/peers.ts";
import type { SystemSpec } from "@/lib/types.ts";

export const maxDuration = 300;

const TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
const MAX_BYTES = 4 * 1024 * 1024;

function num(v: FormDataEntryValue | null): number | null {
  if (typeof v !== "string" || !v.trim()) return null;
  const n = Number(v.replace(/[,₹\s]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
}

export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return fail("Please sign in.", 401);
  if (user.status !== "active") return fail("Your account is waiting for approval.", 403);
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return fail("Choose a PI file to upload.");
  if (!TYPES.includes(file.type)) return fail("Upload a PDF, JPG, PNG or WEBP file.");
  if (file.size > MAX_BYTES) return fail("The file is over 4 MB. Please upload a smaller copy.");

  const d = await db();
  await ensureIndexes(d);

  // Hints for the reader: how earlier PIs named their lines ("the brain" learning from past uploads).
  const hintRows = await d.collection("pi_lines").aggregate([
    { $sort: { createdAt: -1 } }, { $limit: 400 },
    { $group: { _id: { d: { $toLower: "$description" }, c: "$category" } } }, { $limit: 40 },
  ]).toArray();
  const hints = hintRows.map((r) => `"${r._id.d}" → ${r._id.c}`);

  const bytes = new Uint8Array(await file.arrayBuffer());
  const fileHash = createHash("sha256").update(bytes).digest("hex");
  let pi: ExtractedPi;
  const started = Date.now();
  try {
    pi = await readPi({ data: bytes, mediaType: file.type, filename: file.name.slice(0, 100) }, hints);
  } catch (e) {
    console.error("readPi failed", e);
    const msg = e instanceof Error ? e.message : String(e);
    if (/billing|credit card|api key|api_key|free tier|quota|permission|unauthori|forbidden|verification/i.test(msg))
      return fail("The AI that reads PIs isn't connected yet, so this PI can't be read. Try the sample PI in the meantime.", 503);
    return fail("We couldn't read this PI. Try a clearer copy or a PDF.", 422);
  }
  if (!pi.lines?.length) return fail("No priced lines were found in this file.", 422);

  pi.lines.forEach((l) => { l.brand = normaliseBrand(l.brand); });
  // What the credit manager typed wins over what the AI read.
  const kw = num(form!.get("systemKw"));
  const state = typeof form!.get("state") === "string" ? String(form!.get("state")).trim().slice(0, 40) : "";
  const dcr = form!.get("dcr");
  if (kw) pi.header.systemKw = kw;
  if (state) pi.header.state = state;
  if (dcr === "yes" || dcr === "no") pi.lines.forEach((l) => { if (l.category === "panel") l.dcr = dcr === "yes"; });
  const loanAmount = num(form!.get("loanAmount"));
  const subsidy = num(form!.get("subsidy"));

  const library = await loadLibrary(d);
  // What the credit manager typed counts as their answer, ahead of what the AI read.
  const userSpec: Partial<SystemSpec> = {};
  if (kw) userSpec.systemKw = kw;
  if (state) userSpec.state = state;
  if (dcr === "yes" || dcr === "no") userSpec.panelDcr = dcr === "yes";
  const peers = await findPeers(d, deriveSpec(pi, userSpec).spec);
  const verdict = buildVerdict(pi, library, { loanAmount, subsidy, asOf: new Date(), spec: userSpec, peers });

  const now = new Date();
  const checkId = new ObjectId();
  const epcKey = (pi.header.epcGstin || pi.header.epcName || "").toUpperCase().replace(/[^A-Z0-9]/g, "") || null;
  const panelCount = pi.lines.filter((l) => l.category === "panel").reduce((s, l) => s + (l.quantity ?? 0), 0);
  const nearKey = epcKey && pi.header.systemKw ? [epcKey, pi.header.systemKw, panelCount, pi.header.documentDate ?? ""].join("|") : null;

  // Installer history: how this installer's earlier PIs compared with fair prices (all lenders, totals only).
  const past = epcKey ? await d.collection("checks").find({ epcKey }, { projection: { "verdict.differencePct": 1, "verdict.label": 1, createdAt: 1 } }).sort({ createdAt: -1 }).limit(50).toArray() : [];
  const installerHistory = past.length
    ? { checks: past.length, avgDifferencePct: past.reduce((s, c) => s + (c.verdict?.differencePct ?? 0), 0) / past.length, inflated: past.filter((c) => c.verdict?.label === "inflated").length }
    : null;

  // Duplicate alerts: the same file, or the same installer, size, panel count and date, seen before.
  const dupes = await d.collection("checks").find(
    { $or: [{ fileHash }, ...(nearKey ? [{ nearKey }] : [])] },
    { projection: { userId: 1, org: 1, fileHash: 1, createdAt: 1, "verdict.piTotalExGst": 1 } },
  ).limit(10).toArray();
  for (const c of dupes) {
    const same = c.fileHash === fileHash;
    const otherLender = c.org !== user.org;
    const changed = !same && Math.abs((c.verdict?.piTotalExGst ?? 0) - verdict.piTotalExGst) > 1;
    verdict.flags.unshift({
      code: same ? "duplicate_file" : "duplicate_project",
      severity: otherLender || changed ? "high" : "medium",
      message: `${same ? "This exact PI file" : "A PI from the same installer, with the same size, panel count and date,"} was checked on ${new Date(c.createdAt).toLocaleDateString("en-IN")}${otherLender ? " by another lender" : ""}${changed ? `, with a different total (${Math.round(c.verdict.piTotalExGst).toLocaleString("en-IN")} before GST)` : ""}.`,
    });
  }
  const retentionDays = Number(process.env.RETENTION_DAYS) > 0 ? Number(process.env.RETENTION_DAYS) : 730;
  const usedSources = [...new Map(verdict.lines.flatMap((j) => j.band?.sources ?? []).map((s) => [`${s.name}|${s.observedAt}`, s])).values()];
  await d.collection("checks").insertOne({
    _id: checkId, userId: user.id, org: user.org, epcKey, fileHash, nearKey, createdAt: now, fileName: file.name.slice(0, 100),
    installerHistory, header: pi.header, pi, readNotes: pi.readNotes ?? [], verdict, model: pickModel("pi").name,
    audit: { appVersion: APP_VERSION, commit: process.env.VERCEL_GIT_COMMIT_SHA ?? null, model: pickModel("pi").name, libraryPoints: library.length, sourcesUsed: usedSources },
    expiresAt: new Date(now.getTime() + retentionDays * 86400000),
    inputs: { systemKw: kw, state: state || null, dcr: dcr ?? null, loanAmount, subsidy }, ms: Date.now() - started,
    userSpec, split: {}, segment: segmentKey(verdict.spec), systemPerKw: verdict.system?.piPerKw ?? null,
  });
  // The PI price database: line prices by installer and state, with no customer details.
  const rows = verdict.lines.map((j) => ({
    checkId, createdAt: now, epcName: pi.header.epcName ?? null, epcGstin: pi.header.epcGstin ?? null,
    state: pi.header.state ?? null, documentDate: pi.header.documentDate ?? null, systemKw: pi.header.systemKw ?? null,
    category: j.line.category, description: j.line.description, brand: j.line.brand ?? null, model: j.line.model ?? null,
    quantity: j.line.quantity ?? null, amount: j.line.amount, basisQty: j.basisQty, unit: j.band?.unit ?? null,
    unitPrice: j.basisQty ? j.line.amount / j.basisQty : null, status: j.status,
    panelWp: j.line.panelWp ?? null, panelTech: j.line.panelTech ?? null, dcr: j.line.dcr ?? null,
    inverterKw: j.line.inverterKw ?? null, cableSqmm: j.line.cableSqmm ?? null,
  }));
  if (rows.length) await d.collection("pi_lines").insertMany(rows.map((r) => ({ ...r, expiresAt: new Date(now.getTime() + retentionDays * 86400000) })));

  return json({ id: String(checkId), header: pi.header, readNotes: pi.readNotes ?? [], verdict, installerHistory, createdAt: now, audit: { appVersion: APP_VERSION, sourcesUsed: usedSources }, expiresAt: new Date(now.getTime() + retentionDays * 86400000) });
}

export async function GET() {
  const user = await currentUser();
  if (!user) return fail("Please sign in.", 401);
  const rows = await (await db()).collection("checks")
    .find({ userId: user.id }, { projection: { fileName: 1, createdAt: 1, "header.epcName": 1, "header.systemKw": 1, "header.state": 1, "verdict.label": 1, "verdict.headline": 1, "verdict.differencePct": 1 } })
    .sort({ createdAt: -1 }).limit(50).toArray();
  return json({ checks: rows.map((r) => ({ ...r, id: String(r._id), _id: undefined })) });
}
