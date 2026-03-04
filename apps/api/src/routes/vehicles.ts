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
  const vehicle = await prisma.vehicle.create({
    data: {
      userId: user.id,
      plateNumber,
      make: data.make.trim(),
      model: data.model.trim(),
      color: data.color.trim(),
      year: data.year ?? null,
      vehicleType: data.vehicleType,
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
  const updated = await prisma.vehicle.update({
    where: { id: current.id },
    data: {
      plateNumber,
      make: data.make.trim(),
      model: data.model.trim(),
      color: data.color.trim(),
      year: data.year ?? null,
      vehicleType: data.vehicleType,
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
