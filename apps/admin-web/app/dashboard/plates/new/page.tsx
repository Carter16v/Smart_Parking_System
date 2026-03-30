"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ApiError, api, type UserAdmin } from "@/lib/api";

const fieldStyle: React.CSSProperties = {
  height: "40px",
  padding: "0.55rem 0.75rem",
  border: "1px solid var(--border)",
  borderRadius: "10px",
  background: "white",
  color: "var(--text)",
  fontSize: "0.95rem",
  width: "100%",
  boxSizing: "border-box",
};

const labelStyle: React.CSSProperties = {
  fontSize: "0.875rem",
  color: "var(--text-secondary)",
  fontWeight: 600,
};

export default function NewPlatePage() {
  const router = useRouter();
  const [motorists, setMotorists] = useState<UserAdmin[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string>("");
  const [success, setSuccess] = useState<string>("");

  const [form, setForm] = useState({
    userId: "",
    plateNumber: "",
    make: "",
    model: "",
    color: "",
    year: "",
    vehicleType: "SEDAN",
  });

  const normalizedPlate = useMemo(() => form.plateNumber.trim().toUpperCase(), [form.plateNumber]);

  useEffect(() => {
    setLoading(true);
    api<UserAdmin[]>("/api/users")
      .then((users) => setMotorists(users.filter((u) => u.role?.code === "MOTORIST")))
      .catch(() => setMotorists([]))
      .finally(() => setLoading(false));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSuccess("");
    if (!normalizedPlate) {
      setError("Plate number is required.");
      return;
    }
    if (!form.make.trim() || !form.model.trim() || !form.color.trim()) {
      setError("Make, model and color are required.");
      return;
    }

    const yearValue = form.year.trim() ? Number.parseInt(form.year.trim(), 10) : undefined;
    if (form.year.trim() && Number.isNaN(yearValue)) {
      setError("Year must be a valid number.");
      return;
    }

    setSubmitting(true);
    try {
      await api("/api/vehicles", {
        method: "POST",
        body: JSON.stringify({
          userId: form.userId || undefined,
          plateNumber: normalizedPlate,
          make: form.make.trim(),
          model: form.model.trim(),
          color: form.color.trim(),
          year: yearValue ?? undefined,
          vehicleType: form.vehicleType,
        }),
      });
      setSuccess("Plate created successfully.");
      router.push(`/dashboard/plates/${encodeURIComponent(normalizedPlate)}`);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Failed to create plate.";
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      style={{
        padding: "2rem",
        width: "100%",
        maxWidth: 1280,
        margin: "0 auto",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "1rem", flexWrap: "wrap" }}>
        <div>
          <h1 style={{ margin: 0, fontSize: "1.6rem" }}>Add New Plate</h1>
          <p style={{ margin: "0.4rem 0 0 0", color: "var(--text-secondary)" }}>
            Create a new vehicle (plate) record in the system.
          </p>
        </div>
        <button
          onClick={() => router.back()}
          style={{
            padding: "0.55rem 0.9rem",
            border: "1px solid var(--border)",
            borderRadius: 10,
            background: "var(--surface)",
            cursor: "pointer",
            fontWeight: 600,
          }}
        >
          ← Back
        </button>
      </div>

      <div style={{ height: 16 }} />

      <form onSubmit={submit}>
        <div
          style={{
            border: "1px solid var(--border)",
            borderRadius: 14,
            background: "white",
            padding: "1.25rem",
            boxShadow: "var(--shadow)",
          }}
        >
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "1rem" }}>
            <label style={{ display: "grid", gap: "0.45rem" }}>
              <span style={labelStyle}>Motorist owner (optional)</span>
              <select
                value={form.userId}
                onChange={(e) => setForm((f) => ({ ...f, userId: e.target.value }))}
                style={fieldStyle}
                disabled={loading || submitting}
              >
                <option value="">{loading ? "Loading motorists…" : "No owner (unassigned)"}</option>
                {motorists.map((m) => (
                  <option key={m.id} value={m.id}>
                    {(m.name ? `${m.name} — ` : "") + m.email}
                  </option>
                ))}
              </select>
            </label>

            <label style={{ display: "grid", gap: "0.45rem" }}>
              <span style={labelStyle}>Plate number *</span>
              <input
                value={form.plateNumber}
                onChange={(e) => setForm((f) => ({ ...f, plateNumber: e.target.value.toUpperCase() }))}
                style={fieldStyle}
                placeholder="e.g. ABC123"
                required
                disabled={submitting}
              />
            </label>

            <label style={{ display: "grid", gap: "0.45rem" }}>
              <span style={labelStyle}>Make *</span>
              <input
                value={form.make}
                onChange={(e) => setForm((f) => ({ ...f, make: e.target.value }))}
                style={fieldStyle}
                placeholder="e.g. Toyota"
                required
                disabled={submitting}
              />
            </label>

            <label style={{ display: "grid", gap: "0.45rem" }}>
              <span style={labelStyle}>Model *</span>
              <input
                value={form.model}
                onChange={(e) => setForm((f) => ({ ...f, model: e.target.value }))}
                style={fieldStyle}
                placeholder="e.g. Corolla"
                required
                disabled={submitting}
              />
            </label>

            <label style={{ display: "grid", gap: "0.45rem" }}>
              <span style={labelStyle}>Color *</span>
              <input
                value={form.color}
                onChange={(e) => setForm((f) => ({ ...f, color: e.target.value }))}
                style={fieldStyle}
                placeholder="e.g. White"
                required
                disabled={submitting}
              />
            </label>

            <label style={{ display: "grid", gap: "0.45rem" }}>
              <span style={labelStyle}>Year (optional)</span>
              <input
                value={form.year}
                onChange={(e) => setForm((f) => ({ ...f, year: e.target.value }))}
                style={fieldStyle}
                placeholder="e.g. 2019"
                inputMode="numeric"
                disabled={submitting}
              />
            </label>

            <label style={{ display: "grid", gap: "0.45rem" }}>
              <span style={labelStyle}>Vehicle type *</span>
              <select
                value={form.vehicleType}
                onChange={(e) => setForm((f) => ({ ...f, vehicleType: e.target.value }))}
                style={fieldStyle}
                disabled={submitting}
              >
                <option value="SEDAN">Sedan</option>
                <option value="SUV">SUV</option>
                <option value="TRUCK">Truck</option>
                <option value="BUS">Bus</option>
                <option value="MOTORCYCLE">Motorcycle</option>
              </select>
            </label>
          </div>

          {error ? (
            <p style={{ margin: "1rem 0 0 0", color: "var(--danger)", fontWeight: 600 }}>{error}</p>
          ) : null}
          {success ? (
            <p style={{ margin: "1rem 0 0 0", color: "var(--success)", fontWeight: 600 }}>{success}</p>
          ) : null}

          <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.75rem", marginTop: "1.25rem" }}>
            <button
              type="button"
              onClick={() => router.push("/dashboard/plates")}
              style={{
                padding: "0.65rem 1rem",
                border: "1px solid var(--border)",
                borderRadius: 10,
                background: "white",
                cursor: "pointer",
                fontWeight: 600,
              }}
              disabled={submitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              style={{
                padding: "0.65rem 1rem",
                border: "none",
                borderRadius: 10,
                background: "var(--accent)",
                color: "white",
                cursor: "pointer",
                fontWeight: 700,
              }}
              disabled={submitting}
            >
              {submitting ? "Creating…" : "Create plate"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

