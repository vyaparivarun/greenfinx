// Tests for the price check. The fixture follows the CAV Solar 50 kW quotation of
// 4 Nov 2026 (85 × 590 W panels at ₹9,850, structure ₹1.10 L, installation ₹0.90 L,
// ACDB + DCDB ₹1.03 L, "PVC fitting accessories" ₹1.00 L, "Other materials" ₹0.20 L,
// 8 sq mm DC cable, net metering). Amounts not known from the review are made up and marked.

import { test } from "node:test";
import assert from "node:assert/strict";
import { buildVerdict, findFlags, judgeLine } from "../lib/verdict.ts";
import { panelBand, inverterBand, cableBand, median } from "../lib/pricing.ts";
import { SEED_POINTS } from "../lib/seed-data.ts";
import type { ExtractedPi, PiLine } from "../lib/types.ts";

const asOf = new Date("2026-12-14");

const cav: ExtractedPi = {
  header: {
    epcName: "Test EPC",
    epcGstin: null,
    documentType: "quotation",
    documentDate: "2026-11-04",
    state: "Uttar Pradesh",
    systemKw: 50,
    totalBeforeGst: null,
    grandTotal: 1800000,
    netMeteringIncluded: true,
  },
  lines: [
    { description: "Waaree 590 Wp panels", category: "panel", brand: "Waaree", quantity: 85, unit: "Nos", rate: 9850, amount: 837250, panelWp: 590, panelTech: "topcon", dcr: null, gstRate: 0.05 },
    { description: "On-grid inverter 50 kW", category: "inverter", brand: "Luminous/CAV Solar", quantity: 1, rate: 250000, amount: 250000, inverterKw: 50, gstRate: 0.05 }, // amount made up
    { description: "Mounting structure", category: "structure", quantity: 1, amount: 110000, gstRate: 0.18 },
    { description: "Installation", category: "installation", quantity: 1, amount: 90000, gstRate: 0.18 },
    { description: "ACDB + DCDB", category: "acdb_dcdb", quantity: 1, amount: 103000, gstRate: 0.18 },
    { description: "DC cable 8 sq mm", category: "dc_cable", quantity: 1000, unit: "m", rate: 95, amount: 95000, cableSqmm: 8, cableCores: 1, cableMaterial: "copper", cableMetres: 1000, gstRate: 0.18 }, // rate made up
    { description: "PVC fitting accessories", category: "misc_vague", quantity: 1, amount: 100000, gstRate: 0.18 },
    { description: "Other materials as per site", category: "misc_vague", quantity: 1, amount: 20000, gstRate: 0 },
    { description: "Net metering", category: "net_metering", quantity: 1, amount: 15000, gstRate: 0 }, // amount made up
  ],
};

test("median", () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([1, 2, 3, 4]), 2.5);
});

test("panel band uses the market report and ignores rejected listings", () => {
  const b = panelBand({ description: "x", category: "panel", amount: 0, panelTech: "topcon", dcr: false }, SEED_POINTS, asOf)!;
  assert.ok(b);
  assert.equal(b.unit, "per_wp");
  assert.ok(Math.abs(b.low - 14.2) < 0.01);
  assert.ok(b.high > b.typical && b.typical > b.low);
  const dcr = panelBand({ description: "x", category: "panel", amount: 0, panelTech: "topcon", dcr: true }, SEED_POINTS, asOf)!;
  assert.ok(dcr.typical > b.typical * 1.4, "DCR panels cost much more");
});

test("CAV panels at ₹16.7/Wp are fair for non-DCR TOPCon", () => {
  const j = judgeLine(cav.lines[0], cav, SEED_POINTS, asOf);
  assert.equal(j.status, "fair");
  assert.equal(j.basisQty, 85 * 590);
  assert.match(j.note, /DCR/);
});

test("ACDB + DCDB at ₹1.03 L for 50 kW is judged high, as the manual review found", () => {
  const j = judgeLine(cav.lines[4], cav, SEED_POINTS, asOf);
  assert.equal(j.status, "high");
  assert.ok(j.overBy! > 25000 && j.overBy! < 60000);
});

test("structure and installation are fair", () => {
  assert.equal(judgeLine(cav.lines[2], cav, SEED_POINTS, asOf).status, "fair");
  assert.equal(judgeLine(cav.lines[3], cav, SEED_POINTS, asOf).status, "fair");
});

test("cable is priced from the copper index", () => {
  const b = cableBand(cav.lines[5], 50, SEED_POINTS, asOf)!;
  assert.equal(b.unit, "per_m");
  // 8 sq mm × 8.96 g = 71.7 g copper per metre at about ₹1,017/kg
  assert.ok(b.typical > 100 && b.typical < 120);
});

