# System Architecture & Tech Stack

## Overview

The system is split into:

- **Python** — Guidance simulation (ML/heuristics), micro-billing logic, payment gateway integration.
- **TypeScript (Admin)** — Web admin dashboard + **single API** used by the admin UI and by the mobile apps.
- **Dart (Flutter)** — Motorist app and Marshal app.

The **Admin side** (TypeScript) acts as both the **web interface** for operators and the **API gateway** for the Motorist and Marshal apps.

---

## High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         ADMIN SIDE (TypeScript)                          │
│  ┌─────────────────────┐         ┌─────────────────────────────────┐   │
│  │   Admin Web App     │         │      API Server (Node.js)         │   │
│  │   (React/Next.js    │ ◄─────► │  • REST/API for all clients       │   │
│  │    or similar)      │         │  • Auth, sessions, zones, etc.    │   │
│  └─────────────────────┘         └──────────────┬──────────────────┘   │
└─────────────────────────────────────────────────┼───────────────────────┘
                                                  │
                    ┌─────────────────────────────┼─────────────────────────────┐
                    │                             │                             │
                    ▼                             ▼                             ▼
         ┌──────────────────┐         ┌──────────────────┐         ┌──────────────────┐
         │  Motorist App    │         │   Marshal App    │         │  Python Services  │
         │  (Flutter/Dart)  │         │  (Flutter/Dart)  │         │  (Guidance,       │
         └──────────────────┘         └──────────────────┘         │   Billing,        │
                                                                    │   Payment)        │
                                                                    └────────┬─────────┘
                                                                             │
                                                                             ▼
                                                                    ┌──────────────────┐
                                                                    │  MySQL / Queue / │
                                                                    │  Payment Sandbox  │
                                                                    └──────────────────┘
```

- **Admin Web** and **Mobile apps** all call the **same TypeScript API**.
- The **API server** orchestrates business flows and, where needed, calls **Python services** (guidance, billing, payment).

---

## 1. Admin Side (TypeScript) — Web + API

The Admin side is implemented in **TypeScript** and has two parts:

### 1.1 API Server (Node.js + TypeScript)

- **Role:** Single backend for the admin dashboard and for the Motorist and Marshal apps.
- **Responsibilities:**
  - REST (or GraphQL) API: auth, parking sessions, zones, availability, payments, violations.
  - Authentication/authorisation (e.g. JWT) for admin, motorists, and marshals.
  - Orchestration: call Python services for guidance, billing, and payment; persist data in the shared DB.
- **Suggested stack:** Node.js with **Express** or **Fastify**, **TypeScript**, optional **tRPC** or **OpenAPI** for contracts.

### 1.2 Admin Web App (TypeScript)

- **Role:** Web UI for operators to manage the system.
- **Typical features:**
  - Zones and pricing.
  - Sessions, payments, and violations.
  - Availability/occupancy and guidance config.
  - Reports and basic analytics.
- **Suggested stack:** **React** with **TypeScript** (e.g. **Next.js** for SSR/routing and API proxy if needed), or **Vue 3 + TypeScript** (e.g. **Nuxt**).

**Summary:** One TypeScript codebase can contain both the API server and the admin frontend (e.g. monorepo with `apps/api` and `apps/admin-web`), or two repos that share types and contracts.

---

## 2. Python Services

- **Guidance module:** ML or heuristic-based availability and trends; exposes an HTTP or internal API used by the TypeScript API.
- **Micro-billing:** Fractional-time fee calculation, session lifecycle, rules; can run as a library or a small service called by the API.
- **Payment gateway:** Sandbox integration (e.g. Stripe/PayStack); called by the API or by a Python billing service.

The TypeScript API is the single entry point for clients; it delegates to these Python components and stores results in the shared database.

---

## 3. Mobile Apps (Dart / Flutter)

- **Motorist app:** Guidance (availability/trends), start/stop session, pay, notifications — all via the **TypeScript API**.
- **Marshal app:** Verify sessions, record violations — via the **TypeScript API**.

Both apps use **Dart** and **Flutter**, sharing code where possible (e.g. API client, auth, models).

---

## 4. Data and Integration Flow

| Flow | Path |
|------|------|
| Motorist opens app, sees availability | Motorist App → API (TS) → Python Guidance → API → App |
| Motorist starts session & pays | Motorist App → API (TS) → Python Billing + Payment → API → App |
| Marshal checks plate/session | Marshal App → API (TS) → (DB + optional Python) → API → App |
| Admin views sessions/violations | Admin Web → API (TS) → DB → API → Admin Web |

---

## 5. Suggested Repo / Folder Layout

```
rl_parking/
├── apps/
│   ├── api/                 # TypeScript API (Node) — for admin + apps
│   ├── admin-web/           # TypeScript Admin web (React/Next or Vue/Nuxt)
│   ├── motorist-app/        # Flutter (Dart) — Motorist
│   └── marshal-app/         # Flutter (Dart) — Marshal
├── services/                # Python services (or single service)
│   ├── guidance/            # ML/heuristics, availability API
│   ├── billing/             # Micro-billing logic
│   └── payment/             # Payment gateway sandbox integration
├── PROJECT_OBJECTIVES.md
└── ARCHITECTURE.md          # This file
```

You can start by implementing the **Admin side** (API + admin web); once the API and auth are in place, the Flutter apps and Python services can plug into the same API.

---

## 6. Tech Stack Summary

| Layer | Technology | Purpose |
|-------|------------|--------|
| **Admin – API** | TypeScript, Node.js (Express/Fastify) | Single API for web + mobile apps |
| **Admin – Web** | TypeScript, React (Next.js) or Vue (Nuxt) | Operator dashboard |
| **Mobile** | Dart, Flutter | Motorist app, Marshal app |
| **Backend logic** | Python | Guidance, micro-billing, payment sandbox |
| **Data** | **MySQL** (primary); optional Redis for cache/queue | Persistence; cache/queue if needed |

---

*Document version: 1.0 — Admin (web + API), Python services, Flutter apps.*
