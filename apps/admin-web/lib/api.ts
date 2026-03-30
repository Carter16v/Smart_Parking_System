const getBase = () => process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("rl_parking_token");
}

export function setToken(token: string) {
  if (typeof window === "undefined") return;
  localStorage.setItem("rl_parking_token", token);
}

export function clearToken() {
  if (typeof window === "undefined") return;
  localStorage.removeItem("rl_parking_token");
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
  const res = await fetch(`${base}${path}`, { ...options, headers });
  const data = res.status === 204 ? {} : await res.json().catch(() => ({}));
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

// Types matching API responses
export interface User {
  id: string;
  email: string;
  name: string | null;
  city?: string | null;
  role: "ADMIN" | "MOTORIST" | "MARSHAL";
}

export interface UserAdmin {
  id: string;
  email: string;
  name: string | null;
  suspended: boolean;
  createdAt: string;
  role: { id: string; code: string; name: string };
}

export type ZoneAvailability = "Available" | "Limited" | "Almost Full" | "Full";

export interface Zone {
  id: string;
  name: string;
  code: string;
  city?: string | null;
  ratePerMin: string;
  capacity: number;
  latitude: string | null;
  longitude: string | null;
  enabled?: boolean;
  peakMultiplier?: string | null;
  createdAt: string;
  updatedAt: string;
  activeSessions?: number;
  occupancyPercent?: number;
  availability?: ZoneAvailability;
  availabilityOverride?: string | null;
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

export interface VehicleInfo {
  id: string;
  make: string;
  model: string;
  color: string;
  year: number | null;
  vehicleType: "SEDAN" | "SUV" | "TRUCK" | "BUS" | "MOTORCYCLE";
  complianceScore: number;
  riskLevel: "LOW" | "MEDIUM" | "HIGH";
  user: {
    id: string;
    name: string | null;
    email: string;
    phone: string | null;
    suspended: boolean;
  } | null;
}

export interface PlateRecord {
  plateNumber: string;
  sessionCount: number;
  firstSeenAt: string | null;
  lastSeenAt: string | null;
  lastZoneCode: string | null;
  lastStatus: string | null;
  vehicleInfo: VehicleInfo | null;
}

export interface VehicleDetails {
  plateNumber: string;
  vehicle: {
    id: string;
    make: string;
    model: string;
    color: string;
    year: number | null;
    vehicleType: "SEDAN" | "SUV" | "TRUCK" | "BUS" | "MOTORCYCLE";
    complianceScore: number;
    riskLevel: "LOW" | "MEDIUM" | "HIGH";
    averageParkingDuration: number | null;
    overstayFrequency: number | null;
    paymentReliability: number | null;
    repeatOffenderFlag: boolean;
    totalRevenueCents: number;
    outstandingBalanceCents: number;
    totalFinesCents: number;
    lastPaymentAt: string | null;
    deviceLastUsed: string | null;
    lastLoginAt: string | null;
    favoriteZone: {
      id: string;
      name: string;
      code: string;
    } | null;
    plateRecognitionImage: string | null;
    insuranceVerified: boolean;
    pricingTier: string | null;
    corporateFleetId: string | null;
    createdAt: string;
    updatedAt: string;
  };
  user: {
    id: string;
    name: string | null;
    email: string;
    phone: string | null;
    suspended: boolean;
    createdAt: string;
  };
  analytics: {
    totalSessions: number;
    totalViolations: number;
    totalPaid: number;
    totalTransactions: number;
    complianceRate: number;
    violationRate: number;
    activeSession: {
      id: string;
      zone: {
        id: string;
        name: string;
        code: string;
        ratePerMin: number;
      };
      startedAt: string;
      status: string;
      paidMinutes: number;
      amountPaidCents: number | null;
    } | null;
  };
  violationHistory: Array<{
    id: string;
    sessionId: string;
    reason: string;
    violationType: string | null;
    fineAmountCents: number | null;
    notes: string | null;
    status: string;
    notedAt: string;
    notedBy: string | null;
    session: {
      id: string;
      startedAt: string;
      zone: { code: string } | null;
    };
  }>;
  paymentHistory: Array<{
    id: string;
    amountCents: number;
    status: string;
    createdAt: string;
    session: {
      id: string;
      startedAt: string;
      zone: { code: string } | null;
    };
  }>;
  recentSessions: Array<{
    id: string;
    zone: {
      id: string;
      name: string;
      code: string;
      ratePerMin: number;
    };
    startedAt: string;
    endedAt: string | null;
    status: string;
    paidMinutes: number;
    amountPaidCents: number | null;
  }>;
}

export interface Violation {
  id: string;
  sessionId: string;
  session: ParkingSession;
  reason: string;
  violationType?: string | null;
  notes?: string | null;
  fineAmountCents?: number | null;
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

export interface AuditLogEntry {
  id: string;
  action: string;
  entityType: string | null;
  entityId: string | null;
  userId: string | null;
  details: string | null;
  ip: string | null;
  createdAt: string;
}

export interface AuditLogsResponse {
  logs: AuditLogEntry[];
  total: number;
}

export interface DashboardStats {
  summary: {
    zones: number;
    totalSessions: number;
    activeSessions: number;
    totalViolations: number;
    totalRevenueCents: number;
    revenueTodayCents?: number;
    totalCapacity: number;
    totalAvailableSlots?: number;
    systemOccupancyPercent: number;
    availabilityCounts: Record<"Available" | "Limited" | "Almost Full" | "Full", number>;
    overstayCount: number;
    averageParkingDurationMinutes: number;
    systemStatus?: string;
    paymentAttempts?: number;
    paymentSuccessCount?: number;
    paymentFailedCount?: number;
    paymentSuccessRate?: number | null;
  };
  sessionsByDay: { date: string; sessions: number; label: string }[];
  revenueByDay: { date: string; revenueCents: number; label: string }[];
  violationsByReason: { reason: string; count: number }[];
  sessionsByZone: { zoneCode: string; count: number }[];
  sessionStatusBreakdown: { status: string; count: number }[];
  zoneHeatmap: {
    zoneId?: string;
    zoneCode: string;
    zoneName: string;
    capacity: number;
    activeSessions: number;
    occupancyPercent: number;
    availability: "Available" | "Limited" | "Almost Full" | "Full";
    congestionScore?: number;
    confidenceScore?: number;
    demandClass?: "low" | "medium" | "high" | "critical";
    suggestedRatePerMin?: number;
    latitude?: string | null;
    longitude?: string | null;
  }[];
  sessionsByHour: { hour: number; hourLabel: string; sessions: number }[];
}

export type SystemConfigKeys =
  | "billing_interval_seconds"
  | "grace_period_minutes"
  | "overstay_penalty_multiplier"
  | "peak_pricing_enabled"
  | "token_expiry_days"
  | "simulation_enabled"
  | "maintenance_mode"
  | "demand_weighting"
  | "prediction_threshold"
  | "simulation_event_factor"
  | "simulation_weather_factor"
  | "traffic_source_mode"
  | "notification_email_enabled"
  | "notification_email_to"
  | "rate_limit_max"
  | "rate_limit_window_ms";
export type SystemConfig = Record<SystemConfigKeys, string>;

export interface GuidanceZone {
  zoneId: string;
  code: string;
  name: string;
  capacity: number;
  activeSessions: number;
  occupancyPercent: number;
  availability: "Available" | "Limited" | "Almost Full" | "Full";
  trend: "filling" | "emptying" | "stable";
  trendDescription: string;
  likelyToFillInMinutes: number | null;
  congestionScore: number;
  confidenceScore: number;
  demandClass: "low" | "medium" | "high" | "critical";
  suggestedRatePerMin: number;
  recommendationScore: number;
  recommendationReason: string;
  ratePerMin: string;
  latitude: string | null;
  longitude: string | null;
}

export interface GuidanceSuggestion {
  zoneId: string;
  zoneCode: string;
  zoneName: string;
  rank: number;
  score: number;
  reason: string;
  occupancyPercent: number;
  congestionScore: number;
  suggestedRatePerMin: number;
}

export interface GuidanceResponse {
  zones: GuidanceZone[];
  suggestions: GuidanceSuggestion[];
  summary: {
    approach: string;
    trendWindowMinutes: number;
    modelVersion: string;
    predictionSource?: "ml" | "heuristic" | string;
    config: {
      demandWeighting: number;
      predictionThreshold: number;
      eventFactor: number;
      weatherFactor: number;
      peakPricingEnabled: boolean;
    };
  };
}

export interface PricingScenarioResponse {
  input: {
    demandMultiplier: number;
    eventFactor: number;
    weatherFactor: number;
    usePeakPricing: boolean;
    rounding: "per_minute" | "per_5_minutes";
  };
  results: Array<{
    zoneId: string;
    zoneCode: string;
    zoneName: string;
    occupancyPercent: number;
    currentRatePerMin: number;
    suggestedRatePerMin: number;
    projectedOccupancyChangePct: number;
    projectedRevenueDeltaPerHour: number;
  }>;
  generatedAt: string;
}

export interface WebhookLogEntry {
  id: string;
  source: string;
  event: string;
  payload: string | null;
  status: string;
  response: string | null;
  createdAt: string;
}

export interface OccupancySnapshotEntry {
  id: string;
  zoneId: string;
  occupied: number;
  recordedAt: string;
}

export interface ApiKeyRecord {
  id: string;
  name: string;
  keyPrefix: string;
  lastUsedAt: string | null;
  createdAt: string;
}

export interface TransactionRecord {
  id: string;
  sessionId: string;
  amountCents: number;
  status: string;
  gatewayRef: string | null;
  createdAt: string;
  session?: ParkingSession & { zone?: Zone };
}

export interface BannerAd {
  id: string;
  title: string | null;
  imageUrl: string;
  targetUrl: string | null;
  active: boolean;
  displayOrder: number;
  startsAt: string | null;
  endsAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TransactionsResponse {
  transactions: TransactionRecord[];
  total: number;
}

export interface WalletTopUpRequest {
  id: string;
  requestId: string;
  userId: string;
  user?: {
    id: string;
    email: string;
    name: string | null;
  } | null;
  amountCents: number;
  paidAt: string;
  paymentMethod: string;
  reference: string | null;
  notes: string | null;
  popUrl: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | string;
  reviewedAt: string | null;
  reviewedBy: string | null;
  reviewNote: string | null;
  createdAt: string;
}

export interface RevenueByZoneRow {
  zoneCode: string;
  zoneName: string;
  revenueCents: number;
  transactionCount: number;
}

export interface RevenueByZoneResponse {
  from?: string;
  to?: string;
  revenueByZone: RevenueByZoneRow[];
}

export interface MonthlyRevenueResponse {
  year: number;
  monthlyRevenue: { year: number; month: number; monthLabel: string; revenueCents: number }[];
}
