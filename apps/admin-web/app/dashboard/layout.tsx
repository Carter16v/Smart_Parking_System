"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { useEffect } from "react";

type Role = "ADMIN" | "MARSHAL" | "MOTORIST";

const nav: { href: string; label: string; roles: Role[] }[] = [
  { href: "/dashboard", label: "Dashboard", roles: ["ADMIN"] },
  { href: "/dashboard/zones", label: "Zones", roles: ["ADMIN"] },
  { href: "/dashboard/sessions", label: "Sessions", roles: ["ADMIN"] },
  { href: "/dashboard/plates", label: "Plates", roles: ["ADMIN"] },
  { href: "/dashboard/violations", label: "Violations", roles: ["ADMIN"] },
  { href: "/dashboard/users", label: "Users", roles: ["ADMIN"] },
  { href: "/dashboard/transactions", label: "Transactions", roles: ["ADMIN"] },
  { href: "/dashboard/wallet-topups", label: "Wallet Topups", roles: ["ADMIN"] },
  { href: "/dashboard/banners", label: "Banners", roles: ["ADMIN"] },
  { href: "/dashboard/audit", label: "Audit log", roles: ["ADMIN"] },
  { href: "/dashboard/webhook-logs", label: "Webhook logs", roles: ["ADMIN"] },
  { href: "/dashboard/occupancy-snapshots", label: "Occupancy snapshots", roles: ["ADMIN"] },
  //{ href: "/dashboard/api-keys", label: "API keys", roles: ["ADMIN"] },
  //{ href: "/dashboard/settings", label: "Settings", roles: ["ADMIN"] },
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

export default function DashboardLayout({
  children,
}: { children: React.ReactNode }) {
  const { user, loading, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [user, loading, router]);

  useEffect(() => {
    if (loading || !user) return;
    if (user.role !== "ADMIN") {
      logout();
      router.replace("/login");
    }
  }, [loading, user, router, logout]);

  const isActive = (href: string) => pathname === href || (href !== "/dashboard" && pathname.startsWith(href));
  const visibleNav = user ? nav.filter((item) => item.roles.includes(user.role)) : [];
  const canAccessPath =
    pathname === "/dashboard" ||
    pathname === "/dashboard/profile" ||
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
          <Link href="/dashboard">
            RL <span className="accent">Parking</span>
          </Link>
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
            <div className="dashboard-sidebar-user-info">
              <div className="dashboard-sidebar-user-email">{user.email}</div>
              <div className="dashboard-sidebar-user-role">{user.role}</div>
            </div>
          </div>
          <Link
            href="/dashboard/profile"
            className={`dashboard-sidebar-footer-link ${pathname === "/dashboard/profile" ? "active" : ""}`}
          >
            Profile
          </Link>
          <button type="button" className="dashboard-sidebar-signout" onClick={() => logout()}>
            Sign out
          </button>
        </div>
      </aside>
      <main style={{ flex: 1, padding: "1.5rem 2rem", overflow: "auto", background: "var(--bg)" }}>
        {children}
      </main>
    </div>
  );
}
