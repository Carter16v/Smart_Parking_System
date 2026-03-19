import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { auditLog, getClientIp } from "../lib/audit.js";
import { normalizePlate, isValidPlate } from "../lib/plate.js";
import { env } from "../env.js";
import { sendPushToUser } from "../lib/push.js";

export const sessionsRouter = Router();
const adminOrMarshal = requireAuth(["ADMIN", "MARSHAL"]);
const adminMarshalMotorist = requireAuth(["ADMIN", "MARSHAL", "MOTORIST"]);
const motoristOnly = requireAuth(["MOTORIST"]);
const ACTIVE_STATUSES = ["ACTIVE", "PAID", "OVERDUE"] as const;
const BILLING_UNIT_MINUTES = 30;
const BILLING_RATE_CENTS_PER_HOUR = 100;
const PREBOOK_SOURCE = "prebook";
const PREBOOK_EVENT = "reservation";
const ECOCASH_PENDING_EVENT = "pending_payment";

type PrebookStatus = "PREBOOKED" | "CHECKED_IN" | "EXPIRED" | "CANCELLED";
type PrebookPayload = {
  kind: "PREBOOK";
  status: PrebookStatus;
  userId: string;
  sessionId: string;
  zoneId: string;
  plateNumber: string;
  durationMinutes: number;
  prebookedAt: string;
  expiresAt: string;
  paymentRef?: string;
};

function withTiming<T extends { startedAt: Date; endedAt?: Date | null; paidMinutes: number; status: string; zone?: { ratePerMin?: unknown } | null }>(session: T) {
  const now = Date.now();
  const isTimedPaidState = session.status === "PAID" || session.status === "OVERDUE";
  const referenceTimeMs =
    ACTIVE_STATUSES.includes(session.status as (typeof ACTIVE_STATUSES)[number]) || !session.endedAt
      ? now
      : new Date(session.endedAt).getTime();
  const startedAtMs = new Date(session.startedAt).getTime();
  const elapsedMinutes = Math.max(0, Math.floor((referenceTimeMs - startedAtMs) / 60000));
  const remainingPaidMinutes = session.paidMinutes - elapsedMinutes;
  const isActiveState = ACTIVE_STATUSES.includes(session.status as (typeof ACTIVE_STATUSES)[number]);
  const overstayMinutes = Math.max(0, -remainingPaidMinutes);
  const rawRate = session.zone?.ratePerMin;
  const ratePerMin =
    typeof rawRate === "number" ? rawRate : Number(typeof rawRate === "string" ? rawRate : 0);
  const owedCents = Math.max(0, Math.round(overstayMinutes * Math.max(0, ratePerMin) * 100));
  let effectiveStatus = session.status;
  if (isTimedPaidState && remainingPaidMinutes <= 0) {
    effectiveStatus = "OVERDUE";
  } else if (session.status === "OVERDUE" && remainingPaidMinutes > 0) {
    effectiveStatus = "PAID";
  }
  return {
    ...session,
    status: effectiveStatus,
    elapsedMinutes,
    remainingPaidMinutes,
    overstayMinutes,
    owedCents,
    isExpiredByTime: isTimedPaidState && remainingPaidMinutes <= 0,
    topUpRecommended: isTimedPaidState && remainingPaidMinutes <= 15,
  };
}

function calcDueForEnd(session: { startedAt: Date; endedAt?: Date | null; paidMinutes: number }) {
  const endAt = session.endedAt ? new Date(session.endedAt) : new Date();
  const elapsed = Math.max(0, Math.floor((endAt.getTime() - new Date(session.startedAt).getTime()) / 60000));
  const overstayMinutes = Math.max(0, elapsed - (session.paidMinutes ?? 0));
  if (overstayMinutes <= 0) {
    return { overstayMinutes: 0, dueMinutes: 0, dueCents: 0 };
  }
  const dueMinutes = Math.ceil(overstayMinutes / BILLING_UNIT_MINUTES) * BILLING_UNIT_MINUTES;
  const dueCents = Math.round((dueMinutes / 60) * BILLING_RATE_CENTS_PER_HOUR);
  return { overstayMinutes, dueMinutes, dueCents };
}

