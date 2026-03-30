"use client";

import { useAuth } from "@/lib/auth-context";
import { api, ApiError } from "@/lib/api";
import { useEffect, useState } from "react";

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
  const [city, setCity] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [savedMsg, setSavedMsg] = useState("");
  if (!user) return null;

  useEffect(() => {
    setCity((user.city ?? "") as string);
  }, [user.city]);

  async function saveCity() {
    setSaving(true);
    setError("");
    setSavedMsg("");
    try {
      await api("/api/auth/me", {
        method: "PATCH",
        body: JSON.stringify({ city: city.trim() ? city.trim() : null }),
      });
      setSavedMsg("Saved.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save");
    } finally {
      setSaving(false);
      window.setTimeout(() => setSavedMsg(""), 2500);
    }
  }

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
              City
            </dt>
            <dd style={{ margin: 0 }}>
              <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
                <input
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="e.g. Gweru"
                  style={{
                    flex: "1 1 auto",
                    padding: "0.55rem 0.7rem",
                    border: "1px solid var(--border)",
                    borderRadius: "8px",
                    background: "var(--bg)",
                    color: "var(--text)",
                  }}
                />
                <button
                  type="button"
                  onClick={saveCity}
                  disabled={saving}
                  style={{
                    padding: "0.55rem 0.85rem",
                    borderRadius: "8px",
                    border: "1px solid var(--border)",
                    background: "var(--bg-subtle)",
                    color: "var(--text)",
                    fontWeight: 600,
                  }}
                >
                  {saving ? "Saving…" : "Save"}
                </button>
              </div>
              {error && <div style={{ marginTop: "0.4rem", color: "var(--danger)", fontSize: "0.85rem", fontWeight: 600 }}>{error}</div>}
              {savedMsg && <div style={{ marginTop: "0.4rem", color: "var(--success)", fontSize: "0.85rem", fontWeight: 700 }}>{savedMsg}</div>}
            </dd>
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
