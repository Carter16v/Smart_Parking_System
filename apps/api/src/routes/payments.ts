import { Router } from "express";
import { z } from "zod";
import Stripe from "stripe";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { auditLog, getClientIp } from "../lib/audit.js";
import { env } from "../env.js";
import { isValidPlate, normalizePlate } from "../lib/plate.js";

export const paymentsRouter = Router();
const authAny = requireAuth(["ADMIN", "MOTORIST", "MARSHAL"]);
const adminOnly = requireAuth(["ADMIN"]);
const ACTIVE_STATUSES = ["ACTIVE", "PAID", "OVERDUE"] as const;
const BILLING_UNIT_MINUTES = 30;
const BILLING_RATE_CENTS_PER_HOUR = 100;

function normalizeDurationMinutes(raw: number) {
  return Math.round(raw / BILLING_UNIT_MINUTES) * BILLING_UNIT_MINUTES;
}

function amountFromMinutes(durationMinutes: number) {
  return Math.round((durationMinutes / 60) * BILLING_RATE_CENTS_PER_HOUR);
}

function calcEndedSessionDueCents(session: { startedAt: Date; endedAt?: Date | null; paidMinutes: number }) {
  if (!session.endedAt) return 0;
  const elapsed = Math.max(
    0,
    Math.floor((new Date(session.endedAt).getTime() - new Date(session.startedAt).getTime()) / 60000)
  );
  const overstayMinutes = Math.max(0, elapsed - (session.paidMinutes ?? 0));
  if (overstayMinutes <= 0) return 0;
  const dueMinutes = Math.ceil(overstayMinutes / BILLING_UNIT_MINUTES) * BILLING_UNIT_MINUTES;
  return amountFromMinutes(dueMinutes);
}

async function hasOutstandingEndedSessions(userId: string) {
  const ended = await prisma.parkingSession.findMany({
    where: { userId, status: "ENDED" },
    select: { id: true, startedAt: true, endedAt: true, paidMinutes: true },
    orderBy: { endedAt: "desc" },
    take: 200,
  });
  return ended.some((s) => calcEndedSessionDueCents(s) > 0);
}

function getStripeClient() {
  if (!env.STRIPE_SECRET_KEY) {
    return null;
  }
  return new Stripe(env.STRIPE_SECRET_KEY);
}

const initiatePaymentBody = z.object({
  sessionId: z.string().min(1),
  amountCents: z.number().int().min(1),
  paidMinutes: z.number().int().min(BILLING_UNIT_MINUTES).optional(),
});

const initiateSessionPaymentBody = z.object({
  zoneId: z.string().min(1),
  plateNumber: z.string().min(3).max(20),
  durationMinutes: z.number().int().min(BILLING_UNIT_MINUTES).max(24 * 60),
});

const walletPaymentBody = z.object({
  sessionId: z.string().min(1),
  amountCents: z.number().int().min(1),
  paidMinutes: z.number().int().min(BILLING_UNIT_MINUTES),
});

const walletTopUpBody = z.object({
  amountCents: z.number().int().min(100),
});

