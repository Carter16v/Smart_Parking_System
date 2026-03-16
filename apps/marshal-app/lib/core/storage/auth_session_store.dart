import 'package:shared_preferences/shared_preferences.dart';

class AuthSessionStore {
  static const _tokenKey = 'marshal_auth_token';
  static const _userIdKey = 'marshal_auth_user_id';
  static const _lastEmailKey = 'marshal_last_email';

  Future<void> save({
    required String token,
    required String userId,
    String? email,
  }) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_tokenKey, token);
    if (userId.isNotEmpty) {
      await prefs.setString(_userIdKey, userId);
    } else {
      await prefs.remove(_userIdKey);
    }
    final normalizedEmail = (email ?? '').trim();
    if (normalizedEmail.isNotEmpty) {
      await prefs.setString(_lastEmailKey, normalizedEmail);
    }
  }

  Future<(String?, String?)> load() async {
    final prefs = await SharedPreferences.getInstance();
    final token = prefs.getString(_tokenKey);
    final userId = prefs.getString(_userIdKey);
    return (token, userId);
  }

  Future<void> clear() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_tokenKey);
    await prefs.remove(_userIdKey);
  }

  Future<void> saveLastEmail(String email) async {
    final normalized = email.trim();
    if (normalized.isEmpty) return;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_lastEmailKey, normalized);
  }

  Future<String?> loadLastEmail() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_lastEmailKey);
  }
}
