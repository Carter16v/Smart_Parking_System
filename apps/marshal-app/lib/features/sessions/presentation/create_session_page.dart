import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../auth/state/auth_state.dart';
import '../../../core/networking/dio_client.dart';

class MarshalCreateSessionPage extends ConsumerStatefulWidget {
  const MarshalCreateSessionPage({super.key});

  @override
  ConsumerState<MarshalCreateSessionPage> createState() => _MarshalCreateSessionPageState();
}

class _MarshalCreateSessionPageState extends ConsumerState<MarshalCreateSessionPage> {
  List<Map<String, dynamic>> _zones = const [];
  List<String> _plates = const [];
  String? _zoneId;
  String? _plateNumber;
  bool _loadingZones = true;
  bool _loadingPlates = true;
  bool _creating = false;
  String _error = '';
  String _success = '';

  @override
  void initState() {
    super.initState();
    _loadZones();
    _loadPlates();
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
      final rows = (res.data ?? const []).whereType<Map<String, dynamic>>().toList();
      if (!mounted) return;
      setState(() {
        _zones = rows;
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

  Future<void> _loadPlates() async {
    setState(() {
      _loadingPlates = true;
      _error = '';
    });
    try {
      final dio = ref.read(dioProvider);
      final res = await dio.get<List<dynamic>>(
        '/api/plates',
        options: Options(headers: _authHeaders()),
      );
      final rows = (res.data ?? const []).whereType<Map<String, dynamic>>().toList();
      final allPlates = rows
          .map((row) => (row['plateNumber'] ?? '').toString().trim())
          .where((plate) => plate.isNotEmpty)
          .toSet()
          .toList()
        ..sort();
      if (!mounted) return;
      setState(() {
        _plates = allPlates;
        if ((_plateNumber ?? '').isEmpty && _plates.isNotEmpty) {
          _plateNumber = _plates.first;
        }
      });
    } on DioException catch (e) {
      final data = e.response?.data;
      final apiError = data is Map<String, dynamic> ? (data['error']?.toString() ?? '') : '';
      if (!mounted) return;
      setState(() => _error = apiError.isNotEmpty ? apiError : 'Failed to load available plates.');
    } catch (_) {
      if (!mounted) return;
      setState(() => _error = 'Failed to load available plates.');
    } finally {
      if (mounted) setState(() => _loadingPlates = false);
    }
  }

  Future<void> _createSession() async {
    final zoneId = (_zoneId ?? '').trim();
    final plate = (_plateNumber ?? '').trim();
    if (zoneId.isEmpty) {
      setState(() => _error = 'Please select a zone.');
      return;
    }
    if (plate.isEmpty) {
      setState(() => _error = 'Please select a plate number.');
      return;
    }

    setState(() {
      _creating = true;
      _error = '';
      _success = '';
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
        _success = 'Session created successfully.';
      });
    } on DioException catch (e) {
      final data = e.response?.data;
      final apiError = data is Map<String, dynamic> ? (data['error']?.toString() ?? '') : '';
      if (!mounted) return;
      setState(() => _error = apiError.isNotEmpty ? apiError : 'Failed to create session.');
    } catch (_) {
      if (!mounted) return;
      setState(() => _error = 'Failed to create session.');
    } finally {
      if (mounted) setState(() => _creating = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF4F5F8),
      appBar: AppBar(
        title: const Text('Create Session'),
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (_loadingZones || _loadingPlates) const LinearProgressIndicator(),
                  const SizedBox(height: 8),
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
                  DropdownButtonFormField<String>(
                    value: _plateNumber,
                    isExpanded: true,
                    items: _plates
                        .map(
                          (plate) => DropdownMenuItem<String>(
                            value: plate,
                            child: Text(
                              plate,
                              overflow: TextOverflow.ellipsis,
                              maxLines: 1,
                            ),
                          ),
                        )
                        .toList(),
                    onChanged: _creating ? null : (v) => setState(() => _plateNumber = v),
                    decoration: const InputDecoration(labelText: 'Motorist plate number'),
                  ),
                  if (!_loadingPlates && _plates.isEmpty) ...[
                    const SizedBox(height: 8),
                    const Text(
                      'No plates are currently available in the system.',
                      style: TextStyle(color: Colors.red),
                    ),
                  ],
                  const SizedBox(height: 12),
                  FilledButton.icon(
                    onPressed: _creating || _plates.isEmpty ? null : _createSession,
                    icon: _creating
                        ? const SizedBox(
                            width: 14,
                            height: 14,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : const Icon(Icons.add_road_rounded),
                    label: Text(_creating ? 'Creating...' : 'Create session'),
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
