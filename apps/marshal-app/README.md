# IntelliPark Marshal App (Flutter)

This is a new mobile marshal app scaffold that connects to the same API used by:

- motorist app (`apps/motorist-app`)
- admin web (`apps/admin-web`)

## What is included

- Marshal login (`/api/auth/login`)
- Role gate (allows `MARSHAL` or `ADMIN`)
- Basic dashboard pulling:
  - open violations from `/api/violations?status=OPEN`
  - active sessions from `/api/sessions?status=ACTIVE`

## Run locally

```bash
cd apps/marshal-app
flutter pub get
flutter run --dart-define=API_BASE_URL=http://127.0.0.1:4000
```

For physical Android device on same Wi-Fi:

```bash
flutter run --dart-define=API_BASE_URL=http://<your-lan-ip>:4000
```

Or with adb reverse:

```bash
adb reverse tcp:4000 tcp:4000
flutter run --dart-define=API_BASE_URL=http://127.0.0.1:4000
```

## Next suggested steps

- Persist auth token securely (`flutter_secure_storage`)
- Add violation issue flow (`POST /api/violations`)
- Add live sessions/zone actions for marshals