function amountFromMinutes(durationMinutes: number) {
  return Math.round((durationMinutes / 60) * BILLING_RATE_CENTS_PER_HOUR);
}

function normalizeDurationMinutes(raw: number) {
  return Math.round(raw / BILLING_UNIT_MINUTES) * BILLING_UNIT_MINUTES;
}

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function parsePrebookPayload(raw: string | null | undefined): PrebookPayload | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    if (parsed.kind !== "PREBOOK") return null;
    return parsed as PrebookPayload;
  } catch {
    return null;
  }
}

async function getLatestActivePrebook(userId: string) {
  const logs = await prisma.webhookLog.findMany({
    where: {
      source: PREBOOK_SOURCE,
      event: PREBOOK_EVENT,
      status: "PREBOOKED",
    },
    orderBy: { createdAt: "desc" },
    take: 30,
  });
  for (const log of logs) {
    const payload = parsePrebookPayload(log.payload);
    if (!payload) continue;
    if (payload.userId !== userId) continue;
    if (payload.status !== "PREBOOKED") continue;
    return { log, payload };
  }
  return null;
}

async function markPrebookStatus(
  logId: string,
  payload: PrebookPayload,
  status: PrebookStatus
) {
  const nextPayload: PrebookPayload = { ...payload, status };
  await prisma.webhookLog.update({
    where: { id: logId },
    data: {
      status,
      payload: JSON.stringify(nextPayload),
      response: `prebook:${payload.sessionId}:${status.toLowerCase()}`,
    },
  });
  return nextPayload;
}

async function expirePrebook(
  logId: string,
  payload: PrebookPayload,
  reason = "Prebook hold expired before check-in."
) {
  const updatedPayload = await markPrebookStatus(logId, payload, "EXPIRED");
  await prisma.marshalAlert.create({
    data: {
      type: "PREBOOK_EXPIRED",
      userId: payload.userId,
      zoneId: payload.zoneId,
      entityType: "session",
      entityId: payload.sessionId,
      title: "Prebook expired",
      details: `${reason} Your reserved space has been released. Please prebook again.`,
    },
  }).catch(() => {});
  await prisma.webhookLog.create({
    data: {
      source: "push",
      event: "prebook_expired",
      payload: JSON.stringify({
        userId: payload.userId,
        sessionId: payload.sessionId,
        zoneId: payload.zoneId,
      }),
      status: "QUEUED",
      response: "push_placeholder",
    },
  }).catch(() => {});
  await sendPushToUser({
    userId: payload.userId,
    title: "Prebook expired",
    body: "Your reserved parking space was released. Please prebook again.",
    data: {
      type: "PREBOOK_EXPIRED",
      sessionId: payload.sessionId,
      zoneId: payload.zoneId,
    },
  }).catch(() => {});
  return updatedPayload;
}

async function hasOutstandingEndedSessions(userId: string) {
  const ended = await prisma.parkingSession.findMany({
    where: { userId, status: "ENDED" },
    select: { id: true, startedAt: true, endedAt: true, paidMinutes: true },
    orderBy: { endedAt: "desc" },
    take: 200,
  });
  for (const s of ended) {
    const due = calcDueForEnd(s);
    if (due.dueCents > 0) {
      return { hasOutstanding: true as const, sessionId: s.id, ...due };
    }
  }
  return { hasOutstanding: false as const };
}

const createSessionBody = z.object({
  zoneId: z.string().min(1),
  plateNumber: z.string().min(3).max(20),
  startedAt: z.string().optional(),
});

