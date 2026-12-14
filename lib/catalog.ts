// The parts of a rooftop solar project that a PI can list, and how each one is priced.
// Every line of a PI is mapped to one of these categories before it is priced.

export const CATEGORIES = [
  "panel",
  "inverter",
  "structure",
  "dc_cable",
  "ac_cable",
  "acdb_dcdb",
  "earthing",
  "lightning_arrester",
  "installation",
  "civil",
  "net_metering",
  "liaisoning",
  "monitoring",
  "transport",
  "battery",
  "system_supply",
  "system_service",
  "misc_vague",
  "other",
] as const;

export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABEL: Record<Category, string> = {
  panel: "Solar panels",
  inverter: "Inverter",
  structure: "Mounting structure",
  dc_cable: "DC cable",
  ac_cable: "AC cable",
  acdb_dcdb: "ACDB / DCDB",
  earthing: "Earthing",
  lightning_arrester: "Lightning arrester",
  installation: "Installation and labour",
  civil: "Civil work",
  net_metering: "Net metering",
  liaisoning: "Liaisoning and approvals",
  monitoring: "Monitoring",
  transport: "Transport",
  battery: "Battery",
  system_supply: "Whole-system supply (lump sum)",
  system_service: "Whole-system service (lump sum)",
  misc_vague: "Unexplained items",
  other: "Other",
};

// GST rates used to turn a GST-inclusive listing into an ex-GST price.
// Assumption to confirm with a CA: solar modules and inverters at 5% after the
// September 2025 GST change, cables and electrical items at 18%.
export const GST_RATE: Partial<Record<Category, number>> = {
  panel: 0.05,
  inverter: 0.05,
  dc_cable: 0.18,
  ac_cable: 0.18,
  acdb_dcdb: 0.18,
  earthing: 0.18,
  lightning_arrester: 0.18,
  structure: 0.18,
  monitoring: 0.18,
};

// Standard conductor sizes in sq mm. Anything else on a PI is flagged.
export const STANDARD_CABLE_SQMM = [1, 1.5, 2.5, 4, 6, 10, 16, 25, 35, 50, 70, 95, 120, 150, 185, 240, 300];

export type SizeBand = "small" | "medium" | "large";

export function sizeBand(kw: number): SizeBand {
  if (kw < 10) return "small";
  if (kw <= 100) return "medium";
  return "large";
}
