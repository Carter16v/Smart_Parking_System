import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:geolocator/geolocator.dart';
import 'package:dio/dio.dart';
import 'package:url_launcher/url_launcher.dart';
import 'dart:math';
import 'dart:async';
import '../../../core/networking/dio_client.dart';
import '../../../core/notifications/local_notifications_service.dart';
import '../../../core/widgets/motorist_curved_nav_bar.dart';
import '../../auth/presentation/auth_controller.dart';
import '../data/home_repository.dart';

class HomePage extends ConsumerStatefulWidget {
  const HomePage({super.key});

  @override
  ConsumerState<HomePage> createState() => _HomePageState();
}

class _HomePageState extends ConsumerState<HomePage> {
  static const int _billingUnitMinutes = 30;
  static const int _billingRateCentsPerHour = 100;
  HomeSnapshot? snapshot;
  bool loading = true;
  String error = '';
  String locationStatus = 'Locating...';
  double? userLat;
  double? userLng;
  Timer? _clockTimer;
  Timer? _alertsTimer;
  bool _endingSession = false;
  String? _fiveMinAlertSessionId;
  String? _expiredAlertSessionId;
  String? _lastViolationAlertId;
  String? _lastPrebookNoticeId;
  String? _lastWalletTopupNoticeId;
  DateTime? _lastNearbyAlertAt;
  String? _lastNearbyAlertZoneId;
  final PageController _bannerController = PageController(viewportFraction: 0.94);
  Timer? _bannerRotateTimer;
  int _bannerIndex = 0;
  int _bannerCount = 0;

  @override
  void initState() {
    super.initState();
    _load();
    _clockTimer = Timer.periodic(const Duration(seconds: 30), (_) {
      if (!mounted) return;
      setState(() {});
      _checkTimeBasedSessionAlerts(snapshot?.activeSession);
    });
    _alertsTimer = Timer.periodic(const Duration(minutes: 1), (_) {
      if (!mounted) return;
      _load(silent: true);
    });
  }

  @override
  void dispose() {
    _clockTimer?.cancel();
    _alertsTimer?.cancel();
    _bannerRotateTimer?.cancel();
    _bannerController.dispose();
    super.dispose();
  }

  Future<void> _load({bool silent = false}) async {
    if (!silent) {
      setState(() {
        loading = true;
        error = '';
      });
    }
    try {
      final results = await Future.wait([
        ref.read(homeRepositoryProvider).fetchHomeSnapshot(),
        _loadCurrentLocation(),
      ]);
      final data = results[0] as HomeSnapshot;
      if (mounted) {
        setState(() => snapshot = data);
        _configureBannerRotation(data.banners.length);
        await _checkAlerts(data);
      }
    } catch (_) {
      if (mounted && !silent) {
        setState(() => error = 'Failed to load dashboard. Check API connectivity.');
      }
    } finally {
      if (mounted && !silent) {
        setState(() => loading = false);
      }
    }
  }

  Future<void> _checkAlerts(HomeSnapshot data) async {
    _checkTimeBasedSessionAlerts(data.activeSession);
    _checkNearbyOpenParkingAlert(data);
    await _checkMarshalNonPaymentAlert();
    await _checkPrebookReleaseAlert();
    await _checkWalletTopupReviewAlert();
  }

  void _configureBannerRotation(int count) {
    _bannerCount = count;
    if (count <= 1) {
      _bannerRotateTimer?.cancel();
      _bannerRotateTimer = null;
      if (_bannerIndex != 0 && mounted) {
        setState(() => _bannerIndex = 0);
      } else {
        _bannerIndex = 0;
      }
      return;
    }

    if (_bannerIndex >= count) {
      _bannerIndex = 0;
      if (_bannerController.hasClients) {
        _bannerController.jumpToPage(0);
      }
    }

    _bannerRotateTimer?.cancel();
    _bannerRotateTimer = Timer.periodic(const Duration(seconds: 5), (_) {
      if (!mounted || !_bannerController.hasClients || _bannerCount <= 1) return;
      final next = (_bannerIndex + 1) % _bannerCount;
      _bannerController.animateToPage(
        next,
        duration: const Duration(milliseconds: 350),
        curve: Curves.easeInOut,
      );
    });
  }

