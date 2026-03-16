import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../../core/networking/dio_client.dart';
import '../../../../core/storage/offline_violation_queue_store.dart';
import '../../../../core/storage/auth_session_store.dart';
import '../../../../core/widgets/marshal_bottom_nav_bar.dart';
import '../../auth/state/auth_state.dart';

class MarshalHomePage extends ConsumerStatefulWidget {
  const MarshalHomePage({
    super.key,
    this.navIndex = 0,
  });

  final int navIndex;

  @override
  ConsumerState<MarshalHomePage> createState() => _MarshalHomePageState();
}

class _MarshalHomePageState extends ConsumerState<MarshalHomePage> {
  final _sessionStore = AuthSessionStore();
  final _queueStore = OfflineViolationQueueStore();

  bool _loading = true;
  String _error = '';
  int _openViolations = 0;
  int _activeSessions = 0;
  List<Map<String, dynamic>> _approvedMine = const [];
  int _queuedCount = 0;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Map<String, String> _authHeaders() {
    final token = ref.read(authTokenProvider);
    if (token == null || token.isEmpty) return const {};
    return {'Authorization': 'Bearer $token'};
  }

  Future<void> _refreshQueueCount() async {
    final count = await _queueStore.count();
    if (!mounted) return;
    setState(() => _queuedCount = count);
  }

  Future<void> _syncOfflineQueue({bool silent = false}) async {
    final dio = ref.read(dioProvider);
    final result = await _queueStore.sync(dio: dio, headers: _authHeaders());
    await _refreshQueueCount();
    if (!mounted) return;
    if (!silent) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Offline sync complete: ${result.synced} synced, ${result.pending} pending.')),
      );
    }
    if (result.synced > 0) {
      await _load();
    }
  }

  Future<void> _loadApprovedMine() async {
    final userId = ref.read(authUserIdProvider);
    if (userId == null || userId.isEmpty) return;
    try {
      final dio = ref.read(dioProvider);
      final res = await dio.get<List<dynamic>>(
        '/api/violations',
        queryParameters: {'status': 'APPROVED', 'notedBy': userId},
        options: Options(headers: _authHeaders()),
      );
      final items = (res.data ?? const []).whereType<Map<String, dynamic>>().toList();
      if (!mounted) return;
      setState(() => _approvedMine = items);
    } catch (_) {}
  }

  Future<void> _load() async {
    final token = ref.read(authTokenProvider);
    if (token == null || token.isEmpty) return;
    setState(() {
      _loading = true;
      _error = '';
    });
    try {
      final dio = ref.read(dioProvider);
      final headers = {'Authorization': 'Bearer $token'};
      final results = await Future.wait([
        dio.get<List<dynamic>>('/api/violations?status=OPEN', options: Options(headers: headers)),
        dio.get<List<dynamic>>('/api/sessions?status=ACTIVE', options: Options(headers: headers)),
        dio.get<List<dynamic>>('/api/sessions?status=PAID', options: Options(headers: headers)),
        dio.get<List<dynamic>>('/api/sessions?status=OVERDUE', options: Options(headers: headers)),
      ]);
      final violations = results[0].data ?? const [];
      final activeSessions = (results[1].data ?? const []).whereType<Map<String, dynamic>>();
      final paidSessions = (results[2].data ?? const []).whereType<Map<String, dynamic>>();
      final overdueSessions = (results[3].data ?? const []).whereType<Map<String, dynamic>>();
      final sessionsById = <String, Map<String, dynamic>>{};
      for (final s in [...activeSessions, ...paidSessions, ...overdueSessions]) {
        final id = (s['id'] ?? '').toString();
        if (id.isNotEmpty) sessionsById[id] = s;
      }
      if (!mounted) return;
      setState(() {
        _openViolations = violations.length;
        _activeSessions = sessionsById.length;
      });
      await _refreshQueueCount();
      await _syncOfflineQueue(silent: true);
      await _loadApprovedMine();
    } on DioException catch (e) {
      final data = e.response?.data;
      final apiError = data is Map<String, dynamic> ? (data['error']?.toString() ?? '') : '';
      if (!mounted) return;
      setState(() => _error = apiError.isNotEmpty ? apiError : 'Failed to load marshal dashboard.');
    } catch (_) {
      if (!mounted) return;
      setState(() => _error = 'Failed to load marshal dashboard.');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _markAsPaid(String violationId) async {
    try {
      final dio = ref.read(dioProvider);
      await dio.patch<Map<String, dynamic>>(
        '/api/violations/$violationId',
        data: {'status': 'PAID'},
        options: Options(headers: _authHeaders()),
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Violation marked as paid.')),
      );
      await _load();
    } on DioException catch (e) {
      final data = e.response?.data;
      final apiError = data is Map<String, dynamic> ? (data['error']?.toString() ?? '') : '';
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(apiError.isNotEmpty ? apiError : 'Failed to update violation status.')),
      );
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Failed to update violation status.')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF4F5F8),
      appBar: AppBar(
        title: const Text('Marshal Dashboard'),
        elevation: 0,
        actions: [
          IconButton(
            onPressed: _load,
            icon: const Icon(Icons.refresh),
            tooltip: 'Refresh',
          ),
          IconButton(
            onPressed: () => _syncOfflineQueue(),
            icon: const Icon(Icons.cloud_upload_outlined),
            tooltip: 'Sync offline queue',
          ),
          IconButton(
            onPressed: () async {
              await _sessionStore.clear();
              if (!context.mounted) return;
              ref.read(authTokenProvider.notifier).state = null;
              ref.read(authUserIdProvider.notifier).state = null;
              context.go('/login');
            },
            icon: const Icon(Icons.logout_rounded),
            tooltip: 'Logout',
          ),
        ],
      ),
      bottomNavigationBar: MarshalBottomNavBar(currentIndex: widget.navIndex),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            if (_loading) const LinearProgressIndicator(),
            if (_error.isNotEmpty) ...[
              const SizedBox(height: 10),
              Text(_error, style: const TextStyle(color: Colors.red)),
            ],
            const SizedBox(height: 10),
            _HeroCard(
              openViolations: _openViolations,
              activeSessions: _activeSessions,
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: _MiniStatCard(
                    title: 'Open Violations',
                    value: '$_openViolations',
                    icon: Icons.gavel_outlined,
                    onTap: () => context.push('/violations/open'),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: _MiniStatCard(
                    title: 'Active Sessions',
                    value: '$_activeSessions',
                    icon: Icons.local_parking_outlined,
                    onTap: () => context.push('/sessions/active'),
                  ),
                ),
              ],
            ),
            if (_queuedCount > 0) ...[
              const SizedBox(height: 10),
              Card(
                color: const Color(0xFFFFF7ED),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                child: ListTile(
                  leading: const Icon(Icons.cloud_off_outlined, color: Color(0xFFC2410C)),
                  title: Text('$_queuedCount violation(s) queued offline'),
                  subtitle: const Text('Tap sync in the header or open Queue tab.'),
                ),
              ),
            ],
            const SizedBox(height: 14),
            _SectionCard(
              title: 'My Approved Violations',
              icon: Icons.verified_outlined,
              child: _approvedMine.isEmpty
                  ? const Text('No approved violations assigned to you yet.')
                  : Column(
                      children: _approvedMine.map((v) {
                        final session = v['session'] is Map<String, dynamic>
                            ? v['session'] as Map<String, dynamic>
                            : const <String, dynamic>{};
                        final zone = session['zone'] is Map<String, dynamic>
                            ? session['zone'] as Map<String, dynamic>
                            : const <String, dynamic>{};
                        final id = (v['id'] ?? '').toString();
                        return Card(
                          margin: const EdgeInsets.only(bottom: 8),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                          child: ListTile(
                            title: Text(
                              '${(v['violationType'] ?? 'Violation').toString()} • ${(session['plateNumber'] ?? '-').toString()}',
                            ),
                            subtitle: Text(
                              '${(zone['code'] ?? 'Unknown zone').toString()} • ${(v['reason'] ?? '').toString()}',
                            ),
                            trailing: FilledButton(
                              onPressed: id.isEmpty ? null : () => _markAsPaid(id),
                              child: const Text('Mark Paid'),
                            ),
                          ),
                        );
                      }).toList(),
                    ),
            ),
          ],
        ),
      ),
    );
  }
}

