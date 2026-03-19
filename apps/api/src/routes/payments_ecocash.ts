import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { auditLog, getClientIp } from "../lib/audit.js";
import { isValidPlate, normalizePlate } from "../lib/plate.js";
import { env } from "../env.js";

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

type EcoCashIntentKind = "SESSION_TOPUP" | "SESSION_START" | "WALLET_TOPUP" | "SESSION_PREBOOK_CHECKIN";
type EcoCashIntentPayload = {
  kind: EcoCashIntentKind;
  userId: string;
  amountCents: number;
  paymentRef: string;
  sessionId?: string;
  paidMinutes?: number;
  durationMinutes?: number;
};

const CALLBACK_SUCCESS_VALUES = new Set([
  "SUCCESS",
  "SUCCEEDED",
  "PAID",
  "COMPLETED",
  "OK",
  "00",
]);
const CALLBACK_FAILED_VALUES = new Set([
  "FAILED",
  "FAIL",
  "ERROR",
  "DECLINED",
  "CANCELLED",
  "CANCELED",
]);

function parseAmountToCents(raw: unknown) {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return raw > 1000 ? Math.round(raw) : Math.round(raw * 100);
  }
  if (typeof raw === "string") {
    const n = Number(raw.trim());
    if (!Number.isFinite(n)) return null;
    return n > 1000 ? Math.round(n) : Math.round(n * 100);
  }
  return null;
}

function parseEcoCashCallback(body: any) {
  const paymentRef =
    body?.paymentRef ??
    body?.merchantReference ??
    body?.reference ??
    body?.transactionReference ??
    body?.txnRef ??
    body?.externalReference ??
    body?.gatewayRef ??
    null;
  const statusRaw =
    body?.status ??
    body?.paymentStatus ??
    body?.result ??
    body?.resultCode ??
    body?.responseCode ??
    "";
  const statusValue = String(statusRaw ?? "").trim().toUpperCase();
  const status: "SUCCESS" | "FAILED" | "PENDING" =
    CALLBACK_SUCCESS_VALUES.has(statusValue)
      ? "SUCCESS"
      : CALLBACK_FAILED_VALUES.has(statusValue)
        ? "FAILED"
        : "PENDING";
  const amountCents =
    parseAmountToCents(body?.amountCents) ??
    parseAmountToCents(body?.amount) ??
    parseAmountToCents(body?.paidAmount) ??
    null;
  return {
    paymentRef: paymentRef ? String(paymentRef) : null,
    status,
    amountCents,
  };
}

async function savePendingIntent(payload: EcoCashIntentPayload) {
  await prisma.webhookLog.create({
    data: {
      source: "ecocash",
      event: "pending_payment",
      payload: JSON.stringify(payload),
      status: "PENDING",
      response: `pending:${payload.paymentRef}`,
    },
  });
}

async function findPendingIntent(paymentRef: string) {
  const record = await prisma.webhookLog.findFirst({
    where: {
      source: "ecocash",
      event: "pending_payment",
      response: `pending:${paymentRef}`,
    },
    orderBy: { createdAt: "desc" },
  });
  if (!record?.payload) return null;
  try {
    const parsed = JSON.parse(record.payload);
    if (parsed && typeof parsed === "object") {
      return parsed as EcoCashIntentPayload;
    }
  } catch {}
  return null;
}

async function applySessionPayment(params: {
  sessionId: string;
  amountCents: number;
  paidMinutes: number;
  gatewayRef: string;
  userId?: string;
}) {
  const session = await prisma.parkingSession.findUnique({
    where: { id: params.sessionId },
    include: { zone: true },
  });
  if (!session) return { ok: false as const, code: 404 as const, error: "Session not found" };
  if (params.userId && session.userId !== params.userId) {
    return { ok: false as const, code: 403 as const, error: "Forbidden" };
  }

  const normalized = normalizeDurationMinutes(params.paidMinutes);
  if (normalized !== params.paidMinutes) {
    return { ok: false as const, code: 400 as const, error: `paidMinutes must be in ${BILLING_UNIT_MINUTES}-minute steps` };
  }
  const expectedAmount = amountFromMinutes(params.paidMinutes);
  if (expectedAmount !== params.amountCents) {
    return { ok: false as const, code: 400 as const, error: "amountCents does not match selected paidMinutes" };
  }

  const tx = await prisma.transaction.create({
    data: {
      sessionId: session.id,
      amountCents: params.amountCents,
      status: "SUCCESS",
      gatewayRef: params.gatewayRef,
    },
  });

  const nextPaidMinutes = (session.paidMinutes ?? 0) + params.paidMinutes;
  const isEndedSession = !!session.endedAt || session.status === "ENDED";
  const updatedSession = await prisma.parkingSession.update({
    where: { id: session.id },
    data: {
      status: isEndedSession ? "ENDED" : "PAID",
      endedAt: isEndedSession ? session.endedAt : null,
      paidMinutes: nextPaidMinutes,
      amountPaidCents: (session.amountPaidCents ?? 0) + params.amountCents,
    },
    select: { id: true, paidMinutes: true, amountPaidCents: true, status: true },
  });

  return { ok: true as const, tx, updatedSession };
}

