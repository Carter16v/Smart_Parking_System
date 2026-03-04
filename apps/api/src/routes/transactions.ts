import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { auditLog, getClientIp } from "../lib/audit.js";

export const transactionsRouter = Router();
const adminOnly = requireAuth(["ADMIN"]);

const reconcileBody = z.object({
  status: z.enum(["SUCCESS", "FAILED", "PENDING"]).optional(),
  amountCents: z.number().int().min(0).optional(),
});

transactionsRouter.patch("/:id/reconcile", adminOnly, async (req, res) => {
  const parsed = reconcileBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid body", details: parsed.error.flatten() });
    return;
  }
  const tx = await prisma.transaction.findUnique({
    where: { id: req.params.id },
    include: { session: { include: { zone: true } } },
  });
  if (!tx) {
    res.status(404).json({ error: "Transaction not found" });
    return;
  }
  const data: { status?: string; amountCents?: number } = {};
  if (parsed.data.status != null) data.status = parsed.data.status;
  if (parsed.data.amountCents != null) data.amountCents = parsed.data.amountCents;
  if (Object.keys(data).length === 0) {
    res.json(tx);
    return;
  }
  const updated = await prisma.transaction.update({
    where: { id: req.params.id },
    data,
    include: { session: { include: { zone: true } } },
  });
  if (data.status === "SUCCESS" && tx.session) {
    await prisma.parkingSession.update({
      where: { id: tx.sessionId },
      data: {
        amountPaidCents: data.amountCents ?? tx.amountCents,
        status: "PAID",
      },
    });
  }
  const admin = (req as any).user;
  auditLog({
    action: "transaction.reconcile",
    entityType: "transaction",
    entityId: updated.id,
    userId: admin?.id,
    details: JSON.stringify(data),
    ip: getClientIp(req),
  });
  res.json(updated);
});

transactionsRouter.get("/", adminOnly, async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 100, 500);
  const offset = Number(req.query.offset) || 0;
  const status = typeof req.query.status === "string" ? req.query.status : undefined;
  const from = typeof req.query.from === "string" ? req.query.from : undefined;
  const to = typeof req.query.to === "string" ? req.query.to : undefined;

  const where: { status?: string; createdAt?: { gte?: Date; lte?: Date } } = {};
  if (status) where.status = status;
  if (from || to) {
    where.createdAt = {};
    if (from) where.createdAt.gte = new Date(from);
    if (to) where.createdAt.lte = new Date(to);
  }

  const [transactions, total] = await Promise.all([
    prisma.transaction.findMany({
      where,
      include: { session: { include: { zone: true } } },
      orderBy: { createdAt: "desc" },
      take: limit,
      skip: offset,
    }),
    prisma.transaction.count({ where }),
  ]);

  res.json({ transactions, total });
});
