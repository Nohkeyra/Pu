import { useState } from 'react';
import { ChevronRight, FileSpreadsheet, FileText, Loader2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { Order } from '@/types';
import type { ToastVariant } from '@/components/ui/Toast';
import { exportOrdersAsCsv } from '@/lib/exportUtils';
import { triggerLightImpact, triggerNotification, NotificationType } from '@/lib/haptics';

interface AdminOrdersExportSheetProps {
  isOpen: boolean;
  onClose: () => void;
  /** All orders currently visible under the active filters (date-range etc). */
  filteredOrders: Order[];
  selectedOrdersSource?: Order[];
  /** Order IDs the admin has ticked in Select Mode (may be empty). */
  selectedOrderIds: Set<string>;
  language: string;
  toast: (opts: { title: string; description?: string; variant?: ToastVariant }) => void;
  /**
   * Opens the existing consolidated-invoice confirmation flow (fetches the
   * next invoice number, then shows the notes-inclusion modal). Reused as-is
   * rather than duplicating that logic here — see handleGenerateConsolidatedInvoice
   * in AdminPanel.tsx for the actual PDF generation and its single-client
   * enforcement.
   */
  prepareConsolidateModal?: () => void;
  /** Same selection setter Select Mode uses elsewhere in this tab. */
  setSelectedOrderIds: React.Dispatch<React.SetStateAction<Set<string>>>;
}

type ActiveFormat = 'csv' | null;

/**
 * Download the ticked orders, or every order in the list when none is ticked.
 * Uses the shared Dialog, so it looks and behaves like every other dialog.
 *
 * PDF export does not do its own generation here — it hands off to the
 * existing consolidated-invoice flow in AdminPanel (prepareConsolidateModal),
 * which already enforces single-client selection and fetches a real invoice
 * number. This sheet's job for PDF is only: (1) auto-select all visible
 * orders if nothing is selected yet, then (2) open that existing flow.
 */
export function AdminOrdersExportSheet({
  isOpen,
  onClose,
  filteredOrders,
  selectedOrdersSource = filteredOrders,
  selectedOrderIds,
  language,
  toast,
  prepareConsolidateModal,
  setSelectedOrderIds,
}: AdminOrdersExportSheetProps) {
  const [busyFormat, setBusyFormat] = useState<ActiveFormat>(null);
  const isBm = language === 'bm';

  const hasSelection = selectedOrderIds.size > 0;
  const targetOrders = hasSelection
    ? selectedOrdersSource.filter(o => o.id && selectedOrderIds.has(o.id))
    : filteredOrders;

  const heading = isBm ? 'Muat turun' : 'Download';
  const subheading = hasSelection
    ? `${targetOrders.length} ${isBm ? 'tempahan dipilih' : 'selected orders'}`
    : `${targetOrders.length} ${isBm ? 'tempahan dalam senarai' : 'orders in the list'}`;

  const runCsv = async () => {
    triggerLightImpact();
    if (targetOrders.length === 0) {
      toast({
        title: isBm ? 'Tiada rekod' : 'No Records',
        description: isBm ? 'Tiada tempahan untuk dieksport' : 'There are no orders to export',
        variant: 'warning',
      });
      return;
    }
    setBusyFormat('csv');
    try {
      await exportOrdersAsCsv(targetOrders, toast, isBm);
      triggerNotification(NotificationType.Success);
      onClose();
    } finally {
      setBusyFormat(null);
    }
  };

  const runPdf = () => {
    triggerLightImpact();
    if (targetOrders.length === 0) {
      toast({
        title: isBm ? 'Tiada rekod' : 'No Records',
        description: isBm ? 'Tiada tempahan untuk dieksport' : 'There are no orders to export',
        variant: 'warning',
      });
      return;
    }
    // "Download all" case: nothing ticked yet in Select Mode, so auto-select
    // every currently-visible order before handing off. If those orders span
    // more than one client, the downstream consolidated-invoice flow will
    // reject with its own toast — that's expected (see conversation: PDF
    // bulk-export across clients is an accepted edge case, not something
    // this sheet auto-splits).
    if (!hasSelection) {
      setSelectedOrderIds(new Set(targetOrders.filter(o => o.id).map(o => o.id!)));
    }
    onClose();
    // Deferred so the selection state above has committed before the
    // existing consolidated-invoice flow reads selectedOrderIds.
    setTimeout(() => {
      if (prepareConsolidateModal) prepareConsolidateModal();
    }, 0);
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle id="export-sheet-title">{heading}</DialogTitle>
          <DialogDescription>{subheading}</DialogDescription>
        </DialogHeader>
        <div className="admin-rows">
          <button type="button" className="admin-row-button" onClick={runCsv} disabled={busyFormat !== null}>
            {busyFormat === 'csv'
              ? <Loader2 size={20} className="animate-spin" aria-hidden="true" />
              : <FileSpreadsheet size={20} aria-hidden="true" />}
            <span>
              <strong>{isBm ? 'Senarai tempahan (CSV)' : 'Order list (CSV)'}</strong>
              <small>{isBm ? 'Untuk Excel atau Google Sheets' : 'For Excel or Google Sheets'}</small>
            </span>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
          <button type="button" className="admin-row-button" onClick={runPdf} disabled={busyFormat !== null || !prepareConsolidateModal}>
            <FileText size={20} aria-hidden="true" />
            <span>
              <strong>{isBm ? 'Invois konsolidasi (PDF)' : 'Consolidated invoice (PDF)'}</strong>
              <small>{isBm ? 'Satu pelanggan sahaja' : 'One client only'}</small>
            </span>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default AdminOrdersExportSheet;
