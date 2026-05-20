"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { ApiError } from "@/lib/api";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const { login, user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && user) {
      router.replace("/dashboard");
    }
  }, [loading, user, router]);

  if (loading || user) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await login(email, password);
      router.replace("/dashboard");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Login failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-page auth-page-animate">
      <div className="auth-shell login-shell">
        <section className="welcome-panel auth-enter auth-enter-delay-1">
          <div className="welcome-pill">Smart Parking Operations</div>
          <h1>Welcome to RL Parking Control</h1>
          <p className="welcome-subtitle">
            Monitor zones, oversee live sessions, and manage enforcement from one modern dashboard.
          </p>
          <div className="welcome-grid">
            <article className="welcome-card">
              <h3>Real-time Visibility</h3>
              <p>Track occupancy, active sessions, and violations as they happen.</p>
            </article>
            <article className="welcome-card">
              <h3>Faster Decisions</h3>
              <p>Use analytics and traffic signals to optimize parking operations.</p>
            </article>
            <article className="welcome-card">
              <h3>Secure Access</h3>
              <p>Role-based control for admins, marshals, and authorized staff.</p>
            </article>
          </div>
        </section>

        <div className="auth-card login-card auth-enter auth-enter-delay-2">
          <div className="auth-brand">
            <div className="logo">RL <span>Parking</span></div>
          </div>
          <h2>Sign in</h2>
          <p className="subtitle">Continue to the admin dashboard.</p>
          <form onSubmit={handleSubmit}>
            {error && <div className="alert-error">{error}</div>}
            <div className="form-group">
              <label htmlFor="login-email">Email</label>
              <input
                id="login-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
                placeholder="you@example.com"
              />
            </div>
            <div className="form-group">
              <label htmlFor="login-password">Password</label>
              <div className="password-field">
                <input
                  id="login-password"
                  className="password-input"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                  placeholder="••••••••"
                />
                <button
                  type="button"
                  className="password-toggle-btn"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <Link href="/forgot-password" style={{ fontSize: "0.875rem" }}>
                Forgot password?
              </Link>
            </div>
            <button type="submit" className="btn-primary" disabled={submitting}>
              {submitting ? "Signing in…" : "Sign in"}
            </button>
          </form>
          <p className="auth-links">
            Need an account? Contact your system administrator.
          </p>
        </div>
      </div>
    </div>
  );
}
