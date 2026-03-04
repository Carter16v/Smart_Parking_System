import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";

export const reportsRouter = Router();
const adminOnly = requireAuth(["ADMIN"]);

reportsRouter.get("/revenue-by-zone", adminOnly, async (req, res) => {
  const from = typeof req.query.from === "string" ? req.query.from : null;
  const to = typeof req.query.to === "string" ? req.query.to : null;
  const fromDate = from ? new Date(from) : null;
  const toDate = to ? new Date(to) : null;

  const transactions = await prisma.transaction.findMany({
    where: {
      status: "SUCCESS",
      ...(fromDate || toDate
        ? {
            createdAt: {
              ...(fromDate ? { gte: fromDate } : {}),
              ...(toDate ? { lte: toDate } : {}),
            },
          }
        : {}),
    },
    include: { session: { include: { zone: true } } },
  });

  const byZone: Record<string, { zoneCode: string; zoneName: string; revenueCents: number; transactionCount: number }> = {};
  for (const t of transactions) {
    const zoneId = t.session.zoneId;
    const zone = t.session.zone;
    if (!byZone[zoneId]) {
      byZone[zoneId] = {
        zoneCode: zone?.code ?? zoneId,
        zoneName: zone?.name ?? zoneId,
        revenueCents: 0,
        transactionCount: 0,
      };
    }
    byZone[zoneId].revenueCents += t.amountCents;
    byZone[zoneId].transactionCount += 1;
  }
  const rows = Object.values(byZone).sort((a, b) => b.revenueCents - a.revenueCents);
  res.json({ from: from ?? undefined, to: to ?? undefined, revenueByZone: rows });
});

reportsRouter.get("/monthly-revenue", adminOnly, async (req, res) => {
  const year = Number(req.query.year) || new Date().getFullYear();
  const months = await prisma.transaction.findMany({
    where: {
      status: "SUCCESS",
      createdAt: {
        gte: new Date(year, 0, 1),
        lt: new Date(year + 1, 0, 1),
      },
    },
    select: { amountCents: true, createdAt: true },
  });
  const byMonth: Record<number, number> = {};
  for (let m = 1; m <= 12; m++) byMonth[m] = 0;
  for (const t of months) {
    const m = (t.createdAt instanceof Date ? t.createdAt : new Date(t.createdAt)).getMonth() + 1;
    byMonth[m] = (byMonth[m] ?? 0) + t.amountCents;
  }
  const rows = Object.entries(byMonth).map(([month, revenueCents]) => ({
    year,
    month: Number(month),
    monthLabel: new Date(year, Number(month) - 1, 1).toLocaleString("default", { month: "short" }),
    revenueCents,
  }));
  res.json({ year, monthlyRevenue: rows });
});
