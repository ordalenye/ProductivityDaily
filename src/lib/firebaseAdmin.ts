import {
  cert,
  getApps,
  initializeApp,
  type App,
} from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";

export function isFirebaseAdminConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID &&
      process.env.FIREBASE_CLIENT_EMAIL &&
      process.env.FIREBASE_PRIVATE_KEY
  );
}

let cachedAdminApp: App | null = null;

export function getFirebaseAdminApp(): App | null {
  if (!isFirebaseAdminConfigured()) return null;
  if (cachedAdminApp) return cachedAdminApp;

  if (getApps().length > 0) {
    cachedAdminApp = getApps()[0]!;
    return cachedAdminApp;
  }

  const rawPrivateKey = process.env.FIREBASE_PRIVATE_KEY ?? "";
  // Normalize literal "\n" sequences and strip accidental surrounding quotes
  const privateKey = rawPrivateKey
    .replace(/^["']|["']$/g, "")
    .replace(/\\n/g, "\n");

  cachedAdminApp = initializeApp({
    credential: cert({
      projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey,
    }),
  });

  return cachedAdminApp;
}

export function getAdminFirestore(): Firestore | null {
  const app = getFirebaseAdminApp();
  if (!app) return null;
  return getFirestore(app);
}

/**
 * Verifies the Bearer Firebase ID token from an API request and returns the authenticated user's UID and email.
 * Uses Firebase Auth REST lookup first (avoids firebase-admin/auth's jwks-rsa/jose ESM require() issue on Vercel),
 * with firebase-admin/auth as a lazy fallback.
 */
export async function verifyRequestUser(
  request: Request
): Promise<{ uid: string; email: string | null } | null> {
  const authHeader = request.headers.get("authorization") || "";
  if (!authHeader.startsWith("Bearer ")) return null;

  const idToken = authHeader.slice(7).trim();
  if (!idToken) return null;

  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim();
  if (apiKey) {
    try {
      const res = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
          apiKey
        )}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idToken }),
          cache: "no-store",
        }
      );
      if (res.ok) {
        const data = (await res.json()) as {
          users?: Array<{ localId?: string; email?: string }>;
        };
        const user = data.users?.[0];
        if (user?.localId) {
          return {
            uid: user.localId,
            email: user.email ?? null,
          };
        }
      }
    } catch {
      // Fall through to lazy firebase-admin/auth fallback
    }
  }

  const app = getFirebaseAdminApp();
  if (!app) return null;

  try {
    const { getAuth } = await import("firebase-admin/auth");
    const decoded = await getAuth(app).verifyIdToken(idToken);
    return {
      uid: decoded.uid,
      email: decoded.email ?? null,
    };
  } catch {
    return null;
  }
}

/**
 * Verifies the Bearer Firebase ID token from an API request and returns the authenticated user's UID.
 */
export async function verifyRequestUserId(
  request: Request
): Promise<string | null> {
  const user = await verifyRequestUser(request);
  return user?.uid ?? null;
}
