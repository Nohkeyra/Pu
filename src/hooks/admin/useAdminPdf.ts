import { hasIssuedInvoice } from '@/lib/invoiceBatch';
import { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type { Order } from '@/types';
import { getApiUrl } from '@/lib/api';
import { documentFileName, getOrderDocumentNo } from '@/lib/utils';
import type { ToastVariant } from '@/components/ui/Toast';

interface UseAdminPdfProps {
  t: (key: string) => string;
  language: string;
  toast: (opts: { title: string; description?: string; variant?: ToastVariant }) => void;
  authHeaders: () => HeadersInit;
}

export function useAdminPdf({ t, language, toast, authHeaders }: UseAdminPdfProps) {
  const [generatingInvoice, setGeneratingInvoice] = useState<string | null>(null);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [previewPdfUrl, setPreviewPdfUrl] = useState('');
  const [previewFileName, setPreviewFileName] = useState('');
  const [isGeneratingConsolidated, setIsGeneratingConsolidated] = useState(false);
  const [consolidatedInvoiceNo, setConsolidatedInvoiceNo] = useState('');
  const [showConsolidateModal, setShowConsolidateModal] = useState(false);

  const handlePreviewPDF = async (order: Order, isFinal: boolean, revisionId?: string) => {
    isFinal = Boolean(revisionId) || (isFinal && hasIssuedInvoice(order));
    if (!order.id) return;
    setGeneratingInvoice(order.id);
    try {
      if (!order.id) throw new Error('Missing database ID');
      // File names carry only numbers stored on the order, never one made up from its ID.
      const invoiceNo = revisionId
        ? order.invoiceNo || order.officialInvoiceNo
        : isFinal ? order.invoiceBatchNo || getOrderDocumentNo(order) : order.quoteNo;
      const fileName = documentFileName(isFinal ? 'Invoice' : 'Quotation', invoiceNo, revisionId ? `_${revisionId}` : '');
      const path = revisionId
        ? `/api/admin/invoice/${encodeURIComponent(order.id)}/revisions/${encodeURIComponent(revisionId)}/pdf`
        : `/api/invoice/${order.id}/pdf?final=${isFinal}&lang=${language === 'en' ? 'en' : 'bm'}`;

      const serverRes = await fetch(
        getApiUrl(path),
        { headers: authHeaders(), signal: AbortSignal.timeout(30_000) }
      );
      if (!serverRes.ok) throw new Error('Failed to generate PDF from server');

      const blob = await serverRes.blob();
      const pdfDataUri = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });

      setPreviewPdfUrl(pdfDataUri);
      setPreviewFileName(fileName);
      setIsPreviewOpen(true);

      if (Capacitor.isNativePlatform()) {
        const base64Data = pdfDataUri.split(',')[1];
        await Filesystem.writeFile({
          path: fileName,
          data: base64Data,
          directory: Directory.Cache,
        });
      }
    } catch (error) {
      toast({ title: t('error'), description: String(error), variant: 'error' });
    } finally {
      setGeneratingInvoice(null);
    }
  };

  const handleDownloadPDF = async (order: Order, isFinal: boolean) => {
    isFinal = isFinal && hasIssuedInvoice(order);
    if (!order.id) return;
    setGeneratingInvoice(order.id);

    try {
      const invoiceNo = isFinal ? order.invoiceBatchNo || getOrderDocumentNo(order) : order.quoteNo;
      const fileName = documentFileName(isFinal ? 'Invoice' : 'Quotation', invoiceNo);

      const serverRes = await fetch(
        getApiUrl(`/api/invoice/${order.id}/pdf?final=${isFinal}&lang=${language === 'en' ? 'en' : 'bm'}`),
        { headers: authHeaders(), signal: AbortSignal.timeout(30_000) }
      );
      if (!serverRes.ok) throw new Error('Failed to download PDF from server');
      const pdfBlob = await serverRes.blob();

      if (Capacitor.isNativePlatform()) {
        const pdfDataUri = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(reader.result as string);
          reader.onerror = reject;
          reader.readAsDataURL(pdfBlob);
        });
        const base64Data = pdfDataUri.split(',')[1];

        const savedFile = await Filesystem.writeFile({
          path: fileName,
          data: base64Data,
          directory: Directory.Cache,
        });
        await Share.share({ title: fileName, url: savedFile.uri });
      } else {
        const url = URL.createObjectURL(pdfBlob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch (error) {
      console.error(error);
      toast({ title: t('error'), description: String(error), variant: 'error' });
    } finally {
      setGeneratingInvoice(null);
    }
  };

  const prepareConsolidateModal = async (orders: Order[] = []) => {
    const batchNo = orders[0]?.invoiceBatchNo || orders[0]?.consolidatedInvoiceNo;
    if (batchNo) {
      if (
        orders.some((order) => (order.invoiceBatchNo || order.consolidatedInvoiceNo) !== batchNo)
      ) {
        toast({
          title: t('error'),
          description:
            'Pilih tempahan daripada invois tersimpan yang sama / Select orders from the same saved invoice.',
          variant: 'error',
        });
        return;
      }
      setConsolidatedInvoiceNo(batchNo);
      setShowConsolidateModal(true);
      return;
    }
    try {
      const res = await fetch(getApiUrl('/api/admin/next-invoice-number'), {
        headers: authHeaders(),
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.nextInvoiceNo)
        throw new Error(data.error || 'Unable to reserve invoice number.');
      setConsolidatedInvoiceNo(data.nextInvoiceNo);
      setShowConsolidateModal(true);
    } catch (error) {
      toast({ title: t('error'), description: String(error), variant: 'error' });
    }
  };

  const handleGenerateConsolidatedInvoice = async (
    orders: Order[],
    withNotes: boolean,
    customInvoiceNo?: string,
    billingAddress?: string
  ) => {
    setIsGeneratingConsolidated(true);
    try {
      const desiredInvoiceNo = customInvoiceNo?.trim() || consolidatedInvoiceNo?.trim();
      const orderIds = orders.map((o) => o.id).filter(Boolean);

      if (!desiredInvoiceNo) throw new Error('Reserve an invoice number before confirming.');
      const existingBatch = orders[0]?.invoiceBatchNo || orders[0]?.consolidatedInvoiceNo;
      let finalInvoiceNo = existingBatch || desiredInvoiceNo;
      if (!existingBatch) {
        const res = await fetch(getApiUrl('/api/admin/commit-consolidated-invoice'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHeaders() },
          body: JSON.stringify({
            orderIds,
            invoiceNo: desiredInvoiceNo,
            includeNotes: withNotes,
            billingAddress,
            lang: language,
          }),
        });
        const saved = await res.json();
        if (!res.ok || !saved.success || !saved.invoiceNo)
          throw new Error(saved.error || 'Unable to save invoice.');
        finalInvoiceNo = saved.invoiceNo;
      }

      // 2. Fetch the PDF from the server
      const pdfRes = await fetch(getApiUrl('/api/admin/consolidated-invoice/pdf'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(),
        },
        body: JSON.stringify({ invoiceNo: finalInvoiceNo }),
        signal: AbortSignal.timeout(30_000),
      });

      if (!pdfRes.ok) throw new Error('Failed to generate consolidated PDF from server');
      const pdfBlob = await pdfRes.blob();

      const fileName = `Invoice_${finalInvoiceNo}.pdf`;

      if (Capacitor.isNativePlatform()) {
        const pdfDataUri = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(reader.result as string);
          reader.onerror = reject;
          reader.readAsDataURL(pdfBlob);
        });
        const base64Data = pdfDataUri.split(',')[1];

        const savedFile = await Filesystem.writeFile({
          path: fileName,
          data: base64Data,
          directory: Directory.Cache,
        });
        await Share.share({ title: fileName, url: savedFile.uri });
      } else {
        const url = URL.createObjectURL(pdfBlob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.click();
        URL.revokeObjectURL(url);
      }

      setShowConsolidateModal(false);
      toast({
        title: t('success'),
        description: `${language === 'bm' ? 'Invois disimpan' : 'Invoice saved'}: ${finalInvoiceNo}`,
        variant: 'success',
      });
      return finalInvoiceNo;
    } catch (error) {
      // Keep the same reserved number available after a failed PDF/download retry.
      setShowConsolidateModal(true);
      toast({ title: t('error'), description: String(error), variant: 'error' });
      return null;
    } finally {
      setIsGeneratingConsolidated(false);
    }
  };

  /** Real server PDF for the selection, rendered without saving anything. */
  const previewConsolidatedInvoice = async (
    orders: Order[],
    withNotes: boolean,
    billingAddress: string
  ): Promise<Blob> => {
    const res = await fetch(getApiUrl('/api/admin/consolidated-invoice/preview'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({
        orderIds: orders.map((order) => order.id).filter(Boolean),
        invoiceNo: consolidatedInvoiceNo,
        includeNotes: withNotes,
        billingAddress,
        lang: language,
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      throw new Error(data?.error || (language === 'bm' ? 'Gagal menjana preview.' : 'Unable to render the preview.'));
    }
    return res.blob();
  };

  return {
    generatingInvoice,
    isPreviewOpen,
    setIsPreviewOpen,
    previewPdfUrl,
    previewFileName,
    isGeneratingConsolidated,
    consolidatedInvoiceNo,
    setConsolidatedInvoiceNo,
    showConsolidateModal,
    setShowConsolidateModal,
    handlePreviewPDF,
    handleDownloadPDF,
    prepareConsolidateModal,
    handleGenerateConsolidatedInvoice,
    previewConsolidatedInvoice,
  };
}
