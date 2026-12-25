# Invoices, numbering, PETRONAS codes and Payment Advice

Part of the contract in `AGENTS.md`, moved here on 2026-12-25 so that file stays short.
The rules are binding. Who approved what: `docs/agents/owner-decisions.md`.

## Individual Document Master & PETRONAS Company Code Rules — permanent owner requirement

### 1. Single Approved Master per Document Type

- `docs/APPROVED_INVOICE_MASTERS.md` defines the two official version 4 masters for new individual and consolidated invoices. `Restoran_Wawasan_Template_Invois_Individu_Final.pdf` remains solely for quotations. The owner confirmed all prior orders are tests; all individual invoices use the approved master.
- Preserve the master vector layout, header art, logo, colors, typography, billing box geometry, and original signature (`Tandatangan_Asal_Restoran_Wawasan.png` / template `/fzImg0` drawn once on the final summary page only — never stamp it twice). Individual invoice layout Isu 6 (owner-approved 2026-12-18): PAX column, MAKLUMAT heading, charges listed beside a shortened total, bank details as plain text without a box and the full-size signature beside them; details in `docs/APPROVED_INVOICE_MASTERS.md`. This approval is the only exception to the signature and bank rule. Never revert to or fall back to historical jsPDF individual invoice layouts.
- Retain searchable PDF text, graceful wrapping for long addresses/menus/venues without clipping, clean master-style continuation pages (`Page X / Y` / `Halaman X / Y`), itemized delivery/service charges, and totals in words.
- Preserve existing quotation rendering; new individual invoices use the approved master footer and place PIC, phone, department, ATTN, email and notes on the page after the financial pages (page 2 for a one-page invoice; owner-approved 2026-12-07). Menu dishes print one per line; a row continued on a new page repeats its title marked "(sambungan)" / "(continued)".
- All customer previews (`CustomerInvoicePreviewModal.tsx`), admin previews (`useAdminPdf.ts` / `AdminPdfCanvasPreview.tsx`), Web/Capacitor downloads and shares, and email attachments must consume the unified server PDF endpoints (`/api/invoice/:orderId/pdf`) — never duplicate PDF generation on the client.

- Receipts are outside application scope: the owner prepares them separately in ChatGPT when requested. Do not implement receipt generation, preview, download, or automatic conversion on completion. Booking-reference sharing and requests for bank transfer proof remain valid.

### 2. Numbering & Consolidated Invoice Protection

- **One order, one invoice; an RW number only when an invoice is issued** (owner-approved 2026-12-12). Approval keeps the QT number. Billing an individual order (`billingMode` absent or `individual`) reserves its RW number and writes its issued document. Billing an order with `billingMode: 'consolidated'` records prices only (no RW, no document, no email); its RW number is the consolidated page number given when that invoice is committed. `src/lib/billingMode.ts` holds the rules; `server/services/orderMutations.ts`, `server/routes/widgetRoutes.ts` and `server/services/consolidatedInvoices.ts` enforce them. An order with its own invoice cannot join a consolidated invoice, and an order on a saved consolidated invoice cannot be repriced or invoiced on its own.
- **Never display or send an invented number** (owner-approved 2026-12-15). Screens, file names and messages show only numbers stored on the order: `getOrderDocumentNo()` / `getDisplayInvoiceNo()` in `src/lib/utils.ts` (consolidated page → invoice → official → quotation, else the translated "Belum berinvois / Not invoiced yet"). WhatsApp invoice sharing (`POST /api/send-invoice-whatsapp`) takes the `orderId`, reads the number with `issuedInvoiceNumber()` (`src/lib/invoiceBatch.ts`) from Firestore and refuses an order without an issued invoice. The customer name, event date (Malaysia time, via `getOrderEventDate()`), pax and total also come from the stored order; only the recipient, the download link and the message language come from the request (owner, 2026-12-15). `storedInvoiceNumber()` names an order on a consolidated invoice by its RW page number (`consolidatedInvoiceNo`) in both the WhatsApp message and the server PDF file name.
- Per-client default billing mode lives in `app_config/billing` (`consolidatedClients`, admin-only) via `/api/admin/billing-settings`. The admin chooses per order in the order modal.

