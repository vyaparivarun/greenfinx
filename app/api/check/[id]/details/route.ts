import { ObjectId } from "mongodb";
import { currentUser } from "@/lib/auth.ts";
import { db } from "@/lib/db.ts";
import { fail, json } from "@/lib/http.ts";
import { loadLibrary } from "@/lib/library.ts";
import { buildVerdict } from "@/lib/verdict.ts";
import { cleanSpec, cleanSplit } from "@/lib/spec-input.ts";
import { deriveSpec, segmentKey } from "@/lib/system.ts";
import { findPeers } from "@/lib/peers.ts";
import type { ExtractedPi, Flag } from "@/lib/types.ts";

// The credit manager fills in what the PI left out (size, DCR, structure, a price split),
// and the check is run again on the same PI.
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return fail("Please sign in.", 401);
  const { id } = await ctx.params;
  if (!ObjectId.isValid(id)) return fail("Not found.", 404);
  const body = await req.json().catch(() => null);
  if (!body) return fail("Nothing to save.");
  const d = await db();
  const _id = new ObjectId(id);
  const c = await d.collection("checks").findOne({ _id, userId: user.id });
  if (!c) return fail("Not found.", 404);
  const pi = c.pi as ExtractedPi;
  const userSpec = { ...(c.userSpec ?? {}), ...cleanSpec(body.spec) };
  const split = cleanSplit(body.split);
  const library = await loadLibrary(d);
  const peers = await findPeers(d, deriveSpec(pi, userSpec).spec, _id);
  const verdict = buildVerdict(pi, library, { asOf: new Date(), loanAmount: c.inputs?.loanAmount ?? null, subsidy: c.inputs?.subsidy ?? null, spec: userSpec, split, peers });
  // Keep the duplicate alerts found when the PI was first checked.
  const dupes = ((c.verdict?.flags ?? []) as Flag[]).filter((f) => f.code.startsWith("duplicate_"));
  verdict.flags.unshift(...dupes);
  await d.collection("checks").updateOne({ _id }, { $set: { verdict, userSpec, split, segment: segmentKey(verdict.spec), systemPerKw: verdict.system?.piPerKw ?? null, detailsUpdatedAt: new Date() } });
  return json({ id, header: c.header, readNotes: c.readNotes, verdict, installerHistory: c.installerHistory ?? null, createdAt: c.createdAt, fileName: c.fileName, audit: c.audit ?? null, expiresAt: c.expiresAt ?? null, split });
}
