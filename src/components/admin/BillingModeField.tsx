import type { Order } from '@/types';
import { hasIndividualInvoice, type BillingMode } from '@/lib/billingMode';
import { getAdminOfficialInvoiceNo } from '@/lib/adminOrderFilters';

interface Props {
  order: Order;
  mode: BillingMode;
  onModeChange: (mode: BillingMode) => void;
  clientDefaultMode: BillingMode;
  onSetClientDefault: (mode: BillingMode) => void;
  savingClientDefault: boolean;
  language: string;
}

/**
 * Chooses how this order is invoiced when its prices are saved. One order, one invoice:
 * once an invoice exists (its own or a consolidated page) the choice is shown, not offered.
 */
export function BillingModeField({
  order, mode, onModeChange, clientDefaultMode, onSetClientDefault, savingClientDefault, language,
}: Props) {
  const bm = language === 'bm';
  const client = order.to || order.company || (bm ? 'klien ini' : 'this client');

  if (order.invoiceBatchNo) {
    return (
      <p className="admin-billing-mode-note" role="note">
        {bm ? 'Dalam invois konsolidasi ' : 'On consolidated invoice '}
        <strong>{order.invoiceBatchNo}</strong>
        {order.consolidatedInvoiceNo && order.consolidatedInvoiceNo !== order.invoiceBatchNo
          ? ` (${bm ? 'halaman' : 'page'} ${order.consolidatedInvoiceNo})` : ''}
      </p>
    );
  }
  if (hasIndividualInvoice(order)) {
    return (
      <p className="admin-billing-mode-note" role="note">
        {bm ? 'Invois individu ' : 'Individual invoice '}
        <strong>{getAdminOfficialInvoiceNo(order) || order.invoiceNo}</strong>
        {bm ? ' sudah dikeluarkan.' : ' already issued.'}
      </p>
    );
  }

  const options: Array<{ value: BillingMode; title: string; detail: string }> = [
    {
      value: 'individual',
      title: bm ? 'Invois individu' : 'Individual invoice',
      detail: bm ? 'Nombor RW diberi dan invois dikeluarkan sekarang.' : 'An RW number is given and the invoice is issued now.',
    },
    {
      value: 'consolidated',
      title: bm ? 'Simpan untuk invois konsolidasi' : 'Hold for a consolidated invoice',
      detail: bm
        ? 'Harga disimpan sahaja. Nombor RW diberi bila invois konsolidasi disahkan.'
        : 'Prices are saved only. The RW number comes when the consolidated invoice is confirmed.',
    },
  ];

  return (
    <fieldset className="admin-billing-mode">
      <legend>{bm ? 'Cara bil' : 'Billing'}</legend>
      {options.map((option) => (
        <label key={option.value} className="admin-billing-mode-option">
          <input
            type="radio"
            name={`billing-mode-${order.id}`}
            value={option.value}
            checked={mode === option.value}
            onChange={() => onModeChange(option.value)}
          />
          <span>
            <strong>{option.title}</strong>
            <small>{option.detail}</small>
          </span>
        </label>
      ))}
      <label className="admin-billing-mode-default">
        <input
          type="checkbox"
          checked={clientDefaultMode === 'consolidated'}
          disabled={savingClientDefault}
          onChange={(event) => onSetClientDefault(event.target.checked ? 'consolidated' : 'individual')}
        />
        <span>
          {bm ? `Bil ${client} secara konsolidasi secara lalai` : `Bill ${client} on consolidated invoices by default`}
        </span>
      </label>
    </fieldset>
  );
}
