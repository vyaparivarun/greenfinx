// Prices the whole system per kW. Most real PIs are two-line lump sums ("material" and
// "service"), so this is the main check; line-by-line pricing is used when a PI is itemised.
// Pure functions: same inputs, same answer.

import { sizeBand, type Category } from "./catalog.ts";
import { PER_KW_GUESS, inverterBand, panelBand } from "./pricing.ts";
import type {
  Band, CustomerType, ExtractedPi, InverterType, MissingItem, PartCheck, PiLine, PricePoint,
  SpecKey, SpecSource, Split, SplitPart, StructureType, SystemCheck, SystemSpec,
} from "./types.ts";

type T3 = [number, number, number];
const add = (a: T3, b: T3): T3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: T3, k: number | T3): T3 => (typeof k === "number" ? [a[0] * k, a[1] * k, a[2] * k] : [a[0] * k[0], a[1] * k[1], a[2] * k[2]]);
const STARTING = { name: "Green Fin X starting estimate", url: null, observedAt: "2026-12-14" };

// ── Starting estimates (₹ per kW of system, before GST). Assumptions until real PIs replace them. ──
// Checked against 13 real PIs shared on 14 Dec 2026: factories of 50–200 kW quoted ₹28k–35k/kW,
// housing societies (many with SolarEdge) ₹50k–69k/kW.
const PANEL_FALLBACK: Record<"dcr" | "ndcr", T3> = { ndcr: [14000, 16000, 19000], dcr: [21000, 24500, 28000] };
const INVERTER_PER_KW: Record<Exclude<InverterType, "string">, T3> = {
  optimiser: [9000, 12000, 16000], // SolarEdge-style: inverter plus a power optimiser per panel
  micro: [12000, 16000, 21000],
  hybrid: [7000, 10000, 14000], // battery priced separately
  central: [2000, 3000, 4000],
};
const STRUCTURE_PER_KW: Record<Exclude<StructureType, "standard">, T3> = {
  elevated: [6000, 9000, 13000],
  ground: [3000, 4500, 6500],
  carport: [12000, 16000, 22000],
  metal_shed: [1200, 2000, 3000],
};
const BOS: Category[] = ["dc_cable", "ac_cable", "acdb_dcdb", "earthing", "lightning_arrester", "monitoring"];
const INSTALL: Category[] = ["installation", "liaisoning", "transport"];
// Small, crowded sites (homes, housing societies) cost more to install than open factory roofs.
const SITE_INSTALL: Record<CustomerType, number> = { home: 1.3, housing_society: 1.3, commercial: 1.1, institution: 1.1, industrial: 1.0 };
const BATTERY_PER_KWH: T3 = [18000, 24000, 32000];
// Installer's margin and overheads on top of cost. Factory jobs are bigger and more competitive.
const MARGIN: T3 = [1.1, 1.18, 1.28];
const MARGIN_INDUSTRIAL: T3 = [1.05, 1.12, 1.22];

export const PART_LABEL: Record<SplitPart, string> = {
  panels: "Solar panels",
  inverter: "Inverter",
  structure: "Mounting structure",
  bos: "Cables, boards and earthing",
  installation: "Installation and approvals",
  battery: "Battery",
};

const CATEGORY_PART: Partial<Record<Category, SplitPart>> = {
  panel: "panels", inverter: "inverter", structure: "structure",
  dc_cable: "bos", ac_cable: "bos", acdb_dcdb: "bos", earthing: "bos", lightning_arrester: "bos", monitoring: "bos",
  installation: "installation", civil: "installation", liaisoning: "installation", net_metering: "installation", transport: "installation",
  battery: "battery",
};

const OPTIMISER = /solar\s*edge|tigo|huawei\s*optim/i;
const MICRO = /enphase|hoymiles|apsystems|micro/i;

export const KEY_LABEL: Record<SpecKey, string> = {
  systemKw: "System size", customerType: "Kind of site", state: "State",
  panelMake: "Panel make", panelWp: "Watts per panel", panelCount: "Number of panels", panelDcr: "DCR or non-DCR panels", panelTech: "Panel type",
  inverterMake: "Inverter make", inverterType: "Inverter type", inverterKw: "Inverter size",
  structureType: "Mounting structure", batteryKwh: "Battery",
};

