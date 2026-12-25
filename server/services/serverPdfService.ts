import { INVOICE_BUSINESS } from '../../src/constants/invoiceBusiness.js';
/**
 * serverPdfService.ts
 *
 * Server-side PDF invoice and quotation generator.
 * Runs in Node.js (Express/Render) — no browser DOM, no canvas, no Vite env.
 *
 * Design notes:
 *  - Images loaded via fs.readFileSync()
 *  - process.env for bank/business details fallback
 *  - Returns Buffer (for HTTP download & nodemailer attachments)
 *  - getBilingualWordsInTotal() inlined to avoid pulling browser-only deps into the server build
 */

import path from 'path';
import { readIssuedDocument } from './invoiceDocuments.js';
import fs from 'fs';
import { jsPDF } from 'jspdf';
import {
  Duplex,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFPage,
  PDFRawStream,
  PDFRef,
  PDFString,
  PrintScaling,
  StandardFonts,
  decodePDFRawStream,
  rgb,
  type PDFFont,
} from 'pdf-lib';
import { INVOICE_CONTACT } from '../../src/services/invoicePdfBrand.js';
import { drawRefinedBatch } from '../../src/services/refinedInvoiceBatch.js';
import type { InvoiceBatch } from '../../src/lib/invoiceBatch.js';
import { getVerifiedOrderCompanyCode } from '../../src/lib/petronasAutofill.js';
import { mealGuestCount, mealPaxSummary } from '../../src/lib/orderCharges.js';

/**
 * A final invoice whose printed lines (meal rows plus charges) do not add up to
 * the order's stored total. The invoice is refused rather than issued with a
 * total that its own lines contradict; callers answer 409 with this message.
 */
export class InvoiceTotalMismatchError extends Error {
  readonly status = 409;
  constructor(linesCents: number, totalCents: number) {
    const total = `RM ${(totalCents / 100).toFixed(2)}`;
    super((Number.isFinite(linesCents)
      ? `Invoice lines (RM ${(linesCents / 100).toFixed(2)}) do not add up to the order total (${total}).`
      : `Invoice lines are missing a valid price, so they cannot add up to the order total (${total}).`)
      + ' Reprice the order before issuing its invoice.');
    this.name = 'InvoiceTotalMismatchError';
  }
}

export type ServerPdfDocumentType = 'invoice' | 'quotation';

// ─── Bank details (env vars, same names as on Render dashboard) ──────────────
export function getBankDetails() {
  const setting = (name: string, fallback: string) =>
    (process.env[name] || '').trim() || (process.env[`VITE_${name}`] || '').trim() || fallback;
  return {
    bankName: setting('BANK_NAME', INVOICE_BUSINESS.bank.bankName),
    bankAccountName: setting('BANK_ACCOUNT_NAME', INVOICE_BUSINESS.bank.bankAccountName),
    bankAccountNumber: setting('BANK_ACCOUNT_NUMBER', INVOICE_BUSINESS.bank.bankAccountNumber),
  };
}

// ─── Amount-in-words (inlined from src/services/numberToWordsBM.ts) ───────────
function bmWords(num: number): string {
  if (num === 0) return 'Kosong';
  const units = [
    '',
    'Satu',
    'Dua',
    'Tiga',
    'Empat',
    'Lima',
    'Enam',
    'Tujuh',
    'Lapan',
    'Sembilan',
    'Sepuluh',
    'Sebelas',
    'Dua Belas',
    'Tiga Belas',
    'Empat Belas',
    'Lima Belas',
    'Enam Belas',
    'Tujuh Belas',
    'Lapan Belas',
    'Sembilan Belas',
  ];
  const tens = [
    '',
    '',
    'Dua Puluh',
    'Tiga Puluh',
    'Empat Puluh',
    'Lima Puluh',
    'Enam Puluh',
    'Tujuh Puluh',
    'Lapan Puluh',
    'Sembilan Puluh',
  ];
  const lt1000 = (n: number): string => {
    if (n === 0) return '';
    if (n < 20) return units[n];
    if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 ? ' ' + units[n % 10] : '');
    const h = Math.floor(n / 100),
      r = n % 100;
    return (h === 1 ? 'Seratus' : units[h] + ' Ratus') + (r ? ' ' + lt1000(r) : '');
  };
  const whole = (n: number): string => {
    if (n === 0) return 'Kosong';
    let res = '',
      si = 0;
    while (n > 0) {
      const c = n % 1000;
      if (c !== 0) {
        const cw = lt1000(c);
        if (si === 0) res = cw;
        else if (si === 1) res = (c === 1 ? 'Seribu' : cw + ' Ribu') + (res ? ' ' + res : '');
        else if (si === 2) res = (c === 1 ? 'Sejuta' : cw + ' Juta') + (res ? ' ' + res : '');
        else res = cw + (res ? ' ' + res : '');
      }
      n = Math.floor(n / 1000);
      si++;
    }
    return res;
  };
  // Split on whole cents (not a floating-point subtraction) so binary
  // float drift in `num` (e.g. an amount built up from several 2dp
  // additions) can never round the cents part up to 100 and silently
  // drop a ringgit — see the matching fix in src/services/numberToWordsBM.ts.
  const totalCents = Math.round(num * 100);
  const ip = Math.floor(totalCents / 100),
    dp = totalCents % 100;
  return whole(ip) + (dp > 0 ? ' dan ' + whole(dp) + ' Sen' : '');
}

function enWords(num: number): string {
  if (num === 0) return 'Zero';
  const units = [
    '',
    'One',
    'Two',
    'Three',
    'Four',
    'Five',
    'Six',
    'Seven',
    'Eight',
    'Nine',
    'Ten',
    'Eleven',
    'Twelve',
    'Thirteen',
    'Fourteen',
    'Fifteen',
    'Sixteen',
    'Seventeen',
    'Eighteen',
    'Nineteen',
  ];
  const tens = [
    '',
    '',
    'Twenty',
    'Thirty',
    'Forty',
    'Fifty',
    'Sixty',
    'Seventy',
    'Eighty',
    'Ninety',
  ];
  const lt1000 = (n: number): string => {
    if (n === 0) return '';
    if (n < 20) return units[n];
    if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 ? '-' + units[n % 10] : '');
    const h = Math.floor(n / 100),
      r = n % 100;
    return units[h] + ' Hundred' + (r ? ' ' + lt1000(r) : '');
  };
  const scales = ['', 'Thousand', 'Million', 'Billion'];
  const whole = (n: number): string => {
    if (n === 0) return 'Zero';
    let res = '',
      si = 0;
    while (n > 0) {
      const c = n % 1000;
      if (c !== 0) res = lt1000(c) + (si > 0 ? ' ' + scales[si] : '') + (res ? ' ' + res : '');
      n = Math.floor(n / 1000);
      si++;
    }
    return res;
  };
  // See the matching comment in bmWords() above.
  const totalCents = Math.round(num * 100);
  const ip = Math.floor(totalCents / 100),
    dp = totalCents % 100;
  return whole(ip) + (dp > 0 ? ' and ' + whole(dp) + ' Sen' : '');
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
// Mirrors src/lib/dateUtils.ts formatDateDisplay() — kept as its own small
// copy here since server/ can't import from src/lib (client-only aliasing),
// same pattern already used by src/services/orderCalculation.js being
// imported the other way (server importing from src/services is fine;
// src/lib/dateUtils.ts imports browser-safe code but duplicating this one
// tiny function avoids any risk of pulling in client-only deps by accident).
// Format: DD/MM/YYYY — matches formatDateDisplay across the app.
function formatDate(dateStr: string | undefined): string {
  if (!dateStr) return '-';
  const trimmed = dateStr.trim();
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (isoMatch) {
    const [, year, month, day] = isoMatch;
    return `${day}/${month}/${year}`;
  }
  try {
    const d = new Date(trimmed);
    if (isNaN(d.getTime())) return trimmed;
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    return `${day}/${month}/${d.getFullYear()}`;
  } catch {
    return trimmed;
  }
}

/** Only an own string entry counts, so "constructor" or a non-string value never prints. */
export function mealMenuFor(menuByMeal: unknown, meal: string): string {
  if (!menuByMeal || typeof menuByMeal !== 'object' || Array.isArray(menuByMeal)) return '';
  if (!Object.prototype.hasOwnProperty.call(menuByMeal, meal)) return '';
  const value = (menuByMeal as Record<string, unknown>)[meal];
  return typeof value === 'string' ? value.trim() : '';
}

const mealLabels: Record<string, string> = {
  breakfast: 'Sarapan / Breakfast',
  lunch: 'Makan Tengahari / Lunch',
  hi_tea: 'Hi-Tea',
  hi_tea_break: 'Hi-Tea',
  tea_break: 'Rehat / Tea Break',
};