paymentsRouter.post("/initiate", authAny, async (req, res) => {
  const stripe = getStripeClient();
  if (!stripe) {
    res.status(501).json({ error: "Stripe is not configured" });
    return;
  }
  const parsed = initiatePaymentBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid body", details: parsed.error.flatten() });
    return;
  }

  const { sessionId, amountCents } = parsed.data;
  const paidMinutes = parsed.data.paidMinutes;
  if (paidMinutes !== undefined) {
    const normalized = normalizeDurationMinutes(paidMinutes);
    if (normalized !== paidMinutes) {
      res.status(400).json({ error: `paidMinutes must be in ${BILLING_UNIT_MINUTES}-minute steps` });
      return;
    }
    const expectedAmount = amountFromMinutes(paidMinutes);
    if (expectedAmount !== amountCents) {
      res.status(400).json({ error: "amountCents does not match selected paidMinutes" });
      return;
    }
  }
  const idempotencyKeyHeader = req.headers["idempotency-key"];
  const idempotencyKey =
    typeof idempotencyKeyHeader === "string"
      ? idempotencyKeyHeader
      : Array.isArray(idempotencyKeyHeader)
        ? idempotencyKeyHeader[0]
        : undefined;
  const session = await prisma.parkingSession.findUnique({
    where: { id: sessionId },
    include: { zone: true },
  });
  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }
  const user = (req as any).user;
  if (user?.role?.code === "MOTORIST" && session.userId !== user?.id) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  const intent = await stripe.paymentIntents.create(
    {
      amount: amountCents,
      currency: env.STRIPE_CURRENCY.toLowerCase(),
      metadata: {
        sessionId: session.id,
        plateNumber: session.plateNumber,
        zoneCode: session.zone?.code ?? "",
        paidMinutes: paidMinutes != null ? String(paidMinutes) : "",
        paymentKind: paidMinutes != null ? "TOPUP" : "DIRECT",
      },
      automatic_payment_methods: { enabled: true },
    },
    idempotencyKey ? { idempotencyKey } : undefined
  );

  const tx = await prisma.transaction.create({
    data: {
      sessionId: session.id,
      amountCents,
      status: "PENDING",
      gatewayRef: intent.id,
    },
  });
  auditLog({
    action: "payment.initiate",
    entityType: "transaction",
    entityId: tx.id,
    userId: user?.id,
    details: JSON.stringify({ sessionId: session.id, amountCents, gatewayRef: intent.id }),
    ip: getClientIp(req),
  });

  res.status(201).json({
    transactionId: tx.id,
    paymentIntentId: intent.id,
    clientSecret: intent.client_secret,
    status: tx.status,
  });
});

paymentsRouter.get("/wallet-balance", authAny, async (req, res) => {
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
  res.json({ walletBalanceCents: dbUser.walletBalanceCents ?? 0 });
});

paymentsRouter.post("/wallet", authAny, async (req, res) => {
  const parsed = walletPaymentBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid body", details: parsed.error.flatten() });
    return;
  }

  const user = (req as any).user;
  if (!user?.id) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const { sessionId, amountCents, paidMinutes } = parsed.data;
  const normalized = normalizeDurationMinutes(paidMinutes);
  if (normalized !== paidMinutes) {
    res.status(400).json({ error: `paidMinutes must be in ${BILLING_UNIT_MINUTES}-minute steps` });
    return;
  }
  const expectedAmount = amountFromMinutes(paidMinutes);
  if (expectedAmount !== amountCents) {
    res.status(400).json({ error: "amountCents does not match selected paidMinutes" });
    return;
  }

  const session = await prisma.parkingSession.findUnique({
    where: { id: sessionId },
    include: { zone: true },
  });
  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }
  if (session.userId !== user.id) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  const result = await prisma.$transaction(async (tx) => {
    const updatedUser = await tx.user.updateMany({
      where: {
        id: user.id,
        walletBalanceCents: { gte: amountCents },
      },
      data: {
        walletBalanceCents: { decrement: amountCents },
      },
    });
    if (updatedUser.count === 0) {
      return { ok: false as const };
    }

    const transaction = await tx.transaction.create({
      data: {
        sessionId: session.id,
        amountCents,
        status: "SUCCESS",
        gatewayRef: `wallet:${Date.now()}`,
      },
    });

    const nextPaidMinutes = (session.paidMinutes ?? 0) + paidMinutes;
    const isEndedSession = !!session.endedAt || session.status === "ENDED";
    const updatedSession = await tx.parkingSession.update({
      where: { id: session.id },
      data: {
        status: isEndedSession ? "ENDED" : "PAID",
        endedAt: isEndedSession ? session.endedAt : null,
        paidMinutes: nextPaidMinutes,
        amountPaidCents: (session.amountPaidCents ?? 0) + amountCents,
      },
      select: { id: true, paidMinutes: true, amountPaidCents: true, status: true },
    });

    const freshUser = await tx.user.findUnique({
      where: { id: user.id },
      select: { walletBalanceCents: true },
    });

    await tx.walletLedger.create({
      data: {
        userId: user.id,
        type: "DEBIT",
        amountCents,
        balanceAfterCents: freshUser?.walletBalanceCents ?? 0,
        source: "SESSION_TOPUP",
        reference: transaction.id,
        metadata: JSON.stringify({
          sessionId: session.id,
          paidMinutes,
        }),
      },
    });

    return {
      ok: true as const,
      transaction,
      updatedSession,
      walletBalanceCents: freshUser?.walletBalanceCents ?? 0,
    };
  });

  if (!result.ok) {
    res.status(400).json({ error: "Insufficient wallet balance" });
    return;
  }

  auditLog({
    action: "payment.wallet",
    entityType: "transaction",
    entityId: result.transaction.id,
    userId: user.id,
    details: JSON.stringify({
      sessionId: session.id,
      amountCents,
      paidMinutes,
      walletBalanceCents: result.walletBalanceCents,
    }),
    ip: getClientIp(req),
  });

  res.status(201).json({
    transactionId: result.transaction.id,
    status: result.transaction.status,
    walletBalanceCents: result.walletBalanceCents,
    session: result.updatedSession,
  });
});

