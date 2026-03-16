import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { normalizePlate, isValidPlate } from "../lib/plate.js";

export const vehiclesRouter = Router();
const adminOnly = requireAuth(["ADMIN"]);
const adminOrMotorist = requireAuth(["ADMIN", "MOTORIST"]);

const upsertVehicleBody = z.object({
  plateNumber: z.string().min(3).max(20),
  make: z.string().min(1).max(100),
  model: z.string().min(1).max(100),
  color: z.string().min(1).max(50),
  year: z.number().int().min(1900).max(2100).optional().nullable(),
  vehicleType: z.enum(["SEDAN", "SUV", "TRUCK", "BUS", "MOTORCYCLE"]),
  userId: z.string().min(1).optional(),
  complianceScore: z.number().int().min(0).max(100).optional(),
  riskLevel: z.enum(["LOW", "MEDIUM", "HIGH"]).optional(),
  averageParkingDuration: z.number().int().min(0).optional().nullable(),
  overstayFrequency: z.number().min(0).max(1).optional().nullable(),
  paymentReliability: z.number().min(0).max(1).optional().nullable(),
  repeatOffenderFlag: z.boolean().optional(),
  totalRevenueCents: z.number().int().min(0).optional(),
  outstandingBalanceCents: z.number().int().min(0).optional(),
  totalFinesCents: z.number().int().min(0).optional(),
  lastPaymentAt: z.string().datetime().optional().nullable(),
  deviceLastUsed: z.string().max(100).optional().nullable(),
  lastLoginAt: z.string().datetime().optional().nullable(),
  favoriteZoneId: z.string().min(1).optional().nullable(),
  plateRecognitionImage: z.string().max(500).optional().nullable(),
  insuranceVerified: z.boolean().optional(),
  pricingTier: z.string().max(50).optional().nullable(),
  corporateFleetId: z.string().max(100).optional().nullable(),
});

/**
 * GET /api/vehicles
 * Returns all vehicles with their plate numbers and details
 */
