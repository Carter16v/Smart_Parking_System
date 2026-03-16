import { Router } from "express";
import { z } from "zod";
import multer from "multer";
import path from "node:path";
import fs from "node:fs";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { auditLog, getClientIp } from "../lib/audit.js";
import { isValidPlate, normalizePlate } from "../lib/plate.js";

export const violationsRouter = Router();
const adminOrMarshal = requireAuth(["ADMIN", "MARSHAL"]);
const marshalOnly = requireAuth(["ADMIN", "MARSHAL"]);
const adminOnly = requireAuth(["ADMIN"]);
const motoristOnly = requireAuth(["MOTORIST"]);
const uploadDir = path.resolve(process.cwd(), "uploads", "violations");
fs.mkdirSync(uploadDir, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || "").toLowerCase();
      const safeExt = ext && ext.length <= 8 ? ext : ".jpg";
      cb(null, `${Date.now()}-${Math.random().toString(36).slice(2, 10)}${safeExt}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!file.mimetype.startsWith("image/")) {
      cb(new Error("Only image uploads are allowed"));
      return;
    }
    cb(null, true);
  },
});

const VIOLATION_TYPES = ["No Payment", "Overstay", "Wrong Zone"] as const;
const VIOLATION_STATUSES = ["OPEN", "REVIEWED", "APPROVED", "PAID", "ESCALATED"] as const;

const createViolationBody = z.object({
  sessionId: z.string().min(1).optional(),
  zoneId: z.string().min(1).optional(),
  plateNumber: z.string().min(3).max(20).optional(),
  reason: z.string().min(1),
  violationType: z.enum(VIOLATION_TYPES).optional(),
  fineAmountCents: z.number().int().min(0).optional(),
  notes: z.string().optional(),
  photoUrl: z.string().url().optional().nullable(),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  deviceId: z.string().max(100).optional().nullable(),
});

const updateViolationBody = z.object({
  status: z.enum(VIOLATION_STATUSES),
  reviewNote: z.string().max(500).optional(),
});

const ADMIN_TRANSITIONS: Record<string, string[]> = {
  OPEN: ["REVIEWED", "ESCALATED"],
  REVIEWED: ["APPROVED", "ESCALATED"],
  APPROVED: ["PAID", "ESCALATED"],
  PAID: [],
  ESCALATED: [],
};

violationsRouter.get("/", adminOrMarshal, async (req, res) => {
  const status = typeof req.query.status === "string" ? req.query.status : undefined;
  const marshalOnlyQuery = req.query.marshalOnly === "true" || req.query.marshalOnly === "1";
  const notedBy = typeof req.query.notedBy === "string" ? req.query.notedBy : undefined;
  const zoneId = typeof req.query.zoneId === "string" ? req.query.zoneId : undefined;
  const from = typeof req.query.from === "string" ? req.query.from : undefined;
  const to = typeof req.query.to === "string" ? req.query.to : undefined;
  const where: {
    status?: string;
    notedBy?: string | { not: null };
    session?: { zoneId?: string; zone?: never };
    notedAt?: { gte?: Date; lte?: Date };
  } = {};
  if (status) where.status = status;
  if (notedBy) where.notedBy = notedBy;
  else if (marshalOnlyQuery) where.notedBy = { not: null };
  if (zoneId) where.session = { zoneId };
  if (from || to) {
    where.notedAt = {};
    if (from) where.notedAt.gte = new Date(from);
    if (to) {
      const toEnd = new Date(to);
      toEnd.setHours(23, 59, 59, 999);
      where.notedAt.lte = toEnd;
    }
  }
  const violations = await prisma.violation.findMany({
    where: Object.keys(where).length ? where : undefined,
    include: { session: { include: { zone: true } } },
    orderBy: { notedAt: "desc" },
    take: 200,
  });
  res.json(violations);
});

violationsRouter.patch("/:id", adminOrMarshal, async (req, res) => {
  const parsed = updateViolationBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid body", details: parsed.error.flatten() });
    return;
  }
  const currentUser = (req as any).user;
  const isMarshal = currentUser?.role?.code === "MARSHAL";
  const existing = await prisma.violation.findUnique({
    where: { id: req.params.id },
    select: { id: true, notedBy: true, status: true },
  });
  if (!existing) {
    res.status(404).json({ error: "Violation not found" });
    return;
  }
  if (isMarshal) {
    if (existing.notedBy !== currentUser.id) {
      res.status(403).json({ error: "You can only mark violations you issued as paid" });
      return;
    }
    if (parsed.data.status !== "PAID") {
      res.status(403).json({ error: "Marshal can only set status to PAID (mark resolved)" });
      return;
    }
    if (existing.status !== "APPROVED") {
      res.status(403).json({ error: "Violation must be admin-approved before marshal can mark as paid" });
      return;
    }
  } else {
    const allowed = ADMIN_TRANSITIONS[existing.status] ?? [];
    if (!allowed.includes(parsed.data.status)) {
      res.status(400).json({
        error: `Invalid status transition from ${existing.status} to ${parsed.data.status}`,
        allowed,
      });
      return;
    }
  }
  const violation = await prisma.violation.update({
    where: { id: req.params.id },
    data: { status: parsed.data.status },
    include: { session: { include: { zone: true } } },
  });
  auditLog({
    action: "violation.update_status",
    entityType: "violation",
    entityId: violation.id,
    userId: currentUser?.id,
    details: JSON.stringify({
      fromStatus: existing.status,
      toStatus: parsed.data.status,
      reviewNote: parsed.data.reviewNote ?? null,
    }),
    ip: getClientIp(req),
  });
  if (parsed.data.status === "PAID" && existing.notedBy) {
    await prisma.marshalAlert.create({
      data: {
        type: "VIOLATION_PAID",
        userId: existing.notedBy,
        entityType: "violation",
        entityId: violation.id,
        title: "Violation paid",
        details: `Violation ${violation.id} (${violation.session?.plateNumber ?? ""}) has been paid.`,
      },
    }).catch(() => {});
  }
  res.json(violation);
});

violationsRouter.get("/types", adminOrMarshal, (_req, res) => {
  res.json(VIOLATION_TYPES);
});

violationsRouter.post("/upload-photo", marshalOnly, upload.single("file"), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: "Missing file" });
    return;
  }
  const relativeUrl = `/uploads/violations/${req.file.filename}`;
  const absoluteUrl = `${req.protocol}://${req.get("host")}${relativeUrl}`;
  res.status(201).json({
    filename: req.file.filename,
    relativeUrl,
    photoUrl: absoluteUrl,
  });
});

