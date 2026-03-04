"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";
import { api, ApiError, type Violation } from "@/lib/api";
import { enqueueMarkViolationPaid } from "@/lib/offline-queue";

export default function ViolationDetailPage() {
  const { user } = useAuth();
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;

  const [v, setV] = useState<Violation | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [marking, setMarking] = useState(false);

  function load() {
    if (!id) return;
    api<Violation>(`/api/violations/${id}`)
      .then((one) => {
        setV(one);
      })
      .catch((err: unknown) => setError(err instanceof ApiError ? err.message : "Failed to load"))
      .finally(() => setLoading(false));
  }

  useEffect(() => { load(); }, [id]);

  async function markAsPaid() {
    if (!v || v.status !== "APPROVED" || v.notedBy !== user?.id) return;
    setMarking(true);
    if (!navigator.onLine) {
      enqueueMarkViolationPaid({ violationId: v.id });
      setV((prev) => prev ? { ...prev, status: "PAID" } : null);
      setMarking(false);
      return;
    }
    try {
      await api(`/api/violations/${v.id}`, { method: "PATCH", body: JSON.stringify({ status: "PAID" }) });
      setV((prev) => prev ? { ...prev, status: "PAID" } : null);
    } catch (err) {
      if (!(err instanceof ApiError)) {
        enqueueMarkViolationPaid({ violationId: v.id });
        setV((prev) => prev ? { ...prev, status: "PAID" } : null);
      }
    } finally {
      setMarking(false);
    }
  }

  if (loading) return <div><h1>Violation details</h1><p>Loading…</p></div>;
  if (error || !v) return <div><h1>Violation details</h1><div className="alert-error">{error || "Not found"}</div><Link href="/dashboard/violations">Back to list</Link></div>;

  const session = v.session;
  const zone = session?.zone;

  return (
    <div>
      <h1 style={{ margin: "0 0 1rem", fontSize: "1.5rem", fontWeight: 700 }}>Violation details</h1>
      <div className="card">
        <dl style={{ margin: 0, display: "grid", gap: "0.5rem" }}>
          <div><dt style={{ color: "var(--text-muted)", fontSize: "0.875rem" }}>Plate</dt><dd><strong>{session?.plateNumber ?? "—"}</strong></dd></div>
          <div><dt style={{ color: "var(--text-muted)", fontSize: "0.875rem" }}>Zone</dt><dd>{zone?.name ?? zone?.code ?? "—"}</dd></div>
          <div><dt style={{ color: "var(--text-muted)", fontSize: "0.875rem" }}>Type</dt><dd>{v.violationType ?? v.reason ?? "—"}</dd></div>
          <div><dt style={{ color: "var(--text-muted)", fontSize: "0.875rem" }}>Reason</dt><dd>{v.reason}</dd></div>
          <div><dt style={{ color: "var(--text-muted)", fontSize: "0.875rem" }}>Fine</dt><dd>{v.fineAmountCents != null ? `$${(v.fineAmountCents / 100).toFixed(2)}` : "—"}</dd></div>
          <div><dt style={{ color: "var(--text-muted)", fontSize: "0.875rem" }}>Status</dt><dd>{v.status ?? "—"}</dd></div>
          <div><dt style={{ color: "var(--text-muted)", fontSize: "0.875rem" }}>Time</dt><dd>{new Date(v.notedAt).toLocaleString()}</dd></div>
          {v.notes && <div><dt style={{ color: "var(--text-muted)", fontSize: "0.875rem" }}>Notes</dt><dd>{v.notes}</dd></div>}
        </dl>
        <div style={{ marginTop: "1rem", display: "flex", gap: "0.75rem", alignItems: "center" }}>
          <Link href="/dashboard/violations">← Back to list</Link>
          {v.status === "APPROVED" && v.notedBy === user?.id && (
            <button type="button" onClick={markAsPaid} disabled={marking} className="btn-primary">
              {marking ? "…" : "Mark as paid"}
            </button>
          )}
        </div>
      </div>
      {v.transitionHistory && v.transitionHistory.length > 0 && (
        <div className="card" style={{ marginTop: "1rem" }}>
          <h2 style={{ margin: "0 0 0.75rem", fontSize: "1rem", fontWeight: 700 }}>Transition history</h2>
          <div style={{ display: "grid", gap: "0.75rem" }}>
            {v.transitionHistory.map((t) => (
              <div key={t.id} style={{ borderTop: "1px solid var(--border)", paddingTop: "0.75rem" }}>
                <div style={{ fontSize: "0.875rem" }}>
                  <strong>{t.fromStatus ?? "Unknown"}</strong> {" -> "} <strong>{t.toStatus ?? "Unknown"}</strong>
                </div>
                <div style={{ color: "var(--text-muted)", fontSize: "0.8125rem" }}>
                  {new Date(t.createdAt).toLocaleString()}
                </div>
                {t.reviewNote && (
                  <div style={{ marginTop: "0.35rem", fontSize: "0.875rem" }}>{t.reviewNote}</div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
