import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";

/**
 * Marshal-scoped endpoints: analytics, alerts, etc.
 */
export const marshalRouter = Router();
const marshalOnly = requireAuth(["MARSHAL"]);

marshalRouter.get("/analytics", marshalOnly, async (req, res) => {
  const user = (req as any).user;
  const isMarshal = user?.role?.code === "MARSHAL";
  const marshalId = isMarshal ? user.id : undefined;
  const cityParam =
    typeof req.query.city === "string" && req.query.city.trim()
      ? req.query.city.trim()
      : null;

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);

  const whereIssued = marshalId ? { notedBy: marshalId } : {};
  const whereToday = { ...whereIssued, notedAt: { gte: todayStart } };

  const [allViolations, todayViolations, zones, activeCounts, violationsWithZone] = await Promise.all([
    prisma.violation.findMany({
      where: whereIssued,
      select: { id: true, fineAmountCents: true, status: true, notedAt: true },
    }),
    prisma.violation.findMany({
      where: whereToday,
      select: { id: true, fineAmountCents: true, status: true },
    }),
    prisma.zone.findMany({
      where: { enabled: true, ...(cityParam ? { city: { equals: cityParam, mode: "insensitive" } } : {}) },
      select: { id: true, code: true, name: true, city: true, capacity: true, latitude: true, longitude: true, radiusMeters: true },
    }),
    prisma.parkingSession.groupBy({
      by: ["zoneId"],
      where: { status: { in: ["ACTIVE", "PAID", "OVERDUE"] } },
      _count: { id: true },
    }),
    prisma.violation.findMany({
      select: { session: { select: { zoneId: true } } },
    }),
  ]);

  const activeByZone = Object.fromEntries(activeCounts.map((a) => [a.zoneId, a._count.id]));
  const violationsByZone: Record<string, number> = {};
  for (const v of violationsWithZone) {
    const zoneId = v.session?.zoneId;
    if (zoneId) violationsByZone[zoneId] = (violationsByZone[zoneId] ?? 0) + 1;
  }

  const totalFinesCents = allViolations.reduce((s, v) => s + (v.fineAmountCents ?? 0), 0);
  const todayFinesCents = todayViolations.reduce((s, v) => s + (v.fineAmountCents ?? 0), 0);
  const paidCount = allViolations.filter((v) => v.status === "PAID").length;
  const complianceRate =
    allViolations.length > 0 ? Math.round((paidCount / allViolations.length) * 100) : 100;

  const zoneList = zones.map((z) => {
    const active = activeByZone[z.id] ?? 0;
    const occ = z.capacity > 0 ? Math.min(100, Math.round((active / z.capacity) * 100)) : 0;
    return {
      ...z,
      activeSessions: active,
      occupancyPercent: occ,
      violationCount: violationsByZone[z.id] ?? 0,
      congestion: occ >= 100 ? "full" as const : occ >= 80 ? "high" as const : "normal" as const,
    };
  });

  const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);
  for (const z of zoneList) {
    if (z.occupancyPercent >= 100) {
      const recent = await prisma.marshalAlert.findFirst({
        where: { type: "ZONE_FULL", zoneId: z.id, createdAt: { gte: oneHourAgo } },
      });
      if (!recent) {
        await prisma.marshalAlert.create({
          data: {
            type: "ZONE_FULL",
            zoneId: z.id,
            title: "Zone full",
            details: `${z.name} (${z.code}) is at 100% capacity.`,
          },
        }).catch(() => {});
      }
    }
  }

  res.json({
    violationsIssuedToday: todayViolations.length,
    totalViolationsIssued: allViolations.length,
    totalFinesCents,
    todayFinesCents,
    complianceRate,
    zones: zoneList,
    violationsPerZone: violationsByZone,
  });
});

marshalRouter.get("/alerts", marshalOnly, async (req, res) => {
  const user = (req as any).user;
  const unreadOnly = req.query.unread === "true" || req.query.unread === "1";
  const where = {
    OR: [{ userId: null }, { userId: user.id }],
    ...(unreadOnly ? { readAt: null } : {}),
  };
  const alerts = await prisma.marshalAlert.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  res.json(alerts);
});

marshalRouter.patch("/alerts/:id/read", marshalOnly, async (req, res) => {
  const updated = await prisma.marshalAlert.updateMany({
    where: { id: req.params.id },
    data: { readAt: new Date() },
  });
  if (updated.count === 0) {
    res.status(404).json({ error: "Alert not found" });
    return;
  }
  res.json({ ok: true });
});

function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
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

marshalRouter.get("/validate-location", marshalOnly, async (req, res) => {
  const zoneId = typeof req.query.zoneId === "string" ? req.query.zoneId : null;
  const lat = typeof req.query.latitude === "string" ? parseFloat(req.query.latitude) : Number(req.query.latitude);
  const lng = typeof req.query.longitude === "string" ? parseFloat(req.query.longitude) : Number(req.query.longitude);
  if (!zoneId || Number.isNaN(lat) || Number.isNaN(lng)) {
    res.status(400).json({ error: "zoneId, latitude, longitude required" });
    return;
  }
  const zone = await prisma.zone.findUnique({
    where: { id: zoneId },
    select: { latitude: true, longitude: true, radiusMeters: true },
  });
  if (!zone?.latitude || !zone?.longitude) {
    res.json({ inZone: null, message: "Zone has no location set" });
    return;
  }
  const radius = zone.radiusMeters ?? 500;
  const distance = haversineMeters(
    lat,
    lng,
    Number(zone.latitude),
    Number(zone.longitude)
  );
  res.json({ inZone: distance <= radius, distanceMeters: Math.round(distance), radiusMeters: radius });
});
