import crypto from "node:crypto";
import { cookies } from "next/headers";
import type { UserSession } from "./types";

const COOKIE_NAME = "zero_session";

function getSecret(): string {
  const configured = (process.env.ZERO_SESSION_SECRET || process.env.PROOF_SESSION_SECRET)?.trim();
  if (configured) return configured;
  if (process.env.NODE_ENV === "production" && process.env.ZERO_ALLOW_DEV_SESSION_SECRET !== "1" && process.env.PROOF_ALLOW_DEV_SESSION_SECRET !== "1") {
    throw new Error("PROOF_SESSION_SECRET is not configured");
  }
  return "proof-dev-fallback-secret-set-PROOF_SESSION_SECRET-in-production";
}

function sign(payloadB64: string): string {
  return crypto
    .createHmac("sha256", getSecret())
    .update(payloadB64)
    .digest("base64url");
}

export function encodeSession(session: UserSession): string {
  const payload = Buffer.from(JSON.stringify(session), "utf8").toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function decodeSession(token: string | undefined | null): UserSession | null {
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = sign(payload);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as UserSession;
  } catch {
    return null;
  }
}

export async function getSession(): Promise<UserSession | null> {
  const store = await cookies();
  return decodeSession(store.get(COOKIE_NAME)?.value);
}

export async function setSessionCookie(session: UserSession): Promise<void> {
  const store = await cookies();
  store.set(COOKIE_NAME, encodeSession(session), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.delete(COOKIE_NAME);
}