/** True when the PI prices panels and inverter as their own lines. */
export function isItemised(pi: ExtractedPi): boolean {
  const has = (c: Category) => pi.lines.some((l) => l.category === c && l.amount > 0);
  return has("panel") && has("inverter");
}

/** Pieces the system together from the PI, then lets what the user typed win. */
export function deriveSpec(pi: ExtractedPi, user: Partial<SystemSpec> = {}): { spec: SystemSpec; source: Partial<Record<SpecKey, SpecSource>> } {
  const h = pi.header;
  const panel = pi.lines.find((l) => l.category === "panel");
  const invs = pi.lines.filter((l) => l.category === "inverter");
  const battery = pi.lines.find((l) => l.category === "battery");
  const source: Partial<Record<SpecKey, SpecSource>> = {};
  const spec: SystemSpec = {
    systemKw: null, customerType: null, state: null, panelMake: null, panelWp: null, panelCount: null, panelDcr: null, panelTech: null,
    inverterMake: null, inverterType: null, inverterKw: null, structureType: null, batteryKwh: null,
  };
  const set = <K extends SpecKey>(k: K, v: SystemSpec[K] | null | undefined, s: SpecSource) => {
    if (v === null || v === undefined || (typeof v === "string" && !v.trim()) || (typeof v === "number" && !(v >= 0))) return;
    if (spec[k] !== null) return;
    spec[k] = v as SystemSpec[K];
    source[k] = s;
  };
  // What the user typed comes first.
  for (const k of Object.keys(user) as SpecKey[]) set(k, user[k] as never, "user");

  set("customerType", h.customerType, "pi");
  set("state", h.state, "pi");
  set("panelMake", h.panelMake ?? panel?.brand, "pi");
  set("panelWp", h.panelWp ?? panel?.panelWp, "pi");
  set("panelCount", h.panelCount ?? (panel && panel.panelWp && panel.quantity && panel.quantity >= 2 ? panel.quantity : null), "pi");
  set("panelDcr", h.panelDcr ?? panel?.dcr, "pi");
  set("panelTech", panel?.panelTech && panel.panelTech !== "unknown" ? panel.panelTech : null, "pi");
  set("inverterMake", h.inverterMake ?? invs[0]?.brand, "pi");
  set("inverterType", h.inverterType, "pi");
  const invKw = invs.reduce((s, l) => s + (l.inverterKw ?? 0) * (l.quantity && l.quantity < 50 ? l.quantity : 1), 0);
  set("inverterKw", h.inverterKw ?? (invKw || null), "pi");
  set("structureType", h.structureType, "pi");
  set("batteryKwh", h.batteryKwh ?? (battery ? null : null), "pi");

  // System size: the PI's figure, unless it is implausible for the money (one PI wrote "1 KW" per line).
  const total = h.totalBeforeGst ?? pi.lines.reduce((s, l) => s + l.amount, 0);
  const plausible = (kw: number | null | undefined) => !!kw && kw > 0 && total / kw < 250000 && total / kw > 8000;
  if (spec.systemKw === null && plausible(h.systemKw)) { spec.systemKw = h.systemKw as number; source.systemKw = "pi"; }
  if (spec.systemKw === null && spec.panelWp && spec.panelCount && plausible((spec.panelWp * spec.panelCount) / 1000)) {
    spec.systemKw = Math.round(spec.panelWp * spec.panelCount) / 1000; source.systemKw = "derived";
  }
  if (spec.panelCount === null && spec.panelWp && spec.systemKw) { spec.panelCount = Math.round((spec.systemKw * 1000) / spec.panelWp); source.panelCount = "derived"; }

  // Inverter type from the make, when the PI names one that only comes in one kind.
  if (spec.inverterType === null && spec.inverterMake) {
    if (OPTIMISER.test(spec.inverterMake)) { spec.inverterType = "optimiser"; source.inverterType = "derived"; }
    else if (MICRO.test(spec.inverterMake)) { spec.inverterType = "micro"; source.inverterType = "derived"; }
  }
  if (spec.batteryKwh === null && !battery && pi.lines.length && h.batteryKwh == null) {
    // Nothing on the PI mentions a battery: treat as none, but let the user say otherwise.
    spec.batteryKwh = 0; source.batteryKwh = "derived";
  }
  return { spec, source };
}