  void _checkTimeBasedSessionAlerts(ActiveSession? session) {
    if (!mounted || session == null) return;
    final elapsed = DateTime.now().difference(session.startedAt).inMinutes;
    final remaining = session.paidMinutes - elapsed;

    if (_fiveMinAlertSessionId != session.id && remaining > 0 && remaining <= 5) {
      _fiveMinAlertSessionId = session.id;
      _showAlertSnack(
        'Parking reminder: your session ends in about $remaining min.',
        actionLabel: 'Top up',
        onAction: () => context.push('/session/active'),
      );
      LocalNotificationsService.showAlert(
        id: 501,
        title: 'Session ending soon',
        body: 'Your parking session ends in about $remaining minutes.',
      );
    }
    if (_expiredAlertSessionId != session.id && remaining <= 0) {
      _expiredAlertSessionId = session.id;
      _showAlertSnack(
        'Your parking session has ended. Top up now to avoid penalties.',
        actionLabel: 'Open session',
        onAction: () => context.push('/session/active'),
      );
      LocalNotificationsService.showAlert(
        id: 502,
        title: 'Session time ended',
        body: 'Your paid parking time has ended. Top up now.',
      );
    }
  }

  void _checkNearbyOpenParkingAlert(HomeSnapshot data) {
    if (!mounted) return;
    if (data.activeSession != null) return;
    if (userLat == null || userLng == null) return;
    final now = DateTime.now();
    if (_lastNearbyAlertAt != null && now.difference(_lastNearbyAlertAt!).inMinutes < 10) return;

    _ZoneDistance? nearestOpen;
    for (final zone in data.zones) {
      if (zone.availability != 'Available') continue;
      if (zone.latitude == null || zone.longitude == null) continue;
      final distance = _haversineKm(userLat!, userLng!, zone.latitude!, zone.longitude!);
      if (distance > 2.0) continue;
      if (nearestOpen == null || distance < nearestOpen.distanceKm) {
        nearestOpen = _ZoneDistance(zone: zone, distanceKm: distance);
      }
    }
    if (nearestOpen == null) return;
    if (_lastNearbyAlertZoneId == nearestOpen.zone.zoneId) return;

    _lastNearbyAlertAt = now;
    _lastNearbyAlertZoneId = nearestOpen.zone.zoneId;
    _showAlertSnack(
      'Open parking nearby: ${nearestOpen.zone.code} (${nearestOpen.distanceKm.toStringAsFixed(2)} km).',
      actionLabel: 'View map',
      onAction: () => context.push('/zones/map'),
    );
    LocalNotificationsService.showAlert(
      id: 503,
      title: 'Open parking nearby',
      body: '${nearestOpen.zone.code} has available parking near you.',
    );
  }

  Future<void> _checkMarshalNonPaymentAlert() async {
    if (!mounted) return;
    try {
      final res = await ref.read(dioProvider).get<List<dynamic>>('/api/violations/me?status=OPEN');
      final rows = (res.data ?? const []).whereType<Map<String, dynamic>>().toList();
      if (rows.isEmpty) return;
      final latest = rows.first;
      final id = (latest['id'] ?? '').toString();
      if (id.isEmpty || id == _lastViolationAlertId) return;

      final type = (latest['violationType'] ?? '').toString().toLowerCase();
      final reason = (latest['reason'] ?? '').toString().toLowerCase();
      final isNonPayment =
          type == 'no payment' ||
          type == 'non payment' ||
          type == 'no-payment' ||
          reason.contains('no payment') ||
          reason.contains('non payment') ||
          reason.contains('no-payment');
      if (!isNonPayment) return;

      _lastViolationAlertId = id;
      final plate = ((latest['session'] as Map<String, dynamic>?)?['plateNumber'] ?? '').toString();
      final zoneCode = ((((latest['session'] as Map<String, dynamic>?)?['zone']) as Map<String, dynamic>?)?['code'] ?? '')
          .toString();
      _showAlertSnack(
        'Non-payment logged by marshal${plate.isNotEmpty ? ' for $plate' : ''}${zoneCode.isNotEmpty ? ' in $zoneCode' : ''}.',
        actionLabel: 'View history',
        onAction: () => context.push('/sessions/history'),
      );
      LocalNotificationsService.showAlert(
        id: 504,
        title: 'Non-payment notice',
        body: 'A marshal logged a non-payment parking violation on your account.',
      );
    } catch (_) {
      // Silent fail; alerts should not block dashboard.
    }
  }