- All new official invoices (individual and consolidated pages) reserve sequential numbers through `allocateOfficialInvoiceNumbers()` (`meta/individualInvoiceCounter`, `{ count, year }`). Format (owner-approved 2026-12-12): `RW` + last two digits of the Malaysia-time issue year + four-digit serial that restarts each year, e.g. `RW260001`; at most 9,999 a year, after which allocation stops with an error. `src/lib/invoiceNumber.ts` is the single source of the format. Preserve original `quoteNo` (`QT...`) and historical numbers without renumbering issued documents. Take a number inside the same transaction that issues the invoice (`planOfficialInvoiceNumbers()` reads first, `commit()` writes with the invoice), so a rejected or failed bill uses no number; the consolidated invoice page reuses the account's own unused reservation for the year instead of taking a new number each time it opens (2026-12-18).
- Use only the approved consolidated master and shared page plan. Reject obsolete pre-launch test batches without reissuing them. Protect quotation behavior; do not delete Firestore data automatically.

### Who an invoice email goes to (finance email, 2026-12-25)

- A customer may name the finance office of their department, once, in the profile or on a company
  order. The app then mails that office a request. Owner: "Mereka hanya perlu isi sekali sahaja, dan
  app akan menghantar request pada email finance itu untuk accept". One shared value for Pu and PakHub.
- **Nothing is mailed there before the office accepts.** Until then, after "Tolak" and after 14 days
  without an answer, invoices go to the customer as before. Accepted: the invoice goes **to** finance
  and the customer keeps a **copy** (Cc). `src/lib/invoiceRecipients.ts` decides, and PakHub's
  `FinanceEmail` holds the same rule. Change both together.
- The office answers on `#/kewangan?t=<token>` with **Terima** or **Tolak**. Opening the link answers
  nothing, because mail scanners open links. `server/services/financeEmail.ts` keeps the hash of the
  token in `finance_email_requests`, which clients can never read.
  The mail links to this server's own copy of the web app (same as the shared order link), because
  that copy always has the server's version; the Vercel copy can be older.
- One reminder after two days without an answer, for one address only once, never after an answer.
- The answer is bound to the customer, the address **and** the company. A new address or company asks
  again; a declined address is not asked again for that customer. Requests are limited per customer,
  per address and per day, so the form cannot send mail at strangers or use up the invoices' quota.
- Only the server writes `users/{uid}.financeEmail` and `financeEmailApproval`. Firestore rules refuse
  them from a client; keep it that way, or anyone could mark any address as accepted.
- `orders/{id}.financeEmail` exists only when accepted: stamped from the profile when the order is
  created (never from the request body), or put on the open orders of that company when the office
  accepts. An order that is already invoiced does not change.