/** What the check still needs, in the order a credit manager should answer it. */
export function missingInfo(spec: SystemSpec, itemised: boolean, hasSplit: boolean): MissingItem[] {
  const m: MissingItem[] = [];
  if (!spec.systemKw) m.push({ key: "systemKw", label: "System size (kW)", why: "Nothing can be priced per kW without it. Take it from the loan file or the site survey.", required: true });
  if (spec.panelDcr === null) m.push({ key: "panelDcr", label: "DCR or non-DCR panels", why: "DCR panels cost about half as much again, and PM Surya Ghar subsidy needs them.", required: true });
  if (!spec.structureType) m.push({ key: "structureType", label: "Mounting structure", why: "An elevated structure costs three to four times a standard one.", required: true });
  if (!spec.customerType) m.push({ key: "customerType", label: "Kind of site", why: "Homes and housing societies cost more per kW to install than factory roofs.", required: true });
  if (!spec.inverterType) m.push({ key: "inverterType", label: "Inverter type", why: "Optimiser and micro-inverter systems cost two to four times a string inverter.", required: true });
  if (!spec.panelMake) m.push({ key: "panelMake", label: "Panel make", why: "Needed to match the panel price and to check the ALMM list.", required: false });
  if (!spec.panelWp) m.push({ key: "panelWp", label: "Watts per panel", why: "Lets the check confirm the panel count adds up to the system size.", required: false });
  if (!spec.inverterMake) m.push({ key: "inverterMake", label: "Inverter make", why: "Needed to match the inverter price.", required: false });
  if (!itemised && !hasSplit) m.push({ key: "split", label: "Price of each part", why: "The PI gives one amount for all the material. A split shows which part is inflated.", required: false });
  return m;
}

const pick = <K extends string>(rec: Record<K, T3>, k: K | null, fallbackKey: K, allKeys: K[]): { band: T3; assumed: boolean } => {
  if (k) return { band: rec[k], assumed: false };
  // Unknown: the band spans every option, centred on the most common one.
  const lows = allKeys.map((x) => rec[x][0]), highs = allKeys.map((x) => rec[x][2]);
  return { band: [Math.min(...lows), rec[fallbackKey][1], Math.max(...highs)], assumed: true };
};

function sumGuess(cats: Category[], kw: number): T3 {
  const b = sizeBand(kw);
  return cats.reduce<T3>((acc, c) => {
    const g = PER_KW_GUESS[c]?.[b];
    return g ? add(acc, g) : acc;
  }, [0, 0, 0]);
}

function perKwFromBand(b: Band, kw: number): T3 {
  if (b.unit === "per_wp") return [b.low * 1000, b.typical * 1000, b.high * 1000];
  if (b.unit === "per_kw") return [b.low, b.typical, b.high];
  return [b.low / kw, b.typical / kw, b.high / kw]; // a priced unit spread over the system
}

