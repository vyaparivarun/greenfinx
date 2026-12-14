// First prices in the library, each one read by hand from a public page on 7–14 Dec 2026.
// Collectors in n8n add to these every day.

import type { PricePoint } from "./types.ts";

const ex5 = (incl: number) => incl / 1.05; // listed price included 5% GST

export const SEED_POINTS: PricePoint[] = [
  // Market reports (ex-works)
  {
    category: "panel", panelTech: "topcon", dcr: false, priceExGst: 14.2, unit: "per_wp",
    sourceName: "JMK Research via Bluebird Solar", sourceUrl: "https://bluebirdsolar.com/blogs/all/solar-module-prices-in-india",
    sourceKind: "report", observedAt: "2026-04-30", note: "Ex-works reference, April 2026",
  },
  {
    category: "panel", panelTech: "topcon", dcr: true, priceExGst: 22.3, unit: "per_wp",
    sourceName: "JMK Research via Bluebird Solar", sourceUrl: "https://bluebirdsolar.com/blogs/all/solar-module-prices-in-india",
    sourceKind: "report", observedAt: "2026-04-30", note: "Ex-works reference, April 2026",
  },
  {
    category: "panel", panelTech: "perc", dcr: false, priceExGst: 13.8, unit: "per_wp",
    sourceName: "JMK Research via Bluebird Solar", sourceUrl: "https://bluebirdsolar.com/blogs/all/solar-module-prices-in-india",
    sourceKind: "report", observedAt: "2026-04-30", note: "Ex-works reference, April 2026",
  },

  // Brand's own shop: Loom Solar (pack prices; GST treatment not stated, assumed inclusive)
  {
    category: "panel", brand: "Loom Solar", model: "Shark 550 Wp Mono PERC half-cut (pack of 2)", panelWp: 550, panelTech: "perc", dcr: false,
    priceExGst: ex5(20000 / 1100), unit: "per_wp", sourceName: "Loom Solar shop", sourceUrl: "https://loomsolar.com/collections/solar-panels",
    sourceKind: "brand", observedAt: "2026-12-14", note: "₹20,000 for 2 panels; DCR not stated",
  },
  {
    category: "panel", brand: "Loom Solar", model: "Shark 600 Wp N-type TOPCon bifacial (pack of 2)", panelWp: 600, panelTech: "topcon", dcr: null,
    priceExGst: ex5(30000 / 1200), unit: "per_wp", sourceName: "Loom Solar shop", sourceUrl: "https://loomsolar.com/collections/solar-panels",
    sourceKind: "brand", observedAt: "2026-12-14", note: "₹30,000 for 2 panels; DCR not stated",
  },

  // Brand's own shop: Luminous on-grid inverters, prices inclusive of all taxes
  ...([
    ["Nxi 120", 2, 23399],
    ["Nxi 140", 4, 39199],
    ["Nxi 150", 5, 41899],
    ["Nxi 306", 6, 66099],
    ["Nxi 310", 10, 80299],
  ] as const).map(([model, kw, incl]): PricePoint => ({
    category: "inverter", brand: "Luminous", model: `Solar Grid Tie Inverter ${model}`, inverterKw: kw,
    priceExGst: ex5(incl), unit: "per_unit", sourceName: "Luminous e-shop",
    sourceUrl: "https://solutions.luminousindia.com/solar-inverters/on-grid-solar-inverters",
    sourceKind: "brand", observedAt: "2026-12-14", note: `₹${incl.toLocaleString("en-IN")} inclusive of all taxes`,
  })),

  // Metal index
  {
    category: "copper_index", priceExGst: 1017.09, unit: "per_kg", sourceName: "Angel One (MCX-linked copper rate)",
    sourceUrl: "https://www.angelone.in/metals/copper-rate-today", sourceKind: "index", observedAt: "2026-12-13",
  },

  // Kept but rejected: clearly wrong listings, so the filter's reasons are visible
  {
    category: "inverter", brand: "Waaree", model: "PCU WELW38000F 8 kW", inverterKw: 8, priceExGst: ex5(864134), unit: "per_unit",
    sourceName: "IndustryBuying", sourceUrl: "https://www.industrybuying.com/brands/waaree-1872/solar-4050",
    sourceKind: "marketplace", observedAt: "2026-12-14", rejected: true, rejectReason: "₹1 lakh per kW is far above any market price",
  },
  {
    category: "panel", brand: "Waaree", model: "Listing titled 545 W, showing a 445 W panel", panelWp: 445, panelTech: "perc", dcr: false,
    priceExGst: ex5(5799 / 445), unit: "per_wp", sourceName: "Flipkart",
    sourceUrl: "https://www.flipkart.com/waaree-545-watt-halfcut-mono-perc-solar-panel/p/itm46b0c151f4ff1",
    sourceKind: "marketplace", observedAt: "2026-12-14", rejected: true, rejectReason: "Page title and product don't match",
  },
];
