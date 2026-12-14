# Green Fin X (version 3)

One page for banks and NBFCs: upload an installer's solar PI and see, line by line, whether it is inflated, with the source and date of every price used.

Earlier versions live untouched in `vyaparivarun/SI` (version 1 built with Emergent, version 2 with Claude Code).

## How a check works
1. `lib/extract.ts` reads the PI (PDF or photo) with Claude on Vercel AI Gateway. No customer details are read.
2. `lib/pricing.ts` builds a fair price band for each line from the price library.
3. `lib/verdict.ts` judges each line, adds red flags and works out the 20% margin check.
4. Line prices are saved, without customer details, in `pi_lines` (by installer and state) so the bands improve with every upload.

## Price library
- `price_points` in MongoDB: every price with its source, link, date and a reject reason when it can't be right.
- n8n collectors fetch public pages daily and post them to `/api/prices/ingest`; the AI pulls prices out and `lib/ingest.ts` rejects implausible ones.
- `lib/seed-data.ts` holds the first hand-checked prices (7–14 Dec 2026).

## Run
```
npm install
npm test        # price-check tests
npm run build
```
Environment variables: see `.env.example`.
