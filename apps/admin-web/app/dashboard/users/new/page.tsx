"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api, ApiError } from "@/lib/api";

const ROLES = ["ADMIN", "MOTORIST", "MARSHAL"] as const;

const inputStyle: React.CSSProperties = {
  width: "100%",
  padding: "0.6rem 0.75rem",
  background: "var(--bg)",
  border: "1px solid var(--border)",
  borderRadius: "8px",
  color: "var(--text)",
};

export default function NewUserPage() {
  const router = useRouter();
  const [form, setForm] = useState({ email: "", name: "", city: "", roleCode: "MOTORIST" as (typeof ROLES)[number] });
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [emailTouched, setEmailTouched] = useState(false);

  const emailValue = form.email.trim();
  const emailValid =
    emailValue.length > 0 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailValue) &&
    emailValue.length <= 254;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setEmailTouched(true);
    if (!emailValid) {
      setError("Please enter a valid email address.");
      return;
    }
    setSubmitting(true);
    try {
      await api("/api/users", {
        method: "POST",
        body: JSON.stringify({
          email: emailValue,
          // Default temporary password; user changes it on first login.
          password: "Password#1",
          name: form.name || undefined,
          city: form.city?.trim() ? form.city.trim() : null,
          roleCode: form.roleCode,
        }),
      });
      router.push("/dashboard/users");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create user");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div style={{ width: "100%", maxWidth: "100%", boxSizing: "border-box" }}>
      <div style={{ marginBottom: "1.5rem", display: "flex", alignItems: "center", gap: "0.75rem" }}>
        <Link
          href="/dashboard/users"
          style={{
            padding: "0.4rem 0.75rem",
            background: "var(--bg-subtle)",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            color: "var(--text)",
            textDecoration: "none",
            fontSize: "0.875rem",
            fontWeight: 500,
          }}
        >
          ← Back to users
        </Link>
      </div>
      <h1 style={{ margin: "0 0 1.5rem", fontSize: "1.5rem", fontWeight: 700 }}>Create user</h1>

      <form
        onSubmit={handleSubmit}
        style={{
          background: "var(--surface)",
          border: "1px solid var(--border)",
          borderRadius: "12px",
          padding: "1.5rem",
          width: "100%",
          maxWidth: "100%",
          boxSizing: "border-box",
          boxShadow: "var(--shadow)",
        }}
      >
        {error && <p style={{ color: "var(--danger)", marginBottom: "1rem" }}>{error}</p>}

        <label style={{ display: "block", marginBottom: "0.5rem", fontSize: "0.9rem", fontWeight: 500 }}>Email</label>
        <input
          type="email"
          value={form.email}
          onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
          onBlur={() => setEmailTouched(true)}
          required
          style={{
            ...inputStyle,
            borderColor: emailTouched && !emailValid ? "var(--danger)" : inputStyle.border as any,
          }}
        />
        {emailTouched && !emailValid && (
          <div style={{ marginTop: "0.4rem", color: "var(--danger)", fontSize: "0.85rem", fontWeight: 600 }}>
            Enter a valid email like <code>name@example.com</code>.
          </div>
        )}

        <label style={{ display: "block", marginBottom: "0.5rem", marginTop: "0.75rem", fontSize: "0.9rem", fontWeight: 500 }}>Name (optional)</label>
        <input
          type="text"
          value={form.name}
          onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          style={inputStyle}
        />

        <label style={{ display: "block", marginBottom: "0.5rem", marginTop: "0.75rem", fontSize: "0.9rem", fontWeight: 500 }}>City (optional)</label>
        <input
          type="text"
          value={form.city}
          onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
          placeholder="e.g. Gweru"
          style={inputStyle}
        />

        <label style={{ display: "block", marginBottom: "0.5rem", marginTop: "0.75rem", fontSize: "0.9rem", fontWeight: 500 }}>Role</label>
        <select
          value={form.roleCode}
          onChange={(e) => setForm((f) => ({ ...f, roleCode: e.target.value as (typeof ROLES)[number] }))}
          style={inputStyle}
        >
          {ROLES.map((r) => (
            <option key={r} value={r}>{r}</option>
          ))}
        </select>

        <div style={{ marginTop: "1rem", marginBottom: "0.75rem", fontSize: "0.8rem", color: "var(--text-muted)" }}>
          Initial password will be <code>Password#1</code>. The user will be prompted to change it on first login.
        </div>

        <button
          type="submit"
          disabled={submitting}
          style={{
            marginTop: "0.25rem",
            padding: "0.6rem 1rem",
            background: "var(--accent)",
            border: "none",
            borderRadius: "8px",
            color: "white",
            fontWeight: 600,
          }}
        >
          {submitting ? "Creating…" : "Create user"}
        </button>
      </form>
    </div>
  );
}

