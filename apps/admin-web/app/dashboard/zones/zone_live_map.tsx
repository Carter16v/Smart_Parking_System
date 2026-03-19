"use client";

import { MapContainer, TileLayer, CircleMarker, Tooltip } from "react-leaflet";
import type { Zone } from "@/lib/api";

type ZoneLiveMapProps = {
  zones: Zone[];
  scoreByZoneId: Record<string, number>;
};

function markerColor(score: number): string {
  if (score >= 85) return "#ef4444";
  if (score >= 65) return "#f97316";
  if (score >= 45) return "#eab308";
  return "#22c55e";
}

export function ZoneLeafletMap({ zones, scoreByZoneId }: ZoneLiveMapProps) {
  const points = zones
    .filter((z) => z.latitude != null && z.longitude != null)
    .map((z) => {
      const lat = Number(z.latitude);
      const lng = Number(z.longitude);
      return Number.isFinite(lat) && Number.isFinite(lng) ? { zone: z, lat, lng } : null;
    })
    .filter((item): item is { zone: Zone; lat: number; lng: number } => item !== null);

  if (points.length === 0) {
    return <p style={{ color: "var(--text-muted)", margin: 0 }}>No zone coordinates found to render map.</p>;
  }

  const center: [number, number] =
    points.length === 1
      ? [points[0].lat, points[0].lng]
      : [
          points.reduce((sum, p) => sum + p.lat, 0) / points.length,
          points.reduce((sum, p) => sum + p.lng, 0) / points.length,
        ];

  const bounds: [[number, number], [number, number]] | undefined =
    points.length > 1
      ? [
          [Math.min(...points.map((p) => p.lat)), Math.min(...points.map((p) => p.lng))],
          [Math.max(...points.map((p) => p.lat)), Math.max(...points.map((p) => p.lng))],
        ]
      : undefined;

  return (
    <div style={{ position: "relative", height: 360, borderRadius: 10, overflow: "hidden" }}>
      <MapContainer
        center={center}
        zoom={8}
        bounds={bounds}
        boundsOptions={{ padding: [48, 48], maxZoom: 11 }}
        scrollWheelZoom
        style={{ height: "100%", width: "100%" }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {points.map(({ zone, lat, lng }) => {
          const score = scoreByZoneId[zone.id] ?? zone.occupancyPercent ?? 0;
          const color = markerColor(score);
          return (
            <CircleMarker
              key={zone.id}
              center={[lat, lng]}
              radius={8}
              pathOptions={{
                color: "#ffffff",
                weight: 2,
                fillColor: color,
                fillOpacity: 0.95,
              }}
            >
              <Tooltip direction="top" offset={[0, -8]} opacity={1}>
                <div style={{ fontSize: "0.78rem", lineHeight: 1.35 }}>
                  <strong>{zone.code}</strong>
                  <div>{zone.name}</div>
                  <div>Occupancy: {zone.occupancyPercent ?? 0}%</div>
                  <div>Congestion: {Math.round(score)}</div>
                </div>
              </Tooltip>
            </CircleMarker>
          );
        })}
      </MapContainer>

      <div
        style={{
          position: "absolute",
          right: 10,
          bottom: 10,
          background: "rgba(255,255,255,0.92)",
          border: "1px solid var(--border)",
          borderRadius: 8,
          padding: "0.4rem 0.55rem",
          fontSize: "0.74rem",
          color: "var(--text-secondary)",
          boxShadow: "var(--shadow)",
        }}
      >
        <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 2 }}>
          <span style={{ width: 8, height: 8, borderRadius: 99, background: "#22c55e", display: "inline-block" }} />
          Low
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 2 }}>
          <span style={{ width: 8, height: 8, borderRadius: 99, background: "#eab308", display: "inline-block" }} />
          Medium
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 2 }}>
          <span style={{ width: 8, height: 8, borderRadius: 99, background: "#f97316", display: "inline-block" }} />
          High
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <span style={{ width: 8, height: 8, borderRadius: 99, background: "#ef4444", display: "inline-block" }} />
          Critical
        </div>
      </div>
    </div>
  );
}
