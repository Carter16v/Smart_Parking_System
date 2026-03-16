import 'dart:io';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import 'package:flutter/services.dart';
import '../../../core/networking/dio_client.dart';

class WalletTopUpRequestPage extends ConsumerStatefulWidget {
  const WalletTopUpRequestPage({super.key});

  @override
  ConsumerState<WalletTopUpRequestPage> createState() => _WalletTopUpRequestPageState();
}

class _WalletTopUpRequestPageState extends ConsumerState<WalletTopUpRequestPage> {
  final _amountCtrl = TextEditingController();
  final _referenceCtrl = TextEditingController();
  final _notesCtrl = TextEditingController();
  DateTime? _paidAt;
  File? _popFile;
  bool _loading = true;
  bool _submitting = false;
  String _error = '';
  String _message = '';
  List<Map<String, dynamic>> _requests = const [];

  @override
  void initState() {
    super.initState();
    _paidAt = DateTime.now();
    _load();
  }

  @override
  void dispose() {
    _amountCtrl.dispose();
    _referenceCtrl.dispose();
    _notesCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = '';
    });
    try {
      final res = await ref.read(dioProvider).get<List<dynamic>>('/api/wallet/topup-requests?take=30');
      final items = (res.data ?? const []).whereType<Map<String, dynamic>>().toList();
      if (!mounted) return;
      setState(() => _requests = items);
    } on DioException catch (e) {
      final data = e.response?.data;
      final apiError = data is Map<String, dynamic> ? data['error'] as String? : null;
      if (!mounted) return;
      setState(() => _error = apiError ?? 'Failed to load top-up requests.');
    } catch (_) {
      if (!mounted) return;
      setState(() => _error = 'Failed to load top-up requests.');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _pickPop() async {
    try {
      final picked = await ImagePicker().pickImage(
        source: ImageSource.gallery,
        imageQuality: 85,
        maxWidth: 2200,
      );
      if (picked == null) return;
      if (!mounted) return;
      setState(() => _popFile = File(picked.path));
    } on PlatformException catch (e) {
      if (!mounted) return;
      final details = (e.message ?? '').trim();
      setState(() {
        _error = details.isNotEmpty
            ? 'Could not open image picker. $details'
            : 'Could not open image picker. Please fully reinstall the app and try again.';
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'Could not open image picker. Please try again.';
      });
    }
  }

  Future<void> _pickPaidDate() async {
    final now = DateTime.now();
    final picked = await showDatePicker(
      context: context,
      initialDate: _paidAt ?? now,
      firstDate: DateTime(now.year - 2),
      lastDate: now,
    );
    if (picked == null) return;
    setState(() => _paidAt = picked);
  }

  Future<void> _submit() async {
    final amount = double.tryParse(_amountCtrl.text.trim());
    if (amount == null || amount <= 0) {
      setState(() => _error = 'Please enter a valid amount.');
      return;
    }
    if (_paidAt == null) {
      setState(() => _error = 'Please select payment date.');
      return;
    }
    if (_popFile == null) {
      setState(() => _error = 'Please upload your POP image.');
      return;
    }
    setState(() {
      _submitting = true;
      _error = '';
      _message = '';
    });
    try {
      final fileName = _popFile!.path.split('/').last;
      final form = FormData.fromMap({
        'file': await MultipartFile.fromFile(_popFile!.path, filename: fileName),
      });
      final uploadRes = await ref.read(dioProvider).post<Map<String, dynamic>>(
            '/api/wallet/topup-requests/upload-pop',
            data: form,
            options: Options(headers: {'Content-Type': 'multipart/form-data'}),
          );
      final popUrl = (uploadRes.data?['popUrl'] ?? '').toString();
      if (popUrl.isEmpty) {
        throw Exception('POP upload failed.');
      }

      final amountCents = (amount * 100).round();
      await ref.read(dioProvider).post<Map<String, dynamic>>(
        '/api/wallet/topup-requests',
        data: {
          'amountCents': amountCents,
          'paidAt': _paidAt!.toUtc().toIso8601String(),
          'paymentMethod': 'EcoCash POP',
          'reference': _referenceCtrl.text.trim().isEmpty ? null : _referenceCtrl.text.trim(),
          'notes': _notesCtrl.text.trim().isEmpty ? null : _notesCtrl.text.trim(),
          'popUrl': popUrl,
        },
      );

      if (!mounted) return;
      setState(() {
        _message =
            'Top-up request submitted. Your wallet will be credited after admin approval.';
        _amountCtrl.clear();
        _referenceCtrl.clear();
        _notesCtrl.clear();
        _popFile = null;
      });
      await _load();
    } on DioException catch (e) {
      final data = e.response?.data;
      final apiError = data is Map<String, dynamic> ? data['error'] as String? : null;
      if (!mounted) return;
      setState(() => _error = apiError ?? 'Failed to submit top-up request.');
    } catch (e) {
      if (!mounted) return;
      final msg = e.toString().replaceFirst('Exception: ', '').trim();
      setState(() => _error = msg.isEmpty ? 'Failed to submit top-up request.' : msg);
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  String _fmtDate(DateTime dt) {
    return '${dt.year}-${dt.month.toString().padLeft(2, '0')}-${dt.day.toString().padLeft(2, '0')}';
  }

  String _fmtAt(dynamic raw) {
    final dt = DateTime.tryParse((raw ?? '').toString());
    if (dt == null) return '-';
    final local = dt.toLocal();
    return '${local.year}-${local.month.toString().padLeft(2, '0')}-${local.day.toString().padLeft(2, '0')} '
        '${local.hour.toString().padLeft(2, '0')}:${local.minute.toString().padLeft(2, '0')}';
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Submit POP Top-Up')),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            if (_loading) const LinearProgressIndicator(),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const Text('Top-up details', style: TextStyle(fontWeight: FontWeight.w700)),
                    const SizedBox(height: 10),
                    TextField(
                      controller: _amountCtrl,
                      keyboardType: const TextInputType.numberWithOptions(decimal: true),
                      decoration: const InputDecoration(
                        labelText: 'Amount paid (\$)',
                        border: OutlineInputBorder(),
                      ),
                    ),
                    const SizedBox(height: 10),
                    InkWell(
                      onTap: _pickPaidDate,
                      borderRadius: BorderRadius.circular(8),
                      child: InputDecorator(
                        decoration: const InputDecoration(
                          labelText: 'Payment date',
                          border: OutlineInputBorder(),
                        ),
                        child: Text(_paidAt != null ? _fmtDate(_paidAt!) : 'Select date'),
                      ),
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: _referenceCtrl,
                      decoration: const InputDecoration(
                        labelText: 'Reference / Transaction ID',
                        border: OutlineInputBorder(),
                      ),
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: _notesCtrl,
                      maxLines: 3,
                      decoration: const InputDecoration(
                        labelText: 'Notes (optional)',
                        border: OutlineInputBorder(),
                      ),
                    ),
                    const SizedBox(height: 10),
                    OutlinedButton.icon(
                      onPressed: _submitting ? null : _pickPop,
                      icon: const Icon(Icons.upload_file),
                      label: Text(_popFile == null
                          ? 'Upload POP image'
                          : 'POP selected: ${_popFile!.path.split('/').last}'),
                    ),
                    const SizedBox(height: 12),
                    FilledButton.icon(
                      onPressed: _submitting ? null : _submit,
                      icon: const Icon(Icons.send),
                      label: Text(_submitting ? 'Submitting...' : 'Submit for approval'),
                    ),
                  ],
                ),
              ),
            ),
            if (_error.isNotEmpty) ...[
              const SizedBox(height: 10),
              Text(_error, style: const TextStyle(color: Colors.red)),
            ],
            if (_message.isNotEmpty) ...[
              const SizedBox(height: 10),
              Text(_message, style: const TextStyle(color: Colors.green)),
            ],
            const SizedBox(height: 14),
            const Text('Recent requests', style: TextStyle(fontWeight: FontWeight.w700)),
            const SizedBox(height: 8),
            if (_requests.isEmpty)
              const Text('No requests submitted yet.')
            else
              ..._requests.map((r) {
                final amount = (r['amountCents'] as num?)?.toInt() ?? 0;
                final status = (r['status'] ?? 'PENDING').toString();
                final color = status == 'APPROVED'
                    ? Colors.green
                    : status == 'REJECTED'
                        ? Colors.red
                        : Colors.orange;
                return Card(
                  child: ListTile(
                    title: Text('\$${(amount / 100).toStringAsFixed(2)} • $status'),
                    subtitle: Text(
                      'Paid: ${_fmtAt(r['paidAt'])}\nSubmitted: ${_fmtAt(r['createdAt'])}',
                    ),
                    trailing: Icon(Icons.circle, color: color, size: 12),
                    isThreeLine: true,
                  ),
                );
              }),
          ],
        ),
      ),
    );
  }
}
