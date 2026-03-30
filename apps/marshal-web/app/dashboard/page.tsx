"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { api, ApiError, type ParkingSession, type MarshalAnalytics, type PlateRecord } from "@/lib/api";

type SessionStatus = "active" | "expiring" | "expired" | "overstayed" | "none";

const EXPIRING_MINUTES = 15;

function getSessionStatus(session: ParkingSession | null): SessionStatus {
  if (!session) return "none";
  if (session.status === "VIOLATION" || session.status === "ENDED") return "expired";
  if (session.status !== "ACTIVE" && session.status !== "PAID" && session.status !== "OVERDUE") return "none";
  const end = session.endedAt ? new Date(session.endedAt) : null;
  const now = new Date();
  if (session.status === "OVERDUE" && end && end < now) return "overstayed";
  if (!end) return "active";
  if (end < now) return "expired";
  const minsLeft = (end.getTime() - now.getTime()) / 60000;
  if (minsLeft <= EXPIRING_MINUTES) return "expiring";
  return "active";
}

function statusLabel(status: SessionStatus): string {
  switch (status) {
    case "active": return "Active & Paid";
    case "expiring": return "Expiring soon";
    case "expired": return "Expired";
    case "overstayed": return "Overstayed";
    default: return "No active session";
  }
}

function statusClass(status: SessionStatus): string {
  switch (status) {
    case "active": return "status-active";
    case "expiring": return "status-expiring";
    case "expired": return "status-expired";
    case "overstayed": return "status-expired";
    default: return "status-none";
  }
}

function StatusBadge({ status }: { status: SessionStatus }) {
  const dotClass =
    status === "active" ? "green" : status === "expiring" ? "yellow" : status === "expired" || status === "overstayed" ? "red" : "gray";
  return (
    <span className={`status-badge ${statusClass(status)}`}>
      <span className={`status-dot ${dotClass}`} />
      {statusLabel(status)}
    </span>
  );
}

