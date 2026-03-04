# IntelliPark Motorist Flutter App Features

## Purpose
This document defines the product scope and implementation-ready feature requirements for the Motorist Flutter app.

It is designed to align with existing backend APIs in `apps/api` and support phased delivery from MVP to advanced features.

## Product Goals
- Help motorists find parking quickly using real-time + predicted availability.
- Provide transparent micro-billing and payments.
- Reduce violations through timely alerts and clear session controls.
- Maintain secure authentication/session management on mobile.

## Target Users
- Registered motorists with one or more vehicles.
- Returning motorists who need quick session start/extend/pay flows.

## Feature Modules

### 1) Authentication & Account Management
- Register with email (phone optional extension).
- Login with JWT access token + refresh token.
- Forgot password and reset password flow.
- Logout and token/session cleanup.
- Profile update (name/phone).
- Manage multiple vehicles (plate numbers).
- Optional: biometric unlock for app re-entry.

### 2) Home Dashboard
- Show nearby zones with:
  - availability status (`Available`, `Limited`, `Almost Full`, `Full`)
  - occupancy percentage
  - predicted congestion level
  - smart recommended zone
- Show active session card if user currently parked:
  - zone
  - start time
  - expected expiry
  - live cost/countdown summary

### 3) Map Experience
- Google Maps with parking zones and status colors.
- Tap marker for zone details and rates.
- Distance from current location to selected zone.
- Open external navigation (Google/Apple Maps).
- Optional extensions: heatmap overlay, route suggestion.

### 4) Real-Time Availability & Prediction
- Current occupancy and available slots by zone.
- Short-term trend (next 30 minutes).
- Risk indicator for likely fill-up.
- Auto-refresh data while on dashboard/map.

### 5) Start / Manage Parking Session
- Select zone and vehicle plate.
- Choose duration or open-ended start.
- Show rate and estimate before confirmation.
- Start session and show active timer.
- Extend session from active session screen.

### 6) Micro-Billing
- Per-minute/fractional billing display.
- Real-time accumulating cost.
- Grace period messaging.
- Overstay warning once threshold exceeded.

### 7) Payments
- Card sandbox payment integration.
- Payment status and confirmation.
- Retry for failed payments.
- Transaction history and receipt view.
- Optional: saved cards, wallet, auto-pay.

### 8) Notifications
- Session started.
- Expiry warning (example: 10 minutes before).
- Session expired.
- Payment success/failure.
- Violation issued.
- Optional: predictive congestion reminders.

### 9) Parking History
- Past sessions list with filters (date/zone).
- Totals: duration and amount spent.
- Receipt links and payment references.

### 10) Violations & Fines
- View active and historical violations.
- Show violation amount/status and metadata.
- Pay fines.
- Optional evidence/media preview.

### 11) Smart Recommendation Engine
- Suggest:
  - least busy nearby zone
  - lowest current cost
  - best predicted availability
  - shortest walking distance (when available)

### 12) Profile & Settings
- Personal details.
- Vehicle management.
- Notification toggles.
- Optional: theme mode, language.

### 13) Offline Behavior (Optional)
- Cache latest zone/session data.
- Show last-updated timestamps.
- Queue actions when safe and sync on reconnect.

### 14) Security Requirements
- Secure token storage (Flutter secure storage).
- Refresh-token flow with expiry handling.
- Input validation for all forms.
- Force logout on invalid/expired refresh.

## MVP Scope (Recommended)
- Auth (login/register/forgot/reset/logout)
- Vehicle management
- Zone list + prediction summary
- Start/active/extend session
- Payment + transaction history
- Violations list + pay fine

## Phase 2 Scope
- Map integration
- Notifications
- Recommendation ranking improvements
- Offline cache/sync
- Biometric unlock

