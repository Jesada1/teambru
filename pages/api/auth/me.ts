import type { NextApiRequest, NextApiResponse } from "next";
import { getSessionFromRequest } from "../../../lib/authSession";
import {
  appRoleToDemoRole,
  getUserProfile,
  mapAuthError,
} from "../../../services/authService";
import { isDatabaseConfigured } from "../../../repositories/prisma";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "METHOD_NOT_ALLOWED" });
  }

  const session = await getSessionFromRequest(req);
  if (!session) {
    return res.status(401).json({ error: "UNAUTHORIZED" });
  }

  if (!isDatabaseConfigured()) {
    return res.status(200).json({
      user: {
        id: session.sub,
        username: session.username,
        displayName: session.displayName,
        role: session.role,
        accountKind: "BUSINESS",
        hasAvatar: false,
        avatarUrl: null,
        mode: "session-only",
      },
    });
  }

  try {
    const user = await getUserProfile(session.sub);
    const role = appRoleToDemoRole(user.role);
    return res.status(200).json({
      user: {
        id: user.id,
        username: user.username,
        displayName: user.displayName,
        role,
        accountKind: user.accountKind,
        hasAvatar: user.hasAvatar,
        avatarUrl: user.hasAvatar ? `/api/auth/avatar/${user.id}` : null,
        mode: "db",
      },
    });
  } catch (err) {
    const mapped = mapAuthError(err);
    return res.status(mapped.status).json({ error: mapped.code });
  }
}
