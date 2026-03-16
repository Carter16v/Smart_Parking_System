import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../auth/state/auth_state.dart';
import '../../../core/networking/dio_client.dart';
import '../../../core/widgets/marshal_bottom_nav_bar.dart';

class MarshalActiveSessionsPage extends ConsumerStatefulWidget {
  const MarshalActiveSessionsPage({super.key});

  @override
  ConsumerState<MarshalActiveSessionsPage> createState() => _MarshalActiveSessionsPageState();
}

class _MarshalActiveSessionsPageState extends ConsumerState<MarshalActiveSessionsPage> {
  final _plateCtrl = TextEditingController();

  bool _loading = true;
  String _error = '';
  List<Map<String, dynamic>> _items = const [];
  List<Map<String, dynamic>> _prebooked = const [];
  String _prebookError = '';
  List<Map<String, dynamic>> _zones = const [];
  String? _zoneId;
  bool _creating = false;
  String _createError = '';
  String _createSuccess = '';

  @override
  void dispose() {
    _plateCtrl.dispose();
    super.dispose();
  }

  Map<String, String> _authHeaders() {
    final token = ref.read(authTokenProvider);
    if (token == null || token.isEmpty) return const {};
    return {'Authorization': 'Bearer $token'};
  }

  @override
  void initState() {
    super.initState();
    _loadZones();
    _load();
  }

