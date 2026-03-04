"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { api, type ParkingSession } from "@/lib/api";
import { ViolationDialog } from "../../../components/ViolationDialog";

export default function SessionDetailPage() {
  const params = useParams();
  const router = useRouter();
  const sessionId = params.id as string;
  const [session, setSession] = useState<ParkingSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>("");
  const [violationDialogOpen, setViolationDialogOpen] = useState(false);
  const [recordingViolation, setRecordingViolation] = useState(false);
  const [showPlateHistory, setShowPlateHistory] = useState(false);
  const [plateHistory, setPlateHistory] = useState<ParkingSession[]>([]);
  const [plateHistoryLoading, setPlateHistoryLoading] = useState(false);

  useEffect(() => {
    const fetchSession = async () => {
      try {
        const sessionData = await api<ParkingSession>(`/api/sessions/${sessionId}`);
        setSession(sessionData);
      } catch (err) {
        setError("Failed to load session details");
        console.error("Error fetching session:", err);
      } finally {
        setLoading(false);
      }
    };

    if (sessionId) {
      fetchSession();
    }
  }, [sessionId]);

  const handleEndSession = async () => {
    if (!confirm("Are you sure you want to end this session?")) return;
    
    try {
      await api(`/api/sessions/${sessionId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "ENDED", endedAt: new Date().toISOString() }),
      });
      // Refresh session data
      const updatedSession = await api<ParkingSession>(`/api/sessions/${sessionId}`);
      setSession(updatedSession);
    } catch (error) {
      console.error("Failed to end session:", error);
      alert("Failed to end session");
    }
  };

  const handleRecordViolation = async () => {
    setViolationDialogOpen(true);
  };

  const handleViolationSubmit = async (reason: string, violationType: string) => {
    setRecordingViolation(true);
    
    try {
      await api(`/api/violations`, {
        method: "POST",
        body: JSON.stringify({
          sessionId,
          reason,
          violationType,
        }),
      });
      alert("Violation recorded successfully");
      setViolationDialogOpen(false);
      // Refresh session data
      const updatedSession = await api<ParkingSession>(`/api/sessions/${sessionId}`);
      setSession(updatedSession);
    } catch (error) {
      console.error("Failed to record violation:", error);
      alert("Failed to record violation");
    } finally {
      setRecordingViolation(false);
    }
  };

  const loadPlateHistory = async () => {
    if (!session?.plateNumber) return;
    setPlateHistoryLoading(true);
    try {
      const sessions = await api<ParkingSession[]>(
        `/api/sessions?plate=${encodeURIComponent(session.plateNumber)}`
      );
      setPlateHistory(sessions);
    } catch (error) {
      console.error("Failed to load plate history:", error);
      alert("Failed to load plate history");
    } finally {
      setPlateHistoryLoading(false);
    }
  };

  if (loading) return <p>Loading session details…</p>;
  if (error) return <p style={{ color: "var(--danger)" }}>{error}</p>;
  if (!session) return <p>Session not found</p>;

  const statusColor = {
    ACTIVE: "var(--accent)",
    PAID: "var(--success)",
    ENDED: "var(--text-muted)",
    OVERDUE: "#f59e0b",
    VIOLATION: "var(--danger)",
  }[session.status] ?? "var(--text-muted)";

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.5rem", flexWrap: "wrap", gap: "1rem" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
          <Link
            href="/dashboard/sessions"
            style={{
              padding: "0.5rem 1rem",
              background: "var(--surface)",
              border: "1px solid var(--border)",
              borderRadius: "var(--radius)",
              color: "var(--text)",
              textDecoration: "none",
              fontSize: "0.9375rem",
            }}
          >
            ← Back to sessions
          </Link>
          <h1 style={{ margin: 0, fontSize: "1.5rem" }}>Session Details</h1>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "1.5rem" }}>
        {/* Session Information Card */}
        <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: "12px", padding: "1.5rem" }}>
          <h2 style={{ margin: "0 0 1rem 0", fontSize: "1.125rem", color: "var(--text)" }}>Session Information</h2>
          
          <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ color: "var(--text-muted)", fontSize: "0.875rem" }}>Session ID:</span>
              <span style={{ fontFamily: "'Monaco', 'Menlo', 'Ubuntu Mono', monospace", fontSize: "0.875rem" }}>{session.id}</span>
            </div>
            
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ color: "var(--text-muted)", fontSize: "0.875rem" }}>Plate Number:</span>
              <span style={{ fontWeight: 600 }}>{session.plateNumber}</span>
            </div>
            
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ color: "var(--text-muted)", fontSize: "0.875rem" }}>Zone:</span>
              <span style={{ fontWeight: 600 }}>{session.zone?.code ?? "N/A"}</span>
            </div>
            
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ color: "var(--text-muted)", fontSize: "0.875rem" }}>Status:</span>
              <span style={{ color: statusColor, fontWeight: 600 }}>{session.status}</span>
            </div>
            
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ color: "var(--text-muted)", fontSize: "0.875rem" }}>Paid Minutes:</span>
              <span style={{ fontWeight: 600 }}>{session.paidMinutes ?? "N/A"}</span>
            </div>
          </div>
        </div>

        {/* Timing Information Card */}
        <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: "12px", padding: "1.5rem" }}>
          <h2 style={{ margin: "0 0 1rem 0", fontSize: "1.125rem", color: "var(--text)" }}>Timing Information</h2>
          
          <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <span style={{ color: "var(--text-muted)", fontSize: "0.875rem" }}>Started At:</span>
              <span style={{ textAlign: "right", fontSize: "0.875rem" }}>
                {new Date(session.startedAt).toLocaleString()}
              </span>
            </div>
            
            {session.endedAt && (
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                <span style={{ color: "var(--text-muted)", fontSize: "0.875rem" }}>Ended At:</span>
                <span style={{ textAlign: "right", fontSize: "0.875rem" }}>
                  {new Date(session.endedAt).toLocaleString()}
                </span>
              </div>
            )}
            
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ color: "var(--text-muted)", fontSize: "0.875rem" }}>Duration:</span>
              <span style={{ fontFamily: "'Monaco', 'Menlo', 'Ubuntu Mono', monospace", fontSize: "0.875rem" }}>
                {session.endedAt 
                  ? Math.floor((new Date(session.endedAt).getTime() - new Date(session.startedAt).getTime()) / 60000)
                  : Math.floor((new Date().getTime() - new Date(session.startedAt).getTime()) / 60000)
                } min
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Actions Section */}
      <div style={{ marginTop: "2rem" }}>
        <h2 style={{ margin: "0 0 1rem 0", fontSize: "1.125rem", color: "var(--text)" }}>Actions</h2>
        <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
          
          {session.status === "ACTIVE" && (
            <button
              onClick={handleEndSession}
              style={{
                padding: "0.5rem 1rem",
                background: "var(--success)",
                color: "white",
                border: "none",
                borderRadius: "6px",
                fontWeight: 600,
                cursor: "pointer",
                fontSize: "0.9375rem",
              }}
            >
              End Session
            </button>
          )}
          
          {(session.status === "ACTIVE" || session.status === "OVERDUE") && (
            <button
              onClick={handleRecordViolation}
              style={{
                padding: "0.5rem 1rem",
                background: "var(--danger)",
                color: "white",
                border: "none",
                borderRadius: "6px",
                fontWeight: 600,
                cursor: "pointer",
                fontSize: "0.9375rem",
              }}
            >
              Record Violation
            </button>
          )}
          
          <button
            type="button"
            onClick={() => {
              const next = !showPlateHistory;
              setShowPlateHistory(next);
              if (next && plateHistory.length === 0) void loadPlateHistory();
            }}
            style={{
              padding: "0.5rem 1rem",
              background: "var(--accent)",
              color: "white",
              border: "none",
              borderRadius: "6px",
              fontWeight: 600,
              cursor: "pointer",
              fontSize: "0.9375rem",
            }}
          >
            {showPlateHistory ? "Hide Plate History" : "View Plate History"}
          </button>
        </div>
      </div>

      {showPlateHistory && (
        <div style={{ marginTop: "2rem" }}>
          <h2 style={{ margin: "0 0 1rem 0", fontSize: "1.125rem", color: "var(--text)" }}>
            Plate History ({session.plateNumber})
          </h2>
          <div
            style={{
              background: "var(--surface)",
              border: "1px solid var(--border)",
              borderRadius: "12px",
              overflow: "hidden",
            }}
          >
            {plateHistoryLoading ? (
              <div style={{ padding: "1rem", color: "var(--text-muted)" }}>Loading history…</div>
            ) : plateHistory.length === 0 ? (
              <div style={{ padding: "1rem", color: "var(--text-muted)" }}>No history found for this plate.</div>
            ) : (
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ background: "var(--bg-subtle)" }}>
                    <th style={thStyle}>Session ID</th>
                    <th style={thStyle}>Zone</th>
                    <th style={thStyle}>Started</th>
                    <th style={thStyle}>Ended</th>
                    <th style={thStyle}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {plateHistory.map((s) => (
                    <tr key={s.id} style={{ borderTop: "1px solid var(--border)" }}>
                      <td style={tdStyle}>
                        {s.id === session.id ? (
                          <strong>{s.id}</strong>
                        ) : (
                          <Link href={`/dashboard/sessions/${s.id}`}>{s.id}</Link>
                        )}
                      </td>
                      <td style={tdStyle}>{s.zone?.code ?? "N/A"}</td>
                      <td style={tdStyle}>{new Date(s.startedAt).toLocaleString()}</td>
                      <td style={tdStyle}>{s.endedAt ? new Date(s.endedAt).toLocaleString() : "—"}</td>
                      <td style={tdStyle}>{s.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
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

const thStyle: React.CSSProperties = {
  textAlign: "left",
  padding: "0.7rem 0.9rem",
  fontSize: "0.875rem",
  color: "var(--text-muted)",
  fontWeight: 600,
};

const tdStyle: React.CSSProperties = {
  padding: "0.7rem 0.9rem",
  fontSize: "0.875rem",
};
