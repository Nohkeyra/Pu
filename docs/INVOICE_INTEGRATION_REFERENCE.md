# Invoice integration reference

## Canonical assets
- `server/assets/invoices/Wawasan_Master_Individu_Refined_Final.pdf` and `server/assets/invoices/Wawasan_Master_Konsolidasi_Final_Border.pdf`: official version 4 invoice masters. See `docs/APPROVED_INVOICE_MASTERS.md`.
- `server/assets/invoices/Restoran_Wawasan_Template_Invois_Individu_Final.pdf`: quotation master only. Retain for quotations.
- `server/assets/invoices/Tandatangan_Asal_Restoran_Wawasan.png`: original signature asset, not AI-redrawn. The master already contains this signature; do not stamp it twice.
- `docs/List of Company Code for PETRONAS Entities.pdf`: owner-supplied source (135 listed entities; list numbering omits 41 and 45).
- `src/constants/petronasCompanyCodes.ts`: shared lookup, codes as four-character strings, strict matching with normalized legal names and registration-number conflict checking.

Receipts are prepared separately in ChatGPT on the owner's request, not generated inside the application. Completed deliveries retain invoices.

## Invoice rendering and verification
- New official individual numbers persist `invoiceLayoutVersion: 4`; new consolidated snapshots persist `layoutVersion: 4`. All individual invoices use the approved master even for unversioned test records; obsolete consolidated test layouts are rejected. Quotations keep their separate design.
- All final document previews, Web/Android downloads and email attachments use server PDF generation; consolidated review and commit use one normalized page planner. Never regenerate obsolete consolidated test batches.
- Preserve strict PETRONAS legal-entity company code validation, verified SUBJECT, and explicit email collector eligibility; collector accepts only single individual invoices. See AGENTS.md for submission constraints.
- Run typecheck, lint, Vitest, build and PDF visual fixtures. Physical Android QA remains with the owner. Retain the separate quotation master; do not add old invoice layouts back.

