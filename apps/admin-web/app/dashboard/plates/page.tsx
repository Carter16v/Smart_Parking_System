"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api, type PlateRecord } from "@/lib/api";

const thStyle: React.CSSProperties = {
  padding: "0.75rem 1rem",
  textAlign: "left",
  fontSize: "0.8125rem",
  fontWeight: 600,
  color: "var(--text-secondary)",
  textTransform: "uppercase",
  letterSpacing: "0.04em",
  borderBottom: "1px solid var(--border)",
};

const tdStyle: React.CSSProperties = {
  padding: "0.75rem 1rem",
  fontSize: "0.9375rem",
  borderBottom: "1px solid var(--border)",
};

function statusColor(status: string | null): string {
  if (!status) return "var(--text-muted)";
  const colors: Record<string, string> = {
    ACTIVE: "var(--accent)",
    PAID: "var(--success)",
    ENDED: "var(--text-muted)",
    OVERDUE: "#f59e0b",
    VIOLATION: "var(--danger)",
  };
  return colors[status] ?? "var(--text-muted)";
}

export default function PlatesPage() {
  const [isHydrated, setIsHydrated] = useState(false);
  const [plates, setPlates] = useState<PlateRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [zoneFilter, setZoneFilter] = useState("all");

  function load() {
    setLoading(true);
    const params = new URLSearchParams();
    if (search.trim()) params.set("search", search.trim());
    if (statusFilter !== "all") params.set("status", statusFilter);
    if (zoneFilter !== "all") params.set("zone", zoneFilter);
    
    api<PlateRecord[]>(`/api/plates${params.toString() ? `?${params.toString()}` : ""}`)
      .then(setPlates)
      .catch(() => setPlates([]))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    setIsHydrated(true);
  }, []);

  useEffect(() => {
    load();
  }, [search, statusFilter, zoneFilter]);

  // Calculate statistics
  const totalPlates = plates.length;
  const activePlates = plates.filter(p => p.lastStatus === "ACTIVE").length;
  const totalSessions = plates.reduce((sum, p) => sum + p.sessionCount, 0);
  const uniqueZones = [...new Set(plates.map(p => p.lastZoneCode).filter(Boolean))].length;
  const recentPlates = plates.filter(p => {
    if (!p.lastSeenAt) return false;
    const lastSeen = new Date(p.lastSeenAt);
    const weekAgo = new Date();
    weekAgo.setDate(weekAgo.getDate() - 7);
    return lastSeen > weekAgo;
  }).length;

  // Get unique zones for filter dropdown
  const availableZones = [...new Set(plates.map(p => p.lastZoneCode).filter(Boolean))].sort();

  if (!isHydrated) {
    return (
      <div style={{ padding: "2rem" }}>
        <p style={{ color: "var(--text-muted)" }}>Loading plates…</p>
      </div>
    );
  }

  return (
    <div style={{ padding: "2rem" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "2rem",
          flexWrap: "wrap",
          gap: "1rem",
        }}
      >
        <h1 style={{ margin: 0, fontSize: "1.5rem" }}>Plates</h1>
        <Link
          href="/dashboard/plates/new"
          style={{
            padding: "0.6rem 1rem",
            background: "var(--accent)",
            color: "white",
            border: "none",
            borderRadius: "8px",
            fontWeight: 600,
            textDecoration: "none",
            display: "inline-flex",
            alignItems: "center",
          }}
        >
          Add New Plate
        </Link>
      </div>

      {/* Statistics Cards */}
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
            Total Plates
          </div>
          <div style={{ fontSize: "2rem", fontWeight: 700 }}>
            {totalPlates}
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
            Active Now
          </div>
          <div style={{ fontSize: "2rem", fontWeight: 700 }}>
            {activePlates}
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
            Total Sessions
          </div>
          <div style={{ fontSize: "2rem", fontWeight: 700 }}>
            {totalSessions}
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
            Active Zones
          </div>
          <div style={{ fontSize: "2rem", fontWeight: 700 }}>
            {uniqueZones}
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
            Recent (7 days)
          </div>
          <div style={{ fontSize: "2rem", fontWeight: 700 }}>
            {recentPlates}
          </div>
        </div>
      </div>

      <p style={{ color: "var(--text-secondary)", marginBottom: "1.25rem", fontSize: "0.9375rem" }}>
        All number plates that have been registered in the system (appear in at least one parking session).
      </p>

      {/* Filters Section */}
      <div
        style={{
          background: "var(--surface)",
          border: "1px solid var(--border)",
          borderRadius: "12px",
          padding: "1.5rem",
          marginBottom: "1.5rem",
          boxShadow: "0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)",
        }}
      >
        <h3 style={{ margin: "0 0 1rem 0", fontSize: "1rem", color: "var(--text)" }}>
          🔍 Filters
        </h3>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "1rem",
            alignItems: "center",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
            <label style={{ fontSize: "0.875rem", color: "var(--text-secondary)", fontWeight: 500 }}>
              Search Plate
            </label>
            <input
              type="text"
              placeholder="Enter plate number..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{
                padding: "0.5rem 0.75rem",
                border: "1px solid var(--border)",
                borderRadius: "8px",
                background: "white",
                color: "var(--text)",
                minWidth: "200px",
                fontSize: "0.9375rem",
              }}
            />
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
            <label style={{ fontSize: "0.875rem", color: "var(--text-secondary)", fontWeight: 500 }}>
              Status
            </label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={{
                padding: "0.5rem 0.75rem",
                border: "1px solid var(--border)",
                borderRadius: "8px",
                background: "white",
                color: "var(--text)",
                minWidth: "150px",
                fontSize: "0.9375rem",
              }}
            >
              <option value="all">All Status</option>
              <option value="ACTIVE">Active</option>
              <option value="PAID">Paid</option>
              <option value="ENDED">Ended</option>
              <option value="OVERDUE">Overdue</option>
              <option value="VIOLATION">Violation</option>
            </select>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
            <label style={{ fontSize: "0.875rem", color: "var(--text-secondary)", fontWeight: 500 }}>
              Zone
            </label>
            <select
              value={zoneFilter}
              onChange={(e) => setZoneFilter(e.target.value)}
              style={{
                padding: "0.5rem 0.75rem",
                border: "1px solid var(--border)",
                borderRadius: "8px",
                background: "white",
                color: "var(--text)",
                minWidth: "150px",
                fontSize: "0.9375rem",
              }}
            >
              <option value="all">All Zones</option>
              {availableZones.map(zone => (
                <option key={zone} value={zone || ""}>{zone}</option>
              ))}
            </select>
          </div>

          <div style={{ display: "flex", alignItems: "flex-end", gap: "0.5rem" }}>
            <button
              onClick={() => {
                setSearch("");
                setStatusFilter("all");
                setZoneFilter("all");
              }}
              style={{
                padding: "0.5rem 1rem",
                background: "#64748b",
                color: "white",
                border: "none",
                borderRadius: "8px",
                fontWeight: 500,
                cursor: "pointer",
                fontSize: "0.875rem",
                transition: "all 0.2s ease",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = "#475569";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = "#64748b";
              }}
            >
              Clear Filters
            </button>
          </div>
        </div>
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
        <button
          type="button"
          onClick={load}
          style={{
            padding: "0.5rem 1rem",
            background: "var(--accent)",
            color: "white",
            border: "none",
            borderRadius: "8px",
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          Search
        </button>
      </div>

      {totalPlates > 0 && (
        <div
          style={{
            background: "var(--surface)",
            border: "1px solid var(--border)",
            borderRadius: "12px",
            padding: "1rem 1.1rem",
            marginBottom: "1.5rem",
            boxShadow: "var(--shadow)",
          }}
        >
          <span style={{ fontSize: "0.8rem", color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            Total plates
          </span>
          <div style={{ fontSize: "1.5rem", fontWeight: 700, color: "var(--text)" }}>{totalPlates}</div>
        </div>
      )}

      {loading ? (
        <p style={{ color: "var(--text-muted)" }}>Loading plates…</p>
      ) : plates.length === 0 ? (
        <p style={{ color: "var(--text-muted)" }}>No plates found.</p>
      ) : (
        <div style={{ border: "1px solid var(--border)", borderRadius: "10px", overflow: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: "640px" }}>
            <thead>
              <tr style={{ background: "var(--surface)" }}>
                <th style={thStyle}>Plate</th>
                <th style={thStyle}>Sessions</th>
                <th style={thStyle}>First seen</th>
                <th style={thStyle}>Last seen</th>
                <th style={thStyle}>Last zone</th>
                <th style={thStyle}>Last status</th>
                <th style={thStyle}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {plates.map((p) => (
                <tr key={p.plateNumber} style={{ borderTop: "1px solid var(--border)" }}>
                  <td style={{ ...tdStyle, fontWeight: 600 }}>
                    <Link
                      href={`/dashboard/plates/${encodeURIComponent(p.plateNumber)}`}
                      style={{
                        color: "var(--accent)",
                        textDecoration: "none",
                        fontWeight: 600,
                        transition: "all 0.2s ease",
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.textDecoration = "underline";
                        e.currentTarget.style.color = "var(--accent-hover)";
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.textDecoration = "none";
                        e.currentTarget.style.color = "var(--accent)";
                      }}
                    >
                      {p.plateNumber}
                    </Link>
                  </td>
                  <td style={tdStyle}>{p.sessionCount}</td>
                  <td style={tdStyle}>
                    {p.firstSeenAt ? new Date(p.firstSeenAt).toLocaleString() : "—"}
                  </td>
                  <td style={tdStyle}>
                    {p.lastSeenAt ? new Date(p.lastSeenAt).toLocaleString() : "—"}
                  </td>
                  <td style={tdStyle}>
                    {p.lastZoneCode ? (
                      <Link
                        href={`/dashboard/zones/${encodeURIComponent(p.lastZoneCode)}`}
                        style={{
                          color: "var(--accent)",
                          textDecoration: "none",
                          fontWeight: 500,
                          transition: "all 0.2s ease",
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.textDecoration = "underline";
                          e.currentTarget.style.color = "var(--accent-hover)";
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.textDecoration = "none";
                          e.currentTarget.style.color = "var(--accent)";
                        }}
                      >
                        {p.lastZoneCode}
                      </Link>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td style={tdStyle}>
                    <span style={{ color: statusColor(p.lastStatus) }}>{p.lastStatus ?? "—"}</span>
                  </td>
                  <td style={tdStyle}>
                    <Link
                      href={`/dashboard/plates/${encodeURIComponent(p.plateNumber)}`}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        width: "32px",
                        height: "32px",
                        borderRadius: "6px",
                        background: "var(--surface)",
                        border: "1px solid var(--border)",
                        color: "var(--text)",
                        textDecoration: "none",
                        transition: "all 0.2s ease",
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = "var(--accent)";
                        e.currentTarget.style.color = "white";
                        e.currentTarget.style.borderColor = "var(--accent)";
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = "var(--surface)";
                        e.currentTarget.style.color = "var(--text)";
                        e.currentTarget.style.borderColor = "var(--border)";
                      }}
                      title="View plate details"
                    >
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
                        <circle cx="12" cy="12" r="3"/>
                      </svg>
                    </Link>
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
