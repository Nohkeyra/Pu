import { useRememberedListScroll } from '@/hooks/ui/useRememberedView';
import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  CheckCheck,
  Send,
  FileSpreadsheet,
  Inbox,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { ToastVariant } from '@/components/ui/Toast';
import { Switch } from '@/components/ui/switch';
import { isOrderUnpaid } from '@/lib/paymentReminder';
import { adminEventLabel } from '@/lib/adminOrderFilters';
import { formatRinggit } from '@/lib/utils';
import { hasPositiveOrderPricing } from '@/lib/adminKpiStats';
import type { Order } from '@/types';
import { AdminOrdersExportSheet } from './AdminOrdersExportSheet';
import { EmptyState } from '@/components/ui/EmptyState';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { AdminOrderRow } from './AdminOrderRow';
import { triggerLightImpact } from '@/lib/haptics';

import { List, type RowComponentProps } from 'react-window';
import type { ComponentProps } from 'react';

type OrderCardProps = ComponentProps<typeof AdminOrderRow>;
type OrderListRowProps = Pick<OrderCardProps, 'language' | 'isSelectMode' | 'getStatusBadge' |
  'handleToggleOrderSelect' | 'setStarredOrderIds' | 'onReadOrder' | 'openOrderDetail' |
  'openSendDialog' | 'handleDelete' | 'setLongPressedOrder'> & {
    records: Order[];
    selectedOrderIds: Set<string>;
    starredOrderIds: Set<string>;
  };

function OrderListRow({
  index, style, ariaAttributes, records, selectedOrderIds, starredOrderIds, ...rowProps
}: RowComponentProps<OrderListRowProps>) {
  const order = records[index];
  return (
    <AdminOrderRow
      key={order.id || order.orderId || index}
      {...rowProps}
      style={style}
      ariaAttributes={ariaAttributes}
      order={order}
      isSelected={Boolean(order.id && selectedOrderIds.has(order.id))}
      isStarred={Boolean(order.id && starredOrderIds.has(order.id))}
      formattedHeaderDate={adminEventLabel(order, rowProps.language)}
      clientName={order.to || order.name || order.company || '—'}
      totalAmount={order.totalAmount != null ? formatRinggit(Number(order.totalAmount)) : ''}
    />
  );
}