vehiclesRouter.get("/", adminOnly, async (req, res) => {
  try {
    const vehicles = await prisma.vehicle.findMany({
      select: {
        id: true,
        plateNumber: true,
        make: true,
        model: true,
        color: true,
        year: true,
        vehicleType: true,
        userId: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: {
        plateNumber: "asc",
      },
    });

    res.json(vehicles);
  } catch (error) {
    console.error("Error fetching vehicles:", error);
    res.status(500).json({ error: "Failed to fetch vehicles" });
  }
});

/**
 * GET /api/vehicles/me
 * Returns vehicles for current motorist/admin user
 */
vehiclesRouter.get("/me", adminOrMotorist, async (req, res) => {
  const user = (req as any).user;
  if (!user?.id) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const vehicles = await prisma.vehicle.findMany({
    where: { userId: user.id },
    select: {
      id: true,
      plateNumber: true,
      make: true,
      model: true,
      color: true,
      year: true,
      vehicleType: true,
      createdAt: true,
      updatedAt: true,
    },
    orderBy: { createdAt: "desc" },
  });
  res.json(vehicles);
});

/**
 * POST /api/vehicles
 * Create vehicle for current motorist/admin user
 */
vehiclesRouter.post("/", adminOrMotorist, async (req, res) => {
  const user = (req as any).user;
  if (!user?.id) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = upsertVehicleBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid body", details: parsed.error.flatten() });
    return;
  }
  const data = parsed.data;
  const isAdmin = user.role?.code === "ADMIN";
  const plateNumber = normalizePlate(data.plateNumber);
  if (!isValidPlate(plateNumber)) {
    res.status(400).json({ error: "Invalid plate number format" });
    return;
  }
  const existing = await prisma.vehicle.findUnique({ where: { plateNumber } });
  if (existing) {
    res.status(409).json({ error: "Vehicle with this plate already exists" });
    return;
  }
  let targetUserId = user.id;
  if (isAdmin && data.userId) {
    const owner = await prisma.user.findUnique({
      where: { id: data.userId },
      select: { id: true },
    });
    if (!owner) {
      res.status(400).json({ error: "Selected owner user not found" });
      return;
    }
    targetUserId = owner.id;
  }

  let favoriteZoneId: string | null | undefined = undefined;
  if (isAdmin && data.favoriteZoneId !== undefined) {
    if (!data.favoriteZoneId) {
      favoriteZoneId = null;
    } else {
      const zone = await prisma.zone.findUnique({
        where: { id: data.favoriteZoneId },
        select: { id: true },
      });
      if (!zone) {
        res.status(400).json({ error: "Selected favorite zone not found" });
        return;
      }
      favoriteZoneId = zone.id;
    }
  }

  const vehicle = await prisma.vehicle.create({
    data: {
      userId: targetUserId,
      plateNumber,
      make: data.make.trim(),
      model: data.model.trim(),
      color: data.color.trim(),
      year: data.year ?? null,
      vehicleType: data.vehicleType,
      complianceScore: isAdmin && data.complianceScore !== undefined ? data.complianceScore : undefined,
      riskLevel: isAdmin && data.riskLevel !== undefined ? data.riskLevel : undefined,
      averageParkingDuration:
        isAdmin && data.averageParkingDuration !== undefined ? data.averageParkingDuration : undefined,
      overstayFrequency: isAdmin && data.overstayFrequency !== undefined ? data.overstayFrequency : undefined,
      paymentReliability:
        isAdmin && data.paymentReliability !== undefined ? data.paymentReliability : undefined,
      repeatOffenderFlag:
        isAdmin && data.repeatOffenderFlag !== undefined ? data.repeatOffenderFlag : undefined,
      totalRevenueCents:
        isAdmin && data.totalRevenueCents !== undefined ? data.totalRevenueCents : undefined,
      outstandingBalanceCents:
        isAdmin && data.outstandingBalanceCents !== undefined ? data.outstandingBalanceCents : undefined,
      totalFinesCents: isAdmin && data.totalFinesCents !== undefined ? data.totalFinesCents : undefined,
      lastPaymentAt:
        isAdmin && data.lastPaymentAt !== undefined ? (data.lastPaymentAt ? new Date(data.lastPaymentAt) : null) : undefined,
      deviceLastUsed: isAdmin && data.deviceLastUsed !== undefined ? data.deviceLastUsed : undefined,
      lastLoginAt:
        isAdmin && data.lastLoginAt !== undefined ? (data.lastLoginAt ? new Date(data.lastLoginAt) : null) : undefined,
      favoriteZoneId: isAdmin ? favoriteZoneId : undefined,
      plateRecognitionImage:
        isAdmin && data.plateRecognitionImage !== undefined ? data.plateRecognitionImage : undefined,
      insuranceVerified:
        isAdmin && data.insuranceVerified !== undefined ? data.insuranceVerified : undefined,
      pricingTier: isAdmin && data.pricingTier !== undefined ? data.pricingTier : undefined,
      corporateFleetId:
        isAdmin && data.corporateFleetId !== undefined ? data.corporateFleetId : undefined,
    },
    select: {
      id: true,
      plateNumber: true,
      make: true,
      model: true,
      color: true,
      year: true,
      vehicleType: true,
      createdAt: true,
      updatedAt: true,
    },
  });
  res.status(201).json(vehicle);
});

/**
 * PATCH /api/vehicles/:id
 * Update user's own vehicle
 */
