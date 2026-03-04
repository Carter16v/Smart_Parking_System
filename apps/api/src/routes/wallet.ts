import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";

export const walletRouter = Router();
const authAny = requireAuth(["ADMIN", "MOTORIST", "MARSHAL"]);

const BILLING_UNIT_MINUTES = 30;
const BILLING_RATE_CENTS_PER_HOUR = 100;
const ACTIVE_STATUSES = ["ACTIVE", "PAID", "OVERDUE"] as const;

function normalizeDurationMinutes(raw: number) {
  return Math.round(raw / BILLING_UNIT_MINUTES) * BILLING_UNIT_MINUTES;
}

function amountFromMinutes(durationMinutes: number) {
  return Math.round((durationMinutes / 60) * BILLING_RATE_CENTS_PER_HOUR);
}

walletRouter.get("/summary", authAny, async (req, res) => {
  const user = (req as any).user;
  if (!user?.id) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: { walletBalanceCents: true },
  });
  if (!dbUser) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  const activeSession = await prisma.parkingSession.findFirst({
    where: {
      userId: user.id,
      status: { in: [...ACTIVE_STATUSES] },
    },
    include: { zone: { select: { code: true, name: true } } },
    orderBy: { startedAt: "desc" },
  });

  let dueCents = 0;
  let dueMinutes = 0;
  if (activeSession) {
    const elapsed = Math.max(0, Math.floor((Date.now() - activeSession.startedAt.getTime()) / 60000));
    const remaining = activeSession.paidMinutes - elapsed;
    const overstayMinutes = remaining < 0 ? -remaining : 0;
    dueMinutes = overstayMinutes > 0 ? normalizeDurationMinutes(overstayMinutes) : 0;
    dueCents = dueMinutes > 0 ? amountFromMinutes(dueMinutes) : 0;
  }

  res.json({
    walletBalanceCents: dbUser.walletBalanceCents ?? 0,
    dueCents,
    dueMinutes,
    activeSession: activeSession
      ? {
          id: activeSession.id,
          plateNumber: activeSession.plateNumber,
          status: activeSession.status,
          startedAt: activeSession.startedAt,
          paidMinutes: activeSession.paidMinutes,
          zone: activeSession.zone,
        }
      : null,
  });
});

const historyQuery = z.object({
  take: z.coerce.number().int().min(1).max(100).default(20),
});

walletRouter.get("/history", authAny, async (req, res) => {
  const user = (req as any).user;
  if (!user?.id) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = historyQuery.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid query", details: parsed.error.flatten() });
    return;
  }
  const entries = await prisma.walletLedger.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: parsed.data.take,
  });
  res.json(entries);
});

walletRouter.get("/transactions", authAny, async (req, res) => {
  const user = (req as any).user;
  if (!user?.id) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = historyQuery.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid query", details: parsed.error.flatten() });
    return;
  }
  const take = parsed.data.take;

  const [sessionTransactions, walletEntries] = await Promise.all([
    prisma.transaction.findMany({
      where: { session: { userId: user.id } },
      include: {
        session: {
          select: {
            id: true,
            plateNumber: true,
            zone: { select: { code: true, name: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take,
    }),
    prisma.walletLedger.findMany({
      where: {
        userId: user.id,
        source: { not: "SESSION_TOPUP" },
      },
      orderBy: { createdAt: "desc" },
      take,
    }),
  ]);

  const txItems = sessionTransactions.map((tx) => ({
    id: tx.id,
    kind: "SESSION_PAYMENT",
    direction: "DEBIT",
    method: tx.gatewayRef?.startsWith("wallet:") ? "WALLET" : "STRIPE",
    status: tx.status,
    amountCents: tx.amountCents,
    createdAt: tx.createdAt,
    source: "SESSION_PAYMENT",
    reference: tx.gatewayRef,
    session: tx.session,
  }));

  const walletItems = walletEntries.map((entry) => ({
    id: entry.id,
    kind: "WALLET_ACTIVITY",
    direction: entry.type === "CREDIT" ? "CREDIT" : "DEBIT",
    method: entry.source === "STRIPE_TOPUP" ? "STRIPE" : "WALLET",
    status: "SUCCESS",
    amountCents: entry.amountCents,
    createdAt: entry.createdAt,
    source: entry.source,
    reference: entry.reference,
    session: null,
  }));

  const merged = [...txItems, ...walletItems]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, take);

  res.json(merged);
});
