import { createRemoteJWKSet, jwtVerify } from "jose";

// Google sign-in for the test version. The browser gets an ID token from Google;
// the server checks it against Google's public keys. No client secret is needed.
const JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

export const googleClientId = () => (process.env.GOOGLE_CLIENT_ID ?? "").trim();

export interface GoogleProfile { sub: string; email: string; name: string; picture: string | null }

export async function verifyGoogleToken(token: string): Promise<GoogleProfile> {
  const aud = googleClientId();
  if (!aud) throw new Error("Google sign-in isn't set up yet.");
  const { payload } = await jwtVerify(token, JWKS, { issuer: ["https://accounts.google.com", "accounts.google.com"], audience: aud });
  const email = typeof payload.email === "string" ? payload.email.toLowerCase() : "";
  if (!email || payload.email_verified !== true) throw new Error("This Google account has no verified email.");
  return {
    sub: String(payload.sub),
    email,
    name: typeof payload.name === "string" && payload.name ? payload.name.slice(0, 80) : email.split("@")[0],
    picture: typeof payload.picture === "string" && payload.picture.startsWith("https://") ? payload.picture : null,
  };
}
