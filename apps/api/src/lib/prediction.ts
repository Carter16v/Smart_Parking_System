export type Trend = "filling" | "emptying" | "stable";
export type DemandClass = "low" | "medium" | "high" | "critical";

export interface ZoneSignalInput {
  zoneId: string;
  zoneCode: string;
  zoneName: string;
  capacity: number;
  activeSessions: number;
  recentStarts: number;
  recentEnds: number;
  baseRatePerMin: number;
  peakMultiplier?: number | null;
}

export interface PredictionConfig {
  demandWeighting: number;
  predictionThreshold: number;
  eventFactor: number;
  weatherFactor: number;
  peakPricingEnabled: boolean;
}

export interface ZoneFeatures {
  occupancyPercent: number;
  trendNet: number;
  trend: Trend;
  demandPressure: number;
}

export interface ZonePrediction {
  zoneId: string;
  zoneCode: string;
  zoneName: string;
  features: ZoneFeatures;
  congestionScore: number;
  confidenceScore: number;
  demandClass: DemandClass;
  likelyToFillInMinutes: number | null;
  suggestedRatePerMin: number;
  recommendationScore: number;
  recommendationReason: string;
}

export interface RecommendationOutput {
  zoneId: string;
  zoneCode: string;
  zoneName: string;
  rank: number;
  score: number;
  reason: string;
  occupancyPercent: number;
  congestionScore: number;
  suggestedRatePerMin: number;
}

function toPercent(active: number, capacity: number) {
  const cap = capacity > 0 ? capacity : 1;
  return Math.min(100, Math.max(0, Math.round((active / cap) * 100)));
}

function roundCurrency4(value: number) {
  return Math.max(0, Math.round(value * 10000) / 10000);
}

export function computeFeatures(input: ZoneSignalInput, config: PredictionConfig): ZoneFeatures {
  const occupancyPercent = toPercent(input.activeSessions, input.capacity);
  const trendNet = input.recentStarts - input.recentEnds;
  const trend: Trend = trendNet > 0 ? "filling" : trendNet < 0 ? "emptying" : "stable";
  const normalizedFlow = input.capacity > 0 ? Math.min(1, Math.abs(trendNet) / input.capacity) : 0;
  const demandPressure = Math.min(
    100,
    Math.round(occupancyPercent * 0.7 + normalizedFlow * 100 * 0.3 * Math.max(0.5, config.demandWeighting))
  );
  return { occupancyPercent, trendNet, trend, demandPressure };
}

export function predictCongestion(
  input: ZoneSignalInput,
  config: PredictionConfig,
  features: ZoneFeatures
): ZonePrediction {
  const trendBoost = features.trend === "filling" ? 10 : features.trend === "emptying" ? -8 : 0;
  const adjustedPressure = Math.round(features.demandPressure * config.eventFactor * config.weatherFactor);
  const congestionScore = Math.min(100, Math.max(0, adjustedPressure + trendBoost));
  const confidenceScore = Math.min(
    99,
    Math.max(40, Math.round(55 + Math.min(20, Math.abs(features.trendNet) * 3) + features.occupancyPercent * 0.2))
  );
  const demandClass: DemandClass =
    congestionScore >= 85 ? "critical" : congestionScore >= 65 ? "high" : congestionScore >= 40 ? "medium" : "low";
  const likelyToFillInMinutes =
    features.trend === "filling" && features.occupancyPercent >= config.predictionThreshold
      ? features.occupancyPercent >= 90
        ? 15
        : 30
      : null;

  const isPeak = config.peakPricingEnabled && (demandClass === "high" || demandClass === "critical");
  const peakMultiplier = isPeak ? input.peakMultiplier ?? 1.15 : 1;
  const demandMultiplier = 1 + congestionScore / 500;
  const suggestedRatePerMin = roundCurrency4(input.baseRatePerMin * peakMultiplier * demandMultiplier);

  const recommendationScore = Math.round(
    100 - congestionScore - Math.max(0, suggestedRatePerMin - input.baseRatePerMin) * 50
  );
  const recommendationReason =
    demandClass === "low"
      ? "Low congestion and strong availability."
      : demandClass === "medium"
        ? "Moderate congestion; suitable for near-term parking."
        : demandClass === "high"
          ? "High congestion expected; consider alternatives."
          : "Critical congestion risk; avoid when possible.";

  return {
    zoneId: input.zoneId,
    zoneCode: input.zoneCode,
    zoneName: input.zoneName,
    features,
    congestionScore,
    confidenceScore,
    demandClass,
    likelyToFillInMinutes,
    suggestedRatePerMin,
    recommendationScore,
    recommendationReason,
  };
}

export function recommendZones(predictions: ZonePrediction[], max = 5): RecommendationOutput[] {
  return [...predictions]
    .sort((a, b) => b.recommendationScore - a.recommendationScore)
    .slice(0, max)
    .map((p, idx) => ({
      zoneId: p.zoneId,
      zoneCode: p.zoneCode,
      zoneName: p.zoneName,
      rank: idx + 1,
      score: p.recommendationScore,
      reason: p.recommendationReason,
      occupancyPercent: p.features.occupancyPercent,
      congestionScore: p.congestionScore,
      suggestedRatePerMin: p.suggestedRatePerMin,
    }));
}