violationsRouter.get("/me", motoristOnly, async (req, res) => {
  const user = (req as any).user;
  const status = typeof req.query.status === "string" ? req.query.status : undefined;
  const violations = await prisma.violation.findMany({
    where: {
      session: { userId: user.id },
      ...(status ? { status } : {}),
    },
    include: { session: { include: { zone: true } } },
    orderBy: { notedAt: "desc" },
    take: 100,
  });
  res.json(violations);
});

violationsRouter.get("/:id", adminOrMarshal, async (req, res) => {
  const violation = await prisma.violation.findUnique({
    where: { id: req.params.id },
    include: { session: { include: { zone: true } } },
  });
  if (!violation) {
    res.status(404).json({ error: "Violation not found" });
    return;
  }

  const transitionLogs = await prisma.auditLog.findMany({
    where: {
      action: "violation.update_status",
      entityType: "violation",
      entityId: violation.id,
    },
    orderBy: { createdAt: "asc" },
    select: { id: true, userId: true, details: true, createdAt: true },
  });

  const transitionHistory = transitionLogs.map((log) => {
    try {
      const parsed = log.details ? JSON.parse(log.details) : null;
      if (parsed && typeof parsed === "object") {
        return {
          id: log.id,
          userId: log.userId,
          fromStatus: (parsed as any).fromStatus ?? null,
          toStatus: (parsed as any).toStatus ?? null,
          reviewNote: (parsed as any).reviewNote ?? null,
          createdAt: log.createdAt,
        };
      }
    } catch {}

    return {
      id: log.id,
      userId: log.userId,
      fromStatus: null,
      toStatus: log.details ?? null,
      reviewNote: null,
      createdAt: log.createdAt,
    };
  });

  res.json({ ...violation, transitionHistory });
});

