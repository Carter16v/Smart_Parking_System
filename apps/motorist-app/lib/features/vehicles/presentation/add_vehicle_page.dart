import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/networking/dio_client.dart';

class AddVehiclePage extends ConsumerStatefulWidget {
  const AddVehiclePage({super.key});

  @override
  ConsumerState<AddVehiclePage> createState() => _AddVehiclePageState();
}

class _AddVehiclePageState extends ConsumerState<AddVehiclePage> {
  final _plateCtrl = TextEditingController();
  final _makeCtrl = TextEditingController();
  final _modelCtrl = TextEditingController();
  final _colorCtrl = TextEditingController();
  final _yearCtrl = TextEditingController();
  String _vehicleType = 'SEDAN';
  bool _submitting = false;
  String _error = '';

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
      if (!mounted) return;
      Navigator.of(context).pop();
    } catch (_) {
      if (!mounted) return;
      setState(() => _error = 'Failed to add vehicle.');
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Add Vehicle')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  TextField(
                    controller: _plateCtrl,
                    textCapitalization: TextCapitalization.characters,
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
                  const SizedBox(height: 12),
                  FilledButton(
                    onPressed: _submitting ? null : _addVehicle,
                    child: Text(_submitting ? 'Saving...' : 'Save vehicle'),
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
