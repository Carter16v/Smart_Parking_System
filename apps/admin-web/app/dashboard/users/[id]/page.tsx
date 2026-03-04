"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  api,
  ApiError,
  type UserAdmin,
  type ParkingSession,
  type TransactionRecord,
} from "@/lib/api";

const ROLES = ["ADMIN", "MOTORIST", "MARSHAL"] as const;
const TABS = ["details", "parking", "payments", "reset"] as const;
type TabId = (typeof TABS)[number];

const inputStyle: React.CSSProperties = {
  width: "100%",
  padding: "0.6rem 0.75rem",
  background: "var(--bg)",
  border: "1px solid var(--border)",
  borderRadius: "8px",
  color: "var(--text)",
};

export default function ViewUserPage() {
  const params = useParams();
  const id = params.id as string;
  const [user, setUser] = useState<UserAdmin | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState<TabId>("details");

  // Details edit form
  const [editForm, setEditForm] = useState<{
    name: string;
    roleCode: "ADMIN" | "MOTORIST" | "MARSHAL";
    suspended: boolean;
  }>({ name: "", roleCode: "MOTORIST", suspended: false });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  // Parking
  const [sessions, setSessions] = useState<ParkingSession[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);

  // Payments
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [transactionsLoading, setTransactionsLoading] = useState(false);

  // Reset password
  const [resetLink, setResetLink] = useState<string | null>(null);
  const [resetLoading, setResetLoading] = useState(false);
  const [resetError, setResetError] = useState("");

  function loadUser() {
    if (!id) return;
    setLoading(true);
    setError("");
    api<UserAdmin>(`/api/users/${id}`)
      .then((u) => {
        setUser(u);
        setEditForm({
          name: u.name ?? "",
          roleCode: (u.role?.code as "ADMIN" | "MOTORIST" | "MARSHAL") ?? "MOTORIST",
          suspended: u.suspended ?? false,
        });
      })
      .catch((err) => {
        setUser(null);
        setError(err instanceof ApiError ? err.message : "User not found");
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    loadUser();
  }, [id]);

  useEffect(() => {
    if (activeTab === "parking" && id) {
      setSessionsLoading(true);
      api<ParkingSession[]>(`/api/users/${id}/sessions`)
        .then(setSessions)
        .catch(() => setSessions([]))
        .finally(() => setSessionsLoading(false));
    }
  }, [activeTab, id]);

  useEffect(() => {
    if (activeTab === "payments" && id) {
      setTransactionsLoading(true);
      api<TransactionRecord[]>(`/api/users/${id}/transactions`)
        .then(setTransactions)
        .catch(() => setTransactions([]))
        .finally(() => setTransactionsLoading(false));
    }
  }, [activeTab, id]);

  async function handleSaveDetails(e: React.FormEvent) {
    e.preventDefault();
    if (!id) return;
    setSaveError("");
    setSaving(true);
    try {
      await api(`/api/users/${id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: editForm.name || null,
          roleCode: editForm.roleCode,
          suspended: editForm.suspended,
        }),
      });
      setUser((prev) =>
        prev
          ? {
              ...prev,
              name: editForm.name || null,
              role: prev.role ? { ...prev.role, code: editForm.roleCode } : { id: "", code: editForm.roleCode, name: editForm.roleCode },
              suspended: editForm.suspended,
            }
          : null
      );
    } catch (err) {
      setSaveError(err instanceof ApiError ? err.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  }

  async function handleResetPassword() {
    if (!id) return;
    setResetError("");
    setResetLink(null);
    setResetLoading(true);
    try {
      const data = await api<{ ok: boolean; resetLink?: string }>(`/api/users/${id}/reset-password`, {
        method: "POST",
      });
      if (data.resetLink) setResetLink(data.resetLink);
      else setResetLink("(Check server config for reset link)");
    } catch (err) {
      setResetError(err instanceof ApiError ? err.message : "Failed to generate reset link");
    } finally {
      setResetLoading(false);
    }
  }

  if (loading) return <p style={{ color: "var(--text-muted)" }}>Loading user…</p>;
  if (error || !user)
    return (
      <div>
        <Link href="/dashboard/users" style={{ fontSize: "0.875rem", color: "var(--accent)", textDecoration: "none" }}>
          ← Back to users
        </Link>
        <p style={{ color: "var(--danger)", marginTop: "1rem" }}>{error || "User not found"}</p>
      </div>
    );

  const tabStyle = (tab: TabId): React.CSSProperties => ({
    padding: "0.6rem 1rem",
    border: "none",
    borderBottom: activeTab === tab ? "2px solid var(--accent)" : "2px solid transparent",
    background: "none",
    color: activeTab === tab ? "var(--accent)" : "var(--text-muted)",
    fontWeight: activeTab === tab ? 600 : 500,
    fontSize: "0.9rem",
    cursor: "pointer",
    marginBottom: "-1px",
  });

  return (
    <div>
      <div style={{ marginBottom: "1.5rem" }}>
        <Link
          href="/dashboard/users"
          style={{
            fontSize: "0.875rem",
            color: "var(--accent)",
            textDecoration: "none",
            marginBottom: "0.5rem",
            display: "inline-block",
          }}
        >
          ← Back to users
        </Link>
        <h1 style={{ margin: "0.25rem 0 0", fontSize: "1.5rem", fontWeight: 700 }}>
          {user.email}
        </h1>
        <p style={{ margin: "0.25rem 0 0", fontSize: "0.875rem", color: "var(--text-muted)" }}>
          {user.name || "No name"} · {user.role?.code ?? "—"} ·{" "}
          <span style={{ color: user.suspended ? "var(--danger)" : "var(--success)", fontWeight: 500 }}>
            {user.suspended ? "Suspended" : "Active"}
          </span>
        </p>
      </div>

      {/* Tabs */}
      <div
        style={{
          borderBottom: "1px solid var(--border)",
          display: "flex",
          gap: "0.25rem",
          marginBottom: 0,
        }}
      >
        {TABS.map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setActiveTab(tab)}
            style={tabStyle(tab)}
          >
            {tab === "details" && "Details"}
            {tab === "parking" && "Parking"}
            {tab === "payments" && "Payments"}
            {tab === "reset" && "Reset password"}
          </button>
        ))}
      </div>

      {/* Tab panels */}
      <div
        style={{
          background: "var(--surface)",
          border: "1px solid var(--border)",
          borderTop: "none",
          borderRadius: "0 0 12px 12px",
          padding: "1.5rem",
          boxShadow: "var(--shadow)",
          minHeight: "280px",
        }}
      >
        {activeTab === "details" && (
          <div style={{ maxWidth: "420px" }}>
            <form onSubmit={handleSaveDetails}>
              <div style={{ marginBottom: "1rem" }}>
                <label style={{ display: "block", marginBottom: "0.35rem", fontSize: "0.875rem", color: "var(--text-muted)" }}>
                  Email
                </label>
                <div style={{ padding: "0.6rem 0.75rem", background: "var(--bg-subtle)", borderRadius: "8px", color: "var(--text-muted)", fontSize: "0.9rem" }}>
                  {user.email}
                </div>
              </div>
              <div style={{ marginBottom: "1rem" }}>
                <label style={{ display: "block", marginBottom: "0.35rem", fontSize: "0.875rem", color: "var(--text-muted)" }}>
                  Name
                </label>
                <input
                  type="text"
                  value={editForm.name}
                  onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="Optional"
                  style={inputStyle}
                />
              </div>
              <div style={{ marginBottom: "1rem" }}>
                <label style={{ display: "block", marginBottom: "0.35rem", fontSize: "0.875rem", color: "var(--text-muted)" }}>
                  Role
                </label>
                <select
                  value={editForm.roleCode}
                  onChange={(e) => setEditForm((f) => ({ ...f, roleCode: e.target.value as typeof editForm.roleCode }))}
                  style={inputStyle}
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </div>
              <div style={{ marginBottom: "1.25rem" }}>
                <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontSize: "0.9rem", cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={editForm.suspended}
                    onChange={(e) => setEditForm((f) => ({ ...f, suspended: e.target.checked }))}
                  />
                  <span>Suspended</span>
                </label>
              </div>
              <div style={{ marginBottom: "0.5rem", fontSize: "0.8125rem", color: "var(--text-muted)" }}>
                Created: {user.createdAt ? new Date(user.createdAt).toLocaleString() : "—"}
              </div>
              {saveError && <p style={{ color: "var(--danger)", fontSize: "0.875rem", marginBottom: "0.5rem" }}>{saveError}</p>}
              <button
                type="submit"
                disabled={saving}
                style={{
                  padding: "0.6rem 1.25rem",
                  background: "var(--accent)",
                  border: "none",
                  borderRadius: "8px",
                  color: "white",
                  fontWeight: 600,
                  fontSize: "0.9rem",
                }}
              >
                {saving ? "Saving…" : "Save changes"}
              </button>
            </form>
          </div>
        )}

        {activeTab === "parking" && (
          <div>
            <h3 style={{ margin: "0 0 1rem", fontSize: "1rem", fontWeight: 600 }}>Parking history</h3>
            {sessionsLoading ? (
              <p style={{ color: "var(--text-muted)" }}>Loading…</p>
            ) : sessions.length === 0 ? (
              <p style={{ color: "var(--text-muted)" }}>No parking sessions for this user.</p>
            ) : (
              <div style={{ overflow: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.875rem" }}>
                  <thead>
                    <tr style={{ borderBottom: "1px solid var(--border)", textAlign: "left" }}>
                      <th style={{ padding: "0.6rem 0.75rem", fontWeight: 600 }}>Zone</th>
                      <th style={{ padding: "0.6rem 0.75rem", fontWeight: 600 }}>Plate</th>
                      <th style={{ padding: "0.6rem 0.75rem", fontWeight: 600 }}>Started</th>
                      <th style={{ padding: "0.6rem 0.75rem", fontWeight: 600 }}>Ended</th>
                      <th style={{ padding: "0.6rem 0.75rem", fontWeight: 600 }}>Status</th>
                      <th style={{ padding: "0.6rem 0.75rem", fontWeight: 600 }}>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sessions.map((s) => (
                      <tr key={s.id} style={{ borderBottom: "1px solid var(--border)" }}>
                        <td style={{ padding: "0.6rem 0.75rem" }}>{s.zone?.code ?? "—"}</td>
                        <td style={{ padding: "0.6rem 0.75rem" }}>{s.plateNumber ?? "—"}</td>
                        <td style={{ padding: "0.6rem 0.75rem", color: "var(--text-muted)" }}>
                          {new Date(s.startedAt).toLocaleString()}
                        </td>
                        <td style={{ padding: "0.6rem 0.75rem", color: "var(--text-muted)" }}>
                          {s.endedAt ? new Date(s.endedAt).toLocaleString() : "—"}
                        </td>
                        <td style={{ padding: "0.6rem 0.75rem" }}>{s.status}</td>
                        <td style={{ padding: "0.6rem 0.75rem" }}>
                          {s.amountPaidCents != null ? `$${(s.amountPaidCents / 100).toFixed(2)}` : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {activeTab === "payments" && (
          <div>
            <h3 style={{ margin: "0 0 1rem", fontSize: "1rem", fontWeight: 600 }}>Payment history</h3>
            {transactionsLoading ? (
              <p style={{ color: "var(--text-muted)" }}>Loading…</p>
            ) : transactions.length === 0 ? (
              <p style={{ color: "var(--text-muted)" }}>No payment transactions for this user.</p>
            ) : (
              <div style={{ overflow: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.875rem" }}>
                  <thead>
                    <tr style={{ borderBottom: "1px solid var(--border)", textAlign: "left" }}>
                      <th style={{ padding: "0.6rem 0.75rem", fontWeight: 600 }}>Date</th>
                      <th style={{ padding: "0.6rem 0.75rem", fontWeight: 600 }}>Zone</th>
                      <th style={{ padding: "0.6rem 0.75rem", fontWeight: 600 }}>Amount</th>
                      <th style={{ padding: "0.6rem 0.75rem", fontWeight: 600 }}>Status</th>
                      <th style={{ padding: "0.6rem 0.75rem", fontWeight: 600 }}>Ref</th>
                    </tr>
                  </thead>
                  <tbody>
                    {transactions.map((t) => (
                      <tr key={t.id} style={{ borderBottom: "1px solid var(--border)" }}>
                        <td style={{ padding: "0.6rem 0.75rem", color: "var(--text-muted)" }}>
                          {new Date(t.createdAt).toLocaleString()}
                        </td>
                        <td style={{ padding: "0.6rem 0.75rem" }}>{t.session?.zone?.code ?? "—"}</td>
                        <td style={{ padding: "0.6rem 0.75rem" }}>${(t.amountCents / 100).toFixed(2)}</td>
                        <td style={{ padding: "0.6rem 0.75rem" }}>{t.status}</td>
                        <td style={{ padding: "0.6rem 0.75rem", fontSize: "0.8rem" }}>{t.gatewayRef ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {activeTab === "reset" && (
          <div style={{ maxWidth: "480px" }}>
            <h3 style={{ margin: "0 0 0.5rem", fontSize: "1rem", fontWeight: 600 }}>Reset password</h3>
            <p style={{ margin: "0 0 1rem", fontSize: "0.875rem", color: "var(--text-muted)" }}>
              Generate a one-time link to send to the user. They can set a new password from that link.
            </p>
            <button
              type="button"
              disabled={resetLoading}
              onClick={handleResetPassword}
              style={{
                padding: "0.6rem 1.25rem",
                background: "var(--accent)",
                border: "none",
                borderRadius: "8px",
                color: "white",
                fontWeight: 600,
                fontSize: "0.9rem",
              }}
            >
              {resetLoading ? "Generating…" : "Generate reset link"}
            </button>
            {resetError && <p style={{ color: "var(--danger)", fontSize: "0.875rem", marginTop: "0.75rem" }}>{resetError}</p>}
            {resetLink && (
              <div
                style={{
                  marginTop: "1rem",
                  padding: "1rem",
                  background: "var(--accent-soft)",
                  borderRadius: "8px",
                  border: "1px solid var(--accent)",
                }}
              >
                <div style={{ fontSize: "0.8125rem", fontWeight: 600, marginBottom: "0.35rem" }}>Reset link (share with user)</div>
                <a href={resetLink} target="_blank" rel="noreferrer" style={{ wordBreak: "break-all", color: "var(--accent)", fontSize: "0.875rem" }}>
                  {resetLink}
                </a>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
