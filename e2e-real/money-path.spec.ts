import { expect, test } from '@playwright/test';
import { CUSTOMER_EMAIL, OTHER_CUSTOMER_EMAIL, ADMIN_EMAIL, MAIL_SINK_URL } from './support/stackEnv';
import { backdateBilling, bearer, orderPayload, paymentAdvice, readOrder, verifiedUser, watchPage } from './support/realStack';

/**
 * The money path on the real server and a real Firestore (emulator): a customer
 * books, the admin approves and bills, the customer downloads the invoice PDF,
 * and the bank's payment advice marks it paid. Nothing is mocked. Audit H8.
 */
test.describe.configure({ mode: 'serial' });

const runId = Date.now().toString(36);

test('refuses an order from a signed-out visitor', async ({ request }) => {
  const res = await request.post('/api/orders', { data: { name: 'Tetamu', quantity: 60 } });
  expect(res.status()).toBe(401);
});

test('books, bills, serves the invoice PDF and records the payment', async ({ request }) => {
  const customer = await verifiedUser(request, CUSTOMER_EMAIL);
  const otherCustomer = await verifiedUser(request, OTHER_CUSTOMER_EMAIL);
  const admin = await verifiedUser(request, ADMIN_EMAIL);

  // 1. The customer books.
  const created = await request.post('/api/orders', {
    headers: bearer(customer),
    data: orderPayload(customer, 'Pelanggan Ujian', runId),
  });
  expect(created.status(), await created.text()).toBe(200);
  const booking = await created.json() as { id: string; invoiceNo: string; totalAmount: number };
  expect(booking.id).toMatch(/^[A-Za-z0-9_-]+$/);
  expect(booking.invoiceNo).toMatch(/^QT /);
  expect(booking.totalAmount).toBe(0);

  const stored = await readOrder(request, booking.id);
  expect(stored.status).toBe('pending');
  expect(stored.userId).toBe(customer.uid);
  expect(stored.totalAmount).toBe(0);

  // The same submission again (a retry) must not make a second order.
  const retried = await request.post('/api/orders', {
    headers: bearer(customer),
    data: orderPayload(customer, 'Pelanggan Ujian', runId),
  });
  expect(retried.status()).toBe(200);
  expect((await retried.json()).id).toBe(booking.id);

  // 2. Only an allow-listed admin gets past the admin gate.
  const notAdmin = await request.post('/api/admin/orders', {
    headers: bearer(customer),
    data: { action: 'update', orderId: booking.id, data: { status: 'approved' } },
  });
  expect(notAdmin.status()).toBe(401);

  const verify = await request.get('/api/admin/verify', { headers: bearer(admin) });
  expect(verify.status()).toBe(200);
  expect((await verify.json()).admin).toBe(true);

  // 3. Approve, then bill 60 pax at RM 12.50 = RM 750.00.
  const approved = await request.patch(`/api/admin/orders/${booking.id}/status`, {
    headers: bearer(admin),
    data: { status: 'approved' },
  });
  expect(approved.status()).toBe(200);

  const wrongTotal = await request.post('/api/admin/orders', {
    headers: bearer(admin),
    data: { action: 'update', orderId: booking.id, data: { status: 'billed', prices: { lunch: 12.5 }, totalAmount: 1 } },
  });
  expect(wrongTotal.status(), 'a total that does not match pax x price is refused').toBeGreaterThanOrEqual(400);

  const billed = await request.post('/api/admin/orders', {
    headers: bearer(admin),
    data: { action: 'update', orderId: booking.id, data: { status: 'billed', prices: { lunch: 12.5 }, totalAmount: 750 } },
  });
  expect(billed.status()).toBe(200);
  const { invoiceNo } = await billed.json() as { invoiceNo: string };
  expect(invoiceNo).toMatch(/^RW\d+$/);

  const afterBilling = await readOrder(request, booking.id);
  expect(afterBilling.status).toBe('billed');
  expect(afterBilling.invoiceNo).toBe(invoiceNo);
  expect(afterBilling.totalAmount).toBe(750);

  // 4. The owner downloads the PDF the server renders; another customer cannot.
  const pdf = await request.get(`/api/invoice/${booking.id}/pdf`, { headers: bearer(customer) });
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()['content-type']).toContain('application/pdf');
  const bytes = await pdf.body();
  expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  expect(bytes.length).toBeGreaterThan(10_000);

  const stranger = await request.get(`/api/invoice/${booking.id}/pdf`, { headers: bearer(otherCustomer) });
  expect([403, 404]).toContain(stranger.status());
  const anonymous = await request.get(`/api/invoice/${booking.id}/pdf`);
  expect(anonymous.status()).toBe(401);

  // 5. Payment advice: a wrong amount goes to review, the right one marks it paid.
  const wrongAmount = await request.post('/api/payments/inbound-advice', paymentAdvice(`${runId}-wrong`, invoiceNo, '700.00'));
  expect(wrongAmount.status()).toBe(200);
  const wrongResult = await wrongAmount.json() as { status: string; matchedOrderIds: string[] };
  expect(wrongResult.status).not.toBe('matched');
  expect(wrongResult.matchedOrderIds).toEqual([]);
  expect((await readOrder(request, booking.id)).paymentStatus).not.toBe('paid');

  const advice = paymentAdvice(`${runId}-paid`, invoiceNo, '750.00');
  const matched = await request.post('/api/payments/inbound-advice', advice);
  expect(matched.status()).toBe(200);
  const matchedResult = await matched.json() as { status: string; matchedOrderIds: string[]; matchedInvoices: string[] };
  expect(matchedResult.status).toBe('matched');
  expect(matchedResult.matchedOrderIds).toEqual([booking.id]);
  expect(matchedResult.matchedInvoices).toEqual([invoiceNo]);

  const paid = await readOrder(request, booking.id);
  expect(paid.paymentStatus).toBe('paid');
  expect(paid.status).toBe('billed');

  // The bank's script may send the same e-mail twice; it is recorded once.
  const replay = await request.post('/api/payments/inbound-advice', advice);
  expect(replay.status()).toBe(200);
  expect((await replay.json()).duplicate).toBe(true);

  // A webhook call without the shared secret is refused before the body is read.
  const forged = await request.post('/api/payments/inbound-advice', { data: advice.data });
  expect(forged.status()).toBe(401);
});

