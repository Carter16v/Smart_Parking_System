"use client";

import { useEffect, useState } from "react";
import { api, ApiError, type AuditLogsResponse } from "@/lib/api";

const PAGE_SIZE = 50;

export default function AuditLogPage() {
  const [data, setData] = useState<AuditLogsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [offset, setOffset] = useState(0);

  function load(off = 0, append = false, actionOverride?: string) {
    if (!append) setLoading(true);
    setError("");
    const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(off) });
    const action = actionOverride ?? actionFilter.trim();
    if (action) params.set("action", action);
    api<AuditLogsResponse>(`/api/audit-logs?${params}`)
      .then((res) => {
        setData((prev) =>
          append && prev ? { logs: [...prev.logs, ...res.logs], total: res.total } : res
        );
        setOffset(off);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load audit log"))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load(0, false);
  }, []);

  const handleFilter = (e: React.FormEvent) => {
    e.preventDefault();
    load(0, false);
  };

  const loadMore = () => load(offset + PAGE_SIZE, true);

  if (loading && !data) return <p style={{ color: "var(--text-muted)" }}>Loading audit log…</p>;

  return (
    <div>
      <h1 style={{ margin: "0 0 1.5rem", fontSize: "1.5rem", fontWeight: 700 }}>Audit log</h1>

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
          onClick={() => { setActionFilter("auth.login"); load(0, false, "auth.login"); }}
          style={{ padding: "0.5rem 0.75rem", background: "var(--bg-subtle)", border: "1px solid var(--border)", borderRadius: "var(--radius)", color: "var(--text)", fontSize: "0.875rem" }}
        >
          Login activity
        </button>
        <button
          type="button"
          onClick={() => { setActionFilter("auth.login_failed"); load(0, false, "auth.login_failed"); }}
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
          {data.logs.length < data.total && (
            <button
              type="button"
              onClick={loadMore}
              disabled={loading}
              style={{
                marginTop: "1rem",
                padding: "0.5rem 1rem",
                background: "var(--bg-subtle)",
                border: "1px solid var(--border)",
                borderRadius: "var(--radius)",
                color: "var(--text)",
                fontSize: "0.875rem",
                fontWeight: 500,
              }}
            >
              {loading ? "Loading…" : `Load more (${data.logs.length} of ${data.total})`}
            </button>
          )}
        </>
      ) : null}
    </div>
  );
}

const thStyle: React.CSSProperties = { textAlign: "left", padding: "0.75rem 1rem", fontSize: "0.9rem" };
const tdStyle: React.CSSProperties = { padding: "0.75rem 1rem", fontSize: "0.875rem" };
