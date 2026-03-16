import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/networking/dio_client.dart';
import '../../../core/widgets/motorist_curved_nav_bar.dart';

class ProfilePage extends ConsumerStatefulWidget {
  const ProfilePage({super.key});

  @override
  ConsumerState<ProfilePage> createState() => _ProfilePageState();
}

class _ProfilePageState extends ConsumerState<ProfilePage> {
  bool _loading = true;
  bool _saving = false;
  String _error = '';
  Map<String, dynamic>? _me;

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
      final res = await ref.read(dioProvider).get<Map<String, dynamic>>('/api/auth/me');
      if (!mounted) return;
      setState(() {
        _me = (res.data ?? const {});
      });
    } on DioException catch (e) {
      if (!mounted) return;
      final data = e.response?.data;
      final apiError = data is Map<String, dynamic> ? (data['error']?.toString() ?? '') : '';
      setState(() => _error = apiError.isNotEmpty ? apiError : 'Failed to load profile.');
    } catch (_) {
      if (!mounted) return;
      setState(() => _error = 'Failed to load profile.');
    } finally {
      if (mounted) {
        setState(() => _loading = false);
      }
    }
  }

  String _value(dynamic raw, {String fallback = 'Not set'}) {
    final text = (raw ?? '').toString().trim();
    return text.isEmpty ? fallback : text;
  }

  Future<void> _openEditProfile() async {
    final user = _me ?? const <String, dynamic>{};
    String name = (user['name'] ?? '').toString();
    String phone = (user['phone'] ?? '').toString();
    final formKey = GlobalKey<FormState>();

    final shouldSave = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Edit profile'),
        content: Form(
          key: formKey,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextFormField(
                initialValue: name,
                decoration: const InputDecoration(labelText: 'Name'),
                maxLength: 120,
                onChanged: (v) => name = v,
              ),
              TextFormField(
                initialValue: phone,
                decoration: const InputDecoration(labelText: 'Phone'),
                maxLength: 20,
                onChanged: (v) => phone = v,
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () {
              if (formKey.currentState?.validate() ?? false) {
                Navigator.of(context).pop(true);
              }
            },
            child: const Text('Save'),
          ),
        ],
      ),
    );
    if (shouldSave != true || !mounted) return;

    setState(() {
      _saving = true;
      _error = '';
    });
    try {
      final res = await ref.read(dioProvider).patch<Map<String, dynamic>>(
            '/api/auth/me',
            data: {
              'name': name.trim().isEmpty ? null : name.trim(),
              'phone': phone.trim().isEmpty ? null : phone.trim(),
            },
          );
      if (!mounted) return;
      setState(() {
        _me = res.data ?? _me;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Profile updated')),
      );
    } on DioException catch (e) {
      if (!mounted) return;
      final data = e.response?.data;
      final apiError = data is Map<String, dynamic> ? (data['error']?.toString() ?? '') : '';
      setState(() => _error = apiError.isNotEmpty ? apiError : 'Failed to update profile.');
    } catch (_) {
      if (!mounted) return;
      setState(() => _error = 'Failed to update profile.');
    } finally {
      if (mounted) {
        setState(() => _saving = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final user = _me ?? const <String, dynamic>{};
    final roleCode = _value(user['role']);
    final walletBalanceCents = user['walletBalanceCents'];
    final walletText = walletBalanceCents is num ? '\$${(walletBalanceCents / 100).toStringAsFixed(2)}' : 'Not set';

    return Scaffold(
      appBar: AppBar(title: const Text('Profile')),
      bottomNavigationBar: const MotoristCurvedNavBar(currentIndex: 4),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            if (_loading)
              const Padding(
                padding: EdgeInsets.only(bottom: 12),
                child: LinearProgressIndicator(),
              ),
            if (_error.isNotEmpty)
              Container(
                margin: const EdgeInsets.only(bottom: 12),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: const Color(0xFFFFF1F2),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: const Color(0xFFFECACA)),
                ),
                child: Text(_error, style: const TextStyle(color: Color(0xFF991B1B))),
              ),
            CircleAvatar(
              radius: 34,
              backgroundColor: const Color(0xFF111827),
              child: Text(
                _value(user['name'], fallback: _value(user['email'], fallback: 'U'))
                    .substring(0, 1)
                    .toUpperCase(),
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 24,
                  fontWeight: FontWeight.bold,
                ),
              ),
            ),
            const SizedBox(height: 16),
            FilledButton.icon(
              onPressed: (_loading || _saving) ? null : _openEditProfile,
              icon: const Icon(Icons.edit_outlined),
              label: Text(_saving ? 'Saving...' : 'Edit Profile'),
            ),
            const SizedBox(height: 12),
            _infoCard('Name', _value(user['name'])),
            _infoCard('Email', _value(user['email'])),
            _infoCard('Phone', _value(user['phone'])),
            _infoCard('Role', roleCode),
            _infoCard('Wallet Balance', walletText),
          ],
        ),
      ),
    );
  }

  Widget _infoCard(String label, String value) {
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: ListTile(
        title: Text(label),
        subtitle: Text(value),
      ),
    );
  }
}
