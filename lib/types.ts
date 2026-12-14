import type { Category } from "./catalog.ts";

// One line of a PI, as the AI reads it. Money is in rupees.
export interface PiLine {
  description: string;
  category: Category;
  brand?: string | null;
  model?: string | null;
  quantity?: number | null;
  unit?: string | null;
  rate?: number | null;
  amount: number; // line amount before GST
  gstRate?: number | null; // 0.05 for 5%
  panelWp?: number | null;
  panelTech?: "topcon" | "perc" | "hjt" | "poly" | "unknown" | null;
  dcr?: boolean | null;
  inverterKw?: number | null;
  inverterPhase?: 1 | 3 | null;
  cableSqmm?: number | null;
  cableCores?: number | null;
  cableMaterial?: "copper" | "aluminium" | null;
  cableMetres?: number | null;
  structureKg?: number | null;
}

export interface PiHeader {
  epcName?: string | null;
  epcGstin?: string | null;
  documentType?: "quotation" | "proforma" | "invoice" | "other" | null;
  documentDate?: string | null; // YYYY-MM-DD
  state?: string | null;
  systemKw?: number | null;
  totalBeforeGst?: number | null;
  totalGst?: number | null;
  grandTotal?: number | null;
  netMeteringIncluded?: boolean | null;
  // System details that lump-sum PIs often give only as a note ("Panel make - X").
  customerType?: CustomerType | null;
  panelMake?: string | null;
  panelWp?: number | null;
  panelCount?: number | null;
  panelDcr?: boolean | null;
  inverterMake?: string | null;
  inverterType?: InverterType | null;
  inverterKw?: number | null;
  structureType?: StructureType | null;
  batteryKwh?: number | null;
}

export type CustomerType = "home" | "housing_society" | "commercial" | "industrial" | "institution";
export type InverterType = "string" | "optimiser" | "micro" | "hybrid" | "central";
export type StructureType = "standard" | "elevated" | "ground" | "carport" | "metal_shed";

// What the system is, pieced together from the PI and from what the credit manager filled in.
export interface SystemSpec {
  systemKw: number | null;
  customerType: CustomerType | null;
  state: string | null;
  panelMake: string | null;
  panelWp: number | null;
  panelCount: number | null;
  panelDcr: boolean | null;
  panelTech: "topcon" | "perc" | "hjt" | "poly" | "unknown" | null;
  inverterMake: string | null;
  inverterType: InverterType | null;
  inverterKw: number | null;
  structureType: StructureType | null;
  batteryKwh: number | null; // 0 = no battery
}
export type SpecKey = keyof SystemSpec;
export type SpecSource = "pi" | "user" | "derived";

// Amounts before GST that the credit manager split out of a lump sum.
export const SPLIT_PARTS = ["panels", "inverter", "structure", "bos", "installation", "battery"] as const;
export type SplitPart = (typeof SPLIT_PARTS)[number];
export type Split = Partial<Record<SplitPart, number>>;

export interface MissingItem {
  key: SpecKey | "split";
  label: string;
  why: string;
  required: boolean;
}

export interface PartCheck {
  part: SplitPart;
  label: string;
  perKw: [number, number, number]; // low, typical, high, rupees per kW of system (battery: total rupees)
  fair: [number, number, number]; // rupees for this system
  piAmount: number | null; // from itemised lines or the split
  status: "fair" | "high" | "low" | "cant_judge";
  basis: string;
  assumed: string[]; // details that were assumed because they aren't known
  sources: { name: string; url?: string | null; observedAt: string }[];
}

export interface SystemCheck {
  kw: number;
  piPerKw: number; // PI total before GST per kW, battery included
  fairPerKw: [number, number, number];
  fairTotal: [number, number, number]; // whole system incl. battery, before GST
  parts: PartCheck[];
  status: "fair" | "high" | "low" | "depends";
  assumed: string[];
  peers: { count: number; medianPerKw: number; segment: string } | null;
}

export interface ExtractedPi {
  header: PiHeader;
  lines: PiLine[];
  readNotes?: string[];
}

export type SourceKind = "report" | "brand" | "retailer" | "marketplace" | "index" | "pi" | "starting_guess";

// One observed price, as stored in the price library.
export interface PricePoint {
  category: Category | "copper_index" | "aluminium_index" | "steel_index";
  brand?: string | null;
  model?: string | null;
  panelWp?: number | null;
  panelTech?: string | null;
  dcr?: boolean | null;
  inverterKw?: number | null;
  inverterPhase?: number | null;
  cableSqmm?: number | null;
  cableCores?: number | null;
  // Price for one unit in `unit`, before GST.
  priceExGst: number;
  unit: "per_wp" | "per_unit" | "per_m" | "per_kg" | "per_kw";
  sourceName: string;
  sourceUrl?: string | null;
  sourceKind: SourceKind;
  observedAt: string; // ISO date
  state?: string | null;
  note?: string | null;
  rejected?: boolean;
  rejectReason?: string | null;
}

export type Confidence = "high" | "medium" | "low";

export interface Band {
  low: number;
  typical: number;
  high: number;
  unit: PricePoint["unit"];
  basis: string; // plain words: how the band was built
  confidence: Confidence;
  sources: { name: string; url?: string | null; observedAt: string }[];
  ceiling?: number | null; // a brand's own price: above this is clearly inflated
}

export type LineStatus = "fair" | "high" | "low" | "cant_judge";

export interface JudgedLine {
  line: PiLine;
  basisQty: number | null; // quantity in the band's unit
  band: Band | null;
  fairLow: number | null;
  fairTypical: number | null;
  fairHigh: number | null;
  status: LineStatus;
  overBy: number | null; // amount above typical, rupees
  note: string;
}

export interface Flag {
  code: string;
  severity: "high" | "medium" | "low";
  message: string;
}

export interface Verdict {
  label: "inflated" | "fair" | "below_market" | "cant_tell";
  headline: string;
  piTotalExGst: number;
  fairTotalExGst: number;
  fairRangeExGst: [number, number];
  differenceExGst: number;
  differencePct: number;
  confidence: Confidence;
  judgedShare: number; // share of PI value that could be priced
  marginCheck: MarginCheck | null;
  lines: JudgedLine[];
  flags: Flag[];
  basis: "lines" | "system"; // what the headline rests on
  itemised: boolean;
  spec: SystemSpec;
  specSource: Partial<Record<SpecKey, SpecSource>>;
  missing: MissingItem[];
  system: SystemCheck | null;
}

export interface MarginCheck {
  piGrandTotal: number;
  loanAmount: number;
  loanAssumed: boolean;
  fairCostInclGst: number;
  bankShareOfRealCost: number; // 0.89 = 89%
  customerStakeClaimed: number;
  customerStakeReal: number;
  subsidy: number | null;
}
