import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/networking/dio_client.dart';

class TransactionHistoryPage extends ConsumerStatefulWidget {
  const TransactionHistoryPage({super.key});

  @override
  ConsumerState<TransactionHistoryPage> createState() => _TransactionHistoryPageState();
}

class _TransactionHistoryPageState extends ConsumerState<TransactionHistoryPage> {
  bool _loading = true;
  String _error = '';
  List<Map<String, dynamic>> _items = const [];
  final _searchCtrl = TextEditingController();
  String _directionFilter = 'ALL';
  String _sourceFilter = 'ALL';
  String _statusFilter = 'ALL';
  DateTime? _fromDate;
  DateTime? _toDate;
  String _sortBy = 'LATEST';

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = '';
    });
    try {
      final res = await ref.read(dioProvider).get<List<dynamic>>('/api/wallet/transactions?take=50');
      final items = (res.data ?? const []).whereType<Map<String, dynamic>>().toList();
      if (!mounted) return;
      setState(() => _items = items);
    } on DioException catch (e) {
      final data = e.response?.data;
      final apiError = data is Map<String, dynamic> ? data['error'] as String? : null;
      if (!mounted) return;
      setState(() => _error = apiError ?? 'Failed to load transaction history.');
    } catch (_) {
      if (!mounted) return;
      setState(() => _error = 'Failed to load transaction history.');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  String _fmtMoney(int cents) => '\$${(cents / 100).toStringAsFixed(2)}';

  String _fmtDate(String raw) {
    final dt = DateTime.tryParse(raw);
    if (dt == null) return '-';
    final local = dt.toLocal();
    return '${local.year}-${local.month.toString().padLeft(2, '0')}-${local.day.toString().padLeft(2, '0')} '
        '${local.hour.toString().padLeft(2, '0')}:${local.minute.toString().padLeft(2, '0')}';
  }

  List<Map<String, dynamic>> _filteredItems() {
    final q = _searchCtrl.text.trim().toLowerCase();
    final filtered = _items.where((item) {
      final direction = (item['direction'] ?? '').toString().toUpperCase();
      final source = (item['source'] ?? '').toString().toUpperCase();
      final status = (item['status'] ?? '').toString().toUpperCase();
      if (_directionFilter != 'ALL' && direction != _directionFilter) return false;
      if (_sourceFilter != 'ALL' && source != _sourceFilter) return false;
      if (_statusFilter != 'ALL' && status != _statusFilter) return false;

      final createdAtRaw = (item['createdAt'] ?? '').toString();
      final createdAt = DateTime.tryParse(createdAtRaw)?.toLocal();
      if (_fromDate != null && createdAt != null) {
        final fromStart = DateTime(_fromDate!.year, _fromDate!.month, _fromDate!.day);
        if (createdAt.isBefore(fromStart)) return false;
      }
      if (_toDate != null && createdAt != null) {
        final toEnd = DateTime(_toDate!.year, _toDate!.month, _toDate!.day, 23, 59, 59, 999);
        if (createdAt.isAfter(toEnd)) return false;
      }

      if (q.isEmpty) return true;

      final amountCents = item['amountCents'] is num ? (item['amountCents'] as num).toInt() : 0;
      final amountText = _fmtMoney(amountCents).toLowerCase();
      final method = (item['method'] ?? '-').toString().toLowerCase();
      final createdAtText = _fmtDate((item['createdAt'] ?? '').toString()).toLowerCase();
      final session = item['session'] is Map<String, dynamic> ? item['session'] as Map<String, dynamic> : null;
      final plate = (session?['plateNumber'] ?? '').toString().toLowerCase();
      final zone = ((session?['zone'] as Map<String, dynamic>?)?['code'] ?? '').toString().toLowerCase();
      final haystack = '$direction $source $status $method $createdAtText $plate $zone $amountText';
      return haystack.contains(q);
    }).toList();

    filtered.sort((a, b) {
      final aAmount = a['amountCents'] is num ? (a['amountCents'] as num).toInt() : 0;
      final bAmount = b['amountCents'] is num ? (b['amountCents'] as num).toInt() : 0;
      final aDate = DateTime.tryParse((a['createdAt'] ?? '').toString()) ?? DateTime.fromMillisecondsSinceEpoch(0);
      final bDate = DateTime.tryParse((b['createdAt'] ?? '').toString()) ?? DateTime.fromMillisecondsSinceEpoch(0);
      switch (_sortBy) {
        case 'OLDEST':
          return aDate.compareTo(bDate);
        case 'AMOUNT_HIGH':
          return bAmount.compareTo(aAmount);
        case 'AMOUNT_LOW':
          return aAmount.compareTo(bAmount);
        case 'LATEST':
        default:
          return bDate.compareTo(aDate);
      }
    });

    return filtered;
  }

  Future<void> _pickFromDate() async {
    final now = DateTime.now();
    final initial = _fromDate ?? _toDate ?? now;
    final picked = await showDatePicker(
      context: context,
      initialDate: initial,
      firstDate: DateTime(now.year - 5),
      lastDate: DateTime(now.year + 1),
    );
    if (picked == null) return;
    setState(() => _fromDate = picked);
  }

  Future<void> _pickToDate() async {
    final now = DateTime.now();
    final initial = _toDate ?? _fromDate ?? now;
    final picked = await showDatePicker(
      context: context,
      initialDate: initial,
      firstDate: DateTime(now.year - 5),
      lastDate: DateTime(now.year + 1),
    );
    if (picked == null) return;
    setState(() => _toDate = picked);
  }

  String _fmtDateOnly(DateTime? dt) {
    if (dt == null) return 'Any';
    return '${dt.year}-${dt.month.toString().padLeft(2, '0')}-${dt.day.toString().padLeft(2, '0')}';
  }

  @override
  Widget build(BuildContext context) {
    final filtered = _filteredItems();
    return Scaffold(
      backgroundColor: const Color(0xFFF3F4F6),
      appBar: AppBar(title: const Text('Transaction History')),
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
            Card(
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(
                  children: [
                    TextField(
                      controller: _searchCtrl,
                      onChanged: (_) => setState(() {}),
                      decoration: InputDecoration(
                        labelText: 'Search transactions',
                        hintText: 'Plate, zone, amount, method, status...',
                        prefixIcon: const Icon(Icons.search),
                        suffixIcon: _searchCtrl.text.isEmpty
                            ? null
                            : IconButton(
                                onPressed: () {
                                  _searchCtrl.clear();
                                  setState(() {});
                                },
                                icon: const Icon(Icons.close),
                              ),
                      ),
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: DropdownButtonFormField<String>(
                            value: _directionFilter,
                            items: const [
                              DropdownMenuItem(value: 'ALL', child: Text('All flow')),
                              DropdownMenuItem(value: 'CREDIT', child: Text('Credits')),
                              DropdownMenuItem(value: 'DEBIT', child: Text('Debits')),
                            ],
                            onChanged: (v) => setState(() => _directionFilter = v ?? 'ALL'),
                            decoration: const InputDecoration(
                              labelText: 'Flow',
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: DropdownButtonFormField<String>(
                            value: _sourceFilter,
                            isExpanded: true,
                            items: const [
                              DropdownMenuItem(value: 'ALL', child: Text('All source')),
                              DropdownMenuItem(value: 'ECOCASH_TOPUP', child: Text('EcoCash top ups')),
                              DropdownMenuItem(value: 'SESSION_TOPUP', child: Text('Session top ups')),
                              DropdownMenuItem(value: 'SESSION_START', child: Text('Session start')),
                            ],
                            onChanged: (v) => setState(() => _sourceFilter = v ?? 'ALL'),
                            decoration: const InputDecoration(
                              labelText: 'Source',
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    DropdownButtonFormField<String>(
                      value: _statusFilter,
                      items: const [
                        DropdownMenuItem(value: 'ALL', child: Text('All status')),
                        DropdownMenuItem(value: 'SUCCESS', child: Text('Success')),
                        DropdownMenuItem(value: 'PENDING', child: Text('Pending')),
                        DropdownMenuItem(value: 'FAILED', child: Text('Failed')),
                      ],
                      onChanged: (v) => setState(() => _statusFilter = v ?? 'ALL'),
                      decoration: const InputDecoration(labelText: 'Status'),
                    ),
                    const SizedBox(height: 8),
                    DropdownButtonFormField<String>(
                      value: _sortBy,
                      items: const [
                        DropdownMenuItem(value: 'LATEST', child: Text('Sort: Latest first')),
                        DropdownMenuItem(value: 'OLDEST', child: Text('Sort: Oldest first')),
                        DropdownMenuItem(value: 'AMOUNT_HIGH', child: Text('Sort: Amount high to low')),
                        DropdownMenuItem(value: 'AMOUNT_LOW', child: Text('Sort: Amount low to high')),
                      ],
                      onChanged: (v) => setState(() => _sortBy = v ?? 'LATEST'),
                      decoration: const InputDecoration(labelText: 'Sort'),
                    ),
                    const SizedBox(height: 8),
                    Row(
                      children: [
                        Expanded(
                          child: OutlinedButton.icon(
                            onPressed: _pickFromDate,
                            icon: const Icon(Icons.date_range_outlined),
                            label: Text('From: ${_fmtDateOnly(_fromDate)}'),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: OutlinedButton.icon(
                            onPressed: _pickToDate,
                            icon: const Icon(Icons.event_outlined),
                            label: Text('To: ${_fmtDateOnly(_toDate)}'),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 6),
                    Align(
                      alignment: Alignment.centerRight,
                      child: TextButton(
                        onPressed: () {
                          setState(() {
                            _searchCtrl.clear();
                            _directionFilter = 'ALL';
                            _sourceFilter = 'ALL';
                            _statusFilter = 'ALL';
                            _fromDate = null;
                            _toDate = null;
                            _sortBy = 'LATEST';
                          });
                        },
                        child: const Text('Reset filters'),
                      ),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 8),
            if (filtered.isEmpty && !_loading)
              const Card(
                child: Padding(
                  padding: EdgeInsets.all(14),
                  child: Text('No transactions match your filters.'),
                ),
              )
            else
              ...filtered.map((item) {
                final direction = (item['direction'] ?? '').toString();
                final isCredit = direction == 'CREDIT';
                final amount = item['amountCents'] is num ? (item['amountCents'] as num).toInt() : 0;
                final source = (item['source'] ?? '-').toString();
                final method = (item['method'] ?? '-').toString();
                final status = (item['status'] ?? '-').toString();
                final createdAt = _fmtDate((item['createdAt'] ?? '').toString());
                final session = item['session'] is Map<String, dynamic> ? item['session'] as Map<String, dynamic> : null;
                final plate = session?['plateNumber']?.toString();
                final zone = (session?['zone'] as Map<String, dynamic>?)?['code']?.toString();
                return Card(
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                  child: Padding(
                    padding: const EdgeInsets.all(12),
                    child: Row(
                      children: [
                        Icon(
                          isCredit ? Icons.south_west : Icons.north_east,
                          color: isCredit ? Colors.green : Colors.orange,
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                '$source • $method',
                                style: const TextStyle(fontWeight: FontWeight.w700),
                              ),
                              if (plate != null || zone != null)
                                Text(
                                  '${plate ?? '-'}${zone != null ? ' • $zone' : ''}',
                                  style: const TextStyle(fontSize: 12, color: Colors.black54),
                                ),
                              Text(
                                '$createdAt • $status',
                                style: const TextStyle(fontSize: 12, color: Colors.black54),
                              ),
                            ],
                          ),
                        ),
                        Text(
                          '${isCredit ? '+' : '-'}${_fmtMoney(amount)}',
                          style: TextStyle(
                            fontWeight: FontWeight.w800,
                            color: isCredit ? Colors.green : Colors.orange,
                          ),
                        ),
                      ],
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
