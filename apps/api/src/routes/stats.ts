import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { computeFeatures, predictCongestion, type PredictionConfig } from "../lib/prediction.js";

export const statsRouter = Router();
const adminOrMarshal = requireAuth(["ADMIN", "MARSHAL"]);

async function loadPredictionConfig(): Promise<PredictionConfig> {
  const rows = await prisma.systemConfig.findMany({
    where: {
      key: {
        in: [
          "demand_weighting",
          "prediction_threshold",
          "peak_pricing_enabled",
          "simulation_event_factor",
          "simulation_weather_factor",
        ],
      },
    },
  });
  const byKey = new Map(rows.map((r) => [r.key, r.value]));
  return {
    demandWeighting: Number(byKey.get("demand_weighting") ?? "1"),
    predictionThreshold: Number(byKey.get("prediction_threshold") ?? "60"),
    peakPricingEnabled: (byKey.get("peak_pricing_enabled") ?? "true") !== "false",
    eventFactor: Number(byKey.get("simulation_event_factor") ?? "1"),
    weatherFactor: Number(byKey.get("simulation_weather_factor") ?? "1"),
  };
}

statsRouter.get("/", adminOrMarshal, async (_req, res) => {
  const [zoneCount, zoneList, sessions, violations, sessionsByStatus, txCounts, config] = await Promise.all([
    prisma.zone.count(),
    prisma.zone.findMany({
      select: {
        id: true,
        code: true,
        name: true,
        capacity: true,
        availabilityOverride: true,
        latitude: true,
        longitude: true,
        ratePerMin: true,
        peakMultiplier: true,
      },
    }),
    prisma.parkingSession.findMany({
      include: { zone: true },
      orderBy: { startedAt: "desc" },
      take: 500,
    }),
    prisma.violation.findMany({
      include: { session: { include: { zone: true } } },
      orderBy: { notedAt: "desc" },
    }),
    prisma.parkingSession.groupBy({
      by: ["status"],
      _count: { id: true },
    }),
    prisma.transaction.groupBy({
      by: ["status"],
      _count: { id: true },
    }),
    loadPredictionConfig(),
  ]);
  const successCount = txCounts.find((t) => t.status === "SUCCESS")?._count.id ?? 0;
  const failedCount = txCounts.find((t) => t.status === "FAILED")?._count.id ?? 0;
  const paymentAttempts = successCount + failedCount;
  const paymentSuccessRate = paymentAttempts > 0 ? Math.round((successCount / paymentAttempts) * 100) : null;

  const totalRevenueCents = sessions.reduce(
    (sum, s) => sum + (s.amountPaidCents ?? 0),
    0
  );

  const now = new Date();
  const last7Days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now);
    d.setDate(d.getDate() - (6 - i));
    d.setHours(0, 0, 0, 0);
    return d.toISOString().slice(0, 10);
  });

  const sessionsByDay = last7Days.map((day) => {
    const count = sessions.filter((s) => {
      const started = s.startedAt instanceof Date ? s.startedAt : new Date(s.startedAt);
      return started.toISOString().slice(0, 10) === day;
    }).length;
    return { date: day, sessions: count, label: new Date(day).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) };
  });

  const violationsByReason: Record<string, number> = {};
  for (const v of violations) {
    violationsByReason[v.reason] = (violationsByReason[v.reason] ?? 0) + 1;
  }
  const violationsByReasonChart = Object.entries(violationsByReason).map(([reason, count]) => ({
    reason,
    count,
  }));

  const sessionsByZoneId: Record<string, number> = {};
  for (const s of sessions) {
    const key = s.zone?.code ?? s.zoneId;
    sessionsByZoneId[key] = (sessionsByZoneId[key] ?? 0) + 1;
  }
  const sessionsByZoneChart = Object.entries(sessionsByZoneId).map(([zoneCode, count]) => ({
    zoneCode,
    count,
  }));

  const statusCounts = Object.fromEntries(
    sessionsByStatus.map((s) => [s.status, s._count.id])
  ) as Record<string, number>;

  const sessionStatusBreakdown = sessionsByStatus.map((s) => ({
    status: s.status,
    count: s._count.id,
  }));

  const activeStatuses = ["ACTIVE", "PAID", "OVERDUE"];
  const activeByZoneId: Record<string, number> = {};
  for (const s of sessions) {
    if (!activeStatuses.includes(s.status)) continue;
    const id = s.zoneId;
    activeByZoneId[id] = (activeByZoneId[id] ?? 0) + 1;
  }
  type Availability = "Available" | "Limited" | "Almost Full" | "Full";
  function getAvailability(occupancyPercent: number): Availability {
    if (occupancyPercent < 25) return "Available";
    if (occupancyPercent < 50) return "Limited";
    if (occupancyPercent < 75) return "Almost Full";
    return "Full";
  }

  const zoneHeatmap = zoneList.map((z) => {
    const active = activeByZoneId[z.id] ?? 0;
    const cap = z.capacity > 0 ? z.capacity : 1;
    const occupancyPercent = Math.min(100, Math.round((active / cap) * 100));
    const availability: Availability =
      z.availabilityOverride && ["Available", "Limited", "Almost Full", "Full"].includes(z.availabilityOverride)
        ? (z.availabilityOverride as Availability)
        : getAvailability(occupancyPercent);
    const recentStarts = sessions.filter((s) => s.zoneId === z.id).slice(0, 30).length;
    const recentEnds = sessions.filter((s) => s.zoneId === z.id && s.endedAt != null).slice(0, 30).length;
    const features = computeFeatures(
      {
        zoneId: z.id,
        zoneCode: z.code,
        zoneName: z.name,
        capacity: z.capacity,
        activeSessions: active,
        recentStarts,
        recentEnds,
        baseRatePerMin: Number(z.ratePerMin),
        peakMultiplier: z.peakMultiplier != null ? Number(z.peakMultiplier) : null,
      },
      config
    );
    const prediction = predictCongestion(
      {
        zoneId: z.id,
        zoneCode: z.code,
        zoneName: z.name,
        capacity: z.capacity,
        activeSessions: active,
        recentStarts,
        recentEnds,
        baseRatePerMin: Number(z.ratePerMin),
        peakMultiplier: z.peakMultiplier != null ? Number(z.peakMultiplier) : null,
      },
      config,
      features
    );
    return {
      zoneId: z.id,
      zoneCode: z.code,
      zoneName: z.name,
      capacity: z.capacity,
      activeSessions: active,
      occupancyPercent,
      availability,
      congestionScore: prediction.congestionScore,
      confidenceScore: prediction.confidenceScore,
      demandClass: prediction.demandClass,
      suggestedRatePerMin: prediction.suggestedRatePerMin,
      latitude: z.latitude != null ? String(z.latitude) : null,
      longitude: z.longitude != null ? String(z.longitude) : null,
    };
  });

  const availabilityCounts: Record<Availability, number> = {
    Available: 0,
    Limited: 0,
    "Almost Full": 0,
    Full: 0,
  };
  for (const z of zoneHeatmap) availabilityCounts[z.availability]++;

  const hourCounts: Record<number, number> = {};
  for (let h = 0; h < 24; h++) hourCounts[h] = 0;
  for (const s of sessions) {
    const started = s.startedAt instanceof Date ? s.startedAt : new Date(s.startedAt);
    const h = started.getHours();
    hourCounts[h] = (hourCounts[h] ?? 0) + 1;
  }
  const sessionsByHour = Object.entries(hourCounts).map(([hour, count]) => ({
    hour: Number(hour),
    hourLabel: `${String(hour).padStart(2, "0")}:00`,
    sessions: count,
  }));

  const totalCapacity = zoneList.reduce((sum, z) => sum + z.capacity, 0);
  const totalActive = (statusCounts.ACTIVE ?? 0) + (statusCounts.PAID ?? 0) + (statusCounts.OVERDUE ?? 0);
  const systemOccupancyPercent = totalCapacity > 0
    ? Math.min(100, Math.round((totalActive / totalCapacity) * 100))
    : 0;

  const revenueByDay = last7Days.map((day) => {
    const cents = sessions
      .filter((s) => {
        const started = s.startedAt instanceof Date ? s.startedAt : new Date(s.startedAt);
        return started.toISOString().slice(0, 10) === day && (s.amountPaidCents ?? 0) > 0;
      })
      .reduce((sum, s) => sum + (s.amountPaidCents ?? 0), 0);
    return {
      date: day,
      revenueCents: cents,
      label: new Date(day).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }),
    };
  });

  const endedSessions = sessions.filter((s) => s.endedAt != null);
  let overstayCount = 0;
  let totalDurationMinutes = 0;
  for (const s of endedSessions) {
    const start = s.startedAt instanceof Date ? s.startedAt : new Date(s.startedAt);
    const end = s.endedAt instanceof Date ? s.endedAt : new Date(s.endedAt!);
    const durationMinutes = (end.getTime() - start.getTime()) / (60 * 1000);
    totalDurationMinutes += durationMinutes;
    if (durationMinutes > s.paidMinutes) overstayCount++;
  }
  const averageParkingDurationMinutes = endedSessions.length > 0
    ? Math.round(totalDurationMinutes / endedSessions.length)
    : 0;

  const today = now.toISOString().slice(0, 10);
  const revenueTodayCents = sessions
    .filter((s) => {
      const started = s.startedAt instanceof Date ? s.startedAt : new Date(s.startedAt);
      return started.toISOString().slice(0, 10) === today && (s.amountPaidCents ?? 0) > 0;
    })
    .reduce((sum, s) => sum + (s.amountPaidCents ?? 0), 0);

  const totalAvailableSlots = Math.max(0, totalCapacity - totalActive);

  res.json({
    summary: {
      zones: zoneCount,
      totalSessions: sessions.length,
      activeSessions: totalActive,
      totalAvailableSlots,
      totalViolations: violations.length,
      totalRevenueCents,
      revenueTodayCents,
      totalCapacity,
      systemOccupancyPercent,
      availabilityCounts,
      overstayCount,
      averageParkingDurationMinutes,
      systemStatus: "operational",
      paymentAttempts,
      paymentSuccessCount: successCount,
      paymentFailedCount: failedCount,
      paymentSuccessRate,
    },
    sessionsByDay,
    revenueByDay,
    violationsByReason: violationsByReasonChart,
    sessionsByZone: sessionsByZoneChart,
    sessionStatusBreakdown,
    zoneHeatmap,
    sessionsByHour,
  });
});