// ─── PDF drawing helpers ──────────────────────────────────────────────────────
async function renderRefinedConsolidatedInvoice(batch: InvoiceBatch): Promise<Buffer> {
  if(!batch.pages.length || !batch.orders.length || new Set(batch.pages.map(p=>p.invoiceNo)).size!==batch.pages.length)
    throw new Error('Saved invoice page numbers are required and must be distinct.');
  const bytes=loadAssetBuffer('Wawasan_Master_Konsolidasi_Final_Border.pdf');
  if(!bytes)throw new Error('Approved consolidated invoice master is missing.');
  const master=await PDFDocument.load(bytes),source=master.getPage(0),{width:W,height:H}=source.getSize();
  if(Math.abs(W-841.89)>.1||Math.abs(H-595.28)>.1)throw new Error('Unexpected consolidated master size.');
  const contents=source.node.Contents(),refs=contents instanceof PDFArray?contents.asArray():[];
  const first=master.context.lookup(refs[0]);
  if(!(first instanceof PDFRawStream))throw new Error('Unexpected consolidated header stream.');
  let header=Buffer.from(decodePDFRawStream(first).decode()).toString('latin1');
  for(const literal of ['(INVOIS)Tj','[(No. Invois:)]TJ','[(Tarikh:)]TJ','[(SUBJECT:)]TJ']){
    if(header.split(literal).length!==2)throw new Error('Consolidated master metadata changed: '+literal);
    header=header.replace(literal,literal.endsWith('TJ')?'[()]TJ':'()Tj');
  }
  header=withCurrentSsmRegistration(header,'Consolidated master');
  source.node.set(master.context.obj('Contents'),master.context.obj([master.context.register(master.context.flateStream(header)),...refs.slice(1)]));
  const doc=new jsPDF({orientation:'landscape',unit:'mm',format:'a4',compress:true});
  doc.setCreationDate(new Date(batch.issuedAt));
  const signatureTops=drawRefinedBatch(doc,batch.orders,{...batch,bank:getBankDetails()});
  const pdf=await PDFDocument.load(doc.output('arraybuffer'));
  const [brand,signature]=await pdf.embedPages([source,source],[
    {left:0,bottom:H-103,right:W,top:H},
    {left:667,bottom:H-338,right:790,top:H-268},
  ]);
  const regular=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
  const bm=batch.lang==='bm',gold=rgb(.447,.314,.078),ink=rgb(.16,.14,.12);
  const subject=getVerifiedOrderCompanyCode({to:batch.recipient.company})||'-';
  pdf.getPages().forEach((p,i)=>{
    p.drawPage(brand,{x:0,y:H-103});
    const title=bm?'INVOIS':'INVOICE';
    p.drawText(title,{x:799-bold.widthOfTextAtSize(title,23),y:H-54,font:bold,size:23,color:gold});
    const values=[[bm?'No. Invois:':'Invoice No.:',batch.pages[i].invoiceNo],[bm?'Tarikh:':'Date:',batch.issuedAt.slice(0,10).split('-').reverse().join('/')],['SUBJECT:',subject]];
    values.forEach(([label,value],j)=>{
      p.drawText(label,{x:671,y:H-67-j*12,font:regular,size:8.5,color:ink});
      const sanitized=sanitizePdfText(value);
      let size=9;while(size>6&&bold.widthOfTextAtSize(sanitized,size)>64)size-=.25;
      if(bold.widthOfTextAtSize(sanitized,size)>64)throw new Error('Consolidated header value is too long.');
      p.drawText(sanitized,{x:735,y:H-67-j*12,font:bold,size,color:ink});
    });
    p.drawPage(signature,{x:667,y:H-signatureTops[i]*72/25.4-70});
    addPageLink(pdf,p,110,H-81,420,52,INVOICE_CONTACT.maps);
  });
  setConsolidatedPrintPreferences(pdf);
  return Buffer.from(await pdf.save());
}

/**
 * Print hints for the A4 landscape consolidated invoice: print at actual size,
 * choose the paper tray by the PDF page size (so a printer defaulting to Letter
 * uses A4) and print one-sided. These are hints in the PDF catalog
 * (/ViewerPreferences); Acrobat and Chrome honour them, but some Android
 * viewers and print services ignore them and still scale to their default paper.
 */
export function setConsolidatedPrintPreferences(pdf: PDFDocument): void {
  const prefs = pdf.catalog.getOrCreateViewerPreferences();
  prefs.setPrintScaling(PrintScaling.None);
  prefs.setPickTrayByPDFSize(true);
  prefs.setDuplex(Duplex.Simplex);
}

/** The only consolidated renderer; obsolete test batches are never silently reissued. */
export async function generatePersistedConsolidatedInvoicePdf(
  batch: Record<string, any>
): Promise<Buffer> {
  if (batch.layoutVersion !== 4)
    throw new Error('Obsolete pre-launch test batch. Clear test records before issuing new invoices.');
  if (batch.documentId) return readIssuedDocument(batch.documentId, batch.invoiceNo);
  return renderRefinedConsolidatedInvoice(batch as InvoiceBatch);
}

// ─── Master PDF Template Loader & Vector Engine ──────────────────────────────
let cachedMasterTemplateBytes: Uint8Array | null = null;

