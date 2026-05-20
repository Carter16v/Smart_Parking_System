## Local setup — required tools

This project is a monorepo with:
- **API**: `apps/api` (Node.js + Express + TypeScript + Prisma)
- **Web UIs**: `apps/admin-web` and `apps/marshal-web` (Next.js)
- **Mobile apps**: `apps/motorist-app` and `apps/marshal-app` (Flutter/Dart)
- **ML guidance**: `services/guidance` (Python)

---

## 1) Core tools (everyone)

- **Git**
  - Check: `git --version`
- **Node.js (>= 18; recommended 20 LTS) + npm**
  - Check: `node -v` and `npm -v`
- **MySQL (>= 8)**
  - Check: `mysql --version`

---

## 2) API + Prisma tools

- **Prisma CLI** (installed via npm in `apps/api`)
  - Use via: `npx prisma ...`
- **TypeScript build tooling** (installed via npm in `apps/api`)

---

## 3) Web UI tools (Admin + Marshal)

- **Next.js tooling** (installed via npm in each web app)
  - `apps/admin-web`
  - `apps/marshal-web`

---

## 4) Mobile apps tools (Flutter)

- **Flutter SDK**
  - Check: `flutter --version`
  - Check environment: `flutter doctor`
- **Android Studio / Android SDK** (for Android builds) or **Xcode** (for iOS builds)

---

## 5) Python (ML guidance)

- **Python 3.9+** (recommended: 3.10/3.11)
  - Check: `python3 --version`
- **pip**
  - Check: `python3 -m pip --version`

If you run the training/inference service locally, you’ll also need the Python deps used by `services/guidance/` (pandas, numpy, scikit-learn, sqlalchemy, etc.).

---

## 6) Optional (recommended) tools

- **PM2** (process manager; mainly for servers, but useful locally)
  - Install: `npm i -g pm2`
  - Check: `pm2 -v`
- **Nginx** (reverse proxy; server/deploy usage)
  - Check: `nginx -v`

---

## Quick-start checks (copy/paste)

```bash
git --version
node -v
npm -v
mysql --version
python3 --version
flutter --version
```

---

## Next steps (running the apps)

Use the project docs for run commands and env files:
- `README.md` (local dev quickstart for API + admin web)
- `SERVER_SETUP.md` (Ubuntu + nginx + pm2 deployment)

