import { initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth } from "firebase/auth";
import {
  connectFirestoreEmulator,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from "firebase/firestore";

const env = import.meta.env;

export const firebaseConfigured = Boolean(env.VITE_FIREBASE_PROJECT_ID && env.VITE_FIREBASE_API_KEY);

export const usingEmulators = env.VITE_USE_EMULATORS === "true";
// Browser tests running side by side each use their own project in the emulators (tests/e2e/fixtures.ts). Never in a build.
const testProject = env.DEV && usingEmulators ? localStorage.getItem("x3.testProject") : null;

const app = initializeApp({
  apiKey: env.VITE_FIREBASE_API_KEY || "demo-key",
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || "demo-x3-padel.firebaseapp.com",
  projectId: testProject || env.VITE_FIREBASE_PROJECT_ID || "demo-x3-padel",
  appId: env.VITE_FIREBASE_APP_ID || "demo-app",
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
});

export const auth = getAuth(app);

// Offline cache: scores and schedules stay readable without signal, and
// edits made offline sync when the connection comes back.
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});

if (usingEmulators) {
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
}