violationsRouter.post("/", marshalOnly, async (req, res) => {
  const parsed = createViolationBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid body", details: parsed.error.flatten() });
    return;
  }
  const user = (req as any).user;
  const d = parsed.data;
  let targetSessionId = d.sessionId;
  let targetSessionUserId: string | null = null;
  if (!targetSessionId) {
    if (!d.zoneId || !d.plateNumber) {
      res.status(400).json({ error: "Provide sessionId, or zoneId + plateNumber for no-session violation" });
      return;
    }
    const zone = await prisma.zone.findFirst({ where: { id: d.zoneId, enabled: true } });
    if (!zone) {
      res.status(400).json({ error: "Zone not found or disabled" });
      return;
    }
    const normalizedPlate = normalizePlate(d.plateNumber);
    if (!isValidPlate(normalizedPlate)) {
      res.status(400).json({ error: "Invalid plate number format" });
      return;
    }
    // Try to attach violation to a known motorist by plate.
    const vehicleOwner = await prisma.vehicle.findUnique({
      where: { plateNumber: normalizedPlate },
      select: { userId: true },
    });
    const latestSessionOwner = await prisma.parkingSession.findFirst({
      where: {
        plateNumber: normalizedPlate,
        userId: { not: null },
      },
      orderBy: { startedAt: "desc" },
      select: { userId: true },
    });
    targetSessionUserId = vehicleOwner?.userId ?? latestSessionOwner?.userId ?? null;
    const now = new Date();
    const synthetic = await prisma.parkingSession.create({
      data: {
        zoneId: d.zoneId,
        plateNumber: normalizedPlate,
        userId: targetSessionUserId,
        startedAt: now,
        endedAt: now,
        paidMinutes: 0,
        amountPaidCents: 0,
        status: "VIOLATION",
      },
      select: { id: true, userId: true },
    });
    targetSessionId = synthetic.id;
    targetSessionUserId = synthetic.userId;
  } else {
    const existing = await prisma.parkingSession.findUnique({
      where: { id: targetSessionId },
      select: { id: true, userId: true },
    });
    if (!existing) {
      res.status(404).json({ error: "Session not found" });
      return;
    }
    targetSessionUserId = existing.userId;
  }
  const violation = await prisma.violation.create({
    data: {
      sessionId: targetSessionId,
      reason: d.reason,
      violationType: d.violationType ?? null,
      fineAmountCents: d.fineAmountCents ?? null,
      notes: d.notes ?? null,
      photoUrl: d.photoUrl ?? null,
      latitude: d.latitude != null ? d.latitude : undefined,
      longitude: d.longitude != null ? d.longitude : undefined,
      deviceId: d.deviceId ?? null,
      notedBy: user.id,
    },
    include: { session: { include: { zone: true } } },
  });
  await prisma.parkingSession.update({
    where: { id: targetSessionId },
    data: { status: "VIOLATION" },
  });
  const auditDetails = [
    violation.session?.plateNumber ?? "",
    d.violationType ?? d.reason,
    d.deviceId ? `device:${d.deviceId}` : "",
    d.latitude != null && d.longitude != null ? `lat:${d.latitude},lng:${d.longitude}` : "",
  ].filter(Boolean).join(" ");
  auditLog({
    action: "violation.create",
    entityType: "violation",
    entityId: violation.id,
    userId: user?.id,
    details: auditDetails,
    ip: getClientIp(req),
  });
  await prisma.marshalAlert.create({
    data: {
      type: "OVERSTAY",
      userId: null,
      zoneId: violation.session?.zoneId ?? null,
      entityType: "session",
      entityId: violation.sessionId,
      title: "Vehicle overstay",
      details: `Plate ${violation.session?.plateNumber ?? ""} in zone ${violation.session?.zone?.code ?? ""} - violation issued.`,
    },
  }).catch(() => {});
  if (targetSessionUserId) {
    await prisma.marshalAlert.create({
      data: {
        type: "VIOLATION_CREATED",
        userId: targetSessionUserId,
        zoneId: violation.session?.zoneId ?? null,
        entityType: "violation",
        entityId: violation.id,
        title: "Parking violation recorded",
        details: `A marshal recorded ${violation.violationType ?? "a violation"} for plate ${violation.session?.plateNumber ?? ""}.`,
      },
    }).catch(() => {});
  }
  res.status(201).json(violation);
});