export function AdminOrdersTab({
  viewScope = 'admin',
  prepareConsolidateModal,
  onReadOrder,
  orders,
  t,
  language,
  filteredOrders: searchedOrders,
  hasSearch,
  cancelRequests,
  isSelectMode,
  setIsSelectMode,
  filterBySameEmail = true,
  setFilterBySameEmail,
  selectedOrderIds,
  setSelectedOrderIds,
  getStatusBadge,
  handleToggleOrderSelect,
  openOrderDetail,
  openSendDialog,
  handleDelete,
  handleBatchDelete,
  handleAnswerCancellation,
  handleUpdateStatus,
  toast,
  toolsSlot,
}: {
  /** Where Select and Export sit: the results line of the search bar. */
  toolsSlot?: HTMLElement | null;
  viewScope?: string;
  onReadOrder?: (order: Order) => void;
  orders: Order[];
  t: (key: string) => string;
  language: string;
  filteredOrders: Order[];
  /** Opens the consolidated invoice dialog for the current selection. */
  prepareConsolidateModal?: () => void;
  hasSearch: boolean;
  cancelRequests: Order[];
  isSelectMode: boolean;
  setIsSelectMode: (v: boolean) => void;
  filterBySameEmail?: boolean;
  setFilterBySameEmail?: (v: boolean) => void;
  selectedOrderIds: Set<string>;
  setSelectedOrderIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  getStatusBadge: (status?: string) => React.ReactNode;
  handleToggleOrderSelect: (id?: string) => void;
  openOrderDetail: (order: Order) => void;
  openSendDialog: (order: Order) => void;
  handleDelete: (orderId: string) => void;
  handleBatchDelete?: (orderIds: string[]) => Promise<void>;
  handleAnswerCancellation: (orderId: string) => void;
  handleUpdateStatus?: (id: string, status: string) => void;
  toast: (opts: { title?: string; description?: string; variant?: ToastVariant }) => void;
}) {
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [starredOrderIds, setStarredOrderIds] = useState<Set<string>>(new Set());
  const rememberedListRef = useRememberedListScroll(viewScope + ':orders:listScroll');
  const [longPressedOrder, setLongPressedOrder] = useState<Order | null>(null);

  // Rows are virtualised, so their height is fixed: two lines, or three where a
  // narrow screen or large text (Settings > Text size) wraps the facts.
  const [rowHeight, setRowHeight] = useState(76);
  useEffect(() => {
    const measure = () => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      setRowHeight(Math.round(rem * (window.innerWidth / rem < 24 ? 6.25 : 4.75)));
    };
    measure();
    window.addEventListener('resize', measure, { passive: true });
    return () => window.removeEventListener('resize', measure);
  }, []);

  const tools = (
    <div className="admin-list-tools">
      <Button id="admin-select-btn" variant="outline" size="compact" aria-pressed={isSelectMode} onClick={() => {
        setIsSelectMode(!isSelectMode);
        if (isSelectMode) setSelectedOrderIds(new Set());
      }}>
        {isSelectMode ? t('admin_select_done') : t('admin_select')}
      </Button>
      <Button id="admin-export-btn" variant="outline" size="compact" onClick={() => {
        triggerLightImpact();
        setIsExportOpen(true);
      }}>
        {t('admin_export')}
      </Button>
    </div>
  );
  // The cancellation view answers each request above; a second copy of the same orders helps only to tick them.
  const listed = cancelRequests.length > 0 && !isSelectMode
    ? searchedOrders.filter((order) => !cancelRequests.includes(order))
    : searchedOrders;
  const allSelected = searchedOrders.length > 0 && searchedOrders.every((o) => o.id && selectedOrderIds.has(o.id));

  return (
    <>
      {toolsSlot ? createPortal(tools, toolsSlot) : tools}

      {cancelRequests.length > 0 && (
        <section className="admin-cancel-requests" aria-label={t('cancellation_requests')}>
          {cancelRequests.map((order, idx) => (
            <div key={order.id || `cancel-${idx}`}>
              <button type="button" onClick={() => openOrderDetail(order)}>
                <strong>{order.to || order.name}</strong>
                <span>{adminEventLabel(order, language)} · {order.quantity} pax</span>
              </button>
              <Button size="compact" onClick={() => order.id && handleAnswerCancellation(order.id)}>
                {t('admin_cancel_request_answer')}
              </Button>
            </div>
          ))}
        </section>
      )}

      {isSelectMode && (
        <div className="admin-select-bar" role="group" aria-label={t('admin_select')}>
          <label htmlFor="email-filter-toggle">
            <Switch
              id="email-filter-toggle"
              checked={filterBySameEmail}
              onCheckedChange={(checked) => setFilterBySameEmail?.(checked)}
            />
            {t('admin_same_email')}
          </label>
          {searchedOrders.length > 0 && (
            <Button
              variant="ghost"
              size="compact"
              onClick={() => {
                if (allSelected) {
                  setSelectedOrderIds(new Set());
                  return;
                }
                let toSelect = searchedOrders.filter((o) => Boolean(o.id));
                if (filterBySameEmail) {
                  const emailOf = (o: Order) => String(o.email || '').trim().toLowerCase();
                  const target = toSelect.map(emailOf).find(Boolean);
                  if (target) toSelect = toSelect.filter((o) => emailOf(o) === target);
                }
                setSelectedOrderIds(new Set(toSelect.map((o) => o.id!)));
              }}
            >
              <CheckCheck className="size-4" aria-hidden="true" />
              {allSelected ? t('deselect_all') : t('select_all_orders')}
            </Button>
          )}
          {selectedOrderIds.size > 0 && handleBatchDelete && (
            <Button
              variant="outline"
              size="compact"
              className="admin-select-delete"
              onClick={async () => {
                await handleBatchDelete(Array.from(selectedOrderIds));
                setSelectedOrderIds(new Set());
              }}
            >
              <Trash2 className="size-4" aria-hidden="true" />
              {t('admin_delete')} ({selectedOrderIds.size})
            </Button>
          )}
        </div>
      )}

      {(listed.length > 0 || cancelRequests.length === 0) && (
        <div className="admin-rows admin-order-list">
          {listed.length === 0 ? (
            <EmptyState
              className="m-4"
              icon={<Inbox className="w-10 h-10 opacity-70" aria-hidden />}
              title={
                hasSearch
                  ? language === 'bm'
                    ? 'Tiada hasil carian'
                    : 'No matching orders'
                  : t('no_orders') || 'No orders'
              }
              description={
                hasSearch
                  ? language === 'bm'
                    ? 'Cuba tukar kata kunci atau kosongkan carian.'
                    : 'Try a different keyword or clear the search.'
                  : language === 'bm'
                    ? 'Laraskan penapis tarikh atau tunggu tempahan baharu.'
                    : 'Adjust date filters or wait for new orders.'
              }
            />
          ) : (
            <List
              listRef={rememberedListRef}
              style={{ height: Math.min(listed.length * rowHeight, 900), width: '100%' }}
              rowCount={listed.length}
              rowHeight={rowHeight}
              rowProps={{
                records: listed, selectedOrderIds, starredOrderIds, language, isSelectMode, getStatusBadge,
                handleToggleOrderSelect, setStarredOrderIds, onReadOrder, openOrderDetail, openSendDialog,
                handleDelete, setLongPressedOrder,
              }}
              rowComponent={OrderListRow}
            />
          )}
        </div>
      )}

      <AdminOrdersExportSheet
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        filteredOrders={searchedOrders}
        selectedOrdersSource={orders}
        selectedOrderIds={selectedOrderIds}
        setSelectedOrderIds={setSelectedOrderIds}
        prepareConsolidateModal={prepareConsolidateModal}
        language={language}
        toast={toast}
      />

      <Dialog open={!!longPressedOrder} onOpenChange={(open) => !open && setLongPressedOrder(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{language === 'bm' ? 'Tindakan pantas' : 'Quick actions'}</DialogTitle>
            <DialogDescription className="break-words">
              {longPressedOrder?.to || longPressedOrder?.name}
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-2">
            {longPressedOrder?.status !== 'approved' &&
              longPressedOrder?.status !== 'billed' &&
              longPressedOrder?.status !== 'cancel_requested' &&
              longPressedOrder?.status !== 'cancelled' && (
                <Button
                  variant="outline"
                  className="w-full justify-start"
                  onClick={() => {
                    if (longPressedOrder?.id && handleUpdateStatus) {
                      handleUpdateStatus(longPressedOrder.id, 'approved');
                      setLongPressedOrder(null);
                    }
                  }}
                >
                  <Check className="size-4" aria-hidden="true" />
                  {language === 'bm' ? 'Luluskan tempahan' : 'Approve order'}
                </Button>
              )}

            {longPressedOrder?.status === 'approved' && (
              <Button
                variant="outline"
                className="w-full justify-start"
                onClick={() => {
                  if (!longPressedOrder?.id) return;
                  if (hasPositiveOrderPricing(longPressedOrder)) {
                    if (handleUpdateStatus) {
                      handleUpdateStatus(longPressedOrder.id, 'billed');
                    }
                  } else {
                    openOrderDetail(longPressedOrder);
                  }
                  setLongPressedOrder(null);
                }}
              >
                <FileSpreadsheet className="size-4" aria-hidden="true" />
                {hasPositiveOrderPricing(longPressedOrder)
                  ? language === 'bm'
                    ? 'Tandakan sebagai dibilkan'
                    : 'Mark as billed'
                  : language === 'bm'
                    ? 'Tetapkan harga dan bilkan'
                    : 'Set pricing & bill'}
              </Button>
            )}

            <Button
              variant="outline"
              className="w-full justify-start"
              onClick={() => {
                if (longPressedOrder) {
                  openSendDialog(longPressedOrder);
                  setLongPressedOrder(null);
                }
              }}
            >
              <Send className="size-4" aria-hidden="true" />
              {language === 'bm' ? 'Hantar invois' : 'Send invoice'}
            </Button>

            {longPressedOrder && !isOrderUnpaid(longPressedOrder) && (
            <Button
              variant="ghost"
              className="mt-2 w-full justify-start text-[var(--ui-delete-text)] dark:text-[var(--ui-delete-text)]"
              onClick={() => {
                if (longPressedOrder?.id) {
                  handleDelete(longPressedOrder.id);
                  setLongPressedOrder(null);
                }
              }}
            >
              <Trash2 className="size-4" aria-hidden="true" />
              {language === 'bm' ? 'Padam tempahan' : 'Delete order'}
            </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
export default AdminOrdersTab;