/** The fair cost of this system, part by part, as ₹ per kW before GST. */
export function fairParts(spec: SystemSpec, library: PricePoint[], asOf: Date): { parts: Omit<PartCheck, "fair" | "piAmount" | "status">[]; assumed: string[] } {
  const kw = spec.systemKw as number;
  const assumed: string[] = [];
  const parts: Omit<PartCheck, "fair" | "piAmount" | "status">[] = [];

  // Panels
  {
    const known = spec.panelDcr !== null;
    const line = (dcr: boolean): PiLine => ({ description: "panel", category: "panel", amount: 0, dcr, panelTech: spec.panelTech ?? "topcon" });
    const lib = (dcr: boolean) => panelBand(line(dcr), library, asOf);
    const band = (dcr: boolean): { b: T3; src: PartCheck["sources"]; basis: string } => {
      const lb = lib(dcr);
      if (lb) return { b: perKwFromBand(lb, kw), src: lb.sources, basis: lb.basis };
      return { b: PANEL_FALLBACK[dcr ? "dcr" : "ndcr"], src: [STARTING], basis: `Starting estimate for ${dcr ? "DCR" : "non-DCR"} panels` };
    };
    const nd = band(false), d = band(true);
    const use = known ? (spec.panelDcr ? d : nd) : { b: [nd.b[0], nd.b[1], d.b[2]] as T3, src: [...nd.src, ...d.src], basis: "Spans non-DCR to DCR panel prices, since the PI doesn't say which" };
    const a = known ? [] : ["DCR status"];
    assumed.push(...a);
    parts.push({ part: "panels", label: PART_LABEL.panels, perKw: use.b, basis: use.basis, assumed: a, sources: use.src });
  }
  // Inverter
  {
    let b: T3, basis: string, src: PartCheck["sources"] = [STARTING];
    const a: string[] = [];
    const t = spec.inverterType;
    if (t && t !== "string") {
      b = INVERTER_PER_KW[t];
      basis = `Starting estimate for ${t === "optimiser" ? "an inverter with power optimisers" : t === "micro" ? "micro-inverters" : t === "hybrid" ? "a hybrid inverter" : "a central inverter"}`;
    } else {
      const lb = inverterBand({ description: "inverter", category: "inverter", amount: 0, brand: spec.inverterMake, inverterKw: spec.inverterKw ?? Math.round(kw * 0.9) }, kw, library, asOf);
      const s = lb ? perKwFromBand(lb, kw) : (PER_KW_GUESS.inverter?.[sizeBand(kw)] as T3);
      if (lb && lb.unit !== "per_kw") { basis = lb.basis; src = lb.sources; } else basis = "Starting estimate for a string inverter of this size";
      if (t === "string") b = s;
      else {
        b = [s[0], s[1], INVERTER_PER_KW.micro[2]];
        basis = "Spans a string inverter to optimisers or micro-inverters, since the PI doesn't say which";
        a.push("inverter type");
      }
    }
    assumed.push(...a);
    parts.push({ part: "inverter", label: PART_LABEL.inverter, perKw: b, basis, assumed: a, sources: src });
  }
  // Structure
  {
    const std = PER_KW_GUESS.structure?.[sizeBand(kw)] as T3;
    const rec = { standard: std, ...STRUCTURE_PER_KW } as Record<StructureType, T3>;
    const { band, assumed: a } = pick(rec, spec.structureType, "standard", ["standard", "elevated", "ground", "metal_shed"]);
    if (a) assumed.push("mounting structure");
    parts.push({ part: "structure", label: PART_LABEL.structure, perKw: band, basis: a ? "Spans a metal-shed or standard roof structure to an elevated one, since the PI doesn't say which" : `Starting estimate for a ${spec.structureType?.replace("_", " ")} structure`, assumed: a ? ["mounting structure"] : [], sources: [STARTING] });
  }
  // Cables, boards, earthing
  parts.push({ part: "bos", label: PART_LABEL.bos, perKw: sumGuess(BOS, kw), basis: "Starting estimate for cables, ACDB/DCDB, earthing and lightning arrester", assumed: [], sources: [STARTING] });
  // Installation and approvals
  {
    const base = sumGuess(INSTALL, kw);
    const f = spec.customerType ? SITE_INSTALL[spec.customerType] : null;
    const band: T3 = f ? mul(base, f) : [base[0], base[1], base[2] * 1.3];
    if (!f) assumed.push("kind of site");
    parts.push({ part: "installation", label: PART_LABEL.installation, perKw: band, basis: "Starting estimate for labour, approvals and transport" + (f && f > 1 ? ", higher for a small or crowded site" : ""), assumed: f ? [] : ["kind of site"], sources: [STARTING] });
  }
  // The installer's margin and overheads, spread over the parts, so each part's fair price
  // is what an installer would reasonably charge for it.
  const margin = spec.customerType === "industrial" ? MARGIN_INDUSTRIAL : MARGIN;
  for (const p of parts) p.perKw = mul(p.perKw, margin);
  // Battery, priced per kWh (total, not per kW)
  if (spec.batteryKwh && spec.batteryKwh > 0) {
    parts.push({ part: "battery", label: PART_LABEL.battery, perKw: mul(BATTERY_PER_KWH, (spec.batteryKwh / kw) * MARGIN[1]), basis: `Starting estimate of ₹${BATTERY_PER_KWH[1].toLocaleString("en-IN")}/kWh for ${spec.batteryKwh} kWh of lithium storage`, assumed: [], sources: [STARTING] });
  } else if (spec.batteryKwh === null) assumed.push("battery");
  return { parts, assumed };
}

