import type { ExtractedPi } from "./types.ts";

// A made-up lump-sum PI, the way most real PIs are written: one line for material, one for service,
// and the makes only as a note. Typed in by hand so the demo works without an AI. File: /sample-pi-lumpsum.pdf
export const SAMPLE_LUMP_READ: ExtractedPi = {
  header: {
    epcName: "Bright Roof Solar Pvt Ltd (sample)", epcGstin: "27ABCDE9876K1Z2", documentType: "proforma", documentDate: "2026-12-05",
    state: "Maharashtra", systemKw: 84, totalBeforeGst: 4620000, totalGst: 411180, grandTotal: 5031180, netMeteringIncluded: null,
    panelMake: "Adani", panelWp: 580, inverterMake: "Sungrow",
  },
  lines: [
    { description: "Material for Solar Power Generation System", category: "system_supply", quantity: null, unit: "kWp", amount: 3234000, gstRate: 0.05 },
    { description: "Service incl. Design, Engineering, Erection & Commissioning", category: "system_service", quantity: null, unit: "kWp", amount: 1386000, gstRate: 0.18 },
  ],
  readNotes: [],
};