vehiclesRouter.patch("/:id", adminOrMotorist, async (req, res) => {
  const user = (req as any).user;
  if (!user?.id) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = upsertVehicleBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid body", details: parsed.error.flatten() });
    return;
  }
  const current = await prisma.vehicle.findUnique({ where: { id: req.params.id } });
  if (!current) {
    res.status(404).json({ error: "Vehicle not found" });
    return;
  }
  if (user.role?.code === "MOTORIST" && current.userId !== user.id) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  const data = parsed.data;
  const isAdmin = user.role?.code === "ADMIN";
  const plateNumber = normalizePlate(data.plateNumber);
  if (!isValidPlate(plateNumber)) {
    res.status(400).json({ error: "Invalid plate number format" });
    return;
  }
  const duplicate = await prisma.vehicle.findFirst({
    where: { plateNumber, id: { not: current.id } },
    select: { id: true },
  });
  if (duplicate) {
    res.status(409).json({ error: "Vehicle with this plate already exists" });
    return;
  }
  let favoriteZoneId: string | null | undefined = undefined;
  if (isAdmin && data.favoriteZoneId !== undefined) {
    if (!data.favoriteZoneId) {
      favoriteZoneId = null;
    } else {
      const zone = await prisma.zone.findUnique({
        where: { id: data.favoriteZoneId },
        select: { id: true },
      });
      if (!zone) {
        res.status(400).json({ error: "Selected favorite zone not found" });
        return;
      }
      favoriteZoneId = zone.id;
    }
  }

  let targetUserId: string | undefined = undefined;
  if (isAdmin && data.userId) {
    const owner = await prisma.user.findUnique({
      where: { id: data.userId },
      select: { id: true },
    });
    if (!owner) {
      res.status(400).json({ error: "Selected owner user not found" });
      return;
    }
    targetUserId = owner.id;
  }

  const updated = await prisma.vehicle.update({
    where: { id: current.id },
    data: {
      userId: targetUserId,
      plateNumber,
      make: data.make.trim(),
      model: data.model.trim(),
      color: data.color.trim(),
      year: data.year ?? null,
      vehicleType: data.vehicleType,
      complianceScore: isAdmin && data.complianceScore !== undefined ? data.complianceScore : undefined,
      riskLevel: isAdmin && data.riskLevel !== undefined ? data.riskLevel : undefined,
      averageParkingDuration:
        isAdmin && data.averageParkingDuration !== undefined ? data.averageParkingDuration : undefined,
      overstayFrequency: isAdmin && data.overstayFrequency !== undefined ? data.overstayFrequency : undefined,
      paymentReliability:
        isAdmin && data.paymentReliability !== undefined ? data.paymentReliability : undefined,
      repeatOffenderFlag:
        isAdmin && data.repeatOffenderFlag !== undefined ? data.repeatOffenderFlag : undefined,
      totalRevenueCents:
        isAdmin && data.totalRevenueCents !== undefined ? data.totalRevenueCents : undefined,
      outstandingBalanceCents:
        isAdmin && data.outstandingBalanceCents !== undefined ? data.outstandingBalanceCents : undefined,
      totalFinesCents: isAdmin && data.totalFinesCents !== undefined ? data.totalFinesCents : undefined,
      lastPaymentAt:
        isAdmin && data.lastPaymentAt !== undefined ? (data.lastPaymentAt ? new Date(data.lastPaymentAt) : null) : undefined,
      deviceLastUsed: isAdmin && data.deviceLastUsed !== undefined ? data.deviceLastUsed : undefined,
      lastLoginAt:
        isAdmin && data.lastLoginAt !== undefined ? (data.lastLoginAt ? new Date(data.lastLoginAt) : null) : undefined,
      favoriteZoneId: isAdmin ? favoriteZoneId : undefined,
      plateRecognitionImage:
        isAdmin && data.plateRecognitionImage !== undefined ? data.plateRecognitionImage : undefined,
      insuranceVerified:
        isAdmin && data.insuranceVerified !== undefined ? data.insuranceVerified : undefined,
      pricingTier: isAdmin && data.pricingTier !== undefined ? data.pricingTier : undefined,
      corporateFleetId:
        isAdmin && data.corporateFleetId !== undefined ? data.corporateFleetId : undefined,
    },
    select: {
      id: true,
      plateNumber: true,
      make: true,
      model: true,
      color: true,
      year: true,
      vehicleType: true,
      createdAt: true,
      updatedAt: true,
    },
  });
  res.json(updated);
});

/**
 * DELETE /api/vehicles/:id
 * Delete user's own vehicle
 */
vehiclesRouter.delete("/:id", adminOrMotorist, async (req, res) => {
  const user = (req as any).user;
  if (!user?.id) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const current = await prisma.vehicle.findUnique({ where: { id: req.params.id } });
  if (!current) {
    res.status(404).json({ error: "Vehicle not found" });
    return;
  }
  if (user.role?.code === "MOTORIST" && current.userId !== user.id) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  await prisma.vehicle.delete({ where: { id: current.id } });
  res.json({ ok: true });
});

export default vehiclesRouter;