  Future<void> _checkPrebookReleaseAlert() async {
    if (!mounted) return;
    try {
      final res = await ref.read(dioProvider).get<List<dynamic>>('/api/notifications/me?unread=true');
      final rows = (res.data ?? const []).whereType<Map<String, dynamic>>().toList();
      if (rows.isEmpty) return;
      final latest = rows.firstWhere(
        (row) => (row['type'] ?? '').toString().toUpperCase() == 'PREBOOK_EXPIRED',
        orElse: () => const <String, dynamic>{},
      );
      if (latest.isEmpty) return;
      final id = (latest['id'] ?? '').toString();
      if (id.isEmpty || id == _lastPrebookNoticeId) return;
      _lastPrebookNoticeId = id;
      final details = (latest['details'] ?? '').toString().trim();
      _showAlertSnack(
        details.isNotEmpty
            ? details
            : 'Your prebooked parking expired and the space was released.',
        actionLabel: 'Prebook again',
        onAction: () => context.push('/session/active'),
      );
      LocalNotificationsService.showAlert(
        id: 505,
        title: 'Prebook expired',
        body: 'Your reserved parking space was released. Please prebook again.',
      );
      await ref.read(dioProvider).patch<Map<String, dynamic>>('/api/notifications/$id/read');
    } catch (_) {
      // Silent fail; alerts should not block dashboard.
    }
  }

  Future<void> _checkWalletTopupReviewAlert() async {
    if (!mounted) return;
    try {
      final res = await ref.read(dioProvider).get<List<dynamic>>('/api/notifications/me?unread=true');
      final rows = (res.data ?? const []).whereType<Map<String, dynamic>>().toList();
      if (rows.isEmpty) return;
      final latest = rows.firstWhere(
        (row) {
          final type = (row['type'] ?? '').toString().toUpperCase();
          return type == 'WALLET_TOPUP_APPROVED' || type == 'WALLET_TOPUP_REJECTED';
        },
        orElse: () => const <String, dynamic>{},
      );
      if (latest.isEmpty) return;
      final id = (latest['id'] ?? '').toString();
      if (id.isEmpty || id == _lastWalletTopupNoticeId) return;
      _lastWalletTopupNoticeId = id;
      final type = (latest['type'] ?? '').toString().toUpperCase();
      final details = (latest['details'] ?? '').toString().trim();
      final isApproved = type == 'WALLET_TOPUP_APPROVED';
      _showAlertSnack(
        details.isNotEmpty
            ? details
            : (isApproved
                ? 'Your wallet POP top-up was approved and credited.'
                : 'Your wallet POP top-up was rejected.'),
        actionLabel: 'Open wallet',
        onAction: () => context.push('/wallet'),
      );
      LocalNotificationsService.showAlert(
        id: isApproved ? 506 : 507,
        title: isApproved ? 'Top-up approved' : 'Top-up rejected',
        body: isApproved
            ? 'Your wallet has been credited after POP approval.'
            : 'Your POP top-up request was rejected. Open wallet for details.',
      );
      await ref.read(dioProvider).patch<Map<String, dynamic>>('/api/notifications/$id/read');
    } catch (_) {
      // Silent fail; alerts should not block dashboard.
    }
  }

