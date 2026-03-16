import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../auth/state/auth_state.dart';
import '../../../../core/networking/dio_client.dart';
import '../../../../core/widgets/marshal_bottom_nav_bar.dart';

class MarshalRecordViolationPage extends ConsumerStatefulWidget {
  const MarshalRecordViolationPage({super.key});

  @override
  ConsumerState<MarshalRecordViolationPage> createState() => _MarshalRecordViolationPageState();
}

class _MarshalRecordViolationPageState extends ConsumerState<MarshalRecordViolationPage> {
  final _plateCtrl = TextEditingController();
  final _reasonCtrl = TextEditingController();
  final _fineCtrl = TextEditingController();

  bool _loadingZones = true;
  bool _submitting = false;
  String _error = '';
  String _success = '';
  List<Map<String, dynamic>> _zones = const [];
  String? _zoneId;
  String _type = 'No Payment';

  @override
  void initState() {
    super.initState();
    _loadZones();
  }

  @override
  void dispose() {
    _plateCtrl.dispose();
    _reasonCtrl.dispose();
    _fineCtrl.dispose();
    super.dispose();
  }

  Map<String, String> _authHeaders() {
    final token = ref.read(authTokenProvider);
    if (token == null || token.isEmpty) return const {};
    return {'Authorization': 'Bearer $token'};
  }

  Future<void> _loadZones() async {
    setState(() {
      _loadingZones = true;
      _error = '';
    });
    try {
      final dio = ref.read(dioProvider);
      final res = await dio.get<List<dynamic>>(
        '/api/zones',
        options: Options(headers: _authHeaders()),
      );
      final zones = (res.data ?? const []).whereType<Map<String, dynamic>>().toList();
      if (!mounted) return;
      setState(() {
        _zones = zones;
        if ((_zoneId ?? '').isEmpty && _zones.isNotEmpty) {
          _zoneId = (_zones.first['id'] ?? '').toString();
        }
      });
    } on DioException catch (e) {
      final data = e.response?.data;
      final apiError = data is Map<String, dynamic> ? (data['error']?.toString() ?? '') : '';
      if (!mounted) return;
      setState(() => _error = apiError.isNotEmpty ? apiError : 'Failed to load zones.');
    } catch (_) {
      if (!mounted) return;
      setState(() => _error = 'Failed to load zones.');
    } finally {
      if (mounted) setState(() => _loadingZones = false);
    }
  }

  Future<void> _submit() async {
    final zoneId = (_zoneId ?? '').trim();
    final plate = _plateCtrl.text.trim();
    final reason = _reasonCtrl.text.trim();
    final fineText = _fineCtrl.text.trim();

    if (zoneId.isEmpty) {
      setState(() => _error = 'Please select a zone.');
      return;
    }
    if (plate.isEmpty || reason.isEmpty) {
      setState(() => _error = 'Plate and reason are required.');
      return;
    }

    int? fineAmountCents;
    if (fineText.isNotEmpty) {
      final parsed = double.tryParse(fineText);
      if (parsed == null || parsed < 0) {
        setState(() => _error = 'Invalid fine amount.');
        return;
      }
      fineAmountCents = (parsed * 100).round();
    }

    setState(() {
      _submitting = true;
      _error = '';
      _success = '';
    });
    try {
      final dio = ref.read(dioProvider);
      await dio.post<Map<String, dynamic>>(
        '/api/violations',
        data: {
          'zoneId': zoneId,
          'plateNumber': plate,
          'reason': reason,
          'violationType': _type,
          if (fineAmountCents != null) 'fineAmountCents': fineAmountCents,
        },
        options: Options(headers: _authHeaders()),
      );
      if (!mounted) return;
      setState(() {
        _success = 'Violation recorded successfully.';
        _plateCtrl.clear();
        _reasonCtrl.clear();
        _fineCtrl.clear();
      });
    } on DioException catch (e) {
      final data = e.response?.data;
      final apiError = data is Map<String, dynamic> ? (data['error']?.toString() ?? '') : '';
      if (!mounted) return;
      setState(() => _error = apiError.isNotEmpty ? apiError : 'Failed to record violation.');
    } catch (_) {
      if (!mounted) return;
      setState(() => _error = 'Failed to record violation.');
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    const types = ['No Payment', 'Overstay', 'Wrong Zone'];

    return Scaffold(
      backgroundColor: const Color(0xFFF4F5F8),
      appBar: AppBar(
        title: const Text('Record Violation'),
        actions: [
          IconButton(
            onPressed: _loadZones,
            icon: const Icon(Icons.refresh),
            tooltip: 'Refresh zones',
          ),
        ],
      ),
      bottomNavigationBar: const MarshalBottomNavBar(currentIndex: 2),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (_loadingZones) const LinearProgressIndicator(),
          Card(
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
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
                    onChanged: _submitting ? null : (v) => setState(() => _zoneId = v),
                    decoration: const InputDecoration(labelText: 'Zone'),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: _plateCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Plate number',
                      hintText: 'e.g. ABC123',
                    ),
                  ),
                  const SizedBox(height: 10),
                  DropdownButtonFormField<String>(
                    value: _type,
                    isExpanded: true,
                    items: types
                        .map(
                          (v) => DropdownMenuItem<String>(
                            value: v,
                            child: Text(
                              v,
                              overflow: TextOverflow.ellipsis,
                              maxLines: 1,
                            ),
                          ),
                        )
                        .toList(),
                    onChanged: _submitting
                        ? null
                        : (v) {
                            if (v != null) setState(() => _type = v);
                          },
                    decoration: const InputDecoration(labelText: 'Violation type'),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: _reasonCtrl,
                    maxLines: 2,
                    decoration: const InputDecoration(labelText: 'Reason'),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: _fineCtrl,
                    keyboardType: const TextInputType.numberWithOptions(decimal: true),
                    decoration: const InputDecoration(
                      labelText: 'Fine amount (optional)',
                      hintText: 'e.g. 10.00',
                    ),
                  ),
                  const SizedBox(height: 12),
                  FilledButton.icon(
                    onPressed: _submitting ? null : _submit,
                    icon: _submitting
                        ? const SizedBox(
                            width: 14,
                            height: 14,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : const Icon(Icons.gavel_rounded),
                    label: Text(_submitting ? 'Submitting...' : 'Submit violation'),
                  ),
                  if (_error.isNotEmpty) ...[
                    const SizedBox(height: 8),
                    Text(_error, style: const TextStyle(color: Colors.red)),
                  ],
                  if (_success.isNotEmpty) ...[
                    const SizedBox(height: 8),
                    Text(_success, style: const TextStyle(color: Colors.green)),
                  ],
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
