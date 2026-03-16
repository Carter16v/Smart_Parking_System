import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';
import 'package:go_router/go_router.dart';
import '../../../core/widgets/motorist_curved_nav_bar.dart';
import '../../home/data/home_repository.dart';

class FreeBaysPage extends ConsumerStatefulWidget {
  const FreeBaysPage({super.key});

  @override
  ConsumerState<FreeBaysPage> createState() => _FreeBaysPageState();
}

class _FreeBaysPageState extends ConsumerState<FreeBaysPage> {
  bool _loading = true;
  String _error = '';
  List<GuidanceZone> _freeZones = const [];
  String _query = '';
  double? _userLat;
  double? _userLng;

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
      final location = await _getUserLocation();
      final snapshot = await ref.read(homeRepositoryProvider).fetchHomeSnapshot();
      final zones = snapshot.zones
          .where((z) => z.occupancyPercent < 100 && z.availability.toLowerCase() != 'full')
          .toList()
        ..sort((a, b) {
          final da = _distanceKm(a, location?.$1, location?.$2);
          final db = _distanceKm(b, location?.$1, location?.$2);
          if (da != null && db != null) return da.compareTo(db);
          if (da != null) return -1;
          if (db != null) return 1;
          return a.occupancyPercent.compareTo(b.occupancyPercent);
        });
      if (!mounted) return;
      setState(() {
        _freeZones = zones;
        _userLat = location?.$1;
        _userLng = location?.$2;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() => _error = 'Failed to load free bays.');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  int? _availableBays(GuidanceZone z) {
    if (z.capacity == null) return null;
    if (z.activeSessions != null) {
      final free = z.capacity! - z.activeSessions!;
      return free < 0 ? 0 : free;
    }
    final est = ((100 - z.occupancyPercent) / 100 * z.capacity!).round();
    return est < 0 ? 0 : est;
  }

  Future<(double, double)?> _getUserLocation() async {
    try {
      final serviceEnabled = await Geolocator.isLocationServiceEnabled();
      if (!serviceEnabled) return null;
      var permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) {
        permission = await Geolocator.requestPermission();
      }
      if (permission == LocationPermission.denied || permission == LocationPermission.deniedForever) {
        return null;
      }
      final position = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(accuracy: LocationAccuracy.high),
      );
      return (position.latitude, position.longitude);
    } catch (_) {
      return null;
    }
  }

  double? _distanceKm(GuidanceZone z, double? lat, double? lng) {
    if (lat == null || lng == null || z.latitude == null || z.longitude == null) return null;
    final meters = Geolocator.distanceBetween(lat, lng, z.latitude!, z.longitude!);
    return meters / 1000;
  }

  Color _availabilityColor(String availability) {
    final v = availability.toLowerCase();
    if (v == 'available') return Colors.green;
    if (v == 'limited' || v == 'almost full') return Colors.orange;
    return Colors.red;
  }

  void _showBayActions(GuidanceZone zone) {
    showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (context) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                '${zone.code} • ${zone.name}',
                style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 6),
              Text(
                'What would you like to do for this bay?',
                style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant),
              ),
              const SizedBox(height: 12),
              SizedBox(
                width: double.infinity,
                child: FilledButton.icon(
                  onPressed: () {
                    Navigator.of(context).pop();
                    this.context.push('/session/active?zoneId=${zone.zoneId}');
                  },
                  icon: const Icon(Icons.book_online_outlined),
                  label: const Text('Prebook this bay'),
                ),
              ),
              const SizedBox(height: 8),
              SizedBox(
                width: double.infinity,
                child: OutlinedButton.icon(
                  onPressed: () {
                    Navigator.of(context).pop();
                    this.context.push('/session/start?zoneId=${zone.zoneId}');
                  },
                  icon: const Icon(Icons.local_parking_outlined),
                  label: const Text('Start session here'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final q = _query.trim().toLowerCase();
    final filtered = _freeZones.where((z) {
      if (q.isEmpty) return true;
      return z.code.toLowerCase().contains(q) || z.name.toLowerCase().contains(q);
    }).toList();

    return Scaffold(
      backgroundColor: const Color(0xFFF3F4F6),
      appBar: AppBar(title: const Text('Free Parking Bays')),
      bottomNavigationBar: const MotoristCurvedNavBar(currentIndex: 0),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            if (_loading) const LinearProgressIndicator(),
            if (_error.isNotEmpty) ...[
              const SizedBox(height: 10),
              Text(_error, style: const TextStyle(color: Colors.red)),
            ],
            const SizedBox(height: 8),
            Text(
              'Zones with free bays right now',
              style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 10),
            TextField(
              onChanged: (v) => setState(() => _query = v),
              decoration: const InputDecoration(
                prefixIcon: Icon(Icons.search),
                hintText: 'Search bay by code or name',
                border: OutlineInputBorder(),
                isDense: true,
              ),
            ),
            const SizedBox(height: 6),
            Text(
              _userLat != null && _userLng != null
                  ? 'Showing nearest bays first based on your location.'
                  : 'Location unavailable. Showing by occupancy.',
              style: const TextStyle(color: Colors.black54, fontSize: 12),
            ),
            const SizedBox(height: 10),
            if (!_loading && filtered.isEmpty)
              const Card(
                child: Padding(
                  padding: EdgeInsets.all(14),
                  child: Text('No free bays available at the moment. Pull down to refresh.'),
                ),
              )
            else
              ...filtered.map((z) {
                final free = _availableBays(z);
                final color = _availabilityColor(z.availability);
                final distance = _distanceKm(z, _userLat, _userLng);
                return Card(
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                  child: InkWell(
                    borderRadius: BorderRadius.circular(14),
                    onTap: () => _showBayActions(z),
                    child: Padding(
                      padding: const EdgeInsets.all(14),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Expanded(
                                child: Text(
                                  '${z.code} • ${z.name}',
                                  style: const TextStyle(fontWeight: FontWeight.w800),
                                ),
                              ),
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                                decoration: BoxDecoration(
                                  color: color.withValues(alpha: 0.12),
                                  borderRadius: BorderRadius.circular(999),
                                ),
                                child: Text(
                                  z.availability,
                                  style: TextStyle(color: color, fontWeight: FontWeight.w700, fontSize: 12),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 8),
                          Text(
                            free != null
                                ? 'Free bays: $free / ${z.capacity ?? '-'}'
                                : 'Occupancy: ${z.occupancyPercent}%',
                            style: const TextStyle(fontWeight: FontWeight.w600),
                          ),
                          if (distance != null) ...[
                            const SizedBox(height: 3),
                            Text(
                              'Distance: ${distance.toStringAsFixed(2)} km',
                              style: const TextStyle(color: Colors.black54, fontSize: 12),
                            ),
                          ],
                          const SizedBox(height: 8),
                          ClipRRect(
                            borderRadius: BorderRadius.circular(999),
                            child: LinearProgressIndicator(
                              minHeight: 8,
                              value: (z.occupancyPercent.clamp(0, 100)) / 100,
                              backgroundColor: const Color(0xFFE5E7EB),
                              color: color,
                            ),
                          ),
                          const SizedBox(height: 6),
                          Text(
                            'Traffic ${z.trafficIndex ?? 0}%'
                            '${z.likelyToFillInMinutes != null ? ' • Fills in ~${z.likelyToFillInMinutes} min' : ''}',
                            style: const TextStyle(color: Colors.black54, fontSize: 12),
                          ),
                        ],
                      ),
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
