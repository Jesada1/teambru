import type { AccountKind, AppRole, User } from "@prisma/client";
import { getPrisma } from "./prisma";

export type UserPublic = {
  id: string;
  username: string;
  displayName: string;
  role: AppRole;
  accountKind: AccountKind;
  hasAvatar: boolean;
  createdAt: Date;
};

function toPublic(user: User): UserPublic {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    accountKind: user.accountKind,
    hasAvatar: Boolean(user.avatarWebp && user.avatarWebp.length > 0),
    createdAt: user.createdAt,
  };
}

export async function findUserByUsername(
  username: string
): Promise<User | null> {
  const prisma = getPrisma();
  return prisma.user.findUnique({
    where: { username: username.trim().toLowerCase() },
  });
}

export async function findUserById(id: string): Promise<User | null> {
  const prisma = getPrisma();
  return prisma.user.findUnique({ where: { id } });
}

export async function createUser(input: {
  username: string;
  passwordHash: string;
  displayName: string;
  role: AppRole;
  accountKind: AccountKind;
}): Promise<UserPublic> {
  const prisma = getPrisma();
  const user = await prisma.user.create({
    data: {
      username: input.username.trim().toLowerCase(),
      passwordHash: input.passwordHash,
      displayName: input.displayName.trim(),
      role: input.role,
      accountKind: input.accountKind,
    },
  });
  return toPublic(user);
}

export async function updateUserAvatar(
  userId: string,
  webp: Uint8Array
): Promise<UserPublic> {
  const prisma = getPrisma();
  const user = await prisma.user.update({
    where: { id: userId },
    data: {
      // Prisma Bytes accepts Uint8Array; Buffer subtype needs a cast on newer TS.
      avatarWebp: Uint8Array.from(webp),
    },
  });
  return toPublic(user);
}

export async function getUserAvatarWebp(
  userId: string
): Promise<Buffer | null> {
  const prisma = getPrisma();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { avatarWebp: true },
  });
  if (!user?.avatarWebp || user.avatarWebp.length === 0) return null;
  return Buffer.from(user.avatarWebp);
}

export function userToPublic(user: User): UserPublic {
  return toPublic(user);
}
