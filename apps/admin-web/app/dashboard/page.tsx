"use client";

import { useEffect, useState } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
  AreaChart,
  Area,
} from "recharts";
import {
  api,
  getToken,
  type DashboardStats,
  type RevenueByZoneResponse,
  type MonthlyRevenueResponse,
  type GuidanceResponse,
  type PricingScenarioResponse,
  type OccupancySnapshotEntry,
} from "@/lib/api";

const CHART_COLORS = ["#0ea5e9", "#0284c7", "#0369a1", "#075985", "#0c4a6e", "#64748b"];
const STATUS_COLORS: Record<string, string> = {
  ACTIVE: "#0ea5e9",
  PAID: "#16a34a",
  ENDED: "#64748b",
  OVERDUE: "#f59e0b",
  VIOLATION: "#dc2626",
};

function heatmapColor(percent: number): string {
  if (percent <= 0) return "#e2e8f0";
  if (percent < 25) return "#86efac";
  if (percent < 50) return "#fde047";
  if (percent < 75) return "#fb923c";
  return "#f87171";
}

export default function DashboardPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [revenueByZone, setRevenueByZone] = useState<RevenueByZoneResponse | null>(null);
  const [monthlyRevenue, setMonthlyRevenue] = useState<MonthlyRevenueResponse | null>(null);
  const [guidance, setGuidance] = useState<GuidanceResponse | null>(null);
  const [snapshots, setSnapshots] = useState<OccupancySnapshotEntry[]>([]);
  const [scenario, setScenario] = useState<PricingScenarioResponse | null>(null);
  const [simLoading, setSimLoading] = useState(false);
  const [simInput, setSimInput] = useState({
    demandMultiplier: 1,
    eventFactor: 1,
    weatherFactor: 1,
    usePeakPricing: true,
    rounding: "per_minute" as "per_minute" | "per_5_minutes",
  });

  useEffect(() => {
    api<DashboardStats>("/api/stats")
      .then(setStats)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    api<RevenueByZoneResponse>("/api/reports/revenue-by-zone")
      .then(setRevenueByZone)
      .catch(() => setRevenueByZone(null));
  }, []);
  useEffect(() => {
    const year = new Date().getFullYear();
    api<MonthlyRevenueResponse>(`/api/reports/monthly-revenue?year=${year}`)
      .then(setMonthlyRevenue)
      .catch(() => setMonthlyRevenue(null));
  }, []);
  useEffect(() => {
    let active = true;
    const loadGuidance = () => {
      api<GuidanceResponse>("/api/guidance")
        .then((data) => {
          if (active) setGuidance(data);
        })
        .catch(() => {
          if (active) setGuidance(null);
        });
    };
    loadGuidance();
    const timer = window.setInterval(loadGuidance, 30000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    api<{ snapshots: OccupancySnapshotEntry[] }>("/api/occupancy-snapshots?limit=600")
      .then((data) => setSnapshots(data.snapshots ?? []))
      .catch(() => setSnapshots([]));
  }, []);

  async function runScenario() {
    setSimLoading(true);
    try {
      const data = await api<PricingScenarioResponse>("/api/simulation/pricing-scenarios", {
        method: "POST",
        body: JSON.stringify(simInput),
      });
      setScenario(data);
    } finally {
      setSimLoading(false);
    }
  }

  if (loading) return <p style={{ color: "var(--text-muted)" }}>Loading dashboard…</p>;
  if (!stats) return <p style={{ color: "var(--text-muted)" }}>Failed to load statistics.</p>;

  const {
    summary,
    sessionsByDay,
    revenueByDay,
    violationsByReason,
    sessionsByZone,
    sessionStatusBreakdown,
    zoneHeatmap,
    sessionsByHour,
  } = stats;
  const revenueFormatted = summary.totalRevenueCents
    ? `$${(summary.totalRevenueCents / 100).toFixed(2)}`
    : "$0.00";
  const avgDurationFormatted =
    summary.averageParkingDurationMinutes >= 60
      ? `${Math.floor(summary.averageParkingDurationMinutes / 60)}h ${summary.averageParkingDurationMinutes % 60}m`
      : `${summary.averageParkingDurationMinutes} min`;
  const recommendationRows = guidance?.suggestions ?? [];
  const congestionRows = guidance?.zones ?? [];
  const predictionSourceRaw = guidance?.summary?.predictionSource?.toString().toLowerCase();
  const predictionSource = predictionSourceRaw === "ml" ? "ML" : "Heuristic";
  const modelVersion = guidance?.summary?.modelVersion ?? "unknown";
  const congestionTitle =
    predictionSourceRaw === "ml" ? "Predictive congestion (ML)" : "Predictive congestion (Heuristic)";
  const temporalHeatmapRows = (() => {
    const zonesByCode = new Map(zoneHeatmap.map((z) => [z.zoneCode, z]));
    const byZoneHour = new Map<string, { total: number; count: number }>();
    for (const s of snapshots) {
      const hour = new Date(s.recordedAt).getHours();
      const zone = zoneHeatmap.find((z) => z.zoneId === s.zoneId);
      if (!zone) continue;
      const key = `${zone.zoneCode}:${hour}`;
      const curr = byZoneHour.get(key) ?? { total: 0, count: 0 };
      const pct = zone.capacity > 0 ? Math.min(100, Math.round((s.occupied / zone.capacity) * 100)) : 0;
      curr.total += pct;
      curr.count += 1;
      byZoneHour.set(key, curr);
    }
    return zoneHeatmap.slice(0, 8).map((z) => {
      const row: Record<string, string | number> = { zoneCode: z.zoneCode };
      for (const hour of [6, 9, 12, 15, 18, 21]) {
        const key = `${z.zoneCode}:${hour}`;
        const rec = byZoneHour.get(key);
        row[`h${hour}`] = rec ? Math.round(rec.total / rec.count) : 0;
      }
      return row;
    });
  })();

  return (
    <div>
      <h1 style={{ margin: "0 0 1.5rem", fontSize: "1.5rem", fontWeight: 700 }}>
        Dashboard
      </h1>

      {/* Stat cards */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))",
          gap: "1rem",
          marginBottom: "1.5rem",
        }}
      >
        <StatCard title="Zones" value={summary.zones} />
        <StatCard title="Active sessions" value={summary.activeSessions} />
        {summary.totalAvailableSlots != null && (
          <StatCard title="Available slots" value={summary.totalAvailableSlots} />
        )}
        <StatCard title="Total sessions" value={summary.totalSessions} />
        <StatCard title="Violations" value={summary.totalViolations} />
        <StatCard title="Overstays" value={summary.overstayCount} />
        <StatCard title="Avg duration" value={avgDurationFormatted} isText />
        <StatCard title="Revenue" value={revenueFormatted} isText />
        {summary.revenueTodayCents != null && (
          <StatCard
            title="Revenue today"
            value={`$${((summary.revenueTodayCents ?? 0) / 100).toFixed(2)}`}
            isText
          />
        )}
        {summary.systemStatus && (
          <StatCard title="System status" value={summary.systemStatus} isText />
        )}
        {summary.paymentAttempts != null && summary.paymentAttempts > 0 && (
          <StatCard
            title="Payment success rate"
            value={summary.paymentSuccessRate != null ? `${summary.paymentSuccessRate}%` : "—"}
            isText
          />
        )}
      </div>

      <div style={{ marginBottom: "1.5rem", display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
        <span style={{ fontSize: "0.875rem", color: "var(--text-muted)", alignSelf: "center" }}>Export:</span>
        <ExportCsvButton type="sessions" />
        <ExportCsvButton type="violations" />
        <ExportCsvButton type="revenue" />
        <ExportCsvButton type="users" />
        <ExportPdfButton />
      </div>

      {/* Availability summary */}
      {summary.availabilityCounts && (
        <div style={{ marginBottom: "1.5rem" }}>
          <ChartCard title="Zone availability (live)">
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem" }}>
              {(["Available", "Limited", "Almost Full", "Full"] as const).map((key) => {
                const count = summary.availabilityCounts[key];
                const color = key === "Available" ? "var(--success)" : key === "Limited" ? "var(--accent)" : key === "Almost Full" ? "#f59e0b" : "var(--danger)";
                return (
                  <span
                    key={key}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "0.5rem",
                      padding: "0.5rem 0.75rem",
                      background: "var(--bg-subtle)",
                      border: `1px solid var(--border)`,
                      borderRadius: "var(--radius)",
                      fontSize: "0.875rem",
                    }}
                  >
                    <span style={{ width: 8, height: 8, borderRadius: "50%", background: color }} />
                    <span style={{ color: "var(--text-muted)" }}>{key}</span>
                    <span style={{ fontWeight: 600, color: "var(--text)" }}>{count}</span>
                  </span>
                );
              })}
            </div>
          </ChartCard>
        </div>
      )}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
          gap: "1.5rem",
          marginBottom: "1.5rem",
        }}
      >
        <ChartCard title={congestionTitle}>
          <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginBottom: "0.85rem" }}>
            <span
              style={{
                padding: "0.2rem 0.55rem",
                borderRadius: 999,
                border: "1px solid var(--border)",
                background: "var(--bg-subtle)",
                fontSize: "0.75rem",
                color: "var(--text-muted)",
              }}
            >
              Source: {predictionSource}
            </span>
            <span
              style={{
                padding: "0.2rem 0.55rem",
                borderRadius: 999,
                border: "1px solid var(--border)",
                background: "var(--bg-subtle)",
                fontSize: "0.75rem",
                color: "var(--text-muted)",
              }}
            >
              Model: {modelVersion}
            </span>
          </div>
          {congestionRows.length === 0 ? (
            <EmptyChart height={180} text="No prediction data" />
          ) : (
            <div style={{ display: "grid", gap: "0.6rem" }}>
              {congestionRows.slice(0, 8).map((row) => (
                <div
                  key={row.zoneId}
                  style={{ display: "grid", gridTemplateColumns: "72px 1fr auto", gap: "0.75rem", alignItems: "center" }}
                >
                  <span style={{ fontWeight: 600 }}>{row.code}</span>
                  <div style={{ height: 10, borderRadius: 999, background: "var(--bg-subtle)", overflow: "hidden" }}>
                    <div
                      style={{
                        width: `${row.congestionScore}%`,
                        height: "100%",
                        background: row.congestionScore >= 80 ? "#ef4444" : row.congestionScore >= 60 ? "#f59e0b" : row.congestionScore >= 40 ? "#eab308" : "#22c55e",
                      }}
                    />
                  </div>
                  <span style={{ fontSize: "0.85rem", color: "var(--text-muted)" }}>{row.congestionScore}</span>
                </div>
              ))}
            </div>
          )}
        </ChartCard>

        <ChartCard title="Smart recommendations">
          <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginBottom: "0.85rem" }}>
            <span
              style={{
                padding: "0.2rem 0.55rem",
                borderRadius: 999,
                border: "1px solid var(--border)",
                background: "var(--bg-subtle)",
                fontSize: "0.75rem",
                color: "var(--text-muted)",
              }}
            >
              Source: {predictionSource}
            </span>
            <span
              style={{
                padding: "0.2rem 0.55rem",
                borderRadius: 999,
                border: "1px solid var(--border)",
                background: "var(--bg-subtle)",
                fontSize: "0.75rem",
                color: "var(--text-muted)",
              }}
            >
              Model: {modelVersion}
            </span>
          </div>
          {recommendationRows.length === 0 ? (
            <EmptyChart height={180} text="No recommendation data" />
          ) : (
            <div style={{ display: "grid", gap: "0.65rem" }}>
              {recommendationRows.map((r) => (
                <div key={r.zoneId} style={{ border: "1px solid var(--border)", borderRadius: 10, padding: "0.55rem 0.7rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.875rem" }}>
                    <strong>#{r.rank} {r.zoneCode}</strong>
                    <span style={{ color: "var(--text-muted)" }}>score {r.score}</span>
                  </div>
                  <div style={{ fontSize: "0.8125rem", color: "var(--text-muted)", marginTop: 2 }}>{r.reason}</div>
                </div>
              ))}
            </div>
          )}
        </ChartCard>
      </div>

      <ChartCard title="Temporal occupancy heatmap (hourly)">
        {temporalHeatmapRows.length === 0 ? (
          <EmptyChart height={180} text="No occupancy snapshots yet" />
        ) : (
          <div style={{ overflow: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "separate", borderSpacing: "6px" }}>
              <thead>
                <tr>
                  <th style={{ textAlign: "left", fontSize: "0.8rem", color: "var(--text-muted)" }}>Zone</th>
                  {[6, 9, 12, 15, 18, 21].map((h) => (
                    <th key={h} style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>{String(h).padStart(2, "0")}:00</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {temporalHeatmapRows.map((row) => (
                  <tr key={String(row.zoneCode)}>
                    <td style={{ fontWeight: 600, paddingRight: "0.5rem" }}>{row.zoneCode}</td>
                    {[6, 9, 12, 15, 18, 21].map((h) => {
                      const pct = Number(row[`h${h}`] ?? 0);
                      return (
                        <td
                          key={h}
                          title={`${row.zoneCode} ${h}:00 ~ ${pct}%`}
                          style={{
                            textAlign: "center",
                            borderRadius: 6,
                            padding: "0.45rem 0.4rem",
                            fontSize: "0.8rem",
                            background: heatmapColor(pct),
                            border: "1px solid var(--border)",
                          }}
                        >
                          {pct}%
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </ChartCard>

      <ChartCard title="Dynamic pricing simulation" style={{ marginTop: "1.5rem", marginBottom: "1.5rem" }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem", marginBottom: "1rem" }}>
          <NumberInput label="Demand" value={simInput.demandMultiplier} min={0.5} max={3} step={0.1} onChange={(v) => setSimInput((p) => ({ ...p, demandMultiplier: v }))} />
          <NumberInput label="Event" value={simInput.eventFactor} min={0.5} max={2} step={0.1} onChange={(v) => setSimInput((p) => ({ ...p, eventFactor: v }))} />
          <NumberInput label="Weather" value={simInput.weatherFactor} min={0.5} max={2} step={0.1} onChange={(v) => setSimInput((p) => ({ ...p, weatherFactor: v }))} />
          <select value={simInput.rounding} onChange={(e) => setSimInput((p) => ({ ...p, rounding: e.target.value as "per_minute" | "per_5_minutes" }))}>
            <option value="per_minute">Per minute</option>
            <option value="per_5_minutes">Per 5 minutes</option>
          </select>
          <label style={{ fontSize: "0.875rem", display: "inline-flex", alignItems: "center", gap: "0.35rem" }}>
            <input type="checkbox" checked={simInput.usePeakPricing} onChange={(e) => setSimInput((p) => ({ ...p, usePeakPricing: e.target.checked }))} />
            Peak pricing
          </label>
          <button type="button" className="btn-primary" onClick={runScenario} disabled={simLoading}>
            {simLoading ? "Simulating..." : "Run scenario"}
          </button>
        </div>
        {scenario?.results?.length ? (
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={scenario.results.slice(0, 10)}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="zoneCode" tick={{ fontSize: 11, fill: "var(--text-muted)" }} />
              <YAxis tick={{ fontSize: 11, fill: "var(--text-muted)" }} />
              <Tooltip
                contentStyle={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: "var(--radius)" }}
                formatter={(value: number | undefined, name: string | undefined) => [value ?? 0, name ?? "Value"]}
              />
              <Legend />
              <Bar dataKey="currentRatePerMin" name="Current rate/min" fill="#94a3b8" />
              <Bar dataKey="suggestedRatePerMin" name="Suggested rate/min" fill="#0ea5e9" />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <EmptyChart height={140} text="Run a scenario to view projected pricing output" />
        )}
      </ChartCard>

      {/* Daily revenue + Gauge + Peak hours */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
          gap: "1.5rem",
          marginBottom: "1.5rem",
        }}
      >
        <ChartCard title="Daily revenue (last 7 days)">
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={revenueByDay} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="label" tick={{ fontSize: 10, fill: "var(--text-muted)" }} />
              <YAxis tick={{ fontSize: 11, fill: "var(--text-muted)" }} allowDecimals={false} tickFormatter={(v) => `$${(v / 100).toFixed(0)}`} />
              <Tooltip
                contentStyle={{
                  background: "var(--surface)",
                  border: "1px solid var(--border)",
                  borderRadius: "var(--radius)",
                  fontSize: "0.875rem",
                }}
                formatter={(value: number | undefined) => [`$${((value ?? 0) / 100).toFixed(2)}`, "Revenue"]}
                labelFormatter={(_, payload) => payload[0]?.payload?.label}
              />
              <Bar dataKey="revenueCents" fill="var(--success)" radius={[4, 4, 0, 0]} name="Revenue" />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Monthly revenue (this year)">
          {monthlyRevenue?.monthlyRevenue?.length ? (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={monthlyRevenue.monthlyRevenue} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="monthLabel" tick={{ fontSize: 10, fill: "var(--text-muted)" }} />
                <YAxis tick={{ fontSize: 11, fill: "var(--text-muted)" }} tickFormatter={(v) => `$${(v / 100).toFixed(0)}`} />
                <Tooltip contentStyle={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: "var(--radius)", fontSize: "0.875rem" }} formatter={(value: number | undefined) => [`$${((value ?? 0) / 100).toFixed(2)}`, "Revenue"]} labelFormatter={(_, payload) => payload[0]?.payload?.monthLabel} />
                <Bar dataKey="revenueCents" fill="var(--accent)" radius={[4, 4, 0, 0]} name="Revenue" />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <EmptyChart height={120} text="No monthly revenue data" />
          )}
        </ChartCard>
        <ChartCard title="Revenue by zone">
          {revenueByZone?.revenueByZone?.length ? (
            <div style={{ overflow: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.875rem" }}>
                <thead>
                  <tr style={{ borderBottom: "1px solid var(--border)", textAlign: "left" }}>
                    <th style={{ padding: "0.5rem 0.75rem", fontWeight: 600 }}>Zone</th>
                    <th style={{ padding: "0.5rem 0.75rem", fontWeight: 600 }}>Revenue</th>
                    <th style={{ padding: "0.5rem 0.75rem", fontWeight: 600 }}>Transactions</th>
                  </tr>
                </thead>
                <tbody>
                  {revenueByZone.revenueByZone.map((row) => (
                    <tr key={row.zoneCode} style={{ borderBottom: "1px solid var(--border)" }}>
                      <td style={{ padding: "0.5rem 0.75rem" }}>{row.zoneName} ({row.zoneCode})</td>
                      <td style={{ padding: "0.5rem 0.75rem" }}>${(row.revenueCents / 100).toFixed(2)}</td>
                      <td style={{ padding: "0.5rem 0.75rem" }}>{row.transactionCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyChart height={120} text="No revenue data by zone" />
          )}
        </ChartCard>
        <ChartCard title="System occupancy (live)">
          <OccupancyGauge value={summary.systemOccupancyPercent} capacity={summary.totalCapacity} active={summary.activeSessions} />
        </ChartCard>
        <ChartCard title="Peak hours (sessions by hour)">
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={sessionsByHour} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="hourLabel" tick={{ fontSize: 10, fill: "var(--text-muted)" }} />
              <YAxis tick={{ fontSize: 11, fill: "var(--text-muted)" }} allowDecimals={false} />
              <Tooltip
                contentStyle={{
                  background: "var(--surface)",
                  border: "1px solid var(--border)",
                  borderRadius: "var(--radius)",
                  fontSize: "0.875rem",
                }}
                formatter={(value: number | undefined) => [value ?? 0, "Sessions"]}
                labelFormatter={(_, payload) => payload[0]?.payload?.hourLabel}
              />
              <Bar dataKey="sessions" fill="var(--accent)" radius={[4, 4, 0, 0]} name="Sessions" />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      {/* Pie & Doughnut */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
          gap: "1.5rem",
          marginBottom: "1.5rem",
        }}
      >
        <ChartCard title="Violations by reason (Pie)">
          {violationsByReason.length === 0 ? (
            <EmptyChart height={260} text="No violations recorded" />
          ) : (
            <ResponsiveContainer width="100%" height={260}>
              <PieChart>
                <Pie
                  data={violationsByReason}
                  dataKey="count"
                  nameKey="reason"
                  cx="50%"
                  cy="50%"
                  outerRadius={90}
                  label={false}
                  labelLine={false}
                >
                  {violationsByReason.map((_, i) => (
                    <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    background: "var(--surface)",
                    border: "1px solid var(--border)",
                    borderRadius: "var(--radius)",
                    fontSize: "0.875rem",
                  }}
                  formatter={(value: number | undefined, name: string | undefined) => [value ?? 0, name ?? "Value"]}
                />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          )}
        </ChartCard>

        <ChartCard title="Session status (Doughnut)">
          {sessionStatusBreakdown.length === 0 ? (
            <EmptyChart height={260} text="No session data" />
          ) : (
            <ResponsiveContainer width="100%" height={260}>
              <PieChart>
                <Pie
                  data={sessionStatusBreakdown}
                  dataKey="count"
                  nameKey="status"
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={90}
                  paddingAngle={2}
                  label={false}
                >
                  {sessionStatusBreakdown.map((entry) => (
                    <Cell key={entry.status} fill={STATUS_COLORS[entry.status] ?? "#64748b"} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    background: "var(--surface)",
                    border: "1px solid var(--border)",
                    borderRadius: "var(--radius)",
                    fontSize: "0.875rem",
                  }}
                  formatter={(value: number | undefined, name: string | undefined) => [value ?? 0, name ?? "Value"]}
                />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          )}
        </ChartCard>

        <ChartCard title="Sessions by zone (Doughnut)">
          {sessionsByZone.length === 0 ? (
            <EmptyChart height={260} text="No session data" />
          ) : (
            <ResponsiveContainer width="100%" height={260}>
              <PieChart>
                <Pie
                  data={sessionsByZone}
                  dataKey="count"
                  nameKey="zoneCode"
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={90}
                  paddingAngle={2}
                  label={false}
                >
                  {sessionsByZone.map((_, i) => (
                    <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    background: "var(--surface)",
                    border: "1px solid var(--border)",
                    borderRadius: "var(--radius)",
                    fontSize: "0.875rem",
                  }}
                  formatter={(value: number | undefined, name: string | undefined) => [value ?? 0, `Zone ${name ?? "Unknown"}`]}
                />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          )}
        </ChartCard>
      </div>

      {/* Zone occupancy heatmap (spatial) */}
      <ChartCard title="Zone occupancy heatmap (spatial)" style={{ marginBottom: "1.5rem" }}>
        <p style={{ fontSize: "0.8125rem", color: "var(--text-muted)", margin: "0 0 1rem" }}>
          Each cell is a zone; color intensity = current occupancy (active sessions / capacity).
        </p>
        {zoneHeatmap.length === 0 ? (
          <EmptyChart height={200} text="No zones" />
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(120px, 1fr))",
              gap: "0.75rem",
            }}
          >
            {zoneHeatmap.map((z) => (
              <div
                key={z.zoneCode}
                title={`${z.zoneName} (${z.zoneCode}): ${z.availability} — ${z.occupancyPercent}% occupied`}
                style={{
                  background: heatmapColor(z.occupancyPercent),
                  border: "1px solid var(--border)",
                  borderRadius: "var(--radius)",
                  padding: "1rem",
                  textAlign: "center",
                  minHeight: "80px",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "center",
                  color: z.occupancyPercent > 50 ? "#1e293b" : "#475569",
                  fontWeight: 600,
                  fontSize: "0.875rem",
                }}
              >
                <span style={{ display: "block", fontSize: "1rem" }}>{z.zoneCode}</span>
                <span style={{ opacity: 0.9 }}>{z.occupancyPercent}%</span>
                <span style={{ fontSize: "0.75rem", fontWeight: 500, opacity: 0.8 }}>
                  {z.activeSessions}/{z.capacity}
                </span>
              </div>
            ))}
          </div>
        )}
        {zoneHeatmap.length > 0 && (
          <div
            style={{
              marginTop: "1rem",
              display: "flex",
              alignItems: "center",
              gap: "1rem",
              flexWrap: "wrap",
              fontSize: "0.75rem",
              color: "var(--text-muted)",
            }}
          >
            <span>Low</span>
            <span style={{ display: "flex", gap: "4px", alignItems: "center" }}>
              {[0, 25, 50, 75, 100].map((p) => (
                <span
                  key={p}
                  style={{
                    width: 24,
                    height: 16,
                    background: heatmapColor(p),
                    borderRadius: 4,
                    border: "1px solid var(--border)",
                  }}
                  title={`${p}%`}
                />
              ))}
            </span>
            <span>High</span>
          </div>
        )}
      </ChartCard>

      {/* Sessions trend (area) + Sessions by zone bar */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
          gap: "1.5rem",
        }}
      >
        <ChartCard title="Sessions (last 7 days)">
          <ResponsiveContainer width="100%" height={260}>
            <AreaChart data={sessionsByDay} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="sessionsGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.4} />
                  <stop offset="100%" stopColor="var(--accent)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--text-muted)" }} />
              <YAxis tick={{ fontSize: 11, fill: "var(--text-muted)" }} allowDecimals={false} />
              <Tooltip
                contentStyle={{
                  background: "var(--surface)",
                  border: "1px solid var(--border)",
                  borderRadius: "var(--radius)",
                  fontSize: "0.875rem",
                }}
                formatter={(value: number | undefined) => [value ?? 0, "Sessions"]}
                labelFormatter={(_, payload) => payload[0]?.payload?.label}
              />
              <Area
                type="monotone"
                dataKey="sessions"
                stroke="var(--accent)"
                strokeWidth={2}
                fill="url(#sessionsGradient)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Sessions by zone (bar)">
          {sessionsByZone.length === 0 ? (
            <EmptyChart height={260} text="No session data" />
          ) : (
            <ResponsiveContainer width="100%" height={260}>
              <BarChart
                data={sessionsByZone}
                layout="vertical"
                margin={{ top: 8, right: 24, left: 60, bottom: 8 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis type="number" tick={{ fontSize: 11, fill: "var(--text-muted)" }} allowDecimals={false} />
                <YAxis type="category" dataKey="zoneCode" tick={{ fontSize: 11, fill: "var(--text-muted)" }} width={50} />
                <Tooltip
                  contentStyle={{
                    background: "var(--surface)",
                    border: "1px solid var(--border)",
                    borderRadius: "var(--radius)",
                    fontSize: "0.875rem",
                  }}
                  formatter={(value: number | undefined) => [value ?? 0, "Sessions"]}
                  labelFormatter={(label) => `Zone ${label}`}
                />
                <Bar dataKey="count" fill="var(--accent)" radius={[0, 4, 4, 0]} name="Sessions" />
              </BarChart>
            </ResponsiveContainer>
          )}
        </ChartCard>
      </div>
    </div>
  );
}

function OccupancyGauge({
  value,
  capacity,
  active,
}: {
  value: number;
  capacity: number;
  active: number;
}) {
  const r = 80;
  const stroke = 12;
  const cx = 100;
  const cy = 100;
  const arcLength = Math.PI * r;
  const filled = (value / 100) * arcLength;
  const color = value >= 75 ? "#dc2626" : value >= 50 ? "#f59e0b" : "var(--accent)";
  const pathD = `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`;
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: "0.5rem 0" }}>
      <svg width={200} height={120} style={{ overflow: "visible" }}>
        <path
          d={pathD}
          fill="none"
          stroke="var(--border)"
          strokeWidth={stroke}
          strokeLinecap="round"
        />
        <path
          d={pathD}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${filled} ${arcLength}`}
          strokeLinejoin="round"
          style={{ transition: "stroke-dasharray 0.4s ease" }}
        />
      </svg>
      <div style={{ marginTop: "0.25rem", textAlign: "center" }}>
        <span style={{ fontSize: "2rem", fontWeight: 700, color: "var(--text)" }}>{value}%</span>
        <div style={{ fontSize: "0.8125rem", color: "var(--text-muted)" }}>
          {active} / {capacity} spots
        </div>
      </div>
    </div>
  );
}

function EmptyChart({ height, text }: { height: number; text: string }) {
  return (
    <div
      style={{
        height,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        color: "var(--text-muted)",
        fontSize: "0.9rem",
      }}
    >
      {text}
    </div>
  );
}

function StatCard({
  title,
  value,
  isText,
}: {
  title: string;
  value: number | string;
  isText?: boolean;
}) {
  const display = isText ? value : Number(value).toLocaleString();
  return (
    <div
      style={{
        background:
          "radial-gradient(circle at 0 0, rgba(56,189,248,0.16), transparent 55%) , var(--surface)",
        border: "1px solid var(--border)",
        borderRadius: "12px",
        padding: "1rem 1.1rem",
        boxShadow: "var(--shadow)",
        display: "flex",
        flexDirection: "column",
        gap: "0.4rem",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ fontSize: "0.8rem", color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.08em" }}>
          {title}
        </div>
        <div
          style={{
            width: 26,
            height: 26,
            borderRadius: "999px",
            background: "rgba(15,23,42,0.06)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: "0.75rem",
            color: "var(--text-muted)",
            fontWeight: 600,
          }}
        >
          {String(title.charAt(0)).toUpperCase()}
        </div>
      </div>
      <div style={{ fontSize: "1.6rem", fontWeight: 650, color: "var(--text)", letterSpacing: "-0.03em" }}>
        {display}
      </div>
    </div>
  );
}

function ChartCard({
  title,
  children,
  style,
}: {
  title: string;
  children: React.ReactNode;
  style?: React.CSSProperties;
}) {
  return (
    <div
      style={{
        background: "var(--surface)",
        border: "1px solid var(--border)",
        borderRadius: "var(--radius)",
        padding: "1.25rem",
        boxShadow: "var(--shadow)",
        ...style,
      }}
    >
      <h2 style={{ fontSize: "1rem", fontWeight: 600, margin: "0 0 1rem", color: "var(--text)" }}>
        {title}
      </h2>
      {children}
    </div>
  );
}

function ExportCsvButton({ type }: { type: "sessions" | "violations" | "revenue" | "users" }) {
  const base = typeof window !== "undefined" ? (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000") : "";
  const token = typeof window !== "undefined" ? getToken() : null;
  async function download() {
    if (!base) return;
    const res = await fetch(`${base}/api/export/${type}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${type}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }
  const labels: Record<typeof type, string> = {
    sessions: "Sessions CSV",
    violations: "Violations CSV",
    revenue: "Revenue CSV",
    users: "Users CSV",
  };
  return (
    <button
      type="button"
      onClick={download}
      style={{
        padding: "0.35rem 0.65rem",
        fontSize: "0.8125rem",
        background: "var(--bg-subtle)",
        border: "1px solid var(--border)",
        borderRadius: "var(--radius)",
        color: "var(--text)",
        fontWeight: 500,
      }}
    >
      {labels[type]}
    </button>
  );
}

function ExportPdfButton() {
  const base = typeof window !== "undefined" ? (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000") : "";
  const token = typeof window !== "undefined" ? getToken() : null;
  async function download() {
    if (!base) return;
    const res = await fetch(`${base}/api/export/revenue/pdf`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "revenue-report.pdf";
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <button
      type="button"
      onClick={download}
      style={{
        padding: "0.35rem 0.65rem",
        fontSize: "0.8125rem",
        background: "var(--bg-subtle)",
        border: "1px solid var(--border)",
        borderRadius: "var(--radius)",
        color: "var(--text)",
        fontWeight: 500,
      }}
    >
      Revenue PDF
    </button>
  );
}

function NumberInput({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  return (
    <label style={{ display: "inline-flex", flexDirection: "column", fontSize: "0.8rem", color: "var(--text-muted)" }}>
      {label}
      <input
        type="number"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{
          marginTop: 4,
          padding: "0.35rem 0.5rem",
          border: "1px solid var(--border)",
          borderRadius: "var(--radius)",
          background: "var(--surface)",
          color: "var(--text)",
          width: 92,
        }}
      />
    </label>
  );
}
