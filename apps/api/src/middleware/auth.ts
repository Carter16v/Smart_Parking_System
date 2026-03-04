import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { prisma } from "../lib/prisma.js";
import { verifyApiKey } from "../lib/api-key.js";
import { getJwtSecret } from "../lib/jwt-secret.js";

export type JwtPayload = { userId: string; email: string; roleCode: string };

const apiKeyUser = {
  id: "api-key",
  email: "api@key",
  name: null,
  role: { code: "ADMIN" as const },
  roleId: "",
  password: "",
  suspended: false,
  walletBalanceCents: 0,
  resetToken: null,
  resetTokenExpiresAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

export function requireAuth(allowedRoleCodes?: string[]) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const auth = req.headers.authorization;
    const token = auth?.startsWith("Bearer ") ? auth.slice(7) : null;
    if (!token) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    if (token.startsWith("pk_")) {
      const keyAuth = await verifyApiKey(token);
      if (!keyAuth) {
        res.status(401).json({ error: "Invalid API key" });
        return;
      }
      if (allowedRoleCodes && !allowedRoleCodes.includes(keyAuth.role)) {
        res.status(403).json({ error: "Forbidden" });
        return;
      }
      (req as Request & { user: typeof apiKeyUser }).user = apiKeyUser;
      return next();
    }
    try {
      const decoded = jwt.verify(token, getJwtSecret()) as JwtPayload;
      const user = await prisma.user.findUnique({
        where: { id: decoded.userId },
        include: { role: true },
      });
      if (!user) {
        res.status(401).json({ error: "User not found" });
        return;
      }
      if (user.suspended) {
        res.status(403).json({ error: "Account is suspended" });
        return;
      }
      if (allowedRoleCodes && !allowedRoleCodes.includes(user.role.code)) {
        res.status(403).json({ error: "Forbidden" });
        return;
      }
      (req as Request & { user: typeof user }).user = user;
      next();
    } catch {
      res.status(401).json({ error: "Invalid token" });
    }
  };
}
