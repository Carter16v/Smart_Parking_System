import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/networking/dio_client.dart';

class VehiclesPage extends ConsumerStatefulWidget {
  const VehiclesPage({super.key});

  @override
  ConsumerState<VehiclesPage> createState() => _VehiclesPageState();
}

class _VehiclesPageState extends ConsumerState<VehiclesPage> {
  final List<Map<String, dynamic>> _vehicles = [];
  bool _loading = true;
  String _error = '';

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
      final res = await ref.read(dioProvider).get<List<dynamic>>('/api/vehicles/me');
      final rows = (res.data ?? const []).whereType<Map<String, dynamic>>().toList();
      final plates = rows.map((v) => (v['plateNumber'] ?? '').toString()).where((p) => p.isNotEmpty).toList();
      await ref.read(secureStorageProvider).saveVehiclePlates(plates);
      if (!mounted) return;
      setState(() {
        _vehicles
          ..clear()
          ..addAll(rows);
      });
    } catch (_) {
      if (!mounted) return;
      setState(() => _error = 'Failed to load vehicles.');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _goToAddVehicle() async {
    await context.push('/vehicles/add');
    if (!mounted) return;
    await _load();
  }

  Future<void> _deleteVehicle(Map<String, dynamic> vehicle) async {
    final id = (vehicle['id'] ?? '').toString();
    if (id.isEmpty) return;
    await ref.read(dioProvider).delete('/api/vehicles/$id');
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF3F4F6),
      appBar: AppBar(
        title: const Text('My Vehicles'),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 8),
            child: TextButton.icon(
              onPressed: _goToAddVehicle,
              icon: const Icon(Icons.add),
              label: const Text('Add'),
            ),
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (_error.isNotEmpty) ...[
            Text(_error, style: const TextStyle(color: Colors.red)),
            const SizedBox(height: 12),
          ],
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('Saved Vehicles', style: TextStyle(fontWeight: FontWeight.w700)),
                  const SizedBox(height: 10),
                  if (_loading)
                    const LinearProgressIndicator()
                  else if (_vehicles.isEmpty)
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text('No vehicles yet.'),
                        const SizedBox(height: 10),
                        FilledButton.icon(
                          onPressed: _goToAddVehicle,
                          icon: const Icon(Icons.add),
                          label: const Text('Add vehicle'),
                        ),
                      ],
                    )
                  else
                    ..._vehicles.map(
                      (v) => ListTile(
                        contentPadding: EdgeInsets.zero,
                        title: Text('${v['plateNumber'] ?? '-'} • ${v['vehicleType'] ?? '-'}'),
                        subtitle: Text(
                          '${v['make'] ?? '-'} ${v['model'] ?? '-'}\n'
                          'Color: ${v['color'] ?? '-'}'
                          '${v['year'] != null ? '\nYear: ${v['year']}' : ''}',
                        ),
                        trailing: IconButton(
                          onPressed: () async {
                            await _deleteVehicle(v);
                          },
                          icon: const Icon(Icons.delete_outline),
                        ),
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
}
