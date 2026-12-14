// Builds a fair price band for one PI line from the price library.
// Pure functions: no database, no network, so they can be tested and re-run.

import { sizeBand, type Category, type SizeBand } from "./catalog.ts";
import type { Band, Confidence, PiHeader, PiLine, PricePoint } from "./types.ts";

type Triple = [number, number, number];

// Starting guesses, rupees per kW of system, before GST: [low, typical, high].
// These are placeholders until real PIs and collected prices replace them.
// Checked against the CAV Solar 50 kW quote (Nov 2026): its structure and installation
// fall inside, and its ACDB/DCDB line falls above, as the manual review found.
export const PER_KW_GUESS: Partial<Record<Category, Record<SizeBand, Triple>>> = {
  structure: { small: [2500, 3500, 5000], medium: [2000, 3000, 4500], large: [1800, 2700, 4000] },
  installation: { small: [2000, 3000, 4500], medium: [1500, 2500, 3500], large: [1200, 2000, 3000] },
  acdb_dcdb: { small: [1000, 1800, 3000], medium: [600, 1000, 1500], large: [400, 700, 1100] },
  earthing: { small: [400, 800, 1500], medium: [250, 500, 900], large: [150, 350, 700] },
  lightning_arrester: { small: [200, 500, 1000], medium: [100, 250, 500], large: [50, 150, 350] },
  civil: { small: [0, 500, 1500], medium: [0, 500, 1500], large: [0, 500, 1500] },
  monitoring: { small: [0, 300, 800], medium: [0, 300, 800], large: [0, 200, 600] },
  transport: { small: [200, 500, 1000], medium: [200, 500, 1000], large: [150, 400, 800] },
  liaisoning: { small: [500, 1200, 2500], medium: [300, 800, 1500], large: [150, 500, 1000] },
  dc_cable: { small: [1200, 2000, 3000], medium: [800, 1300, 2000], large: [600, 1000, 1600] },
  ac_cable: { small: [500, 1000, 2000], medium: [400, 800, 1500], large: [300, 700, 1300] },
  inverter: { small: [5000, 7000, 10000], medium: [3000, 4500, 6500], large: [2500, 3500, 5000] },
};

// Mark-ups from an ex-works panel price to what an installer fairly pays.
// Assumption until distributor price lists arrive.
const PANEL_MARKUP: Triple = [1.0, 1.1, 1.25];
// Installers buy below a brand's own online (retail) price. Assumption.
const RETAIL_TO_TRADE: Triple = [0.7, 0.85, 1.0];
// Cable price as a multiple of the copper inside it. Assumption.
const CABLE_OVER_COPPER: Triple = [1.25, 1.5, 1.9];
const COPPER_KG_PER_M_PER_SQMM = 0.00896;

const DAY = 24 * 3600 * 1000;

export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function ageDays(observedAt: string, asOf: Date): number {
  return Math.abs(asOf.getTime() - new Date(observedAt).getTime()) / DAY;
}

function freshnessConfidence(days: number, best: Confidence): Confidence {
  const order: Confidence[] = ["low", "medium", "high"];
  const cap: Confidence = days <= 120 ? "high" : days <= 365 ? "medium" : "low";
  return order[Math.min(order.indexOf(best), order.indexOf(cap))];
}

