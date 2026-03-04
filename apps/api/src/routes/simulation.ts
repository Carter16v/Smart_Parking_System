import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { auditLog, getClientIp } from "../lib/audit.js";

export const simulationRouter = Router();
const adminOnly = requireAuth(["ADMIN"]);

simulationRouter.post("/reset-occupancy", adminOnly, async (req, res) => {
  const deleted = await prisma.occupancySnapshot.deleteMany({});
  const admin = (req as any).user;
  auditLog({
    action: "simulation.reset_occupancy",
    userId: admin?.id,
    details: String(deleted.count),
    ip: getClientIp(req),
  });
  res.json({ ok: true, deleted: deleted.count });
});

const pricingScenarioBody = z.object({
  demandMultiplier: z.number().min(0.5).max(3).default(1),
  eventFactor: z.number().min(0.5).max(2).default(1),
  weatherFactor: z.number().min(0.5).max(2).default(1),
  usePeakPricing: z.boolean().default(true),
  rounding: z.enum(["per_minute", "per_5_minutes"]).default("per_minute"),
});

simulationRouter.post("/pricing-scenarios", adminOnly, async (req, res) => {
  const parsed = pricingScenarioBody.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid body", details: parsed.error.flatten() });
    return;
  }
  const input = parsed.data;
  const zones = await prisma.zone.findMany({ where: { enabled: true }, orderBy: { code: "asc" } });
  const activeCounts = await prisma.parkingSession.groupBy({
    by: ["zoneId"],
    where: { status: { in: ["ACTIVE", "PAID", "OVERDUE"] } },
    _count: { id: true },
  });
  const activeByZoneId = Object.fromEntries(activeCounts.map((a) => [a.zoneId, a._count.id]));
  const results = zones.map((zone) => {
    const active = activeByZoneId[zone.id] ?? 0;
    const baseRate = Number(zone.ratePerMin);
    const occupancyPercent = Math.min(100, Math.round((active / Math.max(1, zone.capacity)) * 100));
    const pressure = (occupancyPercent / 100) * input.demandMultiplier * input.eventFactor * input.weatherFactor;
    const rawSuggestedRate =
      baseRate * (input.usePeakPricing ? Number(zone.peakMultiplier ?? 1.1) : 1) * (1 + pressure * 0.6);
    const roundedRate =
      input.rounding === "per_5_minutes"
        ? Math.round(rawSuggestedRate * 5 * 10000) / (5 * 10000)
        : Math.round(rawSuggestedRate * 10000) / 10000;
    const projectedOccupancyChangePct = Math.round((input.demandMultiplier - 1) * 20 + (input.eventFactor - 1) * 15);
    const currentRevenuePerHour = baseRate * 60 * active;
    const projectedRevenuePerHour = roundedRate * 60 * Math.max(0, active + Math.round((active * projectedOccupancyChangePct) / 100));
    return {
      zoneId: zone.id,
      zoneCode: zone.code,
      zoneName: zone.name,
      occupancyPercent,
      currentRatePerMin: baseRate,
      suggestedRatePerMin: roundedRate,
      projectedOccupancyChangePct,
      projectedRevenueDeltaPerHour: Math.round((projectedRevenuePerHour - currentRevenuePerHour) * 100) / 100,
    };
  });

  const admin = (req as any).user;
  auditLog({
    action: "simulation.pricing_scenario",
    entityType: "simulation",
    userId: admin?.id,
    details: JSON.stringify(input),
    ip: getClientIp(req),
  });
  res.json({ input, results, generatedAt: new Date().toISOString() });
});
