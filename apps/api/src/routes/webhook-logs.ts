import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";

export const webhookLogsRouter = Router();
const adminOnly = requireAuth(["ADMIN"]);

webhookLogsRouter.get("/", adminOnly, async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 100, 500);
  const offset = Number(req.query.offset) || 0;
  const source = typeof req.query.source === "string" ? req.query.source : undefined;
  const where = source ? { source } : undefined;
  const [logs, total] = await Promise.all([
    prisma.webhookLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: limit,
      skip: offset,
    }),
    prisma.webhookLog.count({ where }),
  ]);
  res.json({ logs, total });
});

webhookLogsRouter.post("/", adminOnly, async (req, res) => {
  const source = typeof req.body?.source === "string" ? req.body.source : "manual";
  const event = typeof req.body?.event === "string" ? req.body.event : "test";
  const payload = typeof req.body?.payload === "string" ? req.body.payload : JSON.stringify(req.body?.payload ?? {});
  const status = typeof req.body?.status === "string" ? req.body.status : "logged";
  const response = typeof req.body?.response === "string" ? req.body.response : null;
  const log = await prisma.webhookLog.create({
    data: { source, event, payload, status, response },
  });
  res.status(201).json(log);
});
