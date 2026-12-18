import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { getSessionFromRequest } from "../../../../lib/authSession";
import {
  mapAuthError,
  saveUserAvatarWebp,
} from "../../../../services/authService";

export const config = {
  api: {
    bodyParser: {
      sizeLimit: "400kb",
    },
  },
};

const bodySchema = z.object({
  webpBase64: z.string().min(32).max(400_000),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "METHOD_NOT_ALLOWED" });
  }

  const session = await getSessionFromRequest(req);
  if (!session) {
    return res.status(401).json({ error: "UNAUTHORIZED" });
  }

  const parsed = bodySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "INVALID_INPUT" });
  }

  try {
    const user = await saveUserAvatarWebp(session.sub, parsed.data.webpBase64);
    return res.status(200).json({
      ok: true,
      avatarUrl: `/api/auth/avatar/${user.id}?v=${Date.now()}`,
    });
  } catch (err) {
    const mapped = mapAuthError(err);
    return res.status(mapped.status).json({ error: mapped.code });
  }
}