sessionsRouter.post("/", adminMarshalMotorist, async (req, res) => {
  const parsed = createSessionBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid body", details: parsed.error.flatten() });
    return;
  }
  const { zoneId, plateNumber, startedAt } = parsed.data;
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
  const start = startedAt ? new Date(startedAt) : new Date();
  if (isNaN(start.getTime())) {
    res.status(400).json({ error: "Invalid startedAt date" });
    return;
  }
  const user = (req as any).user;
  let sessionUserId: string | null = null;
  if (user?.role?.code === "MOTORIST") {
    sessionUserId = user.id;
  } else {
    const vehicle = await prisma.vehicle.findUnique({
      where: { plateNumber: normalizedPlate },
      select: { userId: true },
    });
    if (!vehicle?.userId) {
      res.status(404).json({ error: "No motorist account found for this plate number" });
      return;
    }
    sessionUserId = vehicle.userId;
  }

  if (sessionUserId) {
    const outstanding = await hasOutstandingEndedSessions(sessionUserId);
    if (outstanding.hasOutstanding) {
      res.status(409).json({
        error: "Motorist has an unpaid ended session. Clear outstanding balance before starting a new session.",
        outstanding,
      });
      return;
    }
    const existingActive = await prisma.parkingSession.findFirst({
      where: {
        userId: sessionUserId,
        status: { in: [...ACTIVE_STATUSES] },
      },
      select: { id: true },
    });
    if (existingActive) {
      res.status(409).json({ error: "Motorist already has an active session" });
      return;
    }
  }
  const session = await prisma.parkingSession.create({
    data: {
      zoneId,
      plateNumber: normalizedPlate,
      userId: sessionUserId,
      startedAt: start,
      endedAt: null,
      paidMinutes: 0,
      status: "ACTIVE",
    },
    include: { zone: true },
  });
  auditLog({
    action: "session.create",
    entityType: "session",
    entityId: session.id,
    userId: user?.id,
    details: `${normalizedPlate} in ${zone.code}`,
    ip: getClientIp(req),
  });
  res.status(201).json(session);
});

const prebookBody = z.object({
  zoneId: z.string().min(1),
  plateNumber: z.string().min(3).max(20),
  durationMinutes: z.number().int().min(BILLING_UNIT_MINUTES).max(24 * 60),
});

const prebookCheckinBody = z.object({
  paymentMethod: z.enum(["ecocash", "wallet"]),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
});

sessionsRouter.post("/prebook", motoristOnly, async (req, res) => {
  const parsed = prebookBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid body", details: parsed.error.flatten() });
    return;
  }
  const user = (req as any).user;
  if (!user?.id) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const existingActive = await prisma.parkingSession.findFirst({
    where: { userId: user.id, status: { in: [...ACTIVE_STATUSES] } },
    select: { id: true },
  });
  if (existingActive) {
    res.status(409).json({ error: "You already have an active session." });
    return;
  }

  const activePrebook = await getLatestActivePrebook(user.id);
  if (activePrebook) {
    const expiry = new Date(activePrebook.payload.expiresAt);
    if (expiry.getTime() <= Date.now()) {
      await expirePrebook(activePrebook.log.id, activePrebook.payload);
    } else {
      res.status(409).json({ error: "You already have an active prebook reservation." });
      return;
    }
  }

  const zone = await prisma.zone.findFirst({
    where: { id: parsed.data.zoneId, enabled: true },
    select: { id: true, code: true, name: true },
  });
  if (!zone) {
    res.status(400).json({ error: "Zone not found or disabled." });
    return;
  }

  const normalizedPlate = normalizePlate(parsed.data.plateNumber);
  if (!isValidPlate(normalizedPlate)) {
    res.status(400).json({ error: "Invalid plate number format" });
    return;
  }

  const durationMinutes = normalizeDurationMinutes(parsed.data.durationMinutes);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + env.PREBOOK_HOLD_MINUTES * 60 * 1000);
  const session = await prisma.parkingSession.create({
    data: {
      zoneId: zone.id,
      plateNumber: normalizedPlate,
      userId: user.id,
      startedAt: now,
      endedAt: now,
      paidMinutes: 0,
      amountPaidCents: 0,
      status: "ENDED",
    },
    select: { id: true },
  });
  const payload: PrebookPayload = {
    kind: "PREBOOK",
    status: "PREBOOKED",
    userId: user.id,
    sessionId: session.id,
    zoneId: zone.id,
    plateNumber: normalizedPlate,
    durationMinutes,
    prebookedAt: now.toISOString(),
    expiresAt: expiresAt.toISOString(),
  };
  await prisma.webhookLog.create({
    data: {
      source: PREBOOK_SOURCE,
      event: PREBOOK_EVENT,
      payload: JSON.stringify(payload),
      status: "PREBOOKED",
      response: `prebook:${session.id}:prebooked`,
    },
  });

  res.status(201).json({
    prebook: {
      ...payload,
      zoneCode: zone.code,
      zoneName: zone.name,
      remainingSeconds: Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000)),
    },
  });
});

