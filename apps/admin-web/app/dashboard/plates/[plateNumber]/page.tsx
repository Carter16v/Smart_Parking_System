"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { api, type VehicleDetails } from "@/lib/api";

const thStyle: React.CSSProperties = {
  padding: "0.75rem 1rem",
  textAlign: "left",
  fontSize: "0.8125rem",
  fontWeight: 600,
  color: "var(--text-secondary)",
  textTransform: "uppercase",
  letterSpacing: "0.04em",
  borderBottom: "1px solid var(--border)",
};

const tdStyle: React.CSSProperties = {
  padding: "0.75rem 1rem",
  fontSize: "0.9375rem",
  borderBottom: "1px solid var(--border)",
};

function statusColor(status: string | null): string {
  if (!status) return "var(--text-muted)";
  const colors: Record<string, string> = {
    ACTIVE: "var(--accent)",
    PAID: "var(--success)",
    ENDED: "var(--text-muted)",
    OVERDUE: "#f59e0b",
    VIOLATION: "var(--danger)",
  };
  return colors[status] ?? "var(--text-muted)";
}

function riskLevelColor(riskLevel: string): string {
  const colors: Record<string, string> = {
    LOW: "var(--success)",
    MEDIUM: "#f59e0b",
    HIGH: "var(--danger)",
  };
  return colors[riskLevel] ?? "var(--text-muted)";
}

function complianceScoreColor(score: number): string {
  if (score >= 80) return "var(--success)";
  if (score >= 60) return "#f59e0b";
  return "var(--danger)";
}