/** What each part costs in this PI: from itemised lines, or from the user's split. */
export function piPartAmounts(pi: ExtractedPi, split: Split | undefined): Partial<Record<SplitPart, number>> {
  if (split && Object.values(split).some((v) => v && v > 0)) return split;
  if (!isItemised(pi)) return {};
  const out: Partial<Record<SplitPart, number>> = {};
  for (const l of pi.lines) {
    const p = CATEGORY_PART[l.category];
    if (p) out[p] = (out[p] ?? 0) + l.amount;
  }
  return out;
}

export const THRESHOLD_SYSTEM = 0.08;

export function systemCheck(
  pi: ExtractedPi,
  spec: SystemSpec,
  library: PricePoint[],
  asOf: Date,
  split?: Split,
  peers?: SystemCheck["peers"],
): SystemCheck | null {
  const kw = spec.systemKw;
  if (!kw) return null;
  const piTotal = pi.header.totalBeforeGst ?? pi.lines.reduce((s, l) => s + l.amount, 0);
  if (!(piTotal > 0)) return null;
  const { parts: raw, assumed } = fairParts(spec, library, asOf);
  const amounts = piPartAmounts(pi, split);
  const parts: PartCheck[] = raw.map((p) => {
    const fair = mul(p.perKw, kw);
    const amt = amounts[p.part] ?? null;
    let status: PartCheck["status"] = "cant_judge";
    if (amt != null && amt > 0) status = amt > fair[2] * 1.02 ? "high" : amt < fair[0] * 0.85 ? "low" : "fair";
    return { ...p, fair, piAmount: amt, status };
  });
  const fairTotal = parts.reduce<T3>((acc, p) => add(acc, p.fair), [0, 0, 0]);
  const fairPerKw = mul(fairTotal, 1 / kw);
  const piPerKw = piTotal / kw;
  let status: SystemCheck["status"];
  if (assumed.filter((a) => a !== "battery").length) {
    // Key details unknown: only call it when the PI sits outside every plausible setup.
    status = piTotal > fairTotal[2] * 1.02 ? "high" : piTotal < fairTotal[0] * 0.85 ? "low" : "depends";
  } else {
    // Inflated above typical + 8%. "Low" only when it is cheaper than a lean but honest job,
    // which points to a quality or scope question rather than a lending risk.
    const pct = piTotal / fairTotal[1] - 1;
    status = pct > THRESHOLD_SYSTEM ? "high" : piTotal < fairTotal[0] * 0.9 ? "low" : "fair";
  }
  return { kw, piPerKw, fairPerKw, fairTotal, parts, status, assumed, peers: peers ?? null };
}

/** A short key for comparing like with like: kind of site and size band. */
export function segmentKey(spec: SystemSpec): string | null {
  if (!spec.customerType || !spec.systemKw) return null;
  return `${spec.customerType}|${sizeBand(spec.systemKw)}`;
}

export const CUSTOMER_LABEL: Record<CustomerType, string> = {
  home: "Home", housing_society: "Housing society", commercial: "Shop or office", industrial: "Factory", institution: "School, hospital or other institution",
};