paymentsRouter.post("/initiate", authAny, async (req, res) => {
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

  const resolvedPaidMinutes =
    paidMinutes ??
    normalizeDurationMinutes(Math.max(BILLING_UNIT_MINUTES, Math.ceil((amountCents * 60) / BILLING_RATE_CENTS_PER_HOUR)));
  const paymentRef = `ecocash:session-topup:${Date.now()}`;
  const tx = await prisma.transaction.create({
    data: {
      sessionId: session.id,
      amountCents,
      status: "PENDING",
      gatewayRef: paymentRef,
    },
  });
  await savePendingIntent({
    kind: "SESSION_TOPUP",
    userId: user?.id ?? "",
    sessionId: session.id,
    amountCents,
    paidMinutes: resolvedPaidMinutes,
    paymentRef,
  });

  auditLog({
    action: "payment.ecocash_initiate",
    entityType: "transaction",
    entityId: tx.id,
    userId: user?.id,
    details: JSON.stringify({
      provider: "ECOCASH",
      environment: env.ECOCASH_ENVIRONMENT,
      sessionId: session.id,
      amountCents,
      paidMinutes: resolvedPaidMinutes,
      paymentRef,
      callbackUrl: env.ECOCASH_CALLBACK_URL ?? "/api/ecocash/webhook",
    }),
    ip: getClientIp(req),
  });

  res.status(201).json({
    provider: "ECOCASH",
    environment: env.ECOCASH_ENVIRONMENT,
    transactionId: tx.id,
    paymentRef,
    status: "PENDING",
    callbackUrl: env.ECOCASH_CALLBACK_URL ?? "/api/ecocash/webhook",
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

  const paymentRef = `ecocash:topup:${Date.now()}`;
  await savePendingIntent({
    kind: "WALLET_TOPUP",
    userId: user.id,
    amountCents: parsed.data.amountCents,
    paymentRef,
  });

  auditLog({
    action: "payment.wallet_topup_ecocash",
    entityType: "payment",
    entityId: paymentRef,
    userId: user.id,
    details: JSON.stringify({
      amountCents: parsed.data.amountCents,
      paymentRef,
      provider: "ECOCASH",
      environment: env.ECOCASH_ENVIRONMENT,
      status: "PENDING",
    }),
    ip: getClientIp(req),
  });

  res.status(201).json({
    provider: "ECOCASH",
    environment: env.ECOCASH_ENVIRONMENT,
    paymentRef,
    status: "PENDING",
    callbackUrl: env.ECOCASH_CALLBACK_URL ?? "/api/ecocash/webhook",
  });
});

paymentsRouter.post("/initiate-session", authAny, async (req, res) => {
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
  const paymentRef = `ecocash:session-start:${Date.now()}`;
  const result = await prisma.$transaction(async (tx) => {
    const session = await tx.parkingSession.create({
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
      select: { id: true },
    });
    const transaction = await tx.transaction.create({
      data: {
        sessionId: session.id,
        amountCents,
        status: "PENDING",
        gatewayRef: paymentRef,
      },
      select: { id: true, status: true },
    });
    return { sessionId: session.id, transaction };
  });
  await savePendingIntent({
    kind: "SESSION_START",
    userId: user?.id ?? "",
    sessionId: result.sessionId,
    amountCents,
    durationMinutes,
    paymentRef,
  });

  auditLog({
    action: "payment.initiate_session_ecocash",
    entityType: "transaction",
    entityId: result.transaction.id,
    userId: user?.id,
    details: JSON.stringify({
      sessionId: result.sessionId,
      zoneId,
      plateNumber: normalizedPlate,
      durationMinutes,
      amountCents,
      paymentRef,
      provider: "ECOCASH",
      environment: env.ECOCASH_ENVIRONMENT,
      status: "PENDING",
    }),
    ip: getClientIp(req),
  });

  res.status(201).json({
    provider: "ECOCASH",
    environment: env.ECOCASH_ENVIRONMENT,
    transactionId: result.transaction.id,
    sessionId: result.sessionId,
    paymentRef,
    status: "PENDING",
    callbackUrl: env.ECOCASH_CALLBACK_URL ?? "/api/ecocash/webhook",
    amountCents,
    durationMinutes,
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

paymentsRouter.post("/retry/:id", adminOnly, async (_req, res) => {
  res.status(400).json({
    error: "Retry is not required for EcoCash sandbox because payments are completed immediately.",
  });
});

paymentsRouter.get("/status/:paymentRef", authAny, async (req, res) => {
  const paymentRef = req.params.paymentRef;
  const tx = await prisma.transaction.findFirst({
    where: { gatewayRef: paymentRef },
    select: { id: true, sessionId: true, status: true, amountCents: true, createdAt: true },
  });
  const lastCallback = await prisma.webhookLog.findFirst({
    where: { source: "ecocash", response: { startsWith: `event:${paymentRef}:` } },
    orderBy: { createdAt: "desc" },
  });
  const pending = await findPendingIntent(paymentRef);
  const callbackStatus = lastCallback?.response?.split(":").pop() ?? null;
  const status =
    tx?.status ??
    (callbackStatus === "SUCCESS" || callbackStatus === "FAILED" ? callbackStatus : "PENDING");

  res.json({
    paymentRef,
    status,
    transactionId: tx?.id ?? null,
    sessionId: tx?.sessionId ?? pending?.sessionId ?? null,
    kind: pending?.kind ?? null,
    amountCents: tx?.amountCents ?? pending?.amountCents ?? null,
    provider: "ECOCASH",
    environment: env.ECOCASH_ENVIRONMENT,
  });
});

paymentsRouter.post("/webhook", async (req, res) => {
  let payload: any = req.body ?? {};
  if (Buffer.isBuffer(payload)) {
    try {
      payload = JSON.parse(payload.toString("utf8"));
    } catch {
      payload = {};
    }
  }
  const parsed = parseEcoCashCallback(payload);
  if (!parsed.paymentRef) {
    await prisma.webhookLog.create({
      data: {
        source: "ecocash",
        event: "callback_invalid",
        payload: JSON.stringify(payload),
        status: "FAILED",
        response: "missing_payment_ref",
      },
    }).catch(() => {});
    res.status(400).json({ error: "Missing payment reference" });
    return;
  }

  const idempotencyRef = `event:${parsed.paymentRef}:${parsed.status}`;
  const alreadyProcessed = await prisma.webhookLog.findFirst({
    where: { source: "ecocash", response: idempotencyRef },
    select: { id: true },
  });
  if (alreadyProcessed) {
    res.json({ received: true, replay: true });
    return;
  }

  const pending = await findPendingIntent(parsed.paymentRef);
  if (!pending) {
    await prisma.webhookLog.create({
      data: {
        source: "ecocash",
        event: "callback_unmatched",
        payload: JSON.stringify(payload),
        status: "FAILED",
        response: idempotencyRef,
      },
    }).catch(() => {});
    res.status(404).json({ error: "Payment reference not found" });
    return;
  }

  if (parsed.status === "SUCCESS") {
    if (pending.kind === "SESSION_TOPUP") {
      const tx = await prisma.transaction.findFirst({
        where: { gatewayRef: parsed.paymentRef },
        include: { session: true },
      });
      if (tx && tx.status !== "SUCCESS" && pending.sessionId && pending.paidMinutes) {
        await prisma.$transaction(async (trx) => {
          await trx.transaction.update({
            where: { id: tx.id },
            data: { status: "SUCCESS" },
          });
          const nextPaidMinutes = (tx.session.paidMinutes ?? 0) + pending.paidMinutes!;
          const isEndedSession = !!tx.session.endedAt || tx.session.status === "ENDED";
          await trx.parkingSession.update({
            where: { id: tx.sessionId },
            data: {
              status: isEndedSession ? "ENDED" : "PAID",
              endedAt: isEndedSession ? tx.session.endedAt : null,
              paidMinutes: nextPaidMinutes,
              amountPaidCents: (tx.session.amountPaidCents ?? 0) + (parsed.amountCents ?? tx.amountCents),
            },
          });
        });
      }
    } else if (pending.kind === "SESSION_START") {
      const tx = await prisma.transaction.findFirst({
        where: { gatewayRef: parsed.paymentRef },
        include: { session: true },
      });
      if (tx && tx.status !== "SUCCESS" && pending.sessionId && pending.durationMinutes) {
        await prisma.$transaction(async (trx) => {
          await trx.transaction.update({
            where: { id: tx.id },
            data: { status: "SUCCESS" },
          });
          await trx.parkingSession.update({
            where: { id: pending.sessionId! },
            data: {
              status: "PAID",
              startedAt: new Date(),
              endedAt: null,
              paidMinutes: pending.durationMinutes!,
              amountPaidCents: parsed.amountCents ?? pending.amountCents,
            },
          });
        });
      }
    } else if (pending.kind === "SESSION_PREBOOK_CHECKIN") {
      const tx = await prisma.transaction.findFirst({
        where: { gatewayRef: parsed.paymentRef },
        include: { session: true },
      });
      if (tx && tx.status !== "SUCCESS" && pending.sessionId && pending.durationMinutes) {
        const reservation = await prisma.webhookLog.findFirst({
          where: {
            source: "prebook",
            event: "reservation",
            status: "PREBOOKED",
            payload: { contains: `"sessionId":"${pending.sessionId}"` },
          },
          orderBy: { createdAt: "desc" },
        });
        const reservationPayload = (() => {
          try {
            return reservation?.payload ? JSON.parse(reservation.payload) : null;
          } catch {
            return null;
          }
        })();
        const expiresAtRaw = reservationPayload?.expiresAt;
        const stillValid =
          typeof expiresAtRaw === "string" && new Date(expiresAtRaw).getTime() > Date.now();
        if (!reservation || !stillValid) {
          await prisma.transaction.update({
            where: { id: tx.id },
            data: { status: "FAILED" },
          });
          await prisma.webhookLog.create({
            data: {
              source: "ecocash",
              event: "callback_prebook_expired",
              payload: JSON.stringify(payload),
              status: "FAILED",
              response: `event:${parsed.paymentRef}:FAILED_EXPIRED_PREBOOK`,
            },
          }).catch(() => {});
          res.json({ received: true, prebookExpired: true });
          return;
        }
        await prisma.$transaction(async (trx) => {
          await trx.transaction.update({
            where: { id: tx.id },
            data: { status: "SUCCESS" },
          });
          await trx.parkingSession.update({
            where: { id: pending.sessionId! },
            data: {
              status: "PAID",
              startedAt: new Date(),
              endedAt: null,
              paidMinutes: pending.durationMinutes!,
              amountPaidCents: parsed.amountCents ?? pending.amountCents,
            },
          });
          await trx.webhookLog.updateMany({
            where: {
              source: "prebook",
              event: "reservation",
              status: "PREBOOKED",
              payload: { contains: `"sessionId":"${pending.sessionId}"` },
            },
            data: { status: "CHECKED_IN", response: `prebook:${pending.sessionId}:checked_in` },
          });
        });
      }
    } else if (pending.kind === "WALLET_TOPUP") {
      const amountCents = parsed.amountCents ?? pending.amountCents;
      await prisma.$transaction(async (trx) => {
        const updated = await trx.user.update({
          where: { id: pending.userId },
          data: { walletBalanceCents: { increment: amountCents } },
          select: { walletBalanceCents: true },
        });
        await trx.walletLedger.create({
          data: {
            userId: pending.userId,
            type: "CREDIT",
            amountCents,
            balanceAfterCents: updated.walletBalanceCents,
            source: "ECOCASH_TOPUP",
            reference: parsed.paymentRef,
            metadata: JSON.stringify({
              provider: "ecocash",
              environment: env.ECOCASH_ENVIRONMENT,
              merchantId: env.ECOCASH_MERCHANT_ID ?? null,
            }),
          },
        });
      });
    }
  } else if (parsed.status === "FAILED") {
    const tx = await prisma.transaction.findFirst({
      where: { gatewayRef: parsed.paymentRef },
      select: { id: true },
    });
    if (tx) {
      await prisma.transaction.update({
        where: { id: tx.id },
        data: { status: "FAILED" },
      });
    }
  }

  await prisma.webhookLog.create({
    data: {
      source: "ecocash",
      event: "callback",
      payload: JSON.stringify(payload),
      status: parsed.status,
      response: idempotencyRef,
    },
  }).catch(() => {});
  res.json({ received: true });
});
