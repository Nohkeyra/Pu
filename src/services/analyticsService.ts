import { getAnalytics, isSupported, logEvent as logWebEvent, setAnalyticsCollectionEnabled, setUserId as setWebUserId, setUserProperties as setWebUserProperties, Analytics } from "firebase/analytics";
import { FirebaseAnalytics } from "@capacitor-firebase/analytics";
import { app, isNative } from "../firebaseConfig";

let webAnalyticsInstance: Analytics | null = null;
let isInitialized = false;
let sessionChoice: boolean | null = null;

/** The customer's "Usage Analytics" choice in Settings. */
export const ANALYTICS_PREFERENCE_KEY = "wawasan_usage_analytics";
// Before this preference existed, the Settings switch wrote the inverse into
// "developerMode"; "true" there meant the person had switched analytics off.
const LEGACY_OPT_OUT_KEY = "developerMode";

/**
 * Analytics is on unless the person switched it off on this device. An old
 * opt-out is carried over once, so the admin-only Developer Mode switch, which
 * shares that old key, never decides analytics afterwards.
 */
export function isAnalyticsEnabled(): boolean {
  try {
    const stored = localStorage.getItem(ANALYTICS_PREFERENCE_KEY);
    if (stored !== null) return stored !== "false";
    const enabled = localStorage.getItem(LEGACY_OPT_OUT_KEY) !== "true";
    localStorage.setItem(ANALYTICS_PREFERENCE_KEY, String(enabled));
    return enabled;
  } catch {
    return true;
  }
}

const collecting = () => sessionChoice ?? isAnalyticsEnabled();

/**
 * Records the choice and applies it at once: native collection is switched
 * on or off (Android keeps that across launches), web collection is paused,
 * and no event, screen view or user property is sent while it is off.
 */
export async function setAnalyticsEnabled(enabled: boolean): Promise<void> {
  try {
    localStorage.setItem(ANALYTICS_PREFERENCE_KEY, String(enabled));
  } catch {
    // Storage may be unavailable; the choice still applies to this session.
  }
  sessionChoice = enabled;
  try {
    if (isNative) {
      await FirebaseAnalytics.setEnabled({ enabled });
    } else if (webAnalyticsInstance) {
      setAnalyticsCollectionEnabled(webAnalyticsInstance, enabled);
    } else if (enabled) {
      isInitialized = false;
      await initAnalytics();
    }
  } catch (err) {
    console.warn("[Analytics] Could not apply the analytics choice:", err);
  }
}

/**
 * Initialize Analytics for Web & Native platforms
 */
export async function initAnalytics(): Promise<void> {
  if (isInitialized) return;
  isInitialized = true;
  const enabled = collecting();

  try {
    if (isNative) {
      // Native collection follows the stored choice from the first launch on.
      await FirebaseAnalytics.setEnabled({ enabled }).catch(() => {});
      console.log(`[Analytics] Native Firebase Analytics ${enabled ? "enabled" : "disabled"}`);
    } else if (!enabled) {
      // getAnalytics() sends a page view as soon as it starts, so it is not
      // started at all while the person has analytics switched off.
      console.log("[Analytics] Web Analytics switched off by the user");
    } else {
      // Initialize Web Firebase Analytics if supported
      const supported = await isSupported().catch(() => false);
      if (supported) {
        webAnalyticsInstance = getAnalytics(app);
        console.log("[Analytics] Web Firebase Analytics initialized");
      } else {
        console.log("[Analytics] Web Analytics not supported in this environment");
      }
    }
  } catch (err) {
    console.warn("[Analytics] Initialization notice:", err);
  }
}

// Auto-initialize asynchronously
initAnalytics();

/**
 * Log a custom analytics event across Web and Native platforms
 */
export async function logEvent(eventName: string, params: Record<string, any> = {}): Promise<void> {
  const sanitizedParams = {
    ...params,
    timestamp: new Date().toISOString(),
    platform: isNative ? "android_native" : "web",
  };

  if (!collecting()) return;
  try {
    if (isNative) {
      await FirebaseAnalytics.logEvent({
        name: eventName,
        params: sanitizedParams,
      }).catch(() => {});
    } else if (webAnalyticsInstance) {
      logWebEvent(webAnalyticsInstance, eventName, sanitizedParams);
    }
  } catch {
    // Fail silently in development/sandbox environments
    console.debug(`[Analytics Event] ${eventName}:`, sanitizedParams);
  }
}

/**
 * Log a screen/page view
 */
export async function logScreenView(screenName: string, screenClass: string = "AppPage"): Promise<void> {
  if (!collecting()) return;
  try {
    if (isNative) {
      await FirebaseAnalytics.setCurrentScreen({
        screenName,
        screenClassOverride: screenClass,
      }).catch(() => {});
    } else if (webAnalyticsInstance) {
      logWebEvent(webAnalyticsInstance, "screen_view", {
        firebase_screen: screenName,
        firebase_screen_class: screenClass,
      });
    }
  } catch {
    console.debug(`[Analytics ScreenView] ${screenName}`);
  }
}

/**
 * Set current user ID for event attribution
 */
export async function setAnalyticsUserId(userId: string | null): Promise<void> {
  if (!collecting()) return;
  try {
    if (isNative) {
      await FirebaseAnalytics.setUserId({ userId }).catch(() => {});
    } else if (webAnalyticsInstance) {
      setWebUserId(webAnalyticsInstance, userId);
    }
  } catch (err) {
    console.debug("[Analytics] Set user ID notice:", err);
  }
}

/**
 * Set user property (e.g. role, language preference)
 */
export async function setAnalyticsUserProperty(key: string, value: string): Promise<void> {
  if (!collecting()) return;
  try {
    if (isNative) {
      await FirebaseAnalytics.setUserProperty({ key, value }).catch(() => {});
    } else if (webAnalyticsInstance) {
      setWebUserProperties(webAnalyticsInstance, { [key]: value });
    }
  } catch (err) {
    console.debug(`[Analytics] Set user property notice (${key}=${value}):`, err);
  }
}

/**
 * Helper: Track Order Flow Steps
 */
export function logOrderStep(step: number, stepName: string, extra: Record<string, any> = {}) {
  logEvent("order_checkout_step", {
    step_number: step,
    step_name: stepName,
    ...extra,
  });
}

/**
 * Helper: Track Completed Orders
 */
export function logOrderSubmitted(orderId: string, amount: number, itemCount: number, eventType: string) {
  logEvent("purchase", {
    transaction_id: orderId,
    value: amount,
    currency: "MYR",
    items_count: itemCount,
    event_type: eventType,
  });
}

/**
 * Helper: Track Menu Selection
 */
export function logDishSelected(dishId: string, dishName: string, category: string, price: number) {
  logEvent("select_item", {
    item_id: dishId,
    item_name: dishName,
    item_category: category,
    price: price,
    currency: "MYR",
  });
}
