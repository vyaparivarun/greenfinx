// Reads a PI (PDF or photo) into structured lines with an AI model on Vercel AI Gateway.
// Customer details are never asked for, so they never reach the database.

import { generateText, Output } from "ai";
import { z } from "zod";
import { CATEGORIES } from "./catalog.ts";
import type { ExtractedPi } from "./types.ts";
import { pickModel } from "./model.ts";

const num = z.number().nullable();

const lineSchema = z.object({
  description: z.string().describe("The line's own wording, shortened if long"),
  category: z.enum(CATEGORIES).describe(
    "panel, inverter, structure (mounting structure), dc_cable, ac_cable, acdb_dcdb (ACDB, DCDB, junction boxes, combiner boxes), earthing, lightning_arrester, installation (labour, erection, commissioning), civil, net_metering, liaisoning (approvals, documentation), monitoring, transport, battery, misc_vague (lines that don't say what they cover, like 'other materials', 'accessories as per site'), other",
  ),
  brand: z.string().nullable(),
  model: z.string().nullable(),
  quantity: num,
  unit: z.string().nullable().describe("As written: Nos, Wp, kW, m, kg, set, lot"),
  rate: num.describe("Rate per unit before GST"),
  amount: z.number().describe("Line amount before GST, in rupees"),
  gstRate: num.describe("GST rate as a fraction, 0.05 for 5%, or null if not shown"),
  panelWp: num.describe("Watt-peak of one panel"),
  panelTech: z.enum(["topcon", "perc", "hjt", "poly", "unknown"]).nullable(),
  dcr: z.boolean().nullable().describe("true if the PI says DCR or domestic cells, false if it says non-DCR or imported cells, null if not stated"),
  inverterKw: num.describe("Rated AC kW of one inverter"),
  inverterPhase: z.union([z.literal(1), z.literal(3)]).nullable(),
  cableSqmm: num,
  cableCores: num,
  cableMaterial: z.enum(["copper", "aluminium"]).nullable(),
  cableMetres: num.describe("Total length in metres"),
  structureKg: num,
});

const piSchema = z.object({
  header: z.object({
    epcName: z.string().nullable().describe("The installer (seller) business name, not the customer"),
    epcGstin: z.string().nullable().describe("The installer's GSTIN"),
    documentType: z.enum(["quotation", "proforma", "invoice", "other"]).nullable(),
    documentDate: z.string().nullable().describe("YYYY-MM-DD"),
    state: z.string().nullable().describe("Indian state of the installation site or place of supply, full name"),
    systemKw: num.describe("Total DC capacity in kW"),
    totalBeforeGst: num,
    totalGst: num,
    grandTotal: num,
    netMeteringIncluded: z.boolean().nullable(),
  }),
  lines: z.array(lineSchema),
  readNotes: z.array(z.string()).describe("Short notes on anything hard to read or assumed"),
});

const SYSTEM = `You read solar Proforma Invoices (PIs), quotations and invoices from Indian EPC installers.
Return every priced line. Put amounts in rupees before GST. If the document only shows GST-inclusive amounts, convert them to before-GST using the GST rate shown, and say so in readNotes.
Do not return any customer details: no customer name, address, phone, email, PAN, Aadhaar or account numbers.
The document may be a scan, a phone photo, partly handwritten, or in Hindi or another Indian language. Read it as carefully as you can, write descriptions in English, and add a readNotes entry for any value you could not read clearly.
If a value is not on the document, use null. Never guess a brand, a DCR status or a size that isn't written.`;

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