sessionsRouter.get("/prebook", motoristOnly, async (req, res) => {
  const user = (req as any).user;
  if (!user?.id) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const active = await getLatestActivePrebook(user.id);
  if (!active) {
    res.json({ prebook: null });
    return;
  }
  const expiresAt = new Date(active.payload.expiresAt);
  if (expiresAt.getTime() <= Date.now()) {
    await expirePrebook(active.log.id, active.payload);
    res.json({ prebook: null });
    return;
  }
  const zone = await prisma.zone.findUnique({
    where: { id: active.payload.zoneId },
    select: { code: true, name: true },
  });
  res.json({
    prebook: {
      ...active.payload,
      zoneCode: zone?.code ?? null,
      zoneName: zone?.name ?? null,
      remainingSeconds: Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000)),
    },
  });
});

sessionsRouter.get("/prebook/all", adminOrMarshal, async (_req, res) => {
  const logs = await prisma.webhookLog.findMany({
    where: {
      source: PREBOOK_SOURCE,
      event: PREBOOK_EVENT,
      status: "PREBOOKED",
    },
    orderBy: { createdAt: "desc" },
    take: 500,
  });

  const activeItems: Array<{
    kind: "PREBOOK";
    status: "PREBOOKED";
    userId: string;
    sessionId: string;
    zoneId: string;
    plateNumber: string;
    durationMinutes: number;
    prebookedAt: string;
    expiresAt: string;
    remainingSeconds: number;
  }> = [];

  for (const log of logs) {
    const payload = parsePrebookPayload(log.payload);
    if (!payload || payload.status !== "PREBOOKED") continue;
    const expiresAt = new Date(payload.expiresAt);
    if (expiresAt.getTime() <= Date.now()) {
      await expirePrebook(log.id, payload).catch(() => {});
      continue;
    }
    activeItems.push({
      ...payload,
      status: "PREBOOKED",
      remainingSeconds: Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000)),
    });
  }

  const zoneIds = [...new Set(activeItems.map((p) => p.zoneId))];
  const userIds = [...new Set(activeItems.map((p) => p.userId))];
  const [zones, users] = await Promise.all([
    zoneIds.length
      ? prisma.zone.findMany({
          where: { id: { in: zoneIds } },
          select: { id: true, code: true, name: true },
        })
      : Promise.resolve([]),
    userIds.length
      ? prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, email: true, name: true },
        })
      : Promise.resolve([]),
  ]);
  const zoneById = new Map(zones.map((z) => [z.id, z]));
  const userById = new Map(users.map((u) => [u.id, u]));

  activeItems.sort((a, b) => {
    const aExp = new Date(a.expiresAt).getTime();
    const bExp = new Date(b.expiresAt).getTime();
    return aExp - bExp;
  });

  res.json(
    activeItems.map((p) => ({
      ...p,
      zoneCode: zoneById.get(p.zoneId)?.code ?? null,
      zoneName: zoneById.get(p.zoneId)?.name ?? null,
      user: userById.get(p.userId)
        ? {
            id: userById.get(p.userId)!.id,
            email: userById.get(p.userId)!.email,
            name: userById.get(p.userId)!.name,
          }
        : null,
    }))
  );
});

sessionsRouter.post("/prebook/cancel", motoristOnly, async (req, res) => {
  const user = (req as any).user;
  if (!user?.id) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const active = await getLatestActivePrebook(user.id);
  if (!active) {
    res.status(404).json({ error: "No active prebook found." });
    return;
  }
  await markPrebookStatus(active.log.id, active.payload, "CANCELLED");
  res.json({ ok: true });
});

