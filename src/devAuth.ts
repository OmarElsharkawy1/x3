// Emulator only: sign in as any Google account, so browser checks can act as
// an admin. Loaded by main.tsx only when VITE_USE_EMULATORS=true. Real Firebase
// rejects these unsigned tokens.
import { GoogleAuthProvider, signInWithCredential } from "firebase/auth";
import { auth } from "./firebase";

export async function devSignIn(email: string, name: string): Promise<string> {
  const cred = GoogleAuthProvider.credential(JSON.stringify({ sub: email, email, email_verified: true, name }));
  return (await signInWithCredential(auth, cred)).user.uid;
}
