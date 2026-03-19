import 'dart:async';
import 'dart:math';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';
import '../../../core/payments/ecocash_status_poller.dart';
import '../../../core/networking/dio_client.dart';
import '../../../core/widgets/motorist_curved_nav_bar.dart';

class ActiveSessionPage extends ConsumerStatefulWidget {
  const ActiveSessionPage({super.key, this.initialZoneId});

  final String? initialZoneId;

  @override
  ConsumerState<ActiveSessionPage> createState() => _ActiveSessionPageState();
}

class _ActiveSessionPageState extends ConsumerState<ActiveSessionPage> {
  static const int _billingUnitMinutes = 30;
  static const int _billingRateCentsPerHour = 100;
  bool _loading = true;
  String _error = '';
  Map<String, dynamic>? _session;
  Timer? _tick;
  bool _paying = false;
  String _paymentResult = '';
  Timer? _uiTick;
  int? _walletBalanceCents;
  Map<String, dynamic>? _prebook;
  List<Map<String, dynamic>> _zones = [];
  List<String> _savedPlates = [];
  Map<String, Map<String, dynamic>> _vehicleByPlate = {};
  String? _prebookZoneId;
  String? _prebookPlate;
  int _prebookDurationMinutes = 30;
  bool _prebookBusy = false;

  bool _isActiveSessionRecord(Map<String, dynamic> s) {
    final status = (s['status'] ?? '').toString();
    final isActiveStatus = status == 'ACTIVE' || status == 'OVERDUE' || status == 'PAID';
    if (!isActiveStatus) return false;
    final endedAtRaw = s['endedAt'];
    return endedAtRaw == null || endedAtRaw.toString().trim().isEmpty || endedAtRaw.toString() == 'null';
  }

