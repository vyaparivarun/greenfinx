import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { ObjectId } from "mongodb";
import { db } from "./db.ts";
import { appSecret } from "./secrets.ts";

const COOKIE = "gfx_session";
const FREE_MAIL = ["gmail.com", "yahoo.com", "yahoo.co.in", "outlook.com", "hotmail.com", "live.com", "icloud.com", "rediffmail.com", "proton.me", "protonmail.com"];

async function secret() {
  return new TextEncoder().encode(await appSecret("session_secret"));
}

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  org: string;
  role: "funder" | "admin";
  status: "pending" | "active";
  freeEmail: boolean;
}

export const isFreeEmail = (email: string) => FREE_MAIL.includes(email.split("@")[1]?.toLowerCase() ?? "");
export const isAdminEmail = (email: string) =>
  (process.env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean).includes(email.toLowerCase());

export const hashPassword = (pw: string) => bcrypt.hash(pw, 11);
export const checkPassword = (pw: string, hash: string) => bcrypt.compare(pw, hash);

export async function startSession(userId: string) {
  const token = await new SignJWT({ sub: userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(await secret());
  (await cookies()).set(COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 7 * 24 * 3600 });
}

export async function endSession() {
  (await cookies()).delete(COOKIE);
}

export async function currentUser(): Promise<SessionUser | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, await secret());
    if (!payload.sub || !ObjectId.isValid(payload.sub)) return null;
    const u = await (await db()).collection("users").findOne({ _id: new ObjectId(payload.sub) });
    if (!u || u.status === "suspended") return null;
    return {
      id: String(u._id),
      email: u.email,
      name: u.name,
      org: u.org,
      role: isAdminEmail(u.email) ? "admin" : "funder",
      status: isAdminEmail(u.email) || u.status === "active" ? "active" : "pending",
      freeEmail: isFreeEmail(u.email),
    };
  } catch {
    return null;
  }
}
