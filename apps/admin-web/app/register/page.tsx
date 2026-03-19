"use client";

import Link from "next/link";

export default function RegisterPage() {
  return (
    <div className="auth-page auth-page-animate">
      <div className="auth-card auth-enter auth-enter-delay-1">
        <div className="auth-brand">
          <div className="logo">RL <span>Parking</span></div>
        </div>
        <h1>Account creation disabled</h1>
        <p className="subtitle">
          Self-registration has been turned off. Please contact your administrator to create an account.
        </p>
        <p className="auth-links">
          <Link href="/login">Back to sign in</Link>
        </p>
      </div>
    </div>
  );
}
