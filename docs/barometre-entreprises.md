# Baromètre des entreprises Genève et Vaud

Page `/{fr,en,de}/barometre-entreprises-geneve-vaud/` (es/pt : 404). Every figure comes from `public/assets/data/barometre/barometre-ge-vd.json`, built from the SOGC (FOSC/SHAB) public API by `scripts/barometre/build.mjs`. Nothing is typed by hand.

| Piece | Role |
| --- | --- |
| `scripts/barometre/lib.mjs` | Polite fetch (5 req/s by default, generic User-Agent, raw cache in `.cache/barometre/`), parsers, listing per month; reuses `scripts/lib/sogcReport.js` for listing and total checks |
| `scripts/barometre/build.mjs` | Monthly series 2019-01 → last complete month; writes JSON, CSV, one SVG chart per language, and the dedup state |
| `scripts/barometre/svg.mjs` | Static chart (new entries per year by legal form), embeddable with `<img>` |
| `scripts/barometre/barometre.test.mjs` | Unit tests and data consistency (part of `npm test`) |
| `.github/workflows/barometre-mensuel.yml` | 3rd of each month: last 3 months recomputed + new month, opens a PR (never pushes to main) |

```bash
node scripts/barometre/build.mjs                      # incremental: last 3 stored months + up to previous month
node scripts/barometre/build.mjs --full --to=2026-11  # full rebuild (about 100,000 requests, hours; cache makes reruns cheap)
node scripts/barometre/build.mjs --from=2026-11 --to=2026-11   # test one month, writes nothing
```

## Rules

- Creations: HR01 (branches included); deletions: HR03; date = publication date; each publication once, a publication listing both cantons counts for GE. Every listing must match the API `total` (else the run fails).
- Legal form: `<legalForm>` code of each HR01 export, grouped in `LEGAL_FORMS` (lib.mjs). Unknown codes go to "other" and are listed in `unmappedLegalFormCodes`.
- AI/Tech box: whole-word tokens `ai`/`ia` and `tech` in the company name, sole proprietorships (0101) excluded. The matched names are written only to `.cache/barometre/review-noms-ia-tech.tsv` for review, never committed.
- Company bankruptcies: KK01, KK02, KK03 notices whose debtor is a company; each company counted once, in the month of its first notice, keyed by a truncated SHA-256 of its UID (else normalised name). State: `data/barometre/faillites-cles.json` (hashes only). KK notices exist in the API archive only from January 2022 (checked 25.12.2026), so earlier months are `null` and 2022 is a run-in year.
- No names of people or companies are published.

## Open points

- Seat transfers between cantons are not separated (see `docs/sogc-monthly-report.md`, "Seat transfers"); the HR01 count of texts mentioning a transfer is kept as `seatTransferMentions`.
- Deletions are not split by reason (would need one detail call per HR03 notice).