paymentsRouter.post("/wallet/topup-intent", authAny, async (req, res) => {
  const stripe = getStripeClient();
  if (!stripe) {
    res.status(501).json({ error: "Stripe is not configured" });
    return;
  }

  const parsed = walletTopUpBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid body", details: parsed.error.flatten() });
    return;
  }

  const user = (req as any).user;
  if (!user?.id) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const idempotencyKeyHeader = req.headers["idempotency-key"];
  const idempotencyKey =
    typeof idempotencyKeyHeader === "string"
      ? idempotencyKeyHeader
      : Array.isArray(idempotencyKeyHeader)
        ? idempotencyKeyHeader[0]
        : undefined;

  const intent = await stripe.paymentIntents.create(
    {
      amount: parsed.data.amountCents,
      currency: env.STRIPE_CURRENCY.toLowerCase(),
      metadata: {
        paymentKind: "WALLET_TOPUP",
        userId: user.id,
      },
      automatic_payment_methods: { enabled: true },
    },
    idempotencyKey ? { idempotencyKey } : undefined
  );

  auditLog({
    action: "payment.wallet_topup_initiate",
    entityType: "user",
    entityId: user.id,
    userId: user.id,
    details: JSON.stringify({
      amountCents: parsed.data.amountCents,
      paymentIntentId: intent.id,
    }),
    ip: getClientIp(req),
  });

  res.status(201).json({
    paymentIntentId: intent.id,
    clientSecret: intent.client_secret,
  });
});

paymentsRouter.post("/initiate-session", authAny, async (req, res) => {
  const stripe = getStripeClient();
  if (!stripe) {
    res.status(501).json({ error: "Stripe is not configured" });
    return;
  }
  const parsed = initiateSessionPaymentBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid body", details: parsed.error.flatten() });
    return;
  }

  const { zoneId, plateNumber } = parsed.data;
  const durationMinutes = normalizeDurationMinutes(parsed.data.durationMinutes);
  if (durationMinutes < BILLING_UNIT_MINUTES) {
    res.status(400).json({ error: `Minimum parking duration is ${BILLING_UNIT_MINUTES} minutes` });
    return;
  }
  const amountCents = amountFromMinutes(durationMinutes);
  const normalizedPlate = normalizePlate(plateNumber);
  if (!isValidPlate(normalizedPlate)) {
    res.status(400).json({ error: "Invalid plate number format" });
    return;
  }

  const zone = await prisma.zone.findFirst({ where: { id: zoneId, enabled: true } });
  if (!zone) {
    res.status(400).json({ error: "Zone not found or disabled" });
    return;
  }
  const user = (req as any).user;
  if (user?.role?.code === "MOTORIST") {
    const hasOutstanding = await hasOutstandingEndedSessions(user.id);
    if (hasOutstanding) {
      res.status(409).json({
        error: "You have unpaid ended sessions. Please clear outstanding payments before parking again.",
      });
      return;
    }
    const existingActive = await prisma.parkingSession.findFirst({
      where: {
        userId: user.id,
        status: { in: [...ACTIVE_STATUSES] },
      },
      select: { id: true },
    });
    if (existingActive) {
      res.status(409).json({ error: "Motorist already has an active session" });
      return;
    }
  }
  const now = new Date();
  const session = await prisma.parkingSession.create({
    data: {
      zoneId,
      plateNumber: normalizedPlate,
      userId: user?.id ?? null,
      startedAt: now,
      endedAt: now,
      paidMinutes: 0,
      amountPaidCents: 0,
      status: "ENDED",
    },
  });

  const idempotencyKeyHeader = req.headers["idempotency-key"];
  const idempotencyKey =
    typeof idempotencyKeyHeader === "string"
      ? idempotencyKeyHeader
      : Array.isArray(idempotencyKeyHeader)
        ? idempotencyKeyHeader[0]
        : undefined;
  const intent = await stripe.paymentIntents.create(
    {
      amount: amountCents,
      currency: env.STRIPE_CURRENCY.toLowerCase(),
      metadata: {
        sessionId: session.id,
        plateNumber: session.plateNumber,
        zoneCode: zone.code,
        paidMinutes: String(durationMinutes),
        paymentKind: "SESSION_START",
      },
      automatic_payment_methods: { enabled: true },
    },
    idempotencyKey ? { idempotencyKey } : undefined
  );

  const tx = await prisma.transaction.create({
    data: {
      sessionId: session.id,
      amountCents,
      status: "PENDING",
      gatewayRef: intent.id,
    },
  });
  auditLog({
    action: "payment.initiate_session",
    entityType: "transaction",
    entityId: tx.id,
    userId: user?.id,
    details: JSON.stringify({
      sessionId: session.id,
      zoneId,
      plateNumber: normalizedPlate,
      durationMinutes,
      amountCents,
      gatewayRef: intent.id,
    }),
    ip: getClientIp(req),
  });

  res.status(201).json({
    transactionId: tx.id,
    sessionId: session.id,
    paymentIntentId: intent.id,
    clientSecret: intent.client_secret,
    amountCents,
    durationMinutes,
    status: tx.status,
  });
});

