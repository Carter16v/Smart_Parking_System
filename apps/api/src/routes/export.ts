import { Router } from "express";
import PDFDocument from "pdfkit";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";

export const exportRouter = Router();
const adminOnly = requireAuth(["ADMIN"]);

type PdfColumn = {
  label: string;
  width: number;
  align?: "left" | "right";
};

function formatIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function formatIsoTime(date: Date): string {
  return date.toISOString().slice(11, 16);
}

function money(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

function drawReportHeader(
  doc: PDFKit.PDFDocument,
  title: string,
  subtitle: string
): number {
  const left = doc.page.margins.left;
  const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const top = doc.page.margins.top;
  const headerHeight = 74;

  doc
    .save()
    .roundedRect(left, top, width, headerHeight, 10)
    .fillColor("#f8fafc")
    .fill()
    .restore();
  doc
    .save()
    .roundedRect(left, top, width, headerHeight, 10)
    .lineWidth(1)
    .strokeColor("#e2e8f0")
    .stroke()
    .restore();
  doc
    .save()
    .circle(left + 18, top + 20, 9)
    .fillColor("#0ea5e9")
    .fill()
    .restore();
  doc
    .save()
    .circle(left + 34, top + 20, 6)
    .fillColor("#0284c7")
    .fill()
    .restore();

  doc
    .font("Helvetica-Bold")
    .fontSize(16)
    .fillColor("#0f172a")
    .text("RL Parking", left + 52, top + 12);
  doc
    .font("Helvetica-Bold")
    .fontSize(13)
    .fillColor("#0f172a")
    .text(title, left + 52, top + 33);
  doc
    .font("Helvetica")
    .fontSize(9)
    .fillColor("#64748b")
    .text(subtitle, left + 52, top + 52, { width: width - 72 });

  return top + headerHeight + 18;
}

function drawSummaryCards(
  doc: PDFKit.PDFDocument,
  y: number,
  cards: Array<{ label: string; value: string }>
): number {
  const left = doc.page.margins.left;
  const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const gap = 10;
  const cardWidth = (width - gap * (cards.length - 1)) / cards.length;
  const cardHeight = 52;

  cards.forEach((card, idx) => {
    const x = left + idx * (cardWidth + gap);
    doc
      .save()
      .roundedRect(x, y, cardWidth, cardHeight, 8)
      .fillColor("#ffffff")
      .fill()
      .restore();
    doc
      .save()
      .roundedRect(x, y, cardWidth, cardHeight, 8)
      .lineWidth(1)
      .strokeColor("#e2e8f0")
      .stroke()
      .restore();
    doc
      .font("Helvetica")
      .fontSize(8)
      .fillColor("#64748b")
      .text(card.label, x + 10, y + 10, { width: cardWidth - 20 });
    doc
      .font("Helvetica-Bold")
      .fontSize(13)
      .fillColor("#0f172a")
      .text(card.value, x + 10, y + 25, { width: cardWidth - 20 });
  });

  return y + cardHeight + 16;
}

function drawTableHeader(
  doc: PDFKit.PDFDocument,
  y: number,
  columns: PdfColumn[]
): number {
  const left = doc.page.margins.left;
  const tableWidth = columns.reduce((sum, c) => sum + c.width, 0);
  const rowHeight = 22;

  doc
    .save()
    .roundedRect(left, y, tableWidth, rowHeight, 6)
    .fillColor("#eef2f7")
    .fill()
    .restore();

  let x = left;
  columns.forEach((column) => {
    doc
      .font("Helvetica-Bold")
      .fontSize(9)
      .fillColor("#334155")
      .text(column.label, x + 8, y + 7, {
        width: column.width - 16,
        align: column.align ?? "left",
      });
    x += column.width;
  });

  return y + rowHeight + 6;
}

function drawTableRow(
  doc: PDFKit.PDFDocument,
  y: number,
  columns: PdfColumn[],
  values: string[],
  zebra: boolean
): number {
  const left = doc.page.margins.left;
  const tableWidth = columns.reduce((sum, c) => sum + c.width, 0);
  const rowHeight = 20;

  if (zebra) {
    doc
      .save()
      .roundedRect(left, y, tableWidth, rowHeight, 4)
      .fillColor("#f8fafc")
      .fill()
      .restore();
  }

  let x = left;
  columns.forEach((column, idx) => {
    doc
      .font("Helvetica")
      .fontSize(9)
      .fillColor("#0f172a")
      .text(values[idx] ?? "-", x + 8, y + 6, {
        width: column.width - 16,
        align: column.align ?? "left",
      });
    x += column.width;
  });

  return y + rowHeight + 2;
}

function drawFooter(
  doc: PDFKit.PDFDocument,
  text: string
): void {
  const left = doc.page.margins.left;
  const bottom = doc.page.height - doc.page.margins.bottom + 12;
  const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  doc
    .font("Helvetica")
    .fontSize(8)
    .fillColor("#94a3b8")
    .text(text, left, bottom, { width, align: "right" });
}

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
  const doc = new PDFDocument({ margin: 50, size: "A4" });
  doc.pipe(res);
  const generatedAt = new Date();
  const totalCents = sessions.reduce((sum, s) => sum + (s.amountPaidCents ?? 0), 0);
  const averageCents = sessions.length > 0 ? Math.round(totalCents / sessions.length) : 0;
  const sessionDates = sessions.map((s) => (s.startedAt instanceof Date ? s.startedAt : new Date(s.startedAt)));
  const firstDate = sessionDates.length ? sessionDates[sessionDates.length - 1] : generatedAt;
  const lastDate = sessionDates.length ? sessionDates[0] : generatedAt;

  const subtitle = `Generated ${generatedAt.toISOString().slice(0, 19).replace("T", " ")} UTC`;
  let y = drawReportHeader(doc, "Revenue Report", subtitle);
  y = drawSummaryCards(doc, y, [
    { label: "Records", value: sessions.length.toString() },
    { label: "Total Revenue", value: money(totalCents) },
    { label: "Average Ticket", value: money(averageCents) },
    { label: "Date Range", value: `${formatIsoDate(firstDate)} to ${formatIsoDate(lastDate)}` },
  ]);

  const columns: PdfColumn[] = [
    { label: "Date", width: 90 },
    { label: "Time", width: 58 },
    { label: "Zone", width: 62 },
    { label: "Plate", width: 180 },
    { label: "Amount", width: 92, align: "right" },
  ];
  y = drawTableHeader(doc, y, columns);

  const maxY = doc.page.height - doc.page.margins.bottom - 38;
  sessions.forEach((s, idx) => {
    const started = s.startedAt instanceof Date ? s.startedAt : new Date(s.startedAt);
    if (y > maxY) {
      drawFooter(doc, `RL Parking • Revenue Report • Page ${doc.bufferedPageRange().count + 1}`);
      doc.addPage();
      y = drawReportHeader(doc, "Revenue Report", subtitle);
      y = drawTableHeader(doc, y, columns);
    }
    y = drawTableRow(
      doc,
      y,
      columns,
      [
        formatIsoDate(started),
        formatIsoTime(started),
        s.zone?.code ?? "-",
        s.plateNumber ?? "-",
        money(s.amountPaidCents ?? 0),
      ],
      idx % 2 === 0
    );
  });

  y += 10;
  doc
    .font("Helvetica-Bold")
    .fontSize(11)
    .fillColor("#0f172a")
    .text(`Grand Total: ${money(totalCents)}`, doc.page.margins.left, y);
  drawFooter(doc, "RL Parking revenue export");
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
  const doc = new PDFDocument({ margin: 50, size: "A4" });
  doc.pipe(res);
  const generatedAt = new Date();
  const totalCents = transactions.reduce((sum, t) => sum + t.amountCents, 0);
  const successCount = transactions.filter((t) => t.status === "SUCCESS").length;
  const subtitle = `Generated ${generatedAt.toISOString().slice(0, 19).replace("T", " ")} UTC${
    from || to ? ` • Filter ${from ?? "..."} to ${to ?? "..."}` : ""
  }`;

  let y = drawReportHeader(doc, "Transactions Report", subtitle);
  y = drawSummaryCards(doc, y, [
    { label: "Transactions", value: transactions.length.toString() },
    { label: "Successful", value: successCount.toString() },
    { label: "Success Rate", value: transactions.length ? `${Math.round((successCount / transactions.length) * 100)}%` : "0%" },
    { label: "Total Amount", value: money(totalCents) },
  ]);

  const columns: PdfColumn[] = [
    { label: "Date", width: 90 },
    { label: "Time", width: 58 },
    { label: "Zone", width: 58 },
    { label: "Amount", width: 78, align: "right" },
    { label: "Status", width: 74 },
    { label: "Reference", width: 130 },
  ];
  y = drawTableHeader(doc, y, columns);

  const maxY = doc.page.height - doc.page.margins.bottom - 38;
  transactions.forEach((t, idx) => {
    const date = t.createdAt instanceof Date ? t.createdAt : new Date(t.createdAt);
    if (y > maxY) {
      drawFooter(doc, `RL Parking • Transactions Report • Page ${doc.bufferedPageRange().count + 1}`);
      doc.addPage();
      y = drawReportHeader(doc, "Transactions Report", subtitle);
      y = drawTableHeader(doc, y, columns);
    }
    y = drawTableRow(
      doc,
      y,
      columns,
      [
        formatIsoDate(date),
        formatIsoTime(date),
        t.session?.zone?.code ?? "-",
        money(t.amountCents),
        t.status,
        (t.gatewayRef ?? "-").slice(0, 24),
      ],
      idx % 2 === 0
    );
  });

  y += 10;
  doc
    .font("Helvetica-Bold")
    .fontSize(11)
    .fillColor("#0f172a")
    .text(`Total Amount: ${money(totalCents)}`, doc.page.margins.left, y);
  drawFooter(doc, "RL Parking transactions export");
  doc.end();
});
