import type { Split, SystemSpec } from "./types.ts";
import { SPLIT_PARTS } from "./types.ts";

// Cleans what the credit manager typed into the details form. Anything unexpected is dropped.
const CUSTOMER = ["home", "housing_society", "commercial", "industrial", "institution"];
const INVERTER = ["string", "optimiser", "micro", "hybrid", "central"];
const STRUCTURE = ["standard", "elevated", "ground", "carport", "metal_shed"];
const posNum = (v: unknown, max: number) => {
  const n = typeof v === "string" ? Number(v.replace(/[,₹\s]/g, "")) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) && n >= 0 && n <= max ? n : undefined;
};
const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().replace(/\s+/g, " ").slice(0, 60) : undefined);
const oneOf = (v: unknown, list: string[]) => (typeof v === "string" && list.includes(v) ? v : undefined);

export function cleanSpec(raw: unknown): Partial<SystemSpec> {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: Partial<SystemSpec> = {};
  const kw = posNum(r.systemKw, 100000); if (kw) out.systemKw = kw;
  const ct = oneOf(r.customerType, CUSTOMER); if (ct) out.customerType = ct as SystemSpec["customerType"];
  const st = text(r.state); if (st) out.state = st;
  const pm = text(r.panelMake); if (pm) out.panelMake = pm;
  const wp = posNum(r.panelWp, 1000); if (wp) out.panelWp = wp;
  const pc = posNum(r.panelCount, 1000000); if (pc) out.panelCount = Math.round(pc);
  if (r.panelDcr === true || r.panelDcr === false) out.panelDcr = r.panelDcr;
  const im = text(r.inverterMake); if (im) out.inverterMake = im;
  const it = oneOf(r.inverterType, INVERTER); if (it) out.inverterType = it as SystemSpec["inverterType"];
  const ik = posNum(r.inverterKw, 100000); if (ik) out.inverterKw = ik;
  const sx = oneOf(r.structureType, STRUCTURE); if (sx) out.structureType = sx as SystemSpec["structureType"];
  const bk = posNum(r.batteryKwh, 100000); if (bk !== undefined) out.batteryKwh = bk;
  return out;
}

export function cleanSplit(raw: unknown): Split {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: Split = {};
  for (const k of SPLIT_PARTS) { const n = posNum(r[k], 1e10); if (n) out[k] = n; }
  return out;
}
