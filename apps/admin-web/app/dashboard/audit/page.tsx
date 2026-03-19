"use client";

import { useEffect, useState } from "react";
import { api, ApiError, type AuditLogsResponse } from "@/lib/api";

const PAGE_SIZE = 50;

export default function AuditLogPage() {
  const [data, setData] = useState<AuditLogsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [emailFilter, setEmailFilter] = useState("");
  const [currentPage, setCurrentPage] = useState(1);

  function load(page = 1, actionOverride?: string, emailOverride?: string) {
    setLoading(true);
    setError("");
    const off = (page - 1) * PAGE_SIZE;
    const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(off) });
    const action = actionOverride ?? actionFilter.trim();
    const email = emailOverride ?? emailFilter.trim();
    if (action) params.set("action", action);
    if (email) params.set("email", email);
    api<AuditLogsResponse>(`/api/audit-logs?${params}`)
      .then((res) => {
        setData(res);
        setCurrentPage(page);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load audit log"))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load(1);
  }, []);

  const handleFilter = (e: React.FormEvent) => {
    e.preventDefault();
    load(1);
  };

  if (loading && !data) return <p style={{ color: "var(--text-muted)" }}>Loading audit log…</p>;
  const totalPages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE));
  const totalLogs = data?.total ?? 0;
  const pageLogs = data?.logs.length ?? 0;
  const uniqueActions = new Set((data?.logs ?? []).map((l) => l.action)).size;
  const uniqueUsers = new Set((data?.logs ?? []).map((l) => l.userId).filter(Boolean)).size;

  return (
    <div>
      <h1 style={{ margin: "0 0 1.5rem", fontSize: "1.5rem", fontWeight: 700 }}>Audit log</h1>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))",
          gap: "0.8rem",
          marginBottom: "1rem",
        }}
      >
        <AuditStatCard title="Total logs" value={totalLogs.toLocaleString()} />
        <AuditStatCard title="On this page" value={pageLogs.toLocaleString()} />
        <AuditStatCard title="Unique actions" value={uniqueActions.toLocaleString()} />
        <AuditStatCard title="Unique users" value={uniqueUsers.toLocaleString()} />
      </div>

      <form
        onSubmit={handleFilter}
        style={{
          display: "flex",
          gap: "0.75rem",
          alignItems: "center",
          marginBottom: "1.5rem",
          flexWrap: "wrap",
        }}
      >
        <button
          type="button"
          onClick={() => { setActionFilter("auth.login"); load(1, "auth.login", emailFilter.trim()); }}
          style={{ padding: "0.5rem 0.75rem", background: "var(--bg-subtle)", border: "1px solid var(--border)", borderRadius: "var(--radius)", color: "var(--text)", fontSize: "0.875rem" }}
        >
          Login activity
        </button>
        <button
          type="button"
          onClick={() => { setActionFilter("auth.login_failed"); load(1, "auth.login_failed", emailFilter.trim()); }}
          style={{ padding: "0.5rem 0.75rem", background: "var(--bg-subtle)", border: "1px solid var(--border)", borderRadius: "var(--radius)", color: "var(--text)", fontSize: "0.875rem" }}
        >
          Failed logins
        </button>
        <input
          type="text"
          placeholder="Filter by action (e.g. auth.login)"
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          style={{
            padding: "0.5rem 0.75rem",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            fontSize: "0.875rem",
            minWidth: "200px",
            background: "var(--surface)",
            color: "var(--text)",
          }}
        />
        <input
          type="text"
          placeholder="Filter by user email"
          value={emailFilter}
          onChange={(e) => setEmailFilter(e.target.value)}
          style={{
            padding: "0.5rem 0.75rem",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            fontSize: "0.875rem",
            minWidth: "180px",
            background: "var(--surface)",
            color: "var(--text)",
          }}
        />
        <button
          type="submit"
          style={{
            padding: "0.5rem 1rem",
            background: "var(--accent)",
            border: "none",
            borderRadius: "var(--radius)",
            color: "white",
            fontWeight: 600,
            fontSize: "0.875rem",
          }}
        >
          Filter
        </button>
      </form>

      {error && <p style={{ color: "var(--danger)", marginBottom: "1rem" }}>{error}</p>}

      {data && data.logs.length === 0 ? (
        <p style={{ color: "var(--text-muted)" }}>No audit entries found.</p>
      ) : data ? (
        <>
          <div style={{ border: "1px solid var(--border)", borderRadius: "10px", overflow: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: "800px" }}>
              <thead>
                <tr style={{ background: "var(--surface)" }}>
                  <th style={thStyle}>Time</th>
                  <th style={thStyle}>Action</th>
                  <th style={thStyle}>Entity</th>
                  <th style={thStyle}>Details</th>
                  <th style={thStyle}>User ID</th>
                  <th style={thStyle}>IP</th>
                </tr>
              </thead>
              <tbody>
                {data.logs.map((log) => (
                  <tr key={log.id} style={{ borderTop: "1px solid var(--border)" }}>
                    <td style={tdStyle}>{new Date(log.createdAt).toLocaleString()}</td>
                    <td style={tdStyle}>
                      <code style={{ fontSize: "0.8125rem" }}>{log.action}</code>
                    </td>
                    <td style={tdStyle}>
                      {log.entityType && log.entityId
                        ? `${log.entityType} ${log.entityId.slice(0, 8)}…`
                        : "—"}
                    </td>
                    <td style={{ ...tdStyle, maxWidth: "200px", overflow: "hidden", textOverflow: "ellipsis" }} title={log.details ?? ""}>
                      {log.details ?? "—"}
                    </td>
                    <td style={tdStyle}>{log.userId ? `${log.userId.slice(0, 8)}…` : "—"}</td>
                    <td style={tdStyle}>{log.ip ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div
            style={{
              marginTop: "0.85rem",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "0.75rem",
              flexWrap: "wrap",
            }}
          >
            <span style={{ color: "var(--text-muted)", fontSize: "0.85rem" }}>
              Page {currentPage} of {totalPages} •{" "}
              {data.total === 0
                ? "0"
                : `${(currentPage - 1) * PAGE_SIZE + 1}-${Math.min(currentPage * PAGE_SIZE, data.total)}`}{" "}
              of {data.total} logs
            </span>
            <div style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => load(Math.max(1, currentPage - 1))}
                disabled={loading || currentPage <= 1}
                style={pagerBtnStyle}
              >
                Prev
              </button>
              {Array.from({ length: totalPages }, (_, i) => i + 1)
                .filter((p) => p === 1 || p === totalPages || Math.abs(p - currentPage) <= 1)
                .map((p, idx, arr) => {
                  const prev = arr[idx - 1];
                  return (
                    <span key={p} style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}>
                      {prev != null && p - prev > 1 && (
                        <span style={{ color: "var(--text-muted)", fontSize: "0.8rem" }}>…</span>
                      )}
                      <button
                        type="button"
                        onClick={() => load(p)}
                        disabled={loading}
                        style={{
                          ...pagerBtnStyle,
                          minWidth: 34,
                          padding: "0.35rem 0.5rem",
                          background: p === currentPage ? "var(--accent-soft)" : pagerBtnStyle.background,
                          border: `1px solid ${p === currentPage ? "var(--accent)" : "var(--border)"}`,
                          color: p === currentPage ? "var(--accent)" : pagerBtnStyle.color,
                          fontWeight: p === currentPage ? 700 : 500,
                        }}
                      >
                        {p}
                      </button>
                    </span>
                  );
                })}
              <button
                type="button"
                onClick={() => load(Math.min(totalPages, currentPage + 1))}
                disabled={loading || currentPage >= totalPages}
                style={pagerBtnStyle}
              >
                Next
              </button>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

const thStyle: React.CSSProperties = { textAlign: "left", padding: "0.75rem 1rem", fontSize: "0.9rem" };
const tdStyle: React.CSSProperties = { padding: "0.75rem 1rem", fontSize: "0.875rem" };
const pagerBtnStyle: React.CSSProperties = {
  padding: "0.35rem 0.65rem",
  fontSize: "0.8125rem",
  background: "var(--bg)",
  border: "1px solid var(--border)",
  borderRadius: "var(--radius)",
  color: "var(--text)",
  fontWeight: 500,
};

function AuditStatCard({ title, value }: { title: string; value: string }) {
  return (
    <div
      style={{
        border: "1px solid var(--border)",
        borderRadius: "12px",
        background:
          "radial-gradient(circle at 0 0, rgba(56,189,248,0.14), transparent 55%), var(--surface)",
        padding: "0.85rem 0.95rem",
        boxShadow: "var(--shadow)",
      }}
    >
      <div
        style={{
          fontSize: "0.75rem",
          color: "var(--text-muted)",
          textTransform: "uppercase",
          letterSpacing: "0.08em",
        }}
      >
        {title}
      </div>
      <div style={{ marginTop: "0.3rem", fontSize: "1.3rem", fontWeight: 700, color: "var(--text)" }}>
        {value}
      </div>
    </div>
  );
}
