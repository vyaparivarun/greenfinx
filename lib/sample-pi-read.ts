import type { ExtractedPi } from "./types.ts";

// The made-up sample PI, already typed in as lines. Used for the free demo when no AI is connected,
// so the price check can be shown without reading the file.
export const SAMPLE_PI_READ: ExtractedPi = {
  header: {
    epcName: "Sunlit Test Energy Pvt Ltd", epcGstin: "07ABCDE1234F1Z5", documentType: "proforma", documentDate: "2026-12-10",
    state: "Delhi", systemKw: 50.15, totalBeforeGst: 2007700, totalGst: 191541, grandTotal: 2199241, netMeteringIncluded: true,
  },
  lines: [
    { description: "Waaree 590 Wp TOPCon bifacial solar module, non-DCR", category: "panel", brand: "Waaree", quantity: 85, unit: "Nos", rate: 11900, amount: 1011500, gstRate: 0.05, panelWp: 590, panelTech: "topcon", dcr: false },
    { description: "On-grid string inverter 50 kW, 3 phase", category: "inverter", brand: "Sungrow", model: "SG50CX", quantity: 1, unit: "Nos", rate: 295000, amount: 295000, gstRate: 0.05, inverterKw: 50, inverterPhase: 3 },
    { description: "GI mounting structure (hot dip galvanised)", category: "structure", quantity: 1, unit: "Lot", rate: 180000, amount: 180000, gstRate: 0.18 },
    { description: "DC cable 4 sq mm copper, solar grade", category: "dc_cable", quantity: 800, unit: "m", rate: 95, amount: 76000, gstRate: 0.18, cableSqmm: 4, cableCores: 1, cableMaterial: "copper", cableMetres: 800 },
    { description: "AC cable 4 core 25 sq mm aluminium armoured", category: "ac_cable", quantity: 60, unit: "m", rate: 420, amount: 25200, gstRate: 0.18, cableSqmm: 25, cableCores: 4, cableMaterial: "aluminium", cableMetres: 60 },
    { description: "ACDB and DCDB with SPD and MCB", category: "acdb_dcdb", quantity: 1, unit: "Set", rate: 110000, amount: 110000, gstRate: 0.18 },
    { description: "Earthing kit (3 pits) and lightning arrester", category: "earthing", quantity: 1, unit: "Lot", rate: 45000, amount: 45000, gstRate: 0.18 },
    { description: "Installation, testing and commissioning", category: "installation", quantity: 1, unit: "Lot", rate: 150000, amount: 150000, gstRate: 0.18 },
    { description: "Miscellaneous accessories as per site", category: "misc_vague", quantity: 1, unit: "Lot", rate: 90000, amount: 90000, gstRate: 0.18 },
    { description: "Net metering and liaisoning", category: "net_metering", quantity: 1, unit: "Lot", rate: 25000, amount: 25000, gstRate: 0.18 },
  ],
  readNotes: [],
};