  Future<void> _loadZones() async {
    try {
      final dio = ref.read(dioProvider);
      final res = await dio.get<List<dynamic>>(
        '/api/zones',
        options: Options(headers: _authHeaders()),
      );
      final rows = (res.data ?? const []).whereType<Map<String, dynamic>>().toList();
      if (!mounted) return;
      setState(() {
        _zones = rows;
        if ((_zoneId ?? '').isEmpty && _zones.isNotEmpty) {
          _zoneId = (_zones.first['id'] ?? '').toString();
        }
      });
    } catch (_) {
      // Keep sessions page usable even if zones request fails.
    }
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = '';
    });
    try {
      final dio = ref.read(dioProvider);
      final headers = _authHeaders();
      final results = await Future.wait([
        dio.get<List<dynamic>>(
          '/api/sessions',
          queryParameters: {'status': 'ACTIVE'},
          options: Options(headers: headers),
        ),
        dio.get<List<dynamic>>(
          '/api/sessions',
          queryParameters: {'status': 'PAID'},
          options: Options(headers: headers),
        ),
        dio.get<List<dynamic>>(
          '/api/sessions',
          queryParameters: {'status': 'OVERDUE'},
          options: Options(headers: headers),
        ),
      ]);
      var prebookRows = <Map<String, dynamic>>[];
      var prebookError = '';
      try {
        final prebookRes = await dio.get<List<dynamic>>(
          '/api/sessions/prebook/all',
          options: Options(headers: headers),
        );
        prebookRows = (prebookRes.data ?? const [])
            .whereType<Map<String, dynamic>>()
            .toList();
      } on DioException catch (e) {
        final data = e.response?.data;
        final apiError = data is Map<String, dynamic> ? (data['error']?.toString() ?? '') : '';
        prebookError = apiError.isNotEmpty ? apiError : 'Prebooked sessions feed unavailable.';
      } catch (_) {
        prebookError = 'Prebooked sessions feed unavailable.';
      }
      final sessionsById = <String, Map<String, dynamic>>{};
      for (final res in results) {
        for (final row in (res.data ?? const []).whereType<Map<String, dynamic>>()) {
          final id = (row['id'] ?? '').toString();
          if (id.isNotEmpty) sessionsById[id] = row;
        }
      }
      final rows = sessionsById.values.toList();
      rows.sort((a, b) {
        final aTime = DateTime.tryParse((a['startedAt'] ?? '').toString()) ?? DateTime.fromMillisecondsSinceEpoch(0);
        final bTime = DateTime.tryParse((b['startedAt'] ?? '').toString()) ?? DateTime.fromMillisecondsSinceEpoch(0);
        return bTime.compareTo(aTime);
      });
      if (!mounted) return;
      setState(() {
        _items = rows;
        _prebooked = prebookRows;
        _prebookError = prebookError;
      });
    } on DioException catch (e) {
      final data = e.response?.data;
      final apiError = data is Map<String, dynamic> ? (data['error']?.toString() ?? '') : '';
      if (!mounted) return;
      setState(() => _error = apiError.isNotEmpty ? apiError : 'Failed to load active sessions.');
    } catch (_) {
      if (!mounted) return;
      setState(() => _error = 'Failed to load active sessions.');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  String _fmtDuration(dynamic rawMinutes) {
    final m = (rawMinutes is num) ? rawMinutes.toInt() : int.tryParse((rawMinutes ?? '').toString()) ?? 0;
    final h = m ~/ 60;
    final mm = m % 60;
    return '${h}h ${mm.toString().padLeft(2, '0')}m';
  }

  String _fmtRemaining(dynamic rawSeconds) {
    final sec = (rawSeconds is num) ? rawSeconds.toInt() : int.tryParse((rawSeconds ?? '').toString()) ?? 0;
    if (sec <= 0) return 'Expired';
    final min = sec ~/ 60;
    final s = sec % 60;
    return '${min}m ${s.toString().padLeft(2, '0')}s';
  }

  Future<void> _createSession() async {
    final zoneId = (_zoneId ?? '').trim();
    final plate = _plateCtrl.text.trim();
    if (zoneId.isEmpty) {
      setState(() => _createError = 'Please select a zone.');
      return;
    }
    if (plate.isEmpty) {
      setState(() => _createError = 'Plate number is required.');
      return;
    }

    setState(() {
      _creating = true;
      _createError = '';
      _createSuccess = '';
    });
    try {
      final dio = ref.read(dioProvider);
      await dio.post<Map<String, dynamic>>(
        '/api/sessions',
        data: {
          'zoneId': zoneId,
          'plateNumber': plate,
        },
        options: Options(headers: _authHeaders()),
      );
      if (!mounted) return;
      setState(() {
        _createSuccess = 'Session created successfully.';
        _plateCtrl.clear();
      });
      await _load();
    } on DioException catch (e) {
      final data = e.response?.data;
      final apiError = data is Map<String, dynamic> ? (data['error']?.toString() ?? '') : '';
      if (!mounted) return;
      setState(() => _createError = apiError.isNotEmpty ? apiError : 'Failed to create session.');
    } catch (_) {
      if (!mounted) return;
      setState(() => _createError = 'Failed to create session.');
    } finally {
      if (mounted) setState(() => _creating = false);
    }
  }

  String _fmtMoney(dynamic cents) {
    final value = (cents is num) ? cents.toInt() : int.tryParse((cents ?? '').toString()) ?? 0;
    return '\$${(value / 100).toStringAsFixed(2)}';
  }

  String _fmtDateTime(dynamic raw) {
    final dt = DateTime.tryParse((raw ?? '').toString())?.toLocal();
    if (dt == null) return 'Unknown time';
    final y = dt.year.toString().padLeft(4, '0');
    final m = dt.month.toString().padLeft(2, '0');
    final d = dt.day.toString().padLeft(2, '0');
    final hh = dt.hour.toString().padLeft(2, '0');
    final mm = dt.minute.toString().padLeft(2, '0');
    return '$y-$m-$d $hh:$mm';
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF4F5F8),
      appBar: AppBar(
        title: const Text('Active Sessions'),
        actions: [
          IconButton(
            onPressed: _load,
            icon: const Icon(Icons.refresh),
            tooltip: 'Refresh',
          ),
        ],
      ),
      bottomNavigationBar: const MarshalBottomNavBar(currentIndex: 1),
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
            Card(
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      'Create Session',
                      style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800),
                    ),
                    const SizedBox(height: 10),
                    DropdownButtonFormField<String>(
                      value: _zoneId,
                      isExpanded: true,
                      items: _zones
                          .map(
                            (z) => DropdownMenuItem<String>(
                              value: (z['id'] ?? '').toString(),
                              child: Text(
                                '${(z['code'] ?? '').toString()} - ${(z['name'] ?? '').toString()}',
                                overflow: TextOverflow.ellipsis,
                                maxLines: 1,
                              ),
                            ),
                          )
                          .toList(),
                      onChanged: _creating ? null : (v) => setState(() => _zoneId = v),
                      decoration: const InputDecoration(labelText: 'Zone'),
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: _plateCtrl,
                      textCapitalization: TextCapitalization.characters,
                      decoration: const InputDecoration(
                        labelText: 'Motorist plate number',
                        hintText: 'e.g. ABC123',
                      ),
                    ),
                    const SizedBox(height: 12),
                    FilledButton.icon(
                      onPressed: _creating ? null : _createSession,
                      icon: _creating
                          ? const SizedBox(
                              width: 14,
                              height: 14,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : const Icon(Icons.add_road_rounded),
                      label: Text(_creating ? 'Creating...' : 'Create session'),
                    ),
                    if (_createError.isNotEmpty) ...[
                      const SizedBox(height: 8),
                      Text(_createError, style: const TextStyle(color: Colors.red)),
                    ],
                    if (_createSuccess.isNotEmpty) ...[
                      const SizedBox(height: 8),
                      Text(_createSuccess, style: const TextStyle(color: Colors.green)),
                    ],
                  ],
                ),
              ),
            ),
            const SizedBox(height: 10),
            Text(
              'Prebooked Sessions (${_prebooked.length})',
              style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 8),
            if (_prebookError.isNotEmpty) ...[
              Text(_prebookError, style: const TextStyle(color: Colors.red)),
              const SizedBox(height: 8),
            ],
            if (_prebooked.isEmpty && _prebookError.isEmpty)
              Card(
                margin: const EdgeInsets.only(bottom: 10),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                child: const Padding(
                  padding: EdgeInsets.all(14),
                  child: Text('No prebooked sessions right now.'),
                ),
              )
            else
              ..._prebooked.map((p) {
                final plate = (p['plateNumber'] ?? '-').toString();
                final zoneCode = (p['zoneCode'] ?? p['zoneName'] ?? 'Unknown zone').toString();
                final user = p['user'] is Map<String, dynamic> ? p['user'] as Map<String, dynamic> : const <String, dynamic>{};
                final name = (user['name'] ?? '').toString().trim();
                final email = (user['email'] ?? '').toString().trim();
                final userText = name.isNotEmpty ? '$name${email.isNotEmpty ? ' • $email' : ''}' : (email.isNotEmpty ? email : 'Unknown motorist');
                return Card(
                  margin: const EdgeInsets.only(bottom: 10),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                  child: Padding(
                    padding: const EdgeInsets.all(14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                plate,
                                style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16),
                              ),
                            ),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                              decoration: BoxDecoration(
                                color: const Color(0xFFEFF6FF),
                                borderRadius: BorderRadius.circular(999),
                              ),
                              child: const Text(
                                'PREBOOKED',
                                style: TextStyle(
                                  fontWeight: FontWeight.w700,
                                  color: Color(0xFF1D4ED8),
                                  fontSize: 12,
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 8),
                        Text(
                          'Zone: $zoneCode',
                          style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          'Motorist: $userText',
                          style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant),
                        ),
                        const SizedBox(height: 10),
                        Wrap(
                          spacing: 8,
                          runSpacing: 8,
                          children: [
                            _MetaPill(icon: Icons.schedule_outlined, text: 'Booked ${_fmtDateTime(p['prebookedAt'])}'),
                            _MetaPill(icon: Icons.timelapse_outlined, text: 'Expires ${_fmtDateTime(p['expiresAt'])}'),
                            _MetaPill(icon: Icons.hourglass_bottom_outlined, text: 'Remaining ${_fmtRemaining(p['remainingSeconds'])}'),
                            _MetaPill(icon: Icons.timer_outlined, text: 'Duration ${_fmtDuration(p['durationMinutes'])}'),
                          ],
                        ),
                      ],
                    ),
                  ),
                );
              }),
            const SizedBox(height: 8),
            if (!_loading && _error.isEmpty && _items.isEmpty)
              Card(
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                child: const Padding(
                  padding: EdgeInsets.all(14),
                  child: Text('No active sessions at the moment.'),
                ),
              ),
            ..._items.map((s) {
              final zone = s['zone'] is Map<String, dynamic>
                  ? s['zone'] as Map<String, dynamic>
                  : const <String, dynamic>{};
              final plate = (s['plateNumber'] ?? '-').toString();
              final zoneText = (zone['code'] ?? zone['name'] ?? 'Unknown zone').toString();
              final status = (s['status'] ?? 'ACTIVE').toString();
              final startedAt = _fmtDateTime(s['startedAt']);
              final elapsed = (s['elapsedMinutes'] ?? 0).toString();
              final remaining = (s['remainingPaidMinutes'] ?? 0).toString();
              final owed = _fmtMoney(s['owedCents']);

              return Card(
                margin: const EdgeInsets.only(bottom: 10),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              plate,
                              style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16),
                            ),
                          ),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                            decoration: BoxDecoration(
                              color: status == 'OVERDUE'
                                  ? const Color(0xFFFEE2E2)
                                  : const Color(0xFFDCFCE7),
                              borderRadius: BorderRadius.circular(999),
                            ),
                            child: Text(
                              status,
                              style: TextStyle(
                                fontWeight: FontWeight.w700,
                                color: status == 'OVERDUE'
                                    ? const Color(0xFFB91C1C)
                                    : const Color(0xFF166534),
                                fontSize: 12,
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 8),
                      Text(
                        'Zone: $zoneText',
                        style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant),
                      ),
                      const SizedBox(height: 10),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          _MetaPill(icon: Icons.schedule_outlined, text: 'Started $startedAt'),
                          _MetaPill(icon: Icons.timer_outlined, text: 'Elapsed ${elapsed}m'),
                          _MetaPill(icon: Icons.hourglass_bottom_outlined, text: 'Remaining ${remaining}m'),
                          _MetaPill(icon: Icons.payments_outlined, text: 'Owed $owed'),
                        ],
                      ),
                    ],
                  ),
                ),
              );
            }),
          ],
        ),
      ),
    );
  }
}

class _MetaPill extends StatelessWidget {
  const _MetaPill({
    required this.icon,
    required this.text,
  });

  final IconData icon;
  final String text;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: const Color(0xFFF9FAFB),
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: const Color(0xFFE5E7EB)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 14, color: const Color(0xFF6B7280)),
          const SizedBox(width: 6),
          Text(
            text,
            style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
          ),
        ],
      ),
    );
  }
}
