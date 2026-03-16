import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../auth/state/auth_state.dart';
import '../../../core/networking/dio_client.dart';

class MarshalOpenViolationsPage extends ConsumerStatefulWidget {
  const MarshalOpenViolationsPage({super.key});

  @override
  ConsumerState<MarshalOpenViolationsPage> createState() => _MarshalOpenViolationsPageState();
}

class _MarshalOpenViolationsPageState extends ConsumerState<MarshalOpenViolationsPage> {
  bool _loading = true;
  String _error = '';
  List<Map<String, dynamic>> _items = const [];

  Map<String, String> _authHeaders() {
    final token = ref.read(authTokenProvider);
    if (token == null || token.isEmpty) return const {};
    return {'Authorization': 'Bearer $token'};
  }

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = '';
    });
    try {
      final dio = ref.read(dioProvider);
      final res = await dio.get<List<dynamic>>(
        '/api/violations',
        queryParameters: {'status': 'OPEN'},
        options: Options(headers: _authHeaders()),
      );
      final rows = (res.data ?? const []).whereType<Map<String, dynamic>>().toList();
      if (!mounted) return;
      setState(() => _items = rows);
    } on DioException catch (e) {
      final data = e.response?.data;
      final apiError = data is Map<String, dynamic> ? (data['error']?.toString() ?? '') : '';
      if (!mounted) return;
      setState(() => _error = apiError.isNotEmpty ? apiError : 'Failed to load open violations.');
    } catch (_) {
      if (!mounted) return;
      setState(() => _error = 'Failed to load open violations.');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  dynamic _firstNonNull(List<dynamic> values) {
    for (final v in values) {
      if (v == null) continue;
      if (v is String && v.trim().isEmpty) continue;
      return v;
    }
    return null;
  }

  String _fmtMoney(dynamic cents) {
    final value = (cents is num) ? cents.toInt() : int.tryParse((cents ?? '').toString()) ?? 0;
    return '\$${(value / 100).toStringAsFixed(2)}';
  }

  String _fmtTime(dynamic raw) {
    DateTime? dt;
    if (raw is DateTime) {
      dt = raw.toLocal();
    } else if (raw is int) {
      dt = DateTime.fromMillisecondsSinceEpoch(raw).toLocal();
    } else if (raw is String) {
      final trimmed = raw.trim();
      if (trimmed.isNotEmpty) {
        final asInt = int.tryParse(trimmed);
        if (asInt != null) {
          dt = DateTime.fromMillisecondsSinceEpoch(asInt).toLocal();
        } else {
          dt = DateTime.tryParse(trimmed)?.toLocal();
        }
      }
    }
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
        title: const Text('Open Violations'),
        actions: [
          IconButton(
            onPressed: _load,
            icon: const Icon(Icons.refresh),
            tooltip: 'Refresh',
          ),
        ],
      ),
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
            if (!_loading && _error.isEmpty && _items.isEmpty)
              Card(
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                child: const Padding(
                  padding: EdgeInsets.all(14),
                  child: Text('No open violations right now.'),
                ),
              ),
            ..._items.map((v) {
              final session = v['session'] is Map<String, dynamic>
                  ? v['session'] as Map<String, dynamic>
                  : const <String, dynamic>{};
              final zone = session['zone'] is Map<String, dynamic>
                  ? session['zone'] as Map<String, dynamic>
                  : const <String, dynamic>{};
              final plate = (session['plateNumber'] ?? '-').toString();
              final type = (v['violationType'] ?? 'Violation').toString();
              final reason = (v['reason'] ?? '').toString();
              final zoneText = (zone['code'] ?? zone['name'] ?? 'Unknown zone').toString();
              final notedAt = _fmtTime(
                _firstNonNull([
                  v['notedAt'],
                  v['noted_at'],
                  v['createdAt'],
                  v['created_at'],
                  v['updatedAt'],
                  v['updated_at'],
                  session['startedAt'],
                  session['started_at'],
                  session['endedAt'],
                  session['ended_at'],
                ]),
              );
              final fine = _fmtMoney(v['fineAmountCents']);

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
                              '$type • $plate',
                              style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
                            ),
                          ),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                            decoration: BoxDecoration(
                              color: const Color(0xFFFEF3C7),
                              borderRadius: BorderRadius.circular(999),
                            ),
                            child: const Text(
                              'OPEN',
                              style: TextStyle(
                                fontWeight: FontWeight.w700,
                                color: Color(0xFF92400E),
                                fontSize: 12,
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 8),
                      Text(
                        reason.isEmpty ? 'No reason provided.' : reason,
                        style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant),
                      ),
                      const SizedBox(height: 10),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          _MetaPill(icon: Icons.place_outlined, text: zoneText),
                          _MetaPill(icon: Icons.schedule_outlined, text: notedAt),
                          _MetaPill(icon: Icons.payments_outlined, text: fine),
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
