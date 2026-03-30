"use client";

import { Suspense, useState, useEffect } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/lib/auth-context";

const getBase = () => process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

function ResetPasswordPageContent() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [touched, setTouched] = useState(false);
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const { user } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (user) router.replace("/dashboard");
  }, [user, router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setTouched(true);
    if (password !== confirm) {
      setError("Passwords do not match");
      return;
    }
    const hasUpper = /[A-Z]/.test(password);
    const hasNumber = /\d/.test(password);
    const hasSpecial = /[^A-Za-z0-9]/.test(password);
    if (password.length < 8 || !hasUpper || !hasNumber || !hasSpecial) {
      setError("Password must be at least 8 characters and include an uppercase letter, a number, and a special character.");
      return;
    }
    if (!token) {
      setError("Missing reset link");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`${getBase()}/api/auth/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, newPassword: password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error ?? "Failed to reset password");
        return;
      }
      setDone(true);
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (user) return null;

  if (done) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <div className="auth-brand">
            <div className="logo">RL <span>Parking</span></div>
          </div>
          <h1>Password reset</h1>
          <p className="subtitle">Your password has been updated.</p>
          <div className="alert-success">You can now sign in with your new password.</div>
          <p className="auth-links">
            <Link href="/login">Sign in</Link>
          </p>
        </div>
      </div>
    );
  }

  if (!token) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <div className="auth-brand">
            <div className="logo">RL <span>Parking</span></div>
          </div>
          <h1>Invalid link</h1>
          <p className="subtitle">This reset link is missing or invalid. Request a new one from the forgot password page.</p>
          <p className="auth-links">
            <Link href="/forgot-password">Forgot password</Link>
            <Link href="/login">Sign in</Link>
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
        <h1>Set new password</h1>
        <p className="subtitle">Enter your new password below.</p>
        <form onSubmit={handleSubmit}>
          {error && <div className="alert-error">{error}</div>}
          <div className="form-group">
            <label htmlFor="reset-password">New password</label>
            <input
              id="reset-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onBlur={() => setTouched(true)}
              required
              minLength={8}
              autoComplete="new-password"
              placeholder="Min 8 chars • Uppercase • Number • Special"
            />
          </div>
          <div className="form-group">
            <label htmlFor="reset-confirm">Confirm password</label>
            <input
              id="reset-confirm"
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              onBlur={() => setTouched(true)}
              required
              minLength={8}
              autoComplete="new-password"
              placeholder="Repeat password"
            />
          </div>
          {touched && !error && (
            <div style={{ fontSize: "0.8125rem", color: "var(--text-muted)", marginBottom: "0.75rem" }}>
              Use at least 8 characters, with 1 uppercase letter, 1 number, and 1 special character.
            </div>
          )}
          <button type="submit" className="btn-primary" disabled={submitting}>
            {submitting ? "Updating…" : "Update password"}
          </button>
        </form>
        <p className="auth-links">
          <Link href="/login">Back to sign in</Link>
        </p>
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="auth-page"><div className="auth-card"><p className="subtitle">Loading…</p></div></div>}>
      <ResetPasswordPageContent />
    </Suspense>
  );
}
