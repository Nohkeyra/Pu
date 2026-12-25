import nodemailer, { type Transporter } from "nodemailer";
import { getMessaging } from "firebase-admin/messaging";
import { getAdminApp, getFirestore, hasAdminCredentials, type OrderData } from "./firebaseAdmin.js";
import { maskEmail } from "./telemetry.js";
import { addInboxMessage } from "./services/customerInbox.js";
import { rejectionReasonText } from "../src/lib/rejectionReasons.js";
import { hasPositiveOrderPricing } from "../src/lib/adminKpiStats.js";

export function createBrevoTransporter(): Transporter {
  const host = process.env.SMTP_HOST || "smtp-relay.brevo.com";
  const port = Number(process.env.SMTP_PORT) || 2525;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  // Port 465 speaks TLS from the first byte; other ports (2525, 587) upgrade with
  // STARTTLS. Derived from the port only: SMTP_SECURE is not read, so a leftover value
  // in the host's settings cannot switch a working STARTTLS port to direct TLS.
  const secure = port === 465;

  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: {
      user,
      pass,
    },
    family: 4,
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 60_000,
  } as any);
}

export const ENABLE_ORDER_STATUS_NOTIFICATIONS =
  (process.env.ENABLE_ORDER_STATUS_NOTIFICATIONS || "true") !== "false";

export type NotifyLang = "en" | "bm";

export interface StatusCopy {
  subject: string;
  heading: string;
  message: string;
  pushTitle: string;
  pushBody: string;
}

