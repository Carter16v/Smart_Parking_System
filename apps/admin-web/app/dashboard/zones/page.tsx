"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { api, type Zone, type DashboardStats } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

const ZoneLeafletMap = dynamic(
  () => import("./zone_live_map").then((m) => m.ZoneLeafletMap),
  {
    ssr: false,
    loading: () => (
      <div style={{ color: "var(--text-muted)", padding: "0.5rem 0" }}>
        Loading live map...
      </div>
    ),
  }
);
const PAGE_SIZE = 10;

export default function ZonesPage() {
  const { user } = useAuth();
  const [zones, setZones] = useState<Zone[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [scoreByZoneId, setScoreByZoneId] = useState<Record<string, number>>({});
  const [search, setSearch] = useState("");
  const [cityFilter, setCityFilter] = useState<string>("AUTO");
  const [useGps, setUseGps] = useState(false);
  const [radiusMeters, setRadiusMeters] = useState<number>(5000);
  const [gpsError, setGpsError] = useState("");
  const [coords, setCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const [enabledFilter, setEnabledFilter] = useState<"ALL" | "ENABLED" | "DISABLED">("ALL");
  const [availabilityFilter, setAvailabilityFilter] = useState<
    "ALL" | "Available" | "Limited" | "Almost Full" | "Full"
  >("ALL");
  const [occupancyFilter, setOccupancyFilter] = useState<
    "ALL" | "LOW" | "MEDIUM" | "HIGH" | "CRITICAL"
  >("ALL");
  const [sortBy, setSortBy] = useState<
    "CODE_ASC" | "NAME_ASC" | "OCCUPANCY_DESC" | "ACTIVE_DESC" | "CAPACITY_DESC"
  >("CODE_ASC");
  const [currentPage, setCurrentPage] = useState(1);

  function load() {
    setLoading(true);
    const effectiveCity =
      cityFilter === "AUTO"
        ? user?.city?.trim()
          ? user.city.trim()
          : null
        : cityFilter === "ALL"
          ? null
          : cityFilter;

    const qsCity = effectiveCity ? `city=${encodeURIComponent(effectiveCity)}` : "";

    const loadPromise = useGps && coords
      ? api<Zone[]>(
          `/api/zones/nearby?latitude=${encodeURIComponent(coords.latitude)}&longitude=${encodeURIComponent(
            coords.longitude
          )}&radiusMeters=${encodeURIComponent(radiusMeters)}${qsCity ? `&${qsCity}` : ""}`
        )
      : api<Zone[]>(`/api/zones${qsCity ? `?${qsCity}` : ""}`);

    loadPromise
      .then(setZones)
      .catch(() => setZones([]))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 30000);
    return () => window.clearInterval(timer);
  }, [cityFilter, user?.city, useGps, radiusMeters, coords?.latitude, coords?.longitude]);

  useEffect(() => {
    if (!useGps) {
      setCoords(null);
      setGpsError("");
      return;
    }
    if (!navigator.geolocation) {
      setGpsError("Geolocation not supported in this browser.");
      setUseGps(false);
      return;
    }
    setGpsError("");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
      },
      () => {
        setGpsError("Location permission denied. Using city filter.");
        setUseGps(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  }, [useGps]);

  useEffect(() => {
    let active = true;
    const loadScores = () => {
      api<DashboardStats>("/api/stats")
        .then((stats) => {
          if (!active) return;
          const map: Record<string, number> = {};
          for (const z of stats.zoneHeatmap) {
            if (z.zoneId) map[z.zoneId] = z.congestionScore ?? z.occupancyPercent;
          }
          setScoreByZoneId(map);
        })
        .catch(() => {
          if (active) setScoreByZoneId({});
        });
    };
    loadScores();
    const timer = window.setInterval(loadScores, 30000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  async function handleDelete(id: string) {
    if (!confirm("Delete this zone? Sessions in this zone may be affected.")) return;
    setDeletingId(id);
    try {
      await api(`/api/zones/${id}`, { method: "DELETE" });
      load();
    } catch {
      setError("Failed to delete zone (may have existing sessions)");
    } finally {
      setDeletingId(null);
    }
  }

  const filteredZones = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matches = zones.filter((z) => {
      if (enabledFilter === "ENABLED" && z.enabled === false) return false;
      if (enabledFilter === "DISABLED" && z.enabled !== false) return false;

      if (availabilityFilter !== "ALL" && z.availability !== availabilityFilter) return false;

      const occupancy = Number(z.occupancyPercent ?? 0);
      if (occupancyFilter === "LOW" && occupancy >= 45) return false;
      if (occupancyFilter === "MEDIUM" && (occupancy < 45 || occupancy >= 65)) return false;
      if (occupancyFilter === "HIGH" && (occupancy < 65 || occupancy >= 85)) return false;
      if (occupancyFilter === "CRITICAL" && occupancy < 85) return false;

      if (!q) return true;
      const haystack = [
        z.code,
        z.name,
        z.availability ?? "",
        String(z.capacity ?? ""),
        String(z.activeSessions ?? ""),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });

    return matches.sort((a, b) => {
      switch (sortBy) {
        case "NAME_ASC":
          return (a.name ?? "").localeCompare(b.name ?? "");
        case "OCCUPANCY_DESC":
          return Number(b.occupancyPercent ?? 0) - Number(a.occupancyPercent ?? 0);
        case "ACTIVE_DESC":
          return Number(b.activeSessions ?? 0) - Number(a.activeSessions ?? 0);
        case "CAPACITY_DESC":
          return Number(b.capacity ?? 0) - Number(a.capacity ?? 0);
        case "CODE_ASC":
        default:
          return (a.code ?? "").localeCompare(b.code ?? "");
      }
    });
  }, [zones, search, enabledFilter, availabilityFilter, occupancyFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredZones.length / PAGE_SIZE));
  const paginatedZones = useMemo(() => {
    const safePage = Math.min(currentPage, totalPages);
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredZones.slice(start, start + PAGE_SIZE);
  }, [filteredZones, currentPage, totalPages]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, cityFilter, useGps, radiusMeters, enabledFilter, availabilityFilter, occupancyFilter, sortBy]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  if (loading) return <p>Loading zones…</p>;

  const totalZones = zones.length;
  const totalCapacity = zones.reduce((s, z) => s + (z.capacity ?? 0), 0);
  const enabledZones = zones.filter((z) => z.enabled !== false).length;
  const totalActiveSessions = zones.reduce((s, z) => s + (z.activeSessions ?? 0), 0);
  const totalAvailableSlots = Math.max(0, totalCapacity - totalActiveSessions);

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.5rem" }}>
        <h1 style={{ margin: 0, fontSize: "1.5rem", fontWeight: 700 }}>Zones</h1>
        <Link
          href="/dashboard/zones/new"
          style={{
            padding: "0.5rem 1rem",
            background: "var(--accent)",
            border: "none",
            borderRadius: "8px",
            color: "white",
            fontWeight: 600,
            textDecoration: "none",
          }}
        >
          Add zone
        </Link>
      </div>

      {/* Stat cards */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
          gap: "1.5rem",
          marginBottom: "2rem",
        }}
      >
        <div
          style={{
            background: "linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)",
            padding: "1.5rem",
            borderRadius: "12px",
            color: "white",
            boxShadow: "0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)",
          }}
        >
          <div style={{ fontSize: "0.875rem", opacity: 0.9, marginBottom: "0.5rem" }}>
            Total Zones
          </div>
          <div style={{ fontSize: "2rem", fontWeight: 700 }}>
            {totalZones}
          </div>
        </div>

        <div
          style={{
            background: "linear-gradient(135deg, #10b981 0%, #059669 100%)",
            padding: "1.5rem",
            borderRadius: "12px",
            color: "white",
            boxShadow: "0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)",
          }}
        >
          <div style={{ fontSize: "0.875rem", opacity: 0.9, marginBottom: "0.5rem" }}>
            Enabled Zones
          </div>
          <div style={{ fontSize: "2rem", fontWeight: 700 }}>
            {enabledZones}
          </div>
        </div>

        <div
          style={{
            background: "linear-gradient(135deg, #8b5cf6 0%, #7c3aed 100%)",
            padding: "1.5rem",
            borderRadius: "12px",
            color: "white",
            boxShadow: "0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)",
          }}
        >
          <div style={{ fontSize: "0.875rem", opacity: 0.9, marginBottom: "0.5rem" }}>
            Total Capacity
          </div>
          <div style={{ fontSize: "2rem", fontWeight: 700 }}>
            {totalCapacity}
          </div>
        </div>

        <div
          style={{
            background: "linear-gradient(135deg, #f59e0b 0%, #d97706 100%)",
            padding: "1.5rem",
            borderRadius: "12px",
            color: "white",
            boxShadow: "0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)",
          }}
        >
          <div style={{ fontSize: "0.875rem", opacity: 0.9, marginBottom: "0.5rem" }}>
            Active Sessions
          </div>
          <div style={{ fontSize: "2rem", fontWeight: 700 }}>
            {totalActiveSessions}
          </div>
        </div>

        <div
          style={{
            background: "linear-gradient(135deg, #ef4444 0%, #dc2626 100%)",
            padding: "1.5rem",
            borderRadius: "12px",
            color: "white",
            boxShadow: "0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)",
          }}
        >
          <div style={{ fontSize: "0.875rem", opacity: 0.9, marginBottom: "0.5rem" }}>
            Available Slots
          </div>
          <div style={{ fontSize: "2rem", fontWeight: 700 }}>
            {totalAvailableSlots}
          </div>
        </div>
      </div>

      {error && <p style={{ color: "var(--danger)", marginBottom: "1rem" }}>{error}</p>}

      <div
        style={{
          marginBottom: "1rem",
          display: "flex",
          gap: "0.5rem",
          alignItems: "center",
          flexWrap: "wrap",
        }}
      >
        <button
          type="button"
          onClick={() => setUseGps((v) => !v)}
          aria-pressed={useGps}
          style={{
            padding: "0.6rem 0.75rem",
            border: `1px solid ${useGps ? "var(--accent)" : "var(--border)"}`,
            borderRadius: "var(--radius)",
            background: useGps ? "var(--accent-soft)" : "var(--surface)",
            color: useGps ? "var(--accent)" : "var(--text)",
            fontWeight: 700,
          }}
        >
          {useGps ? "Using my location" : "Use my location"}
        </button>
        <select
          value={radiusMeters}
          onChange={(e) => setRadiusMeters(Number(e.target.value))}
          aria-label="Nearby radius"
          disabled={!useGps}
          style={{
            padding: "0.6rem 0.75rem",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            background: "var(--surface)",
            color: "var(--text)",
            minWidth: 150,
            opacity: useGps ? 1 : 0.6,
          }}
        >
          <option value={1000}>Radius: 1 km</option>
          <option value={3000}>Radius: 3 km</option>
          <option value={5000}>Radius: 5 km</option>
          <option value={10000}>Radius: 10 km</option>
          <option value={20000}>Radius: 20 km</option>
        </select>
        <select
          value={cityFilter}
          onChange={(e) => setCityFilter(e.target.value)}
          aria-label="Filter by city"
          style={{
            padding: "0.6rem 0.75rem",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            background: "var(--surface)",
            color: "var(--text)",
            minWidth: 170,
          }}
        >
          <option value="AUTO">
            City: Auto{user?.city ? ` (${user.city})` : ""}
          </option>
          <option value="ALL">City: All</option>
          <option value="Gweru">Gweru</option>
          <option value="Bindura">Bindura</option>
        </select>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search zones by code, name, or status..."
          aria-label="Search zones"
          style={{
            minWidth: 280,
            flex: "1 1 380px",
            maxWidth: 520,
            padding: "0.6rem 0.75rem",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            background: "var(--surface)",
            color: "var(--text)",
          }}
        />
        <select
          value={enabledFilter}
          onChange={(e) =>
            setEnabledFilter(e.target.value as "ALL" | "ENABLED" | "DISABLED")
          }
          aria-label="Filter by enabled state"
          style={{
            padding: "0.6rem 0.75rem",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            background: "var(--surface)",
            color: "var(--text)",
            minWidth: 140,
          }}
        >
          <option value="ALL">All states</option>
          <option value="ENABLED">Enabled only</option>
          <option value="DISABLED">Disabled only</option>
        </select>
        <select
          value={availabilityFilter}
          onChange={(e) =>
            setAvailabilityFilter(
              e.target.value as "ALL" | "Available" | "Limited" | "Almost Full" | "Full"
            )
          }
          aria-label="Filter by availability"
          style={{
            padding: "0.6rem 0.75rem",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            background: "var(--surface)",
            color: "var(--text)",
            minWidth: 160,
          }}
        >
          <option value="ALL">All availability</option>
          <option value="Available">Available</option>
          <option value="Limited">Limited</option>
          <option value="Almost Full">Almost Full</option>
          <option value="Full">Full</option>
        </select>
        <select
          value={occupancyFilter}
          onChange={(e) =>
            setOccupancyFilter(e.target.value as "ALL" | "LOW" | "MEDIUM" | "HIGH" | "CRITICAL")
          }
          aria-label="Filter by occupancy level"
          style={{
            padding: "0.6rem 0.75rem",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            background: "var(--surface)",
            color: "var(--text)",
            minWidth: 170,
          }}
        >
          <option value="ALL">All occupancy levels</option>
          <option value="LOW">Low (&lt;45%)</option>
          <option value="MEDIUM">Medium (45-64%)</option>
          <option value="HIGH">High (65-84%)</option>
          <option value="CRITICAL">Critical (85%+)</option>
        </select>
        <select
          value={sortBy}
          onChange={(e) =>
            setSortBy(
              e.target.value as "CODE_ASC" | "NAME_ASC" | "OCCUPANCY_DESC" | "ACTIVE_DESC" | "CAPACITY_DESC"
            )
          }
          aria-label="Sort zones"
          style={{
            padding: "0.6rem 0.75rem",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            background: "var(--surface)",
            color: "var(--text)",
            minWidth: 190,
          }}
        >
          <option value="CODE_ASC">Sort: Code (A-Z)</option>
          <option value="NAME_ASC">Sort: Name (A-Z)</option>
          <option value="OCCUPANCY_DESC">Sort: Occupancy (High to Low)</option>
          <option value="ACTIVE_DESC">Sort: Active Sessions (High to Low)</option>
          <option value="CAPACITY_DESC">Sort: Capacity (High to Low)</option>
        </select>
        {search && (
          <button
            type="button"
            onClick={() => setSearch("")}
            style={{
              padding: "0.5rem 0.75rem",
              border: "1px solid var(--border)",
              borderRadius: "var(--radius)",
              background: "var(--bg-subtle)",
              color: "var(--text-secondary)",
              fontSize: "0.85rem",
              fontWeight: 600,
            }}
          >
            Clear
          </button>
        )}
        {(enabledFilter !== "ALL" || availabilityFilter !== "ALL" || occupancyFilter !== "ALL") && (
          <button
            type="button"
            onClick={() => {
              setEnabledFilter("ALL");
              setAvailabilityFilter("ALL");
              setOccupancyFilter("ALL");
            }}
            style={{
              padding: "0.5rem 0.75rem",
              border: "1px solid var(--border)",
              borderRadius: "var(--radius)",
              background: "var(--bg-subtle)",
              color: "var(--text-secondary)",
              fontSize: "0.85rem",
              fontWeight: 600,
            }}
          >
            Reset filters
          </button>
        )}
        <span style={{ color: "var(--text-muted)", fontSize: "0.85rem" }}>
          Showing {filteredZones.length} of {zones.length}
        </span>
        {gpsError && (
          <span style={{ color: "var(--warning)", fontSize: "0.85rem", fontWeight: 700 }}>
            {gpsError}
          </span>
        )}
      </div>

      <h2 style={{ fontSize: "1.1rem", fontWeight: 600, margin: "0 0 0.75rem", color: "var(--text)" }}>
        Live zone map
      </h2>
      <div
        style={{
          marginBottom: "1.5rem",
          border: "1px solid var(--border)",
          borderRadius: "12px",
          padding: "0.75rem",
          background: "var(--surface)",
        }}
      >
        <ZoneMap zones={filteredZones} scoreByZoneId={scoreByZoneId} />
      </div>

      <h2 style={{ fontSize: "1.1rem", fontWeight: 600, margin: "0 0 0.75rem", color: "var(--text)" }}>View</h2>
      {filteredZones.length === 0 ? (
        <p style={{ color: "var(--text-muted)" }}>
          {zones.length === 0
            ? "No zones yet. Add one to get started."
            : "No zones match your search."}
        </p>
      ) : (
        <>
          <div style={{ border: "1px solid var(--border)", borderRadius: "10px", overflow: "hidden", background: "var(--surface)", boxShadow: "var(--shadow)" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ background: "var(--surface)" }}>
                  <th style={thStyle}>Code</th>
                  <th style={thStyle}>Name</th>
                  {useGps && <th style={thStyle}>Distance</th>}
                  <th style={thStyle}>Rate/min</th>
                  <th style={thStyle}>Capacity</th>
                  <th style={thStyle}>Enabled</th>
                  <th style={thStyle}>Availability</th>
                  <th style={thStyle}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {paginatedZones.map((z) => (
                  <tr key={z.id} style={{ borderTop: "1px solid var(--border)" }}>
                    <td style={tdStyle}>{z.code}</td>
                    <td style={tdStyle}>{z.name}</td>
                    {useGps && (
                      <td style={tdStyle}>
                        {z.distanceMeters != null ? `${Math.round(Number(z.distanceMeters) / 10) / 100} km` : "—"}
                      </td>
                    )}
                    <td style={tdStyle}>{z.ratePerMin}</td>
                    <td style={tdStyle}>{z.capacity}</td>
                    <td style={tdStyle}>{z.enabled !== false ? "Yes" : "No"}</td>
                    <td style={tdStyle}>
                      {z.availability != null ? (
                        <span
                          style={{
                            fontSize: "0.8125rem",
                            fontWeight: 500,
                            padding: "0.2rem 0.5rem",
                            borderRadius: "var(--radius)",
                            background:
                              z.availability === "Available"
                                ? "var(--success-soft)"
                                : z.availability === "Limited"
                                  ? "var(--accent-soft)"
                                  : z.availability === "Almost Full"
                                    ? "#fef3c7"
                                    : "var(--danger-soft)",
                            color:
                              z.availability === "Available"
                                ? "var(--success)"
                                : z.availability === "Limited"
                                  ? "var(--accent)"
                                  : z.availability === "Almost Full"
                                    ? "#b45309"
                                    : "var(--danger)",
                          }}
                        >
                          {z.availability}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td style={tdStyle}>
                      <Link
                        href={`/dashboard/zones/${z.id}`}
                        style={{
                          ...btnSecondary,
                          marginRight: "0.5rem",
                          display: "inline-block",
                          textDecoration: "none",
                        }}
                      >
                        Show
                      </Link>
                      <Link
                        href={`/dashboard/zones/${z.id}/edit`}
                        style={{
                          ...btnSecondary,
                          marginRight: "0.5rem",
                          display: "inline-block",
                          textDecoration: "none",
                        }}
                      >
                        Edit
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleDelete(z.id)}
                        disabled={deletingId === z.id}
                        style={{ ...btnDanger }}
                      >
                        {deletingId === z.id ? "…" : "Delete"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div
            style={{
              marginTop: "0.75rem",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "0.75rem",
              flexWrap: "wrap",
            }}
          >
            <span style={{ color: "var(--text-muted)", fontSize: "0.85rem" }}>
              Page {Math.min(currentPage, totalPages)} of {totalPages} •{" "}
              {filteredZones.length === 0
                ? "0"
                : `${(Math.min(currentPage, totalPages) - 1) * PAGE_SIZE + 1}-${Math.min(
                    Math.min(currentPage, totalPages) * PAGE_SIZE,
                    filteredZones.length
                  )}`}{" "}
              of {filteredZones.length} results
            </span>
            <div style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage <= 1}
                style={btnSecondary}
              >
                Prev
              </button>
              {Array.from(
                { length: totalPages },
                (_, i) => i + 1
              )
                .filter((p) => p === 1 || p === totalPages || Math.abs(p - currentPage) <= 1)
                .map((p, idx, arr) => {
                  const prev = arr[idx - 1];
                  return (
                    <span key={p} style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}>
                      {prev != null && p - prev > 1 && (
                        <span style={{ color: "var(--text-muted)", fontSize: "0.8rem" }}>…</span>
                      )}
                      <button
                        type="button"
                        onClick={() => setCurrentPage(p)}
                        style={{
                          ...btnSecondary,
                          minWidth: 34,
                          padding: "0.35rem 0.5rem",
                          background: p === currentPage ? "var(--accent-soft)" : btnSecondary.background,
                          borderColor: p === currentPage ? "var(--accent)" : "var(--border)",
                          color: p === currentPage ? "var(--accent)" : btnSecondary.color,
                          fontWeight: p === currentPage ? 700 : 500,
                        }}
                      >
                        {p}
                      </button>
                    </span>
                  );
                })}
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage >= totalPages}
                style={btnSecondary}
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

const thStyle: React.CSSProperties = { textAlign: "left", padding: "0.75rem 1rem", fontSize: "0.9rem" };
const tdStyle: React.CSSProperties = { padding: "0.75rem 1rem" };
const btnSecondary: React.CSSProperties = {
  padding: "0.35rem 0.65rem",
  fontSize: "0.8125rem",
  background: "var(--bg)",
  border: "1px solid var(--border)",
  borderRadius: "var(--radius)",
  color: "var(--text)",
  fontWeight: 500,
};
const btnDanger: React.CSSProperties = {
  padding: "0.35rem 0.65rem",
  fontSize: "0.8125rem",
  background: "var(--danger-soft)",
  border: "1px solid var(--danger)",
  borderRadius: "var(--radius)",
  color: "var(--danger)",
  fontWeight: 500,
};

function ZoneMap({ zones, scoreByZoneId }: { zones: Zone[]; scoreByZoneId: Record<string, number> }) {
  return <ZoneLeafletMap zones={zones} scoreByZoneId={scoreByZoneId} />;
}
