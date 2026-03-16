import 'dart:convert';
import 'dart:io';
import 'package:dio/dio.dart';
import 'package:shared_preferences/shared_preferences.dart';

const _queueKey = 'marshal_offline_violation_queue';

class QueueSyncResult {
  QueueSyncResult({required this.synced, required this.pending});
  final int synced;
  final int pending;
}

class OfflineViolationQueueStore {
  Future<List<Map<String, dynamic>>> load() async {
    final prefs = await SharedPreferences.getInstance();
    final rows = prefs.getStringList(_queueKey) ?? const <String>[];
    final parsed = <Map<String, dynamic>>[];
    for (final row in rows) {
      try {
        final item = jsonDecode(row);
        if (item is Map<String, dynamic>) parsed.add(item);
      } catch (_) {
        // Skip malformed rows.
      }
    }
    return parsed;
  }

  Future<int> count() async {
    final prefs = await SharedPreferences.getInstance();
    return (prefs.getStringList(_queueKey) ?? const <String>[]).length;
  }

  Future<void> enqueue(Map<String, dynamic> payload) async {
    final prefs = await SharedPreferences.getInstance();
    final rows = prefs.getStringList(_queueKey) ?? <String>[];
    rows.add(jsonEncode(payload));
    await prefs.setStringList(_queueKey, rows);
  }

  Future<void> deleteAt(int index) async {
    final prefs = await SharedPreferences.getInstance();
    final rows = prefs.getStringList(_queueKey) ?? <String>[];
    if (index < 0 || index >= rows.length) return;
    rows.removeAt(index);
    await prefs.setStringList(_queueKey, rows);
  }

  Future<void> clear() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setStringList(_queueKey, <String>[]);
  }

  Future<QueueSyncResult> sync({
    required Dio dio,
    required Map<String, String> headers,
  }) async {
    final prefs = await SharedPreferences.getInstance();
    final rows = prefs.getStringList(_queueKey) ?? <String>[];
    if (rows.isEmpty) {
      return QueueSyncResult(synced: 0, pending: 0);
    }

    final remain = <String>[];
    int synced = 0;
    for (final row in rows) {
      try {
        final map = jsonDecode(row);
        if (map is! Map<String, dynamic>) continue;

        String? photoUrl;
        final localPhotoPath = (map['localPhotoPath'] ?? '').toString().trim();
        if (localPhotoPath.isNotEmpty) {
          final file = File(localPhotoPath);
          if (await file.exists()) {
            final form = FormData.fromMap({
              'file': await MultipartFile.fromFile(file.path),
            });
            final uploadRes = await dio.post<Map<String, dynamic>>(
              '/api/violations/upload-photo',
              data: form,
              options: Options(
                headers: {
                  ...headers,
                  'Content-Type': 'multipart/form-data',
                },
              ),
            );
            final uploaded = (uploadRes.data?['photoUrl'] ?? '').toString();
            if (uploaded.isNotEmpty) photoUrl = uploaded;
          }
        }

        await dio.post<Map<String, dynamic>>(
          '/api/violations',
          data: {
            'zoneId': (map['zoneId'] ?? '').toString(),
            'plateNumber': (map['plateNumber'] ?? '').toString(),
            'reason': (map['reason'] ?? '').toString(),
            'violationType': (map['violationType'] ?? 'No Payment').toString(),
            if (map['fineAmountCents'] is num) 'fineAmountCents': (map['fineAmountCents'] as num).toInt(),
            if (map['latitude'] is num) 'latitude': (map['latitude'] as num).toDouble(),
            if (map['longitude'] is num) 'longitude': (map['longitude'] as num).toDouble(),
            if (photoUrl != null) 'photoUrl': photoUrl,
          },
          options: Options(headers: headers),
        );
        synced += 1;
      } catch (_) {
        remain.add(row);
      }
    }

    await prefs.setStringList(_queueKey, remain);
    return QueueSyncResult(synced: synced, pending: remain.length);
  }
}
