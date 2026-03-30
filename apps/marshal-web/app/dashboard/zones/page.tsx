"use client";

import { useState, useEffect } from "react";
import { api, type MarshalAnalytics } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

export default function ZonesPage() {
  const { user } = useAuth();
  const [data, setData] = useState<MarshalAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [cityFilter, setCityFilter] = useState<string>("AUTO");
  const [useGps, setUseGps] = useState(false);
  const [radiusMeters, setRadiusMeters] = useState<number>(5000);
  const [gpsError, setGpsError] = useState("");
  const [coords, setCoords] = useState<{ latitude: number; longitude: number } | null>(null);

  useEffect(() => {
    const effectiveCity =
      cityFilter === "AUTO" ? (user?.city?.trim() ? user.city.trim() : null) : cityFilter === "ALL" ? null : cityFilter;
    const qs = effectiveCity ? `?city=${encodeURIComponent(effectiveCity)}` : "";
    api<MarshalAnalytics>(`/api/marshal/analytics${qs}`)
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [cityFilter, user?.city]);
  useEffect(() => {
    const t = setInterval(() => {
      const effectiveCity =
        cityFilter === "AUTO" ? (user?.city?.trim() ? user.city.trim() : null) : cityFilter === "ALL" ? null : cityFilter;
      const qs = effectiveCity ? `?city=${encodeURIComponent(effectiveCity)}` : "";
      api<MarshalAnalytics>(`/api/marshal/analytics${qs}`).then(setData).catch(() => {});
    }, 30 * 1000);
    return () => clearInterval(t);
  }, [cityFilter, user?.city]);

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
      (pos) => setCoords({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
      () => {
        setGpsError("Location permission denied. Using city filter.");
        setUseGps(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  }, [useGps]);

  useEffect(() => {
    if (!useGps || !coords) return;
    setLoading(true);
    const effectiveCity =
      cityFilter === "AUTO"
        ? user?.city?.trim()
          ? user.city.trim()
          : null
        : cityFilter === "ALL"
          ? null
          : cityFilter;
    const qsCity = effectiveCity ? `&city=${encodeURIComponent(effectiveCity)}` : "";
    api<any>(
      `/api/zones/nearby?latitude=${encodeURIComponent(coords.latitude)}&longitude=${encodeURIComponent(
        coords.longitude
      )}&radiusMeters=${encodeURIComponent(radiusMeters)}${qsCity}`
    )
      .then((zonesNearby) => {
        // Keep MarshalAnalytics shape, replace zones only.
        setData((prev) => ({
          ...(prev ?? {
            violationsIssuedToday: 0,
            totalViolationsIssued: 0,
            totalFinesCents: 0,
            todayFinesCents: 0,
            complianceRate: 100,
            violationsPerZone: {},
          }),
          zones: zonesNearby,
        }));
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [useGps, coords?.latitude, coords?.longitude, radiusMeters, cityFilter, user?.city]);

  if (loading) return <div><h1>Zone monitoring</h1><p>Loading…</p></div>;

  const zones = data?.zones ?? [];

  return (
    <div>
      <h1 style={{ margin: "0 0 1rem", fontSize: "1.5rem", fontWeight: 700 }}>Zone monitoring</h1>
      <p style={{ color: "var(--text-secondary)", marginBottom: "1.5rem" }}>
        Occupancy, violations, and congestion per zone.
      </p>
      <div style={{ display: "flex", gap: "0.75rem", alignItems: "center", flexWrap: "wrap", marginBottom: "1rem" }}>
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
        {gpsError && (
          <span style={{ color: "var(--warning)", fontSize: "0.85rem", fontWeight: 700 }}>
            {gpsError}
          </span>
        )}
      </div>
      <div style={{ display: "grid", gap: "1rem" }}>
        {zones.map((z) => {
          const congestion = z.congestion ?? "normal";
          const hasLocation = z.latitude != null && z.longitude != null;
          const mapUrl = hasLocation
            ? `https://www.openstreetmap.org/?mlat=${z.latitude}&mlon=${z.longitude}&zoom=17`
            : null;
          return (
            <div key={z.id} className="card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.75rem" }}>
                <div>
                  <strong>{z.name}</strong> <span style={{ color: "var(--text-muted)" }}>({z.code})</span>
                  {(z.violationCount ?? 0) > 0 && (
                    <span style={{ marginLeft: "0.5rem", fontSize: "0.8125rem", color: "var(--danger)" }}>
                      {z.violationCount} violation{(z.violationCount ?? 0) !== 1 ? "s" : ""}
                    </span>
                  )}
                  {congestion !== "normal" && (
                    <span style={{ marginLeft: "0.5rem", fontSize: "0.8125rem", fontWeight: 600, color: congestion === "full" ? "var(--danger)" : "var(--warning)" }}>
                      {congestion === "full" ? "Full" : "High congestion"}
                    </span>
                  )}
                </div>
                <div style={{ fontSize: "0.875rem" }}>
                  <span style={{ color: "var(--text-secondary)" }}>Active: </span>
                  <strong>{z.activeSessions ?? 0}</strong> / {z.capacity}
                  <span style={{ marginLeft: "0.5rem", color: "var(--text-muted)" }}>
                    ({z.occupancyPercent ?? 0}%)
                  </span>
                  {mapUrl && (
                    <a href={mapUrl} target="_blank" rel="noopener noreferrer" style={{ marginLeft: "0.75rem", fontSize: "0.8125rem" }}>
                      Map
                    </a>
                  )}
                </div>
              </div>
              <div
                style={{
                  height: "8px",
                  borderRadius: "999px",
                  background: "var(--bg-subtle)",
                  marginTop: "0.5rem",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    height: "100%",
                    width: `${Math.min(100, z.occupancyPercent ?? 0)}%`,
                    background:
                      (z.occupancyPercent ?? 0) >= 100
                        ? "var(--danger)"
                        : (z.occupancyPercent ?? 0) >= 80
                          ? "var(--warning)"
                          : "var(--success)",
                    borderRadius: "999px",
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
      {zones.length === 0 && <p style={{ color: "var(--text-muted)" }}>No zones.</p>}
    </div>
  );
}
