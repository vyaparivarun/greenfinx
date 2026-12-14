import { createRemoteJWKSet, jwtVerify } from "jose";

// Sign-in through Firebase Authentication (Google for now; email or phone can be switched on later
// in the Firebase console). The browser signs in with Firebase and sends its ID token once; the
// server checks it against Google's public keys and starts its own session. No secret is needed.
const JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"));

export interface FirebaseWebConfig { apiKey: string; authDomain: string; projectId: string; appId: string }

/** The web config the browser needs. These values are public by design. */
export function firebaseConfig(): FirebaseWebConfig | null {
  const c = {
    apiKey: (process.env.FIREBASE_API_KEY ?? "").trim(),
    authDomain: (process.env.FIREBASE_AUTH_DOMAIN ?? "").trim(),
    projectId: (process.env.FIREBASE_PROJECT_ID ?? "").trim(),
    appId: (process.env.FIREBASE_APP_ID ?? "").trim(),
  };
  return c.apiKey && c.authDomain && c.projectId && c.appId ? c : null;
}

export interface SignedInProfile { uid: string; email: string; name: string; picture: string | null; provider: string }

export async function verifyFirebaseToken(token: string): Promise<SignedInProfile> {
  const cfg = firebaseConfig();
  if (!cfg) throw new Error("Sign-in isn't set up yet.");
  const { payload } = await jwtVerify(token, JWKS, { issuer: `https://securetoken.google.com/${cfg.projectId}`, audience: cfg.projectId, algorithms: ["RS256"] });
  const email = typeof payload.email === "string" ? payload.email.toLowerCase() : "";
  if (!payload.sub || !email || payload.email_verified !== true) throw new Error("This account has no verified email.");
  const fb = (payload.firebase ?? {}) as { sign_in_provider?: string };
  return {
    uid: String(payload.sub),
    email,
    name: typeof payload.name === "string" && payload.name ? payload.name.slice(0, 80) : email.split("@")[0],
    picture: typeof payload.picture === "string" && payload.picture.startsWith("https://") ? payload.picture : null,
    provider: fb.sign_in_provider ?? "unknown",
  };
}
