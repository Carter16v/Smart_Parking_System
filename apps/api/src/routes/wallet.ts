import { Router } from "express";
import { z } from "zod";
import multer from "multer";
import path from "node:path";
import fs from "node:fs";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { sendPushToUser } from "../lib/push.js";

export const walletRouter = Router();
const authAny = requireAuth(["ADMIN", "MOTORIST", "MARSHAL"]);
const motoristOnly = requireAuth(["MOTORIST"]);
const adminOnly = requireAuth(["ADMIN"]);

const BILLING_UNIT_MINUTES = 30;
const BILLING_RATE_CENTS_PER_HOUR = 100;
const ACTIVE_STATUSES = ["ACTIVE", "PAID", "OVERDUE"] as const;
const uploadDir = path.resolve(process.cwd(), "uploads", "wallet-pop");
fs.mkdirSync(uploadDir, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || "").toLowerCase();
      const safeExt = ext && ext.length <= 10 ? ext : ".jpg";
      cb(null, `${Date.now()}-${Math.random().toString(36).slice(2, 10)}${safeExt}`);
    },
  }),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = file.mimetype.startsWith("image/") || file.mimetype === "application/pdf";
    if (!allowed) {
      cb(new Error("Only image or PDF uploads are allowed"));
      return;
    }
    cb(null, true);
  },
});

type WalletTopUpRequestStatus = "PENDING" | "APPROVED" | "REJECTED";
type WalletTopUpRequestPayload = {
  requestId: string;
  userId: string;
  amountCents: number;
  paidAt: string;
  paymentMethod: string;
  reference: string | null;
  notes: string | null;
  popUrl: string;
  status: WalletTopUpRequestStatus;
  reviewedAt: string | null;
  reviewedBy: string | null;
  reviewNote: string | null;
  createdAt: string;
};

function parseTopUpPayload(raw: string | null | undefined): WalletTopUpRequestPayload | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    if (!parsed.requestId || !parsed.userId || !parsed.amountCents || !parsed.popUrl) return null;
    return parsed as WalletTopUpRequestPayload;
  } catch {
    return null;
  }
}

function normalizeDurationMinutes(raw: number) {
  return Math.round(raw / BILLING_UNIT_MINUTES) * BILLING_UNIT_MINUTES;
}

function amountFromMinutes(durationMinutes: number) {
  return Math.round((durationMinutes / 60) * BILLING_RATE_CENTS_PER_HOUR);
}

walletRouter.get("/summary", authAny, async (req, res) => {
  const user = (req as any).user;
  if (!user?.id) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: { walletBalanceCents: true },
  });
  if (!dbUser) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  const activeSession = await prisma.parkingSession.findFirst({
    where: {
      userId: user.id,
      status: { in: [...ACTIVE_STATUSES] },
    },
    include: { zone: { select: { code: true, name: true } } },
    orderBy: { startedAt: "desc" },
  });

  let dueCents = 0;
  let dueMinutes = 0;
  if (activeSession) {
    const elapsed = Math.max(0, Math.floor((Date.now() - activeSession.startedAt.getTime()) / 60000));
    const remaining = activeSession.paidMinutes - elapsed;
    const overstayMinutes = remaining < 0 ? -remaining : 0;
    dueMinutes = overstayMinutes > 0 ? normalizeDurationMinutes(overstayMinutes) : 0;
    dueCents = dueMinutes > 0 ? amountFromMinutes(dueMinutes) : 0;
  }

  res.json({
    walletBalanceCents: dbUser.walletBalanceCents ?? 0,
    dueCents,
    dueMinutes,
    activeSession: activeSession
      ? {
          id: activeSession.id,
          plateNumber: activeSession.plateNumber,
          status: activeSession.status,
          startedAt: activeSession.startedAt,
          paidMinutes: activeSession.paidMinutes,
          zone: activeSession.zone,
        }
      : null,
  });
});

const historyQuery = z.object({
  take: z.coerce.number().int().min(1).max(100).default(20),
});

walletRouter.get("/history", authAny, async (req, res) => {
  const user = (req as any).user;
  if (!user?.id) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = historyQuery.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid query", details: parsed.error.flatten() });
    return;
  }
  const entries = await prisma.walletLedger.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: parsed.data.take,
  });
  res.json(entries);
});

