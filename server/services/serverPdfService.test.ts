import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'node:fs';
import { Duplex, PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFRawStream, PDFString, PrintScaling, decodePDFRawStream } from 'pdf-lib';
import { planInvoicePages } from '../../src/services/invoiceBatchPdf';
import { INVOICE_BUSINESS } from '../../src/constants/invoiceBusiness';
import {
  getBankDetails,
  generatePersistedConsolidatedInvoicePdf,
  generateServerInvoicePdf,
  InvoiceTotalMismatchError,
  mealMenuFor,
  SSM_REGISTRATION_TEXT,
  withCurrentSsmRegistration,
} from './serverPdfService';
import { splitMenuItems } from '../../src/lib/customerOrderDetails';
import { prepareIndividualEvidence } from './individualInvoiceEvidence';

describe('serverPdfService - Integrity & Validation', () => {
  const sampleOrder1 = {
    id: 'server-ord-1',
    to: 'Kementerian Kewangan Malaysia',
    name: 'Puan Halimah',
    invoiceNo: 'RW 00101',
    date: '2026-09-20',
    preparationType: 'buffet',
    quantity: 60,
    menu: 'Set Tradisi Wawasan',
    status: 'approved',
    prices: { lunch: 18.0 },
    meals: ['lunch'],
    dishes: ['Nasi Putih', 'Ayam Goreng Berempah', 'Sayur Campur'],
    pricing: { total: 1080.0 },
  };

  const sampleOrder2 = {
    ...sampleOrder1,
    id: 'server-ord-2',
    date: '2026-09-21',
    quantity: 40,
    pricing: { total: 720.0 },
  };

  it('generates a valid Buffer for an individual invoice', async () => {
    const pdfBuffer = await generateServerInvoicePdf(sampleOrder1, true);
    expect(pdfBuffer).toBeInstanceOf(Buffer);
    expect(pdfBuffer.length).toBeGreaterThan(1000);
    // PDF Magic bytes: %PDF-
    expect(pdfBuffer.subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('generates a valid Buffer from the approved consolidated renderer', async () => {
    const orders = [{...sampleOrder1,totalAmount:1080},{...sampleOrder2,totalAmount:720}];
    const options = {recipient:{company:sampleOrder1.to,address:'Example address',email:'example@example.invalid'},includeNotes:false,lang:'bm' as const,issuedAt:'2026-11-28T00:00:00Z',layoutVersion:4 as const};
    const pages=planInvoicePages(orders,options).map((p,i)=>({...p,invoiceNo:'RW'+String(264000+i)}));
    const pdf=await generatePersistedConsolidatedInvoicePdf({...options,orders,pages,invoiceNo:pages[0].invoiceNo});
    expect(pdf.subarray(0,5).toString()).toBe('%PDF-');
    expect((await inspectPdf(pdf)).pageCount).toBe(pages.length);
    // A4 landscape pages carry print hints: actual size, tray by PDF size, one-sided.
    const prefs=(await PDFDocument.load(pdf)).catalog.getViewerPreferences();
    expect(prefs?.getPrintScaling()).toBe(PrintScaling.None);
    expect(prefs?.getPickTrayByPDFSize()).toBe(true);
    expect(prefs?.getDuplex()).toBe(Duplex.Simplex);
  });
});

// Inspect only page content streams, not image bytes, xref tables or font data.
// pdf-lib emits hex text operands; jsPDF/ReportLab can emit literal strings.
async function inspectPdf(bytes: Buffer) {
  const document = await PDFDocument.load(bytes);
  const streams = document.getPages().map((page) => {
    const contents = page.node.Contents();
    const refs = contents instanceof PDFArray ? contents.asArray() : contents ? [contents] : [];
    return refs.map((ref) => {
      const stream = document.context.lookup(ref);
      if (!(stream instanceof PDFRawStream)) throw new Error('Expected PDF page content stream');
      return Buffer.from(decodePDFRawStream(stream).decode()).toString('latin1');
    }).join('\n');
  });
  const pageTexts = streams.map((stream) => {
    const text: string[] = [];
    const operands = /(<[0-9a-fA-F\s]+>|\((?:\\[\s\S]|[^\\()])*\))\s*Tj\b|\[((?:[^\]\\]|\\[\s\S])*)\]\s*TJ\b/g;
    const decode = (token: string) => token.startsWith('<')
      ? PDFHexString.of(token.slice(1, -1).replace(/\s/g, '')).decodeText()
      : PDFString.of(token.slice(1, -1)).decodeText();
    for (const match of stream.matchAll(operands)) {
      if (match[1]) text.push(decode(match[1]));
      else {
        const tokens = match[2].match(/<[0-9a-fA-F\s]+>|\((?:\\[\s\S]|[^\\()])*\)/g) || [];
        text.push(tokens.map(decode).join(''));
      }
    }
    return text;
  });
  return { pageTexts, streams, text: pageTexts.flat().join('\n'), pageCount: document.getPageCount() };
}

async function readablePdfStreams(bytes: Buffer): Promise<string> {
  return (await inspectPdf(bytes)).text;
}

afterEach(() => vi.unstubAllEnvs());

it('uses the confirmed bank details when configuration is absent or blank, while respecting configured values', () => {
  for (const key of [
    'BANK_NAME',
    'BANK_ACCOUNT_NAME',
    'BANK_ACCOUNT_NUMBER',
    'VITE_BANK_NAME',
    'VITE_BANK_ACCOUNT_NAME',
    'VITE_BANK_ACCOUNT_NUMBER',
  ])
    vi.stubEnv(key, '');
  expect(getBankDetails()).toEqual(INVOICE_BUSINESS.bank);
  vi.stubEnv('BANK_ACCOUNT_NUMBER', '   ');
  expect(getBankDetails().bankAccountNumber).toBe('16010000-405710');
  vi.stubEnv('BANK_ACCOUNT_NUMBER', '  TEST-OVERRIDE  ');
  expect(getBankDetails().bankAccountNumber).toBe('TEST-OVERRIDE');
});

it('prints the account number, full address and standard notes in both invoice formats', async () => {
  for (const key of [
    'BANK_NAME',
    'BANK_ACCOUNT_NAME',
    'BANK_ACCOUNT_NUMBER',
    'VITE_BANK_NAME',
    'VITE_BANK_ACCOUNT_NAME',
    'VITE_BANK_ACCOUNT_NUMBER',
  ])
    vi.stubEnv(key, '');
  const order = {
    id: 'bank_order',
    to: 'Contoh sahaja',
    name: 'Contoh',
    email: 'contoh@example.com',
    billingAddress: 'Alamat contoh',
    date: '2026-11-09',
    quantity: 10,
    meals: ['lunch'],
    prices: { lunch: 10 },
    totalAmount: 100,
    invoiceNo: 'RW260012',
    status: 'billed',
  };
  const single = await readablePdfStreams(await generateServerInvoicePdf(order, true));
  const recipient = { company: order.to, address: order.billingAddress, email: order.email },
    options = {
      recipient,
      includeNotes: false,
      lang: 'bm' as const,
      issuedAt: '2026-11-09T04:00:00Z',
    };
  const pages = planInvoicePages([order], options).map((page) => ({
    ...page,
    invoiceNo: 'RW264001',
  }));
  const batch = await readablePdfStreams(
    await generatePersistedConsolidatedInvoicePdf({
      invoiceNo: 'RW264001',
      orders: [order],
      pages,
      ...options,
      layoutVersion: 4,
    })
  );
  for (const text of [single, batch]) {
    expect(text).toContain('16010000-405710');
    expect(text).toContain('BANK MUAMALAT');
    expect(text).toContain('RESTORAN WAWASAN');
    expect(text).not.toContain('KLCC');
    expect(text).not.toContain('RG-420614');
  }

  // Individual footer is embedded from approved artwork.
  expect(single).toContain('MAKLUMAT');
  expect(batch).toContain('Jalan P2a');
  expect(single).toContain('RW260012');
  expect(batch).toContain('biodegradable');
  expect(batch).toContain('tiada cop syarikat');
});

it('renders bilingual Master PDF invoices, quotations, completed orders, and PETRONAS company code subject safely', async () => {
  const petronasOrder = {
    to: 'PETROLIAM NASIONAL BERHAD (PETRONAS)',
    companyCode: '9999', // stale code must be ignored/verified against legal entity name
    department: 'Bahagian Perolehan',
    billingAddress: 'Menara 1, Menara Berkembar PETRONAS, Pusat Bandaraya Kuala Lumpur, 50088 Kuala Lumpur',
    attn: 'Puan Aisyah',
    invoiceNo: 'RW260001',
    quoteNo: 'QT-20261109-01',
    date: '2026-11-09',
    location: 'Dewan Persidangan Aras 12, Bangunan Utama Kerajaan Persekutuan Presint 2 Putrajaya',
    quantity: 30,
    meals: ['breakfast', 'lunch'],
    prices: { breakfast: 10, lunch: 18 },
    totalAmount: 840,
    status: 'billed',
    lang: 'en',
  };

  const invoiceBytes = await generateServerInvoicePdf(petronasOrder, true, 'invoice');
  const invoiceText = await readablePdfStreams(invoiceBytes);
  expect(invoiceText).toContain('INVOICE');
  expect(invoiceText).toContain('RW260001');
  expect(invoiceText).toContain('0001');
  expect(invoiceText).not.toContain('9999');
  expect(invoiceText).toContain('Page 1 /');
  expect((await inspectPdf(invoiceBytes)).pageCount).toBeGreaterThanOrEqual(2);

  const quoteBytes = await generateServerInvoicePdf(
    { ...petronasOrder, status: 'pending', lang: 'bm' },
    false,
    'quotation'
  );
  const quoteText = await readablePdfStreams(quoteBytes);
  expect(quoteText).toContain('SEBUT HARGA');
  expect(quoteText).toContain('QT-20261109-01');
  expect(quoteText).toContain('Ini adalah sebut harga janaan komputer. Tiada cop syarikat diperlukan.');

  // Completing delivery must never change an invoice into a receipt.
  for (const status of ['in_transit', 'delivered', 'completed']) {
    for (const lang of ['en', 'bm']) {
      const bytes = await generateServerInvoicePdf({ ...petronasOrder, status, lang }, true);
      const content = await readablePdfStreams(bytes);
      expect(content).toContain(lang === 'en' ? 'INVOICE' : 'INVOIS');
      expect(content).toContain('RW260001');
      expect(content).toContain('840.00');
      expect(content).toContain(lang === 'en' ? 'BANK ACCOUNT DETAILS' : 'MAKLUMAT AKAUN BANK');
      expect(content).not.toMatch(/RECEIPT|RESIT/i);
    }
  }

  // Non-PETRONAS must fall back to '-' even if stale companyCode exists
  const nonPetronasBytes = await generateServerInvoicePdf(
    {
      ...petronasOrder,
      to: 'Putrajaya Holdings Sdn Bhd',
      company: 'Putrajaya Holdings Sdn Bhd',
      companyCode: '0001',
    },
    true,
    'invoice'
  );
  const nonPetronasText = (await inspectPdf(nonPetronasBytes)).pageTexts.flat();
  expect(nonPetronasText).toContain('-');
  expect(nonPetronasText).not.toContain('0001');
});

it('paginates long multi-row menus cleanly and keeps signature only on the final page', async () => {
  const order = {
    to: 'Agensi Contoh',
    invoiceNo: 'RW260099',
    date: '2026-11-09',
    name: 'Encik Faris',
    contact: '0173157721',
    email: 'faris@example.com',
    location: 'Dewan Mesyuarat Utama',
    quantity: 50,
    meals: ['breakfast', 'tea_break', 'lunch', 'hi_tea'],
    prices: { breakfast: 10, tea_break: 8, lunch: 20, hi_tea: 12 },
    menu: Array.from({ length: 18 }, (_, i) => `Hidangan Istimewa Nombor ${i + 1} dengan Sambal Tradisional`).join(', '),
    totalAmount: 2500,
    lang: 'bm',
  };
  const bytes = await generateServerInvoicePdf(order, true);
  const decoded = await inspectPdf(bytes);
  expect(decoded.pageCount).toBeGreaterThanOrEqual(2);
  expect(decoded.text).toContain('Halaman 1 /');
  expect(decoded.text).toContain('Halaman 2 /');
  // Two artwork regions per page; one financial page additionally draws the signature.
  const embeds = decoded.streams.map(stream => (stream.match(/\/[^\s]+\s+Do\b/g)||[]).length);
  expect(embeds.filter(count=>count===3)).toHaveLength(1);
  expect(embeds.filter(count=>count===2)).toHaveLength(decoded.pageCount-1);
  // PIC follows the financial pages: the last page when the table continues.
  expect(decoded.pageTexts[decoded.pageCount-1].join(' ')).toContain('Encik Faris');
  // Dishes print one per line and a carried-over row repeats its title.
  expect(decoded.text).toContain('- Hidangan Istimewa Nombor 1 dengan Sambal Tradisional');
});

it('itemises both charges separately in the official single invoice', async () => {
  const order = {
    to: 'Contoh',
    invoiceNo: 'RW260225',
    name: 'Contoh',
    eventDate: '2026-11-26',
    quantity: 20,
    meals: ['lunch'],
    prices: { lunch: 10 },
    deliveryCharge: 5,
    serviceChargeRate: 10,
    serviceChargeAmount: 20,
    totalAmount: 225,
    lang: 'en',
    location: 'Putrajaya',
  };
  const content = await readablePdfStreams(await generateServerInvoicePdf(order, true));
  expect(content).toContain('Delivery Charge');
  expect(content).toContain('Service Charge');
  expect(content).toContain('225.00');
});


describe('obsolete pre-launch batches', () => {
  it.each([undefined,2,3])('rejects obsolete layout %s instead of generating an old invoice', async layoutVersion => {
    await expect(generatePersistedConsolidatedInvoicePdf({layoutVersion})).rejects.toThrow(/Obsolete pre-launch test batch/);
  });
});

describe('approved individual invoice', () => {
  const fixture = {
    invoiceNo: 'RW264321', status: 'billed',
    billedAt: '2026-11-28T04:00:00Z', eventDate: '2026-12-06',
    to: 'Example Company', billingAddress: 'Example billing address',
    name: 'PIC EXAMPLE UNIQUE', contact: '0123456789', department: 'DEPARTMENT UNIQUE',
    attn: 'ATTN UNIQUE', email: 'pic-fixture@example.invalid', notes: 'NOTES UNIQUE',
    location: 'Example meeting room', quantity: 20, meals: ['lunch'],
    prices: {lunch:9.25}, menu: 'Soto Nasi Impit dan Bergedil',
    deliveryCharge: 5, serviceChargeAmount: 2.25, totalAmount: 192.25,
  };
  it('keeps the financial page clean and puts all PIC details on page two', async () => {
    const bytes = await generateServerInvoicePdf(fixture,true);
    const decoded = await inspectPdf(bytes);
    expect(decoded.pageCount).toBe(2);
    const first = decoded.pageTexts[0].join(' ');
    const second = decoded.pageTexts[1].join(' ');
    for (const value of ['RW264321','MAKLUMAT','PAX','HARGA / PAX (RM)','JUMLAH (RM)','192.25','16010000-405710'])
      expect(first).toContain(value);
    for (const value of ['PIC EXAMPLE UNIQUE','DEPARTMENT UNIQUE','ATTN UNIQUE','pic-fixture@example.invalid','NOTES UNIQUE','0123456789']) {
      expect(first).not.toContain(value);
      expect(second).toContain(value);
    }
    expect(second).not.toContain('JUMLAH KESELURUHAN');
    if(process.env.CI) {
      fs.mkdirSync('invoice-visual-artifacts',{recursive:true});
      fs.writeFileSync('invoice-visual-artifacts/individual-refined-bm.pdf',bytes);
    }
  },15000);
  it('puts PIC after the financial pages when a long menu needs continuation; never repeats the amount',async()=>{
    const order={...fixture,lang:'en',menu:Array.from({length:160},(_,i)=>'Menu item '+i+' with traditional accompaniment').join(', ')};
    const bytes=await generateServerInvoicePdf(order,true);
    const decoded=await inspectPdf(bytes);
    expect(decoded.pageCount).toBeGreaterThan(2);
    expect(decoded.pageTexts[decoded.pageCount-1].join(' ')).toContain('PIC EXAMPLE UNIQUE');
    expect(decoded.pageTexts[1].join(' ')).toContain('(continued)');
    // PDF text extraction preserves physical line breaks, so "Menu item"
    // can span two lines or pages. Check every numbered item in order.
    const items = Array.from(decoded.text.matchAll(/\bitem\s+(\d+)\b/g), match => Number(match[1]));
    expect(items).toEqual(Array.from({length:160},(_,i)=>i));
    expect(decoded.pageTexts.flat().filter(v=>v==='185.00')).toHaveLength(1);
    expect(decoded.pageTexts.flat().filter(v=>v==='RM 192.25')).toHaveLength(1);
    // Continuation pages fill to the footer instead of stopping halfway to keep
    // room for a summary that is printed only once (previously ~20 dishes a page).
    const financial = decoded.pageTexts.slice(0, -1);
    const dishesOn = (page: string[]) => (page.join(' ').match(/\bitem\s+\d+\b/g) || []).length;
    for (const page of financial.slice(1, -1)) expect(dishesOn(page)).toBeGreaterThanOrEqual(30);
    // The grand total never stands alone: the final row moves with it.
    const last = financial[financial.length-1].join(' ');
    expect(last).toContain('Service Charge');
    expect(last).toContain('GRAND TOTAL');
    if(process.env.CI) {
      fs.mkdirSync('invoice-visual-artifacts',{recursive:true});
      fs.writeFileSync('invoice-visual-artifacts/individual-refined-long-en.pdf',bytes);
    }
  },15000);
});

describe('menu per meal and one financial page',()=>{
  const multiMeal = {
    invoiceNo:'RW260103', status:'billed', billedAt:'2026-11-10T04:00:00Z', lang:'bm',
    to:'KLCC Projecks Services', billingAddress:'Level 33, Tower 2, Petronas Twin Towers, KLCC, 50088 Kuala Lumpur',
    eventDate:'2026-11-12', location:'Bilik Mesyuarat Aras 33, Menara 2', quantity:25,
    name:'PIC MULTI UNIQUE', contact:'0123456789',
    meals:['breakfast','lunch','hi_tea'], prices:{breakfast:7,lunch:20,hi_tea:6}, totalAmount:825,
    menuByMeal:{
      breakfast:'Nasi Lemak Biasa, Kuih Muih Pilihan, Teh O Panas',
      lunch:'Nasi Putih, Ayam Masak Merah, Ikan Masak Asam Pedas, Sayur Campur, Air Sirap',
      hi_tea:'Mee Goreng, Kuih Karipap, Kuih Seri Muka, Buah tembikai',
    },
  };
  // Search the table only: the meal-type card above it also names the meals.
  const at = (values: string[], value: string) => {
    const index = values.indexOf(value, values.indexOf('MAKLUMAT'));
    expect(index, value).toBeGreaterThanOrEqual(0);
    return index;
  };
  it('prints each meal\'s own dishes under its own row',async()=>{
    const first=(await inspectPdf(await generateServerInvoicePdf(multiMeal,true))).pageTexts[0];
    const order=['Sarapan','- Nasi Lemak Biasa','- Teh O Panas','Makan Tengahari','- Nasi Putih','- Air Sirap',
      'Hi-Tea','- Mee Goreng','- Buah tembikai'].map(value=>at(first,value));
    expect(order).toEqual([...order].sort((a,b)=>a-b));
    for (const amount of ['175.00','500.00','150.00','RM 825.00']) expect(first).toContain(amount);
  },15000);
  it('fits a nearly full three-meal invoice on one financial page, PIC on page two, signature once',async()=>{
    const decoded=await inspectPdf(await generateServerInvoicePdf(multiMeal,true));
    expect(decoded.pageCount).toBe(2);
    const first=decoded.pageTexts[0].join(' ');
    expect(first).toContain('Buah tembikai');
    expect(first).toContain('JUMLAH KESELURUHAN');
    expect(first).not.toContain('SAMBUNGAN INVOIS');
    expect(decoded.pageTexts[1].join(' ')).toContain('PIC MULTI UNIQUE');
    const embeds=decoded.streams.map(stream=>(stream.match(/\/[^\s]+\s+Do\b/g)||[]).length);
    expect(embeds).toEqual([3,2]);
  },15000);
  it('keeps the whole menu on the first meal when no per-meal menu is stored',async()=>{
    const legacy: Record<string, unknown>={...multiMeal,menu:'Nasi Lemak, Mee Goreng'};
    delete legacy.menuByMeal;
    const first=(await inspectPdf(await generateServerInvoicePdf(legacy,true))).pageTexts[0];
    expect(at(first,'- Mee Goreng')).toBeLessThan(at(first,'Makan Tengahari'));
    expect(first.filter(value=>value==='- Mee Goreng')).toHaveLength(1);
  },15000);
  it('does not repeat the whole menu on a first meal that has no dishes of its own',async()=>{
    const order={...multiMeal,meals:['breakfast','lunch'],prices:{breakfast:7,lunch:20},totalAmount:675,
      menu:'Tengahari: Nasi Putih, Ayam',menuByMeal:{lunch:'Nasi Putih, Ayam'}};
    const first=(await inspectPdf(await generateServerInvoicePdf(order,true))).pageTexts[0];
    expect(first.filter(value=>value==='- Nasi Putih')).toHaveLength(1);
    expect(first.join(' ')).not.toContain('Tengahari: Nasi Putih');
    expect(at(first,'- Nasi Putih')).toBeGreaterThan(at(first,'Makan Tengahari'));
  },15000);
  // Values in reading order, each found after the previous one.
  const inOrder = (values: string[], expected: string[]) => {
    let from = values.indexOf('MAKLUMAT');
    for (const value of expected) {
      const index = values.indexOf(value, from+1);
      expect(index, value).toBeGreaterThan(from);
      from = index;
    }
  };
  it('prices each meal at its own pax in the PAX column: 5 / 10 / 8 -> RM 304.00',async()=>{
    const order={...multiMeal,quantity:10,paxByMeal:{breakfast:5,lunch:10,hi_tea:8},
      prices:{breakfast:8,lunch:20,hi_tea:8},totalAmount:304};
    const decoded=await inspectPdf(await generateServerInvoicePdf(order,true));
    const first=decoded.pageTexts[0];
    expect(first).toContain('5 / 10 / 8');
    inOrder(first,['PAX','Sarapan','5','8.00','40.00','Makan Tengahari','10','20.00','200.00','Hi-Tea','8','8.00','64.00','RM 304.00']);
    expect(first.join(' ')).not.toMatch(/\(\d+ pax\)/);
    expect(first).not.toContain('Jumlah');
    expect(first.join(' ')).toContain('TIGA RATUS EMPAT SAHAJA.');
    expect(decoded.pageCount).toBe(2);
  },15000);
  it('lists charges beside the total, not as table rows (Isu 6)',async()=>{
    const single={...multiMeal,quantity:18,meals:['lunch'],prices:{lunch:20},menuByMeal:undefined,menu:'Nasi Arab',deliveryCharge:30,totalAmount:390};
    const one=(await inspectPdf(await generateServerInvoicePdf(single,true))).pageTexts[0];
    inOrder(one,['Makan Tengahari','18','20.00','360.00','Jumlah','RM 360.00','Caj Penghantaran','RM 30.00','JUMLAH KESELURUHAN','RM 390.00']);
    expect(one.join(' ')).toContain('TIGA RATUS SEMBILAN PULUH SAHAJA.');
    const pax={...multiMeal,quantity:10,paxByMeal:{breakfast:5,lunch:10,hi_tea:8},prices:{breakfast:8,lunch:20,hi_tea:8},deliveryCharge:30,totalAmount:334};
    const decoded=await inspectPdf(await generateServerInvoicePdf(pax,true));
    inOrder(decoded.pageTexts[0],['40.00','200.00','64.00','Jumlah','RM 304.00','Caj Penghantaran','RM 30.00','JUMLAH KESELURUHAN','RM 334.00']);
    expect(decoded.pageTexts[0]).toContain('5 / 10 / 8');
    expect(decoded.pageCount).toBe(2);
  },15000);
  it('refuses a final invoice whose lines do not add up to the stored total',async()=>{
    const single={...multiMeal,quantity:18,meals:['lunch'],prices:{lunch:20},menuByMeal:undefined,menu:'Nasi Arab',deliveryCharge:30};
    await expect(generateServerInvoicePdf({...single,totalAmount:400},true)).rejects.toThrow(InvoiceTotalMismatchError);
    await expect(generateServerInvoicePdf({...single,totalAmount:400},true)).rejects
      .toThrow('Invoice lines (RM 390.00) do not add up to the order total (RM 400.00).');
    await expect(generateServerInvoicePdf({...single,totalAmount:390.01},true)).rejects.toThrow(InvoiceTotalMismatchError);
    await expect(generateServerInvoicePdf({...single,prices:{},totalAmount:390},true)).rejects.toThrow(InvoiceTotalMismatchError);
    await expect(generateServerInvoicePdf({...single,totalAmount:390},true)).resolves.toBeInstanceOf(Buffer);
  },15000);
  it('fits large amounts in the summary beside the total (English)',async()=>{
    const big={...multiMeal,lang:'en',quantity:5000,meals:['breakfast','lunch'],prices:{breakfast:8,lunch:20},
      deliveryCharge:1234.56,serviceChargeAmount:9876.54,totalAmount:151111.10};
    const first=(await inspectPdf(await generateServerInvoicePdf(big,true))).pageTexts[0];
    inOrder(first,['40000.00','100000.00','Total','RM 140000.00','Delivery Charge','RM 1234.56','Service Charge','RM 9876.54','GRAND TOTAL','RM 151111.10']);
  },15000);
  it('issues the billed invoice with each meal at its own pax',async()=>{
    const order={...multiMeal,id:'evidence-pax',quantity:10,paxByMeal:{breakfast:5,lunch:10,hi_tea:8},
      prices:{breakfast:8,lunch:20,hi_tea:8},deliveryCharge:30,totalAmount:334};
    const evidence=await prepareIndividualEvidence(order);
    expect(evidence?.document.metadata.snapshot).toMatchObject({paxByMeal:order.paxByMeal,menuByMeal:order.menuByMeal});
    const first=(await inspectPdf(evidence!.document.bytes)).pageTexts[0];
    inOrder(first,['40.00','200.00','64.00','Jumlah','RM 304.00','Caj Penghantaran','RM 30.00','JUMLAH KESELURUHAN','RM 334.00']);
  },15000);
  it('reads only own string entries of menuByMeal',()=>{
    expect(mealMenuFor({lunch:'  Nasi  '},'lunch')).toBe('Nasi');
    expect(mealMenuFor({},'constructor')).toBe('');
    expect(mealMenuFor({lunch:{}},'lunch')).toBe('');
    expect(mealMenuFor(['x'],'0')).toBe('');
    expect(mealMenuFor(undefined,'lunch')).toBe('');
  });
});

describe('approved consolidated invoice',()=>{
  it('renders numbered pages with approved columns, charge details and additional meals',async()=>{
    const orders=Array.from({length:24},(_,i)=>({id:'refined-'+i,to:'Example Agency',billingAddress:'Example address',email:'example@example.invalid',
      date:'2026-12-06',quantity:10,menu:'Menu ref '+i,notes:'Note '+i,meals:['breakfast','lunch','hi_tea','dinner'],
      prices:{breakfast:5,lunch:10,hi_tea:4,dinner:12},deliveryCharge:5,serviceChargeAmount:2.25,totalAmount:317.25}));
    const opts={layoutVersion:4 as const,recipient:{company:'Example Agency',address:'Example address',email:'example@example.invalid'},
      includeNotes:true,lang:'bm' as const,issuedAt:'2026-11-28T04:00:00Z'};
    const plan=planInvoicePages(orders,opts);
    expect(plan.length).toBeGreaterThan(1);
    expect(plan.flatMap(p=>p.orderIds)).toEqual(orders.map(o=>o.id));
    expect(plan.reduce((sum,p)=>sum+p.totalCents,0)).toBe(24*31725);
    const pages=plan.map((p,i)=>({...p,invoiceNo:'RW'+String(264321+i)}));
    const batch={...opts,invoiceNo:pages[0].invoiceNo,orders,pages};
    const pdf=await generatePersistedConsolidatedInvoicePdf(batch);
    const decoded=await inspectPdf(pdf);
    expect(decoded.pageCount).toBe(pages.length);
    decoded.pageTexts.forEach((values,i)=>{
      const text=values.join(' ');
      for(const value of [pages[i].invoiceNo,'MAKLUMAT','HARGA / PAX (RM)','JUMLAH KESELURUHAN','RINGGIT MALAYSIA :','16010000-405710'])
        expect(text).toContain(value);
      expect(text).not.toContain('DAY TOTAL');
      expect(text).toContain('Makan malam: RM 12.00 / pax');
      expect(text).toContain('Caj Penghantaran: RM 5.00');
      expect(text).toContain('Caj Perkhidmatan: RM 2.25');
    });
    if(process.env.CI){
      fs.mkdirSync('invoice-visual-artifacts',{recursive:true});
      fs.writeFileSync('invoice-visual-artifacts/consolidated-refined-bm.pdf',pdf);
    }
  },15000);
  it('rejects oversized rows before committing a page plan',()=>{
    expect(()=>planInvoicePages([{id:'long',quantity:1,totalAmount:1,notes:'Too long '.repeat(2000)}],
      {layoutVersion:4,recipient:{company:'Example',address:'Address',email:'a@example.invalid'},issuedAt:'2026-11-28',lang:'en',includeNotes:true})).toThrow(/exceed one page/);
  });
});

it('patches the SSM registration literal in the approved master header stream', () => {
  // Both invoice renderers call this on their master header and throw if the
  // literal is missing, so every rendering test above also guards the patch.
  const header = 'BT 1 0 0 1 112 747.89 Tm (W.P. Putrajaya)Tj T* ET BT (001759062-V)Tj T* ET';
  const patched = withCurrentSsmRegistration(header, 'Test master');
  expect(SSM_REGISTRATION_TEXT).toBe('200803075852 (001759062-V)');
  expect(patched).toContain('(200803075852 \\(001759062-V\\))Tj');
  expect(patched).not.toContain(' (001759062-V)Tj');
  expect(() => withCurrentSsmRegistration('BT (other)Tj ET', 'Test master')).toThrow(/SSM registration/);
});

it('splits a menu into dishes without breaking bracketed notes', () => {
  expect(splitMenuItems('Nasi Lemak (sambal, telur), Teh Tarik; Kopi O | Menu Lain: Kek Batik')).toEqual([
    'Nasi Lemak (sambal, telur)', 'Teh Tarik', 'Kopi O', 'Menu Lain: Kek Batik',
  ]);
  expect(splitMenuItems('Set Box Makanan nasi goreng ayam kunyit')).toEqual(['Set Box Makanan nasi goreng ayam kunyit']);
  expect(splitMenuItems(' , ,')).toEqual([]);
});

// The quotation master is a fillable PDF. Left in, its empty fields show as blue
// boxes in phone viewers and let a customer type into the document.
describe('customer PDFs carry no form fields', () => {
  const formFields = async (bytes: Buffer) => {
    const pdf = await PDFDocument.load(bytes);
    const leftovers = pdf.context.enumerateIndirectObjects().filter(([, object]) =>
      object instanceof PDFDict &&
      (object.has(PDFName.of('FT')) || object.get(PDFName.of('Subtype')) === PDFName.of('Widget')));
    return { form: pdf.catalog.has(PDFName.of('AcroForm')), leftovers: leftovers.length };
  };
  const linkTargets = async (bytes: Buffer) => (await PDFDocument.load(bytes)).getPages().map(page => {
    const annotations = page.node.Annots();
    if (!annotations) return [];
    return annotations.asArray().flatMap((_, i) => {
      const action = annotations.lookup(i, PDFDict).lookupMaybe(PDFName.of('A'), PDFDict);
      const uri = action?.lookup(PDFName.of('URI'));
      return uri instanceof PDFString || uri instanceof PDFHexString ? [uri.decodeText()] : [];
    });
  });
  const none = { form: false, leftovers: 0 };
  const order = {
    id: 'no-form-fields', to: 'Contoh Sdn Bhd', name: 'Contoh', contact: '012-0000000',
    email: 'contoh@example.invalid', billingAddress: 'Alamat contoh', quoteNo: 'QT 2026-99999',
    date: '2026-12-28', quantity: 50, menu: 'Asam Pedas, Nasi Putih', status: 'pending',
    meals: ['lunch'], prices: {},
  };
  const longMenu = Array.from({ length: 160 }, (_, i) => `Hidangan ujian ${i + 1}`).join(', ');
  const billed = { ...order, status: 'billed', invoiceNo: 'RW269999', prices: { lunch: 18 }, totalAmount: 900 };

  it.each(['bm', 'en'])('one-page and multi-page quotations (%s)', async lang => {
    const single = await generateServerInvoicePdf({ ...order, lang }, false);
    expect(await formFields(single)).toEqual(none);
    const multi = await generateServerInvoicePdf({ ...order, lang, menu: longMenu }, false, 'quotation');
    expect((await inspectPdf(multi)).pageCount).toBeGreaterThan(1);
    expect(await formFields(multi)).toEqual(none);
    // The clickable contact links are annotations too, and must stay on every page.
    for (const links of [...await linkTargets(single), ...await linkTargets(multi)]) {
      expect(links).toContain('mailto:wawasan.orders@gmail.com');
      expect(links.some(link => link.startsWith('https://wa.me/'))).toBe(true);
    }
  });

  it('a quotation reopened after billing', async () => {
    expect(await formFields(await generateServerInvoicePdf(billed, true, 'quotation'))).toEqual(none);
  });

  it('individual and consolidated invoices', async () => {
    expect(await formFields(await generateServerInvoicePdf({ ...billed, menu: longMenu }, true, 'invoice'))).toEqual(none);
    const options = { recipient: { company: order.to, address: order.billingAddress, email: order.email },
      includeNotes: false, lang: 'bm' as const, issuedAt: '2026-12-20T00:00:00Z', layoutVersion: 4 as const };
    const orders = Array.from({ length: 14 }, (_, i) => ({ ...billed, id: `no-form-${i}` }));
    const pages = planInvoicePages(orders, options).map((p, i) => ({ ...p, invoiceNo: `RW${269000 + i}` }));
    expect(pages.length).toBeGreaterThan(1);
    const pdf = await generatePersistedConsolidatedInvoicePdf({ ...options, orders, pages, invoiceNo: pages[0].invoiceNo });
    expect(await formFields(pdf)).toEqual(none);
  });
});
