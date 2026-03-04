"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";
import { api, ApiError, type Violation } from "@/lib/api";
import { enqueueMarkViolationPaid } from "@/lib/offline-queue";

export default function ViolationsPage() {
  const { user } = useAuth();
  const [list, setList] = useState<Violation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [zoneId, setZoneId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [markingId, setMarkingId] = useState<string | null>(null);

  function load() {
    setLoading(true);
    setError("");
    const params = new URLSearchParams();
    params.set("marshalOnly", "true");
    if (statusFilter) params.set("status", statusFilter);
    if (zoneId) params.set("zoneId", zoneId);
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    api<Violation[]>(`/api/violations?${params}`)
      .then(setList)
      .catch((err: unknown) => setError(err instanceof ApiError ? err.message : "Failed to load"))
      .finally(() => setLoading(false));
  }

  useEffect(() => { load(); }, []);
  useEffect(() => {
    const t = setInterval(load, 30 * 1000);
    return () => clearInterval(t);
  }, []);

  async function markAsPaid(v: Violation) {
    if (v.notedBy !== user?.id || v.status !== "APPROVED") return;
    setMarkingId(v.id);
    if (!navigator.onLine) {
      enqueueMarkViolationPaid({ violationId: v.id });
      setList((prev) => prev.map((x) => (x.id === v.id ? { ...x, status: "PAID" } : x)));
      setMarkingId(null);
      return;
    }
    try {
      await api(`/api/violations/${v.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "PAID" }),
      });
      load();
    } catch (err) {
      if (!(err instanceof ApiError)) {
        enqueueMarkViolationPaid({ violationId: v.id });
        setList((prev) => prev.map((x) => (x.id === v.id ? { ...x, status: "PAID" } : x)));
      } else {
        setError("Failed to mark as paid");
      }
    } finally {
      setMarkingId(null);
    }
  }

  return (
    <div>
      <h1 style={{ margin: "0 0 1rem", fontSize: "1.5rem", fontWeight: 700 }}>Violations</h1>
      <div className="card">
        <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", alignItems: "flex-end", marginBottom: "1rem" }}>
          <div>
            <label style={{ display: "block", fontSize: "0.75rem", marginBottom: "0.25rem" }}>Status</label>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} style={{ padding: "0.5rem" }}>
              <option value="">All</option>
              <option value="OPEN">Open</option>
              <option value="REVIEWED">Reviewed</option>
              <option value="APPROVED">Approved</option>
              <option value="PAID">Paid</option>
              <option value="ESCALATED">Escalated</option>
            </select>
          </div>
          <div>
            <label style={{ display: "block", fontSize: "0.75rem", marginBottom: "0.25rem" }}>From date</label>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} style={{ padding: "0.5rem" }} />
          </div>
          <div>
            <label style={{ display: "block", fontSize: "0.75rem", marginBottom: "0.25rem" }}>To date</label>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} style={{ padding: "0.5rem" }} />
          </div>
          <button type="button" className="btn-primary" onClick={load}>Apply filters</button>
        </div>
        {error && <div className="alert-error">{error}</div>}
        {loading ? (
          <p style={{ color: "var(--text-muted)" }}>Loading…</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Plate</th>
                  <th>Zone</th>
                  <th>Type</th>
                  <th>Fine</th>
                  <th>Status</th>
                  <th>Time</th>
                </tr>
              </thead>
              <tbody>
                {list.map((v) => (
                  <tr key={v.id}>
                    <td>{v.session?.plateNumber ?? "—"}</td>
                    <td>{v.session?.zone?.name ?? v.session?.zone?.code ?? "—"}</td>
                    <td>{v.violationType ?? v.reason ?? "—"}</td>
                    <td>{v.fineAmountCents != null ? `$${(v.fineAmountCents / 100).toFixed(2)}` : "—"}</td>
                    <td>{v.status ?? "—"}</td>
                    <td>{new Date(v.notedAt).toLocaleString()}</td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      <Link href={`/dashboard/violations/${v.id}`} style={{ fontSize: "0.875rem", marginRight: "0.5rem" }}>Details</Link>
                      {v.status === "APPROVED" && v.notedBy === user?.id && (
                        <button type="button" onClick={() => markAsPaid(v)} disabled={markingId === v.id} className="btn-primary" style={{ padding: "0.25rem 0.5rem", fontSize: "0.8125rem" }}>
                          {markingId === v.id ? "…" : "Mark paid"}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!loading && list.length === 0 && <p style={{ color: "var(--text-muted)" }}>No violations found.</p>}
      </div>
    </div>
  );
}
