import { Request, Response, NextFunction } from "express";
import { prisma } from "../lib/prisma.js";

let cache: { value: boolean; until: number } = { value: false, until: 0 };
const CACHE_MS = 5000;

export async function maintenanceMode(req: Request, res: Response, next: NextFunction) {
  const path = req.path;
  if (path === "/health") return next();
  if (path === "/api/auth/login" || path === "/api/auth/forgot-password") return next();
  if (path === "/api/system-config" && req.method === "PUT") return next();

  const now = Date.now();
  if (now < cache.until) {
    if (cache.value) {
      res.status(503).json({ error: "System under maintenance" });
      return;
    }
    return next();
  }

  const row = await prisma.systemConfig.findUnique({
    where: { key: "maintenance_mode" },
  }).catch(() => null);
  const enabled = row?.value === "true" || row?.value === "1";
  cache = { value: enabled, until: now + CACHE_MS };

  if (enabled) {
    res.status(503).json({ error: "System under maintenance" });
    return;
  }
  next();
}

export function clearMaintenanceCache() {
  cache = { value: false, until: 0 };
}
