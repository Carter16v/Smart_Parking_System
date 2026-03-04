import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/networking/dio_client.dart';
import '../../../core/storage/secure_storage_service.dart';

class AuthRepository {
  AuthRepository(this._dio, this._storage);
  final Dio _dio;
  final SecureStorageService _storage;

  Future<Map<String, dynamic>> login({
    required String email,
    required String password,
  }) async {
    final res = await _dio.post<Map<String, dynamic>>(
      '/api/auth/login',
      data: {'email': email, 'password': password},
    );
    final data = res.data ?? {};
    final token = data['token'] as String?;
    final refreshToken = data['refreshToken'] as String?;
    if (token == null || refreshToken == null) {
      throw Exception('Invalid login response');
    }
    await _storage.saveTokens(accessToken: token, refreshToken: refreshToken);
    return {
      'statusCode': res.statusCode,
      'data': data,
    };
  }

  Future<void> register({
    required String email,
    required String password,
    String? name,
  }) async {
    final res = await _dio.post<Map<String, dynamic>>(
      '/api/auth/register',
      data: {
        'email': email,
        'password': password,
        'name': name,
        'roleCode': 'MOTORIST',
      },
    );
    final data = res.data ?? {};
    final token = data['token'] as String?;
    final refreshToken = data['refreshToken'] as String?;
    if (token == null || refreshToken == null) {
      throw Exception('Invalid register response');
    }
    await _storage.saveTokens(accessToken: token, refreshToken: refreshToken);
  }

  Future<bool> isSignedIn() async {
    final token = await _storage.readAccessToken();
    return token != null && token.isNotEmpty;
  }

  Future<void> logout() async {
    final refreshToken = await _storage.readRefreshToken();
    if (refreshToken != null) {
      try {
        await _dio.post('/api/auth/logout', data: {'refreshToken': refreshToken});
      } catch (_) {}
    }
    await _storage.clearTokens();
  }
}

final authRepositoryProvider = Provider<AuthRepository>((ref) {
  return AuthRepository(
    ref.read(dioProvider),
    ref.read(secureStorageProvider),
  );
});
