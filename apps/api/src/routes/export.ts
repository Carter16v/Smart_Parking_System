import { Router } from "express";
import PDFDocument from "pdfkit";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";

export const exportRouter = Router();
const adminOnly = requireAuth(["ADMIN"]);

exportRouter.get("/users", adminOnly, async (_req, res) => {
  const users = await prisma.user.findMany({
    include: { role: true },
    orderBy: { email: "asc" },
  });
  const headers = "Id,Email,Name,Role,Suspended,CreatedAt\n";
  const rows = users.map(
    (u) =>
      `${u.id},${(u.email ?? "").replace(/,/g, ";")},${(u.name ?? "").replace(/,/g, ";")},${u.role?.code ?? ""},${u.suspended},${u.createdAt}`
  );
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", "attachment; filename=users.csv");
  res.send(headers + rows.join("\n"));
});

exportRouter.get("/sessions", adminOnly, async (_req, res) => {
  const sessions = await prisma.parkingSession.findMany({
    include: { zone: true },
    orderBy: { startedAt: "desc" },
    take: 5000,
  });
  const headers = "Zone,Plate,Started,Ended,PaidMinutes,AmountCents,Status\n";
  const rows = sessions.map(
    (s) =>
      `${(s.zone?.code ?? "").replace(/,/g, ";")},${(s.plateNumber ?? "").replace(/,/g, ";")},${s.startedAt},${s.endedAt ?? ""},${s.paidMinutes},${s.amountPaidCents ?? ""},${s.status}`
  );
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", "attachment; filename=sessions.csv");
  res.send(headers + rows.join("\n"));
});

exportRouter.get("/violations", adminOnly, async (_req, res) => {
  const violations = await prisma.violation.findMany({
    include: { session: { include: { zone: true } } },
    orderBy: { notedAt: "desc" },
    take: 5000,
  });
  const headers = "NotedAt,Zone,Plate,Reason,Status,NotedBy\n";
  const rows = violations.map(
    (v) =>
      `${v.notedAt},${(v.session?.zone?.code ?? "").replace(/,/g, ";")},${(v.session?.plateNumber ?? "").replace(/,/g, ";")},${(v.reason ?? "").replace(/,/g, ";")},${v.status},${v.notedBy ?? ""}`
  );
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", "attachment; filename=violations.csv");
  res.send(headers + rows.join("\n"));
});

exportRouter.get("/revenue", adminOnly, async (_req, res) => {
  const sessions = await prisma.parkingSession.findMany({
    where: { amountPaidCents: { not: null } },
    include: { zone: true },
    orderBy: { startedAt: "desc" },
    take: 5000,
  });
  const headers = "Date,Zone,Plate,AmountCents\n";
  const rows = sessions.map((s) => {
    const started = s.startedAt instanceof Date ? s.startedAt : new Date(s.startedAt);
    return `${started.toISOString().slice(0, 10)},${(s.zone?.code ?? "").replace(/,/g, ";")},${(s.plateNumber ?? "").replace(/,/g, ";")},${s.amountPaidCents ?? 0}`;
  });
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", "attachment; filename=revenue.csv");
  res.send(headers + rows.join("\n"));
});

exportRouter.get("/revenue/pdf", adminOnly, async (_req, res) => {
  const sessions = await prisma.parkingSession.findMany({
    where: { amountPaidCents: { not: null } },
    include: { zone: true },
    orderBy: { startedAt: "desc" },
    take: 500,
  });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", "attachment; filename=revenue-report.pdf");
  const doc = new PDFDocument({ margin: 50 });
  doc.pipe(res);
  doc.fontSize(18).text("Revenue Report", { align: "center" });
  doc.moveDown();
  doc.fontSize(10).text(`Generated: ${new Date().toISOString()}`, { align: "center" });
  doc.moveDown(2);
  let y = doc.y;
  doc.fontSize(10).text("Date", 50, y).text("Zone", 120, y).text("Plate", 180, y).text("Amount", 280, y);
  doc.moveDown(0.5);
  y = doc.y;
  for (const s of sessions) {
    const started = s.startedAt instanceof Date ? s.startedAt : new Date(s.startedAt);
    const amount = `$${((s.amountPaidCents ?? 0) / 100).toFixed(2)}`;
    doc.text(started.toISOString().slice(0, 10), 50, y).text(s.zone?.code ?? "-", 120, y).text(s.plateNumber ?? "-", 180, y).text(amount, 280, y);
    y += 18;
    if (y > 700) {
      doc.addPage();
      y = 50;
    }
  }
  const totalCents = sessions.reduce((sum, s) => sum + (s.amountPaidCents ?? 0), 0);
  doc.moveDown(2).fontSize(12).text(`Total: $${(totalCents / 100).toFixed(2)} (${sessions.length} records)`, 50);
  doc.end();
});

exportRouter.get("/transactions/pdf", adminOnly, async (req, res) => {
  const from = typeof req.query.from === "string" ? req.query.from : undefined;
  const to = typeof req.query.to === "string" ? req.query.to : undefined;
  const where: { createdAt?: { gte?: Date; lte?: Date } } = {};
  if (from || to) {
    where.createdAt = {};
    if (from) where.createdAt.gte = new Date(from);
    if (to) where.createdAt.lte = new Date(to);
  }
  const transactions = await prisma.transaction.findMany({
    where,
    include: { session: { include: { zone: true } } },
    orderBy: { createdAt: "desc" },
    take: 500,
  });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", "attachment; filename=transactions-report.pdf");
  const doc = new PDFDocument({ margin: 50 });
  doc.pipe(res);
  doc.fontSize(18).text("Transactions Report", { align: "center" });
  doc.moveDown();
  doc.fontSize(10).text(`Generated: ${new Date().toISOString()}${from || to ? ` (${from ?? "..."} to ${to ?? "..."})` : ""}`, { align: "center" });
  doc.moveDown(2);
  let y = doc.y;
  doc.fontSize(9).text("Date", 50, y).text("Zone", 110, y).text("Amount", 170, y).text("Status", 230, y).text("Ref", 290, y);
  doc.moveDown(0.5);
  y = doc.y;
  for (const t of transactions) {
    const date = t.createdAt instanceof Date ? t.createdAt : new Date(t.createdAt);
    doc.text(date.toISOString().slice(0, 19), 50, y).text(t.session?.zone?.code ?? "-", 110, y).text(`$${(t.amountCents / 100).toFixed(2)}`, 170, y).text(t.status, 230, y).text((t.gatewayRef ?? "-").slice(0, 15), 290, y);
    y += 16;
    if (y > 700) {
      doc.addPage();
      y = 50;
    }
  }
  doc.moveDown(2).fontSize(12).text(`Total: ${transactions.length} transactions`, 50);
  doc.end();
});
