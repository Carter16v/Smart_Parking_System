# IntelliPark Motorist Flutter Implementation Plan

## 1) Technical Decisions

### Stack
- Flutter (stable)
- State management: Riverpod (recommended)
- HTTP client: Dio
- Secure token storage: flutter_secure_storage
- Local cache/offline: Hive (or Drift if relational queries are needed later)
- Maps: google_maps_flutter
- Notifications: firebase_messaging + flutter_local_notifications

### Why this setup
- Riverpod gives clean testable architecture without heavy boilerplate.
- Dio supports interceptors needed for JWT refresh flow.
- Secure storage is mandatory for tokens and sensitive session data.

## 2) App Architecture

Use **feature-first clean architecture**:

- `features/*` for each business domain
- `core/*` for shared foundation
- `app/*` for routing, app bootstrap, themes

### Recommended folder structure

```text
lib/
  app/
    app.dart
    router.dart
    theme/
      app_theme.dart
      tokens.dart
  core/
    config/
      env.dart
    constants/
    errors/
    networking/
      dio_client.dart
      auth_interceptor.dart
      refresh_interceptor.dart
    storage/
      secure_storage_service.dart
      cache_service.dart
    utils/
  features/
    auth/
      data/
      domain/
      presentation/
    profile/
    vehicles/
    zones/
    guidance/
    sessions/
    payments/
    violations/
    history/
    notifications/
```

## 3) API Mapping (to existing backend)

Base URL from environment:
- dev: `http://localhost:4000` (or LAN IP for device testing)

### Auth
- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/refresh`
- `POST /api/auth/logout`
- `POST /api/auth/forgot-password`
- `POST /api/auth/reset-password`
- `GET /api/auth/me`

### Zones / Guidance
- `GET /api/zones`
- `GET /api/guidance`
- `GET /api/guidance/trends`

### Sessions / Billing
- `POST /api/sessions` (if motorist allowed by policy, else dedicated endpoint later)
- `GET /api/sessions`
- `GET /api/sessions/:id`
- `PATCH /api/sessions/:id`

### Payments
- `POST /api/payments/initiate`
- `POST /api/payments/retry/:id`
- `GET /api/transactions`

### Violations
- `GET /api/violations`
- `GET /api/violations/:id`

### Plates/Vehicles (confirm policy)
- `GET /api/plates`
- `GET /api/plates/:plateNumber`
- `GET /api/vehicles` (currently admin-only on backend; likely needs motorist endpoint)

## 4) Sprint Plan

## Sprint 1: Foundation + Auth
- Initialize Flutter project skeleton.
- Implement app routing and base theme.
- Build auth screens: login/register/forgot/reset.
- Add secure JWT + refresh token storage.
- Implement Dio interceptors:
  - attach bearer token
  - auto-refresh on 401
  - force logout on refresh failure
- Add guarded routes.

Deliverable:
- User can authenticate and stay signed in securely.

## Sprint 2: Home + Guidance + Zone List
- Build Home screen with:
  - active session summary
  - recommendation card
  - nearby zones list
- Integrate `/api/guidance` and `/api/zones`.
- Add status chips and risk indicators from guidance data.
- Add pull-to-refresh + timed refresh.

Deliverable:
- Real-time + predicted availability visible in app.

## Sprint 3: Start/Manage Session + Micro-Billing UI
- Build flow:
  - select zone
  - select vehicle
  - set duration/open-ended
  - confirm and start
- Active session screen:
  - timer
  - elapsed/remaining
  - accumulating cost display
  - extend/end actions

Deliverable:
- End-to-end parking session lifecycle in UI.

## Sprint 4: Payments + Transactions
- Build payment initiation flow from active session.
- Add payment result states and retry.
- Build transaction history list and details.
- Surface receipt/reference details.

Deliverable:
- Full payment UX wired to backend payment APIs.

## Sprint 5: Violations + History + Settings
- Build:
  - active violations
  - violation history and detail
  - parking history (filters by date/zone)
  - profile + vehicle management + notification preferences

Deliverable:
- Motorist can view and manage records and fines.

## Sprint 6: Map + Notifications + Offline
- Add Google map with zone markers and status colors.
- Add navigation handoff to device maps.
- Add push notification handlers and local reminders.
- Add offline cache for latest zone/guidance/session state.

Deliverable:
- Production-quality mobility and reliability layer.

## 5) UI Implementation Rules

- Reuse design tokens in one place (`tokens.dart`).
- Standardize core widgets:
  - `StatusChip`
  - `MetricCard`
  - `SessionSummaryCard`
  - `PrimaryActionBar`
- Keep all critical actions visible without deep nesting.
- Use skeleton loading, not spinner-only pages.

## 6) Environment & Config

Add `.env` keys:
- `API_BASE_URL`
- `GOOGLE_MAPS_API_KEY`
- `FIREBASE_PROJECT_ID` (and platform configs)

For simulator/device:
- iOS simulator can use localhost mapping rules.
- Android emulator uses `10.0.2.2` for host machine.
- Physical device should use machine LAN IP.

## 7) Testing Strategy

### Unit tests
- token refresh flow
- cost/time calculators
- recommendation mapping

### Widget tests
- auth forms validation
- session active card states
- payment retry states

### Integration tests
- login -> home -> start session -> initiate payment -> history appears
- expired token -> refresh -> retry request success

## 8) Risks & Mitigations

- Backend role restrictions may block some motorist flows.
  - Mitigation: align early on motorist-specific vehicle/session endpoints.
- Device geolocation and maps setup complexity.
  - Mitigation: ship list-based zone flow first, map in Sprint 6.
- Payment UX complexity.
  - Mitigation: keep robust state machine (`idle`, `initiating`, `processing`, `success`, `failed`).

## 9) First Build Order (Immediate)

1. Project scaffold + routing + theme tokens
2. Auth and secure token flow
3. Home (guidance/zones) with modern cards
4. Active session screen
5. Payment initiation and retry

This order gives a usable, demo-ready motorist app quickly while preserving clean architecture for expansion.
