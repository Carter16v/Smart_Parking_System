import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/networking/dio_client.dart';
import '../../../core/widgets/motorist_curved_nav_bar.dart';

class ViolationsPage extends ConsumerStatefulWidget {
  const ViolationsPage({super.key});

  @override
  ConsumerState<ViolationsPage> createState() => _ViolationsPageState();
}

class _ViolationsPageState extends ConsumerState<ViolationsPage> {
  bool _loading = true;
  String _error = '';
  List<Map<String, dynamic>> _items = const [];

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
      final res = await ref.read(dioProvider).get<List<dynamic>>('/api/violations/me');
      final items = (res.data ?? const [])
          .whereType<Map<String, dynamic>>()
          .toList()
        ..sort((a, b) => _toDate(b['notedAt']).compareTo(_toDate(a['notedAt'])));
      if (!mounted) return;
      setState(() => _items = items);
    } on DioException catch (e) {
      if (!mounted) return;
      final data = e.response?.data;
      final apiError = data is Map<String, dynamic> ? (data['error']?.toString() ?? '') : '';
      setState(() => _error = apiError.isNotEmpty ? apiError : 'Failed to load violations.');
    } catch (_) {
      if (!mounted) return;
      setState(() => _error = 'Failed to load violations.');
    } finally {
      if (mounted) {
        setState(() => _loading = false);
      }
    }
  }

  DateTime _toDate(dynamic value) {
    if (value is String) {
      return DateTime.tryParse(value)?.toLocal() ?? DateTime.fromMillisecondsSinceEpoch(0);
    }
    return DateTime.fromMillisecondsSinceEpoch(0);
  }

  String _fmtDate(dynamic value) {
    final d = _toDate(value);
    if (d.millisecondsSinceEpoch == 0) return 'Unknown date';
    final y = d.year.toString().padLeft(4, '0');
    final m = d.month.toString().padLeft(2, '0');
    final day = d.day.toString().padLeft(2, '0');
    final hh = d.hour.toString().padLeft(2, '0');
    final mm = d.minute.toString().padLeft(2, '0');
    return '$y-$m-$day $hh:$mm';
  }

  String _money(dynamic cents) {
    if (cents is! num) return '-';
    return '\$${(cents / 100).toStringAsFixed(2)}';
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Violations')),
      bottomNavigationBar: const MotoristCurvedNavBar(currentIndex: 4),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            if (_loading)
              const Padding(
                padding: EdgeInsets.only(bottom: 12),
                child: LinearProgressIndicator(),
              ),
            if (_error.isNotEmpty)
              Container(
                margin: const EdgeInsets.only(bottom: 12),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: const Color(0xFFFFF1F2),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: const Color(0xFFFECACA)),
                ),
                child: Text(_error, style: const TextStyle(color: Color(0xFF991B1B))),
              ),
            if (!_loading && _items.isEmpty)
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Text(
                    'No violations found on your account.',
                    style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant),
                  ),
                ),
              ),
            ..._items.map((item) {
              final status = (item['status'] ?? 'OPEN').toString();
              final reason = (item['reason'] ?? '').toString().trim();
              final type = (item['violationType'] ?? '').toString().trim();
              final session = item['session'] is Map<String, dynamic>
                  ? item['session'] as Map<String, dynamic>
                  : const <String, dynamic>{};
              final zone = session['zone'] is Map<String, dynamic>
                  ? session['zone'] as Map<String, dynamic>
                  : const <String, dynamic>{};
              return Card(
                margin: const EdgeInsets.only(bottom: 10),
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              type.isEmpty ? 'Violation' : type,
                              style: const TextStyle(fontWeight: FontWeight.w700),
                            ),
                          ),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                            decoration: BoxDecoration(
                              borderRadius: BorderRadius.circular(999),
                              color: status == 'OPEN' ? const Color(0xFFFEF3C7) : const Color(0xFFE0F2FE),
                            ),
                            child: Text(
                              status,
                              style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 8),
                      Text(reason.isEmpty ? 'No reason provided.' : reason),
                      const SizedBox(height: 8),
                      Text('Zone: ${(zone['code'] ?? 'Unknown').toString()}'),
                      Text('Fine: ${_money(item['fineAmountCents'])}'),
                      Text('Logged: ${_fmtDate(item['notedAt'])}'),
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
