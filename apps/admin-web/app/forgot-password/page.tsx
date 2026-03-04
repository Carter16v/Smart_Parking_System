"use client";

import { useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [devResetLink, setDevResetLink] = useState<string | null>(null);
  const { user } = useAuth();
  const router = useRouter();

  if (user) {
    router.replace("/dashboard");
    return null;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    setDevResetLink(null);
    try {
      const data = await api<{ ok: boolean; resetLink?: string }>("/api/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email }),
      });
      setSent(true);
      if (data.resetLink) setDevResetLink(data.resetLink);
    } catch (err: unknown) {
      const msg = err && typeof err === "object" && "message" in err ? String((err as Error).message) : "Something went wrong. Please try again.";
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  }

  if (sent) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <div className="auth-brand">
            <div className="logo">RL <span>Parking</span></div>
          </div>
          <h1>Check your email</h1>
          <p className="subtitle">
            If an account exists for <strong>{email}</strong>, we&apos;ve sent a link to reset your password.
          </p>
          <div className="alert-success">
            Check your inbox and spam folder. The link will expire in 1 hour.
          </div>
          {devResetLink && (
            <div style={{ marginTop: "1rem", padding: "0.75rem", background: "var(--bg-subtle)", borderRadius: "var(--radius)", fontSize: "0.8125rem" }}>
              <strong>Development:</strong> Use this link to reset your password:
              <br />
              <a href={devResetLink} style={{ wordBreak: "break-all" }}>{devResetLink}</a>
            </div>
          )}
          <p className="auth-links">
            <Link href="/login">Back to sign in</Link>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-brand">
          <div className="logo">RL <span>Parking</span></div>
        </div>
        <h1>Forgot password?</h1>
        <p className="subtitle">
          Enter your email and we&apos;ll send you a link to reset your password.
        </p>
        <form onSubmit={handleSubmit}>
          {error && <div className="alert-error">{error}</div>}
          <div className="form-group">
            <label htmlFor="forgot-email">Email</label>
            <input
              id="forgot-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
              placeholder="you@example.com"
            />
          </div>
          <button type="submit" className="btn-primary" disabled={submitting}>
            {submitting ? "Sending…" : "Send reset link"}
          </button>
        </form>
        <p className="auth-links">
          <Link href="/login">Back to sign in</Link>
        </p>
      </div>
    </div>
  );
}
