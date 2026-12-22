import { initializeApp } from "firebase/app";
import {
  initializeFirestore,
  connectFirestoreEmulator,
  getFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  persistentSingleTabManager,
  setLogLevel,
  type Firestore
} from "firebase/firestore";
import {
  initializeAuth,
  connectAuthEmulator,
  getAuth,
  indexedDBLocalPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  browserPopupRedirectResolver,
  inMemoryPersistence,
  type Auth,
} from "firebase/auth";
import { Capacitor } from '@capacitor/core';

// Config resolution: build-time VITE_FIREBASE_* env vars win. When one is missing, the value
// from the committed firebase-applet-config.json is used instead, and the build does NOT fail.
// That is deliberate: a Firebase web API key is a public identifier (it ships inside every APK
// and web bundle), and access is enforced by firestore.rules / storage.rules, not by hiding it.
// Do not rely on this file to guarantee that production env vars were set.
//
import firebaseAppletConfig from "../firebase-applet-config.json";

function requireEnv(key: string, fallbackKey?: keyof typeof firebaseAppletConfig): string {
  const v = (import.meta.env as Record<string, string | undefined>)[key];
  if (v && v.trim() !== "") {
    return v.trim();
  }
  if (fallbackKey && firebaseAppletConfig[fallbackKey]) {
    return firebaseAppletConfig[fallbackKey] as string;
  }
  return "";
}

const prodConfig = {
  apiKey:           requireEnv("VITE_FIREBASE_API_KEY", "apiKey"),
  authDomain:       requireEnv("VITE_FIREBASE_AUTH_DOMAIN", "authDomain"),
  projectId:        requireEnv("VITE_FIREBASE_PROJECT_ID", "projectId"),
  storageBucket:    requireEnv("VITE_FIREBASE_STORAGE_BUCKET", "storageBucket"),
  messagingSenderId: requireEnv("VITE_FIREBASE_MESSAGING_SENDER_ID", "messagingSenderId"),
  appId:            requireEnv("VITE_FIREBASE_APP_ID", "appId"),
  measurementId:    requireEnv("VITE_FIREBASE_MEASUREMENT_ID", "measurementId"),
};

// Determine if we are running inside the Google AI Studio workspace preview or on a native mobile device.
export const isNative = Capacitor.isNativePlatform();
export const isWorkspace = typeof window !== "undefined" && (
  window.location.hostname.endsWith(".run.app") ||
  window.location.hostname.includes("aistudio") ||
  (window.location.hostname === "localhost" && window.location.port === "3000") ||
  (window.location.hostname === "127.0.0.1" && window.location.port === "3000")
);

const isPreview = !isNative && (
  import.meta.env.DEV || import.meta.env.VITE_FIREBASE_PREVIEW === 'true' ||
  (typeof window !== 'undefined' && window.location.hostname.includes('aistudio'))
);
const previewProjectId = requireEnv('VITE_PREVIEW_FIREBASE_PROJECT_ID');
const previewApiKey = requireEnv('VITE_PREVIEW_FIREBASE_API_KEY');
const previewAuthDomain = requireEnv('VITE_PREVIEW_FIREBASE_AUTH_DOMAIN');
const useStaging = Boolean(
  previewProjectId && previewApiKey && previewAuthDomain &&
  previewProjectId !== prodConfig.projectId &&
  previewProjectId !== firebaseAppletConfig.projectId &&
  previewApiKey !== prodConfig.apiKey && previewApiKey !== firebaseAppletConfig.apiKey &&
  previewAuthDomain !== prodConfig.authDomain && previewAuthDomain !== firebaseAppletConfig.authDomain
);
const firestoreEmulatorHost = requireEnv('VITE_FIRESTORE_EMULATOR_HOST');
const authEmulatorHost = requireEnv('VITE_FIREBASE_AUTH_EMULATOR_HOST');
const useEmulators = !isNative && (
  import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true' ||
  Boolean(firestoreEmulatorHost || authEmulatorHost)
);
const firebaseConfig = useEmulators
  ? { projectId: 'demo-wawasan', apiKey: 'demo-wawasan' }
  : isPreview && useStaging
    ? { projectId: previewProjectId, apiKey: previewApiKey, authDomain: previewAuthDomain }
    : prodConfig;
const firestoreDatabaseId = useEmulators || (isPreview && useStaging)
  ? undefined
  : requireEnv('VITE_FIREBASE_DATABASE_ID', 'firestoreDatabaseId') || undefined;

// Initialize Firebase App
export const app = initializeApp(firebaseConfig);

// Silence benign internal WebChannel streaming/heartbeat reconnect warnings
try {
  setLogLevel('error');
} catch {
  // best-effort
}

// Initialize Firestore DB with modern persistent cache configuration
let dbInstance: Firestore;
try {
  dbInstance = initializeFirestore(app, {
    localCache: typeof window !== 'undefined'
      ? persistentLocalCache({
          tabManager: isNative ? persistentSingleTabManager({}) : persistentMultipleTabManager(),
        })
      : undefined,
    experimentalAutoDetectLongPolling: true,
  }, firestoreDatabaseId);
} catch {
  dbInstance = firestoreDatabaseId ? getFirestore(app, firestoreDatabaseId) : getFirestore(app);
}
if (useEmulators) {
  const [host = '127.0.0.1', portStr = '8080'] = (firestoreEmulatorHost || '127.0.0.1:8080').split(':');
  connectFirestoreEmulator(dbInstance, host, Number(portStr) || 8080);
}

export const db = dbInstance;

// Initialize Auth
let authInstance: Auth;
try {
  authInstance = initializeAuth(app, {
    persistence: [
      indexedDBLocalPersistence,
      browserLocalPersistence,
      browserSessionPersistence,
      inMemoryPersistence,
    ],
    // Custom initializeAuth requires the resolver explicitly for web OAuth popups.
    ...(!isNative ? { popupRedirectResolver: browserPopupRedirectResolver } : {}),
  });
} catch {
  authInstance = getAuth(app);
}
if (useEmulators) {
  const authUrl = authEmulatorHost
    ? (authEmulatorHost.startsWith('http') ? authEmulatorHost : `http://${authEmulatorHost}`)
    : 'http://127.0.0.1:9099';
  connectAuthEmulator(authInstance, authUrl, { disableWarnings: true });
}
export const auth = authInstance;

// Initialize Analytics (disabled to prevent CSP and network Failed to fetch errors)
export const analytics = null;

export default function getApp() {
  return app;
}