test('asks the finance office once, and mails it invoices only after it accepts', async ({ page, request }) => {
  const problems = watchPage(page);
  const customer = await verifiedUser(request, CUSTOMER_EMAIL);
  const admin = await verifiedUser(request, ADMIN_EMAIL);
  const finance = `kewangan-${runId}@wawasan-e2e.test`;
  const company = 'Syarikat Ujian Sdn Bhd';
  const mailsToFinance = async () => (await (await request.get(MAIL_SINK_URL)).json() as { to: string[]; raw: string }[])
    .filter((mail) => mail.to.includes(finance));

  const asked = await request.post('/api/finance-email', { headers: bearer(customer), data: { email: finance, company, lang: 'bm' } });
  expect(asked.status(), await asked.text()).toBe(200);
  expect(await asked.json()).toMatchObject({ financeEmail: finance, state: 'waiting' });
  const created = await request.post('/api/orders', {
    headers: bearer(customer),
    data: { ...orderPayload(customer, 'Pelanggan Kewangan', `${runId}-fin`), to: company, financeEmail: finance },
  });
  expect(created.status(), await created.text()).toBe(200);
  const { id } = await created.json() as { id: string };
  expect((await readOrder(request, id)).financeEmail, 'not before the office accepts').toBeUndefined();

  const [asking, ...others] = await mailsToFinance();
  expect(others).toEqual([]);
  const body = asking.raw.replace(/=\r?\n/g, '').replace(/=3D/g, '=');
  const token = body.match(/#\/kewangan\?t=([\w-]{43})/)?.[1];
  expect(token, 'the request mail carries the link').toBeTruthy();

  await page.goto(`/#/kewangan?t=${token}&l=bm`);
  await expect(page.getByText(finance)).toBeVisible();
  await expect(page.getByText(company)).toBeVisible();
  expect((await readOrder(request, id)).financeEmail, 'opening the page accepts nothing').toBeUndefined();
  await page.getByRole('button', { name: 'Terima', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Terima kasih' })).toBeVisible();
  expect((await readOrder(request, id)).financeEmail).toBe(finance);

  const update = (data: Record<string, unknown>) => request.post('/api/admin/orders', { headers: bearer(admin), data: { action: 'update', orderId: id, data } });
  expect((await update({ status: 'approved' })).status()).toBe(200);
  expect(await mailsToFinance(), 'no booking news for finance').toHaveLength(1);
  expect((await update({ status: 'billed', prices: { lunch: 10 }, totalAmount: 600 })).status()).toBe(200);
  await expect.poll(async () => (await mailsToFinance()).length, { timeout: 60_000 }).toBe(2);
  const invoice = (await mailsToFinance())[1];
  expect(invoice.to.sort()).toEqual([finance, CUSTOMER_EMAIL].sort());
  expect(invoice.raw).toMatch(new RegExp(`^To: ${finance}`, 'm'));
  expect(invoice.raw).toMatch(new RegExp(`^Cc: ${CUSTOMER_EMAIL}`, 'm'));
  expect(invoice.raw).toContain('.pdf');
  expect(problems).toEqual([]);
});

test('reminds a client of an invoice unpaid for 30 days, only when the admin sends it', async ({ request }) => {
  const customer = await verifiedUser(request, CUSTOMER_EMAIL);
  const admin = await verifiedUser(request, ADMIN_EMAIL);
  const created = await request.post('/api/orders', {
    headers: bearer(customer), data: orderPayload(customer, 'Pelanggan Lewat', `${runId}-late`),
  });
  const { id } = await created.json() as { id: string };
  const update = (data: Record<string, unknown>) => request.post('/api/admin/orders', { headers: bearer(admin), data: { action: 'update', orderId: id, data } });
  expect((await update({ status: 'approved' })).status()).toBe(200);
  expect((await update({ status: 'billed', prices: { lunch: 10 }, totalAmount: 600 })).status()).toBe(200);
  const { invoiceNo } = await readOrder(request, id) as { invoiceNo: string };
  const reminders = async () => (await (await request.get(MAIL_SINK_URL)).json() as { raw: string }[])
    .filter((mail) => /^Subject: .*Ingatan/m.test(mail.raw) && mail.raw.includes(invoiceNo));
  const prepare = () => request.post('/api/admin/invoice-email-preview', {
    headers: bearer(admin), data: { orderId: id, email: CUSTOMER_EMAIL, lang: 'bm', submissionMode: 'payment_reminder' },
  });
  const send = (previewId: string) => request.post('/api/send-invoice', { headers: bearer(admin), data: { previewId } });
  const pay = (paymentStatus: string) => request.patch(`/api/admin/orders/${id}/payment`, { headers: bearer(admin), data: { paymentStatus } });

  expect((await prepare()).status(), 'billed today').toBe(409);
  await backdateBilling(request, id, 31);
  const first = await prepare();
  expect(first.status(), await first.text()).toBe(200);
  expect((await pay('paid')).status()).toBe(200);
  expect((await send((await first.json()).preview.id)).status(), 'paid after it was prepared').toBe(409);
  expect((await pay('unpaid')).status()).toBe(200);

  const { preview } = await (await prepare()).json();
  expect(await reminders(), 'nothing goes out by itself').toHaveLength(0);
  expect((await send(preview.id)).status()).toBe(202);
  await expect.poll(async () => (await reminders()).length, { timeout: 60_000 }).toBe(1);
  await expect.poll(async () => (await readOrder(request, id)).paymentReminderStatus).toBe('delivered');
  expect((await prepare()).status(), 'once a day').toBe(409);
});
