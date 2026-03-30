const getBase = () => process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("rl_parking_token");
}

export function getRefreshToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("rl_parking_refresh_token");
}

export function setToken(token: string) {
  if (typeof window === "undefined") return;
  localStorage.setItem("rl_parking_token", token);
}

export function setRefreshToken(token: string) {
  if (typeof window === "undefined") return;
  localStorage.setItem("rl_parking_refresh_token", token);
}

export function clearToken() {
  if (typeof window === "undefined") return;
  localStorage.removeItem("rl_parking_token");
}

export function clearRefreshToken() {
  if (typeof window === "undefined") return;
  localStorage.removeItem("rl_parking_refresh_token");
}

export function getDeviceId(): string {
  if (typeof window === "undefined") return "server";
  const key = "rl_parking_device_id";
  let id = localStorage.getItem(key);
  if (!id) {
    id = "web-" + Math.random().toString(36).slice(2, 12) + "-" + Date.now().toString(36);
    localStorage.setItem(key, id);
  }
  return id;
}

async function refreshToken(): Promise<boolean> {
  const refreshTokenValue = getRefreshToken();
  if (!refreshTokenValue) return false;
  const base = getBase();
  const res = await fetch(`${base}/api/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refreshToken: refreshTokenValue, deviceId: getDeviceId() }),
  });
  const data = await res.json().catch(() => ({}));
  if (res.ok && data.token && data.refreshToken) {
    setToken(data.token);
    setRefreshToken(data.refreshToken);
    return true;
  }
  clearToken();
  clearRefreshToken();
  return false;
}

export async function api<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const base = getBase();
  const token = getToken();
  const headers: HeadersInit = {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };
  let res = await fetch(`${base}${path}`, { ...options, headers });
  let data = res.status === 204 ? {} : await res.json().catch(() => ({}));
  if (res.status === 401 && token) {
    const refreshed = await refreshToken();
    if (refreshed) {
      const newToken = getToken();
      res = await fetch(`${base}${path}`, {
        ...options,
        headers: {
          "Content-Type": "application/json",
          ...(newToken ? { Authorization: `Bearer ${newToken}` } : {}),
          ...options.headers,
        },
      });
      data = res.status === 204 ? {} : await res.json().catch(() => ({}));
    }
  }
  if (!res.ok) throw new ApiError(res.status, data?.error ?? "Request failed", data);
  return data as T;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export interface User {
  id: string;
  email: string;
  name: string | null;
  city?: string | null;
  role: "ADMIN" | "MOTORIST" | "MARSHAL";
}

export interface Zone {
  id: string;
  name: string;
  code: string;
  city?: string | null;
  ratePerMin: string;
  capacity: number;
  latitude: string | null;
  longitude: string | null;
  radiusMeters?: number | null;
  enabled?: boolean;
  activeSessions?: number;
  occupancyPercent?: number;
  violationCount?: number;
  congestion?: "normal" | "high" | "full";
  distanceMeters?: number;
}

export interface ParkingSession {
  id: string;
  zoneId: string;
  zone: Zone;
  plateNumber: string;
  startedAt: string;
  endedAt: string | null;
  paidMinutes: number;
  amountPaidCents: number | null;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface Violation {
  id: string;
  sessionId: string;
  session: ParkingSession & { zone?: Zone };
  reason: string;
  violationType?: string | null;
  fineAmountCents?: number | null;
  notes?: string | null;
  photoUrl?: string | null;
  latitude?: string | number | null;
  longitude?: string | number | null;
  deviceId?: string | null;
  status?: string;
  notedAt: string;
  notedBy: string | null;
  transitionHistory?: ViolationTransition[];
}

export interface ViolationTransition {
  id: string;
  userId: string | null;
  fromStatus: string | null;
  toStatus: string | null;
  reviewNote: string | null;
  createdAt: string;
}

export interface MarshalAnalytics {
  violationsIssuedToday: number;
  totalViolationsIssued: number;
  totalFinesCents: number;
  todayFinesCents: number;
  complianceRate: number;
  zones: (Zone & {
    activeSessions: number;
    occupancyPercent: number;
    violationCount?: number;
    congestion?: "normal" | "high" | "full";
  })[];
  violationsPerZone?: Record<string, number>;
}

export interface PlateRecord {
  plateNumber: string;
  sessionCount: number;
  firstSeenAt: string | null;
  lastSeenAt: string | null;
  lastZoneCode: string | null;
  lastStatus: string | null;
}

export interface MarshalAlert {
  id: string;
  type: string;
  userId: string | null;
  zoneId: string | null;
  entityType: string | null;
  entityId: string | null;
  title: string;
  details: string | null;
  readAt: string | null;
  createdAt: string;
}
