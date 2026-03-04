"use client";

import { useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { api, ApiError, getDeviceId, type Violation, type ParkingSession } from "@/lib/api";
import { enqueueCreateViolation } from "@/lib/offline-queue";

const DEFAULT_TYPES = ["No Payment", "Overstay", "Wrong Zone"];

export default function IssueViolationPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const sessionId = searchParams.get("sessionId") ?? "";
  const initialPlate = (searchParams.get("plate") ?? "").trim().toUpperCase();

  const [session, setSession] = useState<ParkingSession | null>(null);
  const [zones, setZones] = useState<{ id: string; name: string; code: string }[]>([]);
  const [zoneId, setZoneId] = useState("");
  const [plateNumber, setPlateNumber] = useState(initialPlate);
  const [types, setTypes] = useState<string[]>(DEFAULT_TYPES);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [violationType, setViolationType] = useState(DEFAULT_TYPES[0]);
  const [fineAmountCents, setFineAmountCents] = useState("");
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [photoUrl, setPhotoUrl] = useState("");
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [locationError, setLocationError] = useState("");
  const [capturingLocation, setCapturingLocation] = useState(false);

  useEffect(() => {
    api<string[]>("/api/violations/types").then(setTypes).catch(() => {});
    api<{ id: string; name: string; code: string }[]>("/api/zones")
      .then((list) =>
        setZones((list ?? []).filter((z: any) => z?.enabled !== false).map((z) => ({ id: z.id, name: z.name, code: z.code })))
      )
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!sessionId) return;
    api<ParkingSession>(`/api/sessions/${sessionId}`)
      .then(setSession)
      .catch(() => setSession(null));
  }, [sessionId]);

  useEffect(() => {
    if (!session && zones.length > 0 && !zoneId) setZoneId(zones[0].id);
  }, [session, zones, zoneId]);

  function captureLocation() {
    setLocationError("");
    setCapturingLocation(true);
    if (!navigator.geolocation) {
      setLocationError("Geolocation not supported");
      setCapturingLocation(false);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(pos.coords.latitude);
        setLongitude(pos.coords.longitude);
        setCapturingLocation(false);
      },
      () => {
        setLocationError("Could not get location");
        setCapturingLocation(false);
      },
      { enableHighAccuracy: true }
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!reason.trim()) return;
    if (!sessionId) {
      if (!zoneId || !plateNumber.trim()) {
        setError("Zone and plate number are required for no-session violation.");
        return;
      }
    }
    setError("");
    setSubmitting(true);
    const fine = fineAmountCents.trim() ? Math.round(parseFloat(fineAmountCents) * 100) : undefined;
    const payload = {
      ...(sessionId ? { sessionId } : { zoneId, plateNumber: plateNumber.trim().toUpperCase() }),
      reason: reason.trim(),
      violationType: violationType || undefined,
      fineAmountCents: fine,
      notes: notes.trim() || undefined,
      photoUrl: photoUrl.trim() || undefined,
      latitude: latitude ?? undefined,
      longitude: longitude ?? undefined,
      deviceId: getDeviceId(),
    };
    if (!navigator.onLine) {
      enqueueCreateViolation(payload);
      setSubmitting(false);
      router.push("/dashboard/violations");
      return;
    }
    try {
      await api<Violation>("/api/violations", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      router.push("/dashboard/violations");
    } catch (err: unknown) {
      if (!(err instanceof ApiError)) {
        enqueueCreateViolation(payload);
        router.push("/dashboard/violations");
      } else {
        setError(err.message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <h1 style={{ margin: "0 0 1rem", fontSize: "1.5rem", fontWeight: 700 }}>Issue violation</h1>
      <div className="card">
        {session ? (
          <div style={{ marginBottom: "1rem", padding: "0.75rem", background: "var(--bg-subtle)", borderRadius: "var(--radius)", fontSize: "0.875rem" }}>
            <strong>Plate:</strong> {session.plateNumber} · <strong>Zone:</strong> {session.zone?.name ?? session.zone?.code ?? session.zoneId}
            {" · "}<strong>Started:</strong> {new Date(session.startedAt).toLocaleString()}
            {session.endedAt && <> · <strong>Ended:</strong> {new Date(session.endedAt).toLocaleString()}</>}
          </div>
        ) : (
          <div style={{ marginBottom: "1rem", padding: "0.75rem", background: "var(--bg-subtle)", borderRadius: "var(--radius)", fontSize: "0.875rem" }}>
            <strong>No active session found.</strong> Record parking-without-session violation.
          </div>
        )}
        <form onSubmit={handleSubmit}>
          {error && <div className="alert-error">{error}</div>}
          {!session && (
            <>
              <div className="form-group">
                <label>Zone</label>
                <select
                  value={zoneId}
                  onChange={(e) => setZoneId(e.target.value)}
                  style={{ width: "100%", padding: "0.5rem" }}
                >
                  {zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.code} · {z.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label>Plate number</label>
                <input
                  type="text"
                  value={plateNumber}
                  onChange={(e) => setPlateNumber(e.target.value.toUpperCase())}
                  required
                  placeholder="e.g. ABC 123"
                />
              </div>
            </>
          )}
          <div className="form-group">
            <label>Violation type</label>
            <select value={violationType} onChange={(e) => setViolationType(e.target.value)} style={{ width: "100%", padding: "0.5rem" }}>
              {types.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label>Reason (required)</label>
            <input type="text" value={reason} onChange={(e) => setReason(e.target.value)} required placeholder="Short reason" />
          </div>
          <div className="form-group">
            <label>Fine amount (USD)</label>
            <input type="number" step="0.01" min="0" value={fineAmountCents} onChange={(e) => setFineAmountCents(e.target.value)} placeholder="0.00" />
          </div>
          <div className="form-group">
            <label>Notes</label>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} style={{ width: "100%", padding: "0.5rem" }} placeholder="Optional notes" />
          </div>
          <div className="form-group">
            <label>Photo URL (optional)</label>
            <input type="url" value={photoUrl} onChange={(e) => setPhotoUrl(e.target.value)} placeholder="https://..." />
          </div>
          <div className="form-group">
            <label>GPS location</label>
            <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap" }}>
              <button type="button" onClick={captureLocation} disabled={capturingLocation} className="btn-primary" style={{ padding: "0.4rem 0.75rem" }}>
                {capturingLocation ? "Getting location…" : "Capture my location"}
              </button>
              {(latitude != null && longitude != null) && (
                <span style={{ fontSize: "0.875rem", color: "var(--text-muted)" }}>
                  {latitude.toFixed(5)}, {longitude.toFixed(5)}
                </span>
              )}
            </div>
            {locationError && <div style={{ fontSize: "0.875rem", color: "var(--danger)", marginTop: "0.25rem" }}>{locationError}</div>}
          </div>
          <div style={{ display: "flex", gap: "0.75rem", marginTop: "1rem" }}>
            <button type="submit" className="btn-primary" disabled={submitting}>
              {submitting ? "Saving…" : "Issue violation"}
            </button>
            <Link href="/dashboard/violations" style={{ alignSelf: "center" }}>Cancel</Link>
          </div>
        </form>
      </div>
    </div>
  );
}
