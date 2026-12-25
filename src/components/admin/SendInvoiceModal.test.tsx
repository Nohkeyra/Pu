import type { ComponentProps, ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Order } from '@/types';
import { SendInvoiceModal } from './SendInvoiceModal';

// The real one opens in a portal, which a static render leaves out.
vi.mock('@/components/ui/dialog', () => {
  const Box = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return { Dialog: Box, DialogContent: Box, DialogHeader: Box, DialogTitle: Box, DialogDescription: Box };
});

type Props = ComponentProps<typeof SendInvoiceModal>;
const nothing = () => {};
const preview = {
  id: 'p1', email: 'kewangan@example.com', cc: '', subject: 'Ingatan bayaran: Invois RW269001', html: '<p>Contoh</p>', text: 'Contoh',
  filename: 'Invoice_RW269001.pdf', invoiceNumbers: ['RW269001'], expiresAt: Date.now() + 60_000,
} as Props['emailPreview'];
const render = (props: Partial<Props>) => renderToStaticMarkup(
  <SendInvoiceModal isOpen onClose={nothing} sendOrder={{ id: 'o1', to: 'Syarikat Contoh', financeEmail: 'kewangan@example.com' } as Order}
    t={(key) => key} recipientEmail="kewangan@example.com" setRecipientEmail={nothing} recipientCc="ahmad@example.com" setRecipientCc={nothing}
    recipientPhone="" setRecipientPhone={nothing} submissionMode="payment_reminder" setSubmissionMode={nothing} collectorEligible={false}
    setCollectorEligible={nothing} supportingFiles={[]} addSupportingFiles={async () => {}} removeSupportingFile={nothing} sendingEmail={false}
    handleSendEmail={nothing} handleSendWhatsApp={nothing} language="bm" prepareEmailPreview={async () => {}} {...props} />,
);

describe('SendInvoiceModal as a payment reminder', () => {
  it('shows the prepared email and one button, without the choices of an invoice', () => {
    const html = render({ emailPreview: preview, emailPdfUrl: 'blob:contoh' });
    for (const text of ['Ingatan bayaran', 'kewangan@example.com', 'ahmad@example.com', 'Hantar ingatan ini']) expect(html).toContain(text);
    for (const text of ['Mod penghantaran', 'Sediakan pratonton', 'WhatsApp']) expect(html).not.toContain(text);
  });

  it('brings the prepare button back when the recipient changes', () => {
    const html = render({});
    expect(html).toContain('Sediakan pratonton');
    expect(html).not.toContain('Hantar ingatan ini');
  });

  it('leaves the invoice email as it was', () => {
    const html = render({ submissionMode: 'standard', emailPreview: preview, emailPdfUrl: 'blob:contoh' });
    for (const text of ['Mod penghantaran', 'Sediakan pratonton', 'Sahkan &amp; hantar e-mel ini']) expect(html).toContain(text);
  });
});
