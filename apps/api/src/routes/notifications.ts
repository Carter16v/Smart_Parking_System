import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import { prisma } from "../lib/prisma.js";
import { registerDeviceToken, unregisterDeviceToken } from "../lib/push.js";

export const notificationsRouter = Router();
const authAny = requireAuth(["ADMIN", "MOTORIST", "MARSHAL"]);
const registerTokenBody = z.object({
  token: z.string().min(20),
  platform: z.string().min(2).max(20).optional().default("unknown"),
});
const removeTokenBody = z.object({
  token: z.string().min(20),
});

notificationsRouter.get("/me", authAny, async (req, res) => {
  const user = (req as any).user;
  if (!user?.id) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const unreadOnly = req.query.unread === "true" || req.query.unread === "1";
  const list = await prisma.marshalAlert.findMany({
    where: {
      userId: user.id,
      ...(unreadOnly ? { readAt: null } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  res.json(list);
});

notificationsRouter.patch("/:id/read", authAny, async (req, res) => {
  const user = (req as any).user;
  if (!user?.id) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const updated = await prisma.marshalAlert.updateMany({
    where: { id: req.params.id, userId: user.id },
    data: { readAt: new Date() },
  });
  if (updated.count === 0) {
    res.status(404).json({ error: "Notification not found" });
    return;
  }
  res.json({ ok: true });
});

notificationsRouter.post("/device-token", authAny, async (req, res) => {
  const user = (req as any).user;
  if (!user?.id) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = registerTokenBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid body", details: parsed.error.flatten() });
    return;
  }
  await registerDeviceToken({
    userId: user.id,
    token: parsed.data.token.trim(),
    platform: parsed.data.platform.trim().toLowerCase(),
  });
  res.json({ ok: true });
});

notificationsRouter.delete("/device-token", authAny, async (req, res) => {
  const user = (req as any).user;
  if (!user?.id) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = removeTokenBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid body", details: parsed.error.flatten() });
    return;
  }
  await unregisterDeviceToken({
    userId: user.id,
    token: parsed.data.token.trim(),
  });
  res.json({ ok: true });
});