paymentsRouter.post("/initiate-session-wallet", authAny, async (req, res) => {
  const parsed = initiateSessionPaymentBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid body", details: parsed.error.flatten() });
    return;
  }

  const user = (req as any).user;
  if (!user?.id) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  if (user?.role?.code === "MOTORIST") {
    const hasOutstanding = await hasOutstandingEndedSessions(user.id);
    if (hasOutstanding) {
      res.status(409).json({
        error: "You have unpaid ended sessions. Please clear outstanding payments before parking again.",
      });
      return;
    }
    const existingActive = await prisma.parkingSession.findFirst({
      where: {
        userId: user.id,
        status: { in: [...ACTIVE_STATUSES] },
      },
      select: { id: true },
    });
    if (existingActive) {
      res.status(409).json({ error: "Motorist already has an active session" });
      return;
    }
  }

  const { zoneId, plateNumber } = parsed.data;
  const durationMinutes = normalizeDurationMinutes(parsed.data.durationMinutes);
  if (durationMinutes < BILLING_UNIT_MINUTES) {
    res.status(400).json({ error: `Minimum parking duration is ${BILLING_UNIT_MINUTES} minutes` });
    return;
  }
  const amountCents = amountFromMinutes(durationMinutes);
  const normalizedPlate = normalizePlate(plateNumber);
  if (!isValidPlate(normalizedPlate)) {
    res.status(400).json({ error: "Invalid plate number format" });
    return;
  }
  const zone = await prisma.zone.findFirst({ where: { id: zoneId, enabled: true } });
  if (!zone) {
    res.status(400).json({ error: "Zone not found or disabled" });
    return;
  }

  const now = new Date();
  const result = await prisma.$transaction(async (tx) => {
    const updatedUser = await tx.user.updateMany({
      where: {
        id: user.id,
        walletBalanceCents: { gte: amountCents },
      },
      data: {
        walletBalanceCents: { decrement: amountCents },
      },
    });
    if (updatedUser.count === 0) {
      return { ok: false as const };
    }

    const session = await tx.parkingSession.create({
      data: {
        zoneId,
        plateNumber: normalizedPlate,
        userId: user.id,
        startedAt: now,
        endedAt: null,
        paidMinutes: durationMinutes,
        amountPaidCents: amountCents,
        status: "PAID",
      },
      select: {
        id: true,
        status: true,
        paidMinutes: true,
        amountPaidCents: true,
      },
    });

    const transaction = await tx.transaction.create({
      data: {
        sessionId: session.id,
        amountCents,
        status: "SUCCESS",
        gatewayRef: `wallet:start:${Date.now()}`,
      },
      select: { id: true, status: true },
    });

    const freshUser = await tx.user.findUnique({
      where: { id: user.id },
      select: { walletBalanceCents: true },
    });

    await tx.walletLedger.create({
      data: {
        userId: user.id,
        type: "DEBIT",
        amountCents,
        balanceAfterCents: freshUser?.walletBalanceCents ?? 0,
        source: "SESSION_START",
        reference: transaction.id,
        metadata: JSON.stringify({
          sessionId: session.id,
          zoneId,
          plateNumber: normalizedPlate,
          paidMinutes: durationMinutes,
        }),
      },
    });

    return {
      ok: true as const,
      session,
      transaction,
      walletBalanceCents: freshUser?.walletBalanceCents ?? 0,
    };
  });

  if (!result.ok) {
    res.status(400).json({ error: "Insufficient wallet balance" });
    return;
  }

  auditLog({
    action: "payment.initiate_session_wallet",
    entityType: "transaction",
    entityId: result.transaction.id,
    userId: user.id,
    details: JSON.stringify({
      sessionId: result.session.id,
      zoneId,
      plateNumber: normalizedPlate,
      durationMinutes,
      amountCents,
      walletBalanceCents: result.walletBalanceCents,
    }),
    ip: getClientIp(req),
  });

  res.status(201).json({
    transactionId: result.transaction.id,
    sessionId: result.session.id,
    status: result.transaction.status,
    walletBalanceCents: result.walletBalanceCents,
    amountCents,
    durationMinutes,
  });
});

