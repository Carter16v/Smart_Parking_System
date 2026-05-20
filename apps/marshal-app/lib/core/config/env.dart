import 'dart:io' show Platform;
import 'package:flutter/foundation.dart';

class AppEnv {
  static const String _apiBaseUrlOverride = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: '',
  );

  static const String _apiBaseUrlsOverride = String.fromEnvironment(
    'API_BASE_URLS',
    defaultValue: '',
  );

  static const List<String> _defaultLanApiBaseUrls = [
    'http://10.150.6.82:4000',
    'http://143.244.184.63:82',
    'http://192.168.159.1',
    'http://172.20.10.1',
    'http://172.20.10.3:4000',
    'http://172.20.10.3',
    'http://172.20.10.5:4000',
    'http://172.20.10.5',
    'http://192.168.1.47:4000',
    'http://192.168.1.47',
  ];

  //flutter run --dart-define=API_BASE_URL=http://192.168.159.1

  static String get apiBaseUrl => apiBaseUrlCandidates.first;

  static List<String> get apiBaseUrlCandidates {
    final ordered = <String>[];

    void addCandidate(String value) {
      final normalized = value.trim();
      if (normalized.isEmpty) return;
      if (!ordered.contains(normalized)) ordered.add(normalized);
    }

    addCandidate(_apiBaseUrlOverride);
    for (final candidate in _apiBaseUrlsOverride.split(',')) {
      addCandidate(candidate);
    }

    if (kIsWeb) {
      addCandidate('http://localhost:4000');
      addCandidate('http://127.0.0.1:4000');
      for (final lan in _defaultLanApiBaseUrls) {
        addCandidate(lan);
      }
      return ordered;
    }

    if (Platform.isAndroid) {
      addCandidate('http://127.0.0.1:4000');
      addCandidate('http://10.0.2.2:4000');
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
