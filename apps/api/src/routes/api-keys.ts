import { Router } from "express";
import crypto from "crypto";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { auditLog, getClientIp } from "../lib/audit.js";
import { hashKey, keyPrefix } from "../lib/api-key.js";

export const apiKeysRouter = Router();
const adminOnly = requireAuth(["ADMIN"]);

apiKeysRouter.get("/", adminOnly, async (_req, res) => {
  const keys = await prisma.apiKey.findMany({
    select: { id: true, name: true, keyPrefix: true, lastUsedAt: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  });
  res.json(keys);
});

apiKeysRouter.post("/", adminOnly, async (req, res) => {
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  if (!name) {
    res.status(400).json({ error: "Name required" });
    return;
  }
  const rawKey = `pk_${crypto.randomBytes(24).toString("hex")}`;
  const keyHash = hashKey(rawKey);
  const prefix = keyPrefix(rawKey);
  await prisma.apiKey.create({
    data: { name, keyPrefix: prefix, keyHash },
  });
  const admin = (req as any).user;
  auditLog({
    action: "api_key.create",
    userId: admin?.id,
    details: name,
    ip: getClientIp(req),
  });
  res.status(201).json({ key: rawKey, name, keyPrefix: prefix, message: "Copy the key now; it will not be shown again." });
});

apiKeysRouter.delete("/:id", adminOnly, async (req, res) => {
  const deleted = await prisma.apiKey.deleteMany({ where: { id: req.params.id } });
  if (deleted.count === 0) {
    res.status(404).json({ error: "API key not found" });
    return;
  }
  const admin = (req as any).user;
  auditLog({
    action: "api_key.revoke",
    entityId: req.params.id,
    userId: admin?.id,
    ip: getClientIp(req),
  });
  res.status(204).send();
});
