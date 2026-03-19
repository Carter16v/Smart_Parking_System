import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../features/auth/presentation/login_page.dart';
import '../features/auth/state/auth_state.dart';
import '../features/home/presentation/home_page.dart';
import '../features/queue/presentation/queue_page.dart';
import '../features/record/presentation/record_violation_page.dart';
import '../features/sessions/presentation/active_sessions_page.dart';
import '../features/sessions/presentation/create_session_page.dart';
import '../features/settings/presentation/settings_page.dart';
import '../features/violations/presentation/open_violations_page.dart';

final appRouterProvider = Provider<GoRouter>((ref) {
  final isLoggedIn = ref.watch(authTokenProvider) != null;
  return GoRouter(
    initialLocation: '/login',
    routes: [
      GoRoute(
        path: '/login',
        builder: (context, state) => const MarshalLoginPage(),
      ),
      GoRoute(
        path: '/home',
        builder: (context, state) => const MarshalHomePage(navIndex: 0),
      ),
      GoRoute(
        path: '/violations/open',
        builder: (context, state) => const MarshalOpenViolationsPage(),
      ),
      GoRoute(
        path: '/sessions/active',
        builder: (context, state) => const MarshalActiveSessionsPage(),
      ),
      GoRoute(
        path: '/sessions/create',
        builder: (context, state) => const MarshalCreateSessionPage(),
      ),
      GoRoute(
        path: '/record',
        builder: (context, state) => const MarshalRecordViolationPage(),
      ),
      GoRoute(
        path: '/queue',
        builder: (context, state) => const MarshalQueuePage(),
      ),
      GoRoute(
        path: '/settings',
        builder: (context, state) => const MarshalSettingsPage(),
      ),
    ],
    redirect: (context, state) {
      final onLogin = state.matchedLocation == '/login';
      if (!isLoggedIn && !onLogin) return '/login';
      if (isLoggedIn && onLogin) return '/home';
      return null;
    },
  );
});
