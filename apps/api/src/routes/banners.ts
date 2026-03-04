import { Router } from "express";
import { z } from "zod";
import multer from "multer";
import path from "node:path";
import fs from "node:fs";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { auditLog, getClientIp } from "../lib/audit.js";

export const bannersRouter = Router();
const authAny = requireAuth(["ADMIN", "MOTORIST", "MARSHAL"]);
const adminOnly = requireAuth(["ADMIN"]);
const uploadDir = path.resolve(process.cwd(), "uploads", "banners");
fs.mkdirSync(uploadDir, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || "").toLowerCase();
      const safeExt = ext && ext.length <= 8 ? ext : ".jpg";
      cb(null, `${Date.now()}-${Math.random().toString(36).slice(2, 10)}${safeExt}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!file.mimetype.startsWith("image/")) {
      cb(new Error("Only image uploads are allowed"));
      return;
    }
    cb(null, true);
  },
});

const bannerBody = z.object({
  title: z.string().max(120).optional().nullable(),
  imageUrl: z.string().url(),
  targetUrl: z.string().url().optional().nullable(),
  active: z.boolean().optional(),
  displayOrder: z.number().int().min(0).max(9999).optional(),
  startsAt: z.string().datetime().optional().nullable(),
  endsAt: z.string().datetime().optional().nullable(),
});

bannersRouter.post("/upload", adminOnly, upload.single("file"), async (req, res) => {
  const currentUser = (req as any).user;
  if (!req.file) {
    res.status(400).json({ error: "Missing file" });
    return;
  }
  const relativeUrl = `/uploads/banners/${req.file.filename}`;
  const absoluteUrl = `${req.protocol}://${req.get("host")}${relativeUrl}`;
  auditLog({
    action: "banner.upload",
    entityType: "banner_ad",
    entityId: req.file.filename,
    userId: currentUser?.id,
    details: relativeUrl,
    ip: getClientIp(req),
  });
  res.status(201).json({
    filename: req.file.filename,
    relativeUrl,
    imageUrl: absoluteUrl,
  });
});

bannersRouter.get("/", authAny, async (req, res) => {
  const user = (req as any).user;
  const includeAll = req.query.includeAll === "true" || req.query.includeAll === "1";
  const now = new Date();
  const isAdmin = user?.role?.code === "ADMIN";

  const banners = await prisma.bannerAd.findMany({
    where: isAdmin && includeAll
      ? undefined
      : {
          active: true,
          OR: [{ startsAt: null }, { startsAt: { lte: now } }],
          AND: [{ OR: [{ endsAt: null }, { endsAt: { gte: now } }] }],
        },
    orderBy: [{ displayOrder: "asc" }, { createdAt: "desc" }],
    take: 50,
  });
  res.json(banners);
});

bannersRouter.post("/", adminOnly, async (req, res) => {
  const parsed = bannerBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid body", details: parsed.error.flatten() });
    return;
  }
  const currentUser = (req as any).user;
  const d = parsed.data;
  const created = await prisma.bannerAd.create({
    data: {
      title: d.title ?? null,
      imageUrl: d.imageUrl,
      targetUrl: d.targetUrl ?? null,
      active: d.active ?? true,
      displayOrder: d.displayOrder ?? 0,
      startsAt: d.startsAt ? new Date(d.startsAt) : null,
      endsAt: d.endsAt ? new Date(d.endsAt) : null,
    },
  });
  auditLog({
    action: "banner.create",
    entityType: "banner_ad",
    entityId: created.id,
    userId: currentUser?.id,
    details: created.imageUrl,
    ip: getClientIp(req),
  });
  res.status(201).json(created);
});

bannersRouter.patch("/:id", adminOnly, async (req, res) => {
  const parsed = bannerBody.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid body", details: parsed.error.flatten() });
    return;
  }
  const currentUser = (req as any).user;
  const existing = await prisma.bannerAd.findUnique({ where: { id: req.params.id }, select: { id: true } });
  if (!existing) {
    res.status(404).json({ error: "Banner not found" });
    return;
  }
  const d = parsed.data;
  const updated = await prisma.bannerAd.update({
    where: { id: req.params.id },
    data: {
      ...(d.title !== undefined ? { title: d.title ?? null } : {}),
      ...(d.imageUrl !== undefined ? { imageUrl: d.imageUrl } : {}),
      ...(d.targetUrl !== undefined ? { targetUrl: d.targetUrl ?? null } : {}),
      ...(d.active !== undefined ? { active: d.active } : {}),
      ...(d.displayOrder !== undefined ? { displayOrder: d.displayOrder } : {}),
      ...(d.startsAt !== undefined ? { startsAt: d.startsAt ? new Date(d.startsAt) : null } : {}),
      ...(d.endsAt !== undefined ? { endsAt: d.endsAt ? new Date(d.endsAt) : null } : {}),
    },
  });
  auditLog({
    action: "banner.update",
    entityType: "banner_ad",
    entityId: updated.id,
    userId: currentUser?.id,
    details: updated.imageUrl,
    ip: getClientIp(req),
  });
  res.json(updated);
});

bannersRouter.delete("/:id", adminOnly, async (req, res) => {
  const currentUser = (req as any).user;
  const existing = await prisma.bannerAd.findUnique({ where: { id: req.params.id }, select: { id: true } });
  if (!existing) {
    res.status(404).json({ error: "Banner not found" });
    return;
  }
  await prisma.bannerAd.delete({ where: { id: req.params.id } });
  auditLog({
    action: "banner.delete",
    entityType: "banner_ad",
    entityId: req.params.id,
    userId: currentUser?.id,
    details: "deleted",
    ip: getClientIp(req),
  });
  res.status(204).send();
});
