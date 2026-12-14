import { currentUser, type SessionUser } from "./auth.ts";

export async function requireAdmin(): Promise<SessionUser | null> {
  const u = await currentUser();
  return u?.role === "admin" ? u : null;
}
