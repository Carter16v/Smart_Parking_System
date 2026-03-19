"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, ApiError, type UserAdmin, type ParkingSession, type TransactionRecord } from "@/lib/api";

const ROLES = ["ADMIN", "MOTORIST", "MARSHAL"] as const;

const inputStyle: React.CSSProperties = {
  width: "100%",
  padding: "0.6rem 0.75rem",
  background: "var(--bg)",
  border: "1px solid var(--border)",
  borderRadius: "8px",
  color: "var(--text)",
};
const PAGE_SIZE = 10;

export default function UsersPage() {
  const [users, setUsers] = useState<UserAdmin[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<"" | "ADMIN" | "MOTORIST" | "MARSHAL">("");
  const [statusFilter, setStatusFilter] = useState<"" | "active" | "suspended">("");
  const [resetLink, setResetLink] = useState<string | null>(null);
  const [historyUser, setHistoryUser] = useState<UserAdmin | null>(null);
  const [historySessions, setHistorySessions] = useState<ParkingSession[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [paymentUser, setPaymentUser] = useState<UserAdmin | null>(null);
  const [paymentTransactions, setPaymentTransactions] = useState<TransactionRecord[]>([]);
  const [paymentLoading, setPaymentLoading] = useState(false);
  const [statusDialogUser, setStatusDialogUser] = useState<UserAdmin | null>(null);
  const [statusChoice, setStatusChoice] = useState<"active" | "suspended">("active");
  const [statusSaving, setStatusSaving] = useState(false);
  const [actionSelect, setActionSelect] = useState<Record<string, string>>({});
  const [currentPage, setCurrentPage] = useState(1);
  const router = useRouter();

  function load() {
    setLoading(true);
    setError("");
    const q = search.trim() ? `?q=${encodeURIComponent(search.trim())}` : "";
    api<UserAdmin[]>(`/api/users${q}`)
      .then(setUsers)
      .catch((err) => {
        setUsers([]);
        setError(err instanceof ApiError ? err.message : "Failed to load users");
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
  }, []);

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    setCurrentPage(1);
    load();
  }

  async function toggleSuspended(u: UserAdmin, suspended?: boolean) {
    const target = typeof suspended === "boolean" ? suspended : !u.suspended;
    setUpdatingId(u.id);
    setError("");
    try {
      await api(`/api/users/${u.id}`, {
        method: "PATCH",
        body: JSON.stringify({ suspended: target }),
      });
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update user");
    } finally {
      setUpdatingId(null);
    }
  }

  async function setRole(userId: string, roleCode: string) {
    if (!ROLES.includes(roleCode as any)) return;
    setUpdatingId(userId);
    setError("");
    try {
      await api(`/api/users/${userId}`, {
        method: "PATCH",
        body: JSON.stringify({ roleCode }),
      });
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update role");
    } finally {
      setUpdatingId(null);
    }
  }

  async function openHistory(u: UserAdmin) {
    setHistoryUser(u);
    setHistorySessions([]);
    setHistoryLoading(true);
    try {
      const list = await api<ParkingSession[]>(`/api/users/${u.id}/sessions`);
      setHistorySessions(list);
    } catch {
      setHistorySessions([]);
    } finally {
      setHistoryLoading(false);
    }
  }

  async function openPaymentHistory(u: UserAdmin) {
    setPaymentUser(u);
    setPaymentTransactions([]);
    setPaymentLoading(true);
    try {
      const list = await api<TransactionRecord[]>(`/api/users/${u.id}/transactions`);
      setPaymentTransactions(list);
    } catch {
      setPaymentTransactions([]);
    } finally {
      setPaymentLoading(false);
    }
  }

  async function resetPassword(u: UserAdmin) {
    setUpdatingId(u.id);
    setError("");
    setResetLink(null);
    try {
      const data = await api<{ ok: boolean; resetLink?: string }>(`/api/users/${u.id}/reset-password`, { method: "POST" });
      if (data.resetLink) setResetLink(data.resetLink);
      else setResetLink("(Check server config for reset link)");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to generate reset link");
    } finally {
      setUpdatingId(null);
    }
  }

  const filteredUsers = users.filter((u) => {
    if (roleFilter && u.role?.code !== roleFilter) return false;
    if (statusFilter === "active" && u.suspended) return false;
    if (statusFilter === "suspended" && !u.suspended) return false;
    return true;
  });

  const totalUsers = filteredUsers.length;
  const adminCount = filteredUsers.filter((u) => u.role?.code === "ADMIN").length;
  const motoristCount = filteredUsers.filter((u) => u.role?.code === "MOTORIST").length;
  const marshalCount = filteredUsers.filter((u) => u.role?.code === "MARSHAL").length;
  const suspendedCount = filteredUsers.filter((u) => u.suspended).length;
  const activeCount = totalUsers - suspendedCount;
  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedUsers = filteredUsers.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  useEffect(() => {
    setCurrentPage(1);
  }, [roleFilter, statusFilter]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  if (loading && users.length === 0) return <p style={{ color: "var(--text-muted)" }}>Loading users…</p>;

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "1rem", marginBottom: "1.5rem" }}>
        <h1 style={{ margin: 0, fontSize: "1.5rem", fontWeight: 700 }}>Users</h1>
        <Link
          href="/dashboard/users/new"
          style={{
            padding: "0.5rem 1rem",
            background: "var(--accent)",
            borderRadius: "8px",
            color: "white",
            fontWeight: 600,
            fontSize: "0.875rem",
            textDecoration: "none",
          }}
        >
          Create user
        </Link>
      </div>

      {/* Stat cards */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))",
          gap: "1rem",
          marginBottom: "1.5rem",
        }}
      >
        <StatCard title="Total users" value={totalUsers} />
        <StatCard title="Active" value={activeCount} />
        <StatCard title="Suspended" value={suspendedCount} />
        <StatCard title="Admins" value={adminCount} />
        <StatCard title="Motorists" value={motoristCount} />
        <StatCard title="Marshals" value={marshalCount} />
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "1rem", marginBottom: "1rem" }}>
        <form onSubmit={handleSearch} style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
          <input
            type="text"
            placeholder="Search by name, email, or plate number"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ ...inputStyle, maxWidth: "280px" }}
          />
          <button type="submit" style={{ padding: "0.5rem 1rem", background: "var(--bg-subtle)", border: "1px solid var(--border)", borderRadius: "8px", fontWeight: 500 }}>
            Search
          </button>
        </form>
        <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap" }}>
          <label style={{ fontSize: "0.875rem", color: "var(--text-muted)" }}>Role:</label>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as "" | "ADMIN" | "MOTORIST" | "MARSHAL")}
            style={{ ...inputStyle, width: "auto", minWidth: "100px" }}
          >
            <option value="">All</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
          <label style={{ fontSize: "0.875rem", color: "var(--text-muted)", marginLeft: "0.5rem" }}>Status:</label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as "" | "active" | "suspended")}
            style={{ ...inputStyle, width: "auto", minWidth: "100px" }}
          >
            <option value="">All</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </select>
        </div>
      </div>

      {resetLink && (
        <div style={{ marginBottom: "1rem", padding: "0.75rem", background: "var(--accent-soft)", borderRadius: "8px", fontSize: "0.875rem" }}>
          <strong>Reset link (share with user):</strong>
          <br />
          <a href={resetLink} target="_blank" rel="noreferrer" style={{ wordBreak: "break-all" }}>{resetLink}</a>
        </div>
      )}

      {error && <p style={{ color: "var(--danger)", marginBottom: "1rem" }}>{error}</p>}

      {statusDialogUser && (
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
          onClick={() => {
            if (!statusSaving) setStatusDialogUser(null);
          }}
        >
          <div
            style={{
              background: "var(--surface)",
              border: "1px solid var(--border)",
              borderRadius: "12px",
              maxWidth: "420px",
              width: "100%",
              padding: "1.5rem",
              boxShadow: "var(--shadow)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h2 style={{ margin: "0 0 0.75rem", fontSize: "1.1rem" }}>Change status</h2>
            <p style={{ margin: "0 0 1rem", fontSize: "0.9rem", color: "var(--text-muted)" }}>
              Choose the status for <strong>{statusDialogUser.email}</strong>.
            </p>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!statusDialogUser) return;
                const targetSuspended = statusChoice === "suspended";
                if (targetSuspended === statusDialogUser.suspended) {
                  setStatusDialogUser(null);
                  return;
                }
                setStatusSaving(true);
                await toggleSuspended(statusDialogUser, targetSuspended);
                setStatusSaving(false);
                setStatusDialogUser(null);
              }}
            >
              <div style={{ marginBottom: "1rem" }}>
                <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontSize: "0.9rem", marginBottom: "0.5rem", cursor: "pointer" }}>
                  <input
                    type="radio"
                    name="status"
                    value="active"
                    checked={statusChoice === "active"}
                    onChange={() => setStatusChoice("active")}
                  />
                  <span>Active</span>
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontSize: "0.9rem", cursor: "pointer" }}>
                  <input
                    type="radio"
                    name="status"
                    value="suspended"
                    checked={statusChoice === "suspended"}
                    onChange={() => setStatusChoice("suspended")}
                  />
                  <span>Suspended</span>
                </label>
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem", marginTop: "0.5rem" }}>
                <button
                  type="button"
                  onClick={() => !statusSaving && setStatusDialogUser(null)}
                  style={{
                    padding: "0.45rem 0.9rem",
                    background: "var(--bg-subtle)",
                    border: "1px solid var(--border)",
                    borderRadius: "8px",
                    fontSize: "0.875rem",
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={statusSaving}
                  style={{
                    padding: "0.45rem 0.9rem",
                    background: "var(--accent)",
                    border: "none",
                    borderRadius: "8px",
                    color: "white",
                    fontWeight: 600,
                    fontSize: "0.875rem",
                  }}
                >
                  {statusSaving ? "Updating…" : "Update status"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {historyUser && (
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
          onClick={() => setHistoryUser(null)}
        >
          <div
            style={{
              background: "var(--surface)",
              border: "1px solid var(--border)",
              borderRadius: "12px",
              maxWidth: "90vw",
              maxHeight: "85vh",
              overflow: "auto",
              padding: "1.5rem",
              boxShadow: "var(--shadow)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
              <h2 style={{ margin: 0, fontSize: "1.1rem" }}>Parking history — {historyUser.email}</h2>
              <button
                type="button"
                onClick={() => setHistoryUser(null)}
                style={{
                  padding: "0.35rem 0.65rem",
                  background: "var(--bg-subtle)",
                  border: "1px solid var(--border)",
                  borderRadius: "var(--radius)",
                  color: "var(--text)",
                  fontWeight: 500,
                }}
              >
                Close
              </button>
            </div>
            {historyLoading ? (
              <p style={{ color: "var(--text-muted)" }}>Loading…</p>
            ) : historySessions.length === 0 ? (
              <p style={{ color: "var(--text-muted)" }}>No parking sessions for this user.</p>
            ) : (
              <div style={{ overflow: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.875rem" }}>
                  <thead>
                    <tr style={{ borderBottom: "1px solid var(--border)", textAlign: "left" }}>
                      <th style={{ padding: "0.5rem 0.75rem", fontWeight: 600 }}>Zone</th>
                      <th style={{ padding: "0.5rem 0.75rem", fontWeight: 600 }}>Plate</th>
                      <th style={{ padding: "0.5rem 0.75rem", fontWeight: 600 }}>Started</th>
                      <th style={{ padding: "0.5rem 0.75rem", fontWeight: 600 }}>Ended</th>
                      <th style={{ padding: "0.5rem 0.75rem", fontWeight: 600 }}>Status</th>
                      <th style={{ padding: "0.5rem 0.75rem", fontWeight: 600 }}>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {historySessions.map((s) => (
                      <tr key={s.id} style={{ borderBottom: "1px solid var(--border)" }}>
                        <td style={{ padding: "0.5rem 0.75rem" }}>{s.zone?.code ?? "—"}</td>
                        <td style={{ padding: "0.5rem 0.75rem" }}>{s.plateNumber ?? "—"}</td>
                        <td style={{ padding: "0.5rem 0.75rem", color: "var(--text-muted)" }}>{new Date(s.startedAt).toLocaleString()}</td>
                        <td style={{ padding: "0.5rem 0.75rem", color: "var(--text-muted)" }}>{s.endedAt ? new Date(s.endedAt).toLocaleString() : "—"}</td>
                        <td style={{ padding: "0.5rem 0.75rem" }}>{s.status}</td>
                        <td style={{ padding: "0.5rem 0.75rem" }}>{s.amountPaidCents != null ? `$${(s.amountPaidCents / 100).toFixed(2)}` : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {paymentUser && (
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
          onClick={() => setPaymentUser(null)}
        >
          <div
            style={{
              background: "var(--surface)",
              border: "1px solid var(--border)",
              borderRadius: "12px",
              maxWidth: "90vw",
              maxHeight: "85vh",
              overflow: "auto",
              padding: "1.5rem",
              boxShadow: "var(--shadow)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
              <h2 style={{ margin: 0, fontSize: "1.1rem" }}>Payment history — {paymentUser.email}</h2>
              <button
                type="button"
                onClick={() => setPaymentUser(null)}
                style={{
                  padding: "0.35rem 0.65rem",
                  background: "var(--bg-subtle)",
                  border: "1px solid var(--border)",
                  borderRadius: "var(--radius)",
                  color: "var(--text)",
                  fontWeight: 500,
                }}
              >
                Close
              </button>
            </div>
            {paymentLoading ? (
              <p style={{ color: "var(--text-muted)" }}>Loading…</p>
            ) : paymentTransactions.length === 0 ? (
              <p style={{ color: "var(--text-muted)" }}>No payment transactions for this user.</p>
            ) : (
              <div style={{ overflow: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.875rem" }}>
                  <thead>
                    <tr style={{ borderBottom: "1px solid var(--border)", textAlign: "left" }}>
                      <th style={{ padding: "0.5rem 0.75rem", fontWeight: 600 }}>Date</th>
                      <th style={{ padding: "0.5rem 0.75rem", fontWeight: 600 }}>Zone</th>
                      <th style={{ padding: "0.5rem 0.75rem", fontWeight: 600 }}>Amount</th>
                      <th style={{ padding: "0.5rem 0.75rem", fontWeight: 600 }}>Status</th>
                      <th style={{ padding: "0.5rem 0.75rem", fontWeight: 600 }}>Ref</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paymentTransactions.map((t) => (
                      <tr key={t.id} style={{ borderBottom: "1px solid var(--border)" }}>
                        <td style={{ padding: "0.5rem 0.75rem", color: "var(--text-muted)" }}>{new Date(t.createdAt).toLocaleString()}</td>
                        <td style={{ padding: "0.5rem 0.75rem" }}>{t.session?.zone?.code ?? "—"}</td>
                        <td style={{ padding: "0.5rem 0.75rem" }}>${(t.amountCents / 100).toFixed(2)}</td>
                        <td style={{ padding: "0.5rem 0.75rem" }}>{t.status}</td>
                        <td style={{ padding: "0.5rem 0.75rem", fontSize: "0.8rem" }}>{t.gatewayRef ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {filteredUsers.length === 0 ? (
        <p style={{ color: "var(--text-muted)" }}>No users found.</p>
      ) : (
        <>
          <div style={{ border: "1px solid var(--border)", borderRadius: "10px", overflow: "hidden" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ background: "var(--surface)" }}>
                  <th style={thStyle}>Email</th>
                  <th style={thStyle}>Name</th>
                  <th style={thStyle}>Role</th>
                  <th style={thStyle}>Status</th>
                  <th style={thStyle}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {paginatedUsers.map((u) => (
                  <tr key={u.id} style={{ borderTop: "1px solid var(--border)" }}>
                    <td style={tdStyle}>{u.email}</td>
                    <td style={tdStyle}>{u.name ?? "—"}</td>
                    <td style={tdStyle}>
                      <select
                        value={u.role.code}
                        disabled={updatingId === u.id}
                        onChange={(e) => setRole(u.id, e.target.value)}
                        style={{
                          padding: "0.35rem 0.5rem",
                          border: "1px solid var(--border)",
                          borderRadius: "var(--radius)",
                          background: "var(--surface)",
                          color: "var(--text)",
                          fontSize: "0.875rem",
                        }}
                      >
                        {ROLES.map((r) => (
                          <option key={r} value={r}>{r}</option>
                        ))}
                      </select>
                    </td>
                    <td style={tdStyle}>
                      <span style={{ color: u.suspended ? "var(--danger)" : "var(--success)", fontWeight: 500, fontSize: "0.875rem" }}>
                        {u.suspended ? "Suspended" : "Active"}
                      </span>
                    </td>
                    <td style={tdStyle}>
                      <select
                        value={actionSelect[u.id] ?? ""}
                        disabled={updatingId === u.id}
                        onChange={(e) => {
                          const v = e.target.value;
                          setActionSelect((prev) => ({ ...prev, [u.id]: v }));
                          if (v === "view") router.push(`/dashboard/users/${u.id}`);
                          else if (v === "status") {
                            setStatusDialogUser(u);
                            setStatusChoice(u.suspended ? "active" : "suspended");
                          }
                          setTimeout(() => setActionSelect((prev) => ({ ...prev, [u.id]: "" })), 0);
                        }}
                        style={{
                          padding: "0.4rem 0.75rem",
                          border: "1px solid var(--border)",
                          borderRadius: "var(--radius)",
                          background: "var(--surface)",
                          color: "var(--text)",
                          fontSize: "0.875rem",
                          minWidth: "140px",
                        }}
                      >
                        <option value="">Actions</option>
                        <option value="view">View</option>
                        <option value="status">Change status</option>
                      </select>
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
              {filteredUsers.length === 0
                ? "0"
                : `${(safePage - 1) * PAGE_SIZE + 1}-${Math.min(safePage * PAGE_SIZE, filteredUsers.length)}`}{" "}
              of {filteredUsers.length} users
            </span>
            <div style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={safePage <= 1}
                style={{
                  padding: "0.35rem 0.65rem",
                  fontSize: "0.8125rem",
                  background: "var(--bg)",
                  border: "1px solid var(--border)",
                  borderRadius: "var(--radius)",
                  color: "var(--text)",
                  fontWeight: 500,
                }}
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
                          padding: "0.35rem 0.5rem",
                          minWidth: 34,
                          fontSize: "0.8125rem",
                          background: p === safePage ? "var(--accent-soft)" : "var(--bg)",
                          border: `1px solid ${p === safePage ? "var(--accent)" : "var(--border)"}`,
                          borderRadius: "var(--radius)",
                          color: p === safePage ? "var(--accent)" : "var(--text)",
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
                style={{
                  padding: "0.35rem 0.65rem",
                  fontSize: "0.8125rem",
                  background: "var(--bg)",
                  border: "1px solid var(--border)",
                  borderRadius: "var(--radius)",
                  color: "var(--text)",
                  fontWeight: 500,
                }}
              >
                Next
              </button>
            </div>
          </div>
        </>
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
