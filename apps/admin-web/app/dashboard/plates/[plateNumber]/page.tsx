"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ApiError, api, type UserAdmin, type VehicleDetails, type Zone } from "@/lib/api";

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
  const [isHydrated, setIsHydrated] = useState(false);
  const params = useParams();
  const router = useRouter();
  const plateNumber = params.plateNumber as string;
  
  const [plateDetails, setPlateDetails] = useState<VehicleDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<string>("vehicle");
  const [editOpen, setEditOpen] = useState(false);
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editSuccess, setEditSuccess] = useState<string | null>(null);
  const [motorists, setMotorists] = useState<UserAdmin[]>([]);
  const [zones, setZones] = useState<Zone[]>([]);
  const [editForm, setEditForm] = useState({
    userId: "",
    plateNumber: "",
    make: "",
    model: "",
    color: "",
    year: "",
    vehicleType: "SEDAN",
    complianceScore: "100",
    riskLevel: "LOW",
    averageParkingDuration: "",
    overstayFrequency: "",
    paymentReliability: "",
    repeatOffenderFlag: false,
    totalRevenueCents: "0",
    outstandingBalanceCents: "0",
    totalFinesCents: "0",
    lastPaymentAt: "",
    deviceLastUsed: "",
    lastLoginAt: "",
    favoriteZoneId: "",
    plateRecognitionImage: "",
    insuranceVerified: false,
    pricingTier: "",
    corporateFleetId: "",
  });

  function asDateInput(value: string | null | undefined): string {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    const iso = date.toISOString();
    return iso.slice(0, 16);
  }

  function parseOptionalInt(value: string): number | null | undefined {
    if (!value.trim()) return undefined;
    const n = Number.parseInt(value, 10);
    return Number.isNaN(n) ? null : n;
  }

  function parseOptionalFloat(value: string): number | null | undefined {
    if (!value.trim()) return undefined;
    const n = Number.parseFloat(value);
    return Number.isNaN(n) ? null : n;
  }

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
    setIsHydrated(true);
  }, []);

  async function loadPlateDetails(targetPlate: string) {
    try {
      const data = await api<VehicleDetails>(`/api/plates/${encodeURIComponent(targetPlate)}`);
      setPlateDetails(data);
      setEditForm({
        userId: data.user.id,
        plateNumber: data.plateNumber,
        make: data.vehicle.make,
        model: data.vehicle.model,
        color: data.vehicle.color,
        year: data.vehicle.year == null ? "" : String(data.vehicle.year),
        vehicleType: data.vehicle.vehicleType,
        complianceScore: String(data.vehicle.complianceScore ?? 100),
        riskLevel: data.vehicle.riskLevel ?? "LOW",
        averageParkingDuration:
          data.vehicle.averageParkingDuration == null ? "" : String(data.vehicle.averageParkingDuration),
        overstayFrequency:
          data.vehicle.overstayFrequency == null ? "" : String(data.vehicle.overstayFrequency),
        paymentReliability:
          data.vehicle.paymentReliability == null ? "" : String(data.vehicle.paymentReliability),
        repeatOffenderFlag: Boolean(data.vehicle.repeatOffenderFlag),
        totalRevenueCents: String(data.vehicle.totalRevenueCents ?? 0),
        outstandingBalanceCents: String(data.vehicle.outstandingBalanceCents ?? 0),
        totalFinesCents: String(data.vehicle.totalFinesCents ?? 0),
        lastPaymentAt: asDateInput(data.vehicle.lastPaymentAt),
        deviceLastUsed: data.vehicle.deviceLastUsed ?? "",
        lastLoginAt: asDateInput(data.vehicle.lastLoginAt),
        favoriteZoneId: data.vehicle.favoriteZone?.id ?? "",
        plateRecognitionImage: data.vehicle.plateRecognitionImage ?? "",
        insuranceVerified: Boolean(data.vehicle.insuranceVerified),
        pricingTier: data.vehicle.pricingTier ?? "",
        corporateFleetId: data.vehicle.corporateFleetId ?? "",
      });
      setError(null);
    } catch (err) {
      console.error("Failed to load plate details:", err);
      setError("Plate not found");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!plateNumber) return;
    setLoading(true);
    loadPlateDetails(plateNumber);
  }, [plateNumber]);

  useEffect(() => {
    api<UserAdmin[]>("/api/users")
      .then((users) => setMotorists(users.filter((u) => u.role?.code === "MOTORIST")))
      .catch(() => setMotorists([]));
    api<Zone[]>("/api/zones")
      .then(setZones)
      .catch(() => setZones([]));
  }, []);

  async function submitEditPlate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!plateDetails?.vehicle?.id) return;
    setEditError(null);
    setEditSuccess(null);

    const year = parseOptionalInt(editForm.year);
    const averageParkingDuration = parseOptionalInt(editForm.averageParkingDuration);
    const totalRevenueCents = parseOptionalInt(editForm.totalRevenueCents);
    const outstandingBalanceCents = parseOptionalInt(editForm.outstandingBalanceCents);
    const totalFinesCents = parseOptionalInt(editForm.totalFinesCents);
    const complianceScore = parseOptionalInt(editForm.complianceScore);
    const overstayFrequency = parseOptionalFloat(editForm.overstayFrequency);
    const paymentReliability = parseOptionalFloat(editForm.paymentReliability);

    if (
      year === null ||
      averageParkingDuration === null ||
      totalRevenueCents === null ||
      outstandingBalanceCents === null ||
      totalFinesCents === null ||
      complianceScore === null ||
      overstayFrequency === null ||
      paymentReliability === null
    ) {
      setEditError("One or more numeric fields are invalid.");
      return;
    }

    setEditSubmitting(true);
    try {
      await api(`/api/vehicles/${encodeURIComponent(plateDetails.vehicle.id)}`, {
        method: "PATCH",
        body: JSON.stringify({
          userId: editForm.userId,
          plateNumber: editForm.plateNumber.trim().toUpperCase(),
          make: editForm.make.trim(),
          model: editForm.model.trim(),
          color: editForm.color.trim(),
          year: year ?? null,
          vehicleType: editForm.vehicleType,
          complianceScore: complianceScore ?? 100,
          riskLevel: editForm.riskLevel,
          averageParkingDuration: averageParkingDuration ?? null,
          overstayFrequency: overstayFrequency ?? null,
          paymentReliability: paymentReliability ?? null,
          repeatOffenderFlag: editForm.repeatOffenderFlag,
          totalRevenueCents: totalRevenueCents ?? 0,
          outstandingBalanceCents: outstandingBalanceCents ?? 0,
          totalFinesCents: totalFinesCents ?? 0,
          lastPaymentAt: editForm.lastPaymentAt ? new Date(editForm.lastPaymentAt).toISOString() : null,
          deviceLastUsed: editForm.deviceLastUsed.trim() || null,
          lastLoginAt: editForm.lastLoginAt ? new Date(editForm.lastLoginAt).toISOString() : null,
          favoriteZoneId: editForm.favoriteZoneId || null,
          plateRecognitionImage: editForm.plateRecognitionImage.trim() || null,
          insuranceVerified: editForm.insuranceVerified,
          pricingTier: editForm.pricingTier.trim() || null,
          corporateFleetId: editForm.corporateFleetId.trim() || null,
        }),
      });

      setEditSuccess("Plate updated successfully.");
      await loadPlateDetails(editForm.plateNumber.trim().toUpperCase());
      if (editForm.plateNumber.trim().toUpperCase() !== plateNumber.toUpperCase()) {
        router.replace(`/dashboard/plates/${encodeURIComponent(editForm.plateNumber.trim().toUpperCase())}`);
      }
      setEditOpen(false);
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Failed to update plate.";
      setEditError(message);
    } finally {
      setEditSubmitting(false);
    }
  }

  if (!isHydrated || loading) {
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
            onClick={() => {
              setEditError(null);
              setEditSuccess(null);
              setEditOpen((v) => !v);
            }}
            style={{
              padding: "0.75rem 1.5rem",
              background: "#0f172a",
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
            {editOpen ? "Close Edit Form" : "Edit Plate"}
          </button>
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
      {editOpen && (
        <form
          onSubmit={submitEditPlate}
          style={{
            marginTop: "1rem",
            background: "#ffffff",
            border: "1px solid #e2e8f0",
            borderRadius: "12px",
            padding: "1.25rem",
            boxShadow: "0 1px 3px 0 rgba(0,0,0,0.08)",
          }}
        >
          <h3 style={{ margin: "0 0 1rem 0", color: "#1e293b" }}>Edit Plate (Full Vehicle Profile)</h3>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
              gap: "0.9rem",
              marginBottom: "1rem",
            }}
          >
            <label style={{ display: "grid", gap: "0.35rem" }}>
              <span>Motorist Owner *</span>
              <select
                value={editForm.userId}
                onChange={(e) => setEditForm((f) => ({ ...f, userId: e.target.value }))}
                required
              >
                <option value="">Select motorist</option>
                {motorists.map((m) => (
                  <option key={m.id} value={m.id}>
                    {(m.name ? `${m.name} - ` : "") + m.email}
                  </option>
                ))}
              </select>
            </label>
            <label style={{ display: "grid", gap: "0.35rem" }}>
              <span>Plate Number *</span>
              <input
                value={editForm.plateNumber}
                onChange={(e) => setEditForm((f) => ({ ...f, plateNumber: e.target.value.toUpperCase() }))}
                required
              />
            </label>
            <label style={{ display: "grid", gap: "0.35rem" }}>
              <span>Make *</span>
              <input value={editForm.make} onChange={(e) => setEditForm((f) => ({ ...f, make: e.target.value }))} required />
            </label>
            <label style={{ display: "grid", gap: "0.35rem" }}>
              <span>Model *</span>
              <input value={editForm.model} onChange={(e) => setEditForm((f) => ({ ...f, model: e.target.value }))} required />
            </label>
            <label style={{ display: "grid", gap: "0.35rem" }}>
              <span>Color *</span>
              <input value={editForm.color} onChange={(e) => setEditForm((f) => ({ ...f, color: e.target.value }))} required />
            </label>
            <label style={{ display: "grid", gap: "0.35rem" }}>
              <span>Year</span>
              <input type="number" min={1900} max={2100} value={editForm.year} onChange={(e) => setEditForm((f) => ({ ...f, year: e.target.value }))} />
            </label>
            <label style={{ display: "grid", gap: "0.35rem" }}>
              <span>Vehicle Type</span>
              <select value={editForm.vehicleType} onChange={(e) => setEditForm((f) => ({ ...f, vehicleType: e.target.value }))}>
                <option value="SEDAN">SEDAN</option>
                <option value="SUV">SUV</option>
                <option value="TRUCK">TRUCK</option>
                <option value="BUS">BUS</option>
                <option value="MOTORCYCLE">MOTORCYCLE</option>
              </select>
            </label>
            <label style={{ display: "grid", gap: "0.35rem" }}>
              <span>Favorite Zone</span>
              <select value={editForm.favoriteZoneId} onChange={(e) => setEditForm((f) => ({ ...f, favoriteZoneId: e.target.value }))}>
                <option value="">None</option>
                {zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.code} - {z.name}
                  </option>
                ))}
              </select>
            </label>
            <label style={{ display: "grid", gap: "0.35rem" }}>
              <span>Compliance Score (0-100)</span>
              <input type="number" min={0} max={100} value={editForm.complianceScore} onChange={(e) => setEditForm((f) => ({ ...f, complianceScore: e.target.value }))} />
            </label>
            <label style={{ display: "grid", gap: "0.35rem" }}>
              <span>Risk Level</span>
              <select value={editForm.riskLevel} onChange={(e) => setEditForm((f) => ({ ...f, riskLevel: e.target.value }))}>
                <option value="LOW">LOW</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="HIGH">HIGH</option>
              </select>
            </label>
            <label style={{ display: "grid", gap: "0.35rem" }}>
              <span>Average Parking Duration (min)</span>
              <input type="number" min={0} value={editForm.averageParkingDuration} onChange={(e) => setEditForm((f) => ({ ...f, averageParkingDuration: e.target.value }))} />
            </label>
            <label style={{ display: "grid", gap: "0.35rem" }}>
              <span>Overstay Frequency (0-1)</span>
              <input type="number" min={0} max={1} step="0.01" value={editForm.overstayFrequency} onChange={(e) => setEditForm((f) => ({ ...f, overstayFrequency: e.target.value }))} />
            </label>
            <label style={{ display: "grid", gap: "0.35rem" }}>
              <span>Payment Reliability (0-1)</span>
              <input type="number" min={0} max={1} step="0.01" value={editForm.paymentReliability} onChange={(e) => setEditForm((f) => ({ ...f, paymentReliability: e.target.value }))} />
            </label>
            <label style={{ display: "grid", gap: "0.35rem" }}>
              <span>Total Revenue (cents)</span>
              <input type="number" min={0} value={editForm.totalRevenueCents} onChange={(e) => setEditForm((f) => ({ ...f, totalRevenueCents: e.target.value }))} />
            </label>
            <label style={{ display: "grid", gap: "0.35rem" }}>
              <span>Outstanding Balance (cents)</span>
              <input type="number" min={0} value={editForm.outstandingBalanceCents} onChange={(e) => setEditForm((f) => ({ ...f, outstandingBalanceCents: e.target.value }))} />
            </label>
            <label style={{ display: "grid", gap: "0.35rem" }}>
              <span>Total Fines (cents)</span>
              <input type="number" min={0} value={editForm.totalFinesCents} onChange={(e) => setEditForm((f) => ({ ...f, totalFinesCents: e.target.value }))} />
            </label>
            <label style={{ display: "grid", gap: "0.35rem" }}>
              <span>Last Payment At</span>
              <input type="datetime-local" value={editForm.lastPaymentAt} onChange={(e) => setEditForm((f) => ({ ...f, lastPaymentAt: e.target.value }))} />
            </label>
            <label style={{ display: "grid", gap: "0.35rem" }}>
              <span>Last Login At</span>
              <input type="datetime-local" value={editForm.lastLoginAt} onChange={(e) => setEditForm((f) => ({ ...f, lastLoginAt: e.target.value }))} />
            </label>
            <label style={{ display: "grid", gap: "0.35rem" }}>
              <span>Device Last Used</span>
              <input value={editForm.deviceLastUsed} onChange={(e) => setEditForm((f) => ({ ...f, deviceLastUsed: e.target.value }))} />
            </label>
            <label style={{ display: "grid", gap: "0.35rem" }}>
              <span>Plate Recognition Image URL</span>
              <input value={editForm.plateRecognitionImage} onChange={(e) => setEditForm((f) => ({ ...f, plateRecognitionImage: e.target.value }))} />
            </label>
            <label style={{ display: "grid", gap: "0.35rem" }}>
              <span>Pricing Tier</span>
              <input value={editForm.pricingTier} onChange={(e) => setEditForm((f) => ({ ...f, pricingTier: e.target.value }))} />
            </label>
            <label style={{ display: "grid", gap: "0.35rem" }}>
              <span>Corporate Fleet ID</span>
              <input value={editForm.corporateFleetId} onChange={(e) => setEditForm((f) => ({ ...f, corporateFleetId: e.target.value }))} />
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: "0.4rem", marginTop: "1.6rem" }}>
              <input
                type="checkbox"
                checked={editForm.repeatOffenderFlag}
                onChange={(e) => setEditForm((f) => ({ ...f, repeatOffenderFlag: e.target.checked }))}
              />
              <span>Repeat Offender Flag</span>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: "0.4rem", marginTop: "1.6rem" }}>
              <input
                type="checkbox"
                checked={editForm.insuranceVerified}
                onChange={(e) => setEditForm((f) => ({ ...f, insuranceVerified: e.target.checked }))}
              />
              <span>Insurance Verified</span>
            </label>
          </div>
          {editError && <p style={{ color: "#dc2626", margin: "0 0 0.75rem 0" }}>{editError}</p>}
          {editSuccess && <p style={{ color: "#16a34a", margin: "0 0 0.75rem 0" }}>{editSuccess}</p>}
          <div style={{ display: "flex", gap: "0.6rem", justifyContent: "flex-end" }}>
            <button
              type="button"
              onClick={() => setEditOpen(false)}
              style={{
                padding: "0.55rem 0.9rem",
                border: "1px solid #cbd5e1",
                borderRadius: "8px",
                background: "#ffffff",
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={editSubmitting}
              style={{
                padding: "0.55rem 1rem",
                border: "none",
                borderRadius: "8px",
                background: "#0f172a",
                color: "white",
                fontWeight: 600,
              }}
            >
              {editSubmitting ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      )}
      </div>
    </div>
  );
}
