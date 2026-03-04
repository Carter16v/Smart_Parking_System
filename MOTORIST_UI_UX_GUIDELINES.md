# IntelliPark Motorist UI/UX Guidelines

## Design Intent
Build a modern, trustworthy, practical mobile experience.  
The UI should feel product-grade, not template-like: clean hierarchy, clear spacing, predictable interactions, and minimal visual noise.

## Visual Direction
- Tone: calm, clear, utility-first.
- Style: rounded cards, subtle elevation, strong typography hierarchy.
- Density: compact but readable for in-car/quick-glance use.
- Motion: short, purposeful transitions only.

## Core UX Principles
- One primary action per screen.
- Show state immediately (loading/empty/error/success).
- Keep parking-critical info above the fold:
  - zone status
  - time remaining
  - current cost
  - next recommended action
- Avoid modal-heavy flows when a dedicated screen is clearer.

## Color & Status System
- Availability:
  - Green = available
  - Amber = limited
  - Red = full/high risk
- Session state:
  - Active = primary accent + timer emphasis
  - Expiring = warning color + countdown prominence
  - Expired = danger color + clear CTA
- Never rely on color alone; include labels/icons.

## Key Screen Patterns

### Home
- Top summary card:
  - active session status (if any)
  - time left / overstay indicator
  - quick action (`Extend`, `Pay`, `End`)
- Zone recommendation module directly below summary.
- Nearby zones list with compact status chips and distance.

### Zone Detail
- Hero section:
  - zone name/code
  - occupancy and prediction
  - rate info
- Sticky bottom CTA: `Start Parking`.

### Start Session
- Step layout:
  1. choose zone
  2. choose vehicle
  3. choose duration
  4. confirm estimate
- Final confirmation should clearly show expected rate/cost policy.

### Active Session
- Large timer and accumulating cost.
- Prominent actions:
  - `Extend`
  - `Pay`
  - `End Session`
- Secondary details in collapsible panel (start time, zone, plate).

### Payments
- Transaction status timeline:
  - initiated -> processing -> success/failed
- If failed, show clear retry CTA and reason.

### Violations
- Split by tabs/segments:
  - Active
  - History
- Fine amount + due status must be visible at list level.

## Components to Standardize
- Status chips (`Available`, `Limited`, `Full`, `Expiring`, `Paid`).
- Metric card (label + value + helper text).
- Empty state template.
- Error state with retry.
- Sticky bottom primary CTA container.
- Skeleton loaders for lists/cards.

## Content Guidelines
- Use plain, direct copy.
- Avoid technical wording in user-facing text.
- Examples:
  - `Parking time ends in 12 min`
  - `Zone likely full in 30 min`
  - `Payment failed. Try again.`

## Accessibility Baseline
- Minimum touch target: 44x44.
- Respect dynamic text scaling.
- Contrast-safe status palettes.
- Semantic labels for critical controls (timer, pay, extend).

## Flutter Implementation Notes
- Use a design token layer for:
  - spacing
  - radii
  - colors
  - typography sizes
- Keep reusable widgets for:
  - `StatusChip`
  - `MetricCard`
  - `SessionSummaryCard`
  - `PrimaryCTAButton`
- Use consistent loading strategy across screens (skeleton before spinner).

## Anti-Patterns to Avoid
- Over-designed gradients everywhere.
- Too many card styles on one screen.
- Hidden critical actions in overflow menus.
- Showing stale data without timestamp.

