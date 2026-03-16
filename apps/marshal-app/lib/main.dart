import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'app/app.dart';
import 'core/storage/auth_session_store.dart';
import 'features/auth/state/auth_state.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();

  final sessionStore = AuthSessionStore();
  final (storedToken, storedUserId) = await sessionStore.load();
  final token = (storedToken ?? '').trim();
  final userId = (storedUserId ?? '').trim();

  runApp(
    ProviderScope(
      overrides: [
        authTokenProvider.overrideWith((ref) => token.isEmpty ? null : token),
        authUserIdProvider.overrideWith((ref) => userId.isEmpty ? null : userId),
      ],
      child: const MarshalApp(),
    ),
  );
}