walletRouter.get("/transactions", authAny, async (req, res) => {
  const user = (req as any).user;
  if (!user?.id) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = historyQuery.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid query", details: parsed.error.flatten() });
    return;
  }
  const take = parsed.data.take;

  const [sessionTransactions, walletEntries] = await Promise.all([
    prisma.transaction.findMany({
      where: { session: { userId: user.id } },
      include: {
        session: {
          select: {
            id: true,
            plateNumber: true,
            zone: { select: { code: true, name: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take,
    }),
    prisma.walletLedger.findMany({
      where: {
        userId: user.id,
        source: { not: "SESSION_TOPUP" },
      },
      orderBy: { createdAt: "desc" },
      take,
    }),
  ]);

  const txItems = sessionTransactions.map((tx) => ({
    id: tx.id,
    kind: "SESSION_PAYMENT",
    direction: "DEBIT",
    method: tx.gatewayRef?.startsWith("wallet:") ? "WALLET" : "STRIPE",
    status: tx.status,
    amountCents: tx.amountCents,
    createdAt: tx.createdAt,
    source: "SESSION_PAYMENT",
    reference: tx.gatewayRef,
    session: tx.session,
  }));

  const walletItems = walletEntries.map((entry) => ({
    id: entry.id,
    kind: "WALLET_ACTIVITY",
    direction: entry.type === "CREDIT" ? "CREDIT" : "DEBIT",
    method: entry.source === "STRIPE_TOPUP" ? "STRIPE" : "WALLET",
    status: "SUCCESS",
    amountCents: entry.amountCents,
    createdAt: entry.createdAt,
    source: entry.source,
    reference: entry.reference,
    session: null,
  }));

  const merged = [...txItems, ...walletItems]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, take);

  res.json(merged);
});

walletRouter.post("/topup-requests/upload-pop", motoristOnly, upload.single("file"), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: "Missing file" });
    return;
  }
  const relativeUrl = `/uploads/wallet-pop/${req.file.filename}`;
  const popUrl = `${req.protocol}://${req.get("host")}${relativeUrl}`;
  res.status(201).json({
    filename: req.file.filename,
    relativeUrl,
    popUrl,
  });
});

const createTopUpRequestBody = z.object({
  amountCents: z.number().int().min(100),
  paidAt: z.string().min(1),
  paymentMethod: z.string().min(2).max(40),
  reference: z.string().max(120).optional().nullable(),
  notes: z.string().max(600).optional().nullable(),
  popUrl: z.string().url(),
});

