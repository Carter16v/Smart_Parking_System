"use client";

import { useEffect, useState } from "react";
import { api, ApiError, type WebhookLogEntry } from "@/lib/api";

const PAGE_SIZE = 50;

export default function WebhookLogsPage() {
  const [logs, setLogs] = useState<WebhookLogEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionMsg, setActionMsg] = useState("");
  const [creatingTest, setCreatingTest] = useState(false);
  const [offset, setOffset] = useState(0);
  const [sourceFilter, setSourceFilter] = useState("");

  function load(off = 0, append = false) {
    if (!append) setLoading(true);
    setError("");
    const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(off) });
    if (sourceFilter) params.set("source", sourceFilter);
    api<{ logs: WebhookLogEntry[]; total: number }>(`/api/webhook-logs?${params}`)
      .then((res) => {
        setLogs((prev) => (append ? [...prev, ...res.logs] : res.logs));
        setTotal(res.total);
        setOffset(off);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load"))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load(0, false);
  }, [sourceFilter]);

  async function createTestLog() {
    setActionMsg("");
    setError("");
    setCreatingTest(true);
    try {
      await api<WebhookLogEntry>("/api/webhook-logs", {
        method: "POST",
        body: JSON.stringify({
          source: "admin-test",
          event: "manual_test",
          status: "logged",
          payload: JSON.stringify({
            createdBy: "admin-web",
            at: new Date().toISOString(),
            note: "Manual test webhook log",
          }),
          response: "ok",
        }),
      });
      setActionMsg("Test webhook log created.");
      load(0, false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create test log.");
    } finally {
      setCreatingTest(false);
    }
  }

  return (
    <div>
      <h1 style={{ margin: "0 0 1.5rem", fontSize: "1.5rem", fontWeight: 700 }}>Webhook logs</h1>
      <div style={{ display: "flex", gap: "0.75rem", marginBottom: "1rem", flexWrap: "wrap" }}>
        <input
          type="text"
          placeholder="Filter by source"
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value)}
          style={{ padding: "0.5rem 0.75rem", border: "1px solid var(--border)", borderRadius: "var(--radius)", background: "var(--surface)", color: "var(--text)", minWidth: "160px" }}
        />
        <button type="button" onClick={() => load(0, false)} style={{ padding: "0.5rem 1rem", background: "var(--accent)", border: "none", borderRadius: "var(--radius)", color: "white", fontWeight: 600 }}>Search</button>
        <button
          type="button"
          onClick={createTestLog}
          disabled={creatingTest}
          style={{
            padding: "0.5rem 1rem",
            background: "#0f172a",
            border: "none",
            borderRadius: "var(--radius)",
            color: "white",
            fontWeight: 600,
            opacity: creatingTest ? 0.75 : 1,
          }}
        >
          {creatingTest ? "Creating..." : "Create test log"}
        </button>
      </div>
      {actionMsg && <p style={{ color: "var(--success)", marginBottom: "1rem" }}>{actionMsg}</p>}
      {error && <p style={{ color: "var(--danger)", marginBottom: "1rem" }}>{error}</p>}
      {loading && logs.length === 0 ? (
        <p style={{ color: "var(--text-muted)" }}>Loading…</p>
      ) : logs.length === 0 ? (
        <p style={{ color: "var(--text-muted)" }}>
          No webhook logs yet. Logs appear when payment callbacks are received. You can also click "Create test log" to verify this page.
        </p>
      ) : (
        <>
          <div style={{ border: "1px solid var(--border)", borderRadius: "10px", overflow: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.875rem" }}>
              <thead>
                <tr style={{ background: "var(--surface)", borderBottom: "1px solid var(--border)" }}>
                  <th style={{ textAlign: "left", padding: "0.75rem" }}>Time</th>
                  <th style={{ textAlign: "left", padding: "0.75rem" }}>Source</th>
                  <th style={{ textAlign: "left", padding: "0.75rem" }}>Event</th>
                  <th style={{ textAlign: "left", padding: "0.75rem" }}>Status</th>
                  <th style={{ textAlign: "left", padding: "0.75rem" }}>Payload (preview)</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr key={log.id} style={{ borderTop: "1px solid var(--border)" }}>
                    <td style={{ padding: "0.75rem", color: "var(--text-muted)" }}>{new Date(log.createdAt).toLocaleString()}</td>
                    <td style={{ padding: "0.75rem" }}>{log.source}</td>
                    <td style={{ padding: "0.75rem" }}>{log.event}</td>
                    <td style={{ padding: "0.75rem" }}>{log.status}</td>
                    <td style={{ padding: "0.75rem", maxWidth: "200px", overflow: "hidden", textOverflow: "ellipsis" }} title={log.payload ?? ""}>{(log.payload ?? "").slice(0, 60)}…</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {offset + PAGE_SIZE < total && (
            <button type="button" onClick={() => load(offset + PAGE_SIZE, true)} style={{ marginTop: "1rem", padding: "0.5rem 1rem", background: "var(--bg-subtle)", border: "1px solid var(--border)", borderRadius: "var(--radius)", color: "var(--text)", fontWeight: 500 }}>Load more</button>
          )}
        </>
      )}
    </div>
  );
}
