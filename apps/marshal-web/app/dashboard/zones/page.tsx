"use client";

import { useState, useEffect } from "react";
import { api, type MarshalAnalytics } from "@/lib/api";

export default function ZonesPage() {
  const [data, setData] = useState<MarshalAnalytics | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api<MarshalAnalytics>("/api/marshal/analytics")
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    const t = setInterval(() => {
      api<MarshalAnalytics>("/api/marshal/analytics").then(setData).catch(() => {});
    }, 30 * 1000);
    return () => clearInterval(t);
  }, []);

  if (loading) return <div><h1>Zone monitoring</h1><p>Loading…</p></div>;

  const zones = data?.zones ?? [];

  return (
    <div>
      <h1 style={{ margin: "0 0 1rem", fontSize: "1.5rem", fontWeight: 700 }}>Zone monitoring</h1>
      <p style={{ color: "var(--text-secondary)", marginBottom: "1.5rem" }}>
        Occupancy, violations, and congestion per zone.
      </p>
      <div style={{ display: "grid", gap: "1rem" }}>
        {zones.map((z) => {
          const congestion = z.congestion ?? "normal";
          const hasLocation = z.latitude != null && z.longitude != null;
          const mapUrl = hasLocation
            ? `https://www.openstreetmap.org/?mlat=${z.latitude}&mlon=${z.longitude}&zoom=17`
            : null;
          return (
            <div key={z.id} className="card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.75rem" }}>
                <div>
                  <strong>{z.name}</strong> <span style={{ color: "var(--text-muted)" }}>({z.code})</span>
                  {(z.violationCount ?? 0) > 0 && (
                    <span style={{ marginLeft: "0.5rem", fontSize: "0.8125rem", color: "var(--danger)" }}>
                      {z.violationCount} violation{(z.violationCount ?? 0) !== 1 ? "s" : ""}
                    </span>
                  )}
                  {congestion !== "normal" && (
                    <span style={{ marginLeft: "0.5rem", fontSize: "0.8125rem", fontWeight: 600, color: congestion === "full" ? "var(--danger)" : "var(--warning)" }}>
                      {congestion === "full" ? "Full" : "High congestion"}
                    </span>
                  )}
                </div>
                <div style={{ fontSize: "0.875rem" }}>
                  <span style={{ color: "var(--text-secondary)" }}>Active: </span>
                  <strong>{z.activeSessions ?? 0}</strong> / {z.capacity}
                  <span style={{ marginLeft: "0.5rem", color: "var(--text-muted)" }}>
                    ({z.occupancyPercent ?? 0}%)
                  </span>
                  {mapUrl && (
                    <a href={mapUrl} target="_blank" rel="noopener noreferrer" style={{ marginLeft: "0.75rem", fontSize: "0.8125rem" }}>
                      Map
                    </a>
                  )}
                </div>
              </div>
              <div
                style={{
                  height: "8px",
                  borderRadius: "999px",
                  background: "var(--bg-subtle)",
                  marginTop: "0.5rem",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    height: "100%",
                    width: `${Math.min(100, z.occupancyPercent ?? 0)}%`,
                    background:
                      (z.occupancyPercent ?? 0) >= 100
                        ? "var(--danger)"
                        : (z.occupancyPercent ?? 0) >= 80
                          ? "var(--warning)"
                          : "var(--success)",
                    borderRadius: "999px",
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
      {zones.length === 0 && <p style={{ color: "var(--text-muted)" }}>No zones.</p>}
    </div>
  );
}
