import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import {
  clearSessionCookie,
  setSessionCookie,
  signSession,
} from "../../../lib/authSession";
import {
  appRoleToDemoRole,
  mapAuthError,
  registerUser,
} from "../../../services/authService";

const bodySchema = z.object({
  username: z.string().min(3).max(32),
  password: z.string().min(8).max(128),
  displayName: z.string().min(1).max(80),
  role: z.enum(["admin", "teacher", "student"]),
  accountKind: z.enum(["SYSTEM", "BUSINESS"]).optional(),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "METHOD_NOT_ALLOWED" });
  }

  const parsed = bodySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "INVALID_INPUT" });
  }

  try {
    const user = await registerUser({
      username: parsed.data.username,
      password: parsed.data.password,
      displayName: parsed.data.displayName,
      role: parsed.data.role,
      accountKind: parsed.data.accountKind,
    });
    const role = appRoleToDemoRole(user.role);
    const token = await signSession({
      sub: user.id,
      username: user.username,
      role,
      displayName: user.displayName,
    });
    setSessionCookie(res, token);
    return res.status(201).json({
      user: {
        id: user.id,
        username: user.username,
        displayName: user.displayName,
        role,
        accountKind: user.accountKind,
        hasAvatar: user.hasAvatar,
        avatarUrl: user.hasAvatar ? `/api/auth/avatar/${user.id}` : null,
      },
    });
  } catch (err) {
    clearSessionCookie(res);
    const mapped = mapAuthError(err);
    return res.status(mapped.status).json({ error: mapped.code });
  }
}
