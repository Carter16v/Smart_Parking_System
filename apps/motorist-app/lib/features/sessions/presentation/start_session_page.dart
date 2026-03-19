import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/payments/ecocash_status_poller.dart';
import '../../../core/networking/dio_client.dart';

class StartSessionPage extends ConsumerStatefulWidget {
  const StartSessionPage({super.key, this.initialZoneId});

  final String? initialZoneId;

  @override
  ConsumerState<StartSessionPage> createState() => _StartSessionPageState();
}

class _StartSessionPageState extends ConsumerState<StartSessionPage> {
  bool _loadingZones = true;
  bool _submitting = false;
  String _error = '';
  String _message = '';
  List<Map<String, dynamic>> _zones = [];
  List<String> _savedPlates = [];
  Map<String, Map<String, dynamic>> _vehicleByPlate = {};
  String? _zoneId;
  String? _selectedPlate;
  int _durationMinutes = 30;
  final _plateCtrl = TextEditingController();
  bool _hasActiveSession = false;
  String _activeSessionHint = '';

  bool _isActiveSessionRecord(Map<String, dynamic> s) {
    final status = (s['status'] ?? '').toString();
    final isActiveStatus = status == 'ACTIVE' || status == 'PAID' || status == 'OVERDUE';
    if (!isActiveStatus) return false;
    final endedAtRaw = s['endedAt'];
    return endedAtRaw == null || endedAtRaw.toString().trim().isEmpty || endedAtRaw.toString() == 'null';
  }

  @override
  void initState() {
    super.initState();
    _loadZones();
  }

  Future<void> _loadZones() async {
    setState(() {
      _loadingZones = true;
      _error = '';
    });
    try {
      final savedPlates = await ref.read(secureStorageProvider).readVehiclePlates();
      final dio = ref.read(dioProvider);
      final responses = await Future.wait([
        dio.get<List<dynamic>>('/api/zones'),
        dio.get<List<dynamic>>('/api/sessions'),
        dio.get<List<dynamic>>('/api/vehicles/me'),
      ]);
      final res = responses[0];
      final sessionsRes = responses[1];
      final vehiclesRes = responses[2];
      final rows = (res.data ?? const [])
          .whereType<Map<String, dynamic>>()
          .where((z) => z['enabled'] != false)
          .toList();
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
      final activeSession = (sessionsRes.data ?? const [])
          .whereType<Map<String, dynamic>>()
          .firstWhere(
            (s) => _isActiveSessionRecord(s),
            orElse: () => {},
          );
      final hasActive = activeSession.isNotEmpty;
      final activePlate = (activeSession['plateNumber'] ?? '').toString();
      final activeZone = ((activeSession['zone'] as Map<String, dynamic>?)?['code'] ?? '').toString();
      final activeStatus = (activeSession['status'] ?? '').toString();
      setState(() {
        _zones = rows;
        _savedPlates = effectivePlates;
        _vehicleByPlate = vehicleByPlate;
        _hasActiveSession = hasActive;
        _activeSessionHint = hasActive
            ? 'Active session already running'
                '${activePlate.isNotEmpty ? ' ($activePlate)' : ''}'
                '${activeZone.isNotEmpty ? ' in $activeZone' : ''}'
                '${activeStatus.isNotEmpty ? ' • $activeStatus' : ''}.'
            : '';
        if (_savedPlates.isNotEmpty && !_savedPlates.contains(_selectedPlate)) {
          _selectedPlate = _savedPlates.first;
        }
        if (_zones.isNotEmpty) {
          final preferred = widget.initialZoneId?.trim();
          final hasPreferred = preferred != null &&
              preferred.isNotEmpty &&
              _zones.any((z) => (z['id'] ?? '').toString() == preferred);
          _zoneId = hasPreferred ? preferred : (_zones.first['id'] ?? '').toString();
        }
      });
    } catch (_) {
      setState(() => _error = 'Failed to load zones.');
    } finally {
      if (mounted) setState(() => _loadingZones = false);
    }
  }

  Map<String, dynamic>? _selectedVehicle() {
    final plate = (_selectedPlate ?? '').trim();
    if (plate.isEmpty) return null;
    return _vehicleByPlate[plate];
  }

