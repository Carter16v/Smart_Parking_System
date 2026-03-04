import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { normalizePlate, isValidPlate } from "../lib/plate.js";

export const platesRouter = Router();
const adminOrMarshal = requireAuth(["ADMIN", "MARSHAL"]);

/**
 * GET /api/plates
 * Returns all vehicles (plates) with their registration information and parking session stats.
 */
platesRouter.get("/", adminOrMarshal, async (req, res) => {
  const search =
    typeof req.query.search === "string" && req.query.search.trim()
      ? req.query.search.trim().toLowerCase()
      : null;

  const statusFilter = typeof req.query.status === "string" ? req.query.status : null;
  const zoneFilter = typeof req.query.zone === "string" ? req.query.zone : null;

  // Get all vehicles with their user information
  let vehicles = await prisma.vehicle.findMany({
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          suspended: true,
        }
      },
      favoriteZone: {
        select: {
          id: true,
          name: true,
          code: true,
        }
      }
    },
    orderBy: { createdAt: "desc" }
  });

  // Apply search filter
  if (search) {
    vehicles = vehicles.filter((v) => 
      v.plateNumber.toLowerCase().includes(search) ||
      v.make.toLowerCase().includes(search) ||
      v.model.toLowerCase().includes(search) ||
      v.user?.name?.toLowerCase().includes(search)
    );
  }

  const plateNumbers = vehicles.map((v) => v.plateNumber);
  
  // Get parking session statistics for all vehicles
  const sessionStats = await prisma.parkingSession.groupBy({
    by: ["plateNumber"],
    _count: { id: true },
    _min: { startedAt: true },
    _max: { startedAt: true },
    where: plateNumbers.length > 0 ? { plateNumber: { in: plateNumbers } } : undefined,
  });

  const statsByPlate = new Map();
  for (const stat of sessionStats) {
    statsByPlate.set(stat.plateNumber, {
      sessionCount: stat._count.id,
      firstSeenAt: stat._min.startedAt,
      lastSeenAt: stat._max.startedAt,
    });
  }

  // Get latest session info for status and zone
  const latestSessions = await prisma.parkingSession.findMany({
    where: plateNumbers.length > 0 ? { plateNumber: { in: plateNumbers } } : undefined,
    orderBy: { startedAt: "desc" },
    select: { 
      plateNumber: true, 
      status: true, 
      zone: { select: { code: true } } 
    },
  });

  const lastByPlate = new Map<string, { zoneCode: string; status: string }>();
  for (const s of latestSessions) {
    if (!lastByPlate.has(s.plateNumber)) {
      lastByPlate.set(s.plateNumber, {
        zoneCode: s.zone?.code ?? "",
        status: s.status,
      });
    }
  }

  // Build the result
  let result = vehicles.map((vehicle) => {
    const stats = statsByPlate.get(vehicle.plateNumber);
    const last = lastByPlate.get(vehicle.plateNumber);
    
    return {
      plateNumber: vehicle.plateNumber,
      sessionCount: stats?.sessionCount ?? 0,
      firstSeenAt: stats?.firstSeenAt,
      lastSeenAt: stats?.lastSeenAt,
      lastZoneCode: last?.zoneCode ?? null,
      lastStatus: last?.status ?? null,
      vehicleInfo: {
        id: vehicle.id,
        make: vehicle.make,
        model: vehicle.model,
        color: vehicle.color,
        year: vehicle.year,
        vehicleType: vehicle.vehicleType,
        complianceScore: vehicle.complianceScore,
        riskLevel: vehicle.riskLevel,
        user: vehicle.user,
        favoriteZone: vehicle.favoriteZone,
      },
    };
  });

  // Apply status filter
  if (statusFilter && statusFilter !== "all") {
    result = result.filter((p) => p.lastStatus === statusFilter);
  }

  // Apply zone filter
  if (zoneFilter && zoneFilter !== "all") {
    result = result.filter((p) => p.lastZoneCode === zoneFilter);
  }

  result.sort((a, b) => (b.lastSeenAt?.getTime() ?? 0) - (a.lastSeenAt?.getTime() ?? 0));

  res.json(result);
});

/**
 * GET /api/plates/:plateNumber
 * Returns detailed information about a specific plate including vehicle details, user info, and comprehensive analytics.
 */
