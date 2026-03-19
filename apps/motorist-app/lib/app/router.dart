import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../features/auth/presentation/auth_controller.dart';
import '../features/auth/presentation/forgot_password_page.dart';
import '../features/auth/presentation/login_page.dart';
import '../features/auth/presentation/role_select_page.dart';
import '../features/auth/presentation/register_page.dart';
import '../features/home/presentation/home_page.dart';
import '../features/profile/presentation/profile_page.dart';
import '../features/sessions/presentation/active_session_page.dart';
import '../features/sessions/presentation/session_history_page.dart';
import '../features/sessions/presentation/start_session_page.dart';
import '../features/settings/presentation/settings_page.dart';
import '../features/transactions/presentation/transaction_history_page.dart';
import '../features/vehicles/presentation/add_vehicle_page.dart';
import '../features/vehicles/presentation/vehicles_page.dart';
import '../features/violations/presentation/violations_page.dart';
import '../features/wallet/presentation/wallet_page.dart';
import '../features/wallet/presentation/wallet_topup_request_page.dart';
import '../features/zones/presentation/zones_map_page.dart';
import '../features/zones/presentation/free_bays_page.dart';

final appRouterProvider = Provider<GoRouter>((ref) {
  final authStatus = ref.watch(authControllerProvider);
  return GoRouter(
    initialLocation: '/entry',
    routes: [
      GoRoute(
        path: '/entry',
        builder: (context, state) => const RoleSelectPage(),
      ),
      GoRoute(
        path: '/login',
        builder: (context, state) => const LoginPage(),
      ),
      GoRoute(
        path: '/forgot-password',
        builder: (context, state) => const ForgotPasswordPage(),
      ),
      GoRoute(
        path: '/register',
        builder: (context, state) => const RegisterPage(),
      ),
      GoRoute(
        path: '/home',
        builder: (context, state) => const HomePage(),
      ),
      GoRoute(
        path: '/vehicles',
        builder: (context, state) => const VehiclesPage(),
      ),
      GoRoute(
        path: '/vehicles/add',
        builder: (context, state) => const AddVehiclePage(),
      ),
      GoRoute(
        path: '/session/start',
        builder: (context, state) => StartSessionPage(
          initialZoneId: state.uri.queryParameters['zoneId'],
        ),
      ),
      GoRoute(
        path: '/session/active',
        builder: (context, state) => ActiveSessionPage(
          initialZoneId: state.uri.queryParameters['zoneId'],
        ),
      ),
      GoRoute(
        path: '/sessions/history',
        builder: (context, state) => const SessionHistoryPage(),
      ),
      GoRoute(
        path: '/settings',
        builder: (context, state) => const SettingsPage(),
      ),
      GoRoute(
        path: '/profile',
        builder: (context, state) => const ProfilePage(),
      ),
      GoRoute(
        path: '/transactions/history',
        builder: (context, state) => const TransactionHistoryPage(),
      ),
      GoRoute(
        path: '/violations',
        builder: (context, state) => const ViolationsPage(),
      ),
      GoRoute(
        path: '/wallet',
        builder: (context, state) => const WalletPage(),
      ),
      GoRoute(
        path: '/wallet/topup-request',
        builder: (context, state) => const WalletTopUpRequestPage(),
      ),
      GoRoute(
        path: '/zones/map',
        builder: (context, state) => const ZonesMapPage(),
      ),
      GoRoute(
        path: '/zones/free-bays',
        builder: (context, state) => const FreeBaysPage(),
      ),
    ],
    redirect: (context, state) {
      final onAuthPage =
          state.matchedLocation == '/entry' ||
          state.matchedLocation == '/login' ||
          state.matchedLocation == '/register' ||
          state.matchedLocation == '/forgot-password';
      if (authStatus == AuthStatus.unknown) return null;
      if (authStatus == AuthStatus.unauthenticated && !onAuthPage) return '/entry';
      if (authStatus == AuthStatus.authenticated && onAuthPage) return '/home';
      return null;
    },
    errorBuilder: (context, state) => Scaffold(
      body: Center(
        child: Text('Route error: ${state.error}'),
      ),
    ),
  );
});
