"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { useEffect, useState } from "react";
import { api, type MarshalAlert } from "@/lib/api";
import { flushOfflineQueue, getOfflineQueueCount, onOfflineQueueChange } from "@/lib/offline-queue";

type Role = "ADMIN" | "MARSHAL";

const nav: { href: string; label: string; roles: Role[] }[] = [
  { href: "/dashboard", label: "Verify vehicle", roles: ["ADMIN", "MARSHAL"] },
  { href: "/dashboard/sessions/new", label: "New session", roles: ["ADMIN", "MARSHAL"] },
  { href: "/dashboard/violations", label: "Violations", roles: ["ADMIN", "MARSHAL"] },
  { href: "/dashboard/zones", label: "Zones", roles: ["ADMIN", "MARSHAL"] },
  { href: "/dashboard/analytics", label: "Analytics", roles: ["ADMIN", "MARSHAL"] },
];

function getInitials(email: string, name: string | null): string {
  if (name?.trim()) {
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    return name.slice(0, 2).toUpperCase();
  }
  if (email) return email.slice(0, 2).toUpperCase();
  return "?";
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [alerts, setAlerts] = useState<MarshalAlert[]>([]);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const unreadCount = alerts.filter((a) => !a.readAt).length;
  const [offlineQueueCount, setOfflineQueueCount] = useState(0);

  const [online, setOnline] = useState(typeof navigator !== "undefined" ? navigator.onLine : true);
  useEffect(() => {
    const onOnline = () => {
      setOnline(true);
      flushOfflineQueue().finally(() => setOfflineQueueCount(getOfflineQueueCount()));
    };
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => { window.removeEventListener("online", onOnline); window.removeEventListener("offline", onOffline); };
  }, []);
  useEffect(() => {
    setOfflineQueueCount(getOfflineQueueCount());
    const unsub = onOfflineQueueChange(() => setOfflineQueueCount(getOfflineQueueCount()));
    return unsub;
  }, []);

  const loadAlerts = () => {
    api<MarshalAlert[]>("/api/marshal/alerts").then(setAlerts).catch(() => setAlerts([]));
  };
  useEffect(() => { if (user) loadAlerts(); }, [user]);
  useEffect(() => {
    if (!user) return;
    const t = setInterval(loadAlerts, 30 * 1000);
    return () => clearInterval(t);
  }, [user]);
  useEffect(() => {
    if (!user || !online) return;
    const t = setInterval(() => {
      flushOfflineQueue().finally(() => setOfflineQueueCount(getOfflineQueueCount()));
    }, 60 * 1000);
    return () => clearInterval(t);
  }, [user, online]);

  async function markAlertRead(id: string) {
    try {
      await api(`/api/marshal/alerts/${id}/read`, { method: "PATCH" });
      setAlerts((prev) => prev.map((a) => (a.id === id ? { ...a, readAt: new Date().toISOString() } : a)));
    } catch {}
  }

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [user, loading, router]);

  const isActive = (href: string) =>
    pathname === href || (href !== "/dashboard" && pathname.startsWith(href));
  const visibleNav = user ? nav.filter((item) => item.roles.includes(user.role as Role)) : [];
  const canAccessPath =
    pathname === "/dashboard" ||
    visibleNav.some(
      (item) => pathname === item.href || (item.href !== "/dashboard" && pathname.startsWith(item.href + "/"))
    );

  useEffect(() => {
    if (!loading && user && !canAccessPath) router.replace("/dashboard");
  }, [loading, user, canAccessPath, pathname, router]);

  if (loading || !user) {
    return (
      <div style={{ padding: "2rem", textAlign: "center", color: "var(--text-secondary)" }}>
        Loading…
      </div>
    );
  }

  if (!loading && user && !canAccessPath) {
    return (
      <div style={{ padding: "2rem", textAlign: "center", color: "var(--text-secondary)" }}>
        Redirecting…
      </div>
    );
  }

  return (
    <div style={{ display: "flex", minHeight: "100vh" }}>
      <aside className="dashboard-sidebar">
        <div className="dashboard-sidebar-brand">
          <Link href="/dashboard">RL <span className="accent">Parking</span> Marshal</Link>
        </div>
        <nav className="dashboard-sidebar-nav">
          <div className="dashboard-sidebar-nav-label">Menu</div>
          {visibleNav.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              className={`dashboard-sidebar-nav-link ${isActive(href) ? "active" : ""}`}
            >
              {label}
            </Link>
          ))}
        </nav>
        <div className="dashboard-sidebar-footer">
          <div className="dashboard-sidebar-user">
            <div className="dashboard-sidebar-avatar" title={user.email}>
              {getInitials(user.email, user.name)}
            </div>
            <div>
              <div className="dashboard-sidebar-user-email">{user.email}</div>
              <div className="dashboard-sidebar-user-role">{user.role}</div>
            </div>
          </div>
          <button type="button" className="dashboard-sidebar-signout" onClick={() => logout()}>
            Sign out
          </button>
        </div>
      </aside>
      <main style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden", background: "var(--bg)" }}>
        <header style={{ flex: "0 0 auto", display: "flex", justifyContent: "flex-end", alignItems: "center", padding: "0.75rem 2rem", borderBottom: "1px solid var(--border)", background: "var(--surface)" }}>
          <div style={{ position: "relative" }}>
            <button
              type="button"
              onClick={() => setAlertsOpen(!alertsOpen)}
              style={{ padding: "0.5rem", border: "none", background: "none", cursor: "pointer", fontSize: "1.25rem" }}
              title="Alerts"
            >
              🔔
              {unreadCount > 0 && (
                <span style={{ position: "absolute", top: 2, right: 2, background: "var(--danger)", color: "white", borderRadius: "50%", width: 18, height: 18, fontSize: "0.7rem", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              )}
            </button>
            {alertsOpen && (
              <div style={{ position: "absolute", right: 0, top: "100%", marginTop: "0.25rem", width: 320, maxHeight: 400, overflow: "auto", background: "var(--surface)", border: "1px solid var(--border)", borderRadius: "var(--radius)", boxShadow: "var(--shadow-md)", zIndex: 50 }}>
                <div style={{ padding: "0.5rem 0.75rem", fontWeight: 600, borderBottom: "1px solid var(--border)" }}>Alerts</div>
                {alerts.length === 0 ? (
                  <div style={{ padding: "1rem", color: "var(--text-muted)", fontSize: "0.875rem" }}>No alerts</div>
                ) : (
                  alerts.slice(0, 20).map((a) => (
                    <div
                      key={a.id}
                      style={{ padding: "0.75rem", borderBottom: "1px solid var(--border)", background: a.readAt ? undefined : "var(--accent-soft)" }}
                      onClick={() => { markAlertRead(a.id); setAlertsOpen(false); }}
                    >
                      <div style={{ fontWeight: 500, fontSize: "0.875rem" }}>{a.title}</div>
                      {a.details && <div style={{ fontSize: "0.8125rem", color: "var(--text-secondary)", marginTop: "0.25rem" }}>{a.details}</div>}
                      <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: "0.25rem" }}>{new Date(a.createdAt).toLocaleString()}</div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </header>
        {!online && (
          <div style={{ background: "var(--warning)", color: "var(--text)", padding: "0.5rem 2rem", fontSize: "0.875rem", textAlign: "center" }}>
            You are offline. {offlineQueueCount > 0 ? `${offlineQueueCount} pending action(s) will sync when connection is restored.` : "Data will sync when connection is restored."}
          </div>
        )}
        {online && offlineQueueCount > 0 && (
          <div style={{ background: "var(--accent-soft)", color: "var(--text)", padding: "0.5rem 2rem", fontSize: "0.875rem", textAlign: "center" }}>
            {offlineQueueCount} pending action(s) waiting to sync.
          </div>
        )}
        <div style={{ flex: 1, padding: "1.5rem 2rem", overflow: "auto" }}>
          {children}
        </div>
      </main>
    </div>
  );
}
