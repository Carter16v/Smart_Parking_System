"use client";

import { useEffect, useState } from "react";
import { api, ApiError, type OccupancySnapshotEntry } from "@/lib/api";

const PAGE_SIZE = 25;

export default function OccupancySnapshotsPage() {
  const [data, setData] = useState<{ snapshots: OccupancySnapshotEntry[]; total: number; source?: string; persisted?: boolean } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [captureBusy, setCaptureBusy] = useState(false);
  const [captureMsg, setCaptureMsg] = useState("");
  const [offset, setOffset] = useState(0);
  const [zoneIdFilter, setZoneIdFilter] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [zones, setZones] = useState<{ id: string; code: string }[]>([]);

  // Function to get zone code by ID
  function getZoneCode(zoneId: string): string {
    const zone = zones.find(z => z.id === zoneId);
    return zone?.code || zoneId;
  }

  // Load zones for mapping
  useEffect(() => {
    api<{ id: string; code: string }[]>("/api/zones")
      .then(setZones)
      .catch(() => setZones([]));
  }, []);

  function load(off = 0, append = false) {
    if (!append) setLoading(true);
    setError("");
    const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(off) });
    if (zoneIdFilter) params.set("zoneId", zoneIdFilter);
    if (fromDate) params.set("from", fromDate);
    if (toDate) params.set("to", toDate);
    api<{ snapshots: OccupancySnapshotEntry[]; total: number; source?: string; persisted?: boolean }>(`/api/occupancy-snapshots?${params}`)
      .then((res) => {
        setData((prev) => (append && prev ? { snapshots: [...prev.snapshots, ...res.snapshots], total: res.total } : res));
        setOffset(off);
      })
      .catch((err) => {
        setData(null);
        setError(err instanceof ApiError ? err.message : "Failed to load");
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load(0, false);
  }, [zoneIdFilter, fromDate, toDate]);

  async function captureNow() {
    setCaptureMsg("");
    setCaptureBusy(true);
    try {
      const res = await api<{ ok: boolean; count: number; capturedAt: string }>("/api/occupancy-snapshots/capture", {
        method: "POST",
      });
      setCaptureMsg(`Captured ${res.count} snapshot rows at ${new Date(res.capturedAt).toLocaleString()}.`);
      load(0, false);
    } catch (err) {
      setCaptureMsg(err instanceof ApiError ? err.message : "Failed to capture snapshots.");
    } finally {
      setCaptureBusy(false);
    }
  }

  const snapshots = data?.snapshots ?? [];
  const total = data?.total ?? 0;

  // Calculate statistics
  const totalSnapshots = snapshots.length;
  const uniqueZones = [...new Set(snapshots.map(s => s.zoneId))].length;
  const totalOccupied = snapshots.reduce((sum, s) => sum + s.occupied, 0);
  const averageOccupancy = totalSnapshots > 0 ? Math.round(totalOccupied / totalSnapshots) : 0;
  const latestSnapshot = snapshots.length > 0 ? snapshots[0] : null;

  return (
    <div style={{ padding: "2rem" }}>
      <h1 style={{ margin: "0 0 1.5rem", fontSize: "1.5rem", fontWeight: 700 }}>Occupancy snapshots</h1>
      <p style={{ marginBottom: "1rem", fontSize: "0.875rem", color: "var(--text-muted)" }}>Historical occupancy records per zone. Use Simulation → Reset occupancy to clear.</p>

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
            Total Snapshots
          </div>
          <div style={{ fontSize: "2rem", fontWeight: 700 }}>
            {totalSnapshots.toLocaleString()}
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
            Active Zones
          </div>
          <div style={{ fontSize: "2rem", fontWeight: 700 }}>
            {uniqueZones}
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
            Avg Occupancy
          </div>
          <div style={{ fontSize: "2rem", fontWeight: 700 }}>
            {averageOccupancy}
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
            Latest Occupancy
          </div>
          <div style={{ fontSize: "2rem", fontWeight: 700 }}>
            {latestSnapshot ? latestSnapshot.occupied : 0}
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
            Total Records
          </div>
          <div style={{ fontSize: "2rem", fontWeight: 700 }}>
            {total.toLocaleString()}
          </div>
        </div>
      </div>
      <div style={{ display: "flex", gap: "0.75rem", marginBottom: "1rem", flexWrap: "wrap", alignItems: "center" }}>
        <input type="text" placeholder="Zone ID" value={zoneIdFilter} onChange={(e) => setZoneIdFilter(e.target.value)} style={{ padding: "0.5rem 0.75rem", border: "1px solid var(--border)", borderRadius: "var(--radius)", background: "var(--surface)", color: "var(--text)", minWidth: "120px" }} />
        <label style={{ fontSize: "0.875rem" }}>From</label>
        <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} style={{ padding: "0.5rem", border: "1px solid var(--border)", borderRadius: "var(--radius)", background: "var(--surface)", color: "var(--text)" }} />
        <label style={{ fontSize: "0.875rem" }}>To</label>
        <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} style={{ padding: "0.5rem", border: "1px solid var(--border)", borderRadius: "var(--radius)", background: "var(--surface)", color: "var(--text)" }} />
        <button type="button" onClick={() => load(0, false)} style={{ padding: "0.5rem 1rem", background: "var(--accent)", border: "none", borderRadius: "var(--radius)", color: "white", fontWeight: 600 }}>Search</button>
        <button type="button" onClick={captureNow} disabled={captureBusy} style={{ padding: "0.5rem 1rem", background: "#0f172a", border: "none", borderRadius: "var(--radius)", color: "white", fontWeight: 600, opacity: captureBusy ? 0.7 : 1 }}>
          {captureBusy ? "Capturing..." : "Capture snapshot now"}
        </button>
      </div>
      {captureMsg && <p style={{ color: captureMsg.toLowerCase().includes("failed") ? "var(--danger)" : "var(--success)", marginBottom: "1rem" }}>{captureMsg}</p>}
      {data?.source === "derived-live" && (
        <p style={{ color: "var(--text-muted)", marginBottom: "1rem" }}>
          Showing live derived occupancy because no persisted snapshots exist yet. Click "Capture snapshot now" to store them.
        </p>
      )}
      {error && <p style={{ color: "var(--danger)", marginBottom: "1rem" }}>{error}</p>}
      {loading && snapshots.length === 0 ? (
        <p style={{ color: "var(--text-muted)" }}>Loading…</p>
      ) : snapshots.length === 0 ? (
        <p style={{ color: "var(--text-muted)" }}>No occupancy snapshots. They are recorded by the simulation engine.</p>
      ) : (
        <>
          <div style={{ border: "1px solid var(--border)", borderRadius: "10px", overflow: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.875rem" }}>
              <thead>
                <tr style={{ background: "var(--surface)", borderBottom: "1px solid var(--border)" }}>
                  <th style={{ textAlign: "left", padding: "0.75rem" }}>Recorded</th>
                  <th style={{ textAlign: "left", padding: "0.75rem" }}>Zone Code</th>
                  <th style={{ textAlign: "left", padding: "0.75rem" }}>Occupied</th>
                </tr>
              </thead>
              <tbody>
                {snapshots.map((s) => (
                  <tr key={s.id} style={{ borderTop: "1px solid var(--border)" }}>
                    <td style={{ padding: "0.75rem", color: "var(--text-muted)" }}>{new Date(s.recordedAt).toLocaleString()}</td>
                    <td style={{ padding: "0.75rem", fontWeight: 600, color: "var(--accent)" }}>{getZoneCode(s.zoneId)}</td>
                    <td style={{ padding: "0.75rem" }}>{s.occupied}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          
          {/* Enhanced Pagination */}
          {total > PAGE_SIZE && (
            <div style={{ 
              display: "flex", 
              justifyContent: "space-between", 
              alignItems: "center", 
              marginTop: "1.5rem",
              padding: "1rem",
              background: "var(--surface)",
              border: "1px solid var(--border)",
              borderRadius: "12px",
              flexWrap: "wrap",
              gap: "1rem"
            }}>
              <div style={{ color: "var(--text-muted)", fontSize: "0.875rem" }}>
                Showing {offset + 1}-{Math.min(offset + PAGE_SIZE, total)} of {total} snapshots
              </div>
              
              <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
                <button
                  type="button"
                  onClick={() => load(0, false)}
                  disabled={offset === 0}
                  style={{
                    padding: "0.5rem 1rem",
                    background: offset === 0 ? "var(--bg-subtle)" : "var(--accent)",
                    border: "1px solid var(--border)",
                    borderRadius: "8px",
                    color: offset === 0 ? "var(--text-muted)" : "white",
                    fontWeight: 500,
                    cursor: offset === 0 ? "not-allowed" : "pointer",
                    transition: "all 0.2s ease",
                  }}
                  onMouseEnter={(e) => {
                    if (offset !== 0) {
                      e.currentTarget.style.background = "var(--accent-hover)";
                    }
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = offset === 0 ? "var(--bg-subtle)" : "var(--accent)";
                  }}
                >
                  First
                </button>
                
                <button
                  type="button"
                  onClick={() => load(Math.max(0, offset - PAGE_SIZE), false)}
                  disabled={offset === 0}
                  style={{
                    padding: "0.5rem 1rem",
                    background: offset === 0 ? "var(--bg-subtle)" : "var(--accent)",
                    border: "1px solid var(--border)",
                    borderRadius: "8px",
                    color: offset === 0 ? "var(--text-muted)" : "white",
                    fontWeight: 500,
                    cursor: offset === 0 ? "not-allowed" : "pointer",
                    transition: "all 0.2s ease",
                  }}
                  onMouseEnter={(e) => {
                    if (offset !== 0) {
                      e.currentTarget.style.background = "var(--accent-hover)";
                    }
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = offset === 0 ? "var(--bg-subtle)" : "var(--accent)";
                  }}
                >
                  Previous
                </button>
                
                <div style={{ 
                  display: "flex", 
                  gap: "0.25rem", 
                  alignItems: "center",
                  padding: "0 0.5rem"
                }}>
                  {Array.from({ length: Math.ceil(total / PAGE_SIZE) }, (_, i) => {
                    const page = i + 1;
                    const isCurrentPage = Math.floor(offset / PAGE_SIZE) + 1 === page;
                    return (
                      <button
                        key={page}
                        type="button"
                        onClick={() => load((page - 1) * PAGE_SIZE, false)}
                        style={{
                          padding: "0.5rem 0.75rem",
                          background: isCurrentPage ? "var(--accent)" : "var(--surface)",
                          border: "1px solid var(--border)",
                          borderRadius: "6px",
                          color: isCurrentPage ? "white" : "var(--text)",
                          fontWeight: isCurrentPage ? 600 : 500,
                          cursor: "pointer",
                          transition: "all 0.2s ease",
                          fontSize: "0.875rem",
                          minWidth: "2rem",
                        }}
                        onMouseEnter={(e) => {
                          if (!isCurrentPage) {
                            e.currentTarget.style.background = "var(--bg-subtle)";
                          }
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.background = isCurrentPage ? "var(--accent)" : "var(--surface)";
                        }}
                      >
                        {page}
                      </button>
                    );
                  })}
                </div>
                
                <button
                  type="button"
                  onClick={() => load(Math.min(total - PAGE_SIZE, offset + PAGE_SIZE), false)}
                  disabled={offset + PAGE_SIZE >= total}
                  style={{
                    padding: "0.5rem 1rem",
                    background: offset + PAGE_SIZE >= total ? "var(--bg-subtle)" : "var(--accent)",
                    border: "1px solid var(--border)",
                    borderRadius: "8px",
                    color: offset + PAGE_SIZE >= total ? "var(--text-muted)" : "white",
                    fontWeight: 500,
                    cursor: offset + PAGE_SIZE >= total ? "not-allowed" : "pointer",
                    transition: "all 0.2s ease",
                  }}
                  onMouseEnter={(e) => {
                    if (offset + PAGE_SIZE < total) {
                      e.currentTarget.style.background = "var(--accent-hover)";
                    }
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = offset + PAGE_SIZE >= total ? "var(--bg-subtle)" : "var(--accent)";
                  }}
                >
                  Next
                </button>
                
                <button
                  type="button"
                  onClick={() => load(Math.floor(total / PAGE_SIZE) * PAGE_SIZE, false)}
                  disabled={offset + PAGE_SIZE >= total}
                  style={{
                    padding: "0.5rem 1rem",
                    background: offset + PAGE_SIZE >= total ? "var(--bg-subtle)" : "var(--accent)",
                    border: "1px solid var(--border)",
                    borderRadius: "8px",
                    color: offset + PAGE_SIZE >= total ? "var(--text-muted)" : "white",
                    fontWeight: 500,
                    cursor: offset + PAGE_SIZE >= total ? "not-allowed" : "pointer",
                    transition: "all 0.2s ease",
                  }}
                  onMouseEnter={(e) => {
                    if (offset + PAGE_SIZE < total) {
                      e.currentTarget.style.background = "var(--accent-hover)";
                    }
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = offset + PAGE_SIZE >= total ? "var(--bg-subtle)" : "var(--accent)";
                  }}
                >
                  Last
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
