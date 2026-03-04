# IntelliPark Motorist App (Flutter)

Starter Flutter app scaffold aligned with backend APIs in `apps/api`.

## Included starter modules
- App bootstrap + Riverpod provider scope
- GoRouter setup (login -> home)
- Design tokens + basic modern theme
- Dio API client
- Auth interceptor (bearer token injection)
- Secure storage service for token persistence
- Auth repository + simple login screen
- Home placeholder screen

## Environment setup
Set API URL via dart-define (recommended):
- `flutter run --dart-define=API_BASE_URL=http://192.168.x.x:4000`

Fallback behavior in `lib/core/config/env.dart`:
- Android emulator: `http://10.0.2.2:4000`
- iOS simulator/macOS/web: `http://localhost:4000`

## Run
```bash
flutter pub get
flutter run
```

## Next steps
- Add refresh-token interceptor
- Add register/forgot/reset screens
- Add zones/guidance dashboard
- Add session management and payment flows
