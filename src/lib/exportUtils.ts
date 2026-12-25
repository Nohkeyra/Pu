import { format } from 'date-fns';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type { Order } from '@/types';
import { generateOrdersCSV } from './orderExport';
import type { ToastVariant } from '@/components/ui/Toast';

export interface ExportToastFn {
  (opts: { title: string; description?: string; variant?: ToastVariant }): void;
}

/**
 * Shared save/download helper. On native platforms it writes the file to
 * cache and triggers the OS share sheet (same pattern used throughout the
 * app — see ExportOrdersModal.tsx / AdminPanel.tsx consolidated invoice
 * flow). On web it falls back to a normal <a download> click.
 */
async function saveOrShareFile(fileName: string, blob: Blob, base64Data?: string) {
  if (Capacitor.isNativePlatform()) {
    const data = base64Data ?? (await blobToBase64(blob));
    const savedFile = await Filesystem.writeFile({
      path: fileName,
      data,
      directory: Directory.Cache,
    });
    try {
      await Share.share({ title: fileName, url: savedFile.uri });
    } catch (shareErr) {
      // User closing/cancelling the share sheet on Android is a normal action
      console.warn('[Export] Share sheet dismissed or not completed:', shareErr);
    }
  } else {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', fileName);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }
}

/** Native share needs base64; encode the CSV text as UTF-8 so Malay/Jawi text survives. */
function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = reader.result as string;
      resolve(res.split(',')[1]);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

/**
 * Export orders as a CSV table, one row per order. Opens in Excel and
 * Google Sheets. Invoices are not exported here: they use the approved PDF
 * masters (consolidated invoice flow for selected orders).
 */
export async function exportOrdersAsCsv(
  orders: Order[],
  toast: ExportToastFn,
  isBm: boolean
): Promise<void> {
  try {
    if (orders.length === 0) {
      toast({
        title: isBm ? 'Tiada rekod' : 'No Records',
        description: isBm ? 'Tiada rekod untuk dieksport' : 'There are no records to export',
        variant: 'warning',
      });
      return;
    }

    const csv = generateOrdersCSV(orders);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const fileName = `Wawasan_Orders_${format(new Date(), 'yyyyMMdd_HHmm')}.csv`;

    await saveOrShareFile(fileName, blob, utf8ToBase64(csv));

    toast({
      title: isBm ? 'Kejayaan' : 'Success',
      description: isBm ? `${orders.length} tempahan berjaya dieksport` : `${orders.length} order(s) exported successfully`,
      variant: 'success',
    });
  } catch (err) {
    console.error('Failed to export orders CSV:', err);
    toast({
      title: isBm ? 'Ralat' : 'Error',
      description: isBm ? 'Gagal mengeksport fail CSV' : 'Failed to export CSV file',
      variant: 'error',
    });
  }
}
