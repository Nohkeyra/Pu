import type { FinanceEmailApproval } from './lib/financeEmailApproval';
import type { DeliveryStage, RiderSession } from './lib/riderTracking';
export interface NotificationSettings {
  orderStatus: boolean;
  billedUpdates: boolean;
  cancelApproval: boolean;
}

export interface SavedLocation {
  id: string;
  label: string;
  address: string;
  details?: string;
  isDefault?: boolean;
}

export interface UserProfile {
  name: string;
  email: string;
  contact: string;
  to: string;
  attn: string;
  department?: string;
  division?: string;
  initials?: string;
  initialIdentifier?: string;
  companyCode?: string;
  updatedAt?: string;
  notificationSettings?: NotificationSettings;
  notifyOrderStatus?: boolean;
  notifyBilledUpdates?: boolean;
  notifyCancelApproval?: boolean;
  savedLocations?: SavedLocation[];
  /** Finance office of the customer's department and its answer. Written by the server only (src/lib/financeEmailApproval.ts). */
  financeEmail?: string;
  financeEmailApproval?: FinanceEmailApproval;
  /** Full billing address for the invoice "KEPADA / TO" box; filled on the next order. */
  billingAddress?: string;
}

export interface CompanyPreset {
  id: string;
  userId: string;
  presetName: string;
  companyName: string;
  department?: string;
  division?: string;
  initials?: string;
  initialIdentifier?: string;
  billingAddress: string;
  deliveryAddress: string;
  contactName: string;
  contactPhone: string;
  contactEmail: string;
  createdAt: string;
}

export interface AuditLogDocument {
  id: string;
  action: string;
  performedBy: string;
  performedByName: string;
  targetType: 'order' | 'invoice' | 'preset';
  targetId: string;
  details?: string;
  timestamp: string;
}

export interface ExportColumnOptions {
  date: boolean;
  invoiceNo: boolean;
  client: boolean;
  contact: boolean;
  emailPhone: boolean;
  location: boolean;
  pax: boolean;
  meals: boolean;
  menu: boolean;
  totalAmount: boolean;
  status: boolean;
  notes: boolean;
}

export interface RiderLocation {
  lat: number;
  lng: number;
  heading?: number;
  speed?: number;
  updatedAt: string;
  active?: boolean;
  riderName?: string;
  riderPhone?: string;
  accuracy?: number;
  source?: 'gps';
  capturedAt?: string;
  sessionId?: string;
  sequence?: number;
}

export interface Order {
  id?: string;
  userId?: string;
  presetId?: string | null;
  billingAddress?: string;
  invoiceBatchNo?: string;
  /** 'consolidated': priced, waiting for a consolidated invoice page (no own RW). */
  billingMode?: 'individual' | 'consolidated';
  invoiceDocumentId?: string;
  consolidatedInvoiceNo?: string;
  to: string;
  department?: string;
  division?: string;
  initials?: string;
  initialIdentifier?: string;
  attn?: string;
  name: string;
  contact: string;
  phone?: string;
  email: string;
  /** Finance office that accepted: gets the invoice, with a copy to `email`. Never printed on an invoice. */
  financeEmail?: string;
  date?: string | Date;
  dateTime: string;
  location: string;
  /** Customer's block / floor / room note for the rider. Never on invoices. */
  locationDetails?: string;
  locationCoordinates?: { lat: number; lng: number };
  /** Largest pax of any meal when paxByMeal is stored. */
  quantity: number;
  /** Pax per meal when the meals differ (keys as in meals); validated by normalizePaxByMeal. */
  paxByMeal?: Record<string, number>;
  meals: ('breakfast' | 'lunch' | 'hi_tea' | string)[];
  preparationType?: 'meal_box' | 'buffet';
  invoiceEmailHandled?: boolean;
  invoiceEmailSentAt?: string;
  menu?: string;
  /** Invoice menu per meal (keys from src/lib/menuByMeal.ts), set by the server on create for multi-meal orders. */
  menuByMeal?: Partial<Record<string, string>>;
  notes?: string;
  time?: string;
  prices?: Record<string, number>;
  delivery?: unknown;
  deliveryCharge?: number;
  serviceChargeRate?: number;
  serviceChargeAmount?: number;
  totalAmount?: number;
  invoiceNo?: string;
  quoteNo?: string;
  orderId?: string;
  officialInvoiceNo?: string;
  invoiceLayoutVersion?: 4;
  companyCode?: string;
  collectorSubmittedAt?: string;
  lang?: 'en' | 'bm';
  status?:
    | 'pending'
    | 'approved'
    | 'billed'
    | 'in_transit'
    | 'cancel_requested'
    | 'cancelled'
    | 'rejected'
    | 'delivered'
    | 'completed';
  rejectionReason?: string;
  /** Code picked when the owner rejected the order (src/lib/rejectionReasons.ts). */
  rejectionReasonCode?: string;
  riderLocation?: RiderLocation;
  riderTrackingSession?: RiderSession;
  /** Rider progress, kept apart from the billing `status`. */
  deliveryStage?: DeliveryStage;
  deliveryStageAt?: string;
  otwBatchId?: string;
  createdAt?: { seconds: number; nanoseconds: number } | string | Date;
  updatedAt?: { seconds: number; nanoseconds: number } | string | Date;
  approvedAt?: string;
  billedAt?: string;
  cancelledAt?: string;
  /** What the customer still owes for ingredients or food, in ringgit, recorded by the admin who cancelled. */
  cancellationCharge?: number;
  rejectedAt?: string;
  deletedByAdmin?: boolean;
  deletedByAdminAt?: { seconds: number; nanoseconds: number } | string | Date;
  deletedByUser?: boolean;
  deletedByUserAt?: { seconds: number; nanoseconds: number } | string | Date;
  eventDate?: string | Date;
  eventType?: string;
  guests?: number;
  dishes?: string[];
  company?: string;
  /** Set only by the server: Payment Advice match or an admin correction (src/lib/paymentAdvice.ts). */
  paymentStatus?: 'unpaid' | 'paid';
  /** Set by the server's invoice email queue: queued, processing, delivered, failed, uncertain or skipped_no_email. */
  invoiceDeliveryStatus?: string;
  invoiceDeliveryError?: string;
  /** When the consolidated invoice was issued; the payment reminder counts from here. */
  invoiceIssuedAt?: string;
  /** The last payment reminder (src/lib/paymentReminder.ts), set by the server: queued, delivered, failed or uncertain. */
  paymentReminderStatus?: string;
  paymentReminderAt?: string;
  paymentReminderError?: string | null;
  paidAt?: string;
  paymentVerifiedBy?: 'admin' | 'payment_advice';
  paymentAdviceId?: string;
}

export interface CombinedInvoicePayload {
  orders: Order[];
  includeNotes: boolean;
  lang?: 'en' | 'bm';
}

export interface AdminConflictNotification {
  id: string;
  type: 'pricing_conflict' | string;
  orderId: string;
  invoiceNo?: string | null;
  customerName?: string;
  submittedPrices?: Record<string, number>;
  clientTimestamp?: string | null;
  serverUpdatedAt?: string | null;
  reason?: string;
  dismissed?: boolean;
  createdAt?: string;
}
