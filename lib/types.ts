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
