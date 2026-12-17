# Approved invoice masters (2026-11-28)

These exact PDFs are the approved visual references:
- server/assets/invoices/Wawasan_Master_Individu_Refined_Final.pdf (A4 portrait)
- server/assets/invoices/Wawasan_Master_Konsolidasi_Final_Border.pdf (A4 landscape)

Do not change the approved artwork, Uncial Antiqua title, gold/brown palette, original signature, bank details, SSM or footer without approval. The master PDFs are visual references, not fixed-slot forms.
- SSM registration (owner-approved 2026-12-07): both invoice masters print `200803075852 (001759062-V)` — the 12-digit number with the old number in brackets, as SSM displays it. The renderer patches the master literal (`withCurrentSsmRegistration` in `server/services/serverPdfService.ts`); the quotation template keeps its original artwork.

## Rendering contract
- Individual headers PERIHAL, HARGA / PAX (RM), JUMLAH (RM) centered, uppercase and bold; vertical dividers aligned with columns and amount cell in total bar.
- Consolidated grouped MAKLUMAT and HARGA / PAX (RM) headers; preserve approved column widths, borders and meal information. Never silently omit a valid meal or charge.
- Measure wrapped text with the actual rendering font before pagination; use the same measurement plan for drawing and for allocating consolidated invoice numbers. No fixed row count. Keep each order together whenever it fits a fresh page; handle oversize content explicitly, without clipping or silent truncation.
- Total bar directly follows final row; amount in words directly after **RINGGIT MALAYSIA :** on the same line, uppercase and bold. Handle exceptionally long values without overlap; do not truncate.
- Repeat recipient, table headers, signature, bank and footer on every consolidated page. Each newly issued consolidated page has a distinct persisted RWyyxxxx number (RW + two-digit issue year + four-digit yearly serial, e.g. RW260001; no space or hyphen), and page-specific total; preserve historical numbers and saved issued records. Allocate numbers atomically with the shared individual invoice counter and reuse on retries.
- Individual continuation pages retain the original invoice identity; avoid duplicated charges. Keep bank/signature clear of dynamic content.
- Preview, download and email must use one authoritative rendering path; preserve quotation behavior and reject obsolete pre-launch consolidated test batches.
- Regression gates: both approved designs, short/long menu and notes, long recipient/address/subject, page boundary, multi-page numbering, cents and amount-in-words accuracy, signature, email/download parity, existing invoice records, and typecheck/build/test.

## Individual PIC placement (owner-approved)
- Page 1 is the financial document. When the table needs more room, financial continuation pages follow page 1 directly and fill to the footer; the total, amount in words, bank box and signature close the last financial page, with at least one table line beside them. PIC name, telephone, department, ATTN, email and notes come after the financial pages (page 2 for a one-page invoice). All pages keep the original invoice number. Oversized PIC notes can continue on additional pages. (Owner-approved 2026-12-07.)
- Menu dishes print one per line ("- Nasi Minyak"), split on commas, semicolons, line breaks and " | " but never inside brackets. A row carried onto a new page repeats its title with "(sambungan)" / "(continued)".
- Menu per meal (2026-12-17): when an order stores `menuByMeal` (keys `breakfast`, `lunch`, `hi_tea`, `hi_tea_break`, `tea_break`), each meal row prints only its own dishes. The server builds it on `POST /api/orders` from the dish categories (`src/lib/menuByMeal.ts`, owner option A): drinks, "Menu Lain" and any dish whose meal was not ordered go on the first meal; a request's own `menuByMeal` text is ignored. One-meal orders and orders without it keep the whole order menu on the first meal row, as before.
- One financial page when it fits (2026-12-17): the space reserved below the last row equals what the closing block draws (total bar, amount in words, note, bank box, signature artwork 103pt), and that block may end where the footer artwork begins (y 768; footer text starts at y 774, the signature ink ends 7pt above its box). Artwork, card sizes and row padding are unchanged.

## Consolidated print hints
- The consolidated PDF (A4 landscape, 841.89 x 595.28 pt) sets `/ViewerPreferences` with `PrintScaling /None`, `PickTrayByPDFSize true` and `Duplex /Simplex` (`setConsolidatedPrintPreferences` in `server/services/serverPdfService.ts`). Acrobat and Chrome follow these hints; some Android PDF viewers and print services ignore them and still scale to their default paper (often Letter), so choose A4 landscape and "actual size" there by hand. Documents issued before 2026-12-17 are served as stored (hash-checked) and do not carry the hints.

## Active implementation
The owner confirmed all prior orders were test records and the app has not launched. Only the approved individual and consolidated invoice layouts remain active. Individual invoices no longer dispatch by historical version; consolidated snapshots must use the current page plan and layout version 4. Obsolete test batches return a clear error until pre-launch cleanup is run. No Firestore deletion or renumbering is performed. The quotation master remains only for quotations. The intermediate Uncial PDFs, old consolidated table/signature modules and old consolidated renderer are retired. Final regression checks must pass before merging.
