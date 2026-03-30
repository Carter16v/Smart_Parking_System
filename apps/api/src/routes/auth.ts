import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { auditLog, getClientIp } from "../lib/audit.js";
import { getJwtSecret } from "../lib/jwt-secret.js";
import { env } from "../env.js";

export const authRouter = Router();

function isStrongPassword(pw: string): boolean {
  if (pw.length < 8) return false;
  const hasUpper = /[A-Z]/.test(pw);
  const hasNumber = /\d/.test(pw);
  const hasSpecial = /[^A-Za-z0-9]/.test(pw);
  return hasUpper && hasNumber && hasSpecial;
}

const strongPasswordSchema = z
  .string()
  .min(8)
  .refine((pw) => isStrongPassword(pw), {
    message: "Password must be at least 8 characters and include an uppercase letter, a number, and a special character.",
  });

const loginBody = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  deviceId: z.string().max(100).optional().nullable(),
});

const refreshBody = z.object({
  refreshToken: z.string().min(20),
  deviceId: z.string().max(100).optional().nullable(),
});

function getAccessExpiry(userRoleCode: string) {
  if (userRoleCode === "MARSHAL") return { jwt: "15m" as const, seconds: 15 * 60 };
  return { jwt: "7d" as const, seconds: 7 * 24 * 60 * 60 };
}

function signAccessToken(user: { id: string; email: string; role: { code: string } }) {
  const expiry = getAccessExpiry(user.role.code);
  const token = jwt.sign(
    { userId: user.id, email: user.email, roleCode: user.role.code },
    getJwtSecret(),
    { expiresIn: expiry.jwt }
  );
  return { token, expiresIn: expiry.seconds };
}

async function createRefreshToken(userId: string, deviceId?: string | null) {
  const refreshToken = crypto.randomBytes(48).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(refreshToken).digest("hex");
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  await prisma.refreshToken.create({
    data: {
      userId,
      tokenHash,
      deviceId: deviceId ?? null,
      expiresAt,
    },
  });
  return refreshToken;
}

authRouter.post("/login", async (req, res) => {
  const parsed = loginBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid body", details: parsed.error.flatten() });
    return;
  }
  const { email, password, deviceId } = parsed.data;
  const user = await prisma.user.findUnique({
    where: { email },
    include: { role: true },
  });
  if (!user || !(await bcrypt.compare(password, user.password))) {
    auditLog({
      action: "auth.login_failed",
      details: `invalid_credentials:${email}`,
      ip: getClientIp(req),
    });
    res.status(401).json({ error: "Invalid email or password" });
    return;
  }
  if (user.suspended) {
    auditLog({
      action: "auth.login_failed",
      entityType: "user",
      entityId: user.id,
      details: `suspended:${email}`,
      ip: getClientIp(req),
    });
    res.status(403).json({ error: "Account is suspended" });
    return;
  }
  const { token, expiresIn } = signAccessToken(user);
  await prisma.refreshToken.updateMany({
    where: { userId: user.id, deviceId: deviceId ?? null, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  const refreshToken = await createRefreshToken(user.id, deviceId);
  auditLog({
    action: "auth.login",
    entityType: "user",
    entityId: user.id,
    userId: user.id,
    details: deviceId ? `${user.email}|device:${deviceId}` : user.email,
    ip: getClientIp(req),
  });
  res.json({
    token,
    refreshToken,
    expiresIn,
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role.code,
      walletBalanceCents: user.walletBalanceCents ?? 0,
    },
  });
});

authRouter.post("/refresh", async (req, res) => {
  const parsed = refreshBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid body", details: parsed.error.flatten() });
    return;
  }
  const { refreshToken, deviceId } = parsed.data;
  const tokenHash = crypto.createHash("sha256").update(refreshToken).digest("hex");
  const tokenRow = await prisma.refreshToken.findUnique({
    where: { tokenHash },
    include: { user: { include: { role: true } } },
  });
  if (!tokenRow || tokenRow.revokedAt || tokenRow.expiresAt <= new Date()) {
    res.status(401).json({ error: "Invalid refresh token" });
    return;
  }
  if (deviceId && tokenRow.deviceId && tokenRow.deviceId !== deviceId) {
    res.status(401).json({ error: "Refresh token does not match device" });
    return;
  }
  const user = tokenRow.user;
  if (!user || user.suspended) {
    res.status(401).json({ error: "User not found or suspended" });
    return;
  }
  await prisma.refreshToken.update({
    where: { id: tokenRow.id },
    data: { revokedAt: new Date() },
  });
  const newRefreshToken = await createRefreshToken(user.id, tokenRow.deviceId ?? deviceId ?? null);
  const signed = signAccessToken(user);
  res.json({ token: signed.token, refreshToken: newRefreshToken, expiresIn: signed.expiresIn });
});

