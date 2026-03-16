# RL Parking — Admin Web & API

Admin side: **TypeScript API** (Node.js + Express) + **Admin web** (Next.js). Database: **MySQL**. Auth uses **roles and permissions** (seeded).

## Prerequisites

- Node.js 18+
- MySQL 8+ (local or remote)

## 1. API (`apps/api`)

### Setup

```bash
cd apps/api
cp .env.example .env
# Edit .env: set DATABASE_URL and JWT_SECRET
# Example: mysql://root:yourpassword@localhost:3306/rl_parking
```

### Database: create, migrate, seed

```bash
npm install
npx prisma generate

# Create the database (uses DATABASE_URL from .env)
npm run db:create

# Run migrations (creates tables)
npm run db:migrate:deploy

# Seed roles, permissions, and users
npm run db:seed
```

**Seeded data:**

- **Permissions** — e.g. `zones.read`, `zones.manage`, `sessions.read`, `violations.create`, etc.
- **Roles** — ADMIN (all permissions), MARSHAL (enforcement), MOTORIST (guidance/payment), each linked to permissions.
- **Users:**
  - `admin@rlparking.local` / `admin123` (ADMIN)
  - `marshal@rlparking.local` / `marshal123` (MARSHAL)
  - `motorist@rlparking.local` / `motorist123` (MOTORIST)
- **Sample zone** — A1 (Main Lot), if no zones exist.

### Run

```bash
npm run dev
```

API: **http://localhost:4000**  
Health: http://localhost:4000/health

## 2. Admin Web (`apps/admin-web`)

### Setup

```bash
cd apps/admin-web
cp .env.local.example .env.local
# NEXT_PUBLIC_API_URL=http://localhost:4000 (default)
npm install
```

### Run

```bash
npm run dev
```

Admin UI: **http://localhost:3000**

Log in with `admin@rlparking.local` / `admin123`, then use **Dashboard**, **Zones**, **Sessions**, and **Violations**.

## ML guidance commands (repo root)

You can train and run the guidance service from the repo root:

```bash
# Install/update Python deps used by services/guidance
npm run ml:install

# Train model from occupancy snapshots (uses DATABASE_URL)
npm run ml:train -- --horizon-minutes 30

# Run inference service on :8001
npm run ml:serve
```

Training outputs are saved in `services/guidance/models/`.

## API endpoints (summary)

| Path | Method | Auth | Description |
|------|--------|------|-------------|
| `/api/auth/login` | POST | — | Login (email, password) |
| `/api/auth/me` | GET | Bearer | Current user |
| `/api/auth/register` | POST | — | Register (email, password, name, roleCode) |
| `/api/zones` | GET | — | List zones |
| `/api/zones` | POST | Admin | Create zone |
| `/api/zones/:id` | PATCH | Admin | Update zone |
| `/api/zones/:id` | DELETE | Admin | Delete zone |
| `/api/sessions` | GET | Admin/Marshal | List sessions (optional ?status=) |
| `/api/violations` | GET | Admin/Marshal | List violations |
| `/api/violations` | POST | Admin/Marshal | Create violation |

Register body: `{ "email", "password", "name?", "roleCode": "ADMIN" | "MARSHAL" | "MOTORIST" }`.

## Project layout

```
rl_parking/
├── apps/
│   ├── api/                    # Node + Express + Prisma (MySQL)
│   │   ├── prisma/
│   │   │   ├── migrations/     # SQL migrations
│   │   │   ├── schema.prisma
│   │   │   └── seed.ts         # Permissions, roles, users, sample zone
│   │   └── scripts/
│   │       └── create-database.ts
│   └── admin-web/              # Next.js admin UI
├── ARCHITECTURE.md
├── PROJECT_OBJECTIVES.md
└── README.md
```
