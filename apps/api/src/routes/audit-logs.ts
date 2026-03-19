import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";

export const auditLogsRouter = Router();
const adminOnly = requireAuth(["ADMIN"]);

auditLogsRouter.get("/", adminOnly, async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 50, 200);
  const offset = Number(req.query.offset) || 0;
  const action = typeof req.query.action === "string" ? req.query.action : undefined;
  const email =
    typeof req.query.email === "string"
      ? req.query.email.trim()
      : typeof req.query.user === "string"
        ? req.query.user.trim()
        : undefined;
  let matchingUserIds: string[] = [];
  if (email) {
    const users = await prisma.user.findMany({
      where: { email: { contains: email } },
      select: { id: true },
      take: 200,
    });
    matchingUserIds = users.map((u) => u.id);
  }
  const where = {
    ...(action ? { action: { contains: action } } : {}),
    ...(email ? { userId: { in: matchingUserIds } } : {}),
  };
  const hasWhere = Object.keys(where).length > 0;

  const [logs, total] = await Promise.all([
    prisma.auditLog.findMany({
      where: hasWhere ? where : undefined,
      orderBy: { createdAt: "desc" },
      take: limit,
      skip: offset,
    }),
    prisma.auditLog.count({
      where: hasWhere ? where : undefined,
    }),
  ]);

  res.json({ logs, total });
});
