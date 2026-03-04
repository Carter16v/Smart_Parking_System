import test from "node:test";
import assert from "node:assert/strict";
import { computeFeatures, predictCongestion, recommendZones } from "../prediction.js";

test("computeFeatures calculates occupancy and trend", () => {
  const features = computeFeatures(
    {
      zoneId: "z1",
      zoneCode: "A1",
      zoneName: "Zone A1",
      capacity: 100,
      activeSessions: 72,
      recentStarts: 14,
      recentEnds: 6,
      baseRatePerMin: 0.08,
    },
    {
      demandWeighting: 1,
      predictionThreshold: 60,
      eventFactor: 1,
      weatherFactor: 1,
      peakPricingEnabled: true,
    }
  );

  assert.equal(features.occupancyPercent, 72);
  assert.equal(features.trend, "filling");
  assert.equal(features.trendNet, 8);
  assert.ok(features.demandPressure > 0);
});

test("predictCongestion returns bounded score and suggestion", () => {
  const features = computeFeatures(
    {
      zoneId: "z2",
      zoneCode: "B1",
      zoneName: "Zone B1",
      capacity: 80,
      activeSessions: 70,
      recentStarts: 12,
      recentEnds: 2,
      baseRatePerMin: 0.12,
      peakMultiplier: 1.2,
    },
    {
      demandWeighting: 1.1,
      predictionThreshold: 60,
      eventFactor: 1.1,
      weatherFactor: 1,
      peakPricingEnabled: true,
    }
  );
  const prediction = predictCongestion(
    {
      zoneId: "z2",
      zoneCode: "B1",
      zoneName: "Zone B1",
      capacity: 80,
      activeSessions: 70,
      recentStarts: 12,
      recentEnds: 2,
      baseRatePerMin: 0.12,
      peakMultiplier: 1.2,
    },
    {
      demandWeighting: 1.1,
      predictionThreshold: 60,
      eventFactor: 1.1,
      weatherFactor: 1,
      peakPricingEnabled: true,
    },
    features
  );

  assert.ok(prediction.congestionScore >= 0 && prediction.congestionScore <= 100);
  assert.ok(prediction.confidenceScore >= 40 && prediction.confidenceScore <= 99);
  assert.ok(prediction.suggestedRatePerMin >= 0.12);
  assert.equal(typeof prediction.recommendationReason, "string");
});

test("recommendZones ranks highest recommendation score first", () => {
  const ranked = recommendZones(
    [
      {
        zoneId: "zA",
        zoneCode: "A",
        zoneName: "A",
        features: { occupancyPercent: 30, trendNet: -2, trend: "emptying", demandPressure: 28 },
        congestionScore: 25,
        confidenceScore: 60,
        demandClass: "low",
        likelyToFillInMinutes: null,
        suggestedRatePerMin: 0.05,
        recommendationScore: 74,
        recommendationReason: "Good",
      },
      {
        zoneId: "zB",
        zoneCode: "B",
        zoneName: "B",
        features: { occupancyPercent: 80, trendNet: 4, trend: "filling", demandPressure: 75 },
        congestionScore: 85,
        confidenceScore: 70,
        demandClass: "critical",
        likelyToFillInMinutes: 15,
        suggestedRatePerMin: 0.2,
        recommendationScore: 10,
        recommendationReason: "Avoid",
      },
    ],
    2
  );

  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].zoneCode, "A");
  assert.equal(ranked[0].rank, 1);
  assert.equal(ranked[1].rank, 2);
});
