# Guidance API (Flutter / Motorist integration)

Real-time parking availability and suggestions for the Motorist app. Uses **rule-based heuristics** (no ML).

## Auth

- **GET /api/guidance** and **GET /api/guidance/trends** require `Authorization: Bearer <token>` with a **MOTORIST** or **ADMIN** user (or valid API key with that role).

## Endpoints

### GET /api/guidance

Returns zones with current availability, short-term trends, and suggested zones to park.

**Response:**

- **zones**: Array of zone objects with:
  - `zoneId`, `code`, `name`, `capacity`, `activeSessions`, `occupancyPercent`
  - `availability`: `"Available" | "Limited" | "Almost Full" | "Full"`
  - `trend`: `"filling" | "emptying" | "stable"` (from session start/end in last 30 min)
  - `trendDescription`: e.g. "Likely to fill in ~30 min.", "Spaces freeing up."
  - `likelyToFillInMinutes`: `number | null` (only when trend is filling and occupancy high)
  - `ratePerMin`, `latitude`, `longitude`
- **suggestions**: Top 5 zones to park (lowest occupancy first), with `zoneCode`, `zoneName`, `rank`, `reason`, `occupancyPercent`, `availability`
- **summary**: `approach` (heuristics description), `trendWindowMinutes` (30)

### GET /api/guidance/trends

Lighter payload: only per-zone trend and occupancy (for polling).

**Response:**

- **trends**: Array of `{ zoneCode, zoneId, occupancyPercent, availability, trend, likelyToFillInMinutes }`
- **updatedAt**: ISO timestamp

## How suggestions and trends are generated (heuristics)

1. **Current availability**  
   From active session count per zone: `occupancyPercent = (activeSessions / capacity) * 100`. Mapped to buckets: &lt;25% Available, &lt;50% Limited, &lt;75% Almost Full, else Full. Admin can override per zone via `availabilityOverride`.

2. **Trend (filling / emptying / stable)**  
   In the last **30 minutes** per zone:
   - Count sessions that **started** (`startedAt >= now - 30 min`).
   - Count sessions that **ended** (`endedAt >= now - 30 min`).
   - Net = started − ended. If net &gt; 0 → **filling**; net &lt; 0 → **emptying**; else **stable**.

3. **“Likely to fill in ~X min”**  
   When trend is **filling**:
   - If occupancy ≥ 90% → “may be full soon”, `likelyToFillInMinutes: 15`
   - If occupancy ≥ 60% → “Likely to fill in ~30 min”, `likelyToFillInMinutes: 30`
   - Else → “Occupancy rising”, `likelyToFillInMinutes: 45`

4. **Suggestions**  
   Zones sorted by `occupancyPercent` ascending (most available first). Top 5 returned with a short `reason` (e.g. “Most available”, “Good availability”, “Spaces freeing up”).

No ML model or training data; all logic is deterministic from current and recent session data.
