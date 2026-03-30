import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import path from "node:path";
import { authRouter } from "./routes/auth.js";
import { zonesRouter } from "./routes/zones.js";
import { sessionsRouter, startPrebookExpiryScheduler } from "./routes/sessions.js";
import { violationsRouter } from "./routes/violations.js";
import { statsRouter } from "./routes/stats.js";
import { usersRouter } from "./routes/users.js";
import { auditLogsRouter } from "./routes/audit-logs.js";
import { systemConfigRouter } from "./routes/system-config.js";
import { transactionsRouter } from "./routes/transactions.js";
import { exportRouter } from "./routes/export.js";
import { simulationRouter } from "./routes/simulation.js";
import { apiKeysRouter } from "./routes/api-keys.js";
import { adminRouter } from "./routes/admin.js";
import { backupRouter } from "./routes/backup.js";
import { reportsRouter } from "./routes/reports.js";
import { webhookLogsRouter } from "./routes/webhook-logs.js";
import { occupancySnapshotsRouter, startOccupancySnapshotScheduler } from "./routes/occupancy-snapshots.js";
import { guidanceRouter } from "./routes/guidance.js";
import { marshalRouter } from "./routes/marshal.js";
import { platesRouter } from "./routes/plates.js";
import { vehiclesRouter } from "./routes/vehicles.js";
import { paymentsRouter } from "./routes/payments_ecocash.js";
import { walletRouter } from "./routes/wallet.js";
import { bannersRouter } from "./routes/banners.js";
import { notificationsRouter } from "./routes/notifications.js";
import { maintenanceMode } from "./middleware/maintenance.js";

export const app = express();

// Behind nginx we expect X-Forwarded-* headers; enable trust proxy so rate limiting works correctly.
app.set("trust proxy", true);

app.use(cors({ origin: true, credentials: true }));
app.use("/api/payments/webhook", express.raw({ type: "application/json" }));
app.use("/api/ecocash/webhook", express.raw({ type: "application/json" }));
app.use(express.json());
app.use("/uploads", express.static(path.resolve(process.cwd(), "uploads")));
app.use(maintenanceMode);

const limiter = rateLimit({
  windowMs: 60 * 1000,
  max: 100,
  message: { error: "Too many requests" },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use("/api/", limiter);

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { error: "Too many auth attempts" },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use("/api/auth/login", authLimiter);
app.use("/api/auth/forgot-password", rateLimit({ windowMs: 60 * 60 * 1000, max: 5, message: { error: "Too many reset requests" }, standardHeaders: true, legacyHeaders: false }));

app.get("/health", (_req, res) => res.json({ ok: true }));

app.use("/api/auth", authRouter);
app.use("/api/zones", zonesRouter);
app.use("/api/sessions", sessionsRouter);
app.use("/api/violations", violationsRouter);
app.use("/api/stats", statsRouter);
app.use("/api/users", usersRouter);
app.use("/api/audit-logs", auditLogsRouter);
app.use("/api/system-config", systemConfigRouter);
app.use("/api/transactions", transactionsRouter);
app.use("/api/export", exportRouter);
app.use("/api/simulation", simulationRouter);
app.use("/api/api-keys", apiKeysRouter);
app.use("/api/admin", adminRouter);
app.use("/api/admin/backup", backupRouter);
app.use("/api/reports", reportsRouter);
app.use("/api/webhook-logs", webhookLogsRouter);
app.use("/api/occupancy-snapshots", occupancySnapshotsRouter);
app.use("/api/guidance", guidanceRouter);
app.use("/api/marshal", marshalRouter);
app.use("/api/plates", platesRouter);
app.use("/api/vehicles", vehiclesRouter);
app.use("/api/payments", paymentsRouter);
app.use("/api/ecocash", paymentsRouter);
app.use("/api/wallet", walletRouter);
app.use("/api/banners", bannersRouter);
app.use("/api/notifications", notificationsRouter);

startOccupancySnapshotScheduler();
startPrebookExpiryScheduler();