function srcList(points: PricePoint[]) {
  const seen = new Set<string>();
  const out: Band["sources"] = [];
  for (const p of points) {
    const key = `${p.sourceName}|${p.sourceUrl ?? ""}|${p.observedAt.slice(0, 10)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ name: p.sourceName, url: p.sourceUrl ?? null, observedAt: p.observedAt.slice(0, 10) });
    if (out.length >= 5) break;
  }
  return out;
}

function nearest(points: PricePoint[], asOf: Date, maxDays = 400): PricePoint[] {
  return points
    .filter((p) => !p.rejected && ageDays(p.observedAt, asOf) <= maxDays)
    .sort((a, b) => ageDays(a.observedAt, asOf) - ageDays(b.observedAt, asOf));
}

export function systemKw(header: PiHeader, lines: PiLine[]): number | null {
  if (header.systemKw && header.systemKw > 0) return header.systemKw;
  const wp = lines
    .filter((l) => l.category === "panel" && l.panelWp && l.quantity)
    .reduce((s, l) => s + (l.panelWp as number) * (l.quantity as number), 0);
  return wp > 0 ? wp / 1000 : null;
}

// Wp covered by a panel line: quantity is a panel count, or already in watts.
export function panelWatts(line: PiLine): number | null {
  const q = line.quantity ?? null;
  const unit = (line.unit ?? "").toLowerCase();
  if (q && /\b(w|wp|watt|watts|kw|kwp)\b/.test(unit)) return /kw/.test(unit) ? q * 1000 : q;
  if (q && line.panelWp) return q * line.panelWp;
  return null;
}

function perKwGuess(category: Category, kw: number): Band | null {
  const g = PER_KW_GUESS[category];
  if (!g) return null;
  const [low, typical, high] = g[sizeBand(kw)];
  return {
    low,
    typical,
    high,
    unit: "per_kw",
    basis: "Starting estimate per kW for this system size, to be replaced by real PI data",
    confidence: "low",
    sources: [{ name: "Green Fin X starting estimate", url: null, observedAt: "2026-12-14" }],
  };
}

export function panelBand(line: PiLine, library: PricePoint[], asOf: Date): Band | null {
  const dcr = line.dcr === true;
  const tech = line.panelTech && line.panelTech !== "unknown" ? line.panelTech : "topcon";
  const match = (p: PricePoint) =>
    p.category === "panel" && p.unit === "per_wp" && Boolean(p.dcr) === dcr && (p.panelTech ?? "topcon") === tech;
  let pts = nearest(library.filter(match), asOf);
  if (!pts.length && tech !== "topcon") pts = nearest(library.filter((p) => p.category === "panel" && p.unit === "per_wp" && Boolean(p.dcr) === dcr), asOf);
  if (!pts.length) return null;

  const reports = pts.filter((p) => p.sourceKind === "report");
  const retail = pts.filter((p) => p.sourceKind === "brand" || p.sourceKind === "retailer");
  const ceiling = retail.length ? Math.min(...retail.map((p) => p.priceExGst)) : null;

  if (reports.length) {
    const base = median(reports.slice(0, 5).map((p) => p.priceExGst));
    const conf = freshnessConfidence(ageDays(reports[0].observedAt, asOf), "high");
    return {
      low: base * PANEL_MARKUP[0],
      typical: base * PANEL_MARKUP[1],
      high: base * PANEL_MARKUP[2],
      unit: "per_wp",
      basis: `Market report price for ${dcr ? "DCR" : "non-DCR"} ${tech.toUpperCase()} panels (₹${base.toFixed(1)}/Wp ex-works) plus 0–25% for distribution`,
      confidence: conf,
      sources: srcList([...reports, ...retail]),
      ceiling,
    };
  }
  const base = median(pts.slice(0, 7).map((p) => p.priceExGst));
  return {
    low: base * RETAIL_TO_TRADE[0],
    typical: base * RETAIL_TO_TRADE[1],
    high: base * RETAIL_TO_TRADE[2],
    unit: "per_wp",
    basis: "Online listings, less a trade discount (no market report for this panel type yet)",
    confidence: "low",
    sources: srcList(pts),
    ceiling,
  };
}

export function inverterBand(line: PiLine, kw: number | null, library: PricePoint[], asOf: Date): Band | null {
  const target = line.inverterKw ?? null;
  if (!target) return kw ? perKwGuess("inverter", kw) : null;
  const pts = nearest(
    library.filter(
      (p) =>
        p.category === "inverter" &&
        p.unit === "per_unit" &&
        p.inverterKw &&
        p.inverterKw >= target * 0.5 &&
        p.inverterKw <= target * 2 &&
        (!line.inverterPhase || !p.inverterPhase || p.inverterPhase === line.inverterPhase),
    ),
    asOf,
  );
  if (!pts.length) {
    const g = kw ? perKwGuess("inverter", kw) : null;
    return g;
  }
  const brand = (line.brand ?? "").toLowerCase();
  const sameBrand = brand ? pts.filter((p) => (p.brand ?? "").toLowerCase().includes(brand) || brand.includes((p.brand ?? "~").toLowerCase())) : [];
  const use = sameBrand.length ? sameBrand : pts;
  // Scale each listing to the target size by its price per kW.
  const scaled = use.slice(0, 7).map((p) => (p.priceExGst / (p.inverterKw as number)) * target);
  const base = median(scaled);
  const close = use.some((p) => Math.abs((p.inverterKw as number) - target) / target <= 0.2);
  const conf: Confidence = sameBrand.length && close ? freshnessConfidence(ageDays(use[0].observedAt, asOf), "medium") : "low";
  const ceiling = sameBrand.length && close ? base : null;
  return {
    low: base * RETAIL_TO_TRADE[0],
    typical: base * RETAIL_TO_TRADE[1],
    high: base * RETAIL_TO_TRADE[2],
    unit: "per_unit",
    basis: sameBrand.length
      ? `${use[0].brand} online price for a similar size, scaled to ${target} kW, less a trade discount`
      : `Online prices of other brands near ${target} kW, scaled, less a trade discount`,
    confidence: conf,
    sources: srcList(use),
    ceiling,
  };
}

export function cableBand(line: PiLine, kw: number | null, library: PricePoint[], asOf: Date): Band | null {
  const cat = line.category as Category;
  const sqmm = line.cableSqmm ?? null;
  const metres = line.cableMetres ?? null;
  const copper = line.cableMaterial !== "aluminium";
  if (sqmm && metres && copper) {
    const idx = nearest(library.filter((p) => p.category === "copper_index" && p.unit === "per_kg"), asOf, 60);
    if (idx.length) {
      const cores = line.cableCores && line.cableCores > 0 ? line.cableCores : 1;
      const cu = sqmm * cores * COPPER_KG_PER_M_PER_SQMM * idx[0].priceExGst;
      const listings = nearest(
        library.filter((p) => p.category === cat && p.unit === "per_m" && p.cableSqmm === sqmm && (p.cableCores ?? 1) === cores),
        asOf,
      );
      return {
        low: cu * CABLE_OVER_COPPER[0],
        typical: cu * CABLE_OVER_COPPER[1],
        high: cu * CABLE_OVER_COPPER[2],
        unit: "per_m",
        basis: `Copper in ${cores} × ${sqmm} sq mm (₹${cu.toFixed(1)}/m at ₹${idx[0].priceExGst.toFixed(0)}/kg) plus making and insulation`,
        confidence: "medium",
        sources: srcList([idx[0], ...listings]),
        ceiling: listings.length ? Math.min(...listings.map((p) => p.priceExGst)) : null,
      };
    }
  }
  return kw ? perKwGuess(cat, kw) : null;
}

// The fair band for a line, plus how many band-units the line covers.
export function bandForLine(
  line: PiLine,
  header: PiHeader,
  allLines: PiLine[],
  library: PricePoint[],
  asOf: Date,
): { band: Band | null; qty: number | null; note: string } {
  const kw = systemKw(header, allLines);
  switch (line.category) {
    case "panel": {
      const watts = panelWatts(line);
      const band = panelBand(line, library, asOf);
      let note = "";
      if (line.dcr == null) note = "DCR status not stated, so it is priced as non-DCR. If the panels are DCR, ask for the DCR certificate.";
      return { band: watts ? band : null, qty: watts, note: watts ? note : "Panel wattage or count missing, so the price per watt can't be worked out." };
    }
    case "inverter": {
      const band = inverterBand(line, kw, library, asOf);
      if (!band) return { band: null, qty: null, note: "Inverter size missing." };
      if (band.unit === "per_kw") return { band, qty: kw, note: line.inverterKw ? "No online price near this inverter size yet, so it is compared per kW of the system." : "Inverter size not stated, so it is compared per kW of the system." };
      return { band, qty: line.quantity && line.quantity > 0 ? line.quantity : 1, note: "" };
    }
    case "dc_cable":
    case "ac_cable": {
      const band = cableBand(line, kw, library, asOf);
      if (!band) return { band: null, qty: null, note: "Cable size, length or system size missing." };
      if (band.unit === "per_m") return { band, qty: line.cableMetres ?? null, note: "" };
      return { band, qty: kw, note: line.cableMaterial === "aluminium" ? "No aluminium price in the library yet, so it is compared per kW of the system." : "Cable size or length missing, so it is compared per kW of the system." };
    }
    case "net_metering":
      return { band: null, qty: null, note: "Net metering fees are set by the DISCOM. Check against the DISCOM's fee schedule." };
    case "misc_vague":
      return { band: null, qty: null, note: "This line doesn't say what it covers. Ask the EPC for an itemised list." };
    case "battery":
      return { band: null, qty: null, note: "The battery is priced with the whole system, per kWh." };
    case "system_supply":
    case "system_service":
      return { band: null, qty: null, note: "One amount for the whole system, so it is judged on price per kW." };
    case "other":
      return { band: null, qty: null, note: "Not a standard solar part, so it isn't priced." };
    default: {
      if (!kw) return { band: null, qty: null, note: "System size missing." };
      return { band: perKwGuess(line.category, kw), qty: kw, note: "" };
    }
  }
}
