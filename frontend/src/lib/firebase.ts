import { initializeApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import firebaseConfig from "../../../firebase-applet-config.json";

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: "select_account" });

let cachedAccessToken: string | null = null;

export function getCachedToken(): string | null {
  return cachedAccessToken;
}

export function clearCachedToken(): void {
  cachedAccessToken = null;
}

export async function signInWithGoogle(): Promise<{ user: User; token: string }> {
  const result = await signInWithPopup(auth, googleAuthProvider);
  const token = await result.user.getIdToken(true);
  cachedAccessToken = token;
  return { user: result.user, token };
}

export async function refreshIdToken(): Promise<string | null> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    cachedAccessToken = null;
    return null;
  }
  const token = await currentUser.getIdToken();
  cachedAccessToken = token;
  return token;
}

export async function signOutGoogle(): Promise<void> {
  cachedAccessToken = null;
  await signOut(auth);
}

export function subscribeAuthState(
  callback: (user: User | null, token: string | null) => void,
): () => void {
  return onAuthStateChanged(auth, async (user) => {
    if (!user) {
      cachedAccessToken = null;
      callback(null, null);
      return;
    }
    try {
      const token = await user.getIdToken();
      cachedAccessToken = token;
      callback(user, token);
    } catch {
      cachedAccessToken = null;
      callback(null, null);
    }
  });
}