const logoutBody = z.object({
  refreshToken: z.string().min(20),
});

authRouter.post("/logout", async (req, res) => {
  const parsed = logoutBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid body", details: parsed.error.flatten() });
    return;
  }
  const tokenHash = crypto.createHash("sha256").update(parsed.data.refreshToken).digest("hex");
  await prisma.refreshToken.updateMany({
    where: { tokenHash, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  res.json({ ok: true });
});

authRouter.get("/me", requireAuth(), (req, res) => {
  const user = (req as any).user;
  res.json({
    id: user.id,
    email: user.email,
    name: user.name,
    phone: user.phone ?? null,
    city: user.city ?? null,
    role: user.role.code,
    walletBalanceCents: user.walletBalanceCents ?? 0,
  });
});

const updateMeBody = z.object({
  name: z.string().min(1).max(120).optional().nullable(),
  phone: z.string().min(5).max(20).optional().nullable(),
  city: z.string().min(1).max(80).optional().nullable(),
});

authRouter.patch("/me", requireAuth(), async (req, res) => {
  const parsed = updateMeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid body", details: parsed.error.flatten() });
    return;
  }
  const currentUser = (req as any).user;
  const d = parsed.data;
  const updated = await prisma.user.update({
    where: { id: currentUser.id },
    data: {
      ...(d.name !== undefined ? { name: d.name?.trim() ? d.name.trim() : null } : {}),
      ...(d.phone !== undefined ? { phone: d.phone?.trim() ? d.phone.trim() : null } : {}),
      ...(d.city !== undefined ? { city: d.city?.trim() ? d.city.trim() : null } : {}),
    },
    include: { role: true },
  });
  res.json({
    id: updated.id,
    email: updated.email,
    name: updated.name,
    phone: updated.phone,
    city: updated.city ?? null,
    role: updated.role.code,
    walletBalanceCents: updated.walletBalanceCents ?? 0,
  });
});

const registerBody = z.object({
  email: z.string().email(),
  password: strongPasswordSchema,
  name: z.string().optional(),
  roleCode: z.enum(["ADMIN", "MOTORIST", "MARSHAL"]),
});

authRouter.post("/register", async (req, res) => {
  const parsed = registerBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid body", details: parsed.error.flatten() });
    return;
  }
  const { email, password, name, roleCode } = parsed.data;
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
    data: { email, password: hashed, name: name ?? null, roleId: role.id },
    include: { role: true },
  });
  const signed = signAccessToken(user);
  const refreshToken = await createRefreshToken(user.id, null);
  res.status(201).json({
    token: signed.token,
    refreshToken,
    expiresIn: signed.expiresIn,
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role.code,
      walletBalanceCents: user.walletBalanceCents ?? 0,
    },
  });
});

const forgotPasswordBody = z.object({ email: z.string().email() });
authRouter.post("/forgot-password", async (req, res) => {
  const parsed = forgotPasswordBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid body", details: parsed.error.flatten() });
    return;
  }
  const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
  if (!user) {
    res.json({ ok: true });
    return;
  }
  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
  await prisma.user.update({
    where: { id: user.id },
    data: { resetToken: token, resetTokenExpiresAt: expiresAt },
  });
  auditLog({
    action: "auth.forgot_password",
    entityType: "user",
    entityId: user.id,
    details: user.email,
    ip: getClientIp(req),
  });
  const resetLink = `${env.FRONTEND_URL}/reset-password?token=${token}`;
  if (process.env.NODE_ENV === "development") {
    res.json({ ok: true, resetLink });
    return;
  }
  res.json({ ok: true });
});

const resetPasswordBody = z.object({
  token: z.string().min(1),
  newPassword: strongPasswordSchema,
});
authRouter.post("/reset-password", async (req, res) => {
  const parsed = resetPasswordBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid body", details: parsed.error.flatten() });
    return;
  }
  const user = await prisma.user.findFirst({
    where: {
      resetToken: parsed.data.token,
      resetTokenExpiresAt: { gt: new Date() },
    },
  });
  if (!user) {
    res.status(400).json({ error: "Invalid or expired reset link" });
    return;
  }
  const hashed = await bcrypt.hash(parsed.data.newPassword, 10);
  await prisma.user.update({
    where: { id: user.id },
    data: { password: hashed, resetToken: null, resetTokenExpiresAt: null },
  });
  auditLog({
    action: "auth.reset_password",
    entityType: "user",
    entityId: user.id,
    details: user.email,
    ip: getClientIp(req),
  });
  res.json({ ok: true });
});
