"use client";

import { useAuth } from "@/lib/auth-context";

function getInitials(email: string, name: string | null): string {
  if (name?.trim()) {
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    return name.slice(0, 2).toUpperCase();
  }
  if (email) return email.slice(0, 2).toUpperCase();
  return "?";
}

export default function ProfilePage() {
  const { user } = useAuth();
  if (!user) return null;

  return (
    <div>
      <h1 style={{ margin: "0 0 1.5rem", fontSize: "1.5rem", fontWeight: 700 }}>Profile</h1>
      <div
        style={{
          maxWidth: "420px",
          background: "var(--surface)",
          border: "1px solid var(--border)",
          borderRadius: "var(--radius-lg)",
          padding: "1.75rem",
          boxShadow: "var(--shadow-md)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "1.25rem", marginBottom: "1.5rem" }}>
          <div
            style={{
              width: 72,
              height: 72,
              borderRadius: "50%",
              background: "var(--accent)",
              color: "white",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontWeight: 700,
              fontSize: "1.5rem",
            }}
          >
            {getInitials(user.email, user.name)}
          </div>
          <div>
            <div style={{ fontSize: "1.125rem", fontWeight: 600, color: "var(--text)" }}>
              {user.name || "No name set"}
            </div>
            <div style={{ fontSize: "0.875rem", color: "var(--text-muted)", marginTop: "0.25rem" }}>
              {user.email}
            </div>
          </div>
        </div>
        <dl style={{ margin: 0, display: "grid", gap: "1rem" }}>
          <div>
            <dt style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "0.25rem" }}>
              Email
            </dt>
            <dd style={{ margin: 0, fontSize: "0.9375rem", color: "var(--text)" }}>{user.email}</dd>
          </div>
          <div>
            <dt style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "0.25rem" }}>
              Name
            </dt>
            <dd style={{ margin: 0, fontSize: "0.9375rem", color: "var(--text)" }}>{user.name || "—"}</dd>
          </div>
          <div>
            <dt style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "0.25rem" }}>
              Role
            </dt>
            <dd style={{ margin: 0 }}>
              <span
                style={{
                  display: "inline-block",
                  padding: "0.25rem 0.5rem",
                  fontSize: "0.8125rem",
                  fontWeight: 600,
                  background: "var(--accent-soft)",
                  color: "var(--accent)",
                  borderRadius: "var(--radius)",
                }}
              >
                {user.role}
              </span>
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