paymentsRouter.post("/retry/:id", adminOnly, async (req, res) => {
  const stripe = getStripeClient();
  if (!stripe) {
    res.status(501).json({ error: "Stripe is not configured" });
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

  if (tx.status !== "FAILED" && tx.status !== "PENDING") {
    res.status(400).json({ error: `Retry is only allowed for FAILED or PENDING transactions (current: ${tx.status})` });
    return;
  }

  const idempotencyKeyHeader = req.headers["idempotency-key"];
  const idempotencyKey =
    typeof idempotencyKeyHeader === "string"
      ? idempotencyKeyHeader
      : Array.isArray(idempotencyKeyHeader)
        ? idempotencyKeyHeader[0]
        : undefined;

  const intent = await stripe.paymentIntents.create(
    {
      amount: tx.amountCents,
      currency: env.STRIPE_CURRENCY.toLowerCase(),
      metadata: {
        sessionId: tx.sessionId,
        retryOfTransactionId: tx.id,
        plateNumber: tx.session?.plateNumber ?? "",
        zoneCode: tx.session?.zone?.code ?? "",
      },
      automatic_payment_methods: { enabled: true },
    },
    idempotencyKey ? { idempotencyKey } : undefined
  );

  const retried = await prisma.transaction.update({
    where: { id: tx.id },
    data: {
      status: "PENDING",
      gatewayRef: intent.id,
    },
  });
  const admin = (req as any).user;
  auditLog({
    action: "payment.retry",
    entityType: "transaction",
    entityId: retried.id,
    userId: admin?.id,
    details: JSON.stringify({ oldGatewayRef: tx.gatewayRef, newGatewayRef: intent.id }),
    ip: getClientIp(req),
  });

  res.json({
    transactionId: retried.id,
    paymentIntentId: intent.id,
    clientSecret: intent.client_secret,
    status: retried.status,
  });
});

paymentsRouter.post("/webhook", async (req, res) => {
  const stripe = getStripeClient();
  if (!stripe || !env.STRIPE_WEBHOOK_SECRET) {
    res.status(501).json({ error: "Stripe webhook is not configured" });
    return;
  }

  const signature = req.headers["stripe-signature"];
  if (!signature || typeof signature !== "string") {
    res.status(400).json({ error: "Missing Stripe signature" });
    return;
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(
      req.body as Buffer,
      signature,
      env.STRIPE_WEBHOOK_SECRET
    );
  } catch (err) {
    await prisma.webhookLog.create({
      data: {
        source: "stripe",
        event: "signature_verification_failed",
        payload: null,
        status: "FAILED",
        response: err instanceof Error ? err.message : "Signature verification failed",
      },
    }).catch(() => {});
    res.status(400).json({ error: "Invalid webhook signature" });
    return;
  }

  const replayKey = `event:${event.id}`;
  const alreadyProcessed = await prisma.webhookLog.findFirst({
    where: {
      source: "stripe",
      response: replayKey,
    },
    select: { id: true },
  });
  if (alreadyProcessed) {
    res.json({ received: true, replay: true });
    return;
  }

  const obj = event.data.object as Stripe.PaymentIntent;
  const paymentIntentId = obj.id;
  let txStatus: "SUCCESS" | "FAILED" | "PENDING" | null = null;

  if (event.type === "payment_intent.succeeded") txStatus = "SUCCESS";
  else if (event.type === "payment_intent.payment_failed") txStatus = "FAILED";
  else if (event.type === "payment_intent.processing") txStatus = "PENDING";

  if (txStatus) {
    const paymentKind = obj.metadata?.paymentKind ?? "";
    if (txStatus === "SUCCESS" && paymentKind === "WALLET_TOPUP") {
      const userId = obj.metadata?.userId;
      if (userId) {
        const creditedAmount = obj.amount_received || obj.amount;
        await prisma.$transaction(async (tx) => {
          const updated = await tx.user.update({
            where: { id: userId },
            data: { walletBalanceCents: { increment: creditedAmount } },
            select: { walletBalanceCents: true },
          });
          await tx.walletLedger.create({
            data: {
              userId,
              type: "CREDIT",
              amountCents: creditedAmount,
              balanceAfterCents: updated.walletBalanceCents,
              source: "STRIPE_TOPUP",
              reference: paymentIntentId,
              metadata: JSON.stringify({
                provider: "stripe",
                paymentIntentId,
              }),
            },
          });
        }).catch(() => {});
      }
    }
    const tx = await prisma.transaction.findFirst({
      where: { gatewayRef: paymentIntentId },
      include: { session: true },
    });
    if (tx) {
      const metadataPaidMinutes = Number(obj.metadata?.paidMinutes ?? "0");
      const purchasedMinutes =
        Number.isFinite(metadataPaidMinutes) && metadataPaidMinutes > 0
          ? normalizeDurationMinutes(metadataPaidMinutes)
          : 0;
      await prisma.transaction.update({
        where: { id: tx.id },
        data: {
          status: txStatus,
          amountCents: obj.amount_received || obj.amount,
        },
      });
      if (txStatus === "SUCCESS") {
        const nextPaidMinutes = purchasedMinutes > 0 ? tx.session.paidMinutes + purchasedMinutes : tx.session.paidMinutes;
        const isActivationFromSessionStart = (obj.metadata?.paymentKind ?? "") === "SESSION_START";
        const isEndedSession = !!tx.session.endedAt || tx.session.status === "ENDED";
        if (isActivationFromSessionStart && tx.session.userId) {
          const otherActive = await prisma.parkingSession.findFirst({
            where: {
              userId: tx.session.userId,
              id: { not: tx.session.id },
              status: { in: [...ACTIVE_STATUSES] },
            },
            select: { id: true },
          });
          if (otherActive) {
            await prisma.auditLog.create({
              data: {
                action: "session.activation_conflict",
                entityType: "session",
                entityId: tx.session.id,
                userId: tx.session.userId,
                details: JSON.stringify({
                  reason: "motorist_already_has_active_session",
                  activeSessionId: otherActive.id,
                  paymentIntentId,
                }),
                ip: null,
              },
            }).catch(() => {});
            return;
          }
        }
        await prisma.parkingSession.update({
          where: { id: tx.sessionId },
          data: {
            status: isActivationFromSessionStart ? "PAID" : isEndedSession ? "ENDED" : "PAID",
            startedAt: isActivationFromSessionStart ? new Date() : tx.session.startedAt,
            endedAt: isActivationFromSessionStart ? null : isEndedSession ? tx.session.endedAt : null,
            paidMinutes: nextPaidMinutes,
            amountPaidCents: (tx.session.amountPaidCents ?? 0) + (obj.amount_received || obj.amount),
          },
        });
      }
    }
  }

  await prisma.webhookLog.create({
    data: {
      source: "stripe",
      event: event.type,
      payload: JSON.stringify(event),
      status: txStatus ?? "IGNORED",
      response: replayKey,
    },
  }).catch(() => {});

  res.json({ received: true });
});
