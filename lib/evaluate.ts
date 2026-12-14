import { buildVerdict } from "./verdict.ts";
import type { ExtractedPi, PricePoint } from "./types.ts";

export interface TestCase { pi: ExtractedPi; fairTotalExGst: number; inputs?: { loanAmount?: number | null; subsidy?: number | null }; note?: string }

// Runs the current price check on every test PI and compares its fair cost with the known one.
export function evaluate(cases: TestCase[], library: PricePoint[], asOf = new Date()) {
  const rows = cases.map((t) => {
    const v = buildVerdict(t.pi, library, { asOf, loanAmount: t.inputs?.loanAmount ?? null, subsidy: t.inputs?.subsidy ?? null });
    const err = (v.fairTotalExGst - t.fairTotalExGst) / t.fairTotalExGst;
    const piPct = (v.piTotalExGst - t.fairTotalExGst) / t.fairTotalExGst;
    const truth = piPct > 0.08 ? "inflated" : piPct < -0.08 ? "below_market" : "fair";
    return { note: t.note ?? "", expected: t.fairTotalExGst, ours: v.fairTotalExGst, errorPct: err, truth, label: v.label, agree: truth === v.label };
  });
  const n = rows.length || 1;
  return {
    cases: rows.length,
    meanAbsErrorPct: rows.reduce((s, r) => s + Math.abs(r.errorPct), 0) / n,
    withinTenPct: rows.filter((r) => Math.abs(r.errorPct) <= 0.1).length,
    labelAgreement: rows.filter((r) => r.agree).length,
    rows,
  };
}
