import { Router } from "express";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { auditLog, getClientIp } from "../lib/audit.js";
import { env } from "../env.js";

export const usersRouter = Router();
const adminOnly = requireAuth(["ADMIN"]);

usersRouter.get("/", adminOnly, async (req, res) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  const where = q
    ? {
        OR: [
          { email: { contains: q } },
          { name: { contains: q } },
          { parkingSessions: { some: { plateNumber: { contains: q } } } },
        ],
      }
    : undefined;
  const users = await prisma.user.findMany({
    where,
    select: {
      id: true,
      email: true,
      name: true,
      suspended: true,
      walletBalanceCents: true,
      createdAt: true,
      role: { select: { id: true, code: true, name: true } },
    },
    orderBy: { email: "asc" },
  });
  res.json(users);
});

const createUserBody = z.object({
  email: z.string().email(),
  password: z
    .string()
    .min(8)
    .refine((pw) => /[A-Z]/.test(pw), { message: "Password must include an uppercase letter" })
    .refine((pw) => /\d/.test(pw), { message: "Password must include a number" })
    .refine((pw) => /[^A-Za-z0-9]/.test(pw), { message: "Password must include a special character" }),
  name: z.string().optional(),
  city: z.string().min(1).max(80).optional().nullable(),
  roleCode: z.enum(["ADMIN", "MOTORIST", "MARSHAL"]),
});

usersRouter.post("/", adminOnly, async (req, res) => {
  const parsed = createUserBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid body", details: parsed.error.flatten() });
    return;
  }
  const { email, password, name, city, roleCode } = parsed.data;
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    res.status(409).json({ error: "Email already registered" });
    return;
  }
  const role = await prisma.role.findUnique({ where: { code: roleCode } });
  if (!role) {
    res.status(400).json({ error: "Invalid role" });
    return;
  }
  const hashed = await bcrypt.hash(password, 10);
  const user = await prisma.user.create({
    data: { email, password: hashed, name: name ?? null, city: city?.trim() ? city.trim() : null, roleId: role.id },
    select: {
      id: true,
      email: true,
      name: true,
      city: true,
      suspended: true,
      walletBalanceCents: true,
      createdAt: true,
      role: { select: { code: true, name: true } },
    },
  });
  const admin = (req as any).user;
  auditLog({
    action: "user.create",
    entityType: "user",
    entityId: user.id,
    userId: admin?.id,
    details: email,
    ip: getClientIp(req),
  });
  res.status(201).json(user);
});

usersRouter.get("/:id", adminOnly, async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.params.id },
    select: {
      id: true,
      email: true,
      name: true,
      suspended: true,
      walletBalanceCents: true,
      createdAt: true,
      role: { select: { id: true, code: true, name: true } },
    },
  });
  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  res.json(user);
});

usersRouter.get("/:id/sessions", adminOnly, async (req, res) => {
  const sessions = await prisma.parkingSession.findMany({
    where: { userId: req.params.id },
    include: { zone: true },
    orderBy: { startedAt: "desc" },
    take: 200,
  });
  res.json(sessions);
});

usersRouter.get("/:id/transactions", adminOnly, async (req, res) => {
  const transactions = await prisma.transaction.findMany({
    where: { session: { userId: req.params.id } },
    include: { session: { include: { zone: true } } },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  res.json(transactions);
});

usersRouter.post("/:id/reset-password", adminOnly, async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
  await prisma.user.update({
    where: { id: user.id },
    data: { resetToken: token, resetTokenExpiresAt: expiresAt },
  });
  const resetLink = `${env.FRONTEND_URL}/reset-password?token=${token}`;
  const admin = (req as any).user;
  auditLog({
    action: "user.admin_reset_password",
    entityType: "user",
    entityId: user.id,
    userId: admin?.id,
    details: user.email,
    ip: getClientIp(req),
  });
  res.json({ ok: true, resetLink });
});

const updateUserBody = z.object({
  name: z.string().min(0).optional(),
  roleCode: z.enum(["ADMIN", "MOTORIST", "MARSHAL"]).optional(),
  city: z.string().min(1).max(80).optional().nullable(),
  suspended: z.boolean().optional(),
  walletBalanceCents: z.number().int().min(0).optional(),
});

usersRouter.patch("/:id", adminOnly, async (req, res) => {
  const parsed = updateUserBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid body", details: parsed.error.flatten() });
    return;
  }
  const { name, roleCode, suspended, city } = parsed.data;
  const { walletBalanceCents } = parsed.data;
  const data: {
    name?: string | null;
    roleId?: string;
    city?: string | null;
    suspended?: boolean;
    walletBalanceCents?: number;
  } = {};
  if (name !== undefined) data.name = name || null;
  if (city !== undefined) data.city = city?.trim() ? city.trim() : null;
  if (suspended !== undefined) data.suspended = suspended;
  if (walletBalanceCents !== undefined) data.walletBalanceCents = walletBalanceCents;
  if (roleCode !== undefined) {
    const role = await prisma.role.findUnique({ where: { code: roleCode } });
    if (!role) {
      res.status(400).json({ error: "Invalid role" });
      return;
    }
    data.roleId = role.id;
  }
  const user = await prisma.user
    .update({
      where: { id: req.params.id },
      data,
      select: {
        id: true,
        email: true,
        name: true,
        city: true,
        suspended: true,
        walletBalanceCents: true,
        role: { select: { code: true, name: true } },
      },
    })
    .catch(() => null);
  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  const admin = (req as any).user;
  auditLog({
    action: "user.update",
    entityType: "user",
    entityId: user.id,
    userId: admin?.id,
    details: JSON.stringify({ name, roleCode, suspended, walletBalanceCents }),
    ip: getClientIp(req),
  });
  res.json(user);
});