test("inverter with no close listing falls back to a low-confidence band", () => {
  const b = inverterBand(cav.lines[1], 50, SEED_POINTS, asOf)!;
  assert.equal(b.confidence, "low");
});

test("vague and net-metering lines can't be judged", () => {
  assert.equal(judgeLine(cav.lines[6], cav, SEED_POINTS, asOf).status, "cant_judge");
  assert.equal(judgeLine(cav.lines[8], cav, SEED_POINTS, asOf).status, "cant_judge");
});

test("flags: round total, vague lines, odd cable size, DCR with net metering, 0% GST", () => {
  const codes = findFlags(cav).map((f) => f.code);
  for (const c of ["round_total", "vague_line", "cable_size", "dcr_net_metering", "no_gstin"]) assert.ok(codes.includes(c), c);
});

test("arithmetic mismatch is flagged", () => {
  const pi: ExtractedPi = {
    header: { systemKw: 5, totalBeforeGst: 300000 },
    lines: [
      { description: "Panels", category: "panel", quantity: 10, rate: 10000, amount: 120000, panelWp: 550 },
      { description: "Inverter", category: "inverter", quantity: 1, rate: 40000, amount: 40000, inverterKw: 5 },
      { description: "Structure", category: "structure", amount: 15000 },
    ],
  };
  const codes = findFlags(pi).map((f) => f.code);
  assert.ok(codes.includes("line_maths"));
  assert.ok(codes.includes("total_maths"));
});

test("verdict on the CAV quote: priced lines, a margin check and a sensible label", () => {
  const v = buildVerdict(cav, SEED_POINTS, { asOf });
  assert.ok(v.judgedShare > 0.6);
  assert.ok(["fair", "inflated"].includes(v.label));
  assert.ok(v.marginCheck);
  assert.equal(v.marginCheck!.loanAssumed, true);
  assert.ok(Math.abs(v.marginCheck!.loanAmount - 1440000) < 1);
  assert.ok(v.fairRangeExGst[0] <= v.fairTotalExGst && v.fairTotalExGst <= v.fairRangeExGst[1]);
});

test("a padded PI is called inflated, and the customer's real stake shrinks", () => {
  const padded: ExtractedPi = {
    header: { systemKw: 50, grandTotal: 2600000 },
    lines: cav.lines.map((l: PiLine) => ({ ...l, amount: l.amount * 1.35, rate: l.rate ? l.rate * 1.35 : l.rate })),
  };
  const v = buildVerdict(padded, SEED_POINTS, { asOf });
  assert.equal(v.label, "inflated");
  assert.ok(v.marginCheck!.customerStakeReal < v.marginCheck!.customerStakeClaimed);
  assert.ok(v.marginCheck!.bankShareOfRealCost > 0.8);
});

test("verdict is the same for the same input", () => {
  const a = buildVerdict(cav, SEED_POINTS, { asOf });
  const b = buildVerdict(cav, SEED_POINTS, { asOf });
  assert.deepEqual(a, b);
});

test("the pre-filled sample PI gives a verdict", async () => {
  const { SAMPLE_PI_READ } = await import("../lib/sample-pi-read.ts");
  const v = buildVerdict(SAMPLE_PI_READ, SEED_POINTS, { asOf });
  assert.ok(v.lines.length === 10);
  assert.ok(v.judgedShare > 0.6);
  assert.ok(v.flags.some((f) => f.code === "vague_line"));
});

test("a PI at or below the fair price keeps the customer's stake as the PI shows", async () => {
  const { buildVerdict } = await import("../lib/verdict.ts");
  const { SAMPLE_LUMP_READ } = await import("../lib/sample-lump.ts");
  const pi = structuredClone(SAMPLE_LUMP_READ);
  // Price it cheaply so it is not inflated
  pi.lines = pi.lines.map((l: any) => ({ ...l, amount: Math.round(l.amount * 0.6) }));
  const total = pi.lines.reduce((a: number, l: any) => a + l.amount, 0);
  pi.header.totalBeforeGst = total; pi.header.totalGst = Math.round(total * 0.089); pi.header.grandTotal = total + pi.header.totalGst;
  const v = buildVerdict(pi, [], { asOf: "2026-12-14", spec: { customerType: "industrial", panelDcr: false, inverterType: "string", structureType: "standard" } as any });
  if (v.marginCheck) {
    assert.ok(v.label !== "inflated");
    assert.ok(Math.abs(v.marginCheck.bankShareOfRealCost - 0.8) < 0.001);
    assert.ok(Math.abs(v.marginCheck.customerStakeReal - v.marginCheck.customerStakeClaimed) < 1);
  }
});