  @override
  void initState() {
    super.initState();
    _load();
    _tick = Timer.periodic(const Duration(seconds: 30), (_) => _load(silent: true));
    _uiTick = Timer.periodic(const Duration(seconds: 30), (_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _tick?.cancel();
    _uiTick?.cancel();
    super.dispose();
  }

  Future<void> _load({bool silent = false}) async {
    if (!silent) {
      setState(() {
        _loading = true;
        _error = '';
      });
    }
    try {
      final dio = ref.read(dioProvider);
      final responses = await Future.wait([
        dio.get<List<dynamic>>('/api/sessions'),
        dio.get<Map<String, dynamic>>('/api/sessions/prebook'),
        dio.get<List<dynamic>>('/api/zones'),
        dio.get<List<dynamic>>('/api/vehicles/me'),
      ]);
      final res = responses[0] as Response<List<dynamic>>;
      final prebookRes = responses[1] as Response<Map<String, dynamic>>;
      final zonesRes = responses[2] as Response<List<dynamic>>;
      final vehiclesRes = responses[3] as Response<List<dynamic>>;
      final sessions = (res.data ?? const []).whereType<Map<String, dynamic>>();
      Map<String, dynamic>? active;
      for (final s in sessions) {
        if (_isActiveSessionRecord(s)) {
          active = s;
          break;
        }
      }
      var walletBalance = _walletBalanceCents;
      try {
        final walletRes = await dio.get<Map<String, dynamic>>('/api/payments/wallet-balance');
        final raw = walletRes.data?['walletBalanceCents'];
        if (raw is num) {
          walletBalance = raw.toInt();
        }
      } catch (_) {}
      final prebook = (prebookRes.data?['prebook'] is Map<String, dynamic>)
          ? (prebookRes.data?['prebook'] as Map<String, dynamic>)
          : null;
      final zones = (zonesRes.data ?? const [])
          .whereType<Map<String, dynamic>>()
          .where((z) => z['enabled'] != false)
          .toList();
      final savedPlates = await ref.read(secureStorageProvider).readVehiclePlates();
      final vehicles = (vehiclesRes.data ?? const []).whereType<Map<String, dynamic>>().toList();
      final fetchedPlates = vehicles
          .map((v) => (v['plateNumber'] ?? '').toString().trim())
          .where((plate) => plate.isNotEmpty)
          .toSet()
          .toList()
        ..sort();
      final vehicleByPlate = <String, Map<String, dynamic>>{};
      for (final vehicle in vehicles) {
        final plate = (vehicle['plateNumber'] ?? '').toString().trim();
        if (plate.isEmpty) continue;
        vehicleByPlate[plate] = vehicle;
      }
      final effectivePlates = fetchedPlates.isNotEmpty ? fetchedPlates : savedPlates;
      if (!mounted) return;
      setState(() {
        _session = active;
        _walletBalanceCents = walletBalance;
        _prebook = prebook;
        _zones = zones;
        _savedPlates = effectivePlates;
        _vehicleByPlate = vehicleByPlate;
        if (_zones.isNotEmpty) {
          final preferred = widget.initialZoneId?.trim();
          final hasPreferred = preferred != null &&
              preferred.isNotEmpty &&
              _zones.any((z) => (z['id'] ?? '').toString() == preferred);
          if (_prebookZoneId == null || hasPreferred) {
            _prebookZoneId = hasPreferred ? preferred : (_zones.first['id'] ?? '').toString();
          }
        }
        if ((_prebookPlate == null || !_savedPlates.contains(_prebookPlate)) && _savedPlates.isNotEmpty) {
          _prebookPlate = _savedPlates.first;
        }
      });
    } on DioException catch (e) {
      final data = e.response?.data;
      final apiError = data is Map<String, dynamic> ? data['error'] as String? : null;
      if (!mounted) return;
      setState(() => _error = apiError ?? 'Failed to load active session.');
    } catch (_) {
      if (!mounted) return;
      setState(() => _error = 'Failed to load active session.');
    } finally {
      if (mounted && !silent) {
        setState(() => _loading = false);
      }
    }
  }

  int _normalizePaidMinutes(int minutes) {
    return ((minutes + _billingUnitMinutes - 1) ~/ _billingUnitMinutes) * _billingUnitMinutes;
  }

  Map<String, dynamic>? _selectedPrebookVehicle() {
    final plate = (_prebookPlate ?? '').trim();
    if (plate.isEmpty) return null;
    return _vehicleByPlate[plate];
  }

  int _amountFromMinutes(int minutes) {
    return ((minutes / 60) * _billingRateCentsPerHour).round();
  }

  int _autoTopUpMinutes(Map<String, dynamic> s) {
    final overstay = _overstayMinutes(s);
    if (overstay <= 0) return 0;
    return _normalizePaidMinutes(overstay);
  }

  int _computeDueCents(Map<String, dynamic> s) {
    final topUpMinutes = _autoTopUpMinutes(s);
    if (topUpMinutes <= 0) return 0;
    return _amountFromMinutes(topUpMinutes);
  }

  String _fmtMoney(int cents) {
    return '\$${(cents / 100).toStringAsFixed(2)}';
  }

  String _fmtElapsed(Map<String, dynamic> s) {
    final startedAt = DateTime.tryParse((s['startedAt'] ?? '').toString());
    if (startedAt == null) return '-';
    final d = DateTime.now().difference(startedAt);
    final h = d.inHours;
    final m = d.inMinutes % 60;
    return '${h}h ${m}m';
  }

  int _overstayMinutes(Map<String, dynamic> s) {
    final raw = s['overstayMinutes'];
    if (raw is num) return raw.toInt();
    final remaining = _remainingMinutes(s);
    return remaining < 0 ? -remaining : 0;
  }

  String _fmtMinutes(int minutes) {
    final h = minutes ~/ 60;
    final m = minutes % 60;
    return h > 0 ? '${h}h ${m}m' : '${m}m';
  }

  Future<void> _topUpWallet() async {
    final amountCtrl = TextEditingController(text: '5.00');
    final amount = await showDialog<int>(
      context: context,
      builder: (context) {
        return AlertDialog(
          title: const Text('Add wallet funds'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('Enter amount in dollars (minimum \$1.00).'),
              const SizedBox(height: 10),
              TextField(
                controller: amountCtrl,
                keyboardType: const TextInputType.numberWithOptions(decimal: true),
                decoration: const InputDecoration(
                  labelText: 'Amount (\$)',
                  border: OutlineInputBorder(),
                ),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(context).pop(null),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () {
                final raw = double.tryParse(amountCtrl.text.trim());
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
    amountCtrl.dispose();
    if (amount == null) return;
    if (amount < 100) {
      setState(() => _error = 'Minimum wallet top up is \$1.00');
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
      final rawBalance = body['walletBalanceCents'];
      if (rawBalance is num) {
        _walletBalanceCents = rawBalance.toInt();
      }
      final paymentRef = (body['paymentRef'] ?? '').toString();
      if (paymentRef.isNotEmpty) {
        final statusBody = await waitForEcoCashStatus(
          dio: ref.read(dioProvider),
          paymentRef: paymentRef,
        );
        final status = (statusBody['status'] ?? 'PENDING').toString().toUpperCase();
        if (status == 'FAILED') {
          if (!mounted) return;
          setState(() => _error = 'EcoCash top up failed.');
          return;
        }
      }
      if (!mounted) return;
      setState(() {
        _paymentResult = 'EcoCash top up initiated.\n'
            'Reference: ${(body['paymentRef'] ?? '-').toString()}\n'
            'Amount: ${_fmtMoney(amount)}\n'
            'Wallet updated after callback confirmation.';
      });
      await _load(silent: true);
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

  Future<void> _startPayment(Map<String, dynamic> s) async {
    final selectedMinutes = _autoTopUpMinutes(s);
    final amount = _computeDueCents(s);
    if (selectedMinutes <= 0 || amount <= 0) {
      setState(() => _error = 'No outstanding amount to pay right now.');
      return;
    }
    final method = await showDialog<String>(
      context: context,
      builder: (context) {
        var selectedMethod = 'ecocash';
        return StatefulBuilder(
          builder: (context, setModalState) {
            return AlertDialog(
              title: const Text('Pay Amount Owed'),
              content: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Elapsed overstay: ${_fmtMinutes(_overstayMinutes(s))}\n'
                    'Top-up time: ${_fmtMinutes(selectedMinutes)}\n'
                    'Amount owed: ${_fmtMoney(amount)}',
                  ),
                  const SizedBox(height: 12),
                  Text(
                    'Wallet balance: ${_walletBalanceCents != null ? _fmtMoney(_walletBalanceCents!) : '-'}',
                    style: const TextStyle(fontWeight: FontWeight.w600),
                  ),
                  const SizedBox(height: 8),
                  RadioListTile<String>(
                  value: 'ecocash',
                    groupValue: selectedMethod,
                    contentPadding: EdgeInsets.zero,
                  onChanged: (v) => setModalState(() => selectedMethod = v ?? 'ecocash'),
                  title: const Text('Pay with EcoCash'),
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
                  child: const Text('Continue'),
                ),
              ],
            );
          },
        );
      },
    );
    if (method == null) return;

    setState(() {
      _paying = true;
      _error = '';
      _paymentResult = '';
    });
    try {
              if (method == 'wallet') {
        final walletRes = await ref.read(dioProvider).post<Map<String, dynamic>>(
              '/api/payments/wallet',
              data: {
                'sessionId': (s['id'] ?? '').toString(),
                'amountCents': amount,
                'paidMinutes': selectedMinutes,
              },
            );
        final body = walletRes.data ?? {};
        final rawBalance = body['walletBalanceCents'];
        if (rawBalance is num) {
          _walletBalanceCents = rawBalance.toInt();
        }
        if (!mounted) return;
        setState(() {
          _paymentResult =
              'Paid with wallet successfully.\n'
              'Transaction: ${body['transactionId']}\n'
              'Status: ${body['status']}\n'
              'Wallet balance: ${_walletBalanceCents != null ? _fmtMoney(_walletBalanceCents!) : '-'}';
        });
        await _load(silent: true);
        return;
      }

      final idempotency = 'ecocash-${DateTime.now().millisecondsSinceEpoch}-${Random().nextInt(99999)}';
      final res = await ref.read(dioProvider).post<Map<String, dynamic>>(
            '/api/payments/initiate',
            data: {
              'sessionId': (s['id'] ?? '').toString(),
              'amountCents': amount,
              'paidMinutes': selectedMinutes,
            },
            options: Options(headers: {'Idempotency-Key': idempotency}),
          );
      final body = res.data ?? {};
      final paymentRef = (body['paymentRef'] ?? '').toString();
      if (paymentRef.isNotEmpty) {
        final statusBody = await waitForEcoCashStatus(
          dio: ref.read(dioProvider),
          paymentRef: paymentRef,
        );
        final status = (statusBody['status'] ?? 'PENDING').toString().toUpperCase();
        if (status == 'FAILED') {
          if (!mounted) return;
          setState(() => _error = 'EcoCash payment failed.');
          return;
        }
      }
      if (!mounted) return;
      setState(() {
        _paymentResult = 'EcoCash payment confirmed.\n'
            'Transaction: ${body['transactionId']}\n'
            'Reference: ${body['paymentRef'] ?? '-'}\n'
            'Status: SUCCESS';
      });
      await _load(silent: true);
    } on DioException catch (e) {
      final data = e.response?.data;
      final apiError = data is Map<String, dynamic> ? data['error'] as String? : null;
      if (!mounted) return;
      setState(() => _error = apiError ?? 'Failed to complete payment.');
    } catch (_) {
      if (!mounted) return;
      setState(() => _error = 'Failed to initiate payment.');
    } finally {
      if (mounted) setState(() => _paying = false);
    }
  }

  Future<void> _createPrebook() async {
    if (_prebookZoneId == null || _prebookZoneId!.isEmpty) {
      setState(() => _error = 'Please select a zone first.');
      return;
    }
    final plate = (_prebookPlate ?? '').trim();
    if (plate.isEmpty) {
      setState(() => _error = 'Please choose a vehicle plate.');
      return;
    }
    setState(() {
      _prebookBusy = true;
      _error = '';
      _paymentResult = '';
    });
    try {
      await ref.read(dioProvider).post<Map<String, dynamic>>(
        '/api/sessions/prebook',
        data: {
          'zoneId': _prebookZoneId,
          'plateNumber': plate,
          'durationMinutes': _prebookDurationMinutes,
        },
      );
      if (!mounted) return;
      setState(() {
        _paymentResult =
            'Parking prebooked successfully. You have 10 minutes to park and check in.';
      });
      await _load();
    } on DioException catch (e) {
      final data = e.response?.data;
      final apiError = data is Map<String, dynamic> ? data['error'] as String? : null;
      if (!mounted) return;
      setState(() => _error = apiError ?? 'Failed to prebook parking.');
    } catch (_) {
      if (!mounted) return;
      setState(() => _error = 'Failed to prebook parking.');
    } finally {
      if (mounted) setState(() => _prebookBusy = false);
    }
  }

  Future<void> _cancelPrebook() async {
    setState(() {
      _prebookBusy = true;
      _error = '';
    });
    try {
      await ref.read(dioProvider).post<Map<String, dynamic>>('/api/sessions/prebook/cancel');
      if (!mounted) return;
      setState(() => _paymentResult = 'Prebook cancelled.');
      await _load();
    } on DioException catch (e) {
      final data = e.response?.data;
      final apiError = data is Map<String, dynamic> ? data['error'] as String? : null;
      if (!mounted) return;
      setState(() => _error = apiError ?? 'Failed to cancel prebook.');
    } catch (_) {
      if (!mounted) return;
      setState(() => _error = 'Failed to cancel prebook.');
    } finally {
      if (mounted) setState(() => _prebookBusy = false);
    }
  }

  Future<String?> _pickCheckinPaymentMethod(int amountCents) async {
    if (!mounted) return null;
    String selected = 'ecocash';
    return showDialog<String>(
      context: context,
      builder: (context) {
        return StatefulBuilder(
          builder: (context, setLocalState) {
            final canUseWallet = (_walletBalanceCents ?? 0) >= amountCents;
            return AlertDialog(
              title: const Text('Check in payment'),
              content: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Amount to pay now: ${_fmtMoney(amountCents)}'),
                  const SizedBox(height: 8),
                  RadioListTile<String>(
                    value: 'ecocash',
                    groupValue: selected,
                    contentPadding: EdgeInsets.zero,
                    title: const Text('EcoCash'),
                    onChanged: (v) => setLocalState(() => selected = v ?? 'ecocash'),
                  ),
                  RadioListTile<String>(
                    value: 'wallet',
                    groupValue: selected,
                    contentPadding: EdgeInsets.zero,
                    title: Text(
                      'Wallet (${_walletBalanceCents != null ? _fmtMoney(_walletBalanceCents!) : '-'})',
                    ),
                    onChanged: (v) => setLocalState(() => selected = v ?? 'wallet'),
                  ),
                  if (!canUseWallet)
                    const Padding(
                      padding: EdgeInsets.only(top: 4),
                      child: Text(
                        'Wallet balance is insufficient for this check-in.',
                        style: TextStyle(fontSize: 12, color: Colors.redAccent),
                      ),
                    ),
                ],
              ),
              actions: [
                TextButton(
                  onPressed: () => Navigator.of(context).pop(),
                  child: const Text('Cancel'),
                ),
                FilledButton(
                  onPressed: selected == 'wallet' && !canUseWallet
                      ? null
                      : () => Navigator.of(context).pop(selected),
                  child: const Text('Continue'),
                ),
              ],
            );
          },
        );
      },
    );
  }

  Future<void> _checkInPrebook(Map<String, dynamic> prebook) async {
    final duration = (prebook['durationMinutes'] as num?)?.toInt() ?? 30;
    final amountCents = _amountFromMinutes(duration);
    final method = await _pickCheckinPaymentMethod(amountCents);
    if (method == null) return;

    setState(() {
      _prebookBusy = true;
      _error = '';
      _paymentResult = '';
    });
    try {
      double? lat;
      double? lng;
      try {
        final pos = await Geolocator.getCurrentPosition(
          locationSettings: const LocationSettings(accuracy: LocationAccuracy.high),
        );
        lat = pos.latitude;
        lng = pos.longitude;
      } catch (_) {}

      final res = await ref.read(dioProvider).post<Map<String, dynamic>>(
        '/api/sessions/prebook/checkin',
        data: {
          'paymentMethod': method,
          'latitude': lat,
          'longitude': lng,
        },
      );
      final body = res.data ?? const <String, dynamic>{};
      if (method == 'wallet') {
        if (!mounted) return;
        setState(() {
          _paymentResult = 'Checked in successfully. Session is now active.';
          final balance = body['walletBalanceCents'];
          if (balance is num) {
            _walletBalanceCents = balance.toInt();
          }
        });
        await _load();
        return;
      }

      final paymentRef = (body['paymentRef'] ?? '').toString();
      if (paymentRef.isEmpty) {
        throw Exception('Payment reference missing.');
      }
      final statusBody = await waitForEcoCashStatus(
        dio: ref.read(dioProvider),
        paymentRef: paymentRef,
      );
      final status = (statusBody['status'] ?? 'PENDING').toString().toUpperCase();
      if (!mounted) return;
      if (status == 'SUCCESS') {
        setState(() => _paymentResult = 'Check-in payment confirmed. Session is now active.');
      } else if (status == 'FAILED') {
        setState(() => _error = 'Check-in payment failed.');
      } else {
        setState(() => _paymentResult = 'Check-in payment is pending confirmation.');
      }
      await _load();
    } on DioException catch (e) {
      final data = e.response?.data;
      final apiError = data is Map<String, dynamic> ? data['error'] as String? : null;
      if (!mounted) return;
      setState(() => _error = apiError ?? 'Failed to check in prebook.');
    } on Exception catch (e) {
      final msg = e.toString().replaceFirst('Exception: ', '').trim();
      if (!mounted) return;
      setState(() => _error = msg.isEmpty ? 'Failed to check in prebook.' : msg);
    } catch (_) {
      if (!mounted) return;
      setState(() => _error = 'Failed to check in prebook.');
    } finally {
      if (mounted) setState(() => _prebookBusy = false);
    }
  }

  String _prebookCountdown(Map<String, dynamic> prebook) {
    final remaining = (prebook['remainingSeconds'] as num?)?.toInt() ?? 0;
    if (remaining <= 0) return 'Expired';
    final min = remaining ~/ 60;
    final sec = remaining % 60;
    return '${min}m ${sec.toString().padLeft(2, '0')}s left to check in';
  }

  Future<void> _endSession(Map<String, dynamic> s) async {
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
    if (confirmed != true) return;

    // If there is outstanding due, settle first then end.
    if (_computeDueCents(s) > 0) {
      await _startPayment(s);
      await _load(silent: true);
      final refreshed = _session;
      if (refreshed == null || _computeDueCents(refreshed) > 0) {
        if (mounted) {
          setState(() => _error = 'Please complete payment before ending the session.');
        }
        return;
      }
    }

    setState(() {
      _paying = true;
      _error = '';
      _paymentResult = '';
    });
    try {
      await ref.read(dioProvider).patch<Map<String, dynamic>>(
            '/api/sessions/${(s['id'] ?? '').toString()}',
            data: {
              'status': 'ENDED',
              'endedAt': DateTime.now().toUtc().toIso8601String(),
            },
          );
      if (!mounted) return;
      setState(() => _paymentResult = 'Session ended successfully.');
      await _load();
    } on DioException catch (e) {
      final data = e.response?.data;
      final apiError = data is Map<String, dynamic> ? data['error'] as String? : null;
      if (!mounted) return;
      setState(() => _error = apiError ?? 'Failed to end session.');
    } catch (_) {
      if (!mounted) return;
      setState(() => _error = 'Failed to end session.');
    } finally {
      if (mounted) setState(() => _paying = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = _session;
    final zoneIds = _zones.map((z) => (z['id'] ?? '').toString()).toSet();
    final safePrebookZoneId = zoneIds.contains(_prebookZoneId) ? _prebookZoneId : null;
    final safePrebookPlate = _savedPlates.contains(_prebookPlate) ? _prebookPlate : null;
    return Scaffold(
      backgroundColor: const Color(0xFFF3F4F6),
      appBar: AppBar(title: const Text('Active Session')),
      bottomNavigationBar: const MotoristCurvedNavBar(currentIndex: 1),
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
            if (s == null && !_loading) ...[
              const SizedBox(height: 16),
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    children: [
                      const Icon(Icons.timer_off_outlined, size: 40, color: Colors.blueGrey),
                      const SizedBox(height: 10),
                      Text(
                        'No active session found.',
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                      const SizedBox(height: 6),
                      Text(
                        'Prebook a space first, then check in within 10 minutes after parking.',
                        textAlign: TextAlign.center,
                        style: Theme.of(context).textTheme.bodySmall,
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 12),
              if (_prebook != null)
                Card(
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                  child: Padding(
                    padding: const EdgeInsets.all(14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'Current prebook',
                          style: TextStyle(fontWeight: FontWeight.w800),
                        ),
                        const SizedBox(height: 8),
                        Text(
                          '${_prebook!['plateNumber'] ?? '-'} • ${(_prebook!['zoneCode'] ?? _prebook!['zoneName'] ?? '-').toString()}',
                          style: const TextStyle(fontWeight: FontWeight.w700),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          '${_fmtMinutes((_prebook!['durationMinutes'] as num?)?.toInt() ?? 0)} • ${_prebookCountdown(_prebook!)}',
                        ),
                        const SizedBox(height: 10),
                        Row(
                          children: [
                            Expanded(
                              child: FilledButton.icon(
                                onPressed: _prebookBusy ? null : () => _checkInPrebook(_prebook!),
                                icon: const Icon(Icons.local_parking_outlined),
                                label: Text(_prebookBusy ? 'Processing...' : 'I have parked (check in)'),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 8),
                        OutlinedButton.icon(
                          onPressed: _prebookBusy ? null : _cancelPrebook,
                          icon: const Icon(Icons.cancel_outlined),
                          label: const Text('Cancel prebook'),
                        ),
                      ],
                    ),
                  ),
                )
              else
                Card(
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                  child: Padding(
                    padding: const EdgeInsets.all(14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        const Text(
                          'Prebook parking',
                          style: TextStyle(fontWeight: FontWeight.w800),
                        ),
                        const SizedBox(height: 10),
                        DropdownButtonFormField<String>(
                          value: safePrebookZoneId,
                          isExpanded: true,
                          borderRadius: BorderRadius.circular(12),
                          items: _zones
                              .map(
                                (z) => DropdownMenuItem<String>(
                                  value: (z['id'] ?? '').toString(),
                                  child: Text(
                                    '${z['code']} • ${z['name']}',
                                    overflow: TextOverflow.ellipsis,
                                    maxLines: 1,
                                  ),
                                ),
                              )
                              .toList(),
                          onChanged: (v) => setState(() => _prebookZoneId = v),
                          decoration: const InputDecoration(
                            labelText: 'Zone',
                            border: OutlineInputBorder(),
                          ),
                        ),
                        const SizedBox(height: 10),
                        DropdownButtonFormField<int>(
                          value: _prebookDurationMinutes,
                          isExpanded: true,
                          borderRadius: BorderRadius.circular(12),
                          items: const [
                            DropdownMenuItem(value: 30, child: Text('0h 30m')),
                            DropdownMenuItem(value: 60, child: Text('1h 00m')),
                            DropdownMenuItem(value: 90, child: Text('1h 30m')),
                            DropdownMenuItem(value: 120, child: Text('2h 00m')),
                            DropdownMenuItem(value: 150, child: Text('2h 30m')),
                            DropdownMenuItem(value: 180, child: Text('3h 00m')),
                          ],
                          onChanged: (v) => setState(() => _prebookDurationMinutes = v ?? 30),
                          decoration: const InputDecoration(
                            labelText: 'Duration',
                            border: OutlineInputBorder(),
                          ),
                        ),
                        const SizedBox(height: 10),
                        if (_savedPlates.isEmpty)
                          const Text(
                            'No saved plates found. Add a vehicle first in My Vehicles.',
                            style: TextStyle(color: Colors.black54),
                          )
                        else
                          Autocomplete<String>(
                            initialValue: TextEditingValue(text: safePrebookPlate ?? ''),
                            optionsBuilder: (textEditingValue) {
                              final query = textEditingValue.text.trim().toLowerCase();
                              if (query.isEmpty) return _savedPlates;
                              return _savedPlates.where((plate) => plate.toLowerCase().contains(query));
                            },
                            onSelected: (value) {
                              setState(() => _prebookPlate = value);
                            },
                            fieldViewBuilder: (context, textEditingController, focusNode, onFieldSubmitted) {
                              return TextField(
                                controller: textEditingController,
                                focusNode: focusNode,
                                textCapitalization: TextCapitalization.characters,
                                onChanged: (value) {
                                  final typed = value.trim();
                                  String? exactMatch;
                                  for (final plate in _savedPlates) {
                                    if (plate.toLowerCase() == typed.toLowerCase()) {
                                      exactMatch = plate;
                                      break;
                                    }
                                  }
                                  if (exactMatch != _prebookPlate) {
                                    setState(() => _prebookPlate = exactMatch);
                                  }
                                },
                                decoration: const InputDecoration(
                                  labelText: 'Vehicle plate',
                                  hintText: 'Search saved plate',
                                  border: OutlineInputBorder(),
                                ),
                              );
                            },
                          ),
                        if (_selectedPrebookVehicle() != null) ...[
                          const SizedBox(height: 8),
                          _vehicleDetailsCard(_selectedPrebookVehicle()!),
                        ],
                        const SizedBox(height: 10),
                        FilledButton.icon(
                          onPressed: _prebookBusy || _savedPlates.isEmpty || _zones.isEmpty ? null : _createPrebook,
                          icon: const Icon(Icons.book_online_outlined),
                          label: Text(_prebookBusy ? 'Reserving...' : 'Prebook (pay on check-in)'),
                        ),
                      ],
                    ),
                  ),
                ),
            ],
            if (s != null) ...[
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
                    Text(
                      '${s['plateNumber'] ?? '-'} • ${((s['zone'] as Map<String, dynamic>?)?['code'] ?? '-')}',
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 22,
                        fontWeight: FontWeight.w800,
                        letterSpacing: -0.3,
                      ),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      _countdownText(s),
                      style: const TextStyle(
                        color: Color(0xFFE5E7EB),
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    const SizedBox(height: 10),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        _chip('Status ${(s['status'] ?? '-').toString()}'),
                        _chip('Elapsed ${_fmtElapsed(s)}'),
                        if (_overstayMinutes(s) > 0)
                          _chip('Overstay ${_fmtMinutes(_overstayMinutes(s))}'),
                      ],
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
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: _metricTile(
                              context,
                              title: 'Paid time',
                              value: _fmtMinutes((s['paidMinutes'] ?? 0) as int),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: _metricTile(
                              context,
                              title: 'Overstayed',
                              value: _fmtMinutes(_overstayMinutes(s)),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: const Color(0xFFF8FAFC),
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: const Color(0xFFE5E7EB)),
                        ),
                        child: Row(
                          children: [
                            const Icon(Icons.payments_outlined, color: Colors.black87),
                            const SizedBox(width: 8),
                            const Text(
                              'Amount owed',
                              style: TextStyle(fontWeight: FontWeight.w600),
                            ),
                            const Spacer(),
                            Text(
                              _fmtMoney(_computeDueCents(s)),
                              style: const TextStyle(
                                fontWeight: FontWeight.w800,
                                fontSize: 16,
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 10),
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: const Color(0xFFF8FAFC),
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: const Color(0xFFE5E7EB)),
                        ),
                        child: Row(
                          children: [
                            const Icon(Icons.account_balance_wallet_outlined, color: Colors.black87),
                            const SizedBox(width: 8),
                            const Text(
                              'Wallet balance',
                              style: TextStyle(fontWeight: FontWeight.w600),
                            ),
                            const Spacer(),
                            Text(
                              _walletBalanceCents != null ? _fmtMoney(_walletBalanceCents!) : '-',
                              style: const TextStyle(
                                fontWeight: FontWeight.w800,
                                fontSize: 16,
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 8),
                      Align(
                        alignment: Alignment.centerRight,
                        child: OutlinedButton.icon(
                          onPressed: _paying ? null : _topUpWallet,
                          icon: const Icon(Icons.add_circle_outline),
                          label: const Text('Add funds'),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 12),
              FilledButton.icon(
                style: FilledButton.styleFrom(
                  backgroundColor: Colors.black,
                  foregroundColor: Colors.white,
                  padding: const EdgeInsets.symmetric(vertical: 14),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                ),
                onPressed: _paying ? null : () => _startPayment(s),
                icon: const Icon(Icons.payment),
                label: Text(_paying ? 'Processing...' : 'Pay now'),
              ),
              const SizedBox(height: 8),
              OutlinedButton.icon(
                style: OutlinedButton.styleFrom(
                  foregroundColor: Colors.red.shade700,
                  side: BorderSide(color: Colors.red.shade300),
                ),
                onPressed: _paying ? null : () => _endSession(s),
                icon: const Icon(Icons.stop_circle_outlined),
                label: const Text('End session'),
              ),
              const SizedBox(height: 8),
              OutlinedButton.icon(
                onPressed: _loading ? null : () => _load(),
                icon: const Icon(Icons.refresh),
                label: const Text('Refresh'),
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
          ],
        ),
      ),
    );
  }

  int _remainingMinutes(Map<String, dynamic> s) {
    final startedAt = DateTime.tryParse((s['startedAt'] ?? '').toString());
    if (startedAt == null) return 0;
    final paidMinutes = (s['paidMinutes'] ?? 0) as int;
    final elapsed = DateTime.now().difference(startedAt).inMinutes;
    return paidMinutes - elapsed;
  }

  String _countdownText(Map<String, dynamic> s) {
    final remaining = _remainingMinutes(s);
    if (remaining <= 0) {
      final overstayed = _overstayMinutes(s);
      return overstayed > 0
          ? 'Overstayed by ${_fmtMinutes(overstayed)}. Top up now.'
          : 'Time left: 0m (expired). Top up now.';
    }
    final h = remaining ~/ 60;
    final m = remaining % 60;
    return h > 0 ? 'Time left: ${h}h ${m}m' : 'Time left: ${m}m';
  }

  Widget _metricTile(BuildContext context, {required String title, required String value}) {
    return Container(
      padding: const EdgeInsets.all(12),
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
            style: TextStyle(
              fontSize: 12,
              color: Theme.of(context).colorScheme.onSurfaceVariant,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            value,
            style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16),
          ),
        ],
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

  Widget _vehicleDetailsCard(Map<String, dynamic> vehicle) {
    final plate = (vehicle['plateNumber'] ?? '-').toString();
    final make = (vehicle['make'] ?? '-').toString();
    final model = (vehicle['model'] ?? '-').toString();
    final color = (vehicle['color'] ?? '-').toString();
    final type = (vehicle['vehicleType'] ?? '-').toString();
    final year = vehicle['year']?.toString();
    return Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: const Color(0xFFF8FAFC),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: const Color(0xFFE2E8F0)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'Selected vehicle details',
            style: TextStyle(fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 4),
          Text('$plate • $type'),
          Text('$make $model'),
          Text('Color: $color${year != null && year.isNotEmpty ? ' • Year: $year' : ''}'),
        ],
      ),
    );
  }
}
