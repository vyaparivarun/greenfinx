// Parts catalogue helpers: one spelling per brand, so prices from different
// sources and PIs line up. The full catalogue (MNRE's ALMM List-I for panel
// models) goes in the `parts` collection; this map covers the common names.

const BRAND_ALIASES: [RegExp, string][] = [
  [/\bwaaree\b/i, "Waaree"],
  [/\badani\b/i, "Adani Solar"],
  [/\bvikram\b/i, "Vikram Solar"],
  [/\btata\s*power\b/i, "Tata Power Solar"],
  [/\bpremier\s*energies?\b/i, "Premier Energies"],
  [/\brenew\b/i, "ReNew"],
  [/\bgoldi\b/i, "Goldi Solar"],
  [/\brayzon\b/i, "Rayzon Solar"],
  [/\bsaatvik\b/i, "Saatvik"],
  [/\bemmvee\b/i, "Emmvee"],
  [/\bloom\b/i, "Loom Solar"],
  [/\bluminous\b/i, "Luminous"],
  [/\bhavells\b/i, "Havells"],
  [/\bpolycab\b/i, "Polycab"],
  [/\bkei\b/i, "KEI"],
  [/\bfinolex\b/i, "Finolex"],
  [/\bgrowatt\b/i, "Growatt"],
  [/\bsungrow\b/i, "Sungrow"],
  [/\bsolis\b/i, "Solis"],
  [/\bdeye\b/i, "Deye"],
  [/\bsofar\b/i, "SOFAR"],
  [/\bfronius\b/i, "Fronius"],
  [/\bsma\b/i, "SMA"],
  [/\bhuawei\b/i, "Huawei"],
  [/\bmicrotek\b/i, "Microtek"],
];

export function normaliseBrand(raw: string | null | undefined): string | null {
  if (!raw) return null;
  for (const [re, name] of BRAND_ALIASES) if (re.test(raw)) return name;
  return raw.trim().slice(0, 60) || null;
}
