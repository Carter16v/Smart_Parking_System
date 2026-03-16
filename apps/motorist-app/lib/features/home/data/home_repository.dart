import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/networking/dio_client.dart';

class GuidanceZone {
  GuidanceZone({
    required this.zoneId,
    required this.code,
    required this.name,
    required this.capacity,
    required this.activeSessions,
    required this.occupancyPercent,
    required this.availability,
    required this.demandClass,
    required this.likelyToFillInMinutes,
    required this.suggestedRatePerMin,
    required this.latitude,
    required this.longitude,
    required this.trafficIndex,
    required this.trafficDelayPct,
    required this.estimatedSpeedKph,
  });

  final String zoneId;
  final String code;
  final String name;
  final int? capacity;
  final int? activeSessions;
  final int occupancyPercent;
  final String availability;
  final String demandClass;
  final int? likelyToFillInMinutes;
  final double suggestedRatePerMin;
  final double? latitude;
  final double? longitude;
  final int? trafficIndex;
  final int? trafficDelayPct;
  final int? estimatedSpeedKph;

  factory GuidanceZone.fromJson(Map<String, dynamic> json) {
    return GuidanceZone(
      zoneId: (json['zoneId'] ?? '').toString(),
      code: (json['code'] ?? '').toString(),
      name: (json['name'] ?? '').toString(),
      capacity: json['capacity'] is num ? (json['capacity'] as num).toInt() : null,
      activeSessions: json['activeSessions'] is num ? (json['activeSessions'] as num).toInt() : null,
      occupancyPercent: (json['occupancyPercent'] ?? 0) as int,
      availability: (json['availability'] ?? 'Unknown').toString(),
      demandClass: (json['demandClass'] ?? 'low').toString(),
      likelyToFillInMinutes: json['likelyToFillInMinutes'] as int?,
      suggestedRatePerMin: (json['suggestedRatePerMin'] is num)
          ? (json['suggestedRatePerMin'] as num).toDouble()
          : 0,
      latitude: double.tryParse((json['latitude'] ?? '').toString()),
      longitude: double.tryParse((json['longitude'] ?? '').toString()),
      trafficIndex: json['trafficIndex'] is num ? (json['trafficIndex'] as num).round() : null,
      trafficDelayPct: json['trafficDelayPct'] is num ? (json['trafficDelayPct'] as num).round() : null,
      estimatedSpeedKph:
          json['estimatedSpeedKph'] is num ? (json['estimatedSpeedKph'] as num).round() : null,
    );
  }
}

class GuidanceSuggestion {
  GuidanceSuggestion({
    required this.zoneId,
    required this.zoneCode,
    required this.zoneName,
    required this.rank,
    required this.reason,
  });

  final String zoneId;
  final String zoneCode;
  final String zoneName;
  final int rank;
  final String reason;

  factory GuidanceSuggestion.fromJson(Map<String, dynamic> json) {
    return GuidanceSuggestion(
      zoneId: (json['zoneId'] ?? '').toString(),
      zoneCode: (json['zoneCode'] ?? '').toString(),
      zoneName: (json['zoneName'] ?? '').toString(),
      rank: (json['rank'] ?? 0) as int,
      reason: (json['reason'] ?? '').toString(),
    );
  }
}

class BannerAdItem {
  BannerAdItem({
    required this.id,
    required this.title,
    required this.imageUrl,
    required this.targetUrl,
    required this.displayOrder,
  });

  final String id;
  final String? title;
  final String imageUrl;
  final String? targetUrl;
  final int displayOrder;

  factory BannerAdItem.fromJson(Map<String, dynamic> json) {
    return BannerAdItem(
      id: (json['id'] ?? '').toString(),
      title: (json['title'] as String?)?.trim().isEmpty == true ? null : json['title']?.toString(),
      imageUrl: (json['imageUrl'] ?? '').toString(),
      targetUrl: (json['targetUrl'] as String?)?.trim().isEmpty == true ? null : json['targetUrl']?.toString(),
      displayOrder: json['displayOrder'] is num ? (json['displayOrder'] as num).toInt() : 0,
    );
  }
}

class ActiveSession {
  ActiveSession({
    required this.id,
    required this.zoneCode,
    required this.plateNumber,
    required this.startedAt,
    required this.status,
    required this.paidMinutes,
    required this.amountPaidCents,
    required this.remainingPaidMinutes,
    required this.elapsedMinutes,
    required this.owedCents,
    required this.overstayMinutes,
  });

