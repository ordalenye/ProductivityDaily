"use client";

import { useCallback, useEffect, useState } from "react";
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  type User,
} from "firebase/auth";
import {
  createGoogleAuthProvider,
  getFirebaseAuth,
  isFirebaseConfigured,
} from "@/lib/firebase";

export interface AuthState {
  user: User | null;
  loading: boolean;
  signingIn: boolean;
  authError: string | null;
  firebaseReady: boolean;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  getIdToken: () => Promise<string | null>;
}

export function useAuth(): AuthState {
  const firebaseReady = isFirebaseConfigured();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(firebaseReady);
  const [signingIn, setSigningIn] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const auth = getFirebaseAuth();
    if (!auth) {
      setLoading(false);
      return;
    }

    // Complete any pending redirect sign-in (important for iOS Home Screen PWA)
    getRedirectResult(auth).catch((err: unknown) => {
      const message =
        err instanceof Error ? err.message : "Could not complete Google Sign-In.";
      setAuthError(message);
    });

    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setLoading(false);
      setSigningIn(false);
    });

    return () => unsubscribe();
  }, []);

  const signInWithGoogle = useCallback(async () => {
    const auth = getFirebaseAuth();
    if (!auth) {
      setAuthError("Firebase is not configured.");
      return;
    }

    setAuthError(null);
    setSigningIn(true);

    const provider = createGoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
    } catch (err: unknown) {
      const code =
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code?: string }).code)
          : "";

      // Fall back to full-page redirect when popups are blocked (common on iOS standalone PWA)
      if (
        code === "auth/popup-blocked" ||
        code === "auth/operation-not-supported-in-this-environment"
      ) {
        try {
          await signInWithRedirect(auth, provider);
          return;
        } catch (redirectErr: unknown) {
          setAuthError(
            redirectErr instanceof Error
              ? redirectErr.message
              : "Could not sign in with Google."
          );
        }
      } else if (code !== "auth/popup-closed-by-user") {
        setAuthError(
          err instanceof Error
            ? err.message
            : "Could not sign in with Google."
        );
      }
      setSigningIn(false);
    }
  }, []);

  const signOut = useCallback(async () => {
    const auth = getFirebaseAuth();
    if (!auth) return;
    setAuthError(null);
    await firebaseSignOut(auth);
  }, []);

  const getIdToken = useCallback(async (): Promise<string | null> => {
    const auth = getFirebaseAuth();
    if (!auth?.currentUser) return null;
    try {
      return await auth.currentUser.getIdToken();
    } catch {
      return null;
    }
  }, []);

  return {
    user,
    loading,
    signingIn,
    authError,
    firebaseReady,
    signInWithGoogle,
    signOut,
    getIdToken,
  };
}
