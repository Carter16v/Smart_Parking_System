import 'dart:math';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_stripe/flutter_stripe.dart' hide Card;
import 'package:go_router/go_router.dart';
import '../../../core/config/env.dart';
import '../../../core/networking/dio_client.dart';
import '../../../core/widgets/motorist_curved_nav_bar.dart';

class WalletPage extends ConsumerStatefulWidget {
  const WalletPage({super.key});

  @override
  ConsumerState<WalletPage> createState() => _WalletPageState();
}

class _WalletPageState extends ConsumerState<WalletPage> {
  static const int _billingUnitMinutes = 30;
  static const int _billingRateCentsPerHour = 100;

  bool _loading = true;
  bool _paying = false;
  String _error = '';
  String _paymentResult = '';
  int? _walletBalanceCents;
  Map<String, dynamic>? _activeSession;
  List<Map<String, dynamic>> _history = const [];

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
      final summaryRes = await dio.get<Map<String, dynamic>>('/api/wallet/summary');
      final rawBalance = summaryRes.data?['walletBalanceCents'];
      final rawActive = summaryRes.data?['activeSession'];
      var history = <Map<String, dynamic>>[];
      try {
        final historyRes = await dio.get<List<dynamic>>('/api/wallet/history?take=20');
        history = (historyRes.data ?? const []).whereType<Map<String, dynamic>>().toList();
      } catch (_) {
        // Keep wallet page usable even if history fails.
      }