walletRouter.post("/topup-requests", motoristOnly, async (req, res) => {
  const user = (req as any).user;
  if (!user?.id) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = createTopUpRequestBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid body", details: parsed.error.flatten() });
    return;
  }

  const paidAt = new Date(parsed.data.paidAt);
  if (isNaN(paidAt.getTime())) {
    res.status(400).json({ error: "Invalid payment date" });
    return;
  }

  const payload: WalletTopUpRequestPayload = {
    requestId: `wtr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    userId: user.id,
    amountCents: parsed.data.amountCents,
    paidAt: paidAt.toISOString(),
    paymentMethod: parsed.data.paymentMethod.trim(),
    reference: parsed.data.reference?.trim() || null,
    notes: parsed.data.notes?.trim() || null,
    popUrl: parsed.data.popUrl.trim(),
    status: "PENDING",
    reviewedAt: null,
    reviewedBy: null,
    reviewNote: null,
    createdAt: new Date().toISOString(),
  };

  const record = await prisma.webhookLog.create({
    data: {
      source: "wallet_topup",
      event: "request",
      payload: JSON.stringify(payload),
      status: "PENDING",
      response: `user:${user.id}`,
    },
  });

  res.status(201).json({
    id: record.id,
    ...payload,
  });
});

walletRouter.get("/topup-requests", authAny, async (req, res) => {
  const user = (req as any).user;
  if (!user?.id) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const statusQuery = typeof req.query.status === "string" ? req.query.status.toUpperCase() : "";
  const statusFilter: WalletTopUpRequestStatus | "" =
    statusQuery === "PENDING" || statusQuery === "APPROVED" || statusQuery === "REJECTED"
      ? (statusQuery as WalletTopUpRequestStatus)
      : "";
  const limitRaw = Number(req.query.take ?? 100);
  const take = Number.isFinite(limitRaw) ? Math.min(200, Math.max(1, Math.floor(limitRaw))) : 100;
  const isAdmin = user.role?.code === "ADMIN";

  const logs = await prisma.webhookLog.findMany({
    where: {
      source: "wallet_topup",
      event: "request",
      ...(isAdmin ? {} : { response: { contains: `user:${user.id}` } }),
      ...(statusFilter ? { status: statusFilter } : {}),
    },
    orderBy: { createdAt: "desc" },
    take,
  });

  const items = logs
    .map((log) => {
      const payload = parseTopUpPayload(log.payload);
      if (!payload) return null;
      return {
        id: log.id,
        ...payload,
        status: (log.status || payload.status) as WalletTopUpRequestStatus,
        createdAt: log.createdAt,
      };
    })
    .filter((x): x is NonNullable<typeof x> => !!x);

  const userIds = [...new Set(items.map((i) => i.userId).filter(Boolean))];
  const users =
    userIds.length > 0
      ? await prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, email: true, name: true },
        })
      : [];
  const userById = new Map(users.map((u) => [u.id, u]));

  res.json(
    items.map((item) => ({
      ...item,
      user: userById.get(item.userId)
        ? {
            id: userById.get(item.userId)!.id,
            email: userById.get(item.userId)!.email,
            name: userById.get(item.userId)!.name,
          }
        : null,
    }))
  );
});

const reviewTopUpRequestBody = z.object({
  action: z.enum(["APPROVE", "REJECT"]),
  reviewNote: z.string().max(600).optional().nullable(),
});

walletRouter.patch("/topup-requests/:id/review", adminOnly, async (req, res) => {
  const user = (req as any).user;
  if (!user?.id) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = reviewTopUpRequestBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid body", details: parsed.error.flatten() });
    return;
  }

  const existing = await prisma.webhookLog.findUnique({
    where: { id: req.params.id },
  });
  if (!existing || existing.source !== "wallet_topup" || existing.event !== "request") {
    res.status(404).json({ error: "Top-up request not found" });
    return;
  }
  if (existing.status !== "PENDING") {
    res.status(409).json({ error: `Request already ${existing.status.toLowerCase()}` });
    return;
  }

  const payload = parseTopUpPayload(existing.payload);
  if (!payload) {
    res.status(400).json({ error: "Malformed request payload" });
    return;
  }

  const reviewStatus: WalletTopUpRequestStatus = parsed.data.action === "APPROVE" ? "APPROVED" : "REJECTED";
  const reviewNote = parsed.data.reviewNote?.trim() || null;
  const reviewedAt = new Date().toISOString();

  const nextPayload: WalletTopUpRequestPayload = {
    ...payload,
    status: reviewStatus,
    reviewedAt,
    reviewedBy: user.id,
    reviewNote,
  };

  const result = await prisma.$transaction(async (tx) => {
    const updated = await tx.webhookLog.updateMany({
      where: {
        id: req.params.id,
        status: "PENDING",
      },
      data: {
        status: reviewStatus,
        payload: JSON.stringify(nextPayload),
        response: `user:${payload.userId};reviewedBy:${user.id}`,
      },
    });
    if (updated.count === 0) {
      return { ok: false as const };
    }

    let balanceAfterCents: number | null = null;
    if (reviewStatus === "APPROVED") {
      const updatedUser = await tx.user.update({
        where: { id: payload.userId },
        data: { walletBalanceCents: { increment: payload.amountCents } },
        select: { walletBalanceCents: true },
      });
      balanceAfterCents = updatedUser.walletBalanceCents;
      await tx.walletLedger.create({
        data: {
          userId: payload.userId,
          type: "CREDIT",
          amountCents: payload.amountCents,
          balanceAfterCents: updatedUser.walletBalanceCents,
          source: "MANUAL_POP_TOPUP",
          reference: req.params.id,
          metadata: JSON.stringify({
            paymentMethod: payload.paymentMethod,
            paidAt: payload.paidAt,
            reference: payload.reference,
            popUrl: payload.popUrl,
            reviewedBy: user.id,
            reviewNote,
          }),
        },
      });
    }
    await tx.marshalAlert.create({
      data: {
        type: reviewStatus === "APPROVED" ? "WALLET_TOPUP_APPROVED" : "WALLET_TOPUP_REJECTED",
        userId: payload.userId,
        entityType: "wallet_topup_request",
        entityId: req.params.id,
        title: reviewStatus === "APPROVED" ? "Wallet top-up approved" : "Wallet top-up rejected",
        details:
          reviewStatus === "APPROVED"
            ? `Your POP top-up request for $${(payload.amountCents / 100).toFixed(2)} was approved and credited to your wallet.`
            : `Your POP top-up request for $${(payload.amountCents / 100).toFixed(2)} was rejected.${reviewNote ? ` Reason: ${reviewNote}` : ""}`,
      },
    });
    return { ok: true as const, balanceAfterCents };
  });

  if (!result.ok) {
    res.status(409).json({ error: "Request was already processed" });
    return;
  }

  await sendPushToUser({
    userId: payload.userId,
    title: reviewStatus === "APPROVED" ? "Top-up approved" : "Top-up rejected",
    body:
      reviewStatus === "APPROVED"
        ? `Your POP top-up of $${(payload.amountCents / 100).toFixed(2)} was approved and credited.`
        : `Your POP top-up of $${(payload.amountCents / 100).toFixed(2)} was rejected.`,
    data: {
      type: reviewStatus === "APPROVED" ? "WALLET_TOPUP_APPROVED" : "WALLET_TOPUP_REJECTED",
      requestId: req.params.id,
    },
  }).catch(() => {});

  res.json({
    id: req.params.id,
    ...nextPayload,
    balanceAfterCents: result.balanceAfterCents,
  });
});
