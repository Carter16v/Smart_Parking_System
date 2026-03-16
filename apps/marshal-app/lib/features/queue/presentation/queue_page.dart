import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../../core/networking/dio_client.dart';
import '../../../../core/storage/offline_violation_queue_store.dart';
import '../../../../core/widgets/marshal_bottom_nav_bar.dart';
import '../../auth/state/auth_state.dart';

class MarshalQueuePage extends ConsumerStatefulWidget {
  const MarshalQueuePage({super.key});

  @override
  ConsumerState<MarshalQueuePage> createState() => _MarshalQueuePageState();
}

class _MarshalQueuePageState extends ConsumerState<MarshalQueuePage> {
  final _queueStore = OfflineViolationQueueStore();
  bool _loading = true;
  bool _syncing = false;
  List<Map<String, dynamic>> _items = const [];
  String _error = '';

  @override
  void initState() {
    super.initState();
    _loadQueue();
  }

  Map<String, String> _authHeaders() {
    final token = ref.read(authTokenProvider);
    if (token == null || token.isEmpty) return const {};
    return {'Authorization': 'Bearer $token'};
  }

  Future<void> _loadQueue() async {
    setState(() {
      _loading = true;
      _error = '';
    });
    try {
      final items = await _queueStore.load();
      if (!mounted) return;
      setState(() => _items = items);
    } catch (_) {
      if (!mounted) return;
      setState(() => _error = 'Failed to load pending queue.');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _deleteAt(int index) async {
    await _queueStore.deleteAt(index);
    await _loadQueue();
  }

  Future<void> _clearAll() async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Clear queue'),
        content: const Text('Remove all pending offline violations?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('Clear all'),
          ),
        ],
      ),
    );
    if (confirm != true) return;
    await _queueStore.clear();
    await _loadQueue();
  }

  Future<void> _syncNow() async {
    setState(() => _syncing = true);
    try {
      final dio = ref.read(dioProvider);
      final result = await _queueStore.sync(dio: dio, headers: _authHeaders());
      await _loadQueue();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Sync complete: ${result.synced} synced, ${result.pending} pending.')),
      );
    } finally {
      if (mounted) setState(() => _syncing = false);
    }
  }

  String _fmtQueuedAt(dynamic value) {
    final raw = (value ?? '').toString().trim();
    final dt = DateTime.tryParse(raw)?.toLocal();
    if (dt == null) return 'Unknown';
    final y = dt.year.toString().padLeft(4, '0');
    final m = dt.month.toString().padLeft(2, '0');
    final d = dt.day.toString().padLeft(2, '0');
    final hh = dt.hour.toString().padLeft(2, '0');
    final mm = dt.minute.toString().padLeft(2, '0');
    return '$y-$m-$d $hh:$mm';
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF4F5F8),
      appBar: AppBar(
        title: const Text('Pending Queue'),
        actions: [
          IconButton(
            onPressed: (_loading || _syncing || _items.isEmpty) ? null : _syncNow,
            icon: _syncing
                ? const SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Icon(Icons.cloud_upload_outlined),
            tooltip: 'Sync now',
          ),
          IconButton(
            onPressed: _items.isEmpty ? null : _clearAll,
            icon: const Icon(Icons.delete_sweep_outlined),
            tooltip: 'Clear all',
          ),
        ],
      ),
      bottomNavigationBar: const MarshalBottomNavBar(currentIndex: 3),
      body: RefreshIndicator(
        onRefresh: _loadQueue,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            if (_loading) const LinearProgressIndicator(),
            if (_error.isNotEmpty) ...[
              const SizedBox(height: 10),
              Text(_error, style: const TextStyle(color: Colors.red)),
            ],
            if (!_loading && _items.isEmpty)
              const Card(
                child: Padding(
                  padding: EdgeInsets.all(14),
                  child: Text('No pending offline violations.'),
                ),
              ),
            ..._items.asMap().entries.map((entry) {
              final index = entry.key;
              final item = entry.value;
              final plate = (item['plateNumber'] ?? '-').toString();
              final reason = (item['reason'] ?? '-').toString();
              final type = (item['violationType'] ?? 'Violation').toString();
              final zone = (item['zoneId'] ?? '-').toString();
              final queuedAt = _fmtQueuedAt(item['queuedAt']);
              return Card(
                margin: const EdgeInsets.only(bottom: 10),
                child: ListTile(
                  title: Text('$type • $plate'),
                  subtitle: Text('Zone: $zone\n$reason\nQueued: $queuedAt'),
                  isThreeLine: true,
                  trailing: IconButton(
                    onPressed: () => _deleteAt(index),
                    icon: const Icon(Icons.delete_outline),
                    tooltip: 'Delete item',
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
