import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";

export const occupancySnapshotsRouter = Router();
const adminOnly = requireAuth(["ADMIN"]);

occupancySnapshotsRouter.get("/", adminOnly, async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 200, 1000);
  const offset = Number(req.query.offset) || 0;
  const zoneId = typeof req.query.zoneId === "string" ? req.query.zoneId : undefined;
  const from = typeof req.query.from === "string" ? req.query.from : undefined;
  const to = typeof req.query.to === "string" ? req.query.to : undefined;
  const where: { zoneId?: string; recordedAt?: { gte?: Date; lte?: Date } } = {};
  if (zoneId) where.zoneId = zoneId;
  if (from || to) {
    where.recordedAt = {};
    if (from) where.recordedAt.gte = new Date(from);
    if (to) where.recordedAt.lte = new Date(to);
  }
  const [snapshots, total] = await Promise.all([
    prisma.occupancySnapshot.findMany({
      where,
      orderBy: { recordedAt: "desc" },
      take: limit,
      skip: offset,
    }),
    prisma.occupancySnapshot.count({ where }),
  ]);
  res.json({ snapshots, total });
});
