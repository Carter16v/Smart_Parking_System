"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { api, ApiError, type Violation } from "@/lib/api";

function getStatusStyles(status: string) {
  if (status === "PAID") {
    return { background: "var(--success-soft)", color: "var(--success)" };
  }
  if (status === "ESCALATED") {
    return { background: "var(--danger-soft)", color: "var(--danger)" };
  }
  if (status === "APPROVED" || status === "REVIEWED") {
    return { background: "var(--accent-soft)", color: "var(--accent)" };
  }
  return { background: "var(--bg-subtle)", color: "var(--text-muted)" };
}

export default function AdminViolationDetailPage() {
  const params = useParams();
  const id = params.id as string;
  const [violation, setViolation] = useState<Violation | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    setError("");
    api<Violation>(`/api/violations/${id}`)
      .then(setViolation)
      .catch((err: unknown) => setError(err instanceof ApiError ? err.message : "Failed to load violation"))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <p style={{ color: "var(--text-muted)" }}>Loading violation…</p>;

  if (error || !violation) {
    return (
      <div>
        <h1 style={{ margin: "0 0 1rem", fontSize: "1.5rem", fontWeight: 700 }}>Violation details</h1>
        <p style={{ color: "var(--danger)" }}>{error || "Violation not found"}</p>
        <Link href="/dashboard/violations">← Back to violations</Link>
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem", gap: "1rem", flexWrap: "wrap" }}>
        <div>
          <h1 style={{ margin: 0, fontSize: "1.6rem", fontWeight: 700 }}>Violation details</h1>
          <p style={{ margin: "0.35rem 0 0", color: "var(--text-muted)", fontSize: "0.9rem" }}>
            ID: {violation.id}
          </p>
        </div>
        <Link href="/dashboard/violations">← Back to violations</Link>
      </div>

      <div
        style={{
          border: "1px solid var(--border)",
          borderRadius: "12px",
          background: "var(--surface)",
          boxShadow: "var(--shadow)",
          padding: "1rem",
          marginBottom: "1rem",
        }}
      >
        <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginBottom: "0.9rem" }}>
          <span
            style={{
              padding: "0.28rem 0.6rem",
              borderRadius: "999px",
              fontSize: "0.78rem",
              fontWeight: 600,
              letterSpacing: "0.03em",
              ...getStatusStyles(violation.status ?? "OPEN"),
            }}
          >
            {violation.status ?? "OPEN"}
          </span>
          <span style={{ padding: "0.28rem 0.6rem", borderRadius: "999px", fontSize: "0.78rem", background: "var(--bg-subtle)", color: "var(--text-muted)" }}>
            {violation.violationType ?? "General"}
          </span>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: "0.85rem 1rem",
          }}
        >
          <Field label="Plate" value={violation.session?.plateNumber ?? "—"} strong />
          <Field label="Zone" value={violation.session?.zone?.name ?? violation.session?.zone?.code ?? "—"} />
          <Field label="Reason" value={violation.reason ?? "—"} />
          <Field label="Fine" value={violation.fineAmountCents != null ? `$${(violation.fineAmountCents / 100).toFixed(2)}` : "—"} />
          <Field label="Noted at" value={new Date(violation.notedAt).toLocaleString()} />
          <div>
            <div style={{ color: "var(--text-muted)", fontSize: "0.79rem", marginBottom: "0.2rem" }}>Session ID</div>
            <div style={{ fontSize: "0.92rem", fontWeight: 500 }}>
              {violation.sessionId ? (
                <Link href={`/dashboard/sessions/${violation.sessionId}`}>{violation.sessionId}</Link>
              ) : (
                "—"
              )}
            </div>
          </div>
        </div>

        {violation.notes && (
          <div style={{ marginTop: "1rem", borderTop: "1px solid var(--border)", paddingTop: "0.9rem" }}>
            <div style={{ color: "var(--text-muted)", fontSize: "0.8rem", marginBottom: "0.25rem" }}>Notes</div>
            <div style={{ fontSize: "0.92rem", lineHeight: 1.5 }}>{violation.notes}</div>
          </div>
        )}
      </div>

      {violation.transitionHistory && violation.transitionHistory.length > 0 && (
        <div
          style={{
            border: "1px solid var(--border)",
            borderRadius: "12px",
            background: "var(--surface)",
            boxShadow: "var(--shadow)",
            padding: "1rem",
          }}
        >
          <h2 style={{ margin: "0 0 0.85rem", fontSize: "1rem", fontWeight: 700 }}>Transition history</h2>
          <div style={{ display: "grid", gap: "0.75rem" }}>
            {violation.transitionHistory.map((t) => (
              <div
                key={t.id}
                style={{
                  border: "1px solid var(--border)",
                  borderRadius: "10px",
                  padding: "0.75rem",
                  background: "var(--bg-subtle)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap", fontSize: "0.875rem" }}>
                  <strong>{t.fromStatus ?? "Unknown"}</strong>
                  <span style={{ color: "var(--text-muted)" }}>→</span>
                  <strong>{t.toStatus ?? "Unknown"}</strong>
                </div>
                <div style={{ color: "var(--text-muted)", fontSize: "0.8125rem" }}>{new Date(t.createdAt).toLocaleString()}</div>
                {t.reviewNote && <div style={{ marginTop: "0.45rem", fontSize: "0.875rem", lineHeight: 1.45 }}>{t.reviewNote}</div>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Field({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div>
      <div style={{ color: "var(--text-muted)", fontSize: "0.79rem", marginBottom: "0.2rem" }}>{label}</div>
      <div style={{ fontSize: "0.92rem", fontWeight: strong ? 700 : 500 }}>{value}</div>
    </div>
  );
}
