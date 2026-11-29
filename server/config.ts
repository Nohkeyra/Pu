import dotenv from "dotenv";

dotenv.config();

export interface FirebaseConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

export function getFirebaseEnv(key: string, defaultValue: string): string {
  const v = process.env[key];
  if (!v || v.trim() === "") {
    return defaultValue;
  }
  return v.trim();
}

const productionProjectId = "restoran-wawasan";
const isPreview = process.env.NODE_ENV !== "production" ||
  process.env.VITE_FIREBASE_PREVIEW === "true" || Boolean(process.env.APPLET_ID);
const configuredProjectId = getFirebaseEnv("FIREBASE_PROJECT_ID", "");

export const firebaseConfig: FirebaseConfig = {
  projectId: isPreview && (!configuredProjectId || configuredProjectId === productionProjectId)
    ? "demo-wawasan"
    : configuredProjectId || productionProjectId,
  firestoreDatabaseId: undefined,
};

const isLoopbackEmulator = (host: string | undefined) =>
  /^(?:127\.0\.0\.1|localhost):[0-9]+$/.test(host ?? '');

export const usesLocalFirebaseEmulators = isPreview && firebaseConfig.projectId === "demo-wawasan" &&
  isLoopbackEmulator(process.env.FIRESTORE_EMULATOR_HOST) &&
  isLoopbackEmulator(process.env.FIREBASE_AUTH_EMULATOR_HOST);

export const STRICT_FIREBASE_ADMIN =
  (process.env.STRICT_FIREBASE_ADMIN || "false").toLowerCase() === "true";

export function clean(value?: string): string {
  return (value ?? "").trim();
}
