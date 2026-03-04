import { Router } from "express";
import crypto from "crypto";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { auditLog, getClientIp } from "../lib/audit.js";
import { setJwtSecretOverride } from "../lib/jwt-secret.js";

export const adminRouter = Router();
const adminOnly = requireAuth(["ADMIN"]);

adminRouter.post("/rotate-jwt", adminOnly, async (req, res) => {
  const newSecret = crypto.randomBytes(32).toString("hex");
  await prisma.systemConfig.upsert({
    where: { key: "jwt_secret_override" },
    create: { key: "jwt_secret_override", value: newSecret },
    update: { value: newSecret },
  });
  setJwtSecretOverride(newSecret);
  const user = (req as any).user;
  auditLog({
    action: "admin.rotate_jwt",
    userId: user?.id,
    details: "JWT secret rotated",
    ip: getClientIp(req),
  });
  res.json({ ok: true, message: "JWT secret rotated. New tokens will use the new secret. Existing tokens remain valid until expiry." });
});