function loadAssetBuffer(fileName: string): Buffer | null {
  const bundledAssets = typeof __dirname === 'string'
    ? path.join(__dirname, 'assets', 'invoices')
    : path.join(process.cwd(), 'server-dist', 'assets', 'invoices');
  const sourceAssets = path.join(process.cwd(), 'server', 'assets', 'invoices');
  for (const directory of [bundledAssets, sourceAssets]) {
    try {
      return fs.readFileSync(path.join(directory, fileName));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
  return null;
}

function getMasterTemplateBytes(): Uint8Array {
  if (!cachedMasterTemplateBytes) {
    const buf = loadAssetBuffer('Restoran_Wawasan_Template_Invois_Individu_Final.pdf');
    if (!buf) {
      throw new Error(
        'Master individual invoice PDF template (Restoran_Wawasan_Template_Invois_Individu_Final.pdf) not found.'
      );
    }
    cachedMasterTemplateBytes = new Uint8Array(buf);
  }
  return cachedMasterTemplateBytes;
}

/**
 * The quotation master was made as a fillable PDF. Its values are drawn as page
 * text, so the empty fields only show up as blue boxes in PDF viewers and let a
 * customer type into the document. Remove them, and keep every other annotation.
 */
function removeFormFields(pdfDoc: PDFDocument): void {
  for (const page of pdfDoc.getPages()) {
    const annotations = page.node.Annots();
    if (!annotations) continue;
    for (let i = annotations.size() - 1; i >= 0; i--) {
      const field = annotations.lookup(i, PDFDict);
      if (field.get(PDFName.of('Subtype')) !== PDFName.of('Widget')) continue;
      const appearance = field.lookupMaybe(PDFName.of('AP'), PDFDict)?.get(PDFName.of('N'));
      const ref = annotations.get(i);
      annotations.remove(i);
      if (appearance instanceof PDFRef) pdfDoc.context.delete(appearance);
      if (ref instanceof PDFRef) pdfDoc.context.delete(ref);
    }
  }
  pdfDoc.catalog.delete(PDFName.of('AcroForm'));
}

function sanitizePdfText(value: unknown): string {
  const normalized = String(value ?? '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '-')
    .replace(/\u00A0/g, ' ')
    .replace(/\t+/g, ' ');
  let out = '';
  for (let i = 0; i < normalized.length; i++) {
    const code = normalized.charCodeAt(i);
    if (code === 10 || code === 13 || (code >= 32 && code <= 126) || (code >= 160 && code <= 255)) {
      out += normalized[i];
    }
  }
  return out;
}

function wrapPdfText(text: string, font: PDFFont, fontSize: number, maxWidth: number): string[] {
  const clean = sanitizePdfText(text).trim();
  if (!clean) return [];
  const paragraphs = clean.split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        if (font.widthOfTextAtSize(word, fontSize) <= maxWidth) {
          current = word;
        } else {
          let chunk = '';
          for (const ch of word) {
            if (font.widthOfTextAtSize(chunk + ch, fontSize) <= maxWidth) {
              chunk += ch;
            } else {
              if (chunk) lines.push(chunk);
              chunk = ch;
            }
          }
          current = chunk;
        }
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

function addPageLink(
  pdfDoc: PDFDocument,
  page: PDFPage,
  x: number,
  y: number,
  width: number,
  height: number,
  uri: string
): void {
  if (!uri) return;
  const annot = pdfDoc.context.obj({
    Type: 'Annot',
    Subtype: 'Link',
    Rect: [x, y, x + width, y + height],
    Border: [0, 0, 0],
    A: {
      Type: 'Action',
      S: 'URI',
      URI: PDFString.of(uri),
    },
  });
  page.node.addAnnot(pdfDoc.context.register(annot));
}

function drawRoundedRectPath(
  page: PDFPage,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fillColor: ReturnType<typeof rgb>,
  borderColor?: ReturnType<typeof rgb>,
  borderWidth = 1
): void {
  const k = r * 0.5522847498;
  // Use top-left coordinate system for moveTo in drawSvgPath (yTop = pageHeight - yBottom)
  const pageH = page.getHeight();
  const top = pageH - (y + h);
  const pathStr = [
    `M ${x + r} ${top}`,
    `L ${x + w - r} ${top}`,
    `C ${x + w - r + k} ${top} ${x + w} ${top + r - k} ${x + w} ${top + r}`,
    `L ${x + w} ${top + h - r}`,
    `C ${x + w} ${top + h - r + k} ${x + w - r + k} ${top + h} ${x + w - r} ${top + h}`,
    `L ${x + r} ${top + h}`,
    `C ${x + r - k} ${top + h} ${x} ${top + h - r + k} ${x} ${top + h - r}`,
    `L ${x} ${top + r}`,
    `C ${x} ${top + r - k} ${x + r - k} ${top} ${x + r} ${top}`,
    'Z',
  ].join(' ');
  page.drawSvgPath(pathStr, {
    x: 0,
    y: pageH,
    color: fillColor,
    ...(borderColor ? { borderColor, borderWidth } : {}),
  });
}

// SSM registration as printed by SSM itself: new 12-digit number, old number in brackets.
// Only the two Helvetica invoice masters are patched; the quotation template keeps
// its approved artwork (its subset font may not contain the new digits).
const SSM_MASTER_LITERAL = '(001759062-V)';
export const SSM_REGISTRATION_TEXT = '200803075852 (001759062-V)';

export function withCurrentSsmRegistration(header: string, masterName: string): string {
  if (header.split(SSM_MASTER_LITERAL).length !== 2)
    throw new Error(`${masterName} SSM registration text changed.`);
  // Brackets are escaped so the PDF string literal stays well-formed.
  return header.replace(SSM_MASTER_LITERAL, `(${SSM_REGISTRATION_TEXT.replace(/[()\\]/g, '\\$&')})`);
}

function stripTemplateStreamToBrandHeader(rawStream: string): string {
  const dividerMarker = '42.5 713.8898 m 552.8 713.8898 l S';
  const regMarker = '(001759062-V) Tj T* ET';
  const regEnd = rawStream.indexOf(regMarker);
  const divIdx = rawStream.indexOf(dividerMarker);
  if (regEnd !== -1 && divIdx !== -1) {
    const headerPart = rawStream.slice(0, regEnd + regMarker.length);
    return `${headerPart}\n.6 .439216 .117647 RG\n1.1 w\nn ${dividerMarker}\n`;
  }
  return rawStream;
}

function drawMasterRightText(
  page: PDFPage,
  text: string,
  rightX: number,
  y: number,
  font: PDFFont,
  size: number,
  color: ReturnType<typeof rgb>
): void {
  const safe = sanitizePdfText(text);
  const width = font.widthOfTextAtSize(safe, size);
  page.drawText(safe, {
    x: rightX - width,
    y,
    font,
    size,
    color,
  });
}

function resolveDocumentType(
  order: Record<string, any>,
  isFinal: boolean,
  docTypeOverride?: ServerPdfDocumentType
): ServerPdfDocumentType {
  if (docTypeOverride) return docTypeOverride;
  const status = String(order.status || '').toLowerCase().trim();
  const inv = String(order.invoiceNo || '').trim();
  if (
    !isFinal ||
    (!Number(order.totalAmount) && inv.startsWith('QT')) ||
    ['pending', 'rejected', 'cancelled'].includes(status)
  ) {
    return 'quotation';
  }
  return 'invoice';
}

interface TableRowItem {
  dateText: string;
  descriptionTitle: string;
  descriptionLines: string[];
  mealText: string;
  paxText: string;
  rateText: string;
  amountText: string;
  rowHeight: number;
  /** Individual invoice only: the menu split into dishes, printed one per line. */
  menuItems?: string[];
}

/**
 * Split a menu string into dishes for a one-per-line list. Commas, semicolons,
 * line breaks and the " | " section separator end an item, except inside
 * brackets, so "Nasi Lemak (sambal, telur)" stays one dish.
 */
export function splitMenuItems(menu: string): string[] {
  const items: string[] = [];
  let depth = 0, current = '';
  const push = () => { const item = current.replace(/\s+/g, ' ').trim(); if (item) items.push(item); current = ''; };
  for (const ch of String(menu ?? '')) {
    if (ch === '(' || ch === '[') depth++;
    else if ((ch === ')' || ch === ']') && depth > 0) depth--;
    if (depth === 0 && (ch === ',' || ch === ';' || ch === '\n' || ch === '|')) { push(); continue; }
    current += ch;
  }
  push();
  return items;
}

const C_ESPRESSO = rgb(0.160784, 0.101961, 0.090196);
const C_MUTED_DARK = rgb(0.137255, 0.109804, 0.098039);
const C_GOLD_LABEL = rgb(0.6, 0.439216, 0.117647);
const C_GOLD_RULE = rgb(0.886275, 0.843137, 0.760784);
const C_CARD_CREAM = rgb(0.976471, 0.960784, 0.929412);
const C_ROW_CREAM = rgb(0.984314, 0.976471, 0.960784);
const C_WHITE = rgb(1, 1, 1);
const C_FOOTER_GRAY = rgb(0.423529, 0.4, 0.376471);
const C_TOTAL_RULE = rgb(0.85098, 0.784314, 0.72549);

function drawHeaderMetaRight(
  page: PDFPage,
  docType: ServerPdfDocumentType,
  lang: 'en' | 'bm',
  docNumber: string,
  docDate: string,
  fonts: { regular: PDFFont; bold: PDFFont }
): void {
  const title =
    docType === 'quotation'
      ? lang === 'en'
        ? 'QUOTATION'
        : 'SEBUT HARGA'
      : lang === 'en'
        ? 'INVOICE'
        : 'INVOIS';

  drawMasterRightText(page, title, 542.8, 787.89, fonts.bold, 16, C_ESPRESSO);

  const numLabel =
    docType === 'quotation'
      ? lang === 'en'
        ? 'Quotation No.:'
        : 'No. Sebut Harga:'
      : lang === 'en'
        ? 'Invoice No.:'
        : 'No. Invois:';

  const ruleStartX = Math.min(480, 542.8 - Math.max(66, fonts.bold.widthOfTextAtSize(sanitizePdfText(docNumber), 8.2) + 6));
  drawMasterRightText(page, numLabel, ruleStartX - 4, 769.79, fonts.regular, 7.6, C_ESPRESSO);
  page.drawLine({
    start: { x: ruleStartX, y: 766.39 },
    end: { x: 542.8, y: 766.39 },
    thickness: 0.55,
    color: C_GOLD_RULE,
  });
  let numFontSize = 8.2;
  const maxNumWidth = 542.8 - ruleStartX - 2;
  while (numFontSize > 6.5 && fonts.bold.widthOfTextAtSize(sanitizePdfText(docNumber), numFontSize) > maxNumWidth) {
    numFontSize -= 0.3;
  }
  drawMasterRightText(page, docNumber, 542.0, 769.2, fonts.bold, numFontSize, C_ESPRESSO);

  const dateLabel = lang === 'en' ? 'Date:' : 'Tarikh:';
  drawMasterRightText(page, dateLabel, 493, 754.29, fonts.regular, 7.6, C_ESPRESSO);
  page.drawLine({
    start: { x: 497, y: 751.09 },
    end: { x: 542.8, y: 751.09 },
    thickness: 0.55,
    color: C_GOLD_RULE,
  });
  drawMasterRightText(page, docDate, 542.0, 753.7, fonts.bold, 7.8, C_ESPRESSO);
}

function drawTableHeaderBar(
  page: PDFPage,
  topY: number,
  lang: 'en' | 'bm',
  boldFont: PDFFont
): void {
  const bottomY = topY - 25;
  drawRoundedRectPath(page, 42.5, bottomY, 510.3, 25, 4, C_ESPRESSO);
  const labelY = bottomY + 8.3;
  const headers =
    lang === 'en'
      ? {
          date: 'DATE',
          menu: 'DESCRIPTION / MENU',
          meal: 'MEAL',
          pax: 'PAX',
          rate: 'RM/PAX',
          total: 'AMOUNT (RM)',
        }
      : {
          date: 'TARIKH',
          menu: 'MENU / PERIHAL',
          meal: 'HIDANGAN',
          pax: 'PAX',
          rate: 'RM/PAX',
          total: 'JUMLAH (RM)',
        };
  page.drawText(headers.date, { x: 52.5, y: labelY, font: boldFont, size: 7.3, color: C_WHITE });
  page.drawText(headers.menu, { x: 115.5, y: labelY, font: boldFont, size: 7.3, color: C_WHITE });
  page.drawText(headers.meal, { x: 320.5, y: labelY, font: boldFont, size: 7.3, color: C_WHITE });
  page.drawText(headers.pax, { x: 406.5, y: labelY, font: boldFont, size: 7.3, color: C_WHITE });
  page.drawText(headers.rate, { x: 450.5, y: labelY, font: boldFont, size: 7.3, color: C_WHITE });
  drawMasterRightText(page, headers.total, 545, labelY, boldFont, 7.3, C_WHITE);
}

function drawTableRowBand(
  page: PDFPage,
  row: TableRowItem | null,
  topY: number,
  rowHeight: number,
  index: number,
  fonts: { regular: PDFFont; bold: PDFFont; oblique: PDFFont },
  isQuoteOrPending: boolean
): void {
  const bottomY = topY - rowHeight;
  const bg = index % 2 === 0 ? C_ROW_CREAM : C_WHITE;
  page.drawRectangle({
    x: 42.5,
    y: bottomY,
    width: 510.3,
    height: rowHeight,
    color: bg,
  });
  page.drawLine({
    start: { x: 42.5, y: bottomY },
    end: { x: 552.8, y: bottomY },
    thickness: 0.5,
    color: C_GOLD_RULE,
  });

  if (!row) return;

  const firstBaselineY = topY - 11.2;
  if (row.dateText) {
    page.drawText(sanitizePdfText(row.dateText), {
      x: 52.5,
      y: firstBaselineY,
      font: fonts.regular,
      size: 7.8,
      color: C_ESPRESSO,
    });
  }

  page.drawText(sanitizePdfText(row.descriptionTitle), {
    x: 115.5,
    y: firstBaselineY,
    font: fonts.bold,
    size: 8.1,
    color: C_ESPRESSO,
  });

  row.descriptionLines.forEach((line, idx) => {
    page.drawText(sanitizePdfText(line), {
      x: 115.5,
      y: firstBaselineY - 10.2 * (idx + 1),
      font: fonts.regular,
      size: 7.4,
      color: C_FOOTER_GRAY,
    });
  });

  if (row.mealText) {
    const mealLines = wrapPdfText(row.mealText, fonts.regular, 7.8, 76);
    mealLines.slice(0, 2).forEach((line, idx) => {
      page.drawText(line, {
        x: 320.5,
        y: firstBaselineY - idx * 9.5,
        font: fonts.regular,
        size: 7.8,
        color: C_ESPRESSO,
      });
    });
  }

  page.drawText(sanitizePdfText(row.paxText), {
    x: 408.5,
    y: firstBaselineY,
    font: fonts.regular,
    size: 8.0,
    color: C_ESPRESSO,
  });

  if (row.rateText) {
    page.drawText(sanitizePdfText(row.rateText), {
      x: 452.0,
      y: firstBaselineY,
      font: isQuoteOrPending ? fonts.oblique : fonts.regular,
      size: isQuoteOrPending ? 7.4 : 8.0,
      color: isQuoteOrPending ? C_GOLD_LABEL : C_ESPRESSO,
    });
  }

  drawMasterRightText(
    page,
    row.amountText,
    545.0,
    firstBaselineY,
    isQuoteOrPending ? fonts.oblique : fonts.bold,
    isQuoteOrPending ? 7.5 : 8.2,
    isQuoteOrPending ? C_GOLD_LABEL : C_ESPRESSO
  );
}

function drawFooterBar(
  pdfDoc: PDFDocument,
  page: PDFPage,
  pageNumber: number,
  totalPages: number,
  lang: 'en' | 'bm',
  regularFont: PDFFont
): void {
  page.drawLine({
    start: { x: 42.5, y: 45.99 },
    end: { x: 552.8, y: 45.99 },
    thickness: 0.6,
    color: C_GOLD_RULE,
  });

  const phoneText = INVOICE_CONTACT.phone;
  const sepText = '   |   ';
  const emailText = INVOICE_CONTACT.email;
  page.drawText(`${phoneText}${sepText}${emailText}`, {
    x: 42.5,
    y: 31.39,
    font: regularFont,
    size: 7.4,
    color: C_FOOTER_GRAY,
  });

  const phoneW = regularFont.widthOfTextAtSize(phoneText, 7.4);
  const sepW = regularFont.widthOfTextAtSize(sepText, 7.4);
  const emailW = regularFont.widthOfTextAtSize(emailText, 7.4);
  addPageLink(pdfDoc, page, 42.5, 27, phoneW, 12, INVOICE_CONTACT.whatsapp);
  addPageLink(pdfDoc, page, 42.5 + phoneW + sepW, 27, emailW, 12, `mailto:${INVOICE_CONTACT.email}`);

  const pageLabel =
    lang === 'en' ? `Page ${pageNumber} / ${totalPages}` : `Halaman ${pageNumber} / ${totalPages}`;
  drawMasterRightText(page, pageLabel, 552.8, 31.39, regularFont, 7.4, C_FOOTER_GRAY);
}

function drawFooterNotice(
  page: PDFPage,
  docType: ServerPdfDocumentType,
  lang: 'en' | 'bm',
  font: PDFFont
): void {
  const notice =
    docType === 'invoice'
      ? 'This is a computer-generated invoice. No company stamp is required.'
      : lang === 'bm'
        ? 'Ini adalah sebut harga janaan komputer. Tiada cop syarikat diperlukan.'
        : 'This is a computer-generated quotation. No company stamp is required.';
  const noticeWidth = font.widthOfTextAtSize(notice, 8.5);
  page.drawText(notice, {
    x: (page.getWidth() - noticeWidth) / 2,
    y: 53.8898,
    font,
    size: 8.5,
    color: rgb(0.4, 0.4, 0.4),
  });
}


/** Approved individual invoice. Financial pages and PIC
 * pages share the same document identity; page 2 is always the PIC page.
 * The original master artwork is embedded as clipped vector regions, not
 * substituted with a raster recreation or a fixed-row form.
 */
async function renderRefinedIndividualInvoice(
  order: Record<string, any>,
  lang: 'bm' | 'en',
  info: {
    docNumber: string; docDate: string; eventDateText: string; recipient: string;
    address: string; subject: string; quantity: number; location: string;
    rows: TableRowItem[]; total: number; paxCard?: string;
    /** Delivery and service charges, listed beside the total instead of as table rows (Isu 6). */
    charges?: { label: string; amount: number }[];
    /** Sum of the meal rows ("Jumlah"); given for final invoices, whose lines are checked against the total. */
    subtotal?: number;
  }
): Promise<Buffer> {
  const bytes = loadAssetBuffer('Wawasan_Master_Individu_Refined_Final.pdf');
  if (!bytes) throw new Error('Approved refined individual invoice master is missing.');
  const master = await PDFDocument.load(bytes);
  const source = master.getPage(0), { width: W, height: H } = source.getSize();
  if (Math.abs(W - 595.28) > 0.1 || Math.abs(H - 841.89) > 0.1)
    throw new Error('Unexpected refined individual master size.');

  // Remove only the four static metadata text operands from the header
  // stream, preserving the original batik, logo, Uncial title and address.
  const contents = source.node.Contents();
  const refs = contents instanceof PDFArray ? contents.asArray() : [];
  const first = master.context.lookup(refs[0]);
  if (!(first instanceof PDFRawStream)) throw new Error('Unexpected refined master header stream.');
  let header = Buffer.from(decodePDFRawStream(first).decode()).toString('latin1');
  for (const literal of ['(INVOIS)Tj', '(No. Invois:)Tj', '(Tarikh:)Tj', '(SUBJECT:)Tj']) {
    if (header.split(literal).length !== 2) throw new Error('Refined master metadata changed: ' + literal);
    header = header.replace(literal, '()Tj');
  }
  header = withCurrentSsmRegistration(header, 'Refined individual master');
  source.node.set(master.context.obj('Contents'), master.context.obj([
    master.context.register(master.context.flateStream(header)), ...refs.slice(1),
  ]));

  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const italic = await pdf.embedFont(StandardFonts.HelveticaOblique);
  const box = (left: number, top: number, right: number, bottom: number) =>
    ({ left, bottom: H - bottom, right, top: H - top });
  const [brand, signature, footer] = await pdf.embedPages(
    [source, source, source],
    [box(0, 0, W, 112), box(400, 476, 559, 579), box(0, 768, W, 818)]
  );
  const gold = rgb(.65098, .486275, .117647);
  const border = rgb(.760784, .541176, .098039);
  const brown = rgb(.443137, .298039, .047059);
  const cream = rgb(.980392, .976471, .964706);
  const ink = rgb(.129412, .109804, .086275);
  const rule = rgb(.866667, .835294, .780392);
  const en = lang === 'en';
  const t = (bm: string, english: string) => en ? english : bm;
  const text = (p: PDFPage, value: string, x: number, baseline: number,
    font = regular, size = 9, color = ink) =>
    p.drawText(sanitizePdfText(value), { x, y: H - baseline, font, size, color });
  const right = (p: PDFPage, value: string, x: number, y: number,
    font = regular, size = 9, color = ink) =>
    text(p, value, x - font.widthOfTextAtSize(sanitizePdfText(value), size), y, font, size, color);
  // Bold summary text shrinks in 0.1pt steps to fit its cell, never below 7pt;
  // text that still does not fit is refused rather than drawn over the next cell.
  const fitted = (value: string, start: number, maxWidth: number) => {
    const safe = sanitizePdfText(value);
    for (let tenths = Math.round(start*10); tenths >= 70; tenths--)
      if (bold.widthOfTextAtSize(safe, tenths/10) <= maxWidth) return tenths/10;
    throw new Error('Invoice summary text is too long.');
  };
  const centered = (p: PDFPage, value: string, x: number, y: number, size = 9) =>
    text(p, value, x - bold.widthOfTextAtSize(value, size) / 2, y, bold, size, C_WHITE);
  const lines = (value: unknown, font: PDFFont, size: number, w: number) =>
    wrapPdfText(String(value ?? '-'), font, size, w);
  const line = (p: PDFPage, x: number, top: number, bottom: number) =>
    p.drawLine({ start: { x, y: H - top }, end: { x, y: H - bottom }, thickness: .55, color: rule });
  const rect = (p: PDFPage, x: number, y: number, w: number, h: number,
    fill: ReturnType<typeof rgb>, stroke?: ReturnType<typeof rgb>) =>
    p.drawRectangle({ x, y: H-y-h, width:w, height:h, color:fill,
      ...(stroke ? {borderColor:stroke, borderWidth:.55} : {}) });
  const card = (p: PDFPage, x: number, y: number, w: number, h: number, label: string, values: string[]) => {
    drawRoundedRectPath(p, x, H-y-h, w, h, 4, cream, border, .7);
    text(p, label, x+13, y+14, bold, 8.5, gold);
    values.forEach((value, i) => text(p, value, x+13, y+29+i*12, i===0?bold:regular, 9));
  };
  const basePage = () => {
    const p = pdf.addPage([W,H]);
    p.drawPage(brand, { x:0, y:H-112 });
    right(p, t('INVOIS','INVOICE'), 559, 56, bold, 24, gold);
    const metadata = [[t('No. Invois:', 'Invoice No.:'), info.docNumber],
      [t('Tarikh:', 'Date:'), info.docDate], ['SUBJECT:', info.subject]];
    metadata.forEach(([label, value], i) => {
      text(p,label,416,68+i*12,regular,8.6);
      let size = 9;
      while (size > 6 && bold.widthOfTextAtSize(sanitizePdfText(value),size) > 86) size -= .25;
      if (bold.widthOfTextAtSize(sanitizePdfText(value),size) > 86)
        throw new Error('Invoice header value is too long.');
      text(p,value,473,68+i*12,bold,size);
    });
    p.drawPage(footer, {x:0,y:H-818});
    addPageLink(pdf,p,112,H-100,190,58,INVOICE_CONTACT.maps);
    return p;
  };
  const recipient = [...lines(info.recipient,bold,9,497),...lines(info.address,regular,9,497)];
  const event = lines(info.eventDateText,bold,9,324);
  const pax = lines(info.paxCard || String(info.quantity || '-'),bold,9,133);
  const location = lines(info.location,bold,9,324);
  const mealNames = lines(info.rows.filter(row => row.mealText !== '-').map(row=>row.mealText).join(', '),bold,9,133);
  const recH = Math.max(47, 32 + (recipient.length-1)*12);
  const eventH = Math.max(38,32 + (Math.max(event.length,pax.length)-1)*12);
  const locH = Math.max(40,32 + (Math.max(location.length,mealNames.length)-1)*12);
  const firstTableTop = 119+recH+7+eventH+6+locH+12;
  const bank = getBankDetails();
  const bankValues = [bank.bankAccountName,bank.bankName,bank.bankAccountNumber];
  // Bank details (Isu 6, owner 2026-12-18): plain text on the left, no box; the
  // signature stands beside them at full size. Labels at x 37, values at x 105.
  const BANK_VX = 105, BANK_VALUE_W = 219;
  const bankLines = bankValues.map(value=>lines(value,bold,9,BANK_VALUE_W));
  // Heading (16), labels from 32 at 14pt per line, then the italic note 8pt above the block end.
  const bankH = 28+bankLines.reduce((sum,v)=>sum+v.length*14,0)+20;
  const amountLabel = 'RINGGIT MALAYSIA :';
  const words = (en?enWords(info.total):bmWords(info.total)).toUpperCase()+t(' SAHAJA.',' ONLY.');
  const wordsX = 37+bold.widthOfTextAtSize(amountLabel,9)+5;
  // First line begins immediately after the label. Further lines use the same
  // width, guaranteeing that no currency words are clipped or dropped.
  const wordLines = lines(words,bold,9,559-wordsX);
  const noteLines = lines(INVOICE_BUSINESS.pricingNote[lang],italic,8.5,522);
  // Exactly what the closing block draws below the last row: the "Jumlah" line
  // and one line per charge (20 each, only when there are charges), total bar and
  // gap to the amount in words (43), words, note and its gap (8), then the bank
  // text and the full-size signature side by side (the taller of the two). The
  // signature ink ends 7pt above its 103pt box.
  const SIGNATURE_H = 103;
  const charges = info.charges ?? [];
  const chargeH = charges.length ? (charges.length+1)*20 : 0;
  const closingH = Math.max(bankH,SIGNATURE_H);
  const summaryH = chargeH+43+wordLines.length*12+noteLines.length*11+8+closingH;
  // The closing block may end where the footer artwork begins (y 768, its ink
  // starts at 774), leaving at least 13pt between signature and footer text.
  const SUMMARY_BOTTOM = 768;
  const rowBottomLimit = SUMMARY_BOTTOM-summaryH;
  if (firstTableTop+24+23 > rowBottomLimit)
    throw new Error('Billing details exceed available first-page invoice space.');
  const drawTableHeader = (p:PDFPage,y:number) => {
    rect(p,36,y,523,24,brown);
    line(p,290,y,y+24);line(p,344,y,y+24);line(p,452,y,y+24);
    centered(p,t('MAKLUMAT','DETAILS'),163,y+15);
    centered(p,'PAX',317,y+15);
    centered(p,t('HARGA / PAX (RM)','PRICE / PAX (RM)'),398,y+15);
    centered(p,t('JUMLAH (RM)','AMOUNT (RM)'),505.5,y+15);
  };
  const firstPage = basePage();
  let y = 119;
  card(firstPage,36,y,523,recH,t('KEPADA','BILL TO'),recipient);
  y += recH+7;
  card(firstPage,36,y,350,eventH,t('TARIKH ACARA','EVENT DATE'),event);
  card(firstPage,400,y,159,eventH,t('BILANGAN PAX','NUMBER OF PAX'),pax);
  y += eventH+6;
  card(firstPage,36,y,350,locH,t('LOKASI ACARA','EVENT LOCATION'),location);
  card(firstPage,400,y,159,locH,t('JENIS HIDANGAN','MEAL TYPE'),mealNames);
  let p = firstPage, cursor = firstTableTop+24, tableTop = firstTableTop;
  // Alternate meal rows: the original cream and a slightly darker tone.
  const creamDim = rgb(.952941,.937255,.905882);
  // The table outline: brown, as thin as the inner rules (0.55).
  const outline = () => p.drawRectangle({x:36,y:H-cursor,width:523,height:cursor-tableTop,borderColor:brown,borderWidth:.55});
  drawTableHeader(p,firstTableTop);
  const CONTINUATION_TOP = 173;
  // Rows may use the whole page down to the footer. Space for the total, words,
  // bank box and signature is reserved only where they are actually drawn.
  const PAGE_ROW_LIMIT = 755;
  const newFinancialPage = () => {
    outline();
    p = basePage();
    text(p,t('SAMBUNGAN INVOIS','INVOICE CONTINUATION'),36,136,bold,10,gold);
    tableTop = 149;
    drawTableHeader(p,149);cursor=CONTINUATION_TOP;
  };
  // Dishes print one per line ("- Nasi Minyak"); a long dish wraps under its own text.
  const DESC_X = 44, ITEM_INDENT = 9, DESC_W = 240;
  const rowLines = info.rows.map(row => [
    ...lines(row.descriptionTitle,bold,9,DESC_W).map(value=>({value, font:bold, x:DESC_X})),
    ...(row.menuItems
      ? row.menuItems.flatMap(item => lines(item,regular,9,DESC_W-ITEM_INDENT).map((value,i) =>
          ({value: i === 0 ? '- '+value : value, font:regular, x: i === 0 ? DESC_X : DESC_X+ITEM_INDENT})))
      : row.descriptionLines.flatMap(value=>lines(value,regular,9,DESC_W)).map(value=>({value,font:regular,x:DESC_X}))),
  ]);
  const rowHeight = (lineCount:number) => Math.max(23,10+lineCount*12);
  const remainingHeight = (rowIndex:number, offset:number) =>
    rowLines.slice(rowIndex).reduce((sum,all,i)=>sum+rowHeight(i===0?all.length-offset+(offset>0?1:0):all.length),0);
  info.rows.forEach((row,rowIndex) => {
    const all = rowLines[rowIndex];
    const isLastRow = rowIndex === info.rows.length-1;
    let offset = 0;
    do {
      const freshPage = cursor === CONTINUATION_TOP;
      // Everything left, plus the closing summary, fits on this page.
      const finishesHere = cursor + remainingHeight(rowIndex,offset) <= rowBottomLimit;
      const limit = finishesHere ? rowBottomLimit : PAGE_ROW_LIMIT;
      // A row carried over from the previous page repeats its title, marked "(sambungan)".
      const continued = offset > 0;
      const marker = continued
        ? [{value: `${row.descriptionTitle} ${t('(sambungan)','(continued)')}`, font: bold, x: DESC_X}]
        : [];
      let maxLines = Math.floor((limit-cursor-10)/12) - marker.length;
      const left = all.length-offset;
      // When the summary must move on, keep at least one line of the final row
      // with it so the grand total never stands alone under an empty table.
      if (!finishesHere && isLastRow && maxLines >= left) maxLines = left-1;
      const body = all.slice(offset,offset+Math.max(0,maxLines));
      const chunk = [...marker, ...body];
      const h = rowHeight(chunk.length);
      if (maxLines < 1 || cursor+h > limit) {
        if (freshPage) throw new Error('Invoice row cannot be placed on a continuation page.');
        newFinancialPage(); continue;
      }
      rect(p,36,cursor,523,h,rowIndex%2?creamDim:cream,rule);
      line(p,290,cursor,cursor+h);line(p,344,cursor,cursor+h);line(p,452,cursor,cursor+h);
      chunk.forEach(({value,font,x},i)=>text(p,value,x,cursor+14+i*12,font,9));
      if (offset===0) {
        right(p,row.paxText,317+bold.widthOfTextAtSize(sanitizePdfText(row.paxText),9)/2,cursor+14,bold,9);
        right(p,row.rateText,444,cursor+14,bold,9);
        right(p,row.amountText,551,cursor+14,bold,9);
      }
      cursor+=h;offset+=body.length;
      // More of this row remains: it continues at the top of a new page.
      if (offset<all.length) newFinancialPage();
    } while(offset<all.length);
  });
  // Rows end where the closing summary still fits.
  if (cursor > rowBottomLimit) throw new Error('Invoice summary cannot be placed after the final row.');
  // The total follows the final actual row; no padded blank rows.
  if (!charges.length) {
    outline();
    rect(p,36,cursor,523,29,brown);
    line(p,452,cursor,cursor+29);
    const label = t('JUMLAH KESELURUHAN','GRAND TOTAL');
    text(p,label,48,cursor+18,bold,fitted(label,9.5,392),C_WHITE);
  } else {
    // With charges: "Jumlah" (the food), each charge and a shortened grand total
    // bar sit under the right of the table (x 344-559). Table and charge box are
    // one outline; the rule between the last row and "Jumlah" stays thin.
    // "Jumlah" is the sum of the meal rows above it, never derived from the total.
    if (info.subtotal === undefined) throw new Error('Invoice subtotal is required when charges are listed.');
    const tableBottom = cursor;
    const summaryLines: [string,number][] = [[t('Jumlah','Total'),info.subtotal], ...charges.map(c=>[c.label,c.amount] as [string,number])];
    for (const [label,amount] of summaryLines) {
      rect(p,344,cursor,215,20,cream,rule); line(p,452,cursor,cursor+20);
      text(p,label,352,cursor+13,bold,fitted(label,8.8,92));
      const value = 'RM '+amount.toFixed(2);
      right(p,value,551,cursor+13,bold,fitted(value,9,91));
      cursor+=20;
    }
    p.drawSvgPath(`M 36 ${tableTop-H} L 559 ${tableTop-H} L 559 ${cursor-H} L 344 ${cursor-H} L 344 ${tableBottom-H} L 36 ${tableBottom-H} Z`,
      {x:0,y:0,borderColor:brown,borderWidth:.55});
    rect(p,344,cursor,215,29,brown);
    line(p,452,cursor,cursor+29);
    const label = t('JUMLAH KESELURUHAN','GRAND TOTAL');
    text(p,label,352,cursor+18,bold,fitted(label,9.5,92),C_WHITE);
  }
  const grandTotalText = 'RM '+info.total.toFixed(2);
  right(p,grandTotalText,550,cursor+18,bold,fitted(grandTotalText,10,90),C_WHITE);
  cursor+=43;
  text(p,amountLabel,37,cursor,bold,9);
  wordLines.forEach((value,i)=>text(p,value,wordsX,cursor+i*12,bold,9));
  cursor+=wordLines.length*12;
  noteLines.forEach((value,i)=>text(p,value,37,cursor+i*11,italic,8.5));
  cursor+=noteLines.length*11+8;
  text(p,t('MAKLUMAT AKAUN BANK','BANK ACCOUNT DETAILS'),37,cursor+16,bold,9.2,gold);
  const bankLabels=[t('Nama Akaun','Account Name'),'Bank',t('No. Akaun','Account No.')];
  let bankY = cursor+32;
  bankLabels.forEach((label,i)=>{
    text(p,label,37,bankY,regular,8.5);
    bankLines[i].forEach((value,j)=>text(p,value,BANK_VX,bankY+j*14,bold,9));
    bankY += bankLines[i].length*14;
  });
  text(p,t('* Sila nyatakan No. Invois sebagai rujukan pembayaran.','* Please quote the invoice number as payment reference.'),37,cursor+bankH-8,italic,7.8);
  // The original signature, full size, once, beside the bank details.
  p.drawPage(signature,{x:400,y:H-cursor-SIGNATURE_H});
  cursor+=closingH;

  // PIC details follow the financial pages: page 2 for a one-page invoice,
  // after the signature page when the table continues.
  const picPage = basePage();

  // PIC and administration fields never appear on the financial first page.
  const fields = [
    [t('Pegawai / PIC','Contact / PIC'),order.name||order.customerName||order.picName||order.pocName||order.contactName],
    [t('No. Telefon','Telephone'),order.contact||order.phone||order.picPhone||order.pocPhone||order.contactNumber],
    [t('Jabatan','Department'),order.department||order.division],
    ['ATTN',order.attn],
    [t('Emel','Email'),order.email||order.customerEmail||order.picEmail||order.pocEmail],
    [t('Catatan','Notes'),order.notes],
  ];
  let detail = picPage, detailY = 151;
  const detailHeading = (page:PDFPage) =>
    text(page,t('MAKLUMAT TAMBAHAN / PIC','ADDITIONAL INFORMATION / PIC'),36,136,bold,12,gold);
  detailHeading(detail);
  for (const [label, raw] of fields) {
    const values = lines(raw||'-',regular,10,497);
    let offset=0;
    while(offset<values.length) {
      const n=Math.floor((744-detailY-34)/13);
      if(n<1){detail=basePage();detailHeading(detail);detailY=151;continue;}
      const chunk=values.slice(offset,offset+n), h=34+chunk.length*13;
      drawRoundedRectPath(detail,36,H-detailY-h,523,h,4,cream,border,.7);
      text(detail,String(label),49,detailY+15,bold,9,gold);
      chunk.forEach((v,i)=>text(detail,v,49,detailY+30+i*13,regular,10));
      offset+=chunk.length;detailY+=h+7;
    }
  }
  const pages=pdf.getPages();
  pages.forEach((page,i)=>right(page,t('Halaman','Page')+' '+(i+1)+' / '+pages.length,559,831,regular,7.5));
  return Buffer.from(await pdf.save());
}

export async function generateServerInvoicePdf(
  order: Record<string, any>,
  isFinal: boolean,
  docTypeOverride?: ServerPdfDocumentType
): Promise<Buffer> {
  const lang: 'en' | 'bm' = order.lang === 'en' ? 'en' : 'bm';
  const docType = resolveDocumentType(order, isFinal, docTypeOverride);
  if (docType === 'invoice' && order.invoiceDocumentId) {
    return readIssuedDocument(order.invoiceDocumentId, String(order.invoiceNo || order.officialInvoiceNo));
  }
  const isMonetaryFinal = isFinal && docType !== 'quotation';
  // All invoices use the single approved individual master. Only quotations retain their separate design.
  const refined = docType === 'invoice';
  const { bankName, bankAccountName, bankAccountNumber } = getBankDetails();

  const pdfDoc = refined ? await PDFDocument.create() : await PDFDocument.load(getMasterTemplateBytes());
  // Before any page is copied, so continuation pages start clean as well.
  if (!refined) removeFormFields(pdfDoc);

  const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const helveticaBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const helveticaOblique = await pdfDoc.embedFont(StandardFonts.HelveticaOblique);

  const docNumber =
    docType === 'quotation'
      ? String(order.quoteNo || order.invoiceNo || (lang === 'en' ? 'QUOTATION' : 'SEBUT HARGA'))
      : String(order.invoiceNo || order.officialInvoiceNo || (isFinal ? 'PENDING' : lang === 'en' ? 'QUOTATION' : 'SEBUT HARGA'));

  const docDate = isMonetaryFinal && (order.billedAt || order.approvedAt || order.issuedAt)
    ? formatDate(String(order.billedAt || order.approvedAt || order.issuedAt))
    : formatDate(new Date().toISOString());
  const eventDateText = formatDate(order.eventDate || order.date || order.dateTime);

  const recipientPrimary = String(
    order.to || order.company || order.name || (lang === 'en' ? 'Valued Customer' : 'Pelanggan Dihormati')
  );
  const rawDept = String(order.department || order.division || '').trim();
  const rawBilling = String(order.billingAddress || '').trim();
  const rawAttn = String(order.attn || '').trim();

  const billParts: string[] = [recipientPrimary];
  if (rawDept && rawDept.toLowerCase() !== recipientPrimary.toLowerCase()) {
    billParts.push(rawDept);
  }
  if (rawBilling && rawBilling.toLowerCase() !== recipientPrimary.toLowerCase()) {
    billParts.push(rawBilling);
  }
  if (rawAttn && rawAttn.toLowerCase() !== recipientPrimary.toLowerCase()) {
    billParts.push(`Attn: ${rawAttn}`);
  }

  const billLines: string[] = [];
  billParts.forEach((part, idx) => {
    const f = idx === 0 ? helveticaBold : helvetica;
    const sz = idx === 0 ? 8.6 : 8.1;
    billLines.push(...wrapPdfText(part, f, sz, 322));
  });

  const extraBillLines = Math.max(0, billLines.length - 3);
  const extraBillH = extraBillLines * 13;

  const locationVal = String(
    order.location ||
      (lang === 'en'
        ? 'Restoran Wawasan (Dine-in / Pickup)'
        : 'Restoran Wawasan (Makan di Restoran / Ambil Sendiri)')
  );
  const locationLines = wrapPdfText(locationVal, helveticaBold, 8.2, 508);
  const extraLocLines = Math.max(0, locationLines.length - 1);
  const extraLocH = extraLocLines * 12.5;
  const totalUpperShift = extraBillH + extraLocH;

  const verifiedCode = getVerifiedOrderCompanyCode({
    to: String(order.to || order.company || ''),
    company: String(order.company || ''),
    companyCode: typeof order.companyCode === 'string' ? order.companyCode : undefined,
  });
  const subjectCode = verifiedCode || '-';

  const quantity = Number(order.quantity || order.guests || order.pax || 0);
  const meals: string[] =
    Array.isArray(order.meals) && order.meals.length > 0
      ? order.meals
      : order.meals
        ? [String(order.meals)]
        : ['default'];
  const prices: Record<string, number> = order.prices || {};

  const dishList = Array.isArray(order.dishes)
    ? order.dishes
        .map((d: any) =>
          typeof d === 'string'
            ? d
            : lang === 'bm'
              ? d?.nameBm || d?.nameEn || ''
              : d?.nameEn || d?.nameBm || ''
        )
        .filter(Boolean)
    : [];
  const rawMenu = String(order.menu || '').trim();
  const fullMenuText = rawMenu || (dishList.length > 0 ? dishList.join(', ') : '');

  // With a stored per-meal menu, every row prints only its own dishes; the
  // whole-order menu on the first row is the fallback for orders without one.
  const hasMenuByMeal = meals.some(meal => mealMenuFor(order.menuByMeal, meal));
  // Pax per meal (owner 2026-12-17, Isu 6 2026-12-18): each row is priced at its
  // own pax, shown in the PAX column; the card shows "5 / 10 / 8" when meals differ.
  const paxSummary = mealPaxSummary(order);
  let computedSubtotal = 0;
  const rows: TableRowItem[] = meals.map((meal, idx) => {
    const rawLabel = mealLabels[meal] || meal;
    const shortMeal =
      meal === 'default'
        ? lang === 'en'
          ? 'Catering'
          : 'Katering'
        : lang === 'en'
          ? rawLabel.split(' / ')[1] || rawLabel
          : rawLabel.split(' / ')[0] || rawLabel;

    const priceVal = Number(prices[meal] ?? prices['default'] ?? 0);
    const mealQty = meal === 'default' ? quantity : mealGuestCount(order, meal) ?? quantity;
    // Whole sen, exactly as the order's pricing computes it (price in sen x pax).
    const subtotal = Math.round(priceVal * 100) * mealQty / 100;
    if (isMonetaryFinal) computedSubtotal += subtotal;

    let descLines: string[] = [];
    // A meal's own menu (order.menuByMeal) wins; otherwise the first meal keeps
    // the whole order menu, exactly as a one-meal order always printed it.
    const mealMenuText = hasMenuByMeal
      ? mealMenuFor(order.menuByMeal, meal)
      : idx === 0 ? fullMenuText : '';
    const menuItems = refined && mealMenuText ? splitMenuItems(mealMenuText) : [];
    if (mealMenuText) {
      descLines = wrapPdfText(mealMenuText, helvetica, refined ? 9 : 7.4, refined ? 292 : 196);
    }
    const rowHeight = Math.max(23, 14 + descLines.length * 10.2);

    return {
      dateText: idx === 0 ? eventDateText : '',
      descriptionTitle:
        mealMenuText
          ? shortMeal
          : `${shortMeal}${order.preparationType === 'buffet' ? ' (Bufet)' : ''}`,
      descriptionLines: descLines,
      ...(menuItems.length > 1 ? { menuItems } : {}),
      mealText: shortMeal,
      paxText: String(mealQty || '-'),
      rateText: isMonetaryFinal && priceVal >= 0 ? priceVal.toFixed(2) : lang === 'bm' ? 'Menunggu' : 'Pending',
      amountText:
        isMonetaryFinal && priceVal >= 0
          ? subtotal.toFixed(2)
          : lang === 'bm'
            ? 'Sebut harga'
            : 'Quotation',
      rowHeight,
    };
  });

  if (isMonetaryFinal) {
    const deliveryCharge = Number(order.deliveryCharge ?? 0);
    if (Number.isFinite(deliveryCharge) && deliveryCharge > 0) {
      computedSubtotal += deliveryCharge;
      rows.push({
        dateText: '',
        descriptionTitle: lang === 'bm' ? 'Caj Penghantaran' : 'Delivery Charge',
        descriptionLines: [],
        mealText: '-',
        paxText: '-',
        rateText: '-',
        amountText: deliveryCharge.toFixed(2),
        rowHeight: 23,
      });
    }
    const serviceChargeAmount = Number(order.serviceChargeAmount ?? 0);
    if (Number.isFinite(serviceChargeAmount) && serviceChargeAmount > 0) {
      computedSubtotal += serviceChargeAmount;
      rows.push({
        dateText: '',
        descriptionTitle: lang === 'bm' ? 'Caj Perkhidmatan' : 'Service Charge',
        descriptionLines: [],
        mealText: '-',
        paxText: '-',
        rateText: '-',
        amountText: serviceChargeAmount.toFixed(2),
        rowHeight: 23,
      });
    }
  }

  let grandTotal = computedSubtotal;
  if (
    isMonetaryFinal &&
    order.totalAmount != null &&
    Number.isFinite(Number(order.totalAmount)) &&
    Number(order.totalAmount) >= 0
  ) {
    grandTotal = Math.round(Number(order.totalAmount) * 100) / 100;
  }

  if (refined) {
    // Charges sit beside the total, not in the table (Isu 6); quotations keep their rows.
    const mealRows = rows.filter(row => row.mealText !== '-');
    const chargeRows = rows.filter(row => row.mealText === '-');
    const charges = chargeRows.map(row => ({ label: row.descriptionTitle, amount: Number(row.amountText) }));
    let subtotal: number | undefined;
    if (isMonetaryFinal) {
      // A final invoice is issued only when its printed lines add up to the stored
      // total to the sen; otherwise its rows and its total would disagree.
      const cents = (value: number) => Math.round(value * 100);
      const mealCents = mealRows.map(row => Number(row.amountText));
      const subtotalCents = mealCents.every(Number.isFinite)
        ? mealCents.reduce((sum, value) => sum + cents(value), 0) : NaN;
      const linesCents = subtotalCents + charges.reduce((sum, c) => sum + cents(c.amount), 0);
      if (!Number.isFinite(linesCents) || linesCents !== cents(grandTotal))
        throw new InvoiceTotalMismatchError(linesCents, cents(grandTotal));
      subtotal = subtotalCents / 100;
    }
    return renderRefinedIndividualInvoice(order, lang, {
      docNumber, docDate, eventDateText, recipient: recipientPrimary, address: rawBilling,
      subject: subjectCode, quantity, paxCard: paxSummary, location: locationVal,
      rows: mealRows, total: grandTotal, charges,
      ...(subtotal !== undefined ? { subtotal } : {}),
    });
  }

  // Paginate rows across pages while keeping the final totals/payment/signature block intact.
  // Master summary block occupies y <= 435.89 on the final page, with ~75pt safe bottom slack
  // above the notice (y: 53.89) so 4-6 row single-page orders fit cleanly on Page 1.
  const page1TableTopY = 539.89 - totalUpperShift;
  const contTableTopY = 672.0;
  const finalPageMinRowBottom = 435.89;
  const maxShiftedFinalRowBottom = 360.89;
  const nonFinalMinRowBottom = 76.0;

  interface PagePlan {
    isFirst: boolean;
    isFinalSummary: boolean;
    summaryShift: number;
    tableHeaderTopY: number;
    tableTopY: number;
    rows: TableRowItem[];
  }

  const pagePlans: PagePlan[] = [];
  let cursor = 0;

  while (cursor < rows.length || pagePlans.length === 0) {
    const isFirst = pagePlans.length === 0;
    const headerTopY = isFirst ? page1TableTopY + 25 : contTableTopY + 25;
    const topY = isFirst ? page1TableTopY : contTableTopY;

    // Check if ALL remaining rows fit on this final summary page (within safe shift down to 360.89)
    const remainingHeight = rows
      .slice(cursor)
      .reduce((sum, r) => sum + r.rowHeight, 0);
    const tableEndY = topY - remainingHeight;

    if (tableEndY >= maxShiftedFinalRowBottom) {
      const summaryShift = tableEndY < finalPageMinRowBottom ? finalPageMinRowBottom - tableEndY : 0;
      pagePlans.push({
        isFirst,
        isFinalSummary: true,
        summaryShift,
        tableHeaderTopY: headerTopY,
        tableTopY: topY,
        rows: rows.slice(cursor),
      });
      cursor = rows.length;
    } else {
      // Fill up to nonFinalMinRowBottom on this continuation page
      let currentY = topY;
      const pageRows: TableRowItem[] = [];
      while (cursor < rows.length && currentY - rows[cursor].rowHeight >= nonFinalMinRowBottom) {
        pageRows.push(rows[cursor]);
        currentY -= rows[cursor].rowHeight;
        cursor++;
      }
      if (pageRows.length === 0 && cursor < rows.length) {
        pageRows.push(rows[cursor]);
        cursor++;
      }
      pagePlans.push({
        isFirst,
        isFinalSummary: false,
        summaryShift: 0,
        tableHeaderTopY: headerTopY,
        tableTopY: topY,
        rows: pageRows,
      });
      if (cursor >= rows.length) {
        // Remaining summary block needs its own clean final summary page
        pagePlans.push({
          isFirst: false,
          isFinalSummary: true,
          summaryShift: 0,
          tableHeaderTopY: contTableTopY + 25,
          tableTopY: contTableTopY,
          rows: [],
        });
      }
    }
  }

  // Clone template pages as needed BEFORE mutating page 0 streams so resources (/FormXob*, /fzImg0) remain intact
  const templatePage = pdfDoc.getPage(0);
  const templateContents = templatePage.node.Contents();
  const templateStreamRefs =
    templateContents instanceof PDFArray ? templateContents.asArray() : [templateContents];
  const rawStream1 =
    templateStreamRefs[1] && pdfDoc.context.lookup(templateStreamRefs[1]) instanceof PDFRawStream
      ? Buffer.from(
          decodePDFRawStream(pdfDoc.context.lookup(templateStreamRefs[1]) as PDFRawStream).decode()
        ).toString('latin1')
      : '';
  const strippedBrandHeaderStream = stripTemplateStreamToBrandHeader(rawStream1);
  const rawSignatureStream =
    templateStreamRefs[3] && pdfDoc.context.lookup(templateStreamRefs[3]) instanceof PDFRawStream
      ? Buffer.from(
          decodePDFRawStream(pdfDoc.context.lookup(templateStreamRefs[3]) as PDFRawStream).decode()
        ).toString('latin1')
      : '';

  for (let i = 1; i < pagePlans.length; i++) {
    const [copied] = await pdfDoc.copyPages(pdfDoc, [0]);
    pdfDoc.addPage(copied);
  }

  const totalPages = pagePlans.length;
  const picName = String(
    order.name || order.customerName || order.picName || order.pocName || order.contactName || '-'
  );
  const picPhone = String(
    order.contact || order.phone || order.picPhone || order.pocPhone || order.contactNumber || '-'
  );
  const picEmail = String(
    order.email || order.customerEmail || order.picEmail || order.pocEmail || '-'
  );

  for (let pIdx = 0; pIdx < totalPages; pIdx++) {
    const page = pdfDoc.getPage(pIdx);
    const plan = pagePlans[pIdx];

    // Rewrite page content array: keep Stream 0 (`q`), trimmed Stream 1 (Jawi+Logo+Address+GoldDivider),
    // Stream 2 (`Q`), and keep Stream 3 (`/fzImg0 Do` signature) + Stream 4 (notice) ONLY on final summary page!
    const existingContents = page.node.Contents();
    const refs =
      existingContents instanceof PDFArray ? existingContents.asArray() : [existingContents];
    const headerOnlyRef = pdfDoc.context.register(
      pdfDoc.context.flateStream(strippedBrandHeaderStream)
    );
    const newContentsRefs = [refs[0], headerOnlyRef, refs[2]];
    if (plan.isFinalSummary) {
      if (plan.summaryShift > 0 && rawSignatureStream) {
        const shiftedSigStream = `q\n1 0 0 1 0 -${plan.summaryShift.toFixed(4)} cm\n${rawSignatureStream}\nQ\n`;
        newContentsRefs.push(
          pdfDoc.context.register(pdfDoc.context.flateStream(shiftedSigStream))
        );
      } else if (refs[3]) {
        newContentsRefs.push(refs[3]);
      }

    }
    page.node.set(
      page.node.context.obj('Contents'),
      pdfDoc.context.obj(newContentsRefs)
    );

    // Clickable link on header Restoran Wawasan address -> Google Maps
    addPageLink(pdfDoc, page, 121.5, 742, 220, 56, INVOICE_CONTACT.maps);

    // Top-right document metadata (Title, Document No, Issue Date)
    drawHeaderMetaRight(page, docType, lang, docNumber, docDate, {
      regular: helvetica,
      bold: helveticaBold,
    });

    if (plan.isFirst) {
      // Upper Cream Card: KEPADA / BILL TO | TARIKH ACARA | SUBJECT
      const cardBottomY = 608.89 - extraBillH;
      const cardTopY = 699.89;
      drawRoundedRectPath(
        page,
        42.5,
        cardBottomY,
        510.3,
        cardTopY - cardBottomY,
        6,
        C_CARD_CREAM
      );

      page.drawText('KEPADA / BILL TO', {
        x: 55.5,
        y: 683.69,
        font: helveticaBold,
        size: 7.7,
        color: C_GOLD_LABEL,
      });

      const billRuleCount = Math.max(3, billLines.length);
      for (let i = 0; i < billRuleCount; i++) {
        const ruleY =
          i === 0 ? 663.89 : i === 1 ? 645.39 : 627.39 - (i - 2) * 13;
        page.drawLine({
          start: { x: 55.5, y: ruleY },
          end: { x: 380.5, y: ruleY },
          thickness: 0.55,
          color: C_GOLD_RULE,
        });
        if (billLines[i]) {
          page.drawText(sanitizePdfText(billLines[i]), {
            x: 55.5,
            y: ruleY + 2.8,
            font: i === 0 ? helveticaBold : helvetica,
            size: i === 0 ? 8.6 : 8.1,
            color: C_ESPRESSO,
          });
        }
      }

      // TARIKH ACARA / EVENT DATE
      page.drawText(lang === 'en' ? 'EVENT DATE' : 'TARIKH ACARA', {
        x: 414.8,
        y: 683.69,
        font: helveticaBold,
        size: 7.7,
        color: C_GOLD_LABEL,
      });
      page.drawLine({
        start: { x: 414.8, y: 660.89 },
        end: { x: 526.8, y: 660.89 },
        thickness: 0.55,
        color: C_GOLD_RULE,
      });
      page.drawText(sanitizePdfText(eventDateText), {
        x: 414.8,
        y: 663.9,
        font: helveticaBold,
        size: 8.4,
        color: C_ESPRESSO,
      });

      // SUBJECT (4-character PETRONAS Company Code or '-')
      page.drawText('SUBJECT', {
        x: 414.8,
        y: 646.69,
        font: helveticaBold,
        size: 7.7,
        color: C_GOLD_LABEL,
      });
      page.drawLine({
        start: { x: 414.8, y: 623.39 },
        end: { x: 526.8, y: 623.39 },
        thickness: 0.55,
        color: C_GOLD_RULE,
      });
      page.drawText(sanitizePdfText(subjectCode), {
        x: 414.8,
        y: 626.4,
        font: helveticaBold,
        size: 8.6,
        color: C_ESPRESSO,
      });

      // LOKASI ACARA / EVENT LOCATION
      const locLabelY = 594.69 - extraBillH;
      const locFirstTextY = 581.0 - extraBillH;
      const locRuleY = 578.19 - extraBillH - extraLocH;
      page.drawText(lang === 'en' ? 'EVENT LOCATION' : 'LOKASI ACARA', {
        x: 42.5,
        y: locLabelY,
        font: helveticaBold,
        size: 7.7,
        color: C_GOLD_LABEL,
      });
      locationLines.forEach((line, idx) => {
        page.drawText(sanitizePdfText(line), {
          x: 42.5,
          y: locFirstTextY - idx * 12.5,
          font: helveticaBold,
          size: 8.2,
          color: C_ESPRESSO,
        });
      });
      page.drawLine({
        start: { x: 42.5, y: locRuleY },
        end: { x: 552.8, y: locRuleY },
        thickness: 0.55,
        color: C_GOLD_RULE,
      });
      if (order.location) {
        addPageLink(
          pdfDoc,
          page,
          42.5,
          locRuleY - 2,
          510.3,
          20 + extraLocH,
          `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(locationVal)}`
        );
      }
    }

    // Table Header + Rows (for non-empty table or Page 1)
    if (plan.rows.length > 0 || plan.isFirst) {
      drawTableHeaderBar(page, plan.tableHeaderTopY, lang, helveticaBold);
      let rowTopY = plan.tableTopY;
      plan.rows.forEach((row, idx) => {
        drawTableRowBand(
          page,
          row,
          rowTopY,
          row.rowHeight,
          idx,
          { regular: helvetica, bold: helveticaBold, oblique: helveticaOblique },
          true
        );
        rowTopY -= row.rowHeight;
      });
      // Pad Page 1 up to 4 bands to maintain master single-page visual grid when < 4 rows
      if (plan.isFirst && plan.isFinalSummary && plan.summaryShift === 0) {
        let idx = plan.rows.length;
        while (rowTopY - 26 >= finalPageMinRowBottom - 0.5) {
          drawTableRowBand(
            page,
            null,
            rowTopY,
            26,
            idx,
            { regular: helvetica, bold: helveticaBold, oblique: helveticaOblique },
            true
          );
          rowTopY -= 26;
          idx++;
        }
      }
    }

    // Final Summary Block (Totals Bar, Amount in Words, Bank Card, Contact, Signature label/line)
    if (plan.isFinalSummary) {
      const sy = (y: number) => y - plan.summaryShift;

      // Total Bar: y: 405.89..435.89
      page.drawRectangle({
        x: 42.5,
        y: sy(405.89),
        width: 510.3,
        height: 30,
        color: C_ESPRESSO,
      });
      page.drawText(lang === 'en' ? 'GRAND TOTAL' : 'JUMLAH KESELURUHAN', {
        x: 54.5,
        y: sy(419.49),
        font: helveticaBold,
        size: 9.3,
        color: C_WHITE,
      });
      page.drawText('RM', {
        x: 446.9875,
        y: sy(415.19),
        font: helveticaBold,
        size: 12.5,
        color: C_WHITE,
      });
      page.drawLine({
        start: { x: 488, y: sy(413.89) },
        end: { x: 543, y: sy(413.89) },
        thickness: 0.6,
        color: C_TOTAL_RULE,
      });
      const totalStr = lang === 'bm' ? 'Sebut harga' : 'Quotation';
      drawMasterRightText(
        page,
        totalStr,
        543.0,
        sy(416.2),
        helveticaOblique,
        9.0,
        C_WHITE
      );

      // Amount in Words (y: 389.49)
      page.drawText('RINGGIT MALAYSIA:', {
        x: 49.5,
        y: sy(389.49),
        font: helveticaBold,
        size: 9.4,
        color: C_MUTED_DARK,
      });
      page.drawLine({
        start: { x: 153, y: sy(386.89) },
        end: { x: 481, y: sy(386.89) },
        thickness: 0.55,
        color: C_GOLD_RULE,
      });
      page.drawText(lang === 'en' ? 'ONLY.' : 'SAHAJA.', {
        x: 488,
        y: sy(389.49),
        font: helveticaBold,
        size: 9.4,
        color: C_MUTED_DARK,
      });
      // Bank Details Box (y: 263.89..336.89)
      drawRoundedRectPath(
        page,
        42.5,
        sy(263.89),
        510.3,
        73.0,
        6,
        C_CARD_CREAM,
        C_GOLD_RULE,
        1
      );
      page.drawText(
        lang === 'en' ? 'PAYMENT DETAILS' : 'MAKLUMAT PEMBAYARAN / PAYMENT DETAILS',
        { x: 54.5, y: sy(321.69), font: helveticaBold, size: 7.7, color: C_GOLD_LABEL }
      );
      page.drawText(lang === 'en' ? 'ACCOUNT NAME' : 'NAMA AKAUN', {
        x: 55.5,
        y: sy(304.79),
        font: helveticaBold,
        size: 7.7,
        color: C_GOLD_LABEL,
      });
      page.drawText('BANK', {
        x: 246.5,
        y: sy(304.79),
        font: helveticaBold,
        size: 7.7,
        color: C_GOLD_LABEL,
      });
      page.drawText(lang === 'en' ? 'ACCOUNT NO.' : 'NO. AKAUN', {
        x: 384.5,
        y: sy(304.79),
        font: helveticaBold,
        size: 7.7,
        color: C_GOLD_LABEL,
      });
      page.drawText(sanitizePdfText(bankAccountName), {
        x: 55.5,
        y: sy(287.64),
        font: helveticaBold,
        size: 9.25,
        color: C_ESPRESSO,
      });
      page.drawText(sanitizePdfText(bankName), {
        x: 246.5,
        y: sy(287.64),
        font: helveticaBold,
        size: 9.25,
        color: C_ESPRESSO,
      });
      page.drawText(sanitizePdfText(bankAccountNumber), {
        x: 384.5,
        y: sy(287.64),
        font: helveticaBold,
        size: 9.25,
        color: C_ESPRESSO,
      });
      page.drawText(
        docType === 'quotation'
          ? lang === 'en'
            ? 'Quotation issued by Restoran Wawasan. Final invoice will be issued upon confirmation.'
            : 'Sebut harga dikeluarkan oleh Restoran Wawasan. Invois rasmi akan dikeluarkan selepas pengesahan.'
          : lang === 'en'
            ? 'Please use the invoice number as your transaction reference.'
            : 'Sila gunakan nombor invois sebagai rujukan pembayaran.',
        { x: 55.5, y: sy(273.39), font: helveticaOblique, size: 7.5, color: C_FOOTER_GRAY }
      );

      // Bottom Left Contact Section (42.5..302.5)
      page.drawText('PEGAWAI DIHUBUNGI / CONTACT', {
        x: 42.5,
        y: sy(242.19),
        font: helveticaBold,
        size: 7.7,
        color: C_GOLD_LABEL,
      });
      const contactRows = [
        { yRule: sy(223.39), val: picName },
        { yRule: sy(209.89), val: picPhone },
        { yRule: sy(195.89), val: picEmail },
      ];
      contactRows.forEach(({ yRule, val }, idx) => {
        page.drawLine({
          start: { x: 42.5, y: yRule },
          end: { x: 302.5, y: yRule },
          thickness: 0.55,
          color: C_GOLD_RULE,
        });
        const cleanVal = sanitizePdfText(val);
        page.drawText(cleanVal.slice(0, 62), {
          x: 42.5,
          y: yRule + 2.5,
          font: idx === 0 ? helveticaBold : helvetica,
          size: 8.1,
          color: C_ESPRESSO,
        });
      });
      if (picPhone && picPhone !== '-') {
        addPageLink(
          pdfDoc,
          page,
          42.5,
          sy(209.5),
          260,
          12,
          `https://wa.me/${picPhone.replace(/\D/g, '').replace(/^0/, '60')}`
        );
      }
      if (picEmail && picEmail !== '-' && picEmail.includes('@')) {
        addPageLink(pdfDoc, page, 42.5, sy(195.5), 260, 12, `mailto:${encodeURIComponent(picEmail)}`);
      }

      // Bottom Right Signature Block (Embedded /fzImg0 is preserved in Stream 3!)
      page.drawText(lang === 'en' ? 'AUTHORIZED BY' : 'DISAHKAN OLEH', {
        x: 380,
        y: sy(242.39),
        font: helveticaBold,
        size: 7.7,
        color: C_GOLD_LABEL,
      });
      page.drawLine({
        start: { x: 376, y: sy(179.89) },
        end: { x: 534.8, y: sy(179.89) },
        thickness: 0.55,
        color: C_GOLD_RULE,
      });
      page.drawText('Restoran Wawasan', {
        x: 419.62,
        y: sy(165.49),
        font: helveticaBold,
        size: 8.2,
        color: C_ESPRESSO,
      });
    }

    if (plan.isFinalSummary) drawFooterNotice(page, docType, lang, helveticaOblique);
    drawFooterBar(pdfDoc, page, pIdx + 1, totalPages, lang, helvetica);
  }

  const outBytes = await pdfDoc.save();
  return Buffer.from(outBytes);
}

