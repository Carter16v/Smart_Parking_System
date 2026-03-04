import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/networking/dio_client.dart';
import 'auth_shell.dart';

class ForgotPasswordPage extends ConsumerStatefulWidget {
  const ForgotPasswordPage({super.key});

  @override
  ConsumerState<ForgotPasswordPage> createState() => _ForgotPasswordPageState();
}

class _ForgotPasswordPageState extends ConsumerState<ForgotPasswordPage> {
  final _emailCtrl = TextEditingController();
  bool _submitting = false;
  String _error = '';
  String _message = '';

  @override
  void dispose() {
    _emailCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final email = _emailCtrl.text.trim();
    if (email.isEmpty) {
      setState(() => _error = 'Email is required.');
      return;
    }
    setState(() {
      _submitting = true;
      _error = '';
      _message = '';
    });
    try {
      await ref.read(dioProvider).post('/api/auth/forgot-password', data: {'email': email});
      setState(() => _message = 'If this email exists, a reset link has been sent.');
    } on DioException catch (e) {
      final data = e.response?.data;
      final apiError = data is Map<String, dynamic> ? data['error'] as String? : null;
      setState(() => _error = apiError ?? 'Failed to request password reset.');
    } catch (_) {
      setState(() => _error = 'Failed to request password reset.');
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return AuthShell(
      title: 'Reset Password',
      subtitle: 'We will send a reset link to your email',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          TextField(
            controller: _emailCtrl,
            keyboardType: TextInputType.emailAddress,
            decoration: const InputDecoration(
              labelText: 'Email',
              prefixIcon: Icon(Icons.mail_outline_rounded),
            ),
          ),
          AnimatedSwitcher(
            duration: const Duration(milliseconds: 220),
            child: _error.isEmpty
                ? const SizedBox(height: 0)
                : Padding(
                    padding: const EdgeInsets.only(top: 10),
                    child: Text(_error, style: const TextStyle(color: Colors.red)),
                  ),
          ),
          AnimatedSwitcher(
            duration: const Duration(milliseconds: 220),
            child: _message.isEmpty
                ? const SizedBox(height: 0)
                : Padding(
                    padding: const EdgeInsets.only(top: 10),
                    child: Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: const Color(0xFFF5F9F7),
                        border: Border.all(color: const Color(0xFFCCE5D8)),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Text(
                        _message,
                        style: const TextStyle(color: Color(0xFF1F7A4D)),
                      ),
                    ),
                  ),
          ),
          const SizedBox(height: 14),
          FilledButton(
            onPressed: _submitting ? null : _submit,
            child: Text(_submitting ? 'Submitting...' : 'Send reset link'),
          ),
          TextButton(
            onPressed: () => context.go('/login'),
            child: const Text('Back to login'),
          ),
        ],
      ),
    );
  }
}
