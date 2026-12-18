import type { NextApiRequest, NextApiResponse } from "next";
import { getUserAvatarWebp } from "../../../../repositories/userRepository";
import {
  DbNotConfiguredError,
  isDatabaseConfigured,
} from "../../../../repositories/prisma";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).end();
  }

  const userId = String(req.query.userId ?? "");
  if (!userId || userId.length > 64) {
    return res.status(400).end();
  }

  if (!isDatabaseConfigured()) {
    return res.status(503).end();
  }

  try {
    const buf = await getUserAvatarWebp(userId);
    if (!buf) return res.status(404).end();
    res.setHeader("Content-Type", "image/webp");
    res.setHeader("Cache-Control", "private, max-age=3600");
    return res.status(200).send(buf);
  } catch (err) {
    if (err instanceof DbNotConfiguredError) {
      return res.status(503).end();
    }
    return res.status(500).end();
  }
}