export default function PlateDetailsPage() {
  const params = useParams();
  const router = useRouter();
  const plateNumber = params.plateNumber as string;
  
  const [plateDetails, setPlateDetails] = useState<VehicleDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<string>("vehicle");

  // Tab configuration with icons and colors
  const tabs = [
    { 
      id: "vehicle", 
      label: "Vehicle Information", 
      icon: "🚗",
      color: "#3b82f6"
    },
    { 
      id: "owner", 
      label: "Owner Information", 
      icon: "👤",
      color: "#10b981"
    },
    { 
      id: "risk", 
      label: "Risk & Compliance", 
      icon: "📊",
      color: "#f59e0b"
    },
    { 
      id: "financial", 
      label: "Financial Summary", 
      icon: "💰",
      color: "#8b5cf6"
    },
  ];

  useEffect(() => {
    if (!plateNumber) return;
    
    api<VehicleDetails>(`/api/plates/${encodeURIComponent(plateNumber)}`)
      .then(setPlateDetails)
      .catch((err) => {
        console.error("Failed to load plate details:", err);
        setError("Plate not found");
      })
      .finally(() => setLoading(false));
  }, [plateNumber]);

  if (loading) {
    return (
      <div>
        <p style={{ color: "var(--text-muted)" }}>Loading plate details…</p>
      </div>
    );
  }

  if (error || !plateDetails) {
    return (
      <div>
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
        <p style={{ color: "var(--danger)" }}>{error || "Plate not found"}</p>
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
                Plate Details
              </h1>
              <p style={{ 
                margin: "0.25rem 0 0 0", 
                fontSize: "1.25rem", 
                color: "#64748b",
                fontWeight: 500
              }}>
                {plateDetails.plateNumber}
              </p>
            </div>
          </div>
          
          {/* Status Badge */}
          <div
            style={{
              padding: "0.75rem 1.5rem",
              background: plateDetails.user.suspended 
                ? "#fef2f2" 
                : "#f0fdf4",
              border: `1px solid ${plateDetails.user.suspended 
                ? "#fecaca" 
                : "#bbf7d0"}`,
              borderRadius: "50px",
              color: plateDetails.user.suspended ? "#991b1b" : "#166534",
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
                background: plateDetails.user.suspended ? "#dc2626" : "#16a34a",
              }}
            />
            {plateDetails.user.suspended ? "Suspended" : "Active"}
          </div>
        </div>

      {/* Enhanced Tab Navigation */}
        <div
          style={{
            background: "#f8fafc",
            border: "1px solid #e2e8f0",
            borderRadius: "16px",
            padding: "0.5rem",
            marginBottom: "2rem",
            boxShadow: "0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)",
          }}
        >
          <div
            style={{
              display: "flex",
              gap: "0.5rem",
            }}
          >
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                style={{
                  flex: 1,
                  padding: "1rem 1.5rem",
                  background: activeTab === tab.id ? tab.color : "transparent",
                  color: activeTab === tab.id ? "white" : "#64748b",
                  border: "none",
                  fontSize: "0.9375rem",
                  fontWeight: 600,
                  cursor: "pointer",
                  transition: "all 0.3s ease",
                  borderRadius: "12px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "0.5rem",
                }}
                onMouseEnter={(e) => {
                  if (activeTab !== tab.id) {
                    e.currentTarget.style.background = "rgba(100, 116, 139, 0.1)";
                    e.currentTarget.style.transform = "translateY(-2px)";
                  }
                }}
                onMouseLeave={(e) => {
                  if (activeTab !== tab.id) {
                    e.currentTarget.style.background = "transparent";
                    e.currentTarget.style.transform = "translateY(0)";
                  }
                }}
              >
                <span style={{ fontSize: "1.25rem" }}>{tab.icon}</span>
                <span>{tab.label}</span>
              </button>
            ))}
          </div>

          {/* Tab Content */}
          <div style={{ padding: "2rem", marginTop: "0.5rem" }}>
          {activeTab === "vehicle" && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "1.5rem" }}>
              <div style={{ 
                background: "linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%)", 
                padding: "1.5rem", 
                borderRadius: "12px", 
                border: "1px solid #e2e8f0" 
              }}>
                <h3 style={{ margin: "0 0 1rem 0", color: "#475569", fontSize: "0.875rem", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                  Vehicle Details
                </h3>
                <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Plate Number</span>
                    <span style={{ fontWeight: 700, color: "#1e293b", fontSize: "1rem" }}>{plateDetails.plateNumber}</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Make</span>
                    <span style={{ fontWeight: 600, color: "#1e293b" }}>{plateDetails.vehicle.make}</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Model</span>
                    <span style={{ fontWeight: 600, color: "#1e293b" }}>{plateDetails.vehicle.model}</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Color</span>
                    <span style={{ fontWeight: 600, color: "#1e293b" }}>{plateDetails.vehicle.color}</span>
                  </div>
                </div>
              </div>
              
              <div style={{ 
                background: "linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%)", 
                padding: "1.5rem", 
                borderRadius: "12px", 
                border: "1px solid #e2e8f0" 
              }}>
                <h3 style={{ margin: "0 0 1rem 0", color: "#475569", fontSize: "0.875rem", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                  Specifications
                </h3>
                <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Year</span>
                    <span style={{ fontWeight: 600, color: "#1e293b" }}>{plateDetails.vehicle.year || "—"}</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Type</span>
                    <span style={{ 
                      fontWeight: 600, 
                      background: "#3b82f6",
                      color: "white",
                      padding: "0.25rem 0.75rem",
                      borderRadius: "20px",
                      fontSize: "0.75rem"
                    }}>
                      {plateDetails.vehicle.vehicleType}
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Insurance Verified</span>
                    <span style={{ 
                      fontWeight: 600, 
                      color: plateDetails.vehicle.insuranceVerified ? "#22c55e" : "#ef4444",
                      display: "flex",
                      alignItems: "center",
                      gap: "0.25rem"
                    }}>
                      {plateDetails.vehicle.insuranceVerified ? "✓" : "✗"} {plateDetails.vehicle.insuranceVerified ? "Yes" : "No"}
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Fleet ID</span>
                    <span style={{ fontWeight: 600, color: "#1e293b" }}>
                      {plateDetails.vehicle.corporateFleetId || "—"}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === "owner" && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "1.5rem" }}>
              <div style={{ 
                background: "linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%)", 
                padding: "1.5rem", 
                borderRadius: "12px", 
                border: "1px solid #bbf7d0" 
              }}>
                <h3 style={{ margin: "0 0 1rem 0", color: "#166534", fontSize: "0.875rem", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                  Contact Information
                </h3>
                <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Name</span>
                    <span style={{ fontWeight: 600, color: "#1e293b" }}>{plateDetails.user.name || "—"}</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Email</span>
                    <span style={{ fontWeight: 600, color: "#1e293b", fontSize: "0.875rem" }}>{plateDetails.user.email}</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Phone</span>
                    <span style={{ fontWeight: 600, color: "#1e293b" }}>{plateDetails.user.phone || "—"}</span>
                  </div>
                </div>
              </div>
              
              <div style={{ 
                background: "linear-gradient(135deg, #fefce8 0%, #fef3c7 100%)", 
                padding: "1.5rem", 
                borderRadius: "12px", 
                border: "1px solid #fde68a" 
              }}>
                <h3 style={{ margin: "0 0 1rem 0", color: "#92400e", fontSize: "0.875rem", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                  Account Status
                </h3>
                <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Status</span>
                    <span style={{ 
                      fontWeight: 600, 
                      color: plateDetails.user.suspended ? "#dc2626" : "#16a34a",
                      display: "flex",
                      alignItems: "center",
                      gap: "0.25rem"
                    }}>
                      <div
                        style={{
                          width: "8px",
                          height: "8px",
                          borderRadius: "50%",
                          background: plateDetails.user.suspended ? "#dc2626" : "#16a34a",
                        }}
                      />
                      {plateDetails.user.suspended ? "Suspended" : "Active"}
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Member Since</span>
                    <span style={{ fontWeight: 600, color: "#1e293b" }}>
                      {new Date(plateDetails.user.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Last Login</span>
                    <span style={{ fontWeight: 600, color: "#1e293b" }}>
                      {plateDetails.vehicle.lastLoginAt 
                        ? new Date(plateDetails.vehicle.lastLoginAt).toLocaleDateString() 
                        : "Never"}
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Device Used</span>
                    <span style={{ fontWeight: 600, color: "#1e293b" }}>
                      {plateDetails.vehicle.deviceLastUsed 
                        ? new Date(plateDetails.vehicle.deviceLastUsed).toLocaleDateString() 
                        : "Never"}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === "risk" && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "1.5rem" }}>
              <div style={{ 
                background: "linear-gradient(135deg, #fef2f2 0%, #fee2e2 100%)", 
                padding: "1.5rem", 
                borderRadius: "12px", 
                border: "1px solid #fecaca" 
              }}>
                <h3 style={{ margin: "0 0 1rem 0", color: "#991b1b", fontSize: "0.875rem", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                  Risk Assessment
                </h3>
                <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Compliance Score</span>
                    <span style={{ 
                      fontWeight: 700, 
                      color: complianceScoreColor(plateDetails.vehicle.complianceScore),
                      fontSize: "1.125rem"
                    }}>
                      {plateDetails.vehicle.complianceScore}%
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Risk Level</span>
                    <span style={{ 
                      fontWeight: 600, 
                      color: riskLevelColor(plateDetails.vehicle.riskLevel),
                      background: `${riskLevelColor(plateDetails.vehicle.riskLevel)}20`,
                      padding: "0.25rem 0.75rem",
                      borderRadius: "20px",
                      fontSize: "0.75rem"
                    }}>
                      {plateDetails.vehicle.riskLevel}
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Repeat Offender</span>
                    <span style={{ 
                      fontWeight: 600, 
                      color: plateDetails.vehicle.repeatOffenderFlag ? "#dc2626" : "#16a34a",
                      display: "flex",
                      alignItems: "center",
                      gap: "0.25rem"
                    }}>
                      {plateDetails.vehicle.repeatOffenderFlag ? "⚠️" : "✓"} {plateDetails.vehicle.repeatOffenderFlag ? "Yes" : "No"}
                    </span>
                  </div>
                </div>
              </div>
              
              <div style={{ 
                background: "linear-gradient(135deg, #f0f9ff 0%, #e0f2fe 100%)", 
                padding: "1.5rem", 
                borderRadius: "12px", 
                border: "1px solid #bae6fd" 
              }}>
                <h3 style={{ margin: "0 0 1rem 0", color: "#075985", fontSize: "0.875rem", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                  Behavioral Metrics
                </h3>
                <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Avg Duration</span>
                    <span style={{ fontWeight: 600, color: "#1e293b" }}>
                      {plateDetails.vehicle.averageParkingDuration ? `${plateDetails.vehicle.averageParkingDuration} min` : "—"}
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Overstay Frequency</span>
                    <span style={{ fontWeight: 600, color: "#1e293b" }}>
                      {plateDetails.vehicle.overstayFrequency ? `${(plateDetails.vehicle.overstayFrequency * 100).toFixed(1)}%` : "—"}
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Payment Reliability</span>
                    <span style={{ fontWeight: 600, color: "#1e293b" }}>
                      {plateDetails.vehicle.paymentReliability ? `${(plateDetails.vehicle.paymentReliability * 100).toFixed(1)}%` : "—"}
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Favorite Zone</span>
                    <span style={{ fontWeight: 600, color: "#1e293b" }}>
                      {plateDetails.vehicle.favoriteZone ? `Zone ${plateDetails.vehicle.favoriteZone.name}` : "—"}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === "financial" && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "1.5rem" }}>
              <div style={{ 
                background: "linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%)", 
                padding: "1.5rem", 
                borderRadius: "12px", 
                border: "1px solid #bbf7d0" 
              }}>
                <h3 style={{ margin: "0 0 1rem 0", color: "#166534", fontSize: "0.875rem", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                  Revenue Summary
                </h3>
                <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Total Revenue</span>
                    <span style={{ 
                      fontWeight: 700, 
                      color: "#16a34a",
                      fontSize: "1.25rem"
                    }}>
                      ${(plateDetails.vehicle.totalRevenueCents / 100).toFixed(2)}
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Last Payment</span>
                    <span style={{ fontWeight: 600, color: "#1e293b" }}>
                      {plateDetails.vehicle.lastPaymentAt 
                        ? new Date(plateDetails.vehicle.lastPaymentAt).toLocaleDateString() 
                        : "Never"}
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Pricing Tier</span>
                    <span style={{ 
                      fontWeight: 600, 
                      background: "#10b981",
                      color: "white",
                      padding: "0.25rem 0.75rem",
                      borderRadius: "20px",
                      fontSize: "0.75rem"
                    }}>
                      {plateDetails.vehicle.pricingTier || "Standard"}
                    </span>
                  </div>
                </div>
              </div>
              
              <div style={{ 
                background: "linear-gradient(135deg, #fef2f2 0%, #fee2e2 100%)", 
                padding: "1.5rem", 
                borderRadius: "12px", 
                border: "1px solid #fecaca" 
              }}>
                <h3 style={{ margin: "0 0 1rem 0", color: "#991b1b", fontSize: "0.875rem", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                  Financial Status
                </h3>
                <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Outstanding Balance</span>
                    <span style={{ 
                      fontWeight: 600, 
                      color: plateDetails.vehicle.outstandingBalanceCents > 0 ? "#dc2626" : "#16a34a"
                    }}>
                      ${(plateDetails.vehicle.outstandingBalanceCents / 100).toFixed(2)}
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Total Fines</span>
                    <span style={{ 
                      fontWeight: 600, 
                      color: "#dc2626"
                    }}>
                      ${(plateDetails.vehicle.totalFinesCents / 100).toFixed(2)}
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ color: "#64748b", fontSize: "0.875rem" }}>Date Registered</span>
                    <span style={{ fontWeight: 600, color: "#1e293b" }}>
                      {new Date(plateDetails.vehicle.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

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
            onClick={() => router.push(`/dashboard/sessions?plate=${encodeURIComponent(plateDetails.plateNumber)}`)}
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
            View All Sessions
          </button>
          <button
            onClick={() => router.push(`/dashboard/violations?plate=${encodeURIComponent(plateDetails.plateNumber)}`)}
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
            View Violations
          </button>
        </div>
      </div>
      </div>
    </div>
  );
}
