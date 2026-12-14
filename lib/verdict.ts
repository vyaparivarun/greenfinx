// Turns an extracted PI plus the price library into one verdict.
// Pure: same PI and same library always give the same answer.

import { CATEGORY_LABEL, STANDARD_CABLE_SQMM } from "./catalog.ts";
import { bandForLine, systemKw } from "./pricing.ts";
import type { ExtractedPi, Flag, JudgedLine, MarginCheck, PiLine, PricePoint, Verdict, Confidence, SystemSpec, Split, SystemCheck } from "./types.ts";
import { deriveSpec, isItemised, missingInfo, systemCheck } from "./system.ts";

export const THRESHOLD = 0.08; // more than 8% above fair = inflated

const rupees = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");

export function judgeLine(line: PiLine, pi: ExtractedPi, library: PricePoint[], asOf: Date): JudgedLine {
  const { band, qty, note } = bandForLine(line, pi.header, pi.lines, library, asOf);
  if (!band || !qty || qty <= 0) {
    return { line, basisQty: qty, band: null, fairLow: null, fairTypical: null, fairHigh: null, status: "cant_judge", overBy: null, note };
  }
  const fairLow = band.low * qty;
  const fairTypical = band.typical * qty;
  const fairHigh = band.high * qty;
  const amount = line.amount;
  let status: JudgedLine["status"] = "fair";
  const notes = [note].filter(Boolean);
  if (band.ceiling && amount > band.ceiling * qty * 1.02) {
    status = "high";
    notes.push("Priced above the brand's own published price.");
  } else if (amount > fairHigh * 1.02) {
    status = "high";
  } else if (amount < fairLow * 0.85) {
    status = "low";
    notes.push("Unusually cheap. Check the quality, brand and what is included.");
  }
  return {
    line,
    basisQty: qty,
    band,
    fairLow,
    fairTypical,
    fairHigh,
    status,
    overBy: status === "high" ? amount - fairTypical : null,
    note: notes.join(" "),
  };
}

export function findFlags(pi: ExtractedPi): Flag[] {
  const flags: Flag[] = [];
  const { header, lines } = pi;
  const sum = lines.reduce((s, l) => s + (l.amount || 0), 0);

  for (const l of lines) {
    if (l.quantity && l.rate && l.amount) {
      const calc = l.quantity * l.rate;
      if (Math.abs(calc - l.amount) > Math.max(100, l.amount * 0.01)) {
        flags.push({ code: "line_maths", severity: "medium", message: `"${l.description}": quantity × rate is ${rupees(calc)}, but the line says ${rupees(l.amount)}.` });
      }
    }
    if ((l.category === "dc_cable" || l.category === "ac_cable") && l.cableSqmm && !STANDARD_CABLE_SQMM.includes(l.cableSqmm)) {
      flags.push({ code: "cable_size", severity: "medium", message: `"${l.description}": ${l.cableSqmm} sq mm is not a standard cable size.` });
    }
    if (["panel", "inverter", "dc_cable", "ac_cable", "structure"].includes(l.category) && l.gstRate === 0) {
      flags.push({ code: "gst_zero", severity: "medium", message: `"${l.description}" is billed at 0% GST, which is unusual for ${CATEGORY_LABEL[l.category].toLowerCase()}.` });
    }
    if (l.category === "misc_vague" && l.amount > 0) {
      flags.push({ code: "vague_line", severity: "medium", message: `"${l.description}" (${rupees(l.amount)}) doesn't say what it covers. Ask for an itemised list.` });
    }
  }

  if (header.totalBeforeGst && Math.abs(header.totalBeforeGst - sum) > 100) {
    flags.push({ code: "total_maths", severity: "high", message: `The lines add up to ${rupees(sum)}, but the PI's total before GST is ${rupees(header.totalBeforeGst)}.` });
  }
  if (header.grandTotal && header.grandTotal >= 100000 && header.grandTotal % 10000 === 0) {
    flags.push({ code: "round_total", severity: "medium", message: `The grand total is a round ${rupees(header.grandTotal)}. It may have been worked back from a target figure.` });
  }
  const big = [...lines].sort((a, b) => b.amount - a.amount);
  if (lines.length <= 2 || (sum > 0 && big[0].amount / sum > 0.9 && big[0].category !== "panel")) {
    flags.push({ code: "lump_sum", severity: "high", message: "The PI is not itemised. Ask for each part with brand, quantity and rate." });
  }
  const panels = lines.filter((l) => l.category === "panel");
  if (header.netMeteringIncluded && panels.some((l) => l.dcr !== true)) {
    const stated = panels.some((l) => l.dcr === false);
    flags.push({
      code: "dcr_net_metering",
      severity: stated ? "high" : "medium",
      message: stated
        ? "The PI includes net metering but the panels are non-DCR. Under the ALMM List-II rule from 1 June 2026, many net-metered projects need DCR panels. Check whether this project does."
        : "The PI includes net metering but doesn't say whether the panels are DCR. Ask for the DCR certificate.",
    });
  }
  const panelKw = lines.filter((l) => l.category === "panel" && l.panelWp && l.quantity).reduce((s, l) => s + ((l.panelWp as number) * (l.quantity as number)) / 1000, 0);
  if (header.systemKw && panelKw && Math.abs(panelKw - header.systemKw) / header.systemKw > 0.05) {
    flags.push({ code: "system_size", severity: "high", message: `Panels add up to ${panelKw.toFixed(2)} kW, but the PI says ${header.systemKw} kW.` });
  }
  const kw = systemKw(header, lines);
  const invKw = lines.filter((l) => l.category === "inverter").reduce((s, l) => s + (l.inverterKw ?? 0) * (l.quantity ?? 1), 0);
  if (kw && invKw && (invKw < kw * 0.7 || invKw > kw * 1.3)) {
    flags.push({ code: "inverter_ratio", severity: "low", message: `Inverter capacity (${invKw} kW) is far from the panel capacity (${kw.toFixed(1)} kW).` });
  }
  if (!header.epcGstin) {
    flags.push({ code: "no_gstin", severity: "low", message: "No GSTIN found for the EPC. Check it on the GST portal." });
  }
  return flags;
}

