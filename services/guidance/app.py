from __future__ import annotations

import os
from pathlib import Path
from typing import Any, Literal, Optional

import joblib
import numpy as np
from fastapi import FastAPI
from pydantic import BaseModel, Field


DemandClass = Literal["low", "medium", "high", "critical"]


class PredictionConfig(BaseModel):
    demandWeighting: float = 1.0
    predictionThreshold: float = 60.0
    eventFactor: float = 1.0
    weatherFactor: float = 1.0
    peakPricingEnabled: bool = True


class ZoneInput(BaseModel):
    zoneId: str
    zoneCode: str
    zoneName: str
    capacity: int = Field(ge=1)
    activeSessions: int = Field(ge=0)
    recentStarts: int = Field(ge=0)
    recentEnds: int = Field(ge=0)
    occupancyPercent: float = Field(ge=0, le=100)
    trafficIndex: float = Field(ge=0, le=100)
    baseRatePerMin: float = Field(ge=0)
    peakMultiplier: Optional[float] = Field(default=None, ge=0)


class PredictRequest(BaseModel):
    zones: list[ZoneInput]
    config: PredictionConfig


class ZonePrediction(BaseModel):
    zoneId: str
    occupancyForecastPercent: int
    congestionScore: int
    confidenceScore: int
    demandClass: DemandClass
    likelyToFillInMinutes: Optional[int]
    suggestedRatePerMin: float
    recommendationScore: int
    recommendationReason: str


class PredictResponse(BaseModel):
    modelVersion: str
    predictorUsed: str
    predictions: list[ZonePrediction]


def _clamp(value: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, value))


class GuidanceModel:
    def __init__(self) -> None:
        model_path = os.getenv("GUIDANCE_MODEL_PATH", "models/zone_demand_model.joblib")
        self._model: Any | None = None
        self._model_version = "heuristic-v1"
        resolved = Path(model_path)
        if resolved.exists():
            try:
                self._model = joblib.load(resolved)
                self._model_version = "lightgbm-v1"
            except Exception:
                self._model = None
                self._model_version = "heuristic-v1"

    @property
    def model_version(self) -> str:
        return self._model_version

    @property
    def predictor_used(self) -> str:
        return "model" if self._model is not None else "heuristic"

    def _feature_vector(self, zone: ZoneInput) -> np.ndarray:
        trend_net = zone.recentStarts - zone.recentEnds
        return np.array(
            [
                float(zone.occupancyPercent),
                float(zone.trafficIndex),
                float(trend_net),
                float(zone.activeSessions),
                float(zone.capacity),
                float(zone.baseRatePerMin),
            ],
            dtype=np.float64,
        )

    def _predict_occupancy(self, zone: ZoneInput, config: PredictionConfig) -> int:
        trend_net = zone.recentStarts - zone.recentEnds
        if self._model is not None:
            vector = self._feature_vector(zone).reshape(1, -1)
            value = float(self._model.predict(vector)[0])
        else:
            trend_component = trend_net * 4.0
            traffic_component = (zone.trafficIndex - 50.0) * 0.12
            factor_component = (config.eventFactor - 1.0) * 8 + (config.weatherFactor - 1.0) * 6
            value = zone.occupancyPercent + trend_component + traffic_component + factor_component
        return int(round(_clamp(value, 0, 100)))


guidance_model = GuidanceModel()
app = FastAPI(title="RL Parking Guidance ML Service", version="0.1.0")


@app.get("/health")
def health() -> dict[str, str]:
    return {
        "ok": "true",
        "modelVersion": guidance_model.model_version,
        "predictorUsed": guidance_model.predictor_used,
    }


@app.post("/predict/zone-demand", response_model=PredictResponse)
def predict_zone_demand(body: PredictRequest) -> PredictResponse:
    rows: list[ZonePrediction] = []
    for zone in body.zones:
        forecast = guidance_model._predict_occupancy(zone, body.config)
        trend_net = zone.recentStarts - zone.recentEnds
        trend_boost = 7 if trend_net > 0 else -5 if trend_net < 0 else 0
        congestion_score = int(
            round(
                _clamp(
                    forecast * 0.75
                    + zone.trafficIndex * 0.25
                    + trend_boost
                    + (body.config.eventFactor - 1.0) * 10
                    + (body.config.weatherFactor - 1.0) * 8,
                    0,
                    100,
                )
            )
        )
        confidence = int(round(_clamp(55 + abs(trend_net) * 3 + zone.trafficIndex * 0.2, 40, 99)))
        demand_class: DemandClass = (
            "critical"
            if congestion_score >= 85
            else "high"
            if congestion_score >= 65
            else "medium"
            if congestion_score >= 40
            else "low"
        )
        likely_fill = 15 if forecast >= 90 and trend_net > 0 else 30 if forecast >= body.config.predictionThreshold and trend_net > 0 else None
        peak_multiplier = zone.peakMultiplier if zone.peakMultiplier is not None else 1.15
        is_peak = body.config.peakPricingEnabled and demand_class in {"high", "critical"}
        suggested_rate = zone.baseRatePerMin * (peak_multiplier if is_peak else 1.0) * (1 + congestion_score / 500)
        recommendation_score = int(round(_clamp(100 - congestion_score - max(0.0, suggested_rate - zone.baseRatePerMin) * 50, 0, 100)))
        reason = (
            "Low congestion and strong availability."
            if demand_class == "low"
            else "Moderate congestion; suitable for near-term parking."
            if demand_class == "medium"
            else "High congestion expected; consider alternatives."
            if demand_class == "high"
            else "Critical congestion risk; avoid when possible."
        )

        rows.append(
            ZonePrediction(
                zoneId=zone.zoneId,
                occupancyForecastPercent=forecast,
                congestionScore=congestion_score,
                confidenceScore=confidence,
                demandClass=demand_class,
                likelyToFillInMinutes=likely_fill,
                suggestedRatePerMin=round(float(suggested_rate), 4),
                recommendationScore=recommendation_score,
                recommendationReason=reason,
            )
        )

    return PredictResponse(
        modelVersion=guidance_model.model_version,
        predictorUsed=guidance_model.predictor_used,
        predictions=rows,
    )
