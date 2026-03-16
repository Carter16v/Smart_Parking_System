import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { env } from "../env.js";
import { requireAuth } from "../middleware/auth.js";

export const occupancySnapshotsRouter = Router();
const adminOnly = requireAuth(["ADMIN"]);

const ACTIVE_SESSION_STATUSES = ["ACTIVE", "PAID", "OVERDUE"] as const;

async function computeOccupancyByZone() {
  const [zones, grouped] = await Promise.all([
    prisma.zone.findMany({
      select: { id: true, code: true, name: true },
      orderBy: { code: "asc" },
    }),
    prisma.parkingSession.groupBy({
      by: ["zoneId"],
      _count: { id: true },
      where: { status: { in: [...ACTIVE_SESSION_STATUSES] } },
    }),
  ]);
  const countMap = new Map(grouped.map((g) => [g.zoneId, g._count.id]));
  return zones.map((z) => ({
    zoneId: z.id,
    zoneCode: z.code,
    zoneName: z.name,
    occupied: countMap.get(z.id) ?? 0,
  }));
}

async function captureOccupancySnapshotsNow() {
  const now = new Date();
  const occupancy = await computeOccupancyByZone();
  if (occupancy.length === 0) {
    return { capturedAt: now.toISOString(), count: 0 };
  }
  await prisma.occupancySnapshot.createMany({
    data: occupancy.map((o) => ({
      zoneId: o.zoneId,
      occupied: o.occupied,
      recordedAt: now,
    })),
  });
  return { capturedAt: now.toISOString(), count: occupancy.length };
}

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

  // Fallback for fresh environments with no persisted snapshots yet.
  // We only derive "live" snapshots when no date filtering is applied.
  if (total === 0 && offset === 0 && !from && !to) {
    const now = new Date();
    const derived = await computeOccupancyByZone();
    const filtered = zoneId ? derived.filter((d) => d.zoneId === zoneId) : derived;
    const virtualSnapshots = filtered.map((d) => ({
      id: `virtual-${d.zoneId}-${now.getTime()}`,
      zoneId: d.zoneId,
      occupied: d.occupied,
      recordedAt: now,
      isVirtual: true,
      zoneCode: d.zoneCode,
      zoneName: d.zoneName,
    }));
    res.json({
      snapshots: virtualSnapshots.slice(0, limit),
      total: virtualSnapshots.length,
      source: "derived-live",
      persisted: false,
    });
    return;
  }

  res.json({ snapshots, total, source: "persisted", persisted: true });
});

occupancySnapshotsRouter.post("/capture", adminOnly, async (_req, res) => {
  const result = await captureOccupancySnapshotsNow();
  if (result.count === 0) {
    res.status(400).json({ error: "No zones found to capture occupancy snapshots." });
    return;
  }
  res.status(201).json({
    ok: true,
    capturedAt: result.capturedAt,
    count: result.count,
  });
});

let schedulerStarted = false;
let schedulerTimer: NodeJS.Timeout | null = null;

export function startOccupancySnapshotScheduler() {
  if (schedulerStarted) return;
  schedulerStarted = true;

  if (!env.OCCUPANCY_SNAPSHOT_AUTO_CAPTURE) {
    console.log("[occupancy-snapshots] auto-capture disabled");
    return;
  }

  const intervalMs = Math.max(30, env.OCCUPANCY_SNAPSHOT_INTERVAL_SECONDS) * 1000;
  console.log(`[occupancy-snapshots] auto-capture enabled every ${Math.floor(intervalMs / 1000)}s`);

  schedulerTimer = setInterval(async () => {
    try {
      const result = await captureOccupancySnapshotsNow();
      if (result.count > 0) {
        console.log(`[occupancy-snapshots] captured ${result.count} rows at ${result.capturedAt}`);
      }
    } catch (error) {
      console.error("[occupancy-snapshots] auto-capture failed:", error);
    }
  }, intervalMs);
}

export function stopOccupancySnapshotScheduler() {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
  schedulerStarted = false;
}