const CONF_SCORE: Record<Confidence, number> = { high: 1, medium: 0.6, low: 0.3 };

export function buildVerdict(
  pi: ExtractedPi,
  library: PricePoint[],
  opts: { asOf?: Date; loanAmount?: number | null; subsidy?: number | null; spec?: Partial<SystemSpec>; split?: Split; peers?: SystemCheck["peers"] } = {},
): Verdict {
  const asOf = opts.asOf ?? (pi.header.documentDate ? new Date(pi.header.documentDate) : new Date());
  const lines = pi.lines.map((l) => judgeLine(l, pi, library, asOf));
  const piTotal = pi.header.totalBeforeGst ?? pi.lines.reduce((s, l) => s + l.amount, 0);
  const linesTotal = pi.lines.reduce((s, l) => s + l.amount, 0) || 1;

  let fair = 0, low = 0, high = 0, judgedValue = 0, confWeighted = 0;
  for (const j of lines) {
    if (j.fairTypical != null && j.band) {
      fair += j.fairTypical;
      low += j.fairLow as number;
      high += j.fairHigh as number;
      judgedValue += j.line.amount;
      confWeighted += j.line.amount * CONF_SCORE[j.band.confidence];
    } else {
      // Lines that can't be priced are taken at the PI's own figure.
      fair += j.line.amount;
      low += j.line.amount;
      high += j.line.amount;
    }
  }
  // Keep the PI's own total if it differs from the sum of lines.
  const adjust = piTotal - linesTotal;
  fair += adjust; low += adjust; high += adjust;

  let judgedShare = judgedValue / linesTotal;
  let diff = piTotal - fair;
  let pct = fair > 0 ? diff / fair : 0;
  const confScore = judgedValue > 0 ? (confWeighted / judgedValue) * judgedShare : 0;
  let confidence: Confidence = confScore >= 0.65 ? "high" : confScore >= 0.35 ? "medium" : "low";

  // The whole system, priced per kW. This is the main check when the PI isn't itemised.
  const itemised = isItemised(pi);
  const { spec, source: specSource } = deriveSpec(pi, opts.spec ?? {});
  const hasSplit = !!opts.split && Object.values(opts.split).some((v) => v && v > 0);
  const system = systemCheck(pi, spec, library, asOf, opts.split, opts.peers);
  const missing = missingInfo(spec, itemised, hasSplit);
  const basis: Verdict["basis"] = itemised && judgedShare >= 0.6 ? "lines" : system ? "system" : "lines";

  let label: Verdict["label"];
  let headline: string;
  const perKw = (n: number) => `${rupees(n)}/kW`;
  if (basis === "system" && system) {
    fair = system.fairTotal[1]; low = system.fairTotal[0]; high = system.fairTotal[2];
    diff = piTotal - fair; pct = diff / fair; judgedShare = 1;
    confidence = system.assumed.filter((a) => a !== "battery").length ? "low" : "medium";
    if (system.status === "high") {
      label = "inflated";
      headline = system.assumed.length
        ? `Inflated: ${perKw(system.piPerKw)} is above even the costliest likely setup (${perKw(system.fairPerKw[2])}).`
        : `Inflated by about ${rupees(diff)} (${(pct * 100).toFixed(0)}%) before GST.`;
    } else if (system.status === "low") {
      label = "below_market";
      headline = `Below market by about ${rupees(-diff)} (${(-pct * 100).toFixed(0)}%) before GST.`;
    } else if (system.status === "fair") {
      label = "fair";
      headline = `Fair: ${perKw(system.piPerKw)}, within ${(THRESHOLD * 100).toFixed(0)}% of a fair price (${pct >= 0 ? "+" : ""}${(pct * 100).toFixed(0)}%).`;
    } else {
      label = "cant_tell";
      headline = `Depends on details the PI leaves out: ${perKw(system.piPerKw)} is inside the likely range of ${perKw(system.fairPerKw[0])} to ${perKw(system.fairPerKw[2])}.`;
    }
  } else if (!system && !itemised) {
    label = "cant_tell";
    headline = "Can't tell yet: the PI doesn't give the system size, so it can't be priced per kW.";
  } else if (judgedShare < 0.4) {
    label = "cant_tell";
    headline = `Can't tell: only ${Math.round(judgedShare * 100)}% of the PI's value could be priced.`;
  } else if (pct > THRESHOLD) {
    label = "inflated";
    headline = `Inflated by about ${rupees(diff)} (${(pct * 100).toFixed(0)}%) before GST.`;
  } else if (pct < -THRESHOLD) {
    label = "below_market";
    headline = `Below market by about ${rupees(-diff)} (${(-pct * 100).toFixed(0)}%) before GST.`;
  } else {
    label = "fair";
    headline = `Fair: within ${(THRESHOLD * 100).toFixed(0)}% of the fair price (${pct >= 0 ? "+" : ""}${(pct * 100).toFixed(0)}%).`;
  }

  let marginCheck: MarginCheck | null = null;
  const grand = pi.header.grandTotal ?? (pi.header.totalGst != null ? piTotal + pi.header.totalGst : null);
  if (grand && piTotal > 0 && label !== "cant_tell") {
    const gstFactor = grand / piTotal;
    const loanAssumed = !opts.loanAmount;
    const loan = opts.loanAmount ?? grand * 0.8;
    // What the system really costs the customer: the fair price when the PI is
    // inflated, otherwise what the PI charges (a cheap PI is still what they pay).
    const fairIncl = label === "inflated" ? Math.min(fair * gstFactor, grand) : grand;
    marginCheck = {
      piGrandTotal: grand,
      loanAmount: loan,
      loanAssumed,
      fairCostInclGst: fairIncl,
      bankShareOfRealCost: loan / fairIncl,
      customerStakeClaimed: grand - loan,
      customerStakeReal: fairIncl - loan,
      subsidy: opts.subsidy ?? null,
    };
  }

  return {
    label,
    headline,
    piTotalExGst: piTotal,
    fairTotalExGst: fair,
    fairRangeExGst: [low, high],
    differenceExGst: diff,
    differencePct: pct,
    confidence,
    judgedShare,
    marginCheck,
    lines,
    basis,
    itemised,
    spec,
    specSource,
    missing,
    system,
    flags: [
      ...findFlags(pi),
      ...(!spec.systemKw ? [{ code: "size_missing", severity: "high" as const, message: pi.header.systemKw ? `The PI's system size (${pi.header.systemKw} kW) doesn't fit its price, so it can't be relied on. Ask for the actual size.` : "The PI doesn't state the system size. Ask the installer for it." }] : []),
      ...(opts.subsidy && pi.lines.some((l) => l.category === "panel" && l.dcr !== true)
        ? [{ code: "subsidy_dcr", severity: "high" as const, message: "A subsidy is expected, but the panels aren't shown as DCR. Subsidy under PM Surya Ghar needs DCR panels." }]
        : []),
    ],
  };
}