export function escapeHtml(value: unknown): string {
  if (value === undefined || value === null) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function getStatusCopy(
  status: string,
  name: string,
  invoiceNo: string,
  lang: NotifyLang,
  { rejectionReason, cancellationCharge, priced = false }: { rejectionReason?: string; cancellationCharge?: number; priced?: boolean } = {},
): StatusCopy {
  const s = (status || "").toLowerCase();
  const who = name || (lang === "bm" ? "Pelanggan" : "Customer");
  const invoiceSuffix = invoiceNo ? (lang === "bm" ? ` (No. Invois: ${invoiceNo})` : ` (Invoice No: ${invoiceNo})`) : "";
  const charge = cancellationCharge ? `RM ${cancellationCharge.toFixed(2)}` : "";
  const chargeNote = !charge ? "" : lang === "bm"
    ? ` Kos bahan atau makanan yang telah disediakan ialah ${charge}. Sila hubungi restoran untuk urusan bayaran ini.`
    : ` The cost of ingredients or food already prepared is ${charge}. Please contact the restaurant to settle it.`;
  const chargePush = !charge ? "" : lang === "bm" ? ` Kos bahan: ${charge}.` : ` Ingredient cost: ${charge}.`;
  const reasonNote = rejectionReason ? (lang === "bm" ? ` Sebab penolakan: ${rejectionReason}.` : ` Reason for rejection: ${rejectionReason}.`) : "";

  const en: Record<string, StatusCopy> = {
    pending: {
      subject: `Your order is being reviewed${invoiceNo ? ` — ${invoiceNo}` : ""}`,
      heading: "Order Received — Pending Review",
      message: `Hi ${who}, we've received your catering order${invoiceSuffix} and it is currently pending review. We'll update you as soon as it's confirmed.`,
      pushTitle: "Order pending review",
      pushBody: `Your order${invoiceSuffix} is pending review.`,
    },
    approved: {
      subject: `Your order is approved${invoiceNo ? ` — ${invoiceNo}` : ""}`,
      heading: "Order Approved",
      message: `Great news ${who}! Your catering order${invoiceSuffix} has been approved${priced ? " and pricing has been set" : ""}. ${priced ? "" : "We will tell you the price later. "}We look forward to serving you.`,
      pushTitle: "Order approved",
      pushBody: `Your order${invoiceSuffix} has been approved.`,
    },
    billed: {
      subject: `Your invoice is ready${invoiceNo ? ` — ${invoiceNo}` : ""}`,
      heading: "Invoice Issued",
      message: `Hi ${who}, an invoice${invoiceSuffix} has been issued for your catering order. Please check your email for the invoice details.`,
      pushTitle: "Invoice ready",
      pushBody: `Your invoice${invoiceSuffix} is ready.`,
    },
    rejected: {
      subject: `Update on your order${invoiceNo ? ` — ${invoiceNo}` : ""}`,
      heading: "Order Could Not Be Confirmed",
      message: `Hi ${who}, unfortunately we were unable to confirm your catering order${invoiceSuffix} at this time.${reasonNote} Please contact us if you'd like to discuss alternatives.`,
      pushTitle: "Order update",
      pushBody: `There's an update on your order${invoiceSuffix}.`,
    },
    cancel_requested: {
      subject: `Your cancellation request is being reviewed${invoiceNo ? ` — ${invoiceNo}` : ""}`,
      heading: "Cancellation Requested — Pending Review",
      message: `Hi ${who}, we've received your request to cancel your catering order${invoiceSuffix} and it is currently pending review by the admin. We'll update you soon.`,
      pushTitle: "Cancellation pending review",
      pushBody: `Your cancellation request${invoiceSuffix} is pending review.`,
    },
    cancelled: {
      subject: `Your order has been cancelled${invoiceNo ? ` — ${invoiceNo}` : ""}`,
      heading: "Order Cancelled",
      message: `Hi ${who}, your catering order${invoiceSuffix} has been cancelled.${chargeNote}`,
      pushTitle: "Order cancelled",
      pushBody: `Your order${invoiceSuffix} has been cancelled.${chargePush}`,
    },
    cancel_declined: {
      subject: `Your order is going ahead${invoiceNo ? ` — ${invoiceNo}` : ""}`,
      heading: "Your Order Is Going Ahead",
      message: `Hi ${who}, we could not accept the cancellation of your catering order${invoiceSuffix}. The order is going ahead as booked. Please contact the restaurant if you would like to discuss it.`,
      pushTitle: "Your order is going ahead",
      pushBody: `Your cancellation request${invoiceSuffix} was not accepted. The order is going ahead.`,
    },
    in_transit: {
      subject: `Your order is on the way${invoiceNo ? ` — ${invoiceNo}` : ""}`,
      heading: "Order On The Way",
      message: `Hi ${who}, your catering order${invoiceSuffix} is on the way.`,
      pushTitle: "On the way",
      pushBody: `Your order${invoiceSuffix} is on the way.`,
    },
    delivered: {
      subject: `Your order has been delivered! Enjoy!${invoiceNo ? ` — ${invoiceNo}` : ""}`,
      heading: "Order Delivered",
      message: `Hi ${who}, your catering order${invoiceSuffix} has been successfully delivered and set up. We hope you and your guests enjoy the feast! Thank you for choosing Restoran Wawasan.`,
      pushTitle: "Order delivered!",
      pushBody: `Your order${invoiceSuffix} has been delivered. Enjoy!`,
    },
  };

  const bm: Record<string, StatusCopy> = {
    pending: {
      subject: `Tempahan anda sedang disemak${invoiceNo ? ` — ${invoiceNo}` : ""}`,
      heading: "Tempahan Diterima, Menunggu Semakan",
      message: `Salam ${who}, kami telah menerima tempahan katering anda${invoiceSuffix} dan ia sedang menunggu semakan. Kami akan maklumkan sebaik sahaja ia disahkan.`,
      pushTitle: "Tempahan menunggu semakan",
      pushBody: `Tempahan anda${invoiceSuffix} sedang disemak.`,
    },
    approved: {
      subject: `Tempahan anda telah diluluskan${invoiceNo ? ` — ${invoiceNo}` : ""}`,
      heading: "Tempahan Diluluskan",
      message: `Berita baik ${who}! Tempahan katering anda${invoiceSuffix} telah diluluskan${priced ? " dan harga telah ditetapkan" : ""}. ${priced ? "" : "Kami akan maklumkan harga kemudian. "}Kami menantikan peluang untuk berkhidmat kepada anda.`,
      pushTitle: "Tempahan diluluskan",
      pushBody: `Tempahan anda${invoiceSuffix} telah diluluskan.`,
    },
    billed: {
      subject: `Invois anda telah sedia${invoiceNo ? ` — ${invoiceNo}` : ""}`,
      heading: "Invois Dikeluarkan",
      message: `Salam ${who}, satu invois${invoiceSuffix} telah dikeluarkan untuk tempahan katering anda. Sila semak e-mel anda untuk butiran invois.`,
      pushTitle: "Invois sedia",
      pushBody: `Invois anda${invoiceSuffix} telah sedia.`,
    },
    rejected: {
      subject: `Kemas kini tempahan anda${invoiceNo ? ` — ${invoiceNo}` : ""}`,
      heading: "Tempahan Tidak Dapat Disahkan",
      message: `Salam ${who}, malangnya kami tidak dapat mengesahkan tempahan katering anda${invoiceSuffix} pada masa ini.${reasonNote} Sila hubungi kami jika anda ingin membincangkan pilihan lain.`,
      pushTitle: "Kemas kini tempahan",
      pushBody: `Terdapat kemas kini pada tempahan anda${invoiceSuffix}.`,
    },
    cancel_requested: {
      subject: `Permintaan pembatalan anda sedang disemak${invoiceNo ? ` — ${invoiceNo}` : ""}`,
      heading: "Minta Batal, Menunggu Jawapan",
      message: `Salam ${who}, kami telah menerima permintaan pembatalan tempahan katering anda${invoiceSuffix} dan restoran akan menjawabnya. Kami akan maklumkan tidak lama lagi.`,
      pushTitle: "Permintaan batal sedang disemak",
      pushBody: `Permintaan pembatalan anda${invoiceSuffix} sedang disemak.`,
    },
    cancelled: {
      subject: `Tempahan anda telah dibatalkan${invoiceNo ? ` — ${invoiceNo}` : ""}`,
      heading: "Tempahan Dibatalkan",
      message: `Salam ${who}, tempahan katering anda${invoiceSuffix} telah dibatalkan.${chargeNote}`,
      pushTitle: "Tempahan dibatalkan",
      pushBody: `Tempahan anda${invoiceSuffix} telah dibatalkan.${chargePush}`,
    },
    cancel_declined: {
      subject: `Tempahan anda diteruskan${invoiceNo ? ` — ${invoiceNo}` : ""}`,
      heading: "Tempahan Anda Diteruskan",
      message: `Salam ${who}, permintaan pembatalan tempahan katering anda${invoiceSuffix} tidak dapat diterima. Tempahan diteruskan seperti biasa. Sila hubungi restoran jika anda ingin berbincang.`,
      pushTitle: "Tempahan anda diteruskan",
      pushBody: `Permintaan batal${invoiceSuffix} tidak diterima. Tempahan diteruskan.`,
    },
    in_transit: {
      subject: `Tempahan anda dalam perjalanan${invoiceNo ? ` — ${invoiceNo}` : ""}`,
      heading: "Dalam Perjalanan",
      message: `Salam ${who}, tempahan katering anda${invoiceSuffix} sedang dalam perjalanan.`,
      pushTitle: "Dalam perjalanan",
      pushBody: `Tempahan anda${invoiceSuffix} sedang dalam perjalanan.`,
    },
    delivered: {
      subject: `Tempahan anda telah dihantar! Selamat menjamu selera!${invoiceNo ? ` — ${invoiceNo}` : ""}`,
      heading: "Tempahan Dihantar",
      message: `Salam ${who}, tempahan katering anda${invoiceSuffix} telah berjaya dihantar dan disediakan. Kami berharap anda dan para tetamu menikmati hidangan ini! Terima kasih kerana memilih Restoran Wawasan.`,
      pushTitle: "Tempahan dihantar!",
      pushBody: `Tempahan anda${invoiceSuffix} telah selamat dihantar. Selamat menjamu selera!`,
    },
  };

  const table = lang === "bm" ? bm : en;
  if (table[s]) return table[s];

  const prettyStatus = status || (lang === "bm" ? "dikemas kini" : "updated");
  return lang === "bm"
    ? {
        subject: `Status tempahan anda telah dikemas kini${invoiceNo ? ` — ${invoiceNo}` : ""}`,
        heading: "Kemas Kini Status Tempahan",
        message: `Salam ${who}, status tempahan katering anda${invoiceSuffix} kini ialah: ${prettyStatus}.`,
        pushTitle: "Kemas kini status tempahan",
        pushBody: `Status tempahan anda${invoiceSuffix}: ${prettyStatus}.`,
      }
    : {
        subject: `Your order status was updated${invoiceNo ? ` — ${invoiceNo}` : ""}`,
        heading: "Order Status Update",
        message: `Hi ${who}, the status of your catering order${invoiceSuffix} is now: ${prettyStatus}.`,
        pushTitle: "Order status update",
        pushBody: `Your order status${invoiceSuffix}: ${prettyStatus}.`,
      };
}

export function buildStatusEmailHtml(copy: StatusCopy, lang: NotifyLang): string {
  const footerText =
    lang === "bm"
      ? "E-mel ini dijanakan secara automatik apabila status tempahan anda berubah. Sila hubungi kami jika terdapat sebarang pertanyaan."
      : "This email is generated automatically when your order status changes. Please contact us if you have any questions.";
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;background-color:#ffffff;margin:0;padding:20px;color:#0c453c;">
  <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 4px 8px -2px rgba(12,69,60,0.10);border:1px solid rgba(246,153,19,0.30);">
    <div style="background-color:#0c453c;padding:30px;text-align:center;color:#ffffff;border-bottom:3px solid #f69913;">
      <h1 style="margin:0;font-size:24px;font-weight:700;letter-spacing:0.05em;color:#f69913;">RESTORAN WAWASAN</h1>
      <p style="margin:5px 0 0 0;color:#e96212;font-size:14px;text-transform:uppercase;letter-spacing:0.1em;">${escapeHtml(copy.heading)}</p>
    </div>
    <div style="padding:30px;">
      <p style="font-size:16px;line-height:1.6;margin:0 0 25px 0;">${escapeHtml(copy.message)}</p>
    </div>
    <div style="background-color:#ffffff;padding:20px 30px;text-align:center;color:#718096;font-size:12px;border-top:1px solid #e2e8f0;">
      ${footerText}
    </div>
  </div>
</body>
</html>`;
}

/** Which message a status change calls for: an order kept after a cancellation request is not good news to celebrate. */
export function statusNotice(newStatus: string, previousStatus?: string): string {
  return previousStatus === 'cancel_requested' && ['pending', 'approved', 'billed'].includes(newStatus)
    ? 'cancel_declined' : newStatus;
}

/** Statuses a customer can cause without anyone at the restaurant acting. */
const CUSTOMER_TRIGGERED_STATUSES = new Set(['cancel_requested']);

/**
 * Who gets a status email. The order's email is typed by the customer, so an email
 * the customer can trigger alone goes only to the signed-in account's verified
 * address; otherwise anyone could make the restaurant email a stranger (audit M12).
 * Emails that follow an admin action go to the order's email, which the admin saw.
 */
export function statusEmailRecipient(
  order: { email?: string; accountEmail?: string },
  newStatus: string,
): string {
  if (CUSTOMER_TRIGGERED_STATUSES.has(newStatus)) return (order.accountEmail || '').trim();
  return (order.email || '').trim();
}

export async function sendOrderStatusEmail(
  transporter: Transporter,
  order: Partial<OrderData> & { email?: string; accountEmail?: string; name?: string; invoiceNo?: string; lang?: string; rejectionReason?: string },
  newStatus: string,
  senderEmail: string,
  smtpUser?: string,
  smtpPass?: string,
  previousStatus?: string,
): Promise<boolean> {
  const to = statusEmailRecipient(order, newStatus);
  if (!to) {
    console.warn("[StatusNotify] No customer email on order; skipping status email.");
    return false;
  }
  if (!smtpUser || !smtpPass) {
    console.warn("[StatusNotify] SMTP not configured (SMTP_USER/SMTP_PASS); skipping status email.");
    return false;
  }

  const lang: NotifyLang = order.lang === "bm" ? "bm" : "en";
  const copy = getStatusCopy(statusNotice(newStatus, previousStatus), order.name || "", order.invoiceNo || "", lang, {
    rejectionReason: order.rejectionReason, cancellationCharge: order.cancellationCharge, priced: hasPositiveOrderPricing(order),
  });

  await transporter.sendMail({
    from: `"Restoran Wawasan" <${senderEmail}>`,
    to,
    subject: copy.subject,
    text: `${copy.heading}\n\n${copy.message}`,
    html: buildStatusEmailHtml(copy, lang),
  });
  console.log('[StatusNotify] Status email (%s) sent to %s.', newStatus, maskEmail(to));
  return true;
}

/** The native Android app. It shows order updates itself, so it gets them as data only. */
export const PAKHUB_APP = 'pakhub';

type CustomerDevice = { token: string; isPakHub: boolean };

export async function resolveCustomerFcmToken(order: Parameters<typeof resolveCustomerDevice>[0]): Promise<string | null> {
  return (await resolveCustomerDevice(order))?.token ?? null;
}

async function resolveCustomerDevice(order: Partial<OrderData> & { uid?: string; userId?: string | null; email?: string; fcmToken?: string }): Promise<CustomerDevice | null> {
  try {
    if (order.fcmToken && typeof order.fcmToken === 'string' && order.fcmToken.trim().length > 10) {
      return { token: order.fcmToken.trim(), isPakHub: false };
    }
    const db = getFirestore();
    const customerUid = order.userId || order.uid;
    if (customerUid) {
      const snap = await db.collection("users").doc(customerUid).get();
      const token = snap.exists ? (snap.data()?.fcmToken as string | undefined) : undefined;
      if (token && typeof token === 'string' && token.trim().length > 10) {
        return { token: token.trim(), isPakHub: snap.data()?.fcmApp === PAKHUB_APP };
      }
    }
    // The order's email is typed by the customer and users.email by the device, so
    // look a device up by email only for an order with no owner: otherwise another
    // account could receive this customer's order updates.
    if (order.email && !customerUid) {
      const q = await db.collection("users").where("email", "==", order.email.trim()).limit(1).get();
      if (!q.empty) {
        const token = q.docs[0].data()?.fcmToken as string | undefined;
        if (token && typeof token === 'string' && token.trim().length > 10) {
          return { token: token.trim(), isPakHub: q.docs[0].data()?.fcmApp === PAKHUB_APP };
        }
      }
    }
  } catch (err) {
    console.warn("[StatusNotify] Could not resolve customer FCM token:", err);
  }
  return null;
}

export function getOrderStatusNotificationIcon(status: string): string {
  switch ((status || "").toLowerCase()) {
    case "in_transit":
      return "ic_stat_rider";
    case "approved":
    case "billed":
      return "ic_stat_invoice";
    default:
      return "ic_stat_wh";
  }
}

type PushOrder = Partial<OrderData> & { uid?: string; email?: string; invoiceNo?: string; lang?: string; id?: string; fcmToken?: string };

/** One notification about an order to the customer's own device. False when it did not go out. */
async function pushToCustomer(order: PushOrder, status: string, { title, body }: { title: string; body: string }): Promise<boolean> {
  const device = await resolveCustomerDevice(order);
  if (!device) {
    console.log("[StatusNotify] No FCM token for customer; skipping push.");
    return false;
  }
  if (!hasAdminCredentials()) {
    console.log("[StatusNotify] Service account credentials not configured; skipping push.");
    return false;
  }
  try {
    const app = getAdminApp();
    const notificationIcon = getOrderStatusNotificationIcon(status);
    const data = {
      type: "order_status",
      status: String(status || ""),
      orderId: String(order.id || ""),
      invoiceNo: String(order.invoiceNo || ""),
      notificationIcon,
      timestamp: new Date().toISOString(),
    };
    // Android shows a message with a `notification` part by itself while the app is closed,
    // without waking the app. PakHub needs to be woken to draw the delivery progress bar.
    const response = await getMessaging(app).send(device.isPakHub ? {
      token: device.token,
      android: { priority: 'high' },
      data: {
        ...data,
        title,
        body,
        pax: String(order.quantity || ""),
        location: String(order.location || "").slice(0, 200),
      },
    } : {
      token: device.token,
      notification: { title, body },
      // F-CHAN (audit 2026-08-11): must match the channel id created
      // client-side in useNativeNotifications.ts (PushNotifications.createChannel).
      android: {
        notification: {
          channelId: 'order_status',
          icon: notificationIcon,
          sound: 'default',
          priority: 'high',
        },
      },
      data,
    });
    console.log('[StatusNotify] Push (%s) sent to customer:', status, response);
    return true;
  } catch (error) {
    // The code only: an error can carry the message that was being sent.
    console.error("[StatusNotify] Error sending push to customer:", (error as { code?: string })?.code || 'unknown');
    return false;
  }
}

export async function sendOrderStatusPush(
  order: PushOrder & { name?: string },
  newStatus: string,
  previousStatus?: string,
): Promise<boolean> {
  const lang: NotifyLang = order.lang === "bm" ? "bm" : "en";
  const copy = getStatusCopy(statusNotice(newStatus, previousStatus), order.name || "", order.invoiceNo || "", lang, { cancellationCharge: order.cancellationCharge });
  return pushToCustomer(order, newStatus, { title: copy.pushTitle, body: copy.pushBody });
}

/** What the notification and the inbox call words that the restaurant typed itself. */
export const RESTAURANT_MESSAGE_TITLE: Record<NotifyLang, string> = {
  bm: 'Mesej daripada restoran',
  en: 'Message from the restaurant',
};

/**
 * The restaurant's own words about one order, exactly as typed. It travels as `order_status`, so that
 * apps from before this feature show it and open the order. The profile switches do not apply: they
 * are for automatic updates, and here a person is waiting for an answer.
 */
export async function sendRestaurantMessagePush(order: PushOrder, text: string): Promise<boolean> {
  return pushToCustomer(order, 'message', { title: RESTAURANT_MESSAGE_TITLE[order.lang === 'bm' ? 'bm' : 'en'], body: text });
}

/** The profile switch (users/{uid}) that covers a status change, or null when the
 *  customer must always hear it (a rejection, or a cancellation the restaurant made). */
export function statusPreferenceKey(
  newStatus: string,
  previousStatus?: string,
): 'notifyOrderStatus' | 'notifyBilledUpdates' | 'notifyCancelApproval' | null {
  if (previousStatus === 'cancel_requested' && newStatus !== 'cancel_requested') return 'notifyCancelApproval';
  if (newStatus === 'billed') return 'notifyBilledUpdates';
  if (newStatus === 'rejected' || newStatus === 'cancelled') return null;
  return 'notifyOrderStatus';
}

/**
 * Whether the customer still wants this status email and push, from the switches on
 * their Profile (audit H6). A missing profile or switch means yes. If the profile
 * cannot be read the update goes out: a missed order update costs more than an
 * unwanted one. The invoice PDF email is not a status update and ignores these.
 */
export async function customerWantsStatusUpdate(
  order: { userId?: string | null; uid?: string },
  newStatus: string,
  previousStatus?: string,
): Promise<boolean> {
  const key = statusPreferenceKey(newStatus, previousStatus);
  const uid = order.userId || order.uid;
  if (!key || !uid) return true;
  try {
    const snap = await getFirestore().collection("users").doc(uid).get();
    return snap.exists ? snap.data()?.[key] !== false : true;
  } catch (err) {
    console.warn("[StatusNotify] Could not read notification preferences:", err);
    return true;
  }
}

/**
 * Keeps a status change in the customer's in-app inbox, in both languages. The profile
 * switches do not apply: they stop interruptions, and an inbox interrupts nobody.
 */
export async function saveStatusMessage(
  order: Partial<OrderData> & { id?: string; uid?: string; rejectionReasonCode?: unknown },
  newStatus: string,
  previousStatus?: string,
): Promise<void> {
  const uid = order.userId || order.uid;
  if (!uid || !order.id) return;
  const notice = statusNotice(newStatus, previousStatus);
  const text = (lang: NotifyLang) => {
    const reason = rejectionReasonText(order.rejectionReasonCode, lang);
    const copy = getStatusCopy(notice, order.name || "", order.invoiceNo || "", lang, { cancellationCharge: order.cancellationCharge });
    return notice === 'rejected'
      ? { title: copy.heading, body: reason || copy.pushBody }
      : { title: copy.pushTitle, body: copy.pushBody };
  };
  // A new order is announced once, even when its job is retried; any later step may happen again.
  const id = notice === 'pending' ? `${order.id}:pending` : `${order.id}:${notice}:${Date.now()}`;
  await addInboxMessage(uid, { id, orderId: order.id, status: notice, bm: text('bm'), en: text('en') });
}

/** Delivery news is a notification only, never an email (owner, 2026-12-23). */
const PUSH_ONLY_STATUSES = new Set(['in_transit', 'delivered']);

export async function notifyCustomerOfStatusChange(
  transporter: Transporter,
  order: Partial<OrderData> & { id?: string; uid?: string; email?: string; name?: string; invoiceNo?: string; lang?: string },
  newStatus: string,
  senderEmail: string,
  smtpUser?: string,
  smtpPass?: string,
  previousStatus?: string,
): Promise<void> {
  if (!ENABLE_ORDER_STATUS_NOTIFICATIONS) {
    console.log("[StatusNotify] Disabled via ENABLE_ORDER_STATUS_NOTIFICATIONS=false; skipping.");
    return;
  }
  await saveStatusMessage(order, newStatus, previousStatus).catch((err) => console.error("[StatusNotify] Inbox message not saved:", err));
  if (!(await customerWantsStatusUpdate(order, newStatus, previousStatus))) {
    console.log("[StatusNotify] Customer turned off %s updates; skipping.", newStatus);
    return;
  }
  await Promise.allSettled([
    PUSH_ONLY_STATUSES.has(newStatus) ? null : sendOrderStatusEmail(transporter, order, newStatus, senderEmail, smtpUser, smtpPass, previousStatus).catch((err) =>
      console.error("[StatusNotify] Email send failed:", err)
    ),
    sendOrderStatusPush(order, newStatus, previousStatus).catch((err) =>
      console.error("[StatusNotify] Push send failed:", err)
    ),
  ]);
}
