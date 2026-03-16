import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { env } from "../env.js";
import {
  computeFeatures,
  predictCongestion,
  recommendZones,
  type PredictionConfig,
} from "../lib/prediction.js";

export const guidanceRouter = Router();
const motoristOrAdmin = requireAuth(["MOTORIST", "ADMIN"]);

type Availability = "Available" | "Limited" | "Almost Full" | "Full";

const TREND_WINDOW_MS = 30 * 60 * 1000; // 30 minutes
const DUMMY_BASE_LAT = -17.8252; // Harare fallback
const DUMMY_BASE_LNG = 31.0335;  // Harare fallback
const TRAFFIC_WEIGHT = 0.25;
const TRAFFIC_TIMEOUT_MS = 4500;
type TrafficMode = "auto" | "live" | "heuristic";
type PredictionSource = "heuristic" | "ml";

type MlZoneInput = {
  zoneId: string;
  zoneCode: string;
  zoneName: string;
  capacity: number;
  activeSessions: number;
  recentStarts: number;
  recentEnds: number;
  occupancyPercent: number;
  trafficIndex: number;
  baseRatePerMin: number;
  peakMultiplier?: number | null;
};

type MlZonePrediction = {
  zoneId: string;
  occupancyForecastPercent?: number;
  congestionScore?: number;
  confidenceScore?: number;
  demandClass?: "low" | "medium" | "high" | "critical";
  likelyToFillInMinutes?: number | null;
  suggestedRatePerMin?: number;
  recommendationScore?: number;
  recommendationReason?: string;
};

type MlGuidanceResponse = {
  modelVersion?: string;
  predictorUsed?: string;
  predictions?: MlZonePrediction[];
};

function fallbackCoordinates(index: number, latitude: unknown, longitude: unknown) {
  if (latitude != null && longitude != null) {
    return {
      latitude: String(latitude),
      longitude: String(longitude),
    };
  }
  const latOffset = 0.003 * (index % 4);
  const lngOffset = 0.003 * Math.floor(index / 4);
  return {
    latitude: (DUMMY_BASE_LAT + latOffset).toFixed(6),
    longitude: (DUMMY_BASE_LNG + lngOffset).toFixed(6),
  };
}

