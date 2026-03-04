import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../data/auth_repository.dart';

enum AuthStatus {
  unknown,
  authenticated,
  unauthenticated,
}

class AuthController extends Notifier<AuthStatus> {
  @override
  AuthStatus build() {
    _load();
    return AuthStatus.unknown;
  }

  Future<void> _load() async {
    final signedIn = await ref.read(authRepositoryProvider).isSignedIn();
    state = signedIn ? AuthStatus.authenticated : AuthStatus.unauthenticated;
  }

  Future<Map<String, dynamic>> login({
    required String email,
    required String password,
  }) async {
    final response =
        await ref.read(authRepositoryProvider).login(email: email, password: password);
    state = AuthStatus.authenticated;
    return response;
  }

  Future<void> register({
    required String email,
    required String password,
    String? name,
  }) async {
    await ref.read(authRepositoryProvider).register(
          email: email,
          password: password,
          name: name,
        );
    state = AuthStatus.authenticated;
  }

  Future<void> logout() async {
    await ref.read(authRepositoryProvider).logout();
    state = AuthStatus.unauthenticated;
  }
}

final authControllerProvider = NotifierProvider<AuthController, AuthStatus>(
  AuthController.new,
);
