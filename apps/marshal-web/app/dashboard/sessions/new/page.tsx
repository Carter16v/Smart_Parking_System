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

  return (
    <div>
      <h1 style={{ margin: "0 0 1rem", fontSize: "1.5rem", fontWeight: 700 }}>New session</h1>
      <p style={{ color: "var(--text-secondary)", marginBottom: "1.5rem" }}>
        Register a vehicle that has started parking in a zone.
      </p>
      <div className="card">
        <form onSubmit={handleSubmit}>
          {error && <div className="alert-error">{error}</div>}
          <div className="form-group">
            <label htmlFor="zone">Zone (required)</label>
            <select
              id="zone"
              value={zoneId}
              onChange={(e) => setZoneId(e.target.value)}
              required
              style={{ width: "100%", padding: "0.5rem" }}
            >
              <option value="">Select zone</option>
              {zones.map((z) => (
                <option key={z.id} value={z.id}>{z.name} ({z.code})</option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label htmlFor="plate">Plate number (required)</label>
            <input
              id="plate"
              type="text"
              value={plateNumber}
              onChange={(e) => setPlateNumber(e.target.value)}
              required
              placeholder="e.g. ABC 123"
            />
          </div>
          <div className="form-group">
            <label htmlFor="startedAt">Start time (optional)</label>
            <input
              id="startedAt"
              type="datetime-local"
              value={startedAt}
              onChange={(e) => setStartedAt(e.target.value)}
            />
            <span style={{ fontSize: "0.8125rem", color: "var(--text-muted)", marginLeft: "0.5rem" }}>Leave empty for now</span>
          </div>
          <div style={{ display: "flex", gap: "0.75rem", marginTop: "1rem" }}>
            <button type="submit" className="btn-primary" disabled={submitting}>
              {submitting ? "Creating…" : "Create session"}
            </button>
            <Link href="/dashboard" style={{ alignSelf: "center" }}>Cancel</Link>
          </div>
        </form>
      </div>
      {zones.length === 0 && <p style={{ color: "var(--text-muted)" }}>No zones available. Contact admin to add zones.</p>}
    </div>
  );
}