- It is not a sign-in address and is never printed on an invoice (owner: "jangan kaitkan ... dengan
  login", "jangan tambah di template invoice").
- Green edge, check icon and the word "Disahkan" mean accepted, in the customer's box, the booking
  form and the admin's order details. Never colour alone.
- Invoices only. Booking news, cancellations and quotations keep going to the customer, and the
  PETRONAS Email Collector sends no copy. The admin sees the real recipients before sending and can
  change them in the send dialog.
- If the mail server refuses finance but takes the copy, the job is marked failed so the admin sees it.

### Payment reminder (2026-12-25)

- Owner: "Ya, buat dua-dua", to a reminder that is prepared for an invoice unpaid for 30 days and that
  **the admin sends**. Nothing goes out by itself: there is no worker for it.
- `src/lib/paymentReminder.ts` holds the rule for both the screens and the server: issued, not paid, not
  deleted, not cancelled, 30 days from the invoice (`invoiceIssuedAt` for a consolidated one, else
  `billedAt`). Not again on the same day; the admin list stays quiet for a week after one.
- It is an email preview with `submissionMode: 'payment_reminder'`, so it uses the same preview, queue
  and recipients as an invoice. The server reads the orders again at the preview, at the press of send
  and right before SMTP: a payment that arrived in between stops it.
- On a consolidated invoice it names and adds up only the pages still unpaid; the PDF stays whole.
- Its outcome is `paymentReminderStatus`, `paymentReminderAt` and `paymentReminderError` on the orders. It never touches
  `invoiceDeliveryStatus`.

### 3. PETRONAS Company Code Autofill, Validation & Email Collector

- `src/constants/petronasCompanyCodes.ts` (135 entities sourced from `docs/List of Company Code for PETRONAS Entities.pdf`) and `src/lib/petronasAutofill.ts` are the single source of truth for 4-character codes (`0003`..etc.).
- Auto-assign `companyCode` **strictly** on exact normalized legal entity matches. Always clear stale `companyCode` when organization/company names change, never auto-assign fuzzy/partial matches (e.g., never equate GDC Putrajaya with GDC (M), Putrajaya Holdings with KLCC Holdings, or KLCC Projects Services with KLCC ProjekS Services), and re-derive/verify `companyCode` server-side on `POST /api/orders` and new individual invoice issuance.
- On PDFs, the `SUBJECT` field renders only the verified 4-digit code or `'-'` for non-PETRONAS entities.
- **PETRONAS Email Collector** (`submissionMode: 'petronas_collector'` in `SendInvoiceModal.tsx` & `server/services/invoiceEmailPreviews.ts`) is strictly opt-in alongside unchanged standard customer and consolidated email flows. It must enforce: explicit eligibility confirmation (not SMART by GEP / SUS PO), verified 4-digit `companyCode`, single individual `RWyyxxxx` invoice (never consolidated batches), exact email subject `${companyCode} ${invoiceNo}` (e.g. `0003 RW260001`), ordered `.pdf` (`%PDF-`) attachments `[mainPdf, ...supportingPdfs]` with ZIP/non-PDF formats rejected, and combined size `<= 20 MB`.

### 4. Payment Advice auto-match (owner decision 2026-12-16)

- Corporate payers email Payment Advice / Remittance Advice; a Gmail filter labels them and a
  Google Apps Script (owner's Gmail, outside this repo) posts each one to
  `POST /api/payments/inbound-advice` with `x-payment-webhook-secret` (`PAYMENT_WEBHOOK_SECRET`).
  The bank itself sends no notification; this is the payer's notice, not a bank statement.
- An order is marked `paymentStatus: 'paid'` (`paymentVerifiedBy: 'payment_advice'`) only when the
  sender's domain is in `PAYMENT_ADVICE_ALLOWED_DOMAINS` **and** the email's own text (quoted earlier
  emails cut off by `stripQuotedReply()`) reads as a payment/remittance advice **and** names the RW
  number actually issued for that order (`issuedInvoiceNumber()`; consolidated page number for orders
  on a consolidated invoice) **and** states that invoice's amount, or the total of every invoice it
  names (owner decision 2026-12-18) **and** the order is billed/in transit/delivered/completed. Empty
  allow-list trusts no sender. Everything else is recorded as "needs review" and changes no order;
  an email that pays only some of the invoices it names is also flagged for review.
  `src/lib/paymentAdvice.ts` holds the rules; `server/routes/paymentAdviceRoutes.ts` enforces them.
- Each automatic or manual change writes `audit_logs`; a push goes to the `new_orders` topic.
  The admin corrects an order with Mark paid / Mark unpaid (`PATCH /api/admin/orders/:orderId/payment`)
  and marks unmatched emails reviewed in the Payment Advice monitor. This is not a receipt.
