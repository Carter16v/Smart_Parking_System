import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { auditLog, getClientIp } from "../lib/audit.js";

export const systemConfigRouter = Router();
const adminOnly = requireAuth(["ADMIN"]);

const CONFIG_KEYS = [
  "billing_interval_seconds",
  "grace_period_minutes",
  "overstay_penalty_multiplier",
  "peak_pricing_enabled",
  "token_expiry_days",
  "simulation_enabled",
  "maintenance_mode",
  "demand_weighting",
  "prediction_threshold",
  "simulation_event_factor",
  "simulation_weather_factor",
  "traffic_source_mode",
  "notification_email_enabled",
  "notification_email_to",
  "rate_limit_max",
  "rate_limit_window_ms",
] as const;

systemConfigRouter.get("/", adminOnly, async (_req, res) => {
  const rows = await prisma.systemConfig.findMany({
    where: { key: { in: [...CONFIG_KEYS] } },
  });
  const config: Record<string, string> = {};
  for (const k of CONFIG_KEYS) config[k] = "";
  for (const r of rows) config[r.key] = r.value;
  res.json(config);
});

systemConfigRouter.put("/", adminOnly, async (req, res) => {
  const body = req.body as Record<string, string>;
  const admin = (req as any).user;
  for (const key of CONFIG_KEYS) {
    const value = body[key];
    if (value === undefined) continue;
    await prisma.systemConfig.upsert({
      where: { key },
      create: { key, value: String(value) },
      update: { value: String(value) },
    });
  }
  const { clearMaintenanceCache } = await import("../middleware/maintenance.js");
  clearMaintenanceCache();
  auditLog({
    action: "system_config.update",
    userId: admin?.id,
    details: JSON.stringify(Object.keys(body)),
    ip: getClientIp(req),
  });
  const rows = await prisma.systemConfig.findMany({
    where: { key: { in: [...CONFIG_KEYS] } },
  });
  const config: Record<string, string> = {};
  for (const k of CONFIG_KEYS) config[k] = "";
  for (const r of rows) config[r.key] = r.value;
  res.json(config);
});
