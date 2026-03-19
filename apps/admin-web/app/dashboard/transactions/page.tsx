"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api, ApiError, getToken, type TransactionsResponse, type TransactionRecord } from "@/lib/api";

const getBase = () => process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
const PAGE_SIZE = 10;

export default function TransactionsPage() {
  const [data, setData] = useState<TransactionsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [reconcileTx, setReconcileTx] = useState<TransactionRecord | null>(null);
  const [reconcileStatus, setReconcileStatus] = useState("SUCCESS");
  const [reconcileAmount, setReconcileAmount] = useState("");
  const [reconcileSubmitting, setReconcileSubmitting] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [paymentDialogOpen, setPaymentDialogOpen] = useState(false);
  const [newPaymentSessionId, setNewPaymentSessionId] = useState("");
  const [newPaymentAmount, setNewPaymentAmount] = useState("");
  const [newPaymentSubmitting, setNewPaymentSubmitting] = useState(false);
  const [sessionPickerQuery, setSessionPickerQuery] = useState("");
  const [sessionPickerLoading, setSessionPickerLoading] = useState(false);
  const [sessionPickerResults, setSessionPickerResults] = useState<
    Array<{
      id: string;
      plateNumber: string;
      status: string;
      startedAt: string;
      endedAt: string | null;
      paidMinutes: number;
      zone?: { code?: string | null; ratePerMin?: string };
      amountPaidCents?: number | null;
    }>
  >([]);
  const [newPaymentResult, setNewPaymentResult] = useState<null | {
    transactionId: string;
    paymentIntentId: string;
    clientSecret: string | null;
    status: string;
  }>(null);
  const [currentPage, setCurrentPage] = useState(1);

  function load() {
    setLoading(true);
    setError("");
    const params = new URLSearchParams();
    if (statusFilter) params.set("status", statusFilter);
    if (fromDate) params.set("from", fromDate);
    if (toDate) params.set("to", toDate);
    api<TransactionsResponse>(`/api/transactions?${params}`)
      .then(setData)
      .catch((err) => {
        setData(null);
        setError(err instanceof ApiError ? err.message : "Failed to load transactions");
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    setCurrentPage(1);
    load();
  }, [statusFilter, fromDate, toDate]);

  useEffect(() => {
    if (!paymentDialogOpen) return;
    let active = true;
    setSessionPickerLoading(true);
    api<
      Array<{
        id: string;
        plateNumber: string;
        status: string;
        startedAt: string;
        endedAt: string | null;
        paidMinutes: number;
        amountPaidCents: number | null;
        zone?: { code?: string | null; ratePerMin?: string };
      }>
    >("/api/sessions")
      .then((rows) => {
        if (!active) return;
        setSessionPickerResults(rows);
      })
      .catch(() => {
        if (!active) return;
        setSessionPickerResults([]);
      })
      .finally(() => {
        if (!active) return;
        setSessionPickerLoading(false);
      });
    return () => {
      active = false;
    };
  }, [paymentDialogOpen]);

  async function exportCsv(type: "sessions" | "violations" | "revenue") {
    const token = typeof window !== "undefined" ? localStorage.getItem("rl_parking_token") : null;
    const res = await fetch(`${getBase()}/api/export/${type}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${type}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (loading && !data) return <p style={{ color: "var(--text-muted)" }}>Loading transactions…</p>;

  const tx = data?.transactions ?? [];
  const totalCount = tx.length;
  const totalAmountCents = tx.reduce((sum, t) => sum + t.amountCents, 0);
  const success = tx.filter((t) => t.status === "SUCCESS");
  const failed = tx.filter((t) => t.status === "FAILED");
  const successCount = success.length;
  const failedCount = failed.length;
  const successAmountCents = success.reduce((sum, t) => sum + t.amountCents, 0);
  const totalPages = Math.max(1, Math.ceil(tx.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedTx = tx.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <div>
      <h1 style={{ margin: "0 0 1.5rem", fontSize: "1.5rem", fontWeight: 700 }}>Transactions</h1>

      {data && tx.length > 0 && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))",
            gap: "1rem",
            marginBottom: "1.5rem",
          }}
        >
          <StatCard title="Total transactions" value={totalCount} />
          <StatCard title="Total amount" value={`$${(totalAmountCents / 100).toFixed(2)}`} />
          <StatCard title="Successful" value={successCount} />
          <StatCard title="Failed" value={failedCount} />
          <StatCard title="Success amount" value={`$${(successAmountCents / 100).toFixed(2)}`} />
        </div>
      )}

      <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginBottom: "1rem", flexWrap: "wrap" }}>
        <label style={{ fontSize: "0.875rem" }}>Status:</label>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          style={{
            padding: "0.5rem 0.75rem",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            background: "var(--surface)",
            color: "var(--text)",
            fontSize: "0.875rem",
          }}
        >
          <option value="">All</option>
          <option value="SUCCESS">SUCCESS</option>
          <option value="FAILED">FAILED</option>
        </select>
        <label style={{ fontSize: "0.875rem" }}>From:</label>
        <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} style={{ padding: "0.5rem", border: "1px solid var(--border)", borderRadius: "var(--radius)", background: "var(--surface)", color: "var(--text)" }} />
        <label style={{ fontSize: "0.875rem" }}>To:</label>
        <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} style={{ padding: "0.5rem", border: "1px solid var(--border)", borderRadius: "var(--radius)", background: "var(--surface)", color: "var(--text)" }} />
      </div>

      <div style={{ marginBottom: "1rem", display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
        <span style={{ fontSize: "0.875rem", color: "var(--text-muted)" }}>Export:</span>
        <button type="button" onClick={() => exportCsv("sessions")} style={exportBtnStyle}>Sessions CSV</button>
        <button type="button" onClick={() => exportCsv("violations")} style={exportBtnStyle}>Violations CSV</button>
        <button type="button" onClick={() => exportCsv("revenue")} style={exportBtnStyle}>Revenue CSV</button>
        <button
          type="button"
          onClick={async () => {
            const token = getToken();
            const res = await fetch(`${getBase()}/api/export/transactions/pdf${fromDate || toDate ? `?${new URLSearchParams({ ...(fromDate && { from: fromDate }), ...(toDate && { to: toDate }) })}` : ""}`, {
              headers: token ? { Authorization: `Bearer ${token}` } : {},
            });
            if (!res.ok) return;
            const blob = await res.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = "transactions-report.pdf";
            a.click();
            URL.revokeObjectURL(url);
          }}
          style={exportBtnStyle}
        >
          Transactions PDF
        </button>
        <button
          type="button"
          onClick={() => {
            setPaymentDialogOpen(true);
            setNewPaymentResult(null);
            setSessionPickerQuery("");
          }}
          style={{ ...exportBtnStyle, background: "var(--accent)", color: "white", border: "none" }}
        >
          Initiate payment
        </button>
      </div>

      {error && <p style={{ color: "var(--danger)", marginBottom: "1rem" }}>{error}</p>}

      {data && data.transactions.length === 0 ? (
        <p style={{ color: "var(--text-muted)" }}>No transactions yet. Transactions are created when payments are processed.</p>
      ) : data ? (
        <>
          <div style={{ border: "1px solid var(--border)", borderRadius: "10px", overflow: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: "600px" }}>
              <thead>
                <tr style={{ background: "var(--surface)" }}>
                  <th style={thStyle}>Date</th>
                  <th style={thStyle}>Zone</th>
                  <th style={thStyle}>Plate</th>
                  <th style={thStyle}>Amount</th>
                  <th style={thStyle}>Status</th>
                  <th style={thStyle}>Ref</th>
                  <th style={thStyle}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {paginatedTx.map((t) => (
                  <tr key={t.id} style={{ borderTop: "1px solid var(--border)" }}>
                    <td style={tdStyle}>{new Date(t.createdAt).toLocaleString()}</td>
                    <td style={tdStyle}>
                      {t.session?.zone?.id ? (
                        <Link
                          href={`/dashboard/zones/${encodeURIComponent(t.session.zone.id)}`}
                          style={{ color: "var(--accent)", textDecoration: "none", fontWeight: 600 }}
                        >
                          {t.session?.zone?.code ?? "-"}
                        </Link>
                      ) : (
                        t.session?.zone?.code ?? "-"
                      )}
                    </td>
                    <td style={tdStyle}>
                      {t.session?.plateNumber ? (
                        <Link
                          href={`/dashboard/plates/${encodeURIComponent(t.session.plateNumber)}`}
                          style={{ color: "var(--accent)", textDecoration: "none", fontWeight: 600 }}
                        >
                          {t.session.plateNumber}
                        </Link>
                      ) : (
                        "-"
                      )}
                    </td>
                    <td style={tdStyle}>${(t.amountCents / 100).toFixed(2)}</td>
                    <td style={tdStyle}>
                      <span style={{ color: t.status === "SUCCESS" ? "var(--success)" : "var(--danger)", fontWeight: 500 }}>
                        {t.status}
                      </span>
                    </td>
                    <td style={{ ...tdStyle, fontSize: "0.8rem" }}>{(t.gatewayRef ?? "-").slice(0, 12)}</td>
                    <td style={tdStyle}>
                      <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
                        <button type="button" onClick={() => { setReconcileTx(t); setReconcileStatus(t.status); setReconcileAmount(String(t.amountCents)); }} style={{ ...exportBtnStyle, padding: "0.25rem 0.5rem" }}>Reconcile</button>
                        {(t.status === "FAILED" || t.status === "PENDING") && (
                          <button
                            type="button"
                            disabled={retryingId === t.id}
                            onClick={async () => {
                              setRetryingId(t.id);
                              setError("");
                              try {
                                await api(`/api/payments/retry/${t.id}`, {
                                  method: "POST",
                                  headers: { "Idempotency-Key": `retry-${t.id}` },
                                });
                                load();
                              } catch (err) {
                                setError(err instanceof ApiError ? err.message : "Retry failed");
                              } finally {
                                setRetryingId(null);
                              }
                            }}
                            style={{ ...exportBtnStyle, padding: "0.25rem 0.5rem" }}
                          >
                            {retryingId === t.id ? "Retrying…" : "Retry"}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div
            style={{
              marginTop: "0.75rem",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "0.75rem",
              flexWrap: "wrap",
            }}
          >
            <span style={{ color: "var(--text-muted)", fontSize: "0.85rem" }}>
              Page {safePage} of {totalPages} •{" "}
              {tx.length === 0
                ? "0"
                : `${(safePage - 1) * PAGE_SIZE + 1}-${Math.min(safePage * PAGE_SIZE, tx.length)}`}{" "}
              of {tx.length} transactions
            </span>
            <div style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={safePage <= 1}
                style={exportBtnStyle}
              >
                Prev
              </button>
              {Array.from({ length: totalPages }, (_, i) => i + 1)
                .filter((p) => p === 1 || p === totalPages || Math.abs(p - safePage) <= 1)
                .map((p, idx, arr) => {
                  const prev = arr[idx - 1];
                  return (
                    <span key={p} style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}>
                      {prev != null && p - prev > 1 && (
                        <span style={{ color: "var(--text-muted)", fontSize: "0.8rem" }}>…</span>
                      )}
                      <button
                        type="button"
                        onClick={() => setCurrentPage(p)}
                        style={{
                          ...exportBtnStyle,
                          minWidth: 34,
                          padding: "0.35rem 0.5rem",
                          background: p === safePage ? "var(--accent-soft)" : exportBtnStyle.background,
                          border: `1px solid ${p === safePage ? "var(--accent)" : "var(--border)"}`,
                          color: p === safePage ? "var(--accent)" : exportBtnStyle.color,
                          fontWeight: p === safePage ? 700 : 500,
                        }}
                      >
                        {p}
                      </button>
                    </span>
                  );
                })}
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage >= totalPages}
                style={exportBtnStyle}
              >
                Next
              </button>
            </div>
          </div>
        </>
      ) : null}

      {reconcileTx && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }} onClick={() => setReconcileTx(null)}>
          <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: "12px", padding: "1.5rem", minWidth: "280px" }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: "0 0 1rem" }}>Reconcile transaction</h3>
            <p style={{ fontSize: "0.875rem", color: "var(--text-muted)", marginBottom: "1rem" }}>Zone: {reconcileTx.session?.zone?.code} · ${(reconcileTx.amountCents / 100).toFixed(2)}</p>
            <label style={{ display: "block", marginBottom: "0.35rem", fontSize: "0.875rem" }}>Status</label>
            <select value={reconcileStatus} onChange={(e) => setReconcileStatus(e.target.value)} style={{ width: "100%", padding: "0.5rem", marginBottom: "0.75rem", border: "1px solid var(--border)", borderRadius: "var(--radius)", background: "var(--bg)", color: "var(--text)" }}>
              <option value="SUCCESS">SUCCESS</option>
              <option value="FAILED">FAILED</option>
              <option value="PENDING">PENDING</option>
            </select>
            <label style={{ display: "block", marginBottom: "0.35rem", fontSize: "0.875rem" }}>Amount (cents, optional)</label>
            <input type="number" min="0" value={reconcileAmount} onChange={(e) => setReconcileAmount(e.target.value)} style={{ width: "100%", padding: "0.5rem", marginBottom: "1rem", border: "1px solid var(--border)", borderRadius: "var(--radius)", background: "var(--bg)", color: "var(--text)" }} />
            <div style={{ display: "flex", gap: "0.5rem", justifyContent: "flex-end" }}>
              <button type="button" onClick={() => setReconcileTx(null)} style={exportBtnStyle}>Cancel</button>
              <button
                type="button"
                disabled={reconcileSubmitting}
                onClick={async () => {
                  setReconcileSubmitting(true);
                  try {
                    const body: { status: string; amountCents?: number } = { status: reconcileStatus };
                    if (reconcileAmount.trim()) body.amountCents = parseInt(reconcileAmount, 10);
                    await api(`/api/transactions/${reconcileTx.id}/reconcile`, { method: "PATCH", body: JSON.stringify(body) });
                    setReconcileTx(null);
                    load();
                  } catch (err) {
                    setError(err instanceof ApiError ? err.message : "Reconcile failed");
                  } finally {
                    setReconcileSubmitting(false);
                  }
                }}
                style={{ ...exportBtnStyle, background: "var(--accent)", color: "white", border: "none" }}
              >
                {reconcileSubmitting ? "Saving…" : "Save"}
              </button>
            </div>
          </div>
        </div>
      )}

      {paymentDialogOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.5)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
          }}
          onClick={() => setPaymentDialogOpen(false)}
        >
          <div
            style={{
              background: "var(--surface)",
              border: "1px solid var(--border)",
              borderRadius: "12px",
              padding: "1.2rem",
              minWidth: "min(520px, 90vw)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: "0 0 0.9rem" }}>Initiate Stripe payment</h3>

            <label style={{ display: "block", marginBottom: "0.35rem", fontSize: "0.875rem" }}>Find session</label>
            <input
              type="text"
              value={sessionPickerQuery}
              onChange={(e) => setSessionPickerQuery(e.target.value)}
              placeholder="Search by plate / zone / session ID"
              style={{ width: "100%", padding: "0.5rem", marginBottom: "0.55rem", border: "1px solid var(--border)", borderRadius: "var(--radius)", background: "var(--bg)", color: "var(--text)" }}
            />
            <div
              style={{
                maxHeight: 180,
                overflow: "auto",
                border: "1px solid var(--border)",
                borderRadius: "8px",
                background: "var(--bg-subtle)",
                marginBottom: "0.8rem",
              }}
            >
              {sessionPickerLoading ? (
                <div style={{ padding: "0.6rem 0.7rem", fontSize: "0.83rem", color: "var(--text-muted)" }}>Loading sessions…</div>
              ) : sessionPickerResults.length === 0 ? (
                <div style={{ padding: "0.6rem 0.7rem", fontSize: "0.83rem", color: "var(--text-muted)" }}>No sessions found.</div>
              ) : (
                sessionPickerResults
                  .filter((s) => {
                    if (!sessionPickerQuery.trim()) return true;
                    const q = sessionPickerQuery.toLowerCase();
                    return (
                      s.id.toLowerCase().includes(q) ||
                      s.plateNumber.toLowerCase().includes(q) ||
                      (s.zone?.code ?? "").toLowerCase().includes(q)
                    );
                  })
                  .slice(0, 20)
                  .map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        setNewPaymentSessionId(s.id);
                        const startedAt = new Date(s.startedAt).getTime();
                        const endedAt = s.endedAt ? new Date(s.endedAt).getTime() : Date.now();
                        const elapsedMinutes = Math.max(0, Math.ceil((endedAt - startedAt) / 60000));
                        const outstandingMinutes = Math.max(1, elapsedMinutes - (s.paidMinutes ?? 0));
                        const ratePerMin = Number(s.zone?.ratePerMin ?? 0);
                        if (Number.isFinite(ratePerMin) && ratePerMin > 0) {
                          const estimatedCents = Math.max(1, Math.round(ratePerMin * outstandingMinutes * 100));
                          setNewPaymentAmount(String(estimatedCents));
                        }
                      }}
                      style={{
                        width: "100%",
                        textAlign: "left",
                        border: "none",
                        borderTop: "1px solid var(--border)",
                        background: newPaymentSessionId === s.id ? "var(--surface)" : "transparent",
                        color: "var(--text)",
                        padding: "0.5rem 0.7rem",
                        cursor: "pointer",
                        fontSize: "0.82rem",
                      }}
                    >
                      <strong>{s.plateNumber}</strong> · {s.zone?.code ?? "-"} · {s.status} ·{" "}
                      <span style={{ color: "var(--text-muted)" }}>{new Date(s.startedAt).toLocaleString()}</span>
                    </button>
                  ))
              )}
            </div>

            <label style={{ display: "block", marginBottom: "0.35rem", fontSize: "0.875rem" }}>Session ID</label>
            <input
              type="text"
              value={newPaymentSessionId}
              onChange={(e) => setNewPaymentSessionId(e.target.value)}
              placeholder="Paste session ID"
              style={{ width: "100%", padding: "0.5rem", marginBottom: "0.75rem", border: "1px solid var(--border)", borderRadius: "var(--radius)", background: "var(--bg)", color: "var(--text)" }}
            />

            <label style={{ display: "block", marginBottom: "0.35rem", fontSize: "0.875rem" }}>Amount (cents)</label>
            <input
              type="number"
              min="1"
              value={newPaymentAmount}
              onChange={(e) => setNewPaymentAmount(e.target.value)}
              placeholder="e.g. 1500"
              style={{ width: "100%", padding: "0.5rem", marginBottom: "0.9rem", border: "1px solid var(--border)", borderRadius: "var(--radius)", background: "var(--bg)", color: "var(--text)" }}
            />

            {newPaymentResult && (
              <div style={{ border: "1px solid var(--border)", borderRadius: "8px", background: "var(--bg-subtle)", padding: "0.65rem", marginBottom: "0.8rem", fontSize: "0.83rem" }}>
                <div><strong>Transaction:</strong> {newPaymentResult.transactionId}</div>
                <div><strong>Intent:</strong> {newPaymentResult.paymentIntentId}</div>
                <div><strong>Status:</strong> {newPaymentResult.status}</div>
                <div style={{ marginTop: "0.35rem", color: "var(--text-muted)" }}><strong>Client secret:</strong> {newPaymentResult.clientSecret ?? "N/A"}</div>
              </div>
            )}

            <div style={{ display: "flex", gap: "0.5rem", justifyContent: "flex-end" }}>
              <button type="button" onClick={() => setPaymentDialogOpen(false)} style={exportBtnStyle}>
                Close
              </button>
              <button
                type="button"
                disabled={newPaymentSubmitting}
                onClick={async () => {
                  const sessionId = newPaymentSessionId.trim();
                  const amountCents = parseInt(newPaymentAmount, 10);
                  if (!sessionId || !Number.isFinite(amountCents) || amountCents <= 0) {
                    setError("Provide valid session ID and amount.");
                    return;
                  }
                  setNewPaymentSubmitting(true);
                  setError("");
                  try {
                    const result = await api<{
                      transactionId: string;
                      paymentIntentId: string;
                      clientSecret: string | null;
                      status: string;
                    }>("/api/payments/initiate", {
                      method: "POST",
                      headers: { "Idempotency-Key": `init-${sessionId}-${amountCents}` },
                      body: JSON.stringify({ sessionId, amountCents }),
                    });
                    setNewPaymentResult(result);
                    load();
                  } catch (err) {
                    setError(err instanceof ApiError ? err.message : "Failed to initiate payment");
                  } finally {
                    setNewPaymentSubmitting(false);
                  }
                }}
                style={{ ...exportBtnStyle, background: "var(--accent)", color: "white", border: "none" }}
              >
                {newPaymentSubmitting ? "Submitting…" : "Create payment"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({ title, value }: { title: string; value: number | string }) {
  const display = typeof value === "number" ? value.toLocaleString() : value;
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
        {display}
      </div>
    </div>
  );
}

const thStyle: React.CSSProperties = { textAlign: "left", padding: "0.75rem 1rem", fontSize: "0.9rem" };
const tdStyle: React.CSSProperties = { padding: "0.75rem 1rem" };
const exportBtnStyle: React.CSSProperties = {
  padding: "0.35rem 0.65rem",
  fontSize: "0.8125rem",
  background: "var(--bg-subtle)",
  border: "1px solid var(--border)",
  borderRadius: "var(--radius)",
  color: "var(--text)",
  fontWeight: 500,
};