export default function DashboardPage() {
  const searchParams = useSearchParams();
  const plateFromUrl = searchParams.get("plate") ?? "";
  const [plate, setPlate] = useState(plateFromUrl);
  const [searching, setSearching] = useState(false);
  const [sessions, setSessions] = useState<ParkingSession[]>([]);
  const [error, setError] = useState("");
  const [analytics, setAnalytics] = useState<MarshalAnalytics | null>(null);
  const [plates, setPlates] = useState<PlateRecord[]>([]);
  const [platesLoading, setPlatesLoading] = useState(false);
  const [showPlateSuggestions, setShowPlateSuggestions] = useState(false);
  const hasSearchedForUrlPlate = useRef(false);

  const loadAnalytics = () => {
    api<MarshalAnalytics>("/api/marshal/analytics")
      .then(setAnalytics)
      .catch(() => setAnalytics(null));
  };
  useEffect(() => { loadAnalytics(); }, []);
  useEffect(() => {
    const t = setInterval(loadAnalytics, 30 * 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    setPlatesLoading(true);
    api<PlateRecord[]>("/api/plates")
      .then((rows) => setPlates(Array.isArray(rows) ? rows : []))
      .catch(() => setPlates([]))
      .finally(() => setPlatesLoading(false));
  }, []);

  useEffect(() => {
    if (!plateFromUrl || hasSearchedForUrlPlate.current) return;
    hasSearchedForUrlPlate.current = true;
    setPlate(plateFromUrl);
    setError("");
    setSearching(true);
    setSessions([]);
    api<ParkingSession[]>(`/api/sessions?plate=${encodeURIComponent(plateFromUrl)}`)
      .then((list) => setSessions(Array.isArray(list) ? list : []))
      .catch(() => setError("Search failed"))
      .finally(() => setSearching(false));
  }, [plateFromUrl]);

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!plate.trim()) return;
    setError("");
    setSearching(true);
    setSessions([]);
    try {
      const list = await api<ParkingSession[]>(`/api/sessions?plate=${encodeURIComponent(plate.trim())}`);
      setSessions(Array.isArray(list) ? list : []);
      loadAnalytics();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Search failed");
    } finally {
      setSearching(false);
    }
  }

  const activeSession = sessions.find(
    (s) => s.status === "ACTIVE" || s.status === "PAID" || s.status === "OVERDUE"
  );
  const status = getSessionStatus(activeSession ?? sessions[0] ?? null);

  return (
    <div>
      <h1 style={{ margin: "0 0 1.5rem", fontSize: "1.5rem", fontWeight: 700 }}>Verify vehicle</h1>

      {analytics && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))", gap: "1rem", marginBottom: "1.5rem" }}>
          <div className="card" style={{ marginBottom: 0 }}>
            <div style={{ fontSize: "0.875rem", color: "var(--text-muted)" }}>Violations today</div>
            <div style={{ fontSize: "1.5rem", fontWeight: 700 }}>{analytics.violationsIssuedToday}</div>
          </div>
          <div className="card" style={{ marginBottom: 0 }}>
            <div style={{ fontSize: "0.875rem", color: "var(--text-muted)" }}>Fines today</div>
            <div style={{ fontSize: "1.5rem", fontWeight: 700 }}>${(analytics.todayFinesCents / 100).toFixed(2)}</div>
          </div>
          <div className="card" style={{ marginBottom: 0 }}>
            <div style={{ fontSize: "0.875rem", color: "var(--text-muted)" }}>Compliance</div>
            <div style={{ fontSize: "1.5rem", fontWeight: 700 }}>{analytics.complianceRate}%</div>
          </div>
        </div>
      )}

      <div className="card">
        <h2>Search by plate</h2>
        <form onSubmit={handleSearch} style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", alignItems: "flex-end" }}>
          <div className="form-group" style={{ marginBottom: 0, minWidth: 200 }}>
            <label htmlFor="plate">Plate number</label>
            <div style={{ position: "relative" }}>
              <input
                id="plate"
                type="text"
                value={plate}
                onChange={(e) => {
                  setPlate(e.target.value.toUpperCase());
                  setShowPlateSuggestions(true);
                }}
                onFocus={() => setShowPlateSuggestions(true)}
                onBlur={() => setTimeout(() => setShowPlateSuggestions(false), 120)}
                placeholder={platesLoading ? "Loading plates…" : "Search plates (type to filter)"}
                autoFocus
              />
              {showPlateSuggestions && plates.length > 0 && (
                <div
                  style={{
                    position: "absolute",
                    top: "100%",
                    left: 0,
                    right: 0,
                    marginTop: 6,
                    background: "var(--surface)",
                    border: "1px solid var(--border)",
                    borderRadius: "var(--radius)",
                    boxShadow: "var(--shadow-md)",
                    maxHeight: 260,
                    overflow: "auto",
                    zIndex: 20,
                  }}
                >
                  {plates
                    .filter((p) => p.plateNumber.toLowerCase().includes(plate.trim().toLowerCase()))
                    .slice(0, 20)
                    .map((p) => (
                      <button
                        key={p.plateNumber}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          setPlate(p.plateNumber);
                          setShowPlateSuggestions(false);
                        }}
                        style={{
                          width: "100%",
                          textAlign: "left",
                          padding: "0.6rem 0.75rem",
                          border: "none",
                          background: "transparent",
                          cursor: "pointer",
                        }}
                      >
                        <div style={{ fontWeight: 700 }}>{p.plateNumber}</div>
                        <div style={{ fontSize: "0.8125rem", color: "var(--text-muted)" }}>
                          Sessions: {p.sessionCount}
                          {p.lastZoneCode ? ` · Last zone: ${p.lastZoneCode}` : ""}
                          {p.lastStatus ? ` · ${p.lastStatus}` : ""}
                        </div>
                      </button>
                    ))}
                  {plates.filter((p) => p.plateNumber.toLowerCase().includes(plate.trim().toLowerCase())).length === 0 && (
                    <div style={{ padding: "0.75rem", color: "var(--text-muted)", fontSize: "0.875rem" }}>
                      No matching plates.
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
          <button type="submit" className="btn-primary" disabled={searching}>
            {searching ? "Searching…" : "Search"}
          </button>
          <Link href="/dashboard/sessions/new" className="btn-primary" style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}>
            New session
          </Link>
        </form>
        {error && <div className="alert-error" style={{ marginTop: "0.75rem" }}>{error}</div>}
      </div>

      {sessions.length > 0 && (
        <div className="card">
          <h2>Result: {plate.trim()}</h2>
          <div style={{ marginBottom: "1rem" }}>
            <StatusBadge status={status} />
          </div>
          {sessions.map((session) => (
            <div
              key={session.id}
              style={{
                border: "1px solid var(--border)",
                borderRadius: "var(--radius)",
                padding: "1rem",
                marginBottom: "0.75rem",
              }}
            >
              <div style={{ display: "flex", flexWrap: "wrap", gap: "1rem", alignItems: "center", marginBottom: "0.5rem" }}>
                <strong>Zone:</strong> {session.zone?.name ?? session.zone?.code ?? session.zoneId}
                <strong>Start:</strong> {new Date(session.startedAt).toLocaleString()}
                <strong>Expiry:</strong> {session.endedAt ? new Date(session.endedAt).toLocaleString() : "—"}
                <strong>Payment:</strong> {session.amountPaidCents != null ? `$${(session.amountPaidCents / 100).toFixed(2)}` : "—"}
              </div>
              <div style={{ fontSize: "0.875rem", color: "var(--text-muted)" }}>
                Status: {session.status} · Paid minutes: {session.paidMinutes}
              </div>
              {(["expired", "overstayed", "expiring"].includes(getSessionStatus(session))) && (
                <div style={{ marginTop: "0.75rem" }}>
                  <Link href={`/dashboard/violations/issue?sessionId=${session.id}`} className="btn-danger" style={{ display: "inline-block", textDecoration: "none" }}>
                    Issue violation
                  </Link>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {sessions.length === 0 && plate && !searching && (
        <div className="card">
          <p style={{ margin: 0, color: "var(--text-secondary)" }}>No sessions found for this plate.</p>
          <StatusBadge status="none" />
          <div style={{ marginTop: "0.75rem" }}>
            <Link
              href={`/dashboard/violations/issue?plate=${encodeURIComponent(plate.trim())}`}
              className="btn-danger"
              style={{ display: "inline-block", textDecoration: "none" }}
            >
              Record no-session violation
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
