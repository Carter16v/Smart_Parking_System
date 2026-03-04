"use client";

import { useEffect, useState } from "react";
import { api, ApiError, getToken, type SystemConfig } from "@/lib/api";

const LABELS: Record<keyof SystemConfig, string> = {
  billing_interval_seconds: "Billing interval (seconds)",
  grace_period_minutes: "Grace period (minutes)",
  overstay_penalty_multiplier: "Overstay penalty multiplier",
  peak_pricing_enabled: "Peak pricing enabled (true/false)",
  token_expiry_days: "Token expiry (days)",
  simulation_enabled: "Simulation enabled (true/false)",
  maintenance_mode: "Maintenance mode (true/false)",
  demand_weighting: "Demand weighting (simulation)",
  prediction_threshold: "Prediction threshold (simulation)",
  simulation_event_factor: "Simulation event factor",
  simulation_weather_factor: "Simulation weather factor",
  traffic_source_mode: "Traffic source mode (auto/live/heuristic)",
  notification_email_enabled: "Notification email enabled (true/false)",
  notification_email_to: "Notification email to (comma-separated)",
  rate_limit_max: "API rate limit max requests per window",
  rate_limit_window_ms: "API rate limit window (ms)",
};

export default function SettingsPage() {
  const [config, setConfig] = useState<SystemConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [resetOccupancyLoading, setResetOccupancyLoading] = useState(false);
  const [backupLoading, setBackupLoading] = useState(false);
  const [backupMessage, setBackupMessage] = useState("");
  const [downloadLoading, setDownloadLoading] = useState(false);
  const [rotateJwtLoading, setRotateJwtLoading] = useState(false);
  const [rotateJwtMessage, setRotateJwtMessage] = useState("");

  function load() {
    setLoading(true);
    api<SystemConfig>("/api/system-config")
      .then(setConfig)
      .catch(() => setConfig(null))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!config) return;
    setSaving(true);
    setError("");
    try {
      await api("/api/system-config", {
        method: "PUT",
        body: JSON.stringify(config),
      });
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save settings");
    } finally {
      setSaving(false);
    }
  }

  if (loading && !config) return <p style={{ color: "var(--text-muted)" }}>Loading settings…</p>;

  const cfg = config ?? ({} as SystemConfig);

  return (
    <div>
      <h1 style={{ margin: "0 0 1.5rem", fontSize: "1.5rem", fontWeight: 700 }}>Settings</h1>

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "1.5rem",
          alignItems: "flex-start",
        }}
      >
        <section style={{ marginBottom: "2rem", flex: "1 1 320px", maxWidth: "480px" }}>
        <h2 style={{ fontSize: "1.1rem", marginBottom: "1rem" }}>Billing & system</h2>
        <form
          onSubmit={handleSubmit}
          style={{
            background: "var(--surface)",
            border: "1px solid var(--border)",
            borderRadius: "10px",
            padding: "1.5rem",
            maxWidth: "420px",
          }}
        >
          {error && <p style={{ color: "var(--danger)", marginBottom: "1rem" }}>{error}</p>}
          {(Object.keys(LABELS) as (keyof SystemConfig)[]).map((key) => (
            <div key={key} style={{ marginBottom: "1rem" }}>
              <label style={{ display: "block", fontSize: "0.875rem", marginBottom: "0.35rem" }}>{LABELS[key]}</label>
              <input
                type="text"
                value={cfg[key] ?? ""}
                onChange={(e) => setConfig((c) => (c ? { ...c, [key]: e.target.value } : c))}
                placeholder={key === "peak_pricing_enabled" ? "true or false" : ""}
                style={{
                  width: "100%",
                  padding: "0.5rem 0.75rem",
                  border: "1px solid var(--border)",
                  borderRadius: "var(--radius)",
                  background: "var(--bg)",
                  color: "var(--text)",
                }}
              />
            </div>
          ))}
          <button
            type="submit"
            disabled={saving}
            style={{
              padding: "0.6rem 1rem",
              background: "var(--accent)",
              border: "none",
              borderRadius: "var(--radius)",
              color: "white",
              fontWeight: 600,
            }}
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </form>
        </section>

        <section style={{ marginBottom: "2rem", flex: "1 1 320px", maxWidth: "480px" }}>
        <h2 style={{ fontSize: "1.1rem", marginBottom: "1rem" }}>Simulation & maintenance</h2>
        <div
          style={{
            background: "var(--surface)",
            border: "1px solid var(--border)",
            borderRadius: "10px",
            padding: "1.5rem",
            maxWidth: "420px",
          }}
        >
          <p style={{ margin: "0 0 1rem", fontSize: "0.875rem", color: "var(--text-muted)" }}>
            Reset occupancy clears all occupancy snapshots. Trigger backup runs the server backup command if configured.
          </p>
          <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
            <button
              type="button"
              disabled={resetOccupancyLoading}
              onClick={async () => {
                setResetOccupancyLoading(true);
                setError("");
                try {
                  await api("/api/simulation/reset-occupancy", { method: "POST" });
                } catch (err) {
                  setError(err instanceof ApiError ? err.message : "Reset failed");
                } finally {
                  setResetOccupancyLoading(false);
                }
              }}
              style={{
                padding: "0.5rem 1rem",
                background: "var(--bg-subtle)",
                border: "1px solid var(--border)",
                borderRadius: "var(--radius)",
                color: "var(--text)",
                fontWeight: 500,
              }}
            >
              {resetOccupancyLoading ? "Resetting…" : "Reset occupancy"}
            </button>
            <button
              type="button"
              disabled={backupLoading}
              onClick={async () => {
                setBackupLoading(true);
                setBackupMessage("");
                setError("");
                try {
                  const r = await api<{ ok?: boolean; error?: string; message?: string }>("/api/admin/backup", {
                    method: "POST",
                  });
                  setBackupMessage(r.ok ? (r.message || "Backup completed.") : r.error || "Done");
                } catch (err) {
                  const msg = err instanceof ApiError ? err.message : "Backup failed";
                  setError(msg);
                  if (err instanceof ApiError && err.status === 501) setBackupMessage("Backup not configured (BACKUP_COMMAND).");
                } finally {
                  setBackupLoading(false);
                }
              }}
              style={{
                padding: "0.5rem 1rem",
                background: "var(--bg-subtle)",
                border: "1px solid var(--border)",
                borderRadius: "var(--radius)",
                color: "var(--text)",
                fontWeight: 500,
              }}
            >
              {backupLoading ? "Running…" : "Trigger backup"}
            </button>
            <button
              type="button"
              disabled={downloadLoading}
              onClick={async () => {
                setDownloadLoading(true);
                setBackupMessage("");
                setError("");
                const base = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
                const token = getToken();
                try {
                  const res = await fetch(`${base}/api/admin/backup/download`, {
                    headers: token ? { Authorization: `Bearer ${token}` } : {},
                  });
                  if (res.status === 501) {
                    setBackupMessage("Download not configured (BACKUP_OUTPUT_PATH).");
                    return;
                  }
                  if (!res.ok) {
                    const data = await res.json().catch(() => ({}));
                    setError(data?.error ?? "Download failed");
                    return;
                  }
                  const blob = await res.blob();
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  const disposition = res.headers.get("Content-Disposition");
                  const match = disposition?.match(/filename="?([^";]+)"?/);
                  a.download = match?.[1] ?? "backup";
                  a.click();
                  URL.revokeObjectURL(url);
                  setBackupMessage("Download started.");
                } catch (err) {
                  setError("Download failed");
                } finally {
                  setDownloadLoading(false);
                }
              }}
              style={{
                padding: "0.5rem 1rem",
                background: "var(--bg-subtle)",
                border: "1px solid var(--border)",
                borderRadius: "var(--radius)",
                color: "var(--text)",
                fontWeight: 500,
              }}
            >
              {downloadLoading ? "Downloading…" : "Download backup"}
            </button>
          </div>
          {backupMessage && <p style={{ margin: "0.75rem 0 0", fontSize: "0.875rem", color: "var(--text-muted)" }}>{backupMessage}</p>}
        </div>
        </section>

        <section style={{ marginBottom: "2rem", flex: "1 1 320px", maxWidth: "480px" }}>
        <h2 style={{ fontSize: "1.1rem", marginBottom: "1rem" }}>Security</h2>
        <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: "10px", padding: "1.5rem", maxWidth: "420px" }}>
          <p style={{ margin: "0 0 1rem", fontSize: "0.875rem", color: "var(--text-muted)" }}>
            Rotate JWT secret so new logins use a new signing key. Existing tokens remain valid until expiry.
          </p>
          <button
            type="button"
            disabled={rotateJwtLoading}
            onClick={async () => {
              setRotateJwtLoading(true);
              setRotateJwtMessage("");
              setError("");
              try {
                await api<{ ok: boolean; message?: string }>("/api/admin/rotate-jwt", { method: "POST" });
                setRotateJwtMessage("JWT secret rotated successfully.");
              } catch (err) {
                setError(err instanceof ApiError ? err.message : "Rotate failed");
              } finally {
                setRotateJwtLoading(false);
              }
            }}
            style={{
              padding: "0.5rem 1rem",
              background: "var(--accent)",
              border: "none",
              borderRadius: "var(--radius)",
              color: "white",
              fontWeight: 600,
            }}
          >
            {rotateJwtLoading ? "Rotating…" : "Rotate JWT secret"}
          </button>
          {rotateJwtMessage && <p style={{ margin: "0.75rem 0 0", fontSize: "0.875rem", color: "var(--success)" }}>{rotateJwtMessage}</p>}
        </div>
        </section>
      </div>
    </div>
  );
}
