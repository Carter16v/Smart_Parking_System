"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { api, type ParkingSession } from "@/lib/api";
import { ViolationDialog } from "../../components/ViolationDialog";

export default function SessionsPage() {
  const searchParams = useSearchParams();
  const plateFromUrl = searchParams.get("plate") ?? "";
  const [sessions, setSessions] = useState<ParkingSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [zoneFilter, setZoneFilter] = useState<string>("");
  const [plateFilter, setPlateFilter] = useState<string>(plateFromUrl);
  const [fromDate, setFromDate] = useState<string>("");
  const [toDate, setToDate] = useState<string>("");
  const [currentTime, setCurrentTime] = useState(new Date());
  const [violationDialogOpen, setViolationDialogOpen] = useState(false);
  const [selectedSessionId, setSelectedSessionId] = useState<string>("");
  const [recordingViolation, setRecordingViolation] = useState(false);

  useEffect(() => {
    const url = statusFilter ? `/api/sessions?status=${encodeURIComponent(statusFilter)}` : "/api/sessions";
    api<ParkingSession[]>(url)
      .then(setSessions)
      .catch(() => setSessions([]))
      .finally(() => setLoading(false));
  }, [statusFilter]);

  // Timer effect - updates current time every second
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  // Helper functions for countdown calculations
  const getCountdown = (session: ParkingSession) => {
    if (session.status !== "ACTIVE" || !session.startedAt) return null;
    
    const started = new Date(session.startedAt);
    const elapsed = currentTime.getTime() - started.getTime();
    
    // Assume 2-hour parking limit (can be made configurable)
    const parkingLimitMinutes = 120;
    const limitMs = parkingLimitMinutes * 60 * 1000;
    const remainingMs = limitMs - elapsed;
    
    if (remainingMs <= 0) {
      return "TIME'S UP!";
    }
    
    const hours = Math.floor(remainingMs / 3600000);
    const minutes = Math.floor((remainingMs % 3600000) / 60000);
    const seconds = Math.floor((remainingMs % 60000) / 1000);
    
    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  };

  const isTimeUp = (session: ParkingSession) => {
    if (session.status !== "ACTIVE" || !session.startedAt) return false;
    
    const started = new Date(session.startedAt);
    const elapsed = currentTime.getTime() - started.getTime();
    const parkingLimitMinutes = 120;
    const limitMs = parkingLimitMinutes * 60 * 1000;
    
    return elapsed >= limitMs;
  };

  const getElapsedTime = (session: ParkingSession) => {
    if (!session.startedAt) return "00:00:00";
    
    const started = new Date(session.startedAt);
    const endTime = session.endedAt ? new Date(session.endedAt) : currentTime;
    const elapsed = endTime.getTime() - started.getTime();
    
    if (elapsed < 0) return "00:00:00";
    
    const hours = Math.floor(elapsed / 3600000);
    const minutes = Math.floor((elapsed % 3600000) / 60000);
    const seconds = Math.floor((elapsed % 60000) / 1000);
    
    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  };

  // Action handlers
  const handleEndSession = async (sessionId: string) => {
    if (!confirm("Are you sure you want to end this session?")) return;
    
    try {
      await api(`/api/sessions/${sessionId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "ENDED", endedAt: new Date().toISOString() }),
      });
      // Refresh sessions list
      const url = statusFilter ? `/api/sessions?status=${encodeURIComponent(statusFilter)}` : "/api/sessions";
      api<ParkingSession[]>(url)
        .then(setSessions)
        .catch(() => setSessions([]));
    } catch (error) {
      console.error("Failed to end session:", error);
      alert("Failed to end session");
    }
  };

  const handleRecordViolation = async (sessionId: string) => {
    setSelectedSessionId(sessionId);
    setViolationDialogOpen(true);
  };

  const handleViolationSubmit = async (reason: string, violationType: string) => {
    setRecordingViolation(true);
    
    try {
      await api(`/api/violations`, {
        method: "POST",
        body: JSON.stringify({
          sessionId: selectedSessionId,
          reason,
          violationType,
        }),
      });
      alert("Violation recorded successfully");
      setViolationDialogOpen(false);
      // Refresh sessions list
      const url = statusFilter ? `/api/sessions?status=${encodeURIComponent(statusFilter)}` : "/api/sessions";
      api<ParkingSession[]>(url)
        .then(setSessions)
        .catch(() => setSessions([]));
    } catch (error) {
      console.error("Failed to record violation:", error);
      alert("Failed to record violation");
    } finally {
      setRecordingViolation(false);
    }
  };

  // Action button style
  const actionButtonStyle: React.CSSProperties = {
    padding: "0.25rem 0.5rem",
    fontSize: "0.75rem",
    fontWeight: 500,
    border: "none",
    borderRadius: "4px",
    cursor: "pointer",
    textDecoration: "none",
    transition: "all 0.2s ease",
  };

  if (loading) return <p>Loading sessions…</p>;

  const filteredSessions = sessions.filter((s) => {
    if (zoneFilter && !(s.zone?.code ?? "").toLowerCase().includes(zoneFilter.toLowerCase())) return false;
    if (plateFilter && !s.plateNumber.toLowerCase().includes(plateFilter.toLowerCase())) return false;
    const started = new Date(s.startedAt).getTime();
    if (fromDate) {
      const fromStart = new Date(fromDate);
      fromStart.setHours(0, 0, 0, 0);
      if (started < fromStart.getTime()) return false;
    }
    if (toDate) {
      const toEnd = new Date(toDate);
      toEnd.setHours(23, 59, 59, 999);
      if (started > toEnd.getTime()) return false;
    }
    return true;
  });

  const totalSessions = filteredSessions.length;
  const activeCount = filteredSessions.filter((s) => s.status === "ACTIVE").length;
  const paidCount = filteredSessions.filter((s) => s.status === "PAID").length;
  const overdueCount = filteredSessions.filter((s) => s.status === "OVERDUE").length;
  const violationCount = filteredSessions.filter((s) => s.status === "VIOLATION").length;

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.25rem", flexWrap: "wrap", gap: "1rem" }}>
        <h1 style={{ margin: 0, fontSize: "1.5rem" }}>Parking sessions</h1>
        <Link
          href="/dashboard/sessions/new"
          style={{
            padding: "0.5rem 1rem",
            background: "var(--accent)",
            color: "white",
            borderRadius: "var(--radius)",
            fontWeight: 600,
            textDecoration: "none",
            fontSize: "0.9375rem",
          }}
        >
          Add new session
        </Link>
      </div>

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "0.75rem",
          alignItems: "center",
          marginBottom: "1.25rem",
        }}
      >
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          style={{
            padding: "0.5rem 0.75rem",
            background: "var(--surface)",
            border: "1px solid var(--border)",
            borderRadius: "8px",
            color: "var(--text)",
          }}
        >
          <option value="">All statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="PAID">Paid</option>
          <option value="ENDED">Ended</option>
          <option value="OVERDUE">Overdue</option>
          <option value="VIOLATION">Violation</option>
        </select>
        <input
          type="text"
          placeholder="Filter by zone code"
          value={zoneFilter}
          onChange={(e) => setZoneFilter(e.target.value)}
          style={{
            padding: "0.5rem 0.75rem",
            border: "1px solid var(--border)",
            borderRadius: "8px",
            background: "var(--surface)",
            color: "var(--text)",
            minWidth: "160px",
          }}
        />
        <input
          type="text"
          placeholder="Filter by plate"
          value={plateFilter}
          onChange={(e) => setPlateFilter(e.target.value)}
          style={{
            padding: "0.5rem 0.75rem",
            border: "1px solid var(--border)",
            borderRadius: "8px",
            background: "var(--surface)",
            color: "var(--text)",
            minWidth: "160px",
          }}
        />
        <label style={{ fontSize: "0.875rem", color: "var(--text-muted)", marginLeft: "0.25rem" }}>From</label>
        <input
          type="date"
          value={fromDate}
          onChange={(e) => setFromDate(e.target.value)}
          style={{
            padding: "0.5rem 0.75rem",
            border: "1px solid var(--border)",
            borderRadius: "8px",
            background: "var(--surface)",
            color: "var(--text)",
          }}
        />
        <label style={{ fontSize: "0.875rem", color: "var(--text-muted)" }}>To</label>
        <input
          type="date"
          value={toDate}
          onChange={(e) => setToDate(e.target.value)}
          style={{
            padding: "0.5rem 0.75rem",
            border: "1px solid var(--border)",
            borderRadius: "8px",
            background: "var(--surface)",
            color: "var(--text)",
          }}
        />
      </div>

      {filteredSessions.length > 0 && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))",
            gap: "1rem",
            marginBottom: "1.5rem",
          }}
        >
          <StatCard title="Total sessions" value={totalSessions} />
          <StatCard title="Active" value={activeCount} />
          <StatCard title="Paid" value={paidCount} />
          <StatCard title="Overdue" value={overdueCount} />
          <StatCard title="Violations" value={violationCount} />
        </div>
      )}

      {filteredSessions.length === 0 ? (
        <p style={{ color: "var(--text-muted)" }}>No sessions found.</p>
      ) : (
        <div style={{ border: "1px solid var(--border)", borderRadius: "10px", overflow: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: "640px" }}>
            <thead>
              <tr style={{ background: "var(--surface)" }}>
                <th style={thStyle}>Plate</th>
                <th style={thStyle}>Zone</th>
                <th style={thStyle}>Started</th>
                <th style={thStyle}>Elapsed</th>
                <th style={thStyle}>Countdown</th>
                <th style={thStyle}>Ended</th>
                <th style={thStyle}>Paid (min)</th>
                <th style={thStyle}>Status</th>
                <th style={thStyle}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredSessions.map((s) => (
                <tr key={s.id} style={{ borderTop: "1px solid var(--border)" }}>
                  <td style={tdStyle}>{s.plateNumber}</td>
                  <td style={tdStyle}>{s.zone?.code ?? "-"}</td>
                  <td style={tdStyle}>{new Date(s.startedAt).toLocaleString()}</td>
                  <td style={{ ...tdStyle, fontFamily: "'Monaco', 'Menlo', 'Ubuntu Mono', monospace", fontSize: "0.875rem" }}>
                    {getElapsedTime(s)}
                  </td>
                  <td style={{ 
                    ...tdStyle, 
                    fontFamily: "'Monaco', 'Menlo', 'Ubuntu Mono', monospace", 
                    fontSize: "0.875rem",
                    fontWeight: isTimeUp(s) ? 700 : 600,
                    color: isTimeUp(s) ? "var(--danger)" : getCountdown(s) === "TIME'S UP!" ? "var(--danger)" : "var(--text)"
                  }}>
                    {getCountdown(s) || "—"}
                  </td>
                  <td style={tdStyle}>{s.endedAt ? new Date(s.endedAt).toLocaleString() : "—"}</td>
                  <td style={tdStyle}>{s.paidMinutes}</td>
                  <td style={tdStyle}>
                    <span style={statusStyle(s.status)}>{s.status}</span>
                  </td>
                  <td style={{ ...tdStyle, padding: "0.5rem" }}>
                    <div style={{ display: "flex", gap: "0.25rem", flexWrap: "wrap" }}>
                      <Link
                        href={`/dashboard/sessions/${s.id}`}
                        style={{
                          ...actionButtonStyle,
                          background: "var(--accent)",
                          color: "white",
                        }}
                        title="View session details"
                      >
                        View
                      </Link>
                      {s.status === "ACTIVE" && (
                        <button
                          onClick={() => handleEndSession(s.id)}
                          style={{
                            ...actionButtonStyle,
                            background: "var(--success)",
                            color: "white",
                          }}
                          title="End this session"
                        >
                          End
                        </button>
                      )}
                      {s.status === "ACTIVE" && (
                        <button
                          onClick={() => handleRecordViolation(s.id)}
                          style={{
                            ...actionButtonStyle,
                            background: "var(--danger)",
                            color: "white",
                          }}
                          title="Record violation"
                        >
                          Violation
                        </button>
                      )}
                      {s.status === "OVERDUE" && (
                        <button
                          onClick={() => handleRecordViolation(s.id)}
                          style={{
                            ...actionButtonStyle,
                            background: "var(--danger)",
                            color: "white",
                          }}
                          title="Record violation"
                        >
                          Violation
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      
      <ViolationDialog
        isOpen={violationDialogOpen}
        onClose={() => setViolationDialogOpen(false)}
        onSubmit={handleViolationSubmit}
        loading={recordingViolation}
      />
    </div>
  );
}

function statusStyle(status: string): React.CSSProperties {
  const colors: Record<string, string> = {
    ACTIVE: "var(--accent)",
    PAID: "var(--success)",
    ENDED: "var(--text-muted)",
    OVERDUE: "#f59e0b",
    VIOLATION: "var(--danger)",
  };
  return { color: colors[status] ?? "var(--text-muted)" };
}

function StatCard({ title, value }: { title: string; value: number }) {
  return (
    <div
      style={{
        background:
          "radial-gradient(circle at 0 0, rgba(56,189,248,0.16), transparent 55%) , var(--surface)",
        border: "1px solid var(--border)",
        borderRadius: "12px",
        padding: "1rem 1.1rem",
        boxShadow: "var(--shadow)",
        display: "flex",
        flexDirection: "column",
        gap: "0.4rem",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ fontSize: "0.8rem", color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.08em" }}>
          {title}
        </div>
        <div
          style={{
            width: 26,
            height: 26,
            borderRadius: "999px",
            background: "rgba(15,23,42,0.06)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: "0.75rem",
            color: "var(--text-muted)",
            fontWeight: 600,
          }}
        >
          {String(title.charAt(0)).toUpperCase()}
        </div>
      </div>
      <div style={{ fontSize: "1.6rem", fontWeight: 650, color: "var(--text)", letterSpacing: "-0.03em" }}>
        {Number(value).toLocaleString()}
      </div>
    </div>
  );
}

const thStyle: React.CSSProperties = { textAlign: "left", padding: "0.75rem 1rem", fontSize: "0.9rem" };
const tdStyle: React.CSSProperties = { padding: "0.75rem 1rem" };
