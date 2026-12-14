import { test } from "node:test";
import assert from "node:assert/strict";
import { buildVerdict } from "../lib/verdict.ts";
import { deriveSpec, systemCheck } from "../lib/system.ts";
import { SEED_POINTS } from "../lib/seed-data.ts";
import type { ExtractedPi } from "../lib/types.ts";

const asOf = new Date("2026-12-14");

// Shaped like most real PIs: two lump-sum lines, makes only in a note.
const lump = (kw: number | null, material: number, service: number, h: Partial<ExtractedPi["header"]> = {}): ExtractedPi => ({
  header: { epcName: "Test EPC", state: "Maharashtra", systemKw: kw, totalBeforeGst: material + service, ...h },
  lines: [
    { description: "Material for solar power generation system", category: "system_supply", quantity: kw, unit: "kWp", amount: material, gstRate: 0.05 },
    { description: "Service incl. design, erection and commissioning", category: "system_service", quantity: kw, unit: "kWp", amount: service, gstRate: 0.18 },
  ],
});

test("a factory lump sum at about ₹31k/kW is fair once the details are known", () => {
  const pi = lump(200, 4340000, 1860000, { panelMake: "Premier", inverterMake: "Solis" });
  const v = buildVerdict(pi, SEED_POINTS, { asOf, spec: { customerType: "industrial", panelDcr: false, structureType: "standard", inverterType: "string" } });
  assert.equal(v.basis, "system");
  assert.equal(v.label, "fair", v.headline);
});

test("a lump sum with key details missing says it depends and asks for them", () => {
  const v = buildVerdict(lump(92, 3641000, 1556800, { panelMake: "Waaree", panelWp: 600, inverterMake: "GoodWe" }), SEED_POINTS, { asOf });
  assert.equal(v.label, "cant_tell");
  assert.match(v.headline, /Depends/);
  const keys = v.missing.map((m) => m.key);
  for (const k of ["panelDcr", "structureType", "customerType", "inverterType", "split"]) assert.ok(keys.includes(k as never), k);
  assert.equal(v.marginCheck, null);
});

test("the same housing society PI is inflated with non-DCR panels on a standard roof", () => {
  const pi = lump(92, 3641000, 1556800, { panelMake: "Waaree", panelWp: 600, inverterMake: "GoodWe" });
  const v = buildVerdict(pi, SEED_POINTS, { asOf, spec: { customerType: "housing_society", panelDcr: false, structureType: "standard", inverterType: "string" } });
  assert.equal(v.label, "inflated", v.headline);
});

test("SolarEdge is read as optimisers, so a housing society at ₹65k/kW with DCR panels on an elevated structure is fair", () => {
  const pi = lump(115, 5239500, 2245500, { panelMake: "Premier Energy", inverterMake: "Solar Edge" });
  const { spec } = deriveSpec(pi);
  assert.equal(spec.inverterType, "optimiser");
  const v = buildVerdict(pi, SEED_POINTS, { asOf, spec: { customerType: "housing_society", panelDcr: true, structureType: "elevated" } });
  assert.equal(v.label, "fair", v.headline);
});

test("a PI that says '1 KW' on each line has no usable size, and asks for it", () => {
  const pi = lump(2, 2288210, 980661);
  const v = buildVerdict(pi, SEED_POINTS, { asOf });
  assert.equal(v.spec.systemKw, null);
  assert.equal(v.label, "cant_tell");
  assert.equal(v.missing[0].key, "systemKw");
  assert.ok(v.flags.some((f) => f.code === "size_missing"));
  const fixed = buildVerdict(pi, SEED_POINTS, { asOf, spec: { systemKw: 100 } });
  assert.equal(fixed.spec.systemKw, 100);
  assert.equal(fixed.specSource.systemKw, "user");
});

test("a user's price split is judged part by part", () => {
  const pi = lump(50, 1000000, 427000);
  const { spec } = deriveSpec(pi, { customerType: "industrial", panelDcr: false, structureType: "standard", inverterType: "string" });
  const sc = systemCheck(pi, spec, SEED_POINTS, asOf, { panels: 1300000, inverter: 150000, structure: 100000, bos: 40000, installation: 37000 });
  assert.ok(sc);
  const panels = sc.parts.find((p) => p.part === "panels")!;
  assert.equal(panels.status, "high");
  assert.equal(sc.parts.find((p) => p.part === "inverter")!.status, "fair");
});

test("a battery is priced per kWh and added to the fair total", () => {
  const pi = lump(150, 15000000, 3000000, { batteryKwh: 261 });
  const { spec } = deriveSpec(pi, { customerType: "industrial", panelDcr: false, structureType: "standard", inverterType: "hybrid" });
  const sc = systemCheck(pi, spec, SEED_POINTS, asOf)!;
  const bat = sc.parts.find((p) => p.part === "battery")!;
  assert.ok(bat.fair[1] > 261 * 20000 && bat.fair[1] < 261 * 35000);
});
