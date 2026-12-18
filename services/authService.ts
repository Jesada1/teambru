import bcrypt from "bcryptjs";
import type { AccountKind, AppRole } from "@prisma/client";
import type { DemoRole } from "../types/auth";
import {
  DbNotConfiguredError,
  isDatabaseConfigured,
} from "../repositories/prisma";
import {
  createUser,
  findUserById,
  findUserByUsername,
  updateUserAvatar,
  userToPublic,
  type UserPublic,
} from "../repositories/userRepository";
import {
  AVATAR_MAX_BYTES,
  decodeBase64ToBytes,
  isWebpBuffer,
} from "../lib/webpValidate";

const BCRYPT_ROUNDS = 12;
const USERNAME_RE = /^[a-z0-9_]{3,32}$/;
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 128;
const MAX_DISPLAY = 80;

export type AuthErrorCode =
  | "DB_NOT_CONFIGURED"
  | "INVALID_INPUT"
  | "USERNAME_TAKEN"
  | "BAD_CREDENTIALS"
  | "UNAUTHORIZED"
  | "AVATAR_INVALID"
  | "AVATAR_TOO_LARGE";

export class AuthServiceError extends Error {
  constructor(public code: AuthErrorCode, message?: string) {
    super(message ?? code);
    this.name = "AuthServiceError";
  }
}

function roleToAppRole(role: DemoRole): AppRole {
  if (role === "admin") return "ADMIN";
  if (role === "teacher") return "TEACHER";
  return "STUDENT";
}

export function appRoleToDemoRole(role: AppRole): DemoRole {
  if (role === "ADMIN") return "admin";
  if (role === "TEACHER") return "teacher";
  return "student";
}

function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

function assertUsername(username: string): void {
  if (!USERNAME_RE.test(username)) {
    throw new AuthServiceError("INVALID_INPUT", "username");
  }
}

function assertPassword(password: string): void {
  if (password.length < MIN_PASSWORD || password.length > MAX_PASSWORD) {
    throw new AuthServiceError("INVALID_INPUT", "password");
  }
}

export async function registerUser(input: {
  username: string;
  password: string;
  displayName: string;
  role: DemoRole;
  /** Only allow SYSTEM when explicitly requested (ops account). */
  accountKind?: AccountKind;
}): Promise<UserPublic> {
  if (!isDatabaseConfigured()) {
    throw new AuthServiceError("DB_NOT_CONFIGURED");
  }
  const username = normalizeUsername(input.username);
  assertUsername(username);
  assertPassword(input.password);
  const displayName = input.displayName.trim().slice(0, MAX_DISPLAY) || username;
  // Business accounts by default; system admin is separate from academic admin.
  const accountKind: AccountKind =
    input.accountKind === "SYSTEM" && input.role === "admin"
      ? "SYSTEM"
      : "BUSINESS";

  const existing = await findUserByUsername(username);
  if (existing) throw new AuthServiceError("USERNAME_TAKEN");

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
  return createUser({
    username,
    passwordHash,
    displayName,
    role: roleToAppRole(input.role),
    accountKind,
  });
}

export async function authenticateUser(input: {
  username: string;
  password: string;
}): Promise<UserPublic> {
  if (!isDatabaseConfigured()) {
    throw new AuthServiceError("DB_NOT_CONFIGURED");
  }
  const username = normalizeUsername(input.username);
  assertUsername(username);
  if (!input.password) throw new AuthServiceError("BAD_CREDENTIALS");

  const user = await findUserByUsername(username);
  if (!user) throw new AuthServiceError("BAD_CREDENTIALS");

  const ok = await bcrypt.compare(input.password, user.passwordHash);
  if (!ok) throw new AuthServiceError("BAD_CREDENTIALS");

  return userToPublic(user);
}

export async function getUserProfile(userId: string): Promise<UserPublic> {
  if (!isDatabaseConfigured()) {
    throw new AuthServiceError("DB_NOT_CONFIGURED");
  }
  const user = await findUserById(userId);
  if (!user) throw new AuthServiceError("UNAUTHORIZED");
  return userToPublic(user);
}

export async function saveUserAvatarWebp(
  userId: string,
  webpBase64OrDataUrl: string
): Promise<UserPublic> {
  if (!isDatabaseConfigured()) {
    throw new AuthServiceError("DB_NOT_CONFIGURED");
  }
  let buf: Buffer;
  try {
    buf = decodeBase64ToBytes(webpBase64OrDataUrl);
  } catch {
    throw new AuthServiceError("AVATAR_INVALID");
  }
  if (buf.length === 0 || buf.length > AVATAR_MAX_BYTES) {
    throw new AuthServiceError("AVATAR_TOO_LARGE");
  }
  if (!isWebpBuffer(buf)) {
    throw new AuthServiceError("AVATAR_INVALID");
  }
  const user = await findUserById(userId);
  if (!user) throw new AuthServiceError("UNAUTHORIZED");
  return updateUserAvatar(userId, new Uint8Array(buf));
}

export function mapAuthError(err: unknown): {
  status: number;
  code: AuthErrorCode | "ERROR";
} {
  if (err instanceof AuthServiceError) {
    const status =
      err.code === "DB_NOT_CONFIGURED"
        ? 503
        : err.code === "USERNAME_TAKEN"
          ? 409
          : err.code === "UNAUTHORIZED"
            ? 401
            : err.code === "BAD_CREDENTIALS"
              ? 401
              : err.code === "AVATAR_TOO_LARGE" || err.code === "AVATAR_INVALID"
                ? 400
                : 400;
    return { status, code: err.code };
  }
  if (err instanceof DbNotConfiguredError) {
    return { status: 503, code: "DB_NOT_CONFIGURED" };
  }
  return { status: 500, code: "ERROR" };
}