function clampTraffic(value: number) {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function hashToUnit(input: string) {
  let h = 0;
  for (let i = 0; i < input.length; i += 1) {
    h = (h * 31 + input.charCodeAt(i)) >>> 0;
  }
  return (h % 1000) / 1000;
}

function rushHourBoost(hour: number) {
  if ((hour >= 7 && hour <= 9) || (hour >= 16 && hour <= 18)) return 18;
  if ((hour >= 6 && hour < 7) || (hour > 18 && hour <= 20)) return 10;
  return 0;
}

function estimateTrafficIndex(params: {
  zoneId: string;
  zoneCode: string;
  occupancyPercent: number;
  latitude: number;
  longitude: number;
  at: Date;
}) {
  const hour = params.at.getHours();
  const baseSeed = hashToUnit(`${params.zoneId}:${params.zoneCode}`);
  const seedComponent = baseSeed * 22;
  const centrality =
    (1 - Math.min(1, Math.abs(params.latitude + 19.0154) / 5)) * 8 +
    (1 - Math.min(1, Math.abs(params.longitude - 29.1549) / 6)) * 8;
  const occupancyComponent = params.occupancyPercent * 0.45;
  const trafficIndex = clampTraffic(
    20 + seedComponent + centrality + occupancyComponent + rushHourBoost(hour)
  );
  const delayPct = clampTraffic(trafficIndex * 0.65);
  const estimatedSpeedKph = Math.max(12, Math.round(70 - trafficIndex * 0.5));
  return {
    trafficIndex,
    delayPct,
    estimatedSpeedKph,
    source: "heuristic-placeholder-v1",
  };
}

type LiveTraffic = {
  trafficIndex: number;
  delayPct: number;
  estimatedSpeedKph: number;
  source: string;
};

async function fetchTomTomTraffic(latitude: number, longitude: number): Promise<LiveTraffic | null> {
  if (!env.TOMTOM_API_KEY) return null;
  const url = new URL(env.TOMTOM_FLOW_BASE_URL);
  url.searchParams.set("point", `${latitude},${longitude}`);
  url.searchParams.set("unit", "KMPH");
  url.searchParams.set("key", env.TOMTOM_API_KEY);

  const ac = new AbortController();
  const timeout = setTimeout(() => ac.abort(), TRAFFIC_TIMEOUT_MS);
  try {
    const response = await fetch(url.toString(), { signal: ac.signal });
    if (!response.ok) return null;
    const payload = (await response.json()) as {
      flowSegmentData?: {
        currentSpeed?: number;
        freeFlowSpeed?: number;
        currentTravelTime?: number;
        freeFlowTravelTime?: number;
      };
    };
    const flow = payload.flowSegmentData;
    if (!flow) return null;

    const currentSpeed = Number(flow.currentSpeed ?? 0);
    const freeFlowSpeed = Number(flow.freeFlowSpeed ?? 0);
    const currentTravelTime = Number(flow.currentTravelTime ?? 0);
    const freeFlowTravelTime = Number(flow.freeFlowTravelTime ?? 0);
    if (!Number.isFinite(currentSpeed) || !Number.isFinite(freeFlowSpeed) || freeFlowSpeed <= 0) {
      return null;
    }

    const speedDropPct = Math.max(0, Math.min(100, ((freeFlowSpeed - currentSpeed) / freeFlowSpeed) * 100));
    const delayPctRaw =
      Number.isFinite(currentTravelTime) &&
      Number.isFinite(freeFlowTravelTime) &&
      currentTravelTime > 0 &&
      freeFlowTravelTime > 0
        ? ((currentTravelTime - freeFlowTravelTime) / freeFlowTravelTime) * 100
        : speedDropPct;
    const delayPct = Math.max(0, Math.min(100, Math.round(delayPctRaw)));
    const trafficIndex = Math.max(0, Math.min(100, Math.round(speedDropPct * 0.6 + delayPct * 0.4)));
    return {
      trafficIndex,
      delayPct,
      estimatedSpeedKph: Math.max(0, Math.round(currentSpeed)),
      source: "tomtom-flow-v4",
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function loadTrafficMode(): Promise<TrafficMode> {
  const row = await prisma.systemConfig.findUnique({
    where: { key: "traffic_source_mode" },
    select: { value: true },
  });
  const value = (row?.value ?? "auto").trim().toLowerCase();
  if (value === "live" || value === "heuristic" || value === "auto") return value;
  return "auto";
}

function getAvailability(pct: number, override: string | null | undefined): Availability {
  if (override && ["Available", "Limited", "Almost Full", "Full"].includes(override))
    return override as Availability;
  return pct < 25 ? "Available" : pct < 50 ? "Limited" : pct < 75 ? "Almost Full" : "Full";
}

async function loadPredictionConfig(): Promise<PredictionConfig> {
  const rows = await prisma.systemConfig.findMany({
    where: {
      key: {
        in: [
          "demand_weighting",
          "prediction_threshold",
          "peak_pricing_enabled",
          "simulation_event_factor",
          "simulation_weather_factor",
        ],
      },
    },
  });
  const byKey = new Map(rows.map((r) => [r.key, r.value]));
  const demandWeighting = Number(byKey.get("demand_weighting") ?? "1");
  const predictionThreshold = Number(byKey.get("prediction_threshold") ?? "60");
  const eventFactor = Number(byKey.get("simulation_event_factor") ?? "1");
  const weatherFactor = Number(byKey.get("simulation_weather_factor") ?? "1");
  const peakPricingEnabled = (byKey.get("peak_pricing_enabled") ?? "true") !== "false";
  return {
    demandWeighting: Number.isFinite(demandWeighting) ? demandWeighting : 1,
    predictionThreshold: Number.isFinite(predictionThreshold) ? predictionThreshold : 60,
    eventFactor: Number.isFinite(eventFactor) ? eventFactor : 1,
    weatherFactor: Number.isFinite(weatherFactor) ? weatherFactor : 1,
    peakPricingEnabled,
  };
}

async function fetchMlPredictions(
  zones: MlZoneInput[],
  config: PredictionConfig
): Promise<{ byZoneId: Map<string, MlZonePrediction>; modelVersion: string | null } | null> {
  if (!env.ML_GUIDANCE_ENABLED || !env.ML_GUIDANCE_URL || zones.length === 0) {
    return null;
  }

  const ac = new AbortController();
  const timeout = setTimeout(() => ac.abort(), env.ML_GUIDANCE_TIMEOUT_MS);
  try {
    const url = new URL("/predict/zone-demand", env.ML_GUIDANCE_URL).toString();
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ zones, config }),
      signal: ac.signal,
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as MlGuidanceResponse;
    const predictions = Array.isArray(payload.predictions) ? payload.predictions : [];
    const byZoneId = new Map<string, MlZonePrediction>();
    for (const row of predictions) {
      const zoneId = (row.zoneId ?? "").trim();
      if (!zoneId) continue;
      byZoneId.set(zoneId, row);
    }
    return {
      byZoneId,
      modelVersion: typeof payload.modelVersion === "string" ? payload.modelVersion : null,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

guidanceRouter.get("/", motoristOrAdmin, async (_req, res) => {
  const now = new Date();
  const windowStart = new Date(now.getTime() - TREND_WINDOW_MS);

  const [
    zones,
    activeCounts,
    startedRecently,
    endedRecently,
    config,
    trafficMode,
  ] = await Promise.all([
    prisma.zone.findMany({
      where: { enabled: true },
      orderBy: { code: "asc" },
    }),
    prisma.parkingSession.groupBy({
      by: ["zoneId"],
      where: { status: { in: ["ACTIVE", "PAID", "OVERDUE"] } },
      _count: { id: true },
    }),
    prisma.parkingSession.groupBy({
      by: ["zoneId"],
      where: { startedAt: { gte: windowStart } },
      _count: { id: true },
    }),
    prisma.parkingSession.groupBy({
      by: ["zoneId"],
      where: {
        endedAt: { gte: windowStart, not: null },
      },
      _count: { id: true },
    }),
    loadPredictionConfig(),
    loadTrafficMode(),
  ]);

  const activeByZone = Object.fromEntries(activeCounts.map((a) => [a.zoneId, a._count.id]));
  const startedByZone = Object.fromEntries(startedRecently.map((s) => [s.zoneId, s._count.id]));
  const endedByZone = Object.fromEntries(endedRecently.map((e) => [e.zoneId, e._count.id]));

  const zoneList = await Promise.all(zones.map(async (z, index) => {
    const active = activeByZone[z.id] ?? 0;
    const occupancyPercent = Math.min(100, Math.round((active / Math.max(1, z.capacity)) * 100));
    const availability = getAvailability(occupancyPercent, z.availabilityOverride);

    const started = startedByZone[z.id] ?? 0;
    const ended = endedByZone[z.id] ?? 0;
    const features = computeFeatures(
      {
        zoneId: z.id,
        zoneCode: z.code,
        zoneName: z.name,
        capacity: z.capacity,
        activeSessions: active,
        recentStarts: started,
        recentEnds: ended,
        baseRatePerMin: Number(z.ratePerMin),
        peakMultiplier: z.peakMultiplier != null ? Number(z.peakMultiplier) : null,
      },
      config
    );
    const prediction = predictCongestion(
      {
        zoneId: z.id,
        zoneCode: z.code,
        zoneName: z.name,
        capacity: z.capacity,
        activeSessions: active,
        recentStarts: started,
        recentEnds: ended,
        baseRatePerMin: Number(z.ratePerMin),
        peakMultiplier: z.peakMultiplier != null ? Number(z.peakMultiplier) : null,
      },
      config,
      features
    );
    const coords = fallbackCoordinates(index, z.latitude, z.longitude);
    const lat = Number(coords.latitude);
    const lng = Number(coords.longitude);
    const heuristicTraffic = estimateTrafficIndex({
      zoneId: z.id,
      zoneCode: z.code,
      occupancyPercent,
      latitude: Number.isFinite(lat) ? lat : DUMMY_BASE_LAT,
      longitude: Number.isFinite(lng) ? lng : DUMMY_BASE_LNG,
      at: now,
    });
    const shouldTryLive = trafficMode === "live" || trafficMode === "auto";
    const liveTraffic = shouldTryLive
      ? await fetchTomTomTraffic(
          Number.isFinite(lat) ? lat : DUMMY_BASE_LAT,
          Number.isFinite(lng) ? lng : DUMMY_BASE_LNG
        )
      : null;
    const traffic = liveTraffic ?? heuristicTraffic;
    const blendedCongestionScore = clampTraffic(
      prediction.congestionScore * (1 - TRAFFIC_WEIGHT) + traffic.trafficIndex * TRAFFIC_WEIGHT
    );
    const trendDescription =
      prediction.features.trend === "filling"
        ? "Demand increasing."
        : prediction.features.trend === "emptying"
          ? "Demand easing."
          : "Demand stable.";
    return {
      zoneId: z.id,
      code: z.code,
      name: z.name,
      capacity: z.capacity,
      activeSessions: active,
      occupancyPercent,
      availability,
      trend: prediction.features.trend,
      trendDescription,
      likelyToFillInMinutes: prediction.likelyToFillInMinutes,
      congestionScore: blendedCongestionScore,
      parkingCongestionScore: prediction.congestionScore,
      trafficIndex: traffic.trafficIndex,
      trafficDelayPct: traffic.delayPct,
      estimatedSpeedKph: traffic.estimatedSpeedKph,
      trafficSource: traffic.source,
      confidenceScore: prediction.confidenceScore,
      demandClass: prediction.demandClass,
      suggestedRatePerMin: prediction.suggestedRatePerMin,
      recommendationScore: prediction.recommendationScore,
      recommendationReason: prediction.recommendationReason,
      occupancyForecastPercent: prediction.features.occupancyPercent,
      predictionSource: "heuristic" as PredictionSource,
      ratePerMin: String(z.ratePerMin),
      latitude: coords.latitude,
      longitude: coords.longitude,
    };
  }));

  const mlInputs: MlZoneInput[] = zoneList.map((z) => ({
    zoneId: z.zoneId,
    zoneCode: z.code,
    zoneName: z.name,
    capacity: z.capacity,
    activeSessions: z.activeSessions,
    recentStarts: startedByZone[z.zoneId] ?? 0,
    recentEnds: endedByZone[z.zoneId] ?? 0,
    occupancyPercent: z.occupancyPercent,
    trafficIndex: z.trafficIndex,
    baseRatePerMin: Number(z.ratePerMin),
    peakMultiplier: null,
  }));
  const ml = await fetchMlPredictions(mlInputs, config);
  const mergedZoneList = zoneList.map((z) => {
    const m = ml?.byZoneId.get(z.zoneId);
    if (!m) return z;
    return {
      ...z,
      occupancyForecastPercent:
        typeof m.occupancyForecastPercent === "number" ? m.occupancyForecastPercent : z.occupancyForecastPercent,
      congestionScore: typeof m.congestionScore === "number" ? m.congestionScore : z.congestionScore,
      confidenceScore: typeof m.confidenceScore === "number" ? m.confidenceScore : z.confidenceScore,
      demandClass: m.demandClass ?? z.demandClass,
      likelyToFillInMinutes:
        m.likelyToFillInMinutes !== undefined ? m.likelyToFillInMinutes : z.likelyToFillInMinutes,
      suggestedRatePerMin:
        typeof m.suggestedRatePerMin === "number" ? m.suggestedRatePerMin : z.suggestedRatePerMin,
      recommendationScore:
        typeof m.recommendationScore === "number" ? m.recommendationScore : z.recommendationScore,
      recommendationReason: m.recommendationReason ?? z.recommendationReason,
      predictionSource: "ml" as PredictionSource,
    };
  });

  const suggestions = recommendZones(
    mergedZoneList.map((z) => ({
      zoneId: z.zoneId,
      zoneCode: z.code,
      zoneName: z.name,
      features: {
        occupancyPercent: z.occupancyPercent,
        trendNet: 0,
        trend: z.trend,
        demandPressure: z.congestionScore,
      },
      congestionScore: z.congestionScore,
      confidenceScore: z.confidenceScore,
      demandClass: z.demandClass,
      likelyToFillInMinutes: z.likelyToFillInMinutes,
      suggestedRatePerMin: z.suggestedRatePerMin,
      recommendationScore: Math.round((z.recommendationScore * 0.8) + (100 - z.trafficIndex) * 0.2),
      recommendationReason: z.recommendationReason,
    })),
    5
  );

  res.json({
    zones: mergedZoneList,
    suggestions,
    summary: {
      approach: ml ? "ML-assisted scoring engine with heuristic fallback" : "Heuristic scoring engine (ML-ready interface)",
      trafficMode,
      trafficSource:
        trafficMode === "heuristic"
          ? "heuristic-placeholder-v1 (forced by traffic_source_mode)"
          : env.TOMTOM_API_KEY
            ? "tomtom-flow-v4 (with heuristic fallback)"
            : "heuristic-placeholder-v1 (TOMTOM_API_KEY missing)",
      trendWindowMinutes: TREND_WINDOW_MS / 60000,
      modelVersion: ml?.modelVersion ?? "heuristic-v1",
      predictionSource: ml ? "ml" : "heuristic",
      config,
    },
  });
});

/**
 * Lightweight trends-only endpoint (e.g. for polling)
 */
guidanceRouter.get("/trends", motoristOrAdmin, async (_req, res) => {
  const now = new Date();
  const windowStart = new Date(now.getTime() - TREND_WINDOW_MS);

  const [zones, activeCounts, startedRecently, endedRecently, config] = await Promise.all([
    prisma.zone.findMany({
      where: { enabled: true },
      select: { id: true, code: true, name: true, capacity: true, availabilityOverride: true },
    }),
    prisma.parkingSession.groupBy({
      by: ["zoneId"],
      where: { status: { in: ["ACTIVE", "PAID", "OVERDUE"] } },
      _count: { id: true },
    }),
    prisma.parkingSession.groupBy({
      by: ["zoneId"],
      where: { startedAt: { gte: windowStart } },
      _count: { id: true },
    }),
    prisma.parkingSession.groupBy({
      by: ["zoneId"],
      where: { endedAt: { gte: windowStart, not: null } },
      _count: { id: true },
    }),
    loadPredictionConfig(),
  ]);

  const activeByZone = Object.fromEntries(activeCounts.map((a) => [a.zoneId, a._count.id]));
  const startedByZone = Object.fromEntries(startedRecently.map((s) => [s.zoneId, s._count.id]));
  const endedByZone = Object.fromEntries(endedRecently.map((e) => [e.zoneId, e._count.id]));

  const trends = zones.map((z) => {
    const active = activeByZone[z.id] ?? 0;
    const cap = z.capacity > 0 ? z.capacity : 1;
    const occupancyPercent = Math.min(100, Math.round((active / cap) * 100));
    const started = startedByZone[z.id] ?? 0;
    const ended = endedByZone[z.id] ?? 0;
    const features = computeFeatures(
      {
        zoneId: z.id,
        zoneCode: z.code,
        zoneName: z.name,
        capacity: z.capacity,
        activeSessions: active,
        recentStarts: started,
        recentEnds: ended,
        baseRatePerMin: 0.01,
      },
      config
    );
    const prediction = predictCongestion(
      {
        zoneId: z.id,
        zoneCode: z.code,
        zoneName: z.name,
        capacity: z.capacity,
        activeSessions: active,
        recentStarts: started,
        recentEnds: ended,
        baseRatePerMin: 0.01,
      },
      config,
      features
    );

    return {
      zoneCode: z.code,
      zoneId: z.id,
      occupancyPercent,
      availability: getAvailability(occupancyPercent, z.availabilityOverride),
      trend: prediction.features.trend,
      likelyToFillInMinutes: prediction.likelyToFillInMinutes,
      congestionScore: prediction.congestionScore,
      confidenceScore: prediction.confidenceScore,
      demandClass: prediction.demandClass,
    };
  });

  res.json({ trends, updatedAt: now.toISOString(), modelVersion: "heuristic-v1" });
});
