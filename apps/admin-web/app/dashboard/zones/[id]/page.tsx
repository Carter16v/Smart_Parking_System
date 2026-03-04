"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { api, type Zone } from "@/lib/api";

export default function ZoneDetailsPage() {
  const params = useParams();
  const router = useRouter();
  const zoneId = params.id as string;
  
  const [zone, setZone] = useState<Zone | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Calculate availability based on capacity and active sessions
  const calculateAvailability = () => {
    if (!zone?.capacity) return "Unknown";
    const activeSessions = zone.activeSessions ?? 0;
    const availableSlots = zone.capacity - activeSessions;
    const occupancyRate = (activeSessions / zone.capacity) * 100;
    
    if (occupancyRate >= 100) return "Full";
    if (occupancyRate >= 90) return "Almost Full";
    if (occupancyRate >= 70) return "Limited";
    return "Available";
  };

  const availability = zone?.availability || calculateAvailability();

  useEffect(() => {
    if (!zoneId) return;
    
    api<Zone>(`/api/zones/${zoneId}`)
      .then(setZone)
      .catch((err) => {
        console.error("Failed to load zone details:", err);
        setError("Zone not found");
      })
      .finally(() => setLoading(false));
  }, [zoneId]);

  if (loading) {
    return (
      <div style={{ padding: "2rem" }}>
        <p style={{ color: "var(--text-muted)" }}>Loading zone details…</p>
      </div>
    );
  }

  if (error || !zone) {
    return (
      <div style={{ padding: "2rem" }}>
        <button
          onClick={() => router.back()}
          style={{
            marginBottom: "1rem",
            padding: "0.5rem 1rem",
            background: "var(--surface)",
            border: "1px solid var(--border)",
            borderRadius: "6px",
            cursor: "pointer",
          }}
        >
          ← Back
        </button>
        <p style={{ color: "var(--danger)" }}>{error || "Zone not found"}</p>
      </div>
    );
  }

  return (
    <div style={{ minHeight: "100vh", background: "white" }}>
      <div style={{ margin: "0 auto", padding: "2rem" }}>
        {/* Enhanced Header */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: "2rem",
            flexWrap: "wrap",
            gap: "1rem",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
            <button
              onClick={() => router.back()}
              style={{
                padding: "0.75rem 1.25rem",
                background: "#f8fafc",
                border: "1px solid #e2e8f0",
                borderRadius: "12px",
                color: "#475569",
                cursor: "pointer",
                fontWeight: 600,
                transition: "all 0.3s ease",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = "#f1f5f9";
                e.currentTarget.style.transform = "translateX(-2px)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = "#f8fafc";
                e.currentTarget.style.transform = "translateX(0)";
              }}
            >
              ← Back
            </button>
            <div>
              <h1 style={{ 
                margin: 0, 
                fontSize: "2rem", 
                fontWeight: 700,
                color: "#1e293b"
              }}>
                Zone Details
              </h1>
              <p style={{ 
                margin: "0.25rem 0 0 0", 
                fontSize: "1.25rem", 
                color: "#64748b",
                fontWeight: 500
              }}>
                {zone.code}
              </p>
            </div>
          </div>
          
          {/* Status Badge */}
          <div
            style={{
              padding: "0.75rem 1.5rem",
              background: zone.enabled !== false 
                ? "#f0fdf4" 
                : "#fef2f2", 
              border: `1px solid ${zone.enabled !== false 
                ? "#bbf7d0" 
                : "#fecaca"}`,
              borderRadius: "50px",
              color: zone.enabled !== false ? "#166534" : "#991b1b",
              fontWeight: 600,
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
            }}
          >
            <div
              style={{
                width: "8px",
                height: "8px",
                borderRadius: "50%",
                background: zone.enabled !== false ? "#16a34a" : "#dc2626",
              }}
            />
            {zone.enabled !== false ? "Enabled" : "Disabled"}
          </div>
        </div>

        {/* Zone Information Card */}
        <div
          style={{
            background: "linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%)",
            padding: "2rem",
            borderRadius: "12px",
            border: "1px solid #e2e8f0",
            marginBottom: "2rem",
            boxShadow: "0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)",
          }}
        >
          <h2 style={{ margin: "0 0 1.5rem 0", fontSize: "1.125rem", color: "#1e293b" }}>
            📍 Zone Information
          </h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))", gap: "1.5rem" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Zone Code</span>
                <span style={{ fontWeight: 600, color: "#1e293b" }}>{zone.code}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Name</span>
                <span style={{ fontWeight: 600, color: "1e293b" }}>{zone.name}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Rate per Minute</span>
                <span style={{ fontWeight: 600, color: "#1e293b" }}>${zone.ratePerMin}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Capacity</span>
                <span style={{ fontWeight: 600, color: "1e293b" }}>{zone.capacity}</span>
              </div>
            </div>
            
            <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Peak Multiplier</span>
                <span style={{ fontWeight: 600, color: "1e293b" }}>
                  {zone.peakMultiplier ? zone.peakMultiplier : "—"}
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Created</span>
                <span style={{ fontWeight: 600, color: "1e293b" }}>
                  {new Date(zone.createdAt).toLocaleDateString()}
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Last Updated</span>
                <span style={{ fontWeight: 600, color: "#1e293b" }}>
                  {new Date(zone.updatedAt).toLocaleDateString()}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Status & Availability Card */}
        <div
          style={{
            background: "linear-gradient(135deg, #fef2f2 0%, #fee2e2 100%)",
            padding: "2rem",
            borderRadius: "12px",
            border: "1px solid #fecaca",
            marginBottom: "2rem",
            boxShadow: "0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)",
          }}
        >
          <h2 style={{ margin: "0 0 1.5rem 0", fontSize: "1.125rem", color: "#991b1b" }}>
            📊 Status & Availability
          </h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))", gap: "1.5rem" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Status</span>
                <span style={{ 
                  fontWeight: 600, 
                  color: zone.enabled !== false ? "#16a34a" : "#dc2626" 
                }}>
                  {zone.enabled !== false ? "Enabled" : "Disabled"}
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Availability</span>
                <span style={{ 
                  fontWeight: 600, 
                  color: availability === "Available" 
                    ? "#16a34a" 
                    : availability === "Limited" 
                      ? "#f59e0b" 
                      : availability === "Almost Full" 
                        ? "#b45309" 
                        : availability === "Full"
                          ? "#dc2626"
                          : "#64748b",
                  display: "inline-block",
                  padding: "0.25rem 0.75rem",
                  borderRadius: "20px",
                  fontSize: "0.75rem",
                  background: availability === "Available" 
                    ? "#dcfce7" 
                    : availability === "Limited" 
                      ? "#fef3c7" 
                      : availability === "Almost Full" 
                        ? "#fef3c7" 
                        : availability === "Full"
                          ? "#fee2e2"
                          : "#f1f5f9",
                }}>
                  {availability}
                </span>
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Active Sessions</span>
                <span style={{ fontWeight: 600, color: "#1e293b" }}>
                  {zone.activeSessions ?? 0}
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Available Slots</span>
                <span style={{ fontWeight: 600, color: "#1e293b" }}>
                  {zone.capacity ? Math.max(0, zone.capacity - (zone.activeSessions ?? 0)) : 0}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Location Card */}
        {(zone.latitude || zone.longitude) && (
          <div
            style={{
              background: "linear-gradient(135deg, #f0f9ff 0%, #e0f2fe 100%)",
              padding: "2rem",
              borderRadius: "12px",
              border: "1px solid #bae6fd",
              marginBottom: "2rem",
              boxShadow: "0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)",
            }}
          >
            <h2 style={{ margin: "0 0 1.5rem 0", fontSize: "1.125rem", color: "#075985" }}>
              📍 Location Information
            </h2>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Latitude</span>
                <span style={{ fontWeight: 600, color: "#1e293b" }}>
                  {zone.latitude ?? "—"}
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Longitude</span>
                <span style={{ fontWeight: 600, color: "#1e293b" }}>
                  {zone.longitude ?? "—"}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Quick Actions */}
        <div
          style={{
            background: "#f8fafc",
            border: "1px solid #e2e8f0",
            borderRadius: "12px",
            padding: "1.5rem",
            boxShadow: "0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)",
          }}
        >
          <h2 style={{ margin: "0 0 1rem 0", fontSize: "1.125rem", color: "#1e293b" }}>
            ⚡ Quick Actions
          </h2>
          <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap" }}>
            <button
              onClick={() => router.push(`/dashboard/zones/${zone.id}/edit`)}
              style={{
                padding: "0.75rem 1.5rem",
                background: "#3b82f6",
                color: "white",
                border: "none",
                borderRadius: "8px",
                fontWeight: 600,
                cursor: "pointer",
                transition: "all 0.2s ease",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.opacity = "0.9";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.opacity = "1";
              }}
            >
              Edit Zone
            </button>
            <button
              onClick={() => {
                if (confirm("Delete this zone? Sessions in this zone may be affected.")) {
                  api(`/api/zones/${zone.id}`, { method: "DELETE" })
                    .then(() => router.push("/dashboard/zones"))
                    .catch(() => setError("Failed to delete zone"));
                }
              }}
              style={{
                padding: "0.75rem 1.5rem",
                background: "#ef4444",
                color: "white",
                border: "none",
                borderRadius: "8px",
                fontWeight: 600,
                cursor: "pointer",
                transition: "all 0.2s ease",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.opacity = "0.9";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.opacity = "1";
              }}
            >
              Delete Zone
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