  final String id;
  final String zoneCode;
  final String plateNumber;
  final DateTime startedAt;
  final String status;
  final int paidMinutes;
  final int? amountPaidCents;
  final int remainingPaidMinutes;
  final int elapsedMinutes;
  final int owedCents;
  final int overstayMinutes;
}

class HomeSnapshot {
  HomeSnapshot({
    required this.zones,
    required this.suggestions,
    required this.activeSession,
    required this.banners,
  });

  final List<GuidanceZone> zones;
  final List<GuidanceSuggestion> suggestions;
  final ActiveSession? activeSession;
  final List<BannerAdItem> banners;
}

class HomeRepository {
  HomeRepository(this._dio);
  final Dio _dio;

  bool _isActiveSessionRecord(Map<String, dynamic> raw) {
    final status = (raw['status'] ?? '').toString();
    final isActiveStatus = status == 'ACTIVE' || status == 'PAID' || status == 'OVERDUE';
    if (!isActiveStatus) return false;
    final endedAtRaw = raw['endedAt'];
    return endedAtRaw == null || endedAtRaw.toString().trim().isEmpty || endedAtRaw.toString() == 'null';
  }

  Future<HomeSnapshot> fetchHomeSnapshot() async {
    final responses = await Future.wait([
      _dio.get<Map<String, dynamic>>('/api/guidance'),
      _dio.get<List<dynamic>>('/api/banners'),
    ]);
    final guidance = (responses[0] as Response<Map<String, dynamic>>).data ?? {};
    final bannersRaw = (responses[1] as Response<List<dynamic>>).data ?? const [];
    final zonesJson = (guidance['zones'] as List<dynamic>? ?? const []);
    final suggestionsJson = (guidance['suggestions'] as List<dynamic>? ?? const []);
    final banners = bannersRaw
        .whereType<Map<String, dynamic>>()
        .map(BannerAdItem.fromJson)
        .where((b) => b.imageUrl.trim().isNotEmpty)
        .toList()
      ..sort((a, b) => a.displayOrder.compareTo(b.displayOrder));
    final zones = zonesJson
        .whereType<Map<String, dynamic>>()
        .map(GuidanceZone.fromJson)
        .toList();
    final suggestions = suggestionsJson
        .whereType<Map<String, dynamic>>()
        .map(GuidanceSuggestion.fromJson)
        .toList();

    ActiveSession? activeSession;
    try {
      final sessionsRes = await _dio.get<List<dynamic>>('/api/sessions');
      final sessions = sessionsRes.data ?? const [];
      for (final raw in sessions) {
        if (raw is! Map<String, dynamic>) continue;
        if (!_isActiveSessionRecord(raw)) continue;
        final status = (raw['status'] ?? '').toString();
        activeSession = ActiveSession(
          id: (raw['id'] ?? '').toString(),
          zoneCode: ((raw['zone'] as Map<String, dynamic>?)?['code'] ?? '-').toString(),
          plateNumber: (raw['plateNumber'] ?? '').toString(),
          startedAt: DateTime.tryParse((raw['startedAt'] ?? '').toString()) ?? DateTime.now(),
          status: status,
          paidMinutes: (raw['paidMinutes'] ?? 0) as int,
          amountPaidCents: raw['amountPaidCents'] as int?,
          remainingPaidMinutes: raw['remainingPaidMinutes'] is num
              ? (raw['remainingPaidMinutes'] as num).toInt()
              : 0,
          elapsedMinutes: raw['elapsedMinutes'] is num ? (raw['elapsedMinutes'] as num).toInt() : 0,
          owedCents: raw['owedCents'] is num ? (raw['owedCents'] as num).toInt() : 0,
          overstayMinutes: raw['overstayMinutes'] is num ? (raw['overstayMinutes'] as num).toInt() : 0,
        );
        break;
      }
    } catch (_) {
      // Session endpoint may still be role-restricted in some environments.
      activeSession = null;
    }

    return HomeSnapshot(
      zones: zones,
      suggestions: suggestions,
      activeSession: activeSession,
      banners: banners,
    );
  }
}

final homeRepositoryProvider = Provider<HomeRepository>((ref) {
  return HomeRepository(ref.read(dioProvider));
});