sessionsRouter.post("/prebook/checkin", motoristOnly, async (req, res) => {
  const user = (req as any).user;
  if (!user?.id) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = prebookCheckinBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid body", details: parsed.error.flatten() });
    return;
  }
  const active = await getLatestActivePrebook(user.id);
  if (!active) {
    res.status(404).json({ error: "No active prebook found." });
    return;
  }
  const expiresAt = new Date(active.payload.expiresAt);
  if (expiresAt.getTime() <= Date.now()) {
    await expirePrebook(active.log.id, active.payload);
    res.status(409).json({ error: "Prebook expired. Please prebook a different parking." });
    return;
  }

  const zone = await prisma.zone.findUnique({
    where: { id: active.payload.zoneId },
    select: { id: true, code: true, name: true, enabled: true, latitude: true, longitude: true, radiusMeters: true },
  });
  if (!zone?.enabled) {
    res.status(400).json({ error: "Prebooked zone is no longer available." });
    return;
  }

  if (zone.latitude != null && zone.longitude != null) {
    const lat = parsed.data.latitude;
    const lng = parsed.data.longitude;
    if (typeof lat !== "number" || typeof lng !== "number") {
      res.status(400).json({ error: "Current location is required to check in." });
      return;
    }
    const distance = haversineMeters(
      lat,
      lng,
      Number(zone.latitude),
      Number(zone.longitude)
    );
    const radius = zone.radiusMeters ?? 500;
    if (distance > radius) {
      res.status(403).json({
        error: "You are not within the prebooked parking zone.",
        distanceMeters: Math.round(distance),
        radiusMeters: radius,
      });
      return;
    }
  }

  const durationMinutes = normalizeDurationMinutes(active.payload.durationMinutes);
  const amountCents = amountFromMinutes(durationMinutes);
  const paymentMethod = parsed.data.paymentMethod;

  if (paymentMethod == "wallet") {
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
          sessionId: active.payload.sessionId,
          amountCents,
          status: "SUCCESS",
          gatewayRef: `wallet:prebook-checkin:${Date.now()}`,
        },
        select: { id: true, status: true },
      });

      const session = await tx.parkingSession.update({
        where: { id: active.payload.sessionId },
        data: {
          startedAt: new Date(),
          endedAt: null,
          paidMinutes: durationMinutes,
          amountPaidCents: amountCents,
          status: "PAID",
        },
        select: { id: true, status: true, paidMinutes: true, amountPaidCents: true },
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
          source: "SESSION_PREBOOK_CHECKIN",
          reference: transaction.id,
          metadata: JSON.stringify({
            sessionId: active.payload.sessionId,
            zoneId: active.payload.zoneId,
            plateNumber: active.payload.plateNumber,
            paidMinutes: durationMinutes,
          }),
        },
      });

      return {
        ok: true as const,
        transaction,
        session,
        walletBalanceCents: freshUser?.walletBalanceCents ?? 0,
      };
    });

    if (!result.ok) {
      res.status(400).json({ error: "Insufficient wallet balance" });
      return;
    }

    await markPrebookStatus(active.log.id, active.payload, "CHECKED_IN");
    res.status(201).json({
      status: "SUCCESS",
      transactionId: result.transaction.id,
      session: result.session,
      walletBalanceCents: result.walletBalanceCents,
    });
    return;
  }

  const paymentRef = `ecocash:prebook-checkin:${Date.now()}`;
  const tx = await prisma.transaction.create({
    data: {
      sessionId: active.payload.sessionId,
      amountCents,
      status: "PENDING",
      gatewayRef: paymentRef,
    },
    select: { id: true, status: true },
  });
  await prisma.webhookLog.create({
    data: {
      source: "ecocash",
      event: ECOCASH_PENDING_EVENT,
      payload: JSON.stringify({
        kind: "SESSION_PREBOOK_CHECKIN",
        userId: user.id,
        sessionId: active.payload.sessionId,
        amountCents,
        durationMinutes,
        paymentRef,
      }),
      status: "PENDING",
      response: `pending:${paymentRef}`,
    },
  });

  const withPaymentRef = { ...active.payload, paymentRef };
  await prisma.webhookLog.update({
    where: { id: active.log.id },
    data: {
      payload: JSON.stringify(withPaymentRef),
      response: `prebook:${active.payload.sessionId}:prebooked`,
    },
  });

  res.status(201).json({
    status: "PENDING",
    provider: "ECOCASH",
    transactionId: tx.id,
    sessionId: active.payload.sessionId,
    paymentRef,
    amountCents,
    durationMinutes,
    expiresAt: active.payload.expiresAt,
  });
});