      if (!mounted) return;
      setState(() {
        _walletBalanceCents = rawBalance is num ? rawBalance.toInt() : 0;
        _activeSession = rawActive is Map<String, dynamic> ? rawActive : null;
        _history = history;
      });
    } on DioException catch (e) {
      final data = e.response?.data;
      final apiError = data is Map<String, dynamic> ? data['error'] as String? : null;
      if (!mounted) return;
      setState(() => _error = apiError ?? 'Failed to load wallet.');
    } catch (_) {
      if (!mounted) return;
      setState(() => _error = 'Failed to load wallet.');
    } finally {
      if (mounted) {
        setState(() => _loading = false);
      }
    }
  }

  String _fmtMoney(int cents) => '\$${(cents / 100).toStringAsFixed(2)}';

  int _normalizePaidMinutes(int minutes) {
    return ((minutes + _billingUnitMinutes - 1) ~/ _billingUnitMinutes) * _billingUnitMinutes;
  }

  int _amountFromMinutes(int minutes) {
    return ((minutes / 60) * _billingRateCentsPerHour).round();
  }

  int _remainingMinutes(Map<String, dynamic> s) {
    final startedAt = DateTime.tryParse((s['startedAt'] ?? '').toString());
    if (startedAt == null) return 0;
    final paidMinutes = (s['paidMinutes'] ?? 0) as int;
    final elapsed = DateTime.now().difference(startedAt).inMinutes;
    return paidMinutes - elapsed;
  }

  int _overstayMinutes(Map<String, dynamic> s) {
    final raw = s['overstayMinutes'];
    if (raw is num) return raw.toInt();
    final remaining = _remainingMinutes(s);
    return remaining < 0 ? -remaining : 0;
  }

  int _dueMinutes(Map<String, dynamic> s) {
    final overstay = _overstayMinutes(s);
    if (overstay <= 0) return 0;
    return _normalizePaidMinutes(overstay);
  }

  int _dueCents(Map<String, dynamic> s) {
    final dueMinutes = _dueMinutes(s);
    if (dueMinutes <= 0) return 0;
    return _amountFromMinutes(dueMinutes);
  }

  String _fmtMinutes(int minutes) {
    final h = minutes ~/ 60;
    final m = minutes % 60;
    return h > 0 ? '${h}h ${m}m' : '${m}m';
  }

  String _fmtDate(String raw) {
    final dt = DateTime.tryParse(raw);
    if (dt == null) return '-';
    final local = dt.toLocal();
    return '${local.year}-${local.month.toString().padLeft(2, '0')}-${local.day.toString().padLeft(2, '0')} '
        '${local.hour.toString().padLeft(2, '0')}:${local.minute.toString().padLeft(2, '0')}';
  }

  Future<void> _topUpWallet() async {
    var amountText = '5.00';
    final amount = await showDialog<int>(
      context: context,
      builder: (context) {
        return AlertDialog(
          title: const Text('Add wallet funds'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('Enter amount in dollars (minimum \$1.00).'),
                const SizedBox(height: 10),
                TextFormField(
                  initialValue: amountText,
                  onChanged: (value) => amountText = value,
                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                  decoration: const InputDecoration(
                    labelText: 'Amount (\$)',
                    border: OutlineInputBorder(),
                  ),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(context).pop(null),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () {
                final raw = double.tryParse(amountText.trim());
                if (raw == null || raw <= 0) {
                  Navigator.of(context).pop(0);
                  return;
                }
                Navigator.of(context).pop((raw * 100).round());
              },
              child: const Text('Continue'),
            ),
          ],
        );
      },
    );
    if (amount == null) return;
    if (amount < 100) {
      setState(() => _error = 'Minimum wallet top up is \$1.00');
      return;
    }
    if (AppEnv.stripePublishableKey.isEmpty) {
      setState(() => _error = 'Stripe key is not configured in app.');
      return;
    }

    setState(() {
      _paying = true;
      _error = '';
      _paymentResult = '';
    });
    try {
      final idempotency = 'wallet-topup-${DateTime.now().millisecondsSinceEpoch}-${Random().nextInt(99999)}';
      final res = await ref.read(dioProvider).post<Map<String, dynamic>>(
            '/api/payments/wallet/topup-intent',
            data: {'amountCents': amount},
            options: Options(headers: {'Idempotency-Key': idempotency}),
          );
      final body = res.data ?? {};
      final clientSecret = (body['clientSecret'] ?? '').toString();
      if (clientSecret.isEmpty) {
        if (!mounted) return;
        setState(() => _error = 'Top up client secret is missing.');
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
      setState(() {
        _paymentResult =
            'Wallet top up submitted successfully.\n'
            'Amount: ${_fmtMoney(amount)}\n'
            'Wallet balance updates after webhook confirmation.';
      });
      await _load();
    } on StripeException catch (e) {
      if (!mounted) return;
      final code = e.error.code;
      if (code == FailureCode.Canceled) {
        setState(() => _error = 'Top up canceled.');
      } else {
        setState(() => _error = e.error.localizedMessage ?? 'Top up failed.');
      }
    } on DioException catch (e) {
      final data = e.response?.data;
      final apiError = data is Map<String, dynamic> ? data['error'] as String? : null;
      if (!mounted) return;
      setState(() => _error = apiError ?? 'Failed to start top up.');
    } catch (_) {
      if (!mounted) return;
      setState(() => _error = 'Failed to start top up.');
    } finally {
      if (mounted) setState(() => _paying = false);
    }
  }

  Future<void> _payDueWithWallet(Map<String, dynamic> s) async {
    final dueMinutes = _dueMinutes(s);
    final dueCents = _dueCents(s);
    if (dueMinutes <= 0 || dueCents <= 0) {
      setState(() => _error = 'No outstanding amount to pay.');
      return;
    }

    setState(() {
      _paying = true;
      _error = '';
      _paymentResult = '';
    });
    try {
      final res = await ref.read(dioProvider).post<Map<String, dynamic>>(
            '/api/payments/wallet',
            data: {
              'sessionId': (s['id'] ?? '').toString(),
              'amountCents': dueCents,
              'paidMinutes': dueMinutes,
            },
          );
      final body = res.data ?? {};
      final rawBalance = body['walletBalanceCents'];
      if (!mounted) return;
      setState(() {
        if (rawBalance is num) {
          _walletBalanceCents = rawBalance.toInt();
        }
        _paymentResult =
            'Paid with wallet successfully.\n'
            'Transaction: ${body['transactionId']}\n'
            'Status: ${body['status']}';
      });
      await _load();
    } on DioException catch (e) {
      final data = e.response?.data;
      final apiError = data is Map<String, dynamic> ? data['error'] as String? : null;
      if (!mounted) return;
      setState(() => _error = apiError ?? 'Failed to pay with wallet.');
    } catch (_) {
      if (!mounted) return;
      setState(() => _error = 'Failed to pay with wallet.');
    } finally {
      if (mounted) setState(() => _paying = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final active = _activeSession;
    final dueCents = active != null ? _dueCents(active) : 0;
    return Scaffold(
      backgroundColor: const Color(0xFFF3F4F6),
      appBar: AppBar(title: const Text('Wallet')),
      bottomNavigationBar: const MotoristCurvedNavBar(currentIndex: 2),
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
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(22),
                gradient: const LinearGradient(
                  colors: [Color(0xFF0F172A), Color(0xFF111827)],
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                ),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Current Balance',
                    style: TextStyle(
                      color: Color(0xFFE5E7EB),
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    _fmtMoney(_walletBalanceCents ?? 0),
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 30,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  const SizedBox(height: 12),
                  FilledButton.icon(
                    style: FilledButton.styleFrom(
                      backgroundColor: Colors.white,
                      foregroundColor: Colors.black,
                    ),
                    onPressed: _paying ? null : _topUpWallet,
                    icon: const Icon(Icons.add_circle_outline),
                    label: const Text('Add Funds'),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            Card(
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Session Due',
                      style: Theme.of(context).textTheme.titleMedium?.copyWith(
                            fontWeight: FontWeight.w700,
                          ),
                    ),
                    const SizedBox(height: 8),
                    if (active == null)
                      const Text('No active session found.')
                    else ...[
                      Text(
                        '${active['plateNumber'] ?? '-'} • ${((active['zone'] as Map<String, dynamic>?)?['code'] ?? '-')}',
                        style: const TextStyle(fontWeight: FontWeight.w700),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        'Overstayed: ${_fmtMinutes(_overstayMinutes(active))}\n'
                        'Amount due: ${_fmtMoney(dueCents)}',
                      ),
                      const SizedBox(height: 12),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          FilledButton.icon(
                            onPressed: _paying || dueCents <= 0 ? null : () => _payDueWithWallet(active),
                            icon: const Icon(Icons.account_balance_wallet_outlined),
                            label: const Text('Pay with Wallet'),
                          ),
                          OutlinedButton.icon(
                            onPressed: () => context.push('/session/active'),
                            icon: const Icon(Icons.payment),
                            label: const Text('Open Stripe Payment'),
                          ),
                        ],
                      ),
                    ],
                  ],
                ),
              ),
            ),
            const SizedBox(height: 12),
            Card(
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Wallet Activity',
                      style: Theme.of(context).textTheme.titleMedium?.copyWith(
                            fontWeight: FontWeight.w700,
                          ),
                    ),
                    const SizedBox(height: 8),
                    if (_history.isEmpty)
                      const Text('No wallet activity yet.')
                    else
                      ..._history.take(8).map((entry) {
                        final type = (entry['type'] ?? '-').toString();
                        final isCredit = type == 'CREDIT';
                        final amount = (entry['amountCents'] is num) ? (entry['amountCents'] as num).toInt() : 0;
                        final source = (entry['source'] ?? '-').toString();
                        final at = _fmtDate((entry['createdAt'] ?? '').toString());
                        return Container(
                          margin: const EdgeInsets.only(bottom: 8),
                          padding: const EdgeInsets.all(10),
                          decoration: BoxDecoration(
                            color: const Color(0xFFF8FAFC),
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(color: const Color(0xFFE5E7EB)),
                          ),
                          child: Row(
                            children: [
                              Icon(
                                isCredit ? Icons.south_west : Icons.north_east,
                                color: isCredit ? Colors.green : Colors.orange,
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(source, style: const TextStyle(fontWeight: FontWeight.w700)),
                                    Text(at, style: const TextStyle(fontSize: 12, color: Colors.black54)),
                                  ],
                                ),
                              ),
                              Text(
                                '${isCredit ? '+' : '-'}${_fmtMoney(amount)}',
                                style: TextStyle(
                                  fontWeight: FontWeight.w700,
                                  color: isCredit ? Colors.green : Colors.orange,
                                ),
                              ),
                            ],
                          ),
                        );
                      }),
                  ],
                ),
              ),
            ),
            if (_paymentResult.isNotEmpty) ...[
              const SizedBox(height: 12),
              Card(
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: Text(_paymentResult, style: const TextStyle(fontSize: 12)),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