platesRouter.get("/:plateNumber", adminOrMarshal, async (req, res) => {
  const { plateNumber } = req.params;
  const normalizedPlate = normalizePlate(plateNumber);
  if (!isValidPlate(normalizedPlate)) {
    res.status(400).json({ error: "Invalid plate number format" });
    return;
  }

  // Get vehicle information
  const vehicle = await prisma.vehicle.findUnique({
    where: { plateNumber: normalizedPlate },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          suspended: true,
          createdAt: true,
        }
      },
      favoriteZone: {
        select: {
          id: true,
          name: true,
          code: true,
        }
      }
    }
  });

  if (!vehicle) {
    res.status(404).json({ error: "Plate not found" });
    return;
  }

  // Get parking sessions for this plate
  const sessions = await prisma.parkingSession.findMany({
    where: { plateNumber: normalizedPlate },
    include: {
      zone: {
        select: {
          id: true,
          name: true,
          code: true,
          ratePerMin: true,
        }
      },
      violations: {
        include: {
          session: {
            select: {
              id: true,
              startedAt: true,
              zone: { select: { code: true } }
            }
          }
        }
      },
      transactions: {
        select: {
          id: true,
          amountCents: true,
          status: true,
          createdAt: true,
        }
      }
    },
    orderBy: { startedAt: "desc" }
  });

  // Get current active session
  const activeSession = sessions.find(s => s.status === "ACTIVE");

  // Calculate analytics
  const totalSessions = sessions.length;
  const totalViolations = sessions.reduce((sum, s) => sum + s.violations.length, 0);
  const totalPaid = sessions.reduce((sum, s) => sum + (s.amountPaidCents || 0), 0);
  const totalTransactions = sessions.reduce((sum, s) => sum + s.transactions.length, 0);

  // Get violation history
  const violationHistory = await prisma.violation.findMany({
    where: {
      session: {
        plateNumber: normalizedPlate
      }
    },
    include: {
      session: {
        select: {
          id: true,
          startedAt: true,
          zone: { select: { code: true } }
        }
      }
    },
    orderBy: { notedAt: "desc" }
  });

  // Get payment history
  const paymentHistory = await prisma.transaction.findMany({
    where: {
      session: {
        plateNumber: normalizedPlate
      }
    },
    include: {
      session: {
        select: {
          id: true,
          startedAt: true,
          zone: { select: { code: true } }
        }
      }
    },
    orderBy: { createdAt: "desc" },
    take: 20
  });

  // Calculate compliance metrics
  const paidSessions = sessions.filter(s => s.status === "PAID").length;
  const violationSessions = sessions.filter(s => s.violations.length > 0).length;
  const complianceRate = totalSessions > 0 ? Math.round((paidSessions / totalSessions) * 100) : 100;
  const violationRate = totalSessions > 0 ? Math.round((violationSessions / totalSessions) * 100) : 0;

  const response = {
    plateNumber: normalizedPlate,
    vehicle: {
      id: vehicle.id,
      make: vehicle.make,
      model: vehicle.model,
      color: vehicle.color,
      year: vehicle.year,
      vehicleType: vehicle.vehicleType,
      complianceScore: vehicle.complianceScore,
      riskLevel: vehicle.riskLevel,
      averageParkingDuration: vehicle.averageParkingDuration,
      overstayFrequency: vehicle.overstayFrequency,
      paymentReliability: vehicle.paymentReliability,
      repeatOffenderFlag: vehicle.repeatOffenderFlag,
      totalRevenueCents: vehicle.totalRevenueCents,
      outstandingBalanceCents: vehicle.outstandingBalanceCents,
      totalFinesCents: vehicle.totalFinesCents,
      lastPaymentAt: vehicle.lastPaymentAt,
      deviceLastUsed: vehicle.deviceLastUsed,
      lastLoginAt: vehicle.lastLoginAt,
      favoriteZone: vehicle.favoriteZone,
      plateRecognitionImage: vehicle.plateRecognitionImage,
      insuranceVerified: vehicle.insuranceVerified,
      pricingTier: vehicle.pricingTier,
      corporateFleetId: vehicle.corporateFleetId,
      createdAt: vehicle.createdAt,
      updatedAt: vehicle.updatedAt,
    },
    user: vehicle.user,
    analytics: {
      totalSessions,
      totalViolations,
      totalPaid,
      totalTransactions,
      complianceRate,
      violationRate,
      activeSession: activeSession ? {
        id: activeSession.id,
        zone: activeSession.zone,
        startedAt: activeSession.startedAt,
        status: activeSession.status,
        paidMinutes: activeSession.paidMinutes,
        amountPaidCents: activeSession.amountPaidCents,
      } : null,
    },
    violationHistory,
    paymentHistory,
    recentSessions: sessions.slice(0, 10), // Last 10 sessions
  };

  res.json(response);
});
