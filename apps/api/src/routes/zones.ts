import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { auditLog, getClientIp } from "../lib/audit.js";
export const zonesRouter = Router();
const adminOnly = requireAuth(["ADMIN"]);

const availabilityOverrideEnum = z.enum(["Available", "Limited", "Almost Full", "Full"]).optional().nullable();
const createZoneBody = z.object({
  name: z.string().min(1),
  code: z.string().min(1).max(20),
  city: z.string().min(1).max(80).optional().nullable(),
  ratePerMin: z.number().positive(),
  capacity: z.number().int().min(0),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  enabled: z.boolean().optional(),
  peakMultiplier: z.number().positive().max(10).optional().nullable(),
  availabilityOverride: availabilityOverrideEnum,
});

const updateZoneBody = createZoneBody.partial();

const ACTIVE_STATUSES = ["ACTIVE", "PAID", "OVERDUE"] as const;

const DUMMY_BASE_LAT = -17.8252; // Harare fallback
const DUMMY_BASE_LNG = 31.0335;  // Harare fallback

function withFallbackCoordinates(index: number, latitude: unknown, longitude: unknown) {
  if (latitude != null && longitude != null) {
    return { latitude, longitude };
  }
  // Spread dummy points in a small grid around a base city coordinate.
  const latOffset = 0.003 * (index % 4);
  const lngOffset = 0.003 * Math.floor(index / 4);
  return {
    latitude: Number((DUMMY_BASE_LAT + latOffset).toFixed(6)),
    longitude: Number((DUMMY_BASE_LNG + lngOffset).toFixed(6)),
  };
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

const nearbyQuery = z.object({
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
  radiusMeters: z.coerce.number().int().min(50).max(200000).optional().default(5000),
  city: z.string().min(1).max(80).optional(),
});

zonesRouter.get("/nearby", async (req, res) => {
  const parsed = nearbyQuery.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid query", details: parsed.error.flatten() });
    return;
  }
  const { latitude, longitude, radiusMeters, city } = parsed.data;

  const where = {
    enabled: true,
    latitude: { not: null },
    longitude: { not: null },
    ...(city?.trim()
      ? { city: { equals: city.trim(), mode: "insensitive" as const } }
      : {}),
  };

  const [zones, activeCounts] = await Promise.all([
    prisma.zone.findMany({
      where,
      orderBy: { code: "asc" },
    }),
    prisma.parkingSession.groupBy({
      by: ["zoneId"],
      where: { status: { in: [...ACTIVE_STATUSES] } },
      _count: { id: true },
    }),
  ]);

  const activeByZoneId = Object.fromEntries(activeCounts.map((a) => [a.zoneId, a._count.id]));
  type Availability = "Available" | "Limited" | "Almost Full" | "Full";
  const getAvailability = (pct: number): Availability =>
    pct < 25 ? "Available" : pct < 50 ? "Limited" : pct < 75 ? "Almost Full" : "Full";

  const list = zones
    .map((z) => {
      const zLat = Number(z.latitude);
      const zLng = Number(z.longitude);
      const distanceMeters = haversineMeters(latitude, longitude, zLat, zLng);
      return { z, distanceMeters };
    })
    .filter((x) => x.distanceMeters <= radiusMeters)
    .sort((a, b) => a.distanceMeters - b.distanceMeters)
    .map(({ z, distanceMeters }) => {
      const active = activeByZoneId[z.id] ?? 0;
      const cap = z.capacity > 0 ? z.capacity : 1;
      const occupancyPercent = Math.min(100, Math.round((active / cap) * 100));
      const availability: Availability =
        (z as any).availabilityOverride && ["Available", "Limited", "Almost Full", "Full"].includes((z as any).availabilityOverride)
          ? (z as any).availabilityOverride
          : getAvailability(occupancyPercent);
      return {
        ...z,
        activeSessions: active,
        occupancyPercent,
        availability,
        distanceMeters: Math.round(distanceMeters),
      };
    });

  res.json(list);
});

zonesRouter.get("/", async (req, res) => {
  const cityParam =
    typeof req.query.city === "string" && req.query.city.trim()
      ? req.query.city.trim()
      : null;

  const [zones, activeCounts] = await Promise.all([
    prisma.zone.findMany({
      where: cityParam ? { city: { equals: cityParam, mode: "insensitive" } } : undefined,
      orderBy: { code: "asc" },
    }),
    prisma.parkingSession.groupBy({
      by: ["zoneId"],
      where: { status: { in: [...ACTIVE_STATUSES] } },
      _count: { id: true },
    }),
  ]);
  const activeByZoneId = Object.fromEntries(activeCounts.map((a) => [a.zoneId, a._count.id]));
  type Availability = "Available" | "Limited" | "Almost Full" | "Full";
  const getAvailability = (pct: number): Availability =>
    pct < 25 ? "Available" : pct < 50 ? "Limited" : pct < 75 ? "Almost Full" : "Full";
  const list = zones.map((z, index) => {
    const active = activeByZoneId[z.id] ?? 0;
    const cap = z.capacity > 0 ? z.capacity : 1;
    const occupancyPercent = Math.min(100, Math.round((active / cap) * 100));
    const availability: Availability =
      (z as any).availabilityOverride && ["Available", "Limited", "Almost Full", "Full"].includes((z as any).availabilityOverride)
        ? (z as any).availabilityOverride
        : getAvailability(occupancyPercent);
    const coords = withFallbackCoordinates(index, z.latitude, z.longitude);
    return {
      ...z,
      latitude: coords.latitude,
      longitude: coords.longitude,
      activeSessions: active,
      occupancyPercent,
      availability,
    };
  });
  res.json(list);
});

zonesRouter.get("/:id", async (req, res) => {
  const zone = await prisma.zone.findUnique({
    where: { id: req.params.id },
    include: { _count: { select: { sessions: true } } },
  });
  if (!zone) {
    res.status(404).json({ error: "Zone not found" });
    return;
  }
  res.json(zone);
});

zonesRouter.post("/", adminOnly, async (req, res) => {
  const parsed = createZoneBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid body", details: parsed.error.flatten() });
    return;
  }
  const zone = await prisma.zone.create({ data: parsed.data });
  const admin = (req as any).user;
  auditLog({
    action: "zone.create",
    entityType: "zone",
    entityId: zone.id,
    userId: admin?.id,
    details: zone.code,
    ip: getClientIp(req),
  });
  res.status(201).json(zone);
});

zonesRouter.patch("/:id", adminOnly, async (req, res) => {
  const parsed = updateZoneBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid body", details: parsed.error.flatten() });
    return;
  }
  const zone = await prisma.zone.update({
    where: { id: req.params.id },
    data: parsed.data,
  }).catch(() => null);
  if (!zone) {
    res.status(404).json({ error: "Zone not found" });
    return;
  }
  const admin = (req as any).user;
  auditLog({
    action: "zone.update",
    entityType: "zone",
    entityId: zone.id,
    userId: admin?.id,
    details: zone.code,
    ip: getClientIp(req),
  });
  res.json(zone);
});

zonesRouter.delete("/:id", adminOnly, async (req, res) => {
  const zone = await prisma.zone.findUnique({ where: { id: req.params.id } });
  try {
    await prisma.zone.delete({ where: { id: req.params.id } });
    const admin = (req as any).user;
    auditLog({
      action: "zone.delete",
      entityType: "zone",
      entityId: req.params.id,
      userId: admin?.id,
      details: zone?.code,
      ip: getClientIp(req),
    });
    res.status(204).send();
  } catch {
    res.status(404).json({ error: "Zone not found" });
  }
});
