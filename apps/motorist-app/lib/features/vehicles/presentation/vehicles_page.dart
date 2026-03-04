import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/networking/dio_client.dart';

class VehiclesPage extends ConsumerStatefulWidget {
  const VehiclesPage({super.key});

  @override
  ConsumerState<VehiclesPage> createState() => _VehiclesPageState();
}

class _VehiclesPageState extends ConsumerState<VehiclesPage> {
  final _plateCtrl = TextEditingController();
  final _makeCtrl = TextEditingController();
  final _modelCtrl = TextEditingController();
  final _colorCtrl = TextEditingController();
  final _yearCtrl = TextEditingController();
  final List<Map<String, dynamic>> _vehicles = [];
  String _vehicleType = 'SEDAN';
  bool _loading = true;
  bool _submitting = false;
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

  @override
  void dispose() {
    _plateCtrl.dispose();
    _makeCtrl.dispose();
    _modelCtrl.dispose();
    _colorCtrl.dispose();
    _yearCtrl.dispose();
    super.dispose();
  }

  Future<void> _addVehicle() async {
    final plate = _plateCtrl.text.trim().toUpperCase();
    final make = _makeCtrl.text.trim();
    final model = _modelCtrl.text.trim();
    final color = _colorCtrl.text.trim();
    final year = int.tryParse(_yearCtrl.text.trim());
    if (plate.isEmpty || make.isEmpty || model.isEmpty || color.isEmpty) {
      setState(() => _error = 'Please fill plate, make, model and color.');
      return;
    }
    setState(() {
      _submitting = true;
      _error = '';
    });
    try {
      await ref.read(dioProvider).post<Map<String, dynamic>>(
            '/api/vehicles',
            data: {
              'plateNumber': plate,
              'make': make,
              'model': model,
              'color': color,
              'year': year,
              'vehicleType': _vehicleType,
            },
          );
      _plateCtrl.clear();
      _makeCtrl.clear();
      _modelCtrl.clear();
      _colorCtrl.clear();
      _yearCtrl.clear();
      await _load();
    } catch (_) {
      if (!mounted) return;
      setState(() => _error = 'Failed to add vehicle.');
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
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
      appBar: AppBar(title: const Text('My Vehicles')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text('Add Vehicle', style: TextStyle(fontWeight: FontWeight.w700)),
                  const SizedBox(height: 10),
                  TextField(
                    controller: _plateCtrl,
                    decoration: const InputDecoration(labelText: 'Plate number'),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: _makeCtrl,
                    decoration: const InputDecoration(labelText: 'Make (e.g. Toyota)'),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: _modelCtrl,
                    decoration: const InputDecoration(labelText: 'Model (e.g. Corolla)'),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: _colorCtrl,
                    decoration: const InputDecoration(labelText: 'Color'),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: _yearCtrl,
                    keyboardType: TextInputType.number,
                    decoration: const InputDecoration(labelText: 'Year (optional)'),
                  ),
                  const SizedBox(height: 10),
                  DropdownButtonFormField<String>(
                    value: _vehicleType,
                    items: const [
                      DropdownMenuItem(value: 'SEDAN', child: Text('Sedan')),
                      DropdownMenuItem(value: 'SUV', child: Text('SUV')),
                      DropdownMenuItem(value: 'TRUCK', child: Text('Truck')),
                      DropdownMenuItem(value: 'BUS', child: Text('Bus')),
                      DropdownMenuItem(value: 'MOTORCYCLE', child: Text('Motorcycle')),
                    ],
                    onChanged: (v) => setState(() => _vehicleType = v ?? 'SEDAN'),
                    decoration: const InputDecoration(labelText: 'Vehicle type'),
                  ),
                  if (_error.isNotEmpty) ...[
                    const SizedBox(height: 10),
                    Text(_error, style: const TextStyle(color: Colors.red)),
                  ],
                  const SizedBox(height: 10),
                  FilledButton(
                    onPressed: _submitting ? null : _addVehicle,
                    child: Text(_submitting ? 'Saving...' : 'Add vehicle'),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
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
                    const Text('No vehicles yet.')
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
