"use client";

import { useState, useEffect } from "react";
import { api, type MarshalAnalytics } from "@/lib/api";

export default function AnalyticsPage() {
  const [data, setData] = useState<MarshalAnalytics | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api<MarshalAnalytics>("/api/marshal/analytics")
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div><h1>Analytics</h1><p>Loading…</p></div>;

  return (
    <div>
      <h1 style={{ margin: "0 0 1rem", fontSize: "1.5rem", fontWeight: 700 }}>Analytics</h1>
      <p style={{ color: "var(--text-secondary)", marginBottom: "1.5rem" }}>
        Your enforcement statistics and compliance overview.
      </p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: "1rem" }}>
        <div className="card">
          <div style={{ fontSize: "0.875rem", color: "var(--text-muted)" }}>Violations issued today</div>
          <div style={{ fontSize: "1.75rem", fontWeight: 700 }}>{data?.violationsIssuedToday ?? 0}</div>
        </div>
        <div className="card">
          <div style={{ fontSize: "0.875rem", color: "var(--text-muted)" }}>Total violations issued</div>
          <div style={{ fontSize: "1.75rem", fontWeight: 700 }}>{data?.totalViolationsIssued ?? 0}</div>
        </div>
        <div className="card">
          <div style={{ fontSize: "0.875rem", color: "var(--text-muted)" }}>Total fines issued</div>
          <div style={{ fontSize: "1.75rem", fontWeight: 700 }}>
            ${((data?.totalFinesCents ?? 0) / 100).toFixed(2)}
          </div>
        </div>
        <div className="card">
          <div style={{ fontSize: "0.875rem", color: "var(--text-muted)" }}>Fines today</div>
          <div style={{ fontSize: "1.75rem", fontWeight: 700 }}>
            ${((data?.todayFinesCents ?? 0) / 100).toFixed(2)}
          </div>
        </div>
        <div className="card">
          <div style={{ fontSize: "0.875rem", color: "var(--text-muted)" }}>Compliance rate</div>
          <div style={{ fontSize: "1.75rem", fontWeight: 700 }}>{data?.complianceRate ?? 100}%</div>
        </div>
      </div>
    </div>
  );
}