sessionsRouter.get("/", adminMarshalMotorist, async (req, res) => {
  const { zoneId, status, plate } = req.query;
  const user = (req as any).user;
  const isMotorist = user?.role?.code === "MOTORIST";
  const plateStrRaw = typeof plate === "string" ? plate.trim() : "";
  const plateStr = plateStrRaw ? normalizePlate(plateStrRaw) : "";
  const sessions = await prisma.parkingSession.findMany({
    where: {
      ...(isMotorist ? { userId: user?.id } : {}),
      ...(zoneId && typeof zoneId === "string" ? { zoneId } : {}),
      ...(status && typeof status === "string" ? { status: status as any } : {}),
      ...(plateStr ? { plateNumber: { contains: plateStr } } : {}),
    },
    include: { zone: true },
    orderBy: { startedAt: "desc" },
    take: 200,
  });
  res.json(sessions.map((s) => withTiming(s)));
});

sessionsRouter.patch("/:id", adminMarshalMotorist, async (req, res) => {
  const user = (req as any).user;
  const session = await prisma.parkingSession.findUnique({
    where: { id: req.params.id },
  });
  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }
  if (user?.role?.code === "MOTORIST" && session.userId !== user?.id) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  const { status, endedAt } = req.body;
  const updateData: any = {};

  if (status) {
    if (status === "ENDED") {
      const due = calcDueForEnd({
        startedAt: session.startedAt,
        endedAt: endedAt ? new Date(endedAt) : new Date(),
        paidMinutes: session.paidMinutes,
      });
      if (due.dueCents > 0) {
        res.status(409).json({
          error: "Outstanding payment required before ending this session",
          due,
        });
        return;
      }
    }
    updateData.status = status;
  }
  if (endedAt) {
    updateData.endedAt = new Date(endedAt);
  }

  const updatedSession = await prisma.parkingSession.update({
    where: { id: req.params.id },
    data: updateData,
    include: { zone: true },
  });

  auditLog({
    action: "session.update",
    entityType: "session",
    entityId: session.id,
    userId: user?.id,
    details: `Status changed to ${status || 'updated'}`,
    ip: getClientIp(req),
  });

  res.json(updatedSession);
});

sessionsRouter.get("/:id", adminMarshalMotorist, async (req, res) => {
  const user = (req as any).user;
  const session = await prisma.parkingSession.findUnique({
    where: { id: req.params.id },
    include: { zone: true, violations: true },
  });
  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }
  if (user?.role?.code === "MOTORIST" && session.userId !== user?.id) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  res.json(withTiming(session));
});

let prebookSweepStarted = false;
let prebookSweepTimer: NodeJS.Timeout | null = null;

async function sweepExpiredPrebooks() {
  const logs = await prisma.webhookLog.findMany({
    where: {
      source: PREBOOK_SOURCE,
      event: PREBOOK_EVENT,
      status: "PREBOOKED",
    },
    orderBy: { createdAt: "asc" },
    take: 200,
  });
  for (const log of logs) {
    const payload = parsePrebookPayload(log.payload);
    if (!payload || payload.status !== "PREBOOKED") continue;
    const expiresAt = new Date(payload.expiresAt);
    if (expiresAt.getTime() <= Date.now()) {
      await expirePrebook(log.id, payload).catch(() => {});
    }
  }
}

export function startPrebookExpiryScheduler() {
  if (prebookSweepStarted) return;
  prebookSweepStarted = true;
  const intervalMs = Math.max(10, env.PREBOOK_SWEEP_INTERVAL_SECONDS) * 1000;
  console.log(`[prebook] expiry scheduler enabled every ${Math.floor(intervalMs / 1000)}s`);
  prebookSweepTimer = setInterval(() => {
    sweepExpiredPrebooks().catch((error) => {
      console.error("[prebook] expiry sweep failed:", error);
    });
  }, intervalMs);
}

export function stopPrebookExpiryScheduler() {
  if (prebookSweepTimer) {
    clearInterval(prebookSweepTimer);
    prebookSweepTimer = null;
  }
  prebookSweepStarted = false;
}
