"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { api, ApiError, getToken, type BannerAd } from "@/lib/api";

type BannerForm = {
  title: string;
  imageUrl: string;
  targetUrl: string;
  active: boolean;
  displayOrder: number;
  startsAt: string;
  endsAt: string;
};

const emptyForm: BannerForm = {
  title: "",
  imageUrl: "",
  targetUrl: "",
  active: true,
  displayOrder: 0,
  startsAt: "",
  endsAt: "",
};

export default function BannersPage() {
  const [items, setItems] = useState<BannerAd[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<BannerForm>(emptyForm);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const rows = await api<BannerAd[]>("/api/banners?includeAll=true");
      setItems(rows);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load banners");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  function startEdit(item: BannerAd) {
    setEditingId(item.id);
    setForm({
      title: item.title ?? "",
      imageUrl: item.imageUrl,
      targetUrl: item.targetUrl ?? "",
      active: item.active,
      displayOrder: item.displayOrder ?? 0,
      startsAt: toLocalDateTimeInputValue(item.startsAt),
      endsAt: toLocalDateTimeInputValue(item.endsAt),
    });
  }

  function resetForm() {
    setEditingId(null);
    setForm(emptyForm);
  }

  async function save() {
    if (!form.imageUrl.trim()) {
      setError("Image URL is required.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const body = {
        title: form.title.trim() || null,
        imageUrl: form.imageUrl.trim(),
        targetUrl: form.targetUrl.trim() || null,
        active: form.active,
        displayOrder: Number.isFinite(form.displayOrder) ? form.displayOrder : 0,
        startsAt: toIsoOrNull(form.startsAt),
        endsAt: toIsoOrNull(form.endsAt),
      };
      if (editingId) {
        await api(`/api/banners/${editingId}`, {
          method: "PATCH",
          body: JSON.stringify(body),
        });
      } else {
        await api(`/api/banners`, {
          method: "POST",
          body: JSON.stringify(body),
        });
      }
      resetForm();
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save banner");
    } finally {
      setSaving(false);
    }
  }

  async function remove(id: string) {
    if (!confirm("Delete this banner?")) return;
    setError("");
    try {
      await api(`/api/banners/${id}`, { method: "DELETE" });
      if (editingId == id) resetForm();
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to delete banner");
    }
  }

  async function uploadLocalImage(file: File) {
    setUploading(true);
    setError("");
    try {
      const token = getToken();
      const base = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`${base}/api/banners/upload`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new ApiError(res.status, (data?.error as string) ?? "Failed to upload image");
      const imageUrl = (data?.imageUrl ?? "").toString();
      if (!imageUrl) throw new Error("Upload succeeded but image URL missing");
      setForm((f) => ({ ...f, imageUrl }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to upload image");
    } finally {
      setUploading(false);
    }
  }

  const activeCount = useMemo(() => items.filter((b) => b.active).length, [items]);
  const scheduledCount = useMemo(
    () => items.filter((b) => Boolean(b.startsAt) || Boolean(b.endsAt)).length,
    [items]
  );
  const alwaysOnCount = useMemo(
    () => items.filter((b) => !b.startsAt && !b.endsAt).length,
    [items]
  );

  return (
    <div>
      <div
        style={{
          border: "1px solid var(--border)",
          borderRadius: "14px",
          background:
            "radial-gradient(circle at 0 0, rgba(56,189,248,0.15), transparent 55%), var(--surface)",
          padding: "1rem 1.1rem",
          marginBottom: "1rem",
          boxShadow: "var(--shadow)",
        }}
      >
        <h1 style={{ margin: "0 0 0.35rem", fontSize: "1.5rem", fontWeight: 700 }}>App Banners</h1>
        <p style={{ margin: 0, color: "var(--text-muted)" }}>
          Manage promotional banners shown to motorists above the welcome card.
        </p>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
          gap: "0.7rem",
          marginBottom: "1rem",
        }}
      >
        <SmallStat title="Total banners" value={items.length} />
        <SmallStat title="Active" value={activeCount} />
        <SmallStat title="Scheduled" value={scheduledCount} />
        <SmallStat title="Always on" value={alwaysOnCount} />
      </div>

      {error && <p style={{ color: "var(--danger)", marginBottom: "1rem" }}>{error}</p>}

      <div
        style={{
          border: "1px solid var(--border)",
          borderRadius: "12px",
          padding: "1rem",
          background: "var(--surface)",
          marginBottom: "1rem",
          boxShadow: "var(--shadow)",
        }}
      >
        <h2 style={{ margin: "0 0 0.25rem", fontSize: "1.08rem" }}>
          {editingId ? "Edit banner" : "Add banner"}
        </h2>
        <p style={{ margin: "0 0 0.8rem", color: "var(--text-muted)", fontSize: "0.88rem" }}>
          Configure image, schedule, placement order, and destination URL.
        </p>
        <div style={{ display: "grid", gap: "0.7rem", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))" }}>
          <label style={fieldStyle}>
            <span style={labelStyle}>Title (optional)</span>
            <input
              placeholder="Banner title"
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              style={inputStyle}
            />
          </label>
          <label style={fieldStyle}>
            <span style={labelStyle}>Image URL</span>
            <input
              placeholder="https://..."
              value={form.imageUrl}
              onChange={(e) => setForm((f) => ({ ...f, imageUrl: e.target.value }))}
              style={inputStyle}
            />
          </label>
          <label style={fieldStyle}>
            <span style={labelStyle}>Upload image</span>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void uploadLocalImage(file);
                e.currentTarget.value = "";
              }}
              style={inputStyle}
            />
          </label>
          <label style={fieldStyle}>
            <span style={labelStyle}>Target URL (optional)</span>
            <input
              placeholder="https://destination..."
              value={form.targetUrl}
              onChange={(e) => setForm((f) => ({ ...f, targetUrl: e.target.value }))}
              style={inputStyle}
            />
          </label>
          <label style={fieldStyle}>
            <span style={labelStyle}>Display order</span>
            <input
              type="number"
              placeholder="0"
              value={form.displayOrder}
              onChange={(e) => setForm((f) => ({ ...f, displayOrder: Number(e.target.value || "0") }))}
              style={inputStyle}
            />
          </label>
          <label style={fieldStyle}>
            <span style={labelStyle}>Start date/time</span>
            <input
              type="datetime-local"
              value={form.startsAt}
              onChange={(e) => setForm((f) => ({ ...f, startsAt: e.target.value }))}
              style={inputStyle}
            />
          </label>
          <label style={fieldStyle}>
            <span style={labelStyle}>End date/time</span>
            <input
              type="datetime-local"
              value={form.endsAt}
              onChange={(e) => setForm((f) => ({ ...f, endsAt: e.target.value }))}
              style={inputStyle}
            />
          </label>
          <label style={{ ...fieldStyle, justifyContent: "flex-end" }}>
            <span style={labelStyle}>Status</span>
            <span style={{ display: "flex", alignItems: "center", gap: "0.5rem", color: "var(--text)" }}>
            <input
              type="checkbox"
              checked={form.active}
              onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))}
            />
            Active
            </span>
          </label>
        </div>
        <div style={{ marginTop: "0.8rem", display: "flex", gap: "0.6rem" }}>
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving || uploading}
            style={{
              ...primaryBtnStyle,
              opacity: saving || uploading ? 0.65 : 1,
              cursor: saving || uploading ? "not-allowed" : "pointer",
            }}
          >
            {saving ? "Saving..." : editingId ? "Update banner" : "Add banner"}
          </button>
          {uploading && <span style={{ color: "var(--text-muted)" }}>Uploading image...</span>}
          {editingId && (
            <button type="button" onClick={resetForm} style={secondaryBtnStyle}>
              Cancel edit
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <p style={{ color: "var(--text-muted)" }}>Loading banners...</p>
      ) : items.length === 0 ? (
        <p style={{ color: "var(--text-muted)" }}>No banners yet.</p>
      ) : (
        <div style={{ border: "1px solid var(--border)", borderRadius: "10px", overflow: "auto", boxShadow: "var(--shadow)" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: "760px" }}>
            <thead>
              <tr style={{ background: "var(--surface)" }}>
                <th style={thStyle}>Preview</th>
                <th style={thStyle}>Title</th>
                <th style={thStyle}>Image URL</th>
                <th style={thStyle}>Order</th>
                <th style={thStyle}>Active</th>
                <th style={thStyle}>Schedule</th>
                <th style={thStyle}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map((b) => (
                <tr key={b.id} style={{ borderTop: "1px solid var(--border)" }}>
                  <td style={tdStyle}>
                    <img
                      src={b.imageUrl}
                      alt={b.title ?? "banner"}
                      style={{ width: 120, height: 56, objectFit: "cover", borderRadius: 8, border: "1px solid var(--border)" }}
                    />
                  </td>
                  <td style={tdStyle}>{b.title ?? "—"}</td>
                  <td style={tdStyle}>
                    <a href={b.imageUrl} target="_blank" rel="noreferrer">{b.imageUrl}</a>
                  </td>
                  <td style={tdStyle}>{b.displayOrder}</td>
                  <td style={tdStyle}>{b.active ? "Yes" : "No"}</td>
                  <td style={tdStyle}>
                    {b.startsAt || b.endsAt
                      ? `${b.startsAt ? formatDateTime(b.startsAt) : "Any"} → ${b.endsAt ? formatDateTime(b.endsAt) : "Any"}`
                      : "Always"}
                  </td>
                  <td style={tdStyle}>
                    <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                      <button
                        type="button"
                        onClick={() => startEdit(b)}
                        style={iconBtnStyle}
                        title="Edit banner"
                        aria-label="Edit banner"
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M12 20h9" />
                          <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        onClick={() => void remove(b.id)}
                        style={dangerIconBtnStyle}
                        title="Delete banner"
                        aria-label="Delete banner"
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M3 6h18" />
                          <path d="M8 6V4h8v2" />
                          <path d="M19 6l-1 14H6L5 6" />
                          <path d="M10 11v6" />
                          <path d="M14 11v6" />
                        </svg>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

const inputStyle: CSSProperties = {
  padding: "0.55rem 0.7rem",
  border: "1px solid var(--border)",
  borderRadius: "8px",
  background: "var(--surface)",
  color: "var(--text)",
};

const labelStyle: CSSProperties = {
  fontSize: "0.82rem",
  fontWeight: 600,
  color: "var(--text-secondary)",
};

const fieldStyle: CSSProperties = {
  display: "grid",
  gap: "0.38rem",
};

const secondaryBtnStyle: CSSProperties = {
  minHeight: 34,
  padding: "0.45rem 0.85rem",
  border: "1px solid var(--border)",
  borderRadius: "10px",
  background: "var(--surface)",
  color: "var(--text)",
  fontWeight: 600,
  fontSize: "0.84rem",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  cursor: "pointer",
};

const dangerBtnStyle: CSSProperties = {
  ...secondaryBtnStyle,
  color: "var(--danger)",
  borderColor: "var(--danger)",
  background: "linear-gradient(180deg, #fff1f2 0%, #ffe4e6 100%)",
};

const primaryBtnStyle: CSSProperties = {
  minHeight: 36,
  padding: "0.5rem 0.95rem",
  borderRadius: "10px",
  border: "1px solid #0284c7",
  background: "linear-gradient(180deg, #38bdf8 0%, #0ea5e9 55%, #0284c7 100%)",
  color: "white",
  fontWeight: 700,
  fontSize: "0.86rem",
  letterSpacing: "0.01em",
  boxShadow: "0 8px 16px rgba(2, 132, 199, 0.22)",
};

const iconBtnStyle: CSSProperties = {
  width: 32,
  height: 32,
  borderRadius: 8,
  border: "1px solid var(--border)",
  background: "var(--surface)",
  color: "var(--text-secondary)",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  cursor: "pointer",
};

const dangerIconBtnStyle: CSSProperties = {
  ...iconBtnStyle,
  color: "var(--danger)",
  borderColor: "var(--danger)",
  background: "linear-gradient(180deg, #fff1f2 0%, #ffe4e6 100%)",
};

const thStyle: CSSProperties = { textAlign: "left", padding: "0.75rem 1rem", fontSize: "0.9rem" };
const tdStyle: CSSProperties = { padding: "0.75rem 1rem", verticalAlign: "middle" };

function SmallStat({ title, value }: { title: string; value: number }) {
  return (
    <div
      style={{
        border: "1px solid var(--border)",
        borderRadius: "12px",
        background: "var(--surface)",
        padding: "0.8rem 0.9rem",
        boxShadow: "var(--shadow)",
      }}
    >
      <div style={{ fontSize: "0.75rem", textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--text-muted)" }}>
        {title}
      </div>
      <div style={{ marginTop: "0.3rem", fontSize: "1.25rem", fontWeight: 700, color: "var(--text)" }}>
        {value}
      </div>
    </div>
  );
}

function toIsoOrNull(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const dt = new Date(trimmed);
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toISOString();
}

function toLocalDateTimeInputValue(value: string | null): string {
  if (!value) return "";
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return "";
  const year = dt.getFullYear();
  const month = String(dt.getMonth() + 1).padStart(2, "0");
  const day = String(dt.getDate()).padStart(2, "0");
  const hour = String(dt.getHours()).padStart(2, "0");
  const minute = String(dt.getMinutes()).padStart(2, "0");
  return `${year}-${month}-${day}T${hour}:${minute}`;
}

function formatDateTime(value: string): string {
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return value;
  return dt.toLocaleString();
}
