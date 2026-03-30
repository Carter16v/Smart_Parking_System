"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api, ApiError, type MarshalAnalytics, type ParkingSession } from "@/lib/api";

export default function NewSessionPage() {
  const router = useRouter();
  const [zones, setZones] = useState<MarshalAnalytics["zones"]>([]);
  const [zoneId, setZoneId] = useState("");
  const [plateNumber, setPlateNumber] = useState("");
  const [startedAt, setStartedAt] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api<MarshalAnalytics>("/api/marshal/analytics")
      .then((data) => {
        setZones(data.zones ?? []);
        if (data.zones?.length && !zoneId) setZoneId(data.zones[0].id);
      })
      .catch(() => setZones([]))
      .finally(() => setLoading(false));
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!zoneId.trim() || !plateNumber.trim()) return;
    setError("");
    setSubmitting(true);
    try {
      const body: { zoneId: string; plateNumber: string; startedAt?: string } = {
        zoneId: zoneId.trim(),
        plateNumber: plateNumber.trim(),
      };
      if (startedAt.trim()) body.startedAt = new Date(startedAt).toISOString();
      const session = await api<ParkingSession>("/api/sessions", {
        method: "POST",
        body: JSON.stringify(body),
      });
      router.push(`/dashboard?plate=${encodeURIComponent(session.plateNumber)}`);
    } catch (err: unknown) {
      setError(err instanceof ApiError ? err.message : "Failed to create session");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <div><h1>New session</h1><p>Loading zones…</p></div>;

  const selectedZone = zones.find((z) => z.id === zoneId) ?? null;
  const occupancy = selectedZone?.occupancyPercent ?? 0;
  const activeSessions = selectedZone?.activeSessions ?? 0;
  const capacity = selectedZone?.capacity ?? 0;
  const congestion = selectedZone?.congestion ?? "normal";

  const controlStyle: React.CSSProperties = {
    width: "100%",
    padding: "0.625rem 0.875rem",
    fontSize: "0.9375rem",
    background: "var(--surface)",
    border: "1px solid var(--border)",
    borderRadius: "var(--radius)",
    color: "var(--text)",
    outline: "none",
  };

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: "1rem", flexWrap: "wrap", marginBottom: "1.25rem" }}>
        <div>
          <h1 style={{ margin: "0 0 0.4rem", fontSize: "1.6rem", fontWeight: 800 }}>Create a session</h1>
          <p style={{ color: "var(--text-secondary)", margin: 0 }}>
            Register a vehicle that has started parking in a zone.
          </p>
        </div>
        <Link
          href="/dashboard"
          style={{
            padding: "0.55rem 0.9rem",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            background: "var(--surface)",
            color: "var(--text-secondary)",
            fontWeight: 600,
            textDecoration: "none",
          }}
        >
          ← Back
        </Link>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.2fr) minmax(0, 0.8fr)", gap: "1rem" }}>
        <div className="card" style={{ marginBottom: 0 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "0.75rem" }}>
            <h2 style={{ margin: 0 }}>Session details</h2>
            <span style={{ fontSize: "0.8125rem", color: "var(--text-muted)" }}>
              Required fields marked *
            </span>
          </div>

          <div style={{ height: 10 }} />

          <form onSubmit={handleSubmit}>
            {error && <div className="alert-error">{error}</div>}

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "1rem" }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label htmlFor="zone">Zone *</label>
                <select
                  id="zone"
                  value={zoneId}
                  onChange={(e) => setZoneId(e.target.value)}
                  required
                  style={controlStyle}
                  disabled={submitting}
                >
                  <option value="">Select zone</option>
                  {zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.name} ({z.code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label htmlFor="plate">Plate number *</label>
                <input
                  id="plate"
                  type="text"
                  value={plateNumber}
                  onChange={(e) => setPlateNumber(e.target.value.toUpperCase())}
                  required
                  placeholder="e.g. ABC123"
                  style={controlStyle}
                  disabled={submitting}
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label htmlFor="startedAt">Start time (optional)</label>
                <input
                  id="startedAt"
                  type="datetime-local"
                  value={startedAt}
                  onChange={(e) => setStartedAt(e.target.value)}
                  style={controlStyle}
                  disabled={submitting}
                />
                <div style={{ fontSize: "0.8125rem", color: "var(--text-muted)", marginTop: "0.35rem" }}>
                  Leave empty to use current server time.
                </div>
              </div>
            </div>

            <div style={{ display: "flex", gap: "0.75rem", justifyContent: "flex-end", marginTop: "1.25rem", flexWrap: "wrap" }}>
              <Link
                href="/dashboard"
                style={{
                  padding: "0.55rem 0.9rem",
                  border: "1px solid var(--border)",
                  borderRadius: "var(--radius)",
                  background: "var(--surface)",
                  color: "var(--text-secondary)",
                  fontWeight: 600,
                  textDecoration: "none",
                }}
              >
                Cancel
              </Link>
              <button type="submit" className="btn-primary" disabled={submitting || zones.length === 0}>
                {submitting ? "Creating…" : "Create session"}
              </button>
            </div>
          </form>

          {zones.length === 0 && (
            <p style={{ color: "var(--text-muted)", marginTop: "1rem" }}>
              No zones available. Contact admin to add zones.
            </p>
          )}
        </div>

        <div className="card" style={{ marginBottom: 0 }}>
          <h2 style={{ marginTop: 0 }}>Zone snapshot</h2>
          {!selectedZone ? (
            <p style={{ margin: 0, color: "var(--text-muted)" }}>Select a zone to see live occupancy and status.</p>
          ) : (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "0.75rem", flexWrap: "wrap" }}>
                <div>
                  <div style={{ fontWeight: 800 }}>{selectedZone.name}</div>
                  <div style={{ color: "var(--text-muted)", fontSize: "0.875rem" }}>{selectedZone.code}</div>
                </div>
                <div style={{ fontSize: "0.8125rem", fontWeight: 700, color: congestion === "full" ? "var(--danger)" : congestion === "high" ? "var(--warning)" : "var(--success)" }}>
                  {congestion === "full" ? "FULL" : congestion === "high" ? "HIGH" : "NORMAL"}
                </div>
              </div>

              <div style={{ height: 12 }} />

              <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "0.75rem" }}>
                <div style={{ padding: "0.75rem", border: "1px solid var(--border)", borderRadius: "var(--radius)" }}>
                  <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.08em" }}>
                    Active
                  </div>
                  <div style={{ fontSize: "1.25rem", fontWeight: 800 }}>
                    {activeSessions} <span style={{ fontSize: "0.875rem", fontWeight: 600, color: "var(--text-muted)" }}>/ {capacity}</span>
                  </div>
                </div>
                <div style={{ padding: "0.75rem", border: "1px solid var(--border)", borderRadius: "var(--radius)" }}>
                  <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.08em" }}>
                    Occupancy
                  </div>
                  <div style={{ fontSize: "1.25rem", fontWeight: 800 }}>{occupancy}%</div>
                </div>
              </div>

              <div style={{ height: 10 }} />

              <div style={{ height: 10, borderRadius: 999, background: "var(--bg-subtle)", overflow: "hidden" }}>
                <div
                  style={{
                    height: "100%",
                    width: `${Math.min(100, occupancy)}%`,
                    background: occupancy >= 100 ? "var(--danger)" : occupancy >= 80 ? "var(--warning)" : "var(--success)",
                  }}
                />
              </div>

              <div style={{ marginTop: "0.75rem", fontSize: "0.875rem", color: "var(--text-secondary)" }}>
                Use this snapshot to confirm the correct zone before creating the session.
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
