import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { auditLog, getClientIp } from "../lib/audit.js";
import { normalizePlate, isValidPlate } from "../lib/plate.js";

export const sessionsRouter = Router();
const adminOrMarshal = requireAuth(["ADMIN", "MARSHAL"]);
const adminMarshalMotorist = requireAuth(["ADMIN", "MARSHAL", "MOTORIST"]);
const ACTIVE_STATUSES = ["ACTIVE", "PAID", "OVERDUE"] as const;
const BILLING_UNIT_MINUTES = 30;
const BILLING_RATE_CENTS_PER_HOUR = 100;

function withTiming<T extends { startedAt: Date; endedAt?: Date | null; paidMinutes: number; status: string; zone?: { ratePerMin?: unknown } | null }>(session: T) {
  const now = Date.now();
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
  if (isActiveState && remainingPaidMinutes <= 0) {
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
    isExpiredByTime: isActiveState && remainingPaidMinutes <= 0,
    topUpRecommended: isActiveState && remainingPaidMinutes <= 15,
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
  if (user?.role?.code === "MOTORIST") {
    const outstanding = await hasOutstandingEndedSessions(user.id);
    if (outstanding.hasOutstanding) {
      res.status(409).json({
        error: "You have an unpaid ended session. Clear outstanding balance before starting a new session.",
        outstanding,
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
  const session = await prisma.parkingSession.create({
    data: {
      zoneId,
      plateNumber: normalizedPlate,
      userId: user?.id ?? null,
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
