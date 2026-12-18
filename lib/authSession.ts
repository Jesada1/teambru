import { SignJWT, jwtVerify } from "jose";
import type { NextApiRequest, NextApiResponse } from "next";
import type { DemoRole } from "../types/auth";

export const SESSION_COOKIE = "teambru_session";
const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 7; // 7 days

export type SessionPayload = {
  sub: string;
  username: string;
  role: DemoRole;
  displayName: string;
};

function secretKey(): Uint8Array {
  const raw =
    process.env.AUTH_SECRET?.trim() ||
    process.env.DATABASE_URL?.slice(0, 48) ||
    "teambru-dev-auth-secret-change-me";
  return new TextEncoder().encode(raw);
}

export async function signSession(payload: SessionPayload): Promise<string> {
  return new SignJWT({
    username: payload.username,
    role: payload.role,
    displayName: payload.displayName,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE_SEC}s`)
    .sign(secretKey());
}

export async function verifySession(
  token: string
): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, secretKey());
    const sub = typeof payload.sub === "string" ? payload.sub : "";
    const username =
      typeof payload.username === "string" ? payload.username : "";
    const role = payload.role;
    const displayName =
      typeof payload.displayName === "string" ? payload.displayName : username;
    if (
      !sub ||
      !username ||
      (role !== "admin" && role !== "teacher" && role !== "student")
    ) {
      return null;
    }
    return { sub, username, role, displayName };
  } catch {
    return null;
  }
}

export function readCookie(
  req: NextApiRequest,
  name: string
): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  const parts = header.split(";");
  for (const part of parts) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

export function setSessionCookie(res: NextApiResponse, token: string): void {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MAX_AGE_SEC}${secure}`
  );
}

export function clearSessionCookie(res: NextApiResponse): void {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`
  );
}

export async function getSessionFromRequest(
  req: NextApiRequest
): Promise<SessionPayload | null> {
  const token = readCookie(req, SESSION_COOKIE);
  if (!token) return null;
  return verifySession(token);
}