class _MiniStatCard extends StatelessWidget {
  const _MiniStatCard({
    required this.title,
    required this.value,
    required this.icon,
    this.onTap,
  });

  final String title;
  final String value;
  final IconData icon;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return Card(
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Icon(icon, color: const Color(0xFF3730A3)),
                  const Spacer(),
                  if (onTap != null)
                    const Icon(Icons.chevron_right_rounded, color: Color(0xFF9CA3AF)),
                ],
              ),
              const SizedBox(height: 8),
              Text(
                value,
                style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 24),
              ),
              const SizedBox(height: 2),
              Text(
                title,
                style: TextStyle(
                  color: Theme.of(context).colorScheme.onSurfaceVariant,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _HeroCard extends StatelessWidget {
  const _HeroCard({
    required this.openViolations,
    required this.activeSessions,
  });

  final int openViolations;
  final int activeSessions;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(20),
        gradient: const LinearGradient(
          colors: [Color(0xFF111827), Color(0xFF374151)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
      ),
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'Field Operations',
            style: TextStyle(color: Colors.white70, fontSize: 13, fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 4),
          const Text(
            'Marshal command center',
            style: TextStyle(color: Colors.white, fontSize: 20, fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 10),
          Text(
            '$openViolations open violations • $activeSessions active sessions',
            style: const TextStyle(color: Colors.white70),
          ),
        ],
      ),
    );
  }
}

class _SectionCard extends StatelessWidget {
  const _SectionCard({
    required this.title,
    required this.icon,
    required this.child,
  });

  final String title;
  final IconData icon;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Card(
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(icon, size: 20, color: const Color(0xFF111827)),
                const SizedBox(width: 8),
                Text(
                  title,
                  style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
                ),
              ],
            ),
            const SizedBox(height: 10),
            child,
          ],
        ),
      ),
    );
  }
}
