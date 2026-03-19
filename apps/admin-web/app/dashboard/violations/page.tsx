"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { api, ApiError, type Violation, type Zone } from "@/lib/api";

const STATUS_OPTIONS = ["OPEN", "REVIEWED", "APPROVED", "PAID", "ESCALATED"] as const;
const VIOLATION_TYPES = ["No Payment", "Overstay", "Wrong Zone"] as const;
const recordViolationButtonStyle: React.CSSProperties = {
  padding: "0.58rem 1rem",
  borderRadius: "10px",
  border: "1px solid #b91c1c",
  background: "linear-gradient(180deg, #ef4444 0%, #dc2626 100%)",
  color: "white",
  fontWeight: 700,
  fontSize: "0.9rem",
  letterSpacing: "0.01em",
  boxShadow: "0 8px 18px rgba(220, 38, 38, 0.24)",
};

function getAllowedStatusTransitions(current: string): string[] {
  switch (current) {
    case "OPEN":
      return ["REVIEWED", "ESCALATED"];
    case "REVIEWED":
      return ["APPROVED", "ESCALATED"];
    case "APPROVED":
      return ["PAID", "ESCALATED"];
    default:
      return [];
  }
}

export default function ViolationsPage() {
  const [violations, setViolations] = useState<Violation[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("");
  const [marshalOnly, setMarshalOnly] = useState(false);
  const [zoneFilter, setZoneFilter] = useState("");
  const [plateFilter, setPlateFilter] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [escalateTarget, setEscalateTarget] = useState<Violation | null>(null);
  const [escalateReason, setEscalateReason] = useState("");
  const [escalating, setEscalating] = useState(false);
  const [error, setError] = useState("");
  const escalationInputRef = useRef<HTMLTextAreaElement | null>(null);
  const [zones, setZones] = useState<Zone[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createForm, setCreateForm] = useState({
    zoneId: "",
    plateNumber: "",
    violationType: "No Payment",
    reason: "",
  });

  function load() {
    setLoading(true);
    setError("");
    const params = new URLSearchParams();
    if (statusFilter) params.set("status", statusFilter);
    if (marshalOnly) params.set("marshalOnly", "true");
    api<Violation[]>(`/api/violations?${params}`)
      .then(setViolations)
      .catch(() => setViolations([]))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
  }, [statusFilter, marshalOnly]);

  useEffect(() => {
    api<Zone[]>("/api/zones")
      .then((rows) => {
        const enabled = rows.filter((z) => z.enabled !== false);
        setZones(enabled);
        if (enabled.length > 0) {
          setCreateForm((prev) => ({ ...prev, zoneId: prev.zoneId || enabled[0].id }));
        }
      })
      .catch(() => setZones([]));
  }, []);

  async function performStatusUpdate(v: Violation, newStatus: string, reviewNote?: string) {
    setUpdatingId(v.id);
    setError("");
    try {
      await api(`/api/violations/${v.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: newStatus, reviewNote }),
      });
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update status");
    } finally {
      setUpdatingId(null);
    }
  }

  function updateStatus(v: Violation, newStatus: string) {
    if (!STATUS_OPTIONS.includes(newStatus as any)) return;
    if (newStatus === "ESCALATED") {
      setError("");
      setEscalateReason("");
      setEscalateTarget(v);
      return;
    }
    void performStatusUpdate(v, newStatus);
  }

  async function confirmEscalation() {
    if (!escalateTarget) return;
    const trimmed = escalateReason.trim();
    if (!trimmed) {
      setError("Escalation reason is required.");
      return;
    }
    setEscalating(true);
    try {
      await performStatusUpdate(escalateTarget, "ESCALATED", trimmed);
      setEscalateTarget(null);
      setEscalateReason("");
    } finally {
      setEscalating(false);
    }
  }

  function closeEscalationModal() {
    if (escalating) return;
    setEscalateTarget(null);
    setEscalateReason("");
  }

  async function createViolationDirectly() {
    if (!createForm.zoneId || !createForm.plateNumber.trim() || !createForm.reason.trim()) {
      setError("Zone, plate number and reason are required.");
      return;
    }
    setCreating(true);
    setError("");
    try {
      await api("/api/violations", {
        method: "POST",
        body: JSON.stringify({
          zoneId: createForm.zoneId,
          plateNumber: createForm.plateNumber.trim().toUpperCase(),
          violationType: createForm.violationType,
          reason: createForm.reason.trim(),
        }),
      });
      setCreateOpen(false);
      setCreateForm((prev) => ({ ...prev, plateNumber: "", reason: "", violationType: "No Payment" }));
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create violation");
    } finally {
      setCreating(false);
    }
  }

  useEffect(() => {
    if (!escalateTarget || escalating) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeEscalationModal();
      }
      if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        void confirmEscalation();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [escalateTarget, escalating, escalateReason]);

  useEffect(() => {
    if (escalateTarget) escalationInputRef.current?.focus();
  }, [escalateTarget]);

  if (loading && violations.length === 0) return <p>Loading violations…</p>;

  const filteredViolations = violations.filter((v) => {
    if (zoneFilter && !(v.session?.zone?.code ?? "").toLowerCase().includes(zoneFilter.toLowerCase())) return false;
    if (plateFilter && !(v.session?.plateNumber ?? "").toLowerCase().includes(plateFilter.toLowerCase())) return false;
    const noted = new Date(v.notedAt).getTime();
    if (fromDate) {
      const fromStart = new Date(fromDate);
      fromStart.setHours(0, 0, 0, 0);
      if (noted < fromStart.getTime()) return false;
    }
    if (toDate) {
      const toEnd = new Date(toDate);
      toEnd.setHours(23, 59, 59, 999);
      if (noted > toEnd.getTime()) return false;
    }
    return true;
  });

  const totalViolations = filteredViolations.length;
  const openCount = filteredViolations.filter((v) => (v.status ?? "OPEN") === "OPEN").length;
  const reviewedCount = filteredViolations.filter((v) => v.status === "REVIEWED").length;
  const approvedCount = filteredViolations.filter((v) => v.status === "APPROVED").length;
  const paidCount = filteredViolations.filter((v) => v.status === "PAID").length;
  const escalatedCount = filteredViolations.filter((v) => v.status === "ESCALATED").length;
  const marshalIssuedCount = filteredViolations.filter((v) => v.notedBy != null).length;

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.25rem", gap: "1rem", flexWrap: "wrap" }}>
        <h1 style={{ margin: 0, fontSize: "1.5rem", fontWeight: 700 }}>Violations</h1>
        <button
          type="button"
          style={recordViolationButtonStyle}
          onClick={() => setCreateOpen(true)}
        >
          Record Violation
        </button>
      </div>

      {filteredViolations.length > 0 && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))",
            gap: "1rem",
            marginBottom: "1.5rem",
          }}
        >
          <StatCard title="Total violations" value={totalViolations} />
          <StatCard title="Open" value={openCount} />
          <StatCard title="Reviewed" value={reviewedCount} />
          <StatCard title="Approved" value={approvedCount} />
          <StatCard title="Paid" value={paidCount} />
          <StatCard title="Escalated" value={escalatedCount} />
          <StatCard title="Marshal-issued" value={marshalIssuedCount} />
        </div>
      )}

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: "0.75rem",
          marginBottom: "1.25rem",
        }}
      >
        <label style={{ fontSize: "0.875rem", color: "var(--text-muted)" }}>Status:</label>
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
          {STATUS_OPTIONS.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <label style={{ display: "flex", alignItems: "center", gap: "0.35rem", fontSize: "0.875rem", cursor: "pointer" }}>
          <input type="checkbox" checked={marshalOnly} onChange={(e) => setMarshalOnly(e.target.checked)} />
          Marshal-issued only
        </label>
        <input
          type="text"
          placeholder="Zone code"
          value={zoneFilter}
          onChange={(e) => setZoneFilter(e.target.value)}
          style={{
            padding: "0.5rem 0.75rem",
            border: "1px solid var(--border)",
            borderRadius: "8px",
            background: "var(--surface)",
            color: "var(--text)",
            minWidth: "120px",
          }}
        />
        <input
          type="text"
          placeholder="Plate"
          value={plateFilter}
          onChange={(e) => setPlateFilter(e.target.value)}
          style={{
            padding: "0.5rem 0.75rem",
            border: "1px solid var(--border)",
            borderRadius: "8px",
            background: "var(--surface)",
            color: "var(--text)",
            minWidth: "120px",
          }}
        />
        <label style={{ fontSize: "0.875rem", color: "var(--text-muted)" }}>From</label>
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

      {error && <p style={{ color: "var(--danger)", marginBottom: "1rem" }}>{error}</p>}

      {filteredViolations.length === 0 ? (
        <p style={{ color: "var(--text-muted)" }}>No violations recorded.</p>
      ) : (
        <div style={{ border: "1px solid var(--border)", borderRadius: "10px", overflow: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: "720px" }}>
            <thead>
              <tr style={{ background: "var(--surface)" }}>
                <th style={thStyle}>Plate</th>
                <th style={thStyle}>Zone</th>
                <th style={thStyle}>Reason</th>
                <th style={thStyle}>Status</th>
                <th style={thStyle}>Noted at</th>
                <th style={thStyle}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredViolations.map((v) => (
                <tr key={v.id} style={{ borderTop: "1px solid var(--border)" }}>
                  <td style={tdStyle}>{v.session.plateNumber}</td>
                  <td style={tdStyle}>{v.session.zone?.code ?? "-"}</td>
                  <td style={tdStyle}>{v.reason}</td>
                  <td style={tdStyle}>
                    <span
                      style={{
                        fontSize: "0.8125rem",
                        padding: "0.2rem 0.5rem",
                        borderRadius: "var(--radius)",
                        background: v.status === "PAID" ? "var(--success-soft)" : v.status === "ESCALATED" ? "var(--danger-soft)" : "var(--bg-subtle)",
                        color: v.status === "PAID" ? "var(--success)" : v.status === "ESCALATED" ? "var(--danger)" : "var(--text-muted)",
                      }}
                    >
                      {v.status ?? "OPEN"}
                    </span>
                  </td>
                  <td style={tdStyle}>{new Date(v.notedAt).toLocaleString()}</td>
                  <td style={tdStyle}>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                      <Link href={`/dashboard/violations/${v.id}`} style={{ fontSize: "0.85rem" }}>
                        View
                      </Link>
                      <select
                        value={v.status ?? "OPEN"}
                        disabled={updatingId === v.id || getAllowedStatusTransitions(v.status ?? "OPEN").length === 0}
                        onChange={(e) => updateStatus(v, e.target.value)}
                        style={{
                          padding: "0.35rem 0.5rem",
                          border: "1px solid var(--border)",
                          borderRadius: "var(--radius)",
                          background: "var(--surface)",
                          fontSize: "0.8125rem",
                        }}
                      >
                        {[v.status ?? "OPEN", ...getAllowedStatusTransitions(v.status ?? "OPEN")].map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {escalateTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Escalate violation"
          onClick={closeEscalationModal}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.5)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 30,
            padding: "1rem",
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "min(520px, 100%)",
              background: "var(--surface)",
              border: "1px solid var(--border)",
              borderRadius: "12px",
              boxShadow: "var(--shadow)",
              padding: "1rem",
            }}
          >
            <h2 style={{ margin: "0 0 0.5rem", fontSize: "1.125rem", fontWeight: 700 }}>Escalate violation</h2>
            <p style={{ margin: "0 0 0.75rem", color: "var(--text-muted)", fontSize: "0.9rem" }}>
              Provide a reason for escalating plate {escalateTarget.session?.plateNumber ?? "-"}.
            </p>
            <textarea
              ref={escalationInputRef}
              value={escalateReason}
              onChange={(e) => setEscalateReason(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  void confirmEscalation();
                }
              }}
              rows={4}
              placeholder="Enter escalation reason"
              style={{
                width: "100%",
                border: "1px solid var(--border)",
                borderRadius: "8px",
                background: "var(--bg)",
                color: "var(--text)",
                padding: "0.6rem 0.7rem",
                resize: "vertical",
              }}
            />
            <div style={{ marginTop: "0.85rem", display: "flex", justifyContent: "flex-end", gap: "0.6rem" }}>
              <button
                type="button"
                onClick={closeEscalationModal}
                disabled={escalating}
              >
                Cancel
              </button>
              <button type="button" className="btn-primary" onClick={confirmEscalation} disabled={escalating}>
                {escalating ? "Saving..." : "Confirm escalation"}
              </button>
            </div>
          </div>
        </div>
      )}
      {createOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Record violation"
          onClick={() => !creating && setCreateOpen(false)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.5)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 30,
            padding: "1rem",
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "min(560px, 100%)",
              background: "var(--surface)",
              border: "1px solid var(--border)",
              borderRadius: "14px",
              boxShadow: "var(--shadow-md)",
              padding: "1.1rem",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "flex-start",
                justifyContent: "space-between",
                gap: "0.75rem",
                marginBottom: "1rem",
              }}
            >
              <div>
                <h2 style={{ margin: "0 0 0.35rem", fontSize: "1.125rem", fontWeight: 700 }}>Record violation</h2>
                <p style={{ margin: 0, color: "var(--text-muted)", fontSize: "0.9rem" }}>
                  Capture a new violation with zone, plate, type and reason.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !creating && setCreateOpen(false)}
                disabled={creating}
                aria-label="Close record violation dialog"
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  border: "1px solid var(--border)",
                  background: "var(--surface)",
                  color: "var(--text-muted)",
                  fontSize: "1rem",
                  lineHeight: 1,
                }}
              >
                ×
              </button>
            </div>
            <div style={{ display: "grid", gap: "0.85rem" }}>
              <div style={{ display: "grid", gap: "0.4rem" }}>
                <label style={{ fontSize: "0.84rem", fontWeight: 600, color: "var(--text-secondary)" }}>
                  Zone
                </label>
                <select
                  value={createForm.zoneId}
                  onChange={(e) => setCreateForm((f) => ({ ...f, zoneId: e.target.value }))}
                  style={{
                    padding: "0.6rem 0.75rem",
                    border: "1px solid var(--border)",
                    borderRadius: "10px",
                    background: "var(--surface)",
                    color: "var(--text)",
                  }}
                >
                  {zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.code} - {z.name}
                    </option>
                  ))}
                </select>
              </div>
              <div style={{ display: "grid", gap: "0.4rem" }}>
                <label style={{ fontSize: "0.84rem", fontWeight: 600, color: "var(--text-secondary)" }}>
                  Plate number
                </label>
                <input
                  value={createForm.plateNumber}
                  onChange={(e) => setCreateForm((f) => ({ ...f, plateNumber: e.target.value.toUpperCase() }))}
                  placeholder="e.g. ABZ 1234"
                  style={{
                    padding: "0.6rem 0.75rem",
                    border: "1px solid var(--border)",
                    borderRadius: "10px",
                    background: "var(--surface)",
                    color: "var(--text)",
                  }}
                />
              </div>
              <div style={{ display: "grid", gap: "0.4rem" }}>
                <label style={{ fontSize: "0.84rem", fontWeight: 600, color: "var(--text-secondary)" }}>
                  Violation type
                </label>
                <select
                  value={createForm.violationType}
                  onChange={(e) => setCreateForm((f) => ({ ...f, violationType: e.target.value }))}
                  style={{
                    padding: "0.6rem 0.75rem",
                    border: "1px solid var(--border)",
                    borderRadius: "10px",
                    background: "var(--surface)",
                    color: "var(--text)",
                  }}
                >
                  {VIOLATION_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div style={{ display: "grid", gap: "0.4rem" }}>
                <label style={{ fontSize: "0.84rem", fontWeight: 600, color: "var(--text-secondary)" }}>
                  Reason
                </label>
                <textarea
                  rows={4}
                  value={createForm.reason}
                  onChange={(e) => setCreateForm((f) => ({ ...f, reason: e.target.value }))}
                  placeholder="Explain what happened..."
                  style={{
                    padding: "0.6rem 0.75rem",
                    border: "1px solid var(--border)",
                    borderRadius: "10px",
                    background: "var(--surface)",
                    color: "var(--text)",
                    resize: "vertical",
                  }}
                />
              </div>
            </div>
            <div style={{ marginTop: "1rem", display: "flex", justifyContent: "flex-end", gap: "0.6rem" }}>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                disabled={creating}
                style={{
                  padding: "0.55rem 0.95rem",
                  borderRadius: "10px",
                  border: "1px solid var(--border)",
                  background: "var(--surface)",
                  color: "var(--text-secondary)",
                  fontWeight: 600,
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                style={recordViolationButtonStyle}
                onClick={createViolationDirectly}
                disabled={creating}
              >
                {creating ? "Recording..." : "Record"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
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