  void _showAlertSnack(String message, {String? actionLabel, VoidCallback? onAction}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(message),
        duration: const Duration(seconds: 6),
        action: actionLabel != null && onAction != null
            ? SnackBarAction(
                label: actionLabel,
                onPressed: onAction,
              )
            : null,
      ),
    );
  }

  Future<void> _confirmLogout() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Log out'),
        content: const Text('Are you sure you want to log out?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('Log out'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    await ref.read(authControllerProvider.notifier).logout();
    if (!mounted) return;
    context.go('/login');
  }

  Future<void> _endSessionFromHome(ActiveSession session) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('End session'),
        content: const Text('Are you sure you want to end this parking session now?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('End session'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;

    setState(() {
      _endingSession = true;
      error = '';
    });
    try {
      await ref.read(dioProvider).patch<Map<String, dynamic>>(
            '/api/sessions/${session.id}',
            data: {
              'status': 'ENDED',
              'endedAt': DateTime.now().toUtc().toIso8601String(),
            },
          );
      await _load();
    } on DioException catch (e) {
      final data = e.response?.data;
      final apiError = data is Map<String, dynamic> ? data['error'] as String? : null;
      if (!mounted) return;
      if (e.response?.statusCode == 409) {
        setState(() => error = apiError ?? 'Outstanding payment required before ending session.');
        context.push('/session/active');
      } else {
        setState(() => error = apiError ?? 'Failed to end session.');
      }
    } catch (_) {
      if (!mounted) return;
      setState(() => error = 'Failed to end session.');
    } finally {
      if (mounted) {
        setState(() => _endingSession = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final zones = snapshot?.zones ?? const <GuidanceZone>[];
    final suggestions = snapshot?.suggestions ?? const <GuidanceSuggestion>[];
    final banners = snapshot?.banners ?? const <BannerAdItem>[];
    final activeSession = snapshot?.activeSession;
    final closest = _closestZone(zones);
    final topUpWarning = _buildTopUpWarning(activeSession);

    return Scaffold(
      backgroundColor: const Color(0xFFF3F4F6),
      appBar: AppBar(
        title: const Text('Motorist Dashboard'),
        actions: [
          IconButton(
            onPressed: () => context.push('/settings'),
            icon: const Icon(Icons.settings),
            tooltip: 'Settings',
          ),
          IconButton(
            onPressed: _confirmLogout,
            icon: const Icon(Icons.logout),
            tooltip: 'Logout',
          ),
        ],
      ),
      bottomNavigationBar: const MotoristCurvedNavBar(currentIndex: 0),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            if (loading)
              const Padding(
                padding: EdgeInsets.only(bottom: 12),
                child: LinearProgressIndicator(),
              ),
            if (error.isNotEmpty)
              Container(
                margin: const EdgeInsets.only(bottom: 10),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: const Color(0xFFFFF1F2),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: const Color(0xFFFECACA)),
                ),
                child: Text(error, style: const TextStyle(color: Color(0xFF991B1B))),
              ),
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(24),
                gradient: const LinearGradient(
                  colors: [Color(0xFF0B1220), Color(0xFF111827)],
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                ),
                boxShadow: const [
                  BoxShadow(
                    color: Color(0x22000000),
                    blurRadius: 24,
                    offset: Offset(0, 12),
                  ),
                ],
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Welcome back',
                    style: TextStyle(color: Color(0xFFE5E7EB), fontWeight: FontWeight.w600),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    activeSession != null
                        ? 'Session in ${activeSession.zoneCode}'
                        : 'Ready to start parking',
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 26,
                      fontWeight: FontWeight.w800,
                      letterSpacing: -0.3,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    activeSession != null
                        ? _countdownText(activeSession)
                        : 'Start a new session when you enter a zone.',
                    style: const TextStyle(color: Color(0xFFE5E7EB), fontWeight: FontWeight.w500),
                  ),
                  if (activeSession != null) ...[
                    const SizedBox(height: 10),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        _chip('Status ${activeSession.status}'),
                        if (activeSession.overstayMinutes > 0)
                          _chip('Overstayed ${_formatMinutes(activeSession.overstayMinutes)}'),
                        if (_owedCents(activeSession) > 0)
                          _chip('Owing \$${(_owedCents(activeSession) / 100).toStringAsFixed(2)}'),
                      ],
                    ),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        Expanded(
                          child: FilledButton.icon(
                            style: FilledButton.styleFrom(
                              backgroundColor: Colors.white,
                              foregroundColor: Colors.black,
                            ),
                            onPressed: () => context.push('/session/active'),
                            icon: const Icon(Icons.open_in_new),
                            label: const Text('Open Session'),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: OutlinedButton.icon(
                            style: OutlinedButton.styleFrom(
                              foregroundColor: Colors.red.shade100,
                              side: BorderSide(color: Colors.red.shade200),
                            ),
                            onPressed: _endingSession ? null : () => _endSessionFromHome(activeSession),
                            icon: const Icon(Icons.stop_circle_outlined),
                            label: Text(_endingSession ? 'Ending...' : 'End Session'),
                          ),
                        ),
                      ],
                    ),
                  ] else
                    Padding(
                      padding: const EdgeInsets.only(top: 10),
                      child: FilledButton.icon(
                        style: FilledButton.styleFrom(
                          backgroundColor: Colors.white,
                          foregroundColor: Colors.black,
                        ),
                        onPressed: () => context.push('/session/start'),
                        icon: const Icon(Icons.local_parking),
                        label: const Text('Start Session'),
                      ),
                    ),
                ],
              ),
            ),
            // if (banners.isNotEmpty) ...[
            //   const SizedBox(height: 12),
            //   SizedBox(
            //     height: 160,
            //     child: PageView.builder(
            //       controller: _bannerController,
            //       itemCount: banners.length,
            //       onPageChanged: (index) => setState(() => _bannerIndex = index),
            //       itemBuilder: (context, index) {
            //         final b = banners[index];
            //         return Padding(
            //           padding: const EdgeInsets.only(right: 10),
            //           child: GestureDetector(
            //             onTap: () => _openBannerLink(b),
            //             child: Container(
            //               decoration: BoxDecoration(
            //                 borderRadius: BorderRadius.circular(16),
            //                 color: Colors.white,
            //                 boxShadow: const [
            //                   BoxShadow(
            //                     color: Color(0x12000000),
            //                     blurRadius: 14,
            //                     offset: Offset(0, 6),
            //                   ),
            //                 ],
            //               ),
            //               clipBehavior: Clip.antiAlias,
            //               child: Stack(
            //                 fit: StackFit.expand,
            //                 children: [
            //                   Image.network(
            //                     b.imageUrl,
            //                     fit: BoxFit.cover,
            //                     errorBuilder: (_, __, ___) => const Center(
            //                       child: Icon(Icons.broken_image_outlined, color: Colors.grey),
            //                     ),
            //                   ),
            //                   if ((b.title ?? '').trim().isNotEmpty)
            //                     Align(
            //                       alignment: Alignment.bottomLeft,
            //                       child: Container(
            //                         width: double.infinity,
            //                         padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
            //                         color: Colors.black.withValues(alpha: 0.45),
            //                         child: Text(
            //                           b.title!,
            //                           style: const TextStyle(
            //                             color: Colors.white,
            //                             fontWeight: FontWeight.w700,
            //                           ),
            //                           maxLines: 1,
            //                           overflow: TextOverflow.ellipsis,
            //                         ),
            //                       ),
            //                     ),
            //                 ],
            //               ),
            //             ),
            //           ),
            //         );
            //       },
            //     ),
            //   ),
            //   const SizedBox(height: 8),
            //   Row(
            //     mainAxisAlignment: MainAxisAlignment.center,
            //     children: List.generate(
            //       banners.length,
            //       (i) => AnimatedContainer(
            //         duration: const Duration(milliseconds: 220),
            //         margin: const EdgeInsets.symmetric(horizontal: 3),
            //         width: _bannerIndex == i ? 18 : 7,
            //         height: 7,
            //         decoration: BoxDecoration(
            //           color: _bannerIndex == i ? Colors.black87 : Colors.black26,
            //           borderRadius: BorderRadius.circular(999),
            //         ),
            //       ),
            //     ),
            //   ),
            // ],
            // if (topUpWarning != null) ...[
            //   const SizedBox(height: 12),
            //   Container(
            //     padding: const EdgeInsets.all(14),
            //     decoration: BoxDecoration(
            //       color: topUpWarning['urgent'] == true
            //           ? const Color(0xFFFFF1F2)
            //           : const Color(0xFFFFFBEB),
            //       borderRadius: BorderRadius.circular(14),
            //       border: Border.all(
            //         color: topUpWarning['urgent'] == true
            //             ? const Color(0xFFFCA5A5)
            //             : const Color(0xFFFDE68A),
            //       ),
            //     ),
            //     child: Row(
            //       children: [
            //         Icon(
            //           topUpWarning['urgent'] == true
            //               ? Icons.warning_amber_rounded
            //               : Icons.notifications_active_outlined,
            //           color: topUpWarning['urgent'] == true ? Colors.red : Colors.orange,
            //         ),
            //         const SizedBox(width: 10),
            //         Expanded(
            //           child: Text(
            //             (topUpWarning['message'] ?? '').toString(),
            //             style: const TextStyle(fontWeight: FontWeight.w600),
            //           ),
            //         ),
            //         TextButton(
            //           onPressed: () => context.push('/session/active'),
            //           child: const Text('Top up'),
            //         ),
            //       ],
            //     ),
            //   ),
            // ],
            const SizedBox(height: 12),
            Text(
              'Quick Actions',
              style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 10),
            GridView.count(
              crossAxisCount: 2,
              crossAxisSpacing: 10,
              mainAxisSpacing: 10,
              childAspectRatio: 1.45,
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              children: [
                _actionCard(
                  icon: Icons.local_parking,
                  title: 'Start Session',
                  subtitle: 'Begin parking',
                  onTap: () => context.push('/session/start'),
                ),
                _actionCard(
                  icon: Icons.timer_outlined,
                  title: 'Active Session',
                  subtitle: 'Top up or end',
                  onTap: () => context.push('/session/active'),
                ),
                _actionCard(
                  icon: Icons.account_balance_wallet_outlined,
                  title: 'Wallet',
                  subtitle: 'Balance and top-up',
                  onTap: () => context.push('/wallet'),
                ),
                _actionCard(
                  icon: Icons.receipt_long_outlined,
                  title: 'Transactions',
                  subtitle: 'Payment timeline',
                  onTap: () => context.push('/transactions/history'),
                ),
                _actionCard(
                  icon: Icons.directions_car_outlined,
                  title: 'My Vehicles',
                  subtitle: 'Manage cars',
                  onTap: () => context.push('/vehicles'),
                ),
                _actionCard(
                  icon: Icons.map_outlined,
                  title: 'Zone Map',
                  subtitle: 'View nearby zones',
                  onTap: () => context.push('/zones/map'),
                ),
                _actionCard(
                  icon: Icons.local_parking_outlined,
                  title: 'Free Bays',
                  subtitle: 'See available spaces',
                  onTap: () => context.push('/zones/free-bays'),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Card(
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Recommended Zone',
                      style: Theme.of(context).textTheme.titleMedium?.copyWith(
                            fontWeight: FontWeight.w700,
                          ),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      closest != null
                          ? '${closest.zone.code} (${closest.distanceKm.toStringAsFixed(2)} km)'
                          : (suggestions.isNotEmpty ? suggestions.first.zoneCode : 'No suggestion'),
                      style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                            fontWeight: FontWeight.w700,
                          ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      closest != null
                          ? 'Closest to your current location'
                          : (suggestions.isNotEmpty ? suggestions.first.reason : locationStatus),
                      style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant),
                    ),
                    const SizedBox(height: 10),
                    Align(
                      alignment: Alignment.centerRight,
                      child: OutlinedButton.icon(
                        onPressed: () => context.push('/zones/map'),
                        icon: const Icon(Icons.travel_explore),
                        label: const Text('Explore map'),
                      ),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 12),
            Card(
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Nearby Zones',
                      style: Theme.of(context).textTheme.titleMedium?.copyWith(
                            fontWeight: FontWeight.w700,
                          ),
                    ),
                    const SizedBox(height: 10),
                    if (zones.isEmpty)
                      const Text('No zone data available.')
                    else
                      ...zones.take(8).map((z) {
                        final color = _availabilityColor(z.availability);
                        return Container(
                          margin: const EdgeInsets.only(bottom: 10),
                          padding: const EdgeInsets.all(12),
                          decoration: BoxDecoration(
                            color: const Color(0xFFF8FAFC),
                            border: Border.all(color: const Color(0xFFE5E7EB)),
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: Column(
                            children: [
                              Row(
                                children: [
                                  Container(
                                    width: 10,
                                    height: 10,
                                    decoration: BoxDecoration(
                                      color: color,
                                      shape: BoxShape.circle,
                                    ),
                                  ),
                                  const SizedBox(width: 10),
                                  Expanded(
                                    child: Text(
                                      '${z.code} • ${z.name}',
                                      style: const TextStyle(fontWeight: FontWeight.w700),
                                    ),
                                  ),
                                  Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                                    decoration: BoxDecoration(
                                      color: const Color(0xFFF1F5F9),
                                      borderRadius: BorderRadius.circular(999),
                                    ),
                                    child: Text(
                                      '${z.occupancyPercent}%',
                                      style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 12),
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 8),
                              ClipRRect(
                                borderRadius: BorderRadius.circular(99),
                                child: LinearProgressIndicator(
                                  minHeight: 8,
                                  value: (z.occupancyPercent.clamp(0, 100)) / 100,
                                  backgroundColor: const Color(0xFFE5E7EB),
                                  color: color,
                                ),
                              ),
                              const SizedBox(height: 6),
                              Row(
                                children: [
                                  Text(
                                    z.availability,
                                    style: TextStyle(
                                      color: Theme.of(context).colorScheme.onSurfaceVariant,
                                      fontSize: 12,
                                    ),
                                  ),
                                  const Spacer(),
                                  Text(
                                    'Traffic ${z.trafficIndex ?? 0}%',
                                    style: TextStyle(
                                      color: Theme.of(context).colorScheme.onSurfaceVariant,
                                      fontSize: 12,
                                    ),
                                  ),
                                ],
                              ),
                            ],
                          ),
                        );
                      }),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  _ZoneDistance? _closestZone(List<GuidanceZone> zones) {
    if (userLat == null || userLng == null) return null;
    _ZoneDistance? best;
    for (final zone in zones) {
      if (zone.latitude == null || zone.longitude == null) continue;
      final distance = _haversineKm(userLat!, userLng!, zone.latitude!, zone.longitude!);
      if (best == null || distance < best.distanceKm) {
        best = _ZoneDistance(zone: zone, distanceKm: distance);
      }
    }
    return best;
  }

  double _haversineKm(double lat1, double lon1, double lat2, double lon2) {
    const r = 6371.0;
    final dLat = _degToRad(lat2 - lat1);
    final dLon = _degToRad(lon2 - lon1);
    final a =
        (sin(dLat / 2) * sin(dLat / 2)) +
        cos(_degToRad(lat1)) * cos(_degToRad(lat2)) * (sin(dLon / 2) * sin(dLon / 2));
    final c = 2 * atan2(sqrt(a), sqrt(1 - a));
    return r * c;
  }

  double _degToRad(double deg) => deg * (3.141592653589793 / 180);

  Map<String, Object>? _buildTopUpWarning(ActiveSession? session) {
    if (session == null) return null;
    final elapsed = DateTime.now().difference(session.startedAt).inMinutes;
    final remaining = session.paidMinutes - elapsed;
    if (remaining <= 0) {
      return {
        'urgent': true,
        'message': 'Your paid time has ended. Top up now to avoid a violation.',
      };
    }
    if (remaining <= 15) {
      return {
        'urgent': false,
        'message': 'Your session ends in about $remaining min. Top up to avoid a violation.',
      };
    }
    return null;
  }

  String _countdownText(ActiveSession session) {
    final elapsed = DateTime.now().difference(session.startedAt).inMinutes;
    final remaining = session.paidMinutes - elapsed;
    if (remaining <= 0) {
      return 'Time left: 0m (expired)';
    }
    final h = remaining ~/ 60;
    final m = remaining % 60;
    if (h > 0) return 'Time left: ${h}h ${m}m';
    return 'Time left: ${m}m';
  }

  String _formatMinutes(int minutes) {
    final h = minutes ~/ 60;
    final m = minutes % 60;
    if (h > 0) return '${h}h ${m}m';
    return '${m}m';
  }

  int _normalizePaidMinutes(int minutes) {
    return ((minutes + _billingUnitMinutes - 1) ~/ _billingUnitMinutes) * _billingUnitMinutes;
  }

  int _amountFromMinutes(int minutes) {
    return ((minutes / 60) * _billingRateCentsPerHour).round();
  }

  int _owedCents(ActiveSession session) {
    final overstay = session.overstayMinutes;
    if (overstay <= 0) return 0;
    final billableMinutes = _normalizePaidMinutes(overstay);
    return _amountFromMinutes(billableMinutes);
  }

  Widget _actionCard({
    required IconData icon,
    required String title,
    required String subtitle,
    required VoidCallback onTap,
  }) {
    return Material(
      color: Colors.white,
      borderRadius: BorderRadius.circular(16),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(16),
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(icon, size: 22),
              const Spacer(),
              Text(title, style: const TextStyle(fontWeight: FontWeight.w800)),
              const SizedBox(height: 2),
              Text(subtitle, style: const TextStyle(fontSize: 12, color: Colors.black54)),
            ],
          ),
        ),
      ),
    );
  }

  Widget _chip(String label) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: Colors.white.withValues(alpha: 0.14),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        label,
        style: const TextStyle(
          color: Colors.white,
          fontSize: 12,
          fontWeight: FontWeight.w600,
        ),
      ),
    );
  }

  Color _availabilityColor(String availability) {
    if (availability == 'Available') return Colors.green;
    if (availability == 'Limited') return Colors.orange;
    if (availability == 'Almost Full') return Colors.deepOrange;
    return Colors.red;
  }

  Future<void> _openBannerLink(BannerAdItem banner) async {
    final raw = (banner.targetUrl ?? '').trim();
    if (raw.isEmpty) return;
    final uri = Uri.tryParse(raw);
    if (uri == null) return;
    await launchUrl(uri, mode: LaunchMode.externalApplication);
  }

  Future<void> _loadCurrentLocation() async {
    try {
      final serviceEnabled = await Geolocator.isLocationServiceEnabled();
      if (!serviceEnabled) {
        if (mounted) {
          setState(() => locationStatus = 'Location service is disabled.');
        }
        return;
      }

      var permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) {
        permission = await Geolocator.requestPermission();
      }
      if (permission == LocationPermission.denied) {
        if (mounted) {
          setState(() => locationStatus = 'Location permission denied.');
        }
        return;
      }
      if (permission == LocationPermission.deniedForever) {
        if (mounted) {
          setState(() => locationStatus = 'Location permission denied forever.');
        }
        return;
      }

      final position = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(accuracy: LocationAccuracy.high),
      );
      if (mounted) {
        setState(() {
          userLat = position.latitude;
          userLng = position.longitude;
          locationStatus = 'GPS connected';
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() => locationStatus = 'Unable to read GPS location.');
      }
    }
  }
}

class _ZoneDistance {
  _ZoneDistance({required this.zone, required this.distanceKm});
  final GuidanceZone zone;
  final double distanceKm;
}
