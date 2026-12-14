import { test } from "node:test";
import assert from "node:assert/strict";
import { htmlToText, implausible, toPricePoint } from "../lib/ingest.ts";
import { evaluate } from "../lib/evaluate.ts";
import { normaliseBrand } from "../lib/parts.ts";
import { SEED_POINTS } from "../lib/seed-data.ts";

const src = { name: "Test shop", url: "https://example.com", kind: "brand" as const, at: "2026-12-14" };
const base = { brand: null, model: null, panelWp: null, panelTech: null, dcr: null, inverterKw: null, inverterPhase: null, cableSqmm: null, cableCores: null, packCount: null, lengthMetres: null, priceIncludesGst: true };

test("a pack of panels becomes a price per Wp before GST", () => {
  const p = toPricePoint({ ...base, category: "panel", panelWp: 550, packCount: 2, price: 20000, priceUnit: "per_item" }, src)!;
  assert.equal(p.unit, "per_wp");
  assert.ok(Math.abs(p.priceExGst - 20000 / 1.05 / 1100) < 1e-9);
});

test("cable drum price becomes a price per metre", () => {
  const p = toPricePoint({ ...base, category: "dc_cable", cableSqmm: 4, lengthMetres: 100, price: 5900, priceUnit: "per_item" }, src)!;
  assert.equal(p.unit, "per_m");
  assert.ok(Math.abs(p.priceExGst - 50) < 0.01);
});

test("implausible prices are caught", () => {
  assert.match(implausible({ category: "panel", priceExGst: 90, unit: "per_wp", sourceName: "x", sourceKind: "brand", observedAt: "2026-12-14" })!, /outside/);
  assert.match(implausible({ category: "inverter", inverterKw: 8, priceExGst: 823000, unit: "per_unit", sourceName: "x", sourceKind: "marketplace", observedAt: "2026-12-14" })!, /outside/);
  assert.equal(implausible({ category: "inverter", inverterKw: 10, priceExGst: 76000, unit: "per_unit", sourceName: "x", sourceKind: "brand", observedAt: "2026-12-14" }), null);
});

test("html is turned into plain text and scripts dropped", () => {
  assert.equal(htmlToText("<p>Price <b>&#8377;100</b></p><script>alert(1)</script>"), "Price ₹100");
});

test("brand names are normalised", () => {
  assert.equal(normaliseBrand("WAAREE ENERGIES LTD"), "Waaree");
  assert.equal(normaliseBrand("Luminous/CAV Solar"), "Luminous");
  assert.equal(normaliseBrand(null), null);
});

test("evaluation reports error against known fair costs", () => {
  const pi = { header: { systemKw: 10 }, lines: [
    { description: "Panels", category: "panel" as const, quantity: 18, panelWp: 550, amount: 160000, panelTech: "topcon" as const, dcr: false },
    { description: "Structure", category: "structure" as const, amount: 30000 },
  ] };
  const r = evaluate([{ pi, fairTotalExGst: 190000, note: "test" }], SEED_POINTS, new Date("2026-12-14"));
  assert.equal(r.cases, 1);
  assert.ok(r.meanAbsErrorPct >= 0);
  assert.equal(typeof r.rows[0].agree, "boolean");
});
