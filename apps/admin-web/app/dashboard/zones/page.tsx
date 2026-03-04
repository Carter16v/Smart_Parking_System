"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api, type Zone, type DashboardStats } from "@/lib/api";

export default function ZonesPage() {
  const [zones, setZones] = useState<Zone[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [scoreByZoneId, setScoreByZoneId] = useState<Record<string, number>>({});

  function load() {
    setLoading(true);
    api<Zone[]>("/api/zones")
      .then(setZones)
      .catch(() => setZones([]))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 30000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    const loadScores = () => {
      api<DashboardStats>("/api/stats")
        .then((stats) => {
          if (!active) return;
          const map: Record<string, number> = {};
          for (const z of stats.zoneHeatmap) {
            if (z.zoneId) map[z.zoneId] = z.congestionScore ?? z.occupancyPercent;
          }
          setScoreByZoneId(map);
        })
        .catch(() => {
          if (active) setScoreByZoneId({});
        });
    };
    loadScores();
    const timer = window.setInterval(loadScores, 30000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  async function handleDelete(id: string) {
    if (!confirm("Delete this zone? Sessions in this zone may be affected.")) return;
    setDeletingId(id);
    try {
      await api(`/api/zones/${id}`, { method: "DELETE" });
      load();
    } catch {
      setError("Failed to delete zone (may have existing sessions)");
    } finally {
      setDeletingId(null);
    }
  }

  if (loading) return <p>Loading zones…</p>;

  const totalZones = zones.length;
  const totalCapacity = zones.reduce((s, z) => s + (z.capacity ?? 0), 0);
  const enabledZones = zones.filter((z) => z.enabled !== false).length;
  const totalActiveSessions = zones.reduce((s, z) => s + (z.activeSessions ?? 0), 0);
  const totalAvailableSlots = Math.max(0, totalCapacity - totalActiveSessions);

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.5rem" }}>
        <h1 style={{ margin: 0, fontSize: "1.5rem", fontWeight: 700 }}>Zones</h1>
        <Link
          href="/dashboard/zones/new"
          style={{
            padding: "0.5rem 1rem",
            background: "var(--accent)",
            border: "none",
            borderRadius: "8px",
            color: "white",
            fontWeight: 600,
            textDecoration: "none",
          }}
        >
          Add zone
        </Link>
      </div>

      {/* Stat cards */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
          gap: "1.5rem",
          marginBottom: "2rem",
        }}
      >
        <div
          style={{
            background: "linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)",
            padding: "1.5rem",
            borderRadius: "12px",
            color: "white",
            boxShadow: "0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)",
          }}
        >
          <div style={{ fontSize: "0.875rem", opacity: 0.9, marginBottom: "0.5rem" }}>
            Total Zones
          </div>
          <div style={{ fontSize: "2rem", fontWeight: 700 }}>
            {totalZones}
          </div>
        </div>

        <div
          style={{
            background: "linear-gradient(135deg, #10b981 0%, #059669 100%)",
            padding: "1.5rem",
            borderRadius: "12px",
            color: "white",
            boxShadow: "0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)",
          }}
        >
          <div style={{ fontSize: "0.875rem", opacity: 0.9, marginBottom: "0.5rem" }}>
            Enabled Zones
          </div>
          <div style={{ fontSize: "2rem", fontWeight: 700 }}>
            {enabledZones}
          </div>
        </div>

        <div
          style={{
            background: "linear-gradient(135deg, #8b5cf6 0%, #7c3aed 100%)",
            padding: "1.5rem",
            borderRadius: "12px",
            color: "white",
            boxShadow: "0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)",
          }}
        >
          <div style={{ fontSize: "0.875rem", opacity: 0.9, marginBottom: "0.5rem" }}>
            Total Capacity
          </div>
          <div style={{ fontSize: "2rem", fontWeight: 700 }}>
            {totalCapacity}
          </div>
        </div>

        <div
          style={{
            background: "linear-gradient(135deg, #f59e0b 0%, #d97706 100%)",
            padding: "1.5rem",
            borderRadius: "12px",
            color: "white",
            boxShadow: "0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)",
          }}
        >
          <div style={{ fontSize: "0.875rem", opacity: 0.9, marginBottom: "0.5rem" }}>
            Active Sessions
          </div>
          <div style={{ fontSize: "2rem", fontWeight: 700 }}>
            {totalActiveSessions}
          </div>
        </div>

        <div
          style={{
            background: "linear-gradient(135deg, #ef4444 0%, #dc2626 100%)",
            padding: "1.5rem",
            borderRadius: "12px",
            color: "white",
            boxShadow: "0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)",
          }}
        >
          <div style={{ fontSize: "0.875rem", opacity: 0.9, marginBottom: "0.5rem" }}>
            Available Slots
          </div>
          <div style={{ fontSize: "2rem", fontWeight: 700 }}>
            {totalAvailableSlots}
          </div>
        </div>
      </div>

      {error && <p style={{ color: "var(--danger)", marginBottom: "1rem" }}>{error}</p>}

      <h2 style={{ fontSize: "1.1rem", fontWeight: 600, margin: "0 0 0.75rem", color: "var(--text)" }}>
        Live zone map
      </h2>
      <div
        style={{
          marginBottom: "1.5rem",
          border: "1px solid var(--border)",
          borderRadius: "12px",
          padding: "0.75rem",
          background: "var(--surface)",
        }}
      >
        <ZoneMap zones={zones} scoreByZoneId={scoreByZoneId} />
      </div>

      <h2 style={{ fontSize: "1.1rem", fontWeight: 600, margin: "0 0 0.75rem", color: "var(--text)" }}>View</h2>
      {zones.length === 0 ? (
        <p style={{ color: "var(--text-muted)" }}>No zones yet. Add one to get started.</p>
      ) : (
        <div style={{ border: "1px solid var(--border)", borderRadius: "10px", overflow: "hidden", background: "var(--surface)", boxShadow: "var(--shadow)" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ background: "var(--surface)" }}>
                <th style={thStyle}>Code</th>
                <th style={thStyle}>Name</th>
                <th style={thStyle}>Rate/min</th>
                <th style={thStyle}>Capacity</th>
                <th style={thStyle}>Enabled</th>
                <th style={thStyle}>Availability</th>
                <th style={thStyle}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {zones.map((z) => (
                <tr key={z.id} style={{ borderTop: "1px solid var(--border)" }}>
                  <td style={tdStyle}>{z.code}</td>
                  <td style={tdStyle}>{z.name}</td>
                  <td style={tdStyle}>{z.ratePerMin}</td>
                  <td style={tdStyle}>{z.capacity}</td>
                  <td style={tdStyle}>{z.enabled !== false ? "Yes" : "No"}</td>
                  <td style={tdStyle}>
                    {z.availability != null ? (
                      <span
                        style={{
                          fontSize: "0.8125rem",
                          fontWeight: 500,
                          padding: "0.2rem 0.5rem",
                          borderRadius: "var(--radius)",
                          background:
                            z.availability === "Available"
                              ? "var(--success-soft)"
                              : z.availability === "Limited"
                                ? "var(--accent-soft)"
                                : z.availability === "Almost Full"
                                  ? "#fef3c7"
                                  : "var(--danger-soft)",
                          color:
                            z.availability === "Available"
                              ? "var(--success)"
                              : z.availability === "Limited"
                                ? "var(--accent)"
                                : z.availability === "Almost Full"
                                  ? "#b45309"
                                  : "var(--danger)",
                        }}
                      >
                        {z.availability}
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td style={tdStyle}>
                    <Link
                      href={`/dashboard/zones/${z.id}`}
                      style={{
                        ...btnSecondary,
                        marginRight: "0.5rem",
                        display: "inline-block",
                        textDecoration: "none",
                      }}
                    >
                      Show
                    </Link>
                    <Link
                      href={`/dashboard/zones/${z.id}/edit`}
                      style={{
                        ...btnSecondary,
                        marginRight: "0.5rem",
                        display: "inline-block",
                        textDecoration: "none",
                      }}
                    >
                      Edit
                    </Link>
                    <button
                      type="button"
                      onClick={() => handleDelete(z.id)}
                      disabled={deletingId === z.id}
                      style={{ ...btnDanger }}
                    >
                      {deletingId === z.id ? "…" : "Delete"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

const thStyle: React.CSSProperties = { textAlign: "left", padding: "0.75rem 1rem", fontSize: "0.9rem" };
const tdStyle: React.CSSProperties = { padding: "0.75rem 1rem" };
const btnSecondary: React.CSSProperties = {
  padding: "0.35rem 0.65rem",
  fontSize: "0.8125rem",
  background: "var(--bg)",
  border: "1px solid var(--border)",
  borderRadius: "var(--radius)",
  color: "var(--text)",
  fontWeight: 500,
};
const btnDanger: React.CSSProperties = {
  padding: "0.35rem 0.65rem",
  fontSize: "0.8125rem",
  background: "var(--danger-soft)",
  border: "1px solid var(--danger)",
  borderRadius: "var(--radius)",
  color: "var(--danger)",
  fontWeight: 500,
};

function ZoneMap({ zones, scoreByZoneId }: { zones: Zone[]; scoreByZoneId: Record<string, number> }) {
  const points = zones.filter((z) => z.latitude != null && z.longitude != null);
  if (points.length === 0) {
    return <p style={{ color: "var(--text-muted)", margin: 0 }}>No zone coordinates found to render map.</p>;
  }

  const lats = points.map((z) => Number(z.latitude));
  const lngs = points.map((z) => Number(z.longitude));
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  const latRange = Math.max(0.0001, maxLat - minLat);
  const lngRange = Math.max(0.0001, maxLng - minLng);

  const colorForScore = (score: number) => {
    if (score >= 85) return "#ef4444";
    if (score >= 65) return "#f97316";
    if (score >= 45) return "#eab308";
    return "#22c55e";
  };

  return (
    <div style={{ position: "relative", height: 360, borderRadius: 10, background: "var(--bg-subtle)", overflow: "hidden" }}>
      {points.map((z) => {
        const lat = Number(z.latitude);
        const lng = Number(z.longitude);
        const x = ((lng - minLng) / lngRange) * 100;
        const y = (1 - (lat - minLat) / latRange) * 100;
        const score = scoreByZoneId[z.id] ?? z.occupancyPercent ?? 0;
        const color = colorForScore(score);
        return (
          <div
            key={z.id}
            title={`${z.code}: congestion ${Math.round(score)}, occupancy ${z.occupancyPercent ?? 0}%`}
            style={{
              position: "absolute",
              left: `${Math.max(2, Math.min(96, x))}%`,
              top: `${Math.max(4, Math.min(94, y))}%`,
              transform: "translate(-50%, -50%)",
              display: "flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <span
              style={{
                width: 14,
                height: 14,
                borderRadius: 999,
                background: color,
                border: "2px solid white",
                boxShadow: "0 0 0 1px rgba(15,23,42,0.2)",
              }}
            />
            <span style={{ fontSize: "0.75rem", background: "rgba(255,255,255,0.85)", padding: "0.1rem 0.35rem", borderRadius: 6 }}>
              {z.code}
            </span>
          </div>
        );
      })}
    </div>
  );
}
