"use client";

import { useEffect, useMemo, useState } from "react";
import { api, ApiError, type WalletTopUpRequest } from "@/lib/api";

export default function WalletTopUpsPage() {
  const [rows, setRows] = useState<WalletTopUpRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [methodFilter, setMethodFilter] = useState("");
  const [query, setQuery] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [reviewNote, setReviewNote] = useState("");

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const q = new URLSearchParams();
      q.set("take", "500");
      const data = await api<WalletTopUpRequest[]>(`/api/wallet/topup-requests?${q.toString()}`);
      setRows(data);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed to load top-up requests");
      setRows([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const from = fromDate ? new Date(`${fromDate}T00:00:00`).getTime() : null;
    const to = toDate ? new Date(`${toDate}T23:59:59.999`).getTime() : null;
    return rows.filter((r) => {
      const status = (r.status ?? "").toUpperCase();
      const method = (r.paymentMethod ?? "").toLowerCase();
      const createdAt = new Date(r.createdAt).getTime();
      if (statusFilter && status !== statusFilter) return false;
      if (methodFilter && method !== methodFilter.toLowerCase()) return false;
      if (from != null && createdAt < from) return false;
      if (to != null && createdAt > to) return false;
      if (!q) return true;
      const haystack = [
        r.requestId,
        r.user?.name ?? "",
        r.user?.email ?? "",
        r.userId,
        r.reference ?? "",
        r.paymentMethod ?? "",
        r.status ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [rows, statusFilter, methodFilter, fromDate, toDate, query]);

  const pendingCount = useMemo(
    () => filteredRows.filter((r) => (r.status ?? "").toUpperCase() === "PENDING").length,
    [filteredRows]
  );
  const approvedCount = useMemo(
    () => filteredRows.filter((r) => (r.status ?? "").toUpperCase() === "APPROVED").length,
    [filteredRows]
  );
  const rejectedCount = useMemo(
    () => filteredRows.filter((r) => (r.status ?? "").toUpperCase() === "REJECTED").length,
    [filteredRows]
  );
  const totalAmountCents = useMemo(
    () => filteredRows.reduce((sum, r) => sum + (r.amountCents ?? 0), 0),
    [filteredRows]
  );
  const approvedAmountCents = useMemo(
    () =>
      filteredRows
        .filter((r) => (r.status ?? "").toUpperCase() === "APPROVED")
        .reduce((sum, r) => sum + (r.amountCents ?? 0), 0),
    [filteredRows]
  );

  const handleReview = async (id: string, action: "APPROVE" | "REJECT") => {
    setReviewingId(id);
    setError("");
    try {
      await api(`/api/wallet/topup-requests/${id}/review`, {
        method: "PATCH",
        body: JSON.stringify({
          action,
          reviewNote: reviewNote.trim() || null,
        }),
      });
      setReviewNote("");
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed to review top-up request");
    } finally {
      setReviewingId(null);
    }
  };

  return (
    <div>
      <h1 style={{ margin: "0 0 1.2rem", fontSize: "1.5rem", fontWeight: 700 }}>
        Wallet Top-Up POP Requests
      </h1>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
          gap: "0.8rem",
          marginBottom: "1rem",
        }}
      >
        <StatCard title="Filtered Requests" value={filteredRows.length.toLocaleString()} />
        <StatCard title="Pending" value={pendingCount.toLocaleString()} />
        <StatCard title="Approved" value={approvedCount.toLocaleString()} />
        <StatCard title="Rejected" value={rejectedCount.toLocaleString()} />
        <StatCard title="Total Amount" value={`$${(totalAmountCents / 100).toFixed(2)}`} />
        <StatCard title="Approved Amount" value={`$${(approvedAmountCents / 100).toFixed(2)}`} />
      </div>

      <div style={{ display: "flex", gap: "0.6rem", alignItems: "center", marginBottom: "1rem", flexWrap: "wrap" }}>
        <label style={{ fontSize: "0.9rem" }}>Search:</label>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="User, email, reference, request ID..."
          style={{
            padding: "0.45rem 0.6rem",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            background: "var(--surface)",
            color: "var(--text)",
            minWidth: 260,
          }}
        />
        <label style={{ fontSize: "0.9rem" }}>Status:</label>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          style={{
            padding: "0.45rem 0.6rem",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            background: "var(--surface)",
            color: "var(--text)",
          }}
        >
          <option value="">All</option>
          <option value="PENDING">PENDING</option>
          <option value="APPROVED">APPROVED</option>
          <option value="REJECTED">REJECTED</option>
        </select>
        <label style={{ fontSize: "0.9rem" }}>Method:</label>
        <select
          value={methodFilter}
          onChange={(e) => setMethodFilter(e.target.value)}
          style={{
            padding: "0.45rem 0.6rem",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            background: "var(--surface)",
            color: "var(--text)",
          }}
        >
          <option value="">All</option>
          <option value="EcoCash POP">EcoCash POP</option>
        </select>
        <label style={{ fontSize: "0.9rem" }}>From:</label>
        <input
          type="date"
          value={fromDate}
          onChange={(e) => setFromDate(e.target.value)}
          style={{
            padding: "0.45rem 0.6rem",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            background: "var(--surface)",
            color: "var(--text)",
          }}
        />
        <label style={{ fontSize: "0.9rem" }}>To:</label>
        <input
          type="date"
          value={toDate}
          onChange={(e) => setToDate(e.target.value)}
          style={{
            padding: "0.45rem 0.6rem",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            background: "var(--surface)",
            color: "var(--text)",
          }}
        />
        <button
          type="button"
          onClick={() => {
            setQuery("");
            setStatusFilter("");
            setMethodFilter("");
            setFromDate("");
            setToDate("");
          }}
          style={btn}
        >
          Clear
        </button>
        <span style={{ fontSize: "0.85rem", color: "var(--text-muted)" }}>
          Pending in current list: {pendingCount}
        </span>
      </div>

      <div style={{ marginBottom: "1rem" }}>
        <label style={{ display: "block", fontSize: "0.85rem", marginBottom: "0.35rem" }}>
          Review note (optional)
        </label>
        <textarea
          value={reviewNote}
          onChange={(e) => setReviewNote(e.target.value)}
          rows={2}
          placeholder="Reason for approve/reject (optional)"
          style={{
            width: "100%",
            maxWidth: 560,
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            background: "var(--surface)",
            color: "var(--text)",
            padding: "0.6rem",
          }}
        />
      </div>

      {loading ? <p style={{ color: "var(--text-muted)" }}>Loading requests…</p> : null}
      {error ? <p style={{ color: "var(--danger)" }}>{error}</p> : null}

      {!loading && filteredRows.length === 0 ? (
        <p style={{ color: "var(--text-muted)" }}>No top-up requests found.</p>
      ) : (
        <div style={{ border: "1px solid var(--border)", borderRadius: 10, overflow: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 980 }}>
            <thead>
              <tr style={{ background: "var(--surface)" }}>
                <th style={th}>Submitted</th>
                <th style={th}>User</th>
                <th style={th}>Amount</th>
                <th style={th}>Paid At</th>
                <th style={th}>Method</th>
                <th style={th}>Reference</th>
                <th style={th}>POP Preview</th>
                <th style={th}>POP</th>
                <th style={th}>Status</th>
                <th style={th}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((r) => {
                const status = (r.status ?? "PENDING").toUpperCase();
                return (
                  <tr key={r.id} style={{ borderTop: "1px solid var(--border)" }}>
                    <td style={td}>{new Date(r.createdAt).toLocaleString()}</td>
                    <td style={td}>
                      <div style={{ display: "grid", gap: "0.2rem" }}>
                        <span style={{ fontWeight: 600 }}>{r.user?.name?.trim() || "Unnamed user"}</span>
                        <span style={{ color: "var(--text-muted)", fontSize: "0.8rem" }}>
                          {r.user?.email ?? r.userId}
                        </span>
                      </div>
                    </td>
                    <td style={td}>${(r.amountCents / 100).toFixed(2)}</td>
                    <td style={td}>{new Date(r.paidAt).toLocaleString()}</td>
                    <td style={td}>{r.paymentMethod}</td>
                    <td style={td}>{r.reference ?? "-"}</td>
                    <td style={td}>
                      {/\.(png|jpe?g|webp|gif)(\?.*)?$/i.test(r.popUrl) ? (
                        <a href={r.popUrl} target="_blank" rel="noreferrer">
                          <img
                            src={r.popUrl}
                            alt="POP preview"
                            style={{
                              width: 58,
                              height: 58,
                              borderRadius: 8,
                              objectFit: "cover",
                              border: "1px solid var(--border)",
                            }}
                          />
                        </a>
                      ) : (
                        <span style={{ color: "var(--text-muted)" }}>File</span>
                      )}
                    </td>
                    <td style={td}>
                      <a href={r.popUrl} target="_blank" rel="noreferrer" style={{ color: "var(--accent)" }}>
                        View POP
                      </a>
                    </td>
                    <td style={td}>
                      <span
                        style={{
                          color:
                            status === "APPROVED"
                              ? "var(--success)"
                              : status === "REJECTED"
                                ? "var(--danger)"
                                : "#d97706",
                          fontWeight: 600,
                        }}
                      >
                        {status}
                      </span>
                    </td>
                    <td style={td}>
                      <div style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap" }}>
                        <button
                          type="button"
                          disabled={status !== "PENDING" || reviewingId === r.id}
                          onClick={() => handleReview(r.id, "APPROVE")}
                          style={{ ...btn, background: "#16a34a", color: "white", border: "none" }}
                        >
                          {reviewingId === r.id ? "Working…" : "Approve"}
                        </button>
                        <button
                          type="button"
                          disabled={status !== "PENDING" || reviewingId === r.id}
                          onClick={() => handleReview(r.id, "REJECT")}
                          style={{ ...btn, background: "#dc2626", color: "white", border: "none" }}
                        >
                          Reject
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function StatCard({ title, value }: { title: string; value: string }) {
  return (
    <div
      style={{
        background:
          "radial-gradient(circle at 0 0, rgba(56,189,248,0.16), transparent 55%) , var(--surface)",
        border: "1px solid var(--border)",
        borderRadius: "12px",
        padding: "0.9rem 1rem",
        boxShadow: "var(--shadow)",
      }}
    >
      <div style={{ fontSize: "0.78rem", color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.08em" }}>
        {title}
      </div>
      <div style={{ marginTop: "0.35rem", fontSize: "1.35rem", fontWeight: 650, color: "var(--text)" }}>
        {value}
      </div>
    </div>
  );
}

const th: React.CSSProperties = { textAlign: "left", padding: "0.7rem 0.9rem", fontSize: "0.88rem" };
const td: React.CSSProperties = { padding: "0.7rem 0.9rem", fontSize: "0.88rem" };
const btn: React.CSSProperties = {
  padding: "0.33rem 0.55rem",
  borderRadius: 8,
  border: "1px solid var(--border)",
  cursor: "pointer",
  fontSize: "0.8rem",
  fontWeight: 600,
};
