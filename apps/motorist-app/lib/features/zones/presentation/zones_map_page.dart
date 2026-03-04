import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart';
import 'package:url_launcher/url_launcher.dart';
import 'dart:math' as math;
import '../../home/data/home_repository.dart';

class ZonesMapPage extends ConsumerStatefulWidget {
  const ZonesMapPage({super.key});

  @override
  ConsumerState<ZonesMapPage> createState() => _ZonesMapPageState();
}

class _ZonesMapPageState extends ConsumerState<ZonesMapPage> {
  static const LatLng _zimbabweCenter = LatLng(-19.0154, 29.1549);
  static const LatLng _zimbabweSouthWest = LatLng(-22.5, 25.0);
  static const LatLng _zimbabweNorthEast = LatLng(-15.5, 33.2);
  static final LatLngBounds _zimbabweBounds = LatLngBounds(
    southwest: _zimbabweSouthWest,
    northeast: _zimbabweNorthEast,
  );

  bool loading = true;
  String error = '';
  List<GuidanceZone> zones = [];
  LatLng? userLocation;
  LatLng? selectedDestination;
  GoogleMapController? mapController;

  Future<void> _focusCamera() async {
    final controller = mapController;
    if (controller == null) return;
    if (userLocation != null) {
      await controller.animateCamera(
        CameraUpdate.newCameraPosition(
          CameraPosition(target: userLocation!, zoom: 15),
        ),
      );
      return;
    }
    await controller.animateCamera(
      CameraUpdate.newCameraPosition(
        const CameraPosition(target: _zimbabweCenter, zoom: 6.5),
      ),
    );
  }

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      loading = true;
      error = '';
    });
    try {
      final snapshot = await ref.read(homeRepositoryProvider).fetchHomeSnapshot();
      final location = await _getLocation();
      if (!mounted) return;
      setState(() {
        zones = snapshot.zones;
        if (location != null && _isInsideZimbabwe(location)) {
          userLocation = location;
        } else {
          userLocation = null;
          if (location != null) {
            error = 'Your location is outside Zimbabwe. Showing Zimbabwe only.';
          }
        }
      });
      await _focusCamera();
    } catch (_) {
      if (!mounted) return;
      setState(() => error = 'Failed to load zone map.');
    } finally {
      if (mounted) {
        setState(() => loading = false);
      }
    }
  }

  Future<LatLng?> _getLocation() async {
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
    return LatLng(position.latitude, position.longitude);
  }

  double _distanceKm(LatLng from, LatLng to) {
    final d = Geolocator.distanceBetween(
      from.latitude,
      from.longitude,
      to.latitude,
      to.longitude,
    );
    return d / 1000;
  }

  Future<void> _openDirectionsTo(LatLng destination) async {
    var origin = userLocation;
    origin ??= await _getLocation();
    if (!mounted) return;
    if (origin == null) {
      setState(() => error = 'Could not determine your current location for directions.');
      return;
    }
    if (!_isInsideZimbabwe(origin)) {
      setState(() => error = 'Your location is outside Zimbabwe. Directions disabled.');
      return;
    }
    setState(() {
      userLocation = origin;
      error = '';
    });
    final uri = Uri.parse(
      'https://www.google.com/maps/dir/?api=1'
      '&origin=${origin.latitude},${origin.longitude}'
      '&destination=${destination.latitude},${destination.longitude}'
      '&travelmode=driving',
    );
    final launched = await launchUrl(uri, mode: LaunchMode.externalApplication);
    if (!launched && mounted) {
      setState(() => error = 'Could not open navigation app.');
    }
  }

  Future<void> _showInAppRouteTo(LatLng destination) async {
    var origin = userLocation;
    origin ??= await _getLocation();
    if (!mounted) return;
    if (origin == null) {
      setState(() => error = 'Could not determine your location for route preview.');
      return;
    }
    if (!_isInsideZimbabwe(origin)) {
      setState(() => error = 'Your location is outside Zimbabwe. Route preview disabled.');
      return;
    }
    setState(() {
      userLocation = origin;
      selectedDestination = destination;
      error = '';
    });
    await _fitRouteBounds(origin, destination);
  }

  Future<void> _fitRouteBounds(LatLng origin, LatLng destination) async {
    final controller = mapController;
    if (controller == null) return;
    final south = math.min(origin.latitude, destination.latitude);
    final west = math.min(origin.longitude, destination.longitude);
    final north = math.max(origin.latitude, destination.latitude);
    final east = math.max(origin.longitude, destination.longitude);
    final bounds = LatLngBounds(
      southwest: LatLng(south, west),
      northeast: LatLng(north, east),
    );
    await controller.animateCamera(CameraUpdate.newLatLngBounds(bounds, 90));
  }

  void _showZoneActions(GuidanceZone zone, LatLng destination) {
    final from = userLocation;
    final distance = from != null ? _distanceKm(from, destination) : null;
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
              const SizedBox(height: 4),
              Text(
                'Occupancy ${zone.occupancyPercent}% • Traffic ${zone.trafficIndex ?? 0}% • ${zone.availability}',
                style: const TextStyle(color: Colors.black54),
              ),
              if (distance != null) ...[
                const SizedBox(height: 4),
                Text('Approx distance: ${distance.toStringAsFixed(2)} km'),
              ],
              const SizedBox(height: 12),
              SizedBox(
                width: double.infinity,
                child: FilledButton.icon(
                  onPressed: () async {
                    Navigator.of(context).pop();
                    await _openDirectionsTo(destination);
                  },
                  icon: const Icon(Icons.directions),
                  label: const Text('Get Directions'),
                ),
              ),
              const SizedBox(height: 8),
              SizedBox(
                width: double.infinity,
                child: OutlinedButton.icon(
                  onPressed: () async {
                    Navigator.of(context).pop();
                    await _showInAppRouteTo(destination);
                  },
                  icon: const Icon(Icons.route),
                  label: const Text('Show Route In App'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Set<Marker> _buildMarkers() {
    final markers = <Marker>{};

    if (userLocation != null) {
      markers.add(
        Marker(
          markerId: const MarkerId('user_location'),
          position: userLocation!,
          infoWindow: const InfoWindow(title: 'You are here'),
          icon: BitmapDescriptor.defaultMarkerWithHue(BitmapDescriptor.hueAzure),
        ),
      );
    }

    for (final zone in zones) {
      if (zone.latitude == null || zone.longitude == null) continue;
      final point = LatLng(zone.latitude!, zone.longitude!);
      if (!_isInsideZimbabwe(point)) continue;
      final traffic = zone.trafficIndex ?? 0;
      markers.add(
        Marker(
          markerId: MarkerId(zone.zoneId),
          position: point,
          icon: BitmapDescriptor.defaultMarkerWithHue(_markerHueForTraffic(traffic)),
          onTap: () => _showZoneActions(zone, point),
          infoWindow: InfoWindow(
            title: '${zone.code} • ${zone.name}',
            snippet:
                'Occupancy ${zone.occupancyPercent}% • Traffic $traffic% • ${zone.availability}',
          ),
        ),
      );
    }
    return markers;
  }

  Set<Polyline> _buildPolylines() {
    if (userLocation == null || selectedDestination == null) return const <Polyline>{};
    return {
      Polyline(
        polylineId: const PolylineId('active_route'),
        points: [userLocation!, selectedDestination!],
        width: 5,
        color: const Color(0xFF111827),
        geodesic: true,
      ),
    };
  }

  @override
  Widget build(BuildContext context) {
    final center = userLocation ?? _zimbabweCenter;

    return Scaffold(
      appBar: AppBar(title: const Text('Zone Map')),
      body: Column(
        children: [
          if (loading) const LinearProgressIndicator(),
          if (error.isNotEmpty)
            Padding(
              padding: const EdgeInsets.all(10),
              child: Text(error, style: const TextStyle(color: Colors.red)),
            ),
          Expanded(
            child: GoogleMap(
              initialCameraPosition: CameraPosition(target: center, zoom: userLocation != null ? 15 : 6.5),
              cameraTargetBounds: CameraTargetBounds(_zimbabweBounds),
              minMaxZoomPreference: const MinMaxZoomPreference(5.8, 19),
              trafficEnabled: true,
              myLocationEnabled: userLocation != null,
              myLocationButtonEnabled: true,
              markers: _buildMarkers(),
              polylines: _buildPolylines(),
              onMapCreated: (controller) {
                mapController = controller;
                _focusCamera();
              },
            ),
          ),
        ],
      ),
      floatingActionButton: FloatingActionButton(
        onPressed: () async {
          final nextLocation = await _getLocation();
          if (!mounted) return;
          if (nextLocation == null) {
            setState(() => error = 'Location unavailable. Check permission settings.');
            return;
          }
          if (!_isInsideZimbabwe(nextLocation)) {
            setState(() {
              userLocation = null;
              error = 'Your location is outside Zimbabwe. Showing Zimbabwe only.';
            });
            await mapController?.animateCamera(
              CameraUpdate.newCameraPosition(
                const CameraPosition(target: _zimbabweCenter, zoom: 6.5),
              ),
            );
            return;
          }
          setState(() {
            userLocation = nextLocation;
            error = '';
          });
          await mapController?.animateCamera(CameraUpdate.newLatLng(nextLocation));
        },
        child: const Icon(Icons.my_location),
      ),
    );
  }

  bool _isInsideZimbabwe(LatLng point) {
    return point.latitude >= _zimbabweSouthWest.latitude &&
        point.latitude <= _zimbabweNorthEast.latitude &&
        point.longitude >= _zimbabweSouthWest.longitude &&
        point.longitude <= _zimbabweNorthEast.longitude;
  }

  double _markerHueForTraffic(int trafficIndex) {
    if (trafficIndex < 35) return BitmapDescriptor.hueGreen;
    if (trafficIndex < 60) return BitmapDescriptor.hueYellow;
    if (trafficIndex < 80) return BitmapDescriptor.hueOrange;
    return BitmapDescriptor.hueRed;
  }
}
