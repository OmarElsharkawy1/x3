import { initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth } from "firebase/auth";
import {
  connectFirestoreEmulator,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from "firebase/firestore";
import { quickSignInCheck } from "./lib/quickSignInCheck";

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

// Only for someone this phone already knows as an organizer, and not on the way back from Google's sign-in page,
// where giving up early would lose the sign-in.
const returning = (() => {
  try {
    return Object.keys(localStorage).some((k) => k.startsWith("x3.clubs.")) && !Object.keys(sessionStorage).some((k) => k.startsWith("firebase:pendingRedirect"));
  } catch { return false; }
})();
const ordinaryFetch = returning ? quickSignInCheck(window, 3000) : () => {};

export const auth = getAuth(app);
void auth.authStateReady().finally(ordinaryFetch);

// Offline cache: scores and schedules stay readable without signal, and
// edits made offline sync when the connection comes back.
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});

if (usingEmulators) {
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
}
