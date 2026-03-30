"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api, ApiError } from "@/lib/api";

const AVAILABILITY_OVERRIDE_OPTIONS = ["", "Available", "Limited", "Almost Full", "Full"] as const;

const inputStyle: React.CSSProperties = {
  width: "100%",
  padding: "0.6rem 0.75rem",
  background: "var(--bg)",
  border: "1px solid var(--border)",
  borderRadius: "8px",
  color: "var(--text)",
};

const submitBtnStyle: React.CSSProperties = {
  marginTop: "1rem",
  padding: "0.6rem 1rem",
  background: "var(--accent)",
  border: "none",
  borderRadius: "8px",
  color: "white",
  fontWeight: 600,
};

const initialForm = {
  name: "",
  code: "",
  city: "",
  ratePerMin: "0.5",
  capacity: "50",
  latitude: "",
  longitude: "",
  enabled: true,
  peakMultiplier: "",
  availabilityOverride: "",
};

export default function NewZonePage() {
  const router = useRouter();
  const [form, setForm] = useState(initialForm);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    const body = {
      name: form.name,
      code: form.code,
      city: form.city?.trim() ? form.city.trim() : null,
      ratePerMin: Number(form.ratePerMin),
      capacity: Number(form.capacity),
      latitude: form.latitude ? Number(form.latitude) : null,
      longitude: form.longitude ? Number(form.longitude) : null,
      enabled: form.enabled,
      peakMultiplier: form.peakMultiplier ? Number(form.peakMultiplier) : null,
      availabilityOverride: form.availabilityOverride || null,
    };
    try {
      await api("/api/zones", { method: "POST", body: JSON.stringify(body) });
      router.push("/dashboard/zones");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create zone");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div style={{ width: "100%", maxWidth: "100%", boxSizing: "border-box" }}>
      <div style={{ marginBottom: "1.5rem", display: "flex", alignItems: "center", gap: "0.75rem" }}>
        <Link
          href="/dashboard/zones"
          style={{
            padding: "0.4rem 0.75rem",
            background: "var(--bg-subtle)",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            color: "var(--text)",
            textDecoration: "none",
            fontSize: "0.875rem",
            fontWeight: 500,
          }}
        >
          ← Back to zones
        </Link>
      </div>
      <h1 style={{ margin: "0 0 1.5rem", fontSize: "1.5rem", fontWeight: 700 }}>Add zone</h1>

      <form
        onSubmit={handleSubmit}
        style={{
          background: "var(--surface)",
          border: "1px solid var(--border)",
          borderRadius: "12px",
          padding: "1.5rem",
          width: "100%",
          maxWidth: "100%",
          boxSizing: "border-box",
          boxShadow: "var(--shadow)",
        }}
      >
        {error && <p style={{ color: "var(--danger)", marginBottom: "1rem" }}>{error}</p>}
        <label style={{ display: "block", marginBottom: "0.5rem", fontSize: "0.9rem", fontWeight: 500 }}>Name</label>
        <input
          value={form.name}
          onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          required
          style={inputStyle}
        />
        <label style={{ display: "block", marginBottom: "0.5rem", marginTop: "0.75rem", fontSize: "0.9rem", fontWeight: 500 }}>City</label>
        <input
          value={form.city}
          onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
          placeholder="e.g. Gweru"
          style={inputStyle}
        />
        <label style={{ display: "block", marginBottom: "0.5rem", marginTop: "0.75rem", fontSize: "0.9rem", fontWeight: 500 }}>Code</label>
        <input
          value={form.code}
          onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
          required
          placeholder="e.g. A1"
          style={inputStyle}
        />
        <label style={{ display: "block", marginBottom: "0.5rem", marginTop: "0.75rem", fontSize: "0.9rem", fontWeight: 500 }}>Rate per min</label>
        <input
          type="number"
          step="0.01"
          min="0"
          value={form.ratePerMin}
          onChange={(e) => setForm((f) => ({ ...f, ratePerMin: e.target.value }))}
          required
          style={inputStyle}
        />
        <label style={{ display: "block", marginBottom: "0.5rem", marginTop: "0.75rem", fontSize: "0.9rem", fontWeight: 500 }}>Capacity</label>
        <input
          type="number"
          min="0"
          value={form.capacity}
          onChange={(e) => setForm((f) => ({ ...f, capacity: e.target.value }))}
          required
          style={inputStyle}
        />
        <label style={{ display: "block", marginBottom: "0.5rem", marginTop: "0.75rem", fontSize: "0.9rem", fontWeight: 500 }}>Latitude (optional)</label>
        <input
          type="number"
          step="any"
          min="-90"
          max="90"
          placeholder="e.g. 52.52"
          value={form.latitude}
          onChange={(e) => setForm((f) => ({ ...f, latitude: e.target.value }))}
          style={inputStyle}
        />
        <label style={{ display: "block", marginBottom: "0.5rem", marginTop: "0.75rem", fontSize: "0.9rem", fontWeight: 500 }}>Longitude (optional)</label>
        <input
          type="number"
          step="any"
          min="-180"
          max="180"
          placeholder="e.g. 13.405"
          value={form.longitude}
          onChange={(e) => setForm((f) => ({ ...f, longitude: e.target.value }))}
          style={inputStyle}
        />
        <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginTop: "0.75rem", fontSize: "0.9rem", fontWeight: 500 }}>
          <input
            type="checkbox"
            checked={form.enabled}
            onChange={(e) => setForm((f) => ({ ...f, enabled: e.target.checked }))}
          />
          Zone enabled
        </label>
        <label style={{ display: "block", marginBottom: "0.5rem", marginTop: "0.75rem", fontSize: "0.9rem", fontWeight: 500 }}>Peak multiplier (optional)</label>
        <input
          type="number"
          step="0.1"
          min="1"
          max="10"
          placeholder="e.g. 1.5"
          value={form.peakMultiplier}
          onChange={(e) => setForm((f) => ({ ...f, peakMultiplier: e.target.value }))}
          style={inputStyle}
        />
        <label style={{ display: "block", marginBottom: "0.5rem", marginTop: "0.75rem", fontSize: "0.9rem", fontWeight: 500 }}>Availability override (optional)</label>
        <select
          value={form.availabilityOverride}
          onChange={(e) => setForm((f) => ({ ...f, availabilityOverride: e.target.value }))}
          style={inputStyle}
        >
          {AVAILABILITY_OVERRIDE_OPTIONS.map((o) => (
            <option key={o || "auto"} value={o}>{o || "Auto (from occupancy)"}</option>
          ))}
        </select>
        <div style={{ display: "flex", gap: "0.75rem", marginTop: "1.25rem" }}>
          <button type="submit" disabled={submitting} style={submitBtnStyle}>
            {submitting ? "Creating…" : "Create zone"}
          </button>
          <Link
            href="/dashboard/zones"
            style={{
              padding: "0.6rem 1rem",
              background: "var(--bg-subtle)",
              border: "1px solid var(--border)",
              borderRadius: "8px",
              color: "var(--text)",
              textDecoration: "none",
              fontWeight: 600,
              alignSelf: "center",
            }}
          >
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