  Future<void> _submit() async {
    if (_hasActiveSession) {
      setState(() => _error = 'You already have an active parking session. End it before starting another.');
      return;
    }
    if (_zoneId == null || _zoneId!.isEmpty) {
      setState(() => _error = 'Please select a zone.');
      return;
    }
    final plateValue = (_selectedPlate ?? _plateCtrl.text).trim();
    if (plateValue.isEmpty) {
      setState(() => _error = 'Please enter plate number.');
      return;
    }
    setState(() {
      _submitting = true;
      _error = '';
      _message = '';
    });
    try {
      final amountCents = _amountCentsForDuration(_durationMinutes);
      final paymentMethod = await _pickPaymentMethod(amountCents);
      if (!mounted || paymentMethod == null) {
        return;
      }
      if (paymentMethod == 'wallet') {
        await _startSessionWithWallet(plateValue);
        setState(() {
          _message =
              'Session started with wallet for ${_formatDuration(_durationMinutes)} (${_formatMoney(amountCents)}).';
        });
      } else {
        final paymentRef = await _startSessionWithEcoCash(plateValue, amountCents);
        final statusBody = await waitForEcoCashStatus(
          dio: ref.read(dioProvider),
          paymentRef: paymentRef,
        );
        final status = (statusBody['status'] ?? 'PENDING').toString().toUpperCase();
        if (status == 'SUCCESS') {
          setState(() {
            _message =
                'EcoCash payment confirmed.\n'
                'Parking space allocated for ${_formatDuration(_durationMinutes)} (${_formatMoney(amountCents)}).';
          });
          await _loadZones();
        } else if (status == 'FAILED') {
          throw Exception('EcoCash payment failed. Please try again.');
        } else {
          setState(() {
            _message =
                'EcoCash payment initiated.\n'
                'Reference: $paymentRef\n'
                'Still pending callback confirmation.';
          });
        }
      }
      _plateCtrl.clear();
    } on DioException catch (e) {
      final data = e.response?.data;
      final apiError = data is Map<String, dynamic> ? data['error'] as String? : null;
      setState(() => _error = apiError ?? 'Failed to start session.');
    } on Exception catch (e) {
      final msg = e.toString().replaceFirst('Exception: ', '').trim();
      setState(() => _error = msg.isEmpty ? 'Failed to start session.' : msg);
    } catch (_) {
      setState(() => _error = 'Failed to start session.');
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  Future<String> _startSessionWithEcoCash(String plateValue, int amountCents) async {
    final res = await ref.read(dioProvider).post<Map<String, dynamic>>(
          '/api/payments/initiate-session',
          data: {
            'zoneId': _zoneId,
            'plateNumber': plateValue,
            'durationMinutes': _durationMinutes,
          },
        );
    final body = res.data ?? {};
    final status = (body['status'] ?? '').toString();
    final paymentRef = (body['paymentRef'] ?? '').toString();
    if (paymentRef.isEmpty) {
      throw Exception('Payment reference missing.');
    }
    if (status != 'PENDING' && status != 'SUCCESS') {
      throw Exception('EcoCash payment was not successful.');
    }
    return paymentRef;
  }

  Future<void> _startSessionWithWallet(String plateValue) async {
    await ref.read(dioProvider).post<Map<String, dynamic>>(
      '/api/payments/initiate-session-wallet',
      data: {
        'zoneId': _zoneId,
        'plateNumber': plateValue,
        'durationMinutes': _durationMinutes,
      },
    );
  }

  Future<String?> _pickPaymentMethod(int amountCents) async {
    int walletBalanceCents = 0;
    try {
      final walletRes = await ref.read(dioProvider).get<Map<String, dynamic>>('/api/payments/wallet-balance');
      walletBalanceCents = (walletRes.data?['walletBalanceCents'] as num?)?.toInt() ?? 0;
    } catch (_) {}

    if (!mounted) return null;
    String selected = 'ecocash';
    return showDialog<String>(
      context: context,
      builder: (context) {
        return StatefulBuilder(
          builder: (context, setLocalState) {
            final hasWalletFunds = walletBalanceCents >= amountCents;
            return AlertDialog(
              title: const Text('Choose payment method'),
              content: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    RadioListTile<String>(
                      value: 'ecocash',
                      groupValue: selected,
                      isThreeLine: true,
                      title: const Text('EcoCash'),
                      subtitle: const Text('Use EcoCash sandbox payment'),
                      onChanged: (v) => setLocalState(() => selected = v ?? 'ecocash'),
                    ),
                    RadioListTile<String>(
                      value: 'wallet',
                      groupValue: selected,
                      isThreeLine: true,
                      title: const Text('Wallet'),
                      subtitle: Text(
                        'Balance: ${_formatMoney(walletBalanceCents)}'
                        '${hasWalletFunds ? '' : ' (insufficient for this session)'}',
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                      ),
                      onChanged: (v) => setLocalState(() => selected = v ?? 'wallet'),
                    ),
                  ],
                ),
              ),
              actions: [
                TextButton(
                  onPressed: () => Navigator.of(context).pop(),
                  child: const Text('Cancel'),
                ),
                FilledButton(
                  onPressed: selected == 'wallet' && !hasWalletFunds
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

  @override
  void dispose() {
    _plateCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final amountCents = _amountCentsForDuration(_durationMinutes);
    final theme = Theme.of(context);
    final cs = theme.colorScheme;
    return Scaffold(
      appBar: AppBar(title: const Text('Start Parking Session')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(20),
              color: cs.primaryContainer.withValues(alpha: 0.35),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Start a new parking session',
                  style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 6),
                Text(
                  'Select your zone, choose duration and pay to reserve your spot.',
                  style: theme.textTheme.bodyMedium?.copyWith(color: cs.onSurfaceVariant),
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),
          Card(
            elevation: 0,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(20),
              side: BorderSide(color: cs.outlineVariant),
            ),
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (_loadingZones)
                    const LinearProgressIndicator()
                  else
                    DropdownButtonFormField<String>(
                      value: _zoneId,
                      isExpanded: true,
                      borderRadius: BorderRadius.circular(14),
                      icon: const Icon(Icons.keyboard_arrow_down_rounded),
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
                      onChanged: (v) => setState(() => _zoneId = v),
                      decoration: _fieldDecoration(
                        context,
                        label: 'Parking zone',
                        hint: 'Choose where to park',
                        icon: Icons.location_on_outlined,
                      ),
                    ),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<int>(
                    value: _durationMinutes,
                    isExpanded: true,
                    borderRadius: BorderRadius.circular(14),
                    icon: const Icon(Icons.keyboard_arrow_down_rounded),
                    items: const [
                      DropdownMenuItem(value: 30, child: Text('0h 30m')),
                      DropdownMenuItem(value: 60, child: Text('1h 00m')),
                      DropdownMenuItem(value: 90, child: Text('1h 30m')),
                      DropdownMenuItem(value: 120, child: Text('2h 00m')),
                      DropdownMenuItem(value: 150, child: Text('2h 30m')),
                      DropdownMenuItem(value: 180, child: Text('3h 00m')),
                    ],
                    onChanged: (v) => setState(() => _durationMinutes = v ?? 30),
                    decoration: _fieldDecoration(
                      context,
                      label: 'Parking duration',
                      hint: 'Choose session time',
                      icon: Icons.schedule_outlined,
                    ),
                  ),
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                    decoration: BoxDecoration(
                      color: cs.surfaceContainerHighest.withValues(alpha: 0.6),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Row(
                      children: [
                        Icon(Icons.payments_outlined, color: cs.primary),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            'Pay first: ${_formatDuration(_durationMinutes)} = ${_formatMoney(amountCents)}',
                            style: theme.textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w600),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 12),
                  if (_savedPlates.isEmpty)
                    TextField(
                      controller: _plateCtrl,
                      textCapitalization: TextCapitalization.characters,
                      decoration: _fieldDecoration(
                        context,
                        label: 'Plate number',
                        hint: 'ABC 1234',
                        icon: Icons.directions_car_outlined,
                      ),
                    )
                  else
                    Autocomplete<String>(
                      initialValue: TextEditingValue(text: _selectedPlate ?? ''),
                      optionsBuilder: (textEditingValue) {
                        final query = textEditingValue.text.trim().toLowerCase();
                        if (query.isEmpty) return _savedPlates;
                        return _savedPlates.where((plate) => plate.toLowerCase().contains(query));
                      },
                      onSelected: (value) {
                        setState(() => _selectedPlate = value);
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
                            if (exactMatch != _selectedPlate) {
                              setState(() => _selectedPlate = exactMatch);
                            }
                          },
                          decoration: _fieldDecoration(
                            context,
                            label: 'Plate number',
                            hint: 'Search saved plate',
                            icon: Icons.badge_outlined,
                          ),
                        );
                      },
                    ),
                  if (_selectedVehicle() != null) ...[
                    const SizedBox(height: 10),
                    _vehicleDetailsCard(context, _selectedVehicle()!),
                  ],
                  if (_error.isNotEmpty) ...[
                    const SizedBox(height: 12),
                    _feedbackBanner(context, _error, isError: true),
                  ],
                  if (_hasActiveSession) ...[
                    const SizedBox(height: 12),
                    _feedbackBanner(
                      context,
                      _activeSessionHint.isNotEmpty
                          ? _activeSessionHint
                          : 'You already have an active parking session.',
                      isError: true,
                    ),
                    const SizedBox(height: 10),
                    OutlinedButton.icon(
                      onPressed: () => context.push('/session/active'),
                      icon: const Icon(Icons.directions_car_filled_outlined),
                      label: const Text('Go to Active Session'),
                    ),
                  ],
                  if (_message.isNotEmpty) ...[
                    const SizedBox(height: 12),
                    _feedbackBanner(context, _message, isError: false),
                  ],
                  const SizedBox(height: 16),
                  FilledButton.icon(
                    onPressed: _submitting || _hasActiveSession ? null : _submit,
                    icon: _submitting
                        ? const SizedBox(
                            width: 16,
                            height: 16,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : const Icon(Icons.local_parking_rounded),
                    label: Text(
                      _submitting
                          ? 'Processing...'
                          : _hasActiveSession
                          ? 'Active session in progress'
                          : 'Pay & allocate space',
                    ),
                    style: FilledButton.styleFrom(
                      minimumSize: const Size.fromHeight(52),
                      textStyle: const TextStyle(fontWeight: FontWeight.w700),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  InputDecoration _fieldDecoration(
    BuildContext context, {
    required String label,
    required String hint,
    required IconData icon,
  }) {
    final cs = Theme.of(context).colorScheme;
    return InputDecoration(
      labelText: label,
      hintText: hint,
      prefixIcon: Icon(icon),
      filled: true,
      fillColor: cs.surfaceContainerHighest.withValues(alpha: 0.45),
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: BorderSide(color: cs.outlineVariant),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: BorderSide(color: cs.outlineVariant),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: BorderSide(color: cs.primary, width: 1.2),
      ),
    );
  }

  Widget _feedbackBanner(BuildContext context, String text, {required bool isError}) {
    final cs = Theme.of(context).colorScheme;
    final bg = isError ? cs.errorContainer : cs.primaryContainer.withValues(alpha: 0.5);
    final fg = isError ? cs.onErrorContainer : cs.onPrimaryContainer;
    final icon = isError ? Icons.error_outline : Icons.check_circle_outline;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Row(
        children: [
          Icon(icon, size: 18, color: fg),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              text,
              style: TextStyle(color: fg, fontWeight: FontWeight.w600),
            ),
          ),
        ],
      ),
    );
  }

  Widget _vehicleDetailsCard(BuildContext context, Map<String, dynamic> vehicle) {
    final cs = Theme.of(context).colorScheme;
    final plate = (vehicle['plateNumber'] ?? '-').toString();
    final make = (vehicle['make'] ?? '-').toString();
    final model = (vehicle['model'] ?? '-').toString();
    final color = (vehicle['color'] ?? '-').toString();
    final type = (vehicle['vehicleType'] ?? '-').toString();
    final year = vehicle['year']?.toString();
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: cs.surfaceContainerHighest.withValues(alpha: 0.5),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Selected vehicle details',
            style: Theme.of(context).textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 6),
          Text('$plate • $type'),
          Text('$make $model'),
          Text('Color: $color${year != null && year.isNotEmpty ? ' • Year: $year' : ''}'),
        ],
      ),
    );
  }

  int _amountCentsForDuration(int minutes) {
    return ((minutes / 60) * 100).round();
  }

  String _formatMoney(int cents) => '\$${(cents / 100).toStringAsFixed(2)}';

  String _formatDuration(int minutes) {
    final h = minutes ~/ 60;
    final m = minutes % 60;
    return '${h}h ${m.toString().padLeft(2, '0')}m';
  }
}
