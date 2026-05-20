import 'dart:io' show Platform;
import 'package:flutter/foundation.dart';

class AppEnv {
  /// Override with:
  /// flutter run --dart-define=API_BASE_URL=http://192.168.x.x:4000
  static const String _apiBaseUrlOverride = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: '',
  );
  /// Optional multi-override (comma-separated), e.g.
  /// --dart-define=API_BASE_URLS=http://10.0.0.5:4000,http://192.168.1.10:4000
  static const String _apiBaseUrlsOverride = String.fromEnvironment(
    'API_BASE_URLS',
    defaultValue: '',
  );
  static const String marshalAppUrl = String.fromEnvironment(
    'MARSHAL_APP_URL',
    defaultValue: 'intelliparkmarshal://home',
  );

  static const List<String> _defaultLanApiBaseUrls = [
    'http://10.150.6.82:4000',
    'http://192.168.1.208:4000',
    'http://143.244.184.63:82',
    'http://143.244.184.63:4000',
    'http://192.168.159.1',
    'http://172.20.10.1',
    'http://172.20.10.3:4000',
    'http://172.20.10.3',
    'http://192.168.1.47:4000',
    'http://172.20.10.5:4000',
    'http://172.20.10.5',
    'http://192.168.1.47:4000',
    'http://192.168.1.47',
  ];

  static String get apiBaseUrl {
    return apiBaseUrlCandidates.first;
  }

  static List<String> get apiBaseUrlCandidates {
    final ordered = <String>[];

    void addCandidate(String value) {
      final normalized = value.trim();
      if (normalized.isEmpty) return;
      if (!ordered.contains(normalized)) ordered.add(normalized);
    }

    // Highest priority explicit override from flutter run --dart-define.
    addCandidate(_apiBaseUrlOverride);
    for (final candidate in _apiBaseUrlsOverride.split(',')) {
      addCandidate(candidate);
    }

    if (kIsWeb) {
      addCandidate('http://localhost:4000');
      addCandidate('http://127.0.0.1:4000');
      return ordered;
    }

    if (Platform.isAndroid) {
      // Works on physical Android with `adb reverse tcp:4000 tcp:4000`.
      addCandidate('http://127.0.0.1:4000');
      // Works on Android emulator to reach host machine.
      addCandidate('http://10.0.2.2:4000');
      // LAN fallback for physical device on same Wi-Fi.
      for (final lan in _defaultLanApiBaseUrls) {
        addCandidate(lan);
      }
      return ordered;
    }

    if (Platform.isIOS) {
      addCandidate('http://localhost:4000');
      addCandidate('http://127.0.0.1:4000');
      for (final lan in _defaultLanApiBaseUrls) {
        addCandidate(lan);
      }
      return ordered;
    }

    addCandidate('http://localhost:4000');
    addCandidate('http://127.0.0.1:4000');
    for (final lan in _defaultLanApiBaseUrls) {
      addCandidate(lan);
    }
    return ordered;
  }
}
