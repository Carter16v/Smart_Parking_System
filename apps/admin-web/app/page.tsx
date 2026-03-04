"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";

export default function Home() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    if (user) router.replace("/dashboard");
    else router.replace("/login");
  }, [user, loading, router]);

  return (
    <div className="auth-page" style={{ background: "var(--bg)" }}>
      <p style={{ color: "var(--text-muted)", fontSize: "0.9375rem" }}>Loading…</p>
    </div>
  );
}
