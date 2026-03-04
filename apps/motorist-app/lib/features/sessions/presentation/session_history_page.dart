import 'package:dio/dio.dart';
import 'dart:math';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_stripe/flutter_stripe.dart' hide Card;
import '../../../core/config/env.dart';
import '../../../core/networking/dio_client.dart';
import '../../../core/widgets/motorist_curved_nav_bar.dart';

class SessionHistoryPage extends ConsumerStatefulWidget {
  const SessionHistoryPage({super.key});

  @override
  ConsumerState<SessionHistoryPage> createState() => _SessionHistoryPageState();
}

class _SessionHistoryPageState extends ConsumerState<SessionHistoryPage> {
  static const int _billingUnitMinutes = 30;
  static const int _billingRateCentsPerHour = 100;
  bool _loading = true;
  String _error = '';
  List<Map<String, dynamic>> _sessions = [];
  int? _walletBalanceCents;
  String? _payingSessionId;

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
      final res = await dio.get<List<dynamic>>('/api/sessions');
      final rows = (res.data ?? const []).whereType<Map<String, dynamic>>().toList();
      var walletBalance = _walletBalanceCents;
      try {
        final walletRes = await dio.get<Map<String, dynamic>>('/api/payments/wallet-balance');
        final raw = walletRes.data?['walletBalanceCents'];
        if (raw is num) walletBalance = raw.toInt();
      } catch (_) {}
      if (!mounted) return;
      setState(() {
        _sessions = rows;
        _walletBalanceCents = walletBalance;
      });
    } on DioException catch (e) {
      final data = e.response?.data;
      final apiError = data is Map<String, dynamic> ? data['error'] as String? : null;
      if (!mounted) return;
      setState(() => _error = apiError ?? 'Failed to load sessions.');
    } catch (_) {
      if (!mounted) return;
      setState(() => _error = 'Failed to load sessions.');
    } finally {
      if (mounted) {
        setState(() => _loading = false);
      }
    }
  }

  int _overstayMinutes(Map<String, dynamic> session) {
    final raw = session['overstayMinutes'];
    if (raw is num) return raw.toInt();
    final remainingRaw = session['remainingPaidMinutes'];
    final remaining = remainingRaw is num ? remainingRaw.toInt() : 0;
    return remaining < 0 ? -remaining : 0;
  }

  int _owedCents(Map<String, dynamic> session) {
    final overstay = _overstayMinutes(session);
    if (overstay <= 0) return 0;
    final billableMinutes = ((overstay + _billingUnitMinutes - 1) ~/ _billingUnitMinutes) * _billingUnitMinutes;
    return ((billableMinutes / 60) * _billingRateCentsPerHour).round();
  }

  String _fmtMoney(int cents) => '\$${(cents / 100).toStringAsFixed(2)}';

  String _fmtMinutes(int minutes) {
    final h = minutes ~/ 60;
    final m = minutes % 60;
    return h > 0 ? '${h}h ${m}m' : '${m}m';
  }

  Future<void> _payOutstanding(Map<String, dynamic> session) async {
    final overstay = _overstayMinutes(session);
    final selectedMinutes = ((overstay + _billingUnitMinutes - 1) ~/ _billingUnitMinutes) * _billingUnitMinutes;
    final amount = _owedCents(session);
    if (selectedMinutes <= 0 || amount <= 0) {
      setState(() => _error = 'No outstanding amount for this session.');
      return;
    }

    final method = await showDialog<String>(
      context: context,
      builder: (context) {
        var selectedMethod = 'stripe';
        return StatefulBuilder(
          builder: (context, setModalState) => AlertDialog(
            title: const Text('Clear outstanding'),
            content: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Overstay: ${_fmtMinutes(overstay)}\n'
                  'Billable top-up: ${_fmtMinutes(selectedMinutes)}\n'
                  'Amount due: ${_fmtMoney(amount)}',
                ),
                const SizedBox(height: 10),
                Text(
                  'Wallet balance: ${_walletBalanceCents != null ? _fmtMoney(_walletBalanceCents!) : '-'}',
                  style: const TextStyle(fontWeight: FontWeight.w600),
                ),
                const SizedBox(height: 8),
                RadioListTile<String>(
                  value: 'stripe',
                  groupValue: selectedMethod,
                  contentPadding: EdgeInsets.zero,
                  onChanged: (v) => setModalState(() => selectedMethod = v ?? 'stripe'),
                  title: const Text('Pay with Stripe'),
                ),
                RadioListTile<String>(
                  value: 'wallet',
                  groupValue: selectedMethod,
                  contentPadding: EdgeInsets.zero,
                  onChanged: (v) => setModalState(() => selectedMethod = v ?? 'wallet'),
                  title: const Text('Pay with Wallet'),
                ),
              ],
            ),
            actions: [
              TextButton(onPressed: () => Navigator.of(context).pop(null), child: const Text('Cancel')),
              FilledButton(
                onPressed: () => Navigator.of(context).pop(selectedMethod),
                child: const Text('Pay now'),
              ),
            ],
          ),
        );
      },
    );
    if (method == null) return;

    final sessionId = (session['id'] ?? '').toString();
    setState(() {
      _payingSessionId = sessionId;
      _error = '';
    });

    try {
      if (method == 'wallet') {
        final walletRes = await ref.read(dioProvider).post<Map<String, dynamic>>(
              '/api/payments/wallet',
              data: {
                'sessionId': sessionId,
                'amountCents': amount,
                'paidMinutes': selectedMinutes,
              },
            );
        final body = walletRes.data ?? {};
        final raw = body['walletBalanceCents'];
        if (raw is num) _walletBalanceCents = raw.toInt();
        if (!mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Outstanding cleared with wallet.')),
        );
        await _load();
        return;
      }

      final idempotency = 'history-${DateTime.now().millisecondsSinceEpoch}-${Random().nextInt(99999)}';
      final res = await ref.read(dioProvider).post<Map<String, dynamic>>(
            '/api/payments/initiate',
            data: {
              'sessionId': sessionId,
              'amountCents': amount,
              'paidMinutes': selectedMinutes,
            },
            options: Options(headers: {'Idempotency-Key': idempotency}),
          );
      final body = res.data ?? {};
      final clientSecret = (body['clientSecret'] ?? '').toString();
      if (clientSecret.isEmpty) {
        if (!mounted) return;
        setState(() => _error = 'Payment client secret is missing.');
        return;
      }
      if (AppEnv.stripePublishableKey.isEmpty) {
        if (!mounted) return;
        setState(() => _error = 'Stripe key is not configured in app.');
        return;
      }
      await Stripe.instance.initPaymentSheet(
        paymentSheetParameters: SetupPaymentSheetParameters(
          merchantDisplayName: 'IntelliPark Motorist',
          paymentIntentClientSecret: clientSecret,
          allowsDelayedPaymentMethods: true,
        ),
      );
      await Stripe.instance.presentPaymentSheet();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Payment submitted. Session will refresh after webhook confirmation.')),
      );
      await _load();
    } on DioException catch (e) {
      final data = e.response?.data;
      final apiError = data is Map<String, dynamic> ? data['error'] as String? : null;
      if (!mounted) return;
      setState(() => _error = apiError ?? 'Failed to process payment.');
    } on StripeException catch (e) {
      if (!mounted) return;
      final code = e.error.code;
      if (code == FailureCode.Canceled) {
        setState(() => _error = 'Payment canceled.');
      } else {
        setState(() => _error = e.error.localizedMessage ?? 'Payment failed.');
      }
    } catch (_) {
      if (!mounted) return;
      setState(() => _error = 'Failed to process payment.');
    } finally {
      if (mounted) setState(() => _payingSessionId = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final totalSessions = _sessions.length;
    final totalOwedCents = _sessions.fold<int>(0, (sum, s) => sum + _owedCents(s));
    final withOverstay = _sessions.where((s) => _overstayMinutes(s) > 0).length;

    return Scaffold(
      backgroundColor: const Color(0xFFF3F4F6),
      appBar: AppBar(title: const Text('Parking History')),
      bottomNavigationBar: const MotoristCurvedNavBar(currentIndex: 3),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            if (_loading) const LinearProgressIndicator(),
            if (_error.isNotEmpty) ...[
              const SizedBox(height: 10),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: const Color(0xFFFFF1F2),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: const Color(0xFFFECACA)),
                ),
                child: Text(_error, style: const TextStyle(color: Color(0xFF991B1B))),
              ),
            ],
            const SizedBox(height: 10),
            Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(22),
                gradient: const LinearGradient(
                  colors: [Color(0xFF0F172A), Color(0xFF111827)],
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
                    'Motorist History',
                    style: TextStyle(
                      color: Color(0xFFE5E7EB),
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    '$totalSessions sessions',
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 24,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  const SizedBox(height: 10),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      _heroChip('Overstay cases: $withOverstay'),
                      _heroChip('Outstanding: ${_fmtMoney(totalOwedCents)}'),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            if (!_loading && _sessions.isEmpty)
              Card(
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                child: const Padding(
                  padding: EdgeInsets.all(16),
                  child: Column(
                    children: [
                      Icon(Icons.history_toggle_off_rounded, size: 42, color: Colors.blueGrey),
                      SizedBox(height: 10),
                      Text(
                        'No sessions found yet.',
                        style: TextStyle(fontWeight: FontWeight.w700),
                      ),
                    ],
                  ),
                ),
              )
            else
              ..._sessions.map((s) {
                final zone = (s['zone'] as Map<String, dynamic>? ?? const {});
                final startedAt = (s['startedAt'] ?? '').toString();
                final endedAt = (s['endedAt'] ?? '').toString();
                final overstayed = _overstayMinutes(s);
                final owed = _owedCents(s);
                final status = (s['status'] ?? '-').toString();
                final hasOutstanding = owed > 0;
                return Card(
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                  child: Padding(
                    padding: const EdgeInsets.all(12),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                '${s['plateNumber'] ?? '-'} • ${zone['code'] ?? '-'}',
                                style: const TextStyle(fontWeight: FontWeight.w800),
                              ),
                            ),
                            _statusBadge(status),
                          ],
                        ),
                        const SizedBox(height: 8),
                        Text(
                          'Started: $startedAt',
                          style: const TextStyle(fontSize: 12, color: Colors.black54),
                        ),
                        Text(
                          endedAt.isEmpty ? 'Ended: -' : 'Ended: $endedAt',
                          style: const TextStyle(fontSize: 12, color: Colors.black54),
                        ),
                        const SizedBox(height: 8),
                        Row(
                          children: [
                            Expanded(
                              child: _metricPill(
                                title: 'Overstayed',
                                value: _fmtMinutes(overstayed),
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: _metricPill(
                                title: 'Amount owed',
                                value: _fmtMoney(owed),
                              ),
                            ),
                          ],
                        ),
                        if (hasOutstanding) ...[
                          const SizedBox(height: 10),
                          Align(
                            alignment: Alignment.centerRight,
                            child: OutlinedButton.icon(
                              onPressed: _payingSessionId == (s['id'] ?? '').toString()
                                  ? null
                                  : () => _payOutstanding(s),
                              icon: const Icon(Icons.payment_outlined),
                              label: Text(
                                _payingSessionId == (s['id'] ?? '').toString()
                                    ? 'Processing...'
                                    : 'Clear outstanding',
                              ),
                            ),
                          ),
                        ],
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

  Widget _heroChip(String label) {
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

  Widget _statusBadge(String status) {
    final isEnded = status == 'ENDED';
    final bg = isEnded ? const Color(0xFFEFF6FF) : const Color(0xFFFFF7ED);
    final fg = isEnded ? const Color(0xFF1D4ED8) : const Color(0xFFB45309);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        status,
        style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: fg),
      ),
    );
  }

  Widget _metricPill({required String title, required String value}) {
    return Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: const Color(0xFFF8FAFC),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: const Color(0xFFE5E7EB)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            title,
            style: const TextStyle(fontSize: 11, color: Colors.black54),
          ),
          const SizedBox(height: 2),
          Text(
            value,
            style: const TextStyle(fontWeight: FontWeight.w800),
          ),
        ],
      ),
    );
  }
}
