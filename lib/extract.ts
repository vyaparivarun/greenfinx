// Reads a PI (PDF or photo) into structured lines with an AI model on Vercel AI Gateway.
// Customer details are never asked for, so they never reach the database.

import { generateText, Output } from "ai";
import { z } from "zod";
import { CATEGORIES } from "./catalog.ts";
import type { ExtractedPi } from "./types.ts";
import { pickModel } from "./model.ts";

// Optional fields, not nullable ones: Claude limits how many fields may be "this or null".
const num = z.number().optional();

const lineSchema = z.object({
  description: z.string().describe("The line's own wording, shortened if long"),
  category: z.enum(CATEGORIES).describe(
    "system_supply (one lump-sum line for all the material of the whole system, like 'Material for solar power generation system' or 'Supply of solar system'), system_service (one lump-sum line for all the installation or services of the whole system), panel, inverter, structure (mounting structure), dc_cable, ac_cable, acdb_dcdb (ACDB, DCDB, junction boxes, combiner boxes), earthing, lightning_arrester, installation (labour, erection, commissioning), civil, net_metering, liaisoning (approvals, documentation), monitoring, transport, battery, misc_vague (lines that don't say what they cover, like 'other materials', 'accessories as per site'), other",
  ),
  brand: z.string().optional(),
  model: z.string().optional(),
  quantity: num,
  unit: z.string().optional().describe("As written: Nos, Wp, kW, m, kg, set, lot"),
  rate: num.describe("Rate per unit before GST"),
  amount: z.number().describe("Line amount before GST, in rupees"),
  gstRate: num.describe("GST rate as a fraction, 0.05 for 5%, or null if not shown"),
  panelWp: num.describe("Watt-peak of one panel"),
  panelTech: z.enum(["topcon", "perc", "hjt", "poly", "unknown"]).optional(),
  dcr: z.boolean().optional().describe("true if the PI says DCR or domestic cells, false if it says non-DCR or imported cells, null if not stated"),
  inverterKw: num.describe("Rated AC kW of one inverter"),
  inverterPhase: z.number().optional().describe("1 or 3"),
  cableSqmm: num,
  cableCores: num,
  cableMaterial: z.enum(["copper", "aluminium"]).optional(),
  cableMetres: num.describe("Total length in metres"),
  structureKg: num,
});

export const piSchema = z.object({
  header: z.object({
    epcName: z.string().optional().describe("The installer (seller) business name, not the customer"),
    epcGstin: z.string().optional().describe("The installer's GSTIN"),
    documentType: z.enum(["quotation", "proforma", "invoice", "other"]).optional(),
    documentDate: z.string().optional().describe("YYYY-MM-DD"),
    state: z.string().optional().describe("Indian state of the installation site or place of supply, full name"),
    systemKw: num.describe("Total DC capacity in kW"),
    totalBeforeGst: num,
    totalGst: num,
    grandTotal: num,
    netMeteringIncluded: z.boolean().optional(),
    customerType: z.enum(["home", "housing_society", "commercial", "industrial", "institution"]).optional().describe("Kind of site, only if clear from the document: a CHS or co-operative housing society is housing_society; a factory, plant or manufacturer is industrial; a shop, office or hotel is commercial; a school, hospital or temple is institution; a single house is home"),
    panelMake: z.string().optional().describe("Panel brand, often in a note like 'Panel Make - X'"),
    panelWp: num.describe("Watt-peak of one panel, if stated anywhere"),
    panelCount: num.describe("Number of panels, if stated"),
    panelDcr: z.boolean().optional().describe("true if DCR, false if non-DCR or NDCR, null if not stated"),
    inverterMake: z.string().optional().describe("Inverter brand, often in a note like 'Inverter Make - X'"),
    inverterType: z.enum(["string", "optimiser", "micro", "hybrid", "central"]).optional().describe("Only if stated or certain from the model: SolarEdge uses optimisers, Enphase is micro, hybrid means it charges a battery"),
    inverterKw: num.describe("Total inverter AC kW, if stated"),
    structureType: z.enum(["standard", "elevated", "ground", "carport", "metal_shed"]).optional().describe("Only if stated: elevated or raised structure, ground mounted, carport, metal or tin shed roof, or standard roof structure"),
    batteryKwh: num.describe("Battery storage in kWh, if any is included; null if not mentioned"),
  }),
  lines: z.array(lineSchema),
  readNotes: z.array(z.string()).describe("Short notes on anything hard to read or assumed"),
});

const SYSTEM = `You read solar Proforma Invoices (PIs), quotations and invoices from Indian EPC installers.
Return every priced line. Put amounts in rupees before GST. If the document only shows GST-inclusive amounts, convert them to before-GST using the GST rate shown, and say so in readNotes.
Do not return any customer details: no customer name, address, phone, email, PAN, Aadhaar or account numbers.
The document may be a scan, a phone photo, partly handwritten, or in Hindi or another Indian language. Read it as carefully as you can, write descriptions in English, and add a readNotes entry for any value you could not read clearly.
Many PIs give only one or two lump-sum lines for the whole system (material and service). Return those as system_supply and system_service lines, and look for the system details in notes, the subject line or a technical annexure: project size, panel make and wattage, DCR or non-DCR, inverter make, structure and any battery.
The system size is the total panel capacity in kW. Don't take a quantity of "1 KW" on a lump-sum line as the size; if no real size is written, use null.
If a value is not on the document, leave the field out. Never guess a brand, a DCR status or a size that isn't written.`;

export async function readPi(file: { data: Uint8Array; mediaType: string; filename: string }, hints: string[] = []): Promise<ExtractedPi> {
  const { model } = pickModel("pi");
  const hintText = hints.length
    ? `\n\nEarlier PIs from this installer used these line names and categories, which may help:\n${hints.slice(0, 40).join("\n")}`
    : "";
  const isPdf = file.mediaType === "application/pdf";
  const { output } = await generateText({
    model,
    system: SYSTEM,
    output: Output.object({ schema: piSchema }),
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: `Read this document into structured lines.${hintText}` },
          isPdf
            ? { type: "file", data: file.data, mediaType: "application/pdf", filename: file.filename }
            : { type: "file", data: file.data, mediaType: file.mediaType },
        ],
      },
    ],
    maxRetries: 2,
  });
  if (!output) throw new Error("The AI could not read this document.");
  return output as ExtractedPi;
}
