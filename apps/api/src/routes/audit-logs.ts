import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";

export const auditLogsRouter = Router();
const adminOnly = requireAuth(["ADMIN"]);

auditLogsRouter.get("/", adminOnly, async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 50, 200);
  const offset = Number(req.query.offset) || 0;
  const action = typeof req.query.action === "string" ? req.query.action : undefined;

  const [logs, total] = await Promise.all([
    prisma.auditLog.findMany({
      where: action ? { action: { contains: action } } : undefined,
      orderBy: { createdAt: "desc" },
      take: limit,
      skip: offset,
    }),
    prisma.auditLog.count({
      where: action ? { action: { contains: action } } : undefined,
    }),
  ]);

  res.json({ logs, total });
});
